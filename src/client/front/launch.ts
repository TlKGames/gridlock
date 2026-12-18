// Out of the front end and into a game: connects (creating, joining or reopening a game), and on
// the server's welcome hands the backdrop's built city to the game (front/backdrop.ts), so going in
// doesn't build Bayhaven again.
import type { CharacterSave } from '../../shared/packs';
import type { Game } from '../game/game';
import { Connection } from '../net/connection';
import { dateOf, realMonth, seasonOf, setDaysPerMonth } from '../../shared/calendar';
import type { Backdrop } from './backdrop';
import type { NewGame } from './context';
import { gamesOf } from '../lobby/characterStore';
import { exitHeld } from '../lobby/checkOutExit';
import { titleWorld } from './lastWorld';
import { loadStart } from './loadBar';

export interface LaunchDeps {
  backdrop: Backdrop | null;
  front: HTMLElement;
  loading: HTMLElement;
  modelsReady: () => Promise<unknown>;
  error: (text: string) => void;
  pause: (on: boolean) => void;
  /** The menu stops taking input once a game is starting. */
  leaving: () => void;
}

export interface Trip { arrival?:ReturnType<Game["changeTown"]>; create?: NewGame; room?: string; resume?: boolean }

let busy = false;

/** The game's own code, fetched when joining a room. */
let gameCode: Promise<typeof import('../game/game')> | null = null;
/** A fetch that failed is forgotten, so the next one tries again. */
const loadGame = () => (gameCode ??= import('../game/game').catch((e: unknown) => { gameCode = null; throw e; }));

/** Fetches the game's code while the menus are up, so joining doesn't wait for it (lobby.ts). */
export function warmGame(): void { loadGame().catch(() => { /* joining tries again */ }); }

/** The page reloaded for a game chunk that wouldn't load: marked in its address (?reloaded=<time>),
 *  so it never reloads for that twice (however long a failure takes, storage blocked or not), and
 *  cleared once a game has loaded. */
const RELOADED = 'reloaded';
const withMark = (on: boolean): string => {
  const u = new URL(location.href);
  if (on) u.searchParams.set(RELOADED, String(Date.now())); else u.searchParams.delete(RELOADED);
  return u.href;
};

/** The game's code wouldn't load (most often a new version went up while you sat in the menus, and
 *  the old chunk is gone): out of the room, and the page reloads once, with the game's code still in
 *  the hash, so the menu offers it first. Failing again after that reload, it says so instead. */
function gameGone(d: LaunchDeps, conn: Connection, e: unknown): void {
  console.error('The game failed to load', e);
  conn.close();
  if (!new URLSearchParams(location.search).has(RELOADED)) {
    history.replaceState(null, '', withMark(true));
    location.reload();
    return;
  }
  d.loading.dataset.title = 'Could not enter game';
  d.loading.classList.add('load-error');
  d.loading.textContent = "The game couldn't load. Check your connection and reload the page.";
}

/** `who`: the character (one of this account's: the server plays its own copy). */
export function launch(d: LaunchDeps, who: CharacterSave, trip: Trip): void {
  if (busy) return;
  busy = true;
  const g = trip.create;
  const crossing=trip.arrival!==undefined;
  const cover=document.getElementById('town-transition');
  if(crossing && cover)cover.textContent='Entering town…';
  const title = g ? 'Creating game' : trip.resume ? 'Reopening game' : 'Joining game';
  const show = (stage: string) => {
    d.loading.dataset.title = title;
    d.loading.classList.remove('load-error');
    d.loading.textContent = stage;
    d.loading.hidden = false;
  };
  const menuSeason = titleWorld().season;
  document.documentElement.dataset.splashSeason = g ? seasonOf(g.month ?? realMonth()) : menuSeason;
  show(g ? 'Starting a new room…' : 'Connecting to the room…');
  const loadAt = loadStart(0.08);
  d.pause(true);
  // A game reopened (Continue, Your games) keeps the name it had, and comes back public unless it
  // was private last time: it's in the character's list.
  const was = gamesOf(who).find((x) => x.code === trip.room);
  const wasHidden = d.front.hidden;
  d.front.hidden = true;
  let conn: Connection;
  try {
    conn = new Connection(who, trip.room ?? '', !!g, g?.mode, !!trip.resume,
    g ? { public: g.public, slots: g.slots, settings: g.settings, gameName: g.name, month: g.month } : { gameName: was?.name, public: crossing && !was ? false : !was?.private });
  } catch { recover('Could not connect to the server.'); return; }
  function recover(reason: string): void {
    busy = false;
    d.pause(false);
    if(crossing && cover){
      cover.textContent=reason+' ';
      const retry=document.createElement('button');
      retry.textContent='Retry crossing';
      retry.onclick=()=>launch(d,who,trip);
      cover.append(retry);
      return;
    }
    if (wasHidden) {
      show(reason);
      d.loading.dataset.title = 'Connection failed';
      d.loading.classList.add('load-error');
      return;
    }
    document.documentElement.dataset.splashSeason = menuSeason;
    d.front.hidden = false;
    d.loading.hidden = true;
    d.error(reason);
  }
  let started = false;
  conn.onClose = (reason) => {
    busy = false;
    // No reason: the server ended this character's game (dead for good, or inside): back to the front,
    // where their card says so.
    // (Checked out: once the card's been shown, lobby/checkOutExit.ts.)
    if (started && !reason) { void exitHeld().then(() => { location.hash = ''; location.reload(); }); return; }
    if (started) { alert(reason); location.reload(); return; }
    conn.close();
    recover(reason);
  };
  const off = conn.on((m) => {
    if (m.t === 'reject') { conn.close(); off(); recover(m.reason); return; }
    if (m.t !== 'welcome') return;
    started = true;
    setDaysPerMonth(m.dpm); // this game's months (shared/calendar.ts): the date, seasons and weather shown

    if (m.cd !== undefined) document.documentElement.dataset.splashSeason = dateOf(m.cd).season;
    off();
    if(!crossing)d.leaving();
    history.replaceState(null, '', `#${m.room}`);
    show(`Loading the city for ${m.room}…`);
    loadAt(0.35);
    // Let the loading screen paint (and the models arrive) before the game sets up.
    void Promise.all([loadGame(), d.modelsReady()]).then(async ([{ Game }]) => {
      show('Entering the city…');
      loadAt(0.85);
      await new Promise<void>(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
      history.replaceState(null, '', withMark(false));
      const city = await Game.city(m.seed, crossing?undefined:await d.backdrop?.handOver(), m.suburbanLayout ?? 1, m.landscape);
      const before=new Set(Array.from(document.body.children));
      const game = new Game(conn, m.id, m.room, () => { location.hash = ''; location.reload(); }, city);
      show('Preparing the first frame…');
      const panels=Array.from(document.body.children).filter(el=>!before.has(el));
      conn.onTravel=code=>{
        const curtain=document.createElement('div');
        curtain.id='town-transition';
        curtain.style.cssText='position:fixed;inset:0;z-index:99999;background:#101820;color:#fff;display:grid;place-content:center;gap:16px;font:600 18px system-ui';
        document.body.append(curtain);
        const arrival=game.changeTown();
        delete (window as unknown as {__game?: Game}).__game;
        for(const panel of panels)panel.remove();
        busy=false;
        launch(d,who,{room:code,resume:true,arrival});
      };
      await game.start(trip.arrival);
      if(crossing && cover){
        const ready=()=>{
          if(!d.loading.hidden){requestAnimationFrame(ready);return;}
          try{sessionStorage.removeItem('gridlock.crossing');}catch{}
          cover.animate([{opacity:1},{opacity:0}],{duration:280}).finished.then(()=>cover.remove());
        };
        requestAnimationFrame(ready);
      }
      game.setVoice(who.voice);
      (window as unknown as { __game: Game }).__game = game; // dev/debug hook
      // Game dismisses the overlay after rendering the first playable frame.
    }).catch((e: unknown) => gameGone(d, conn, e));
  });
}
