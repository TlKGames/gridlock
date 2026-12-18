// The front end (docs/FRONTEND.md): Bayhaven live behind a menu column (front/backdrop.ts,
// front/menu.ts), the screens in front/screens, the chosen character in the corner, and out into a
// game through front/launch.ts. Loaded by the boot (main.ts) once the universe is installed.
import './style.css';
import { MODES, RULES } from '../shared/packs';
import { lockedBy } from '../shared/hardcore';
import { Backdrop } from './front/backdrop';
import { drawNews as drawNewsCard, drawWho as drawWhoCard } from './front/cards';
import { loadNews } from './front/news';
import { loadAt } from './front/loadBar';
import { type Front, isCode } from './front/context';
import './front/front.css';
import './front/phone.css';
import { watchPhone } from './front/phone';
import { launch, type LaunchDeps, type Trip, warmGame } from './front/launch';
import { Menu } from './front/menu';
import { TitleOpening } from './front/titleOpening';
import { Portrait } from './front/portrait';
import { charactersScreen } from './front/screens/characters';
import { loadInfoScreens, mainScreen } from './front/screens/main';
import { checkGames } from './front/screens/gameList';
import { uiSound } from './front/uiSound';
import { builderScreen } from './front/builder/builder';
import { loadCharacters } from './lobby/characterStore';
import { createCharacter, deleteCharacter, startOverCharacter, syncCharacters } from './lobby/serverCharacters';
import { takeFreshRecovery } from './lobby/account';
import { offerRecovery } from './front/screens/account';
import { createNext } from './lobby/checkOutExit';
import { loadModels } from './render/models';

// Only the exterior scenery is needed for the title. Joining starts the gameplay models.
const models = loadModels();
loadAt(0.35);
// The city's drawing code downloads alongside the models, not after them (front/backdrop.ts and
// the game import it once the models are in).
void import('./render/cityScene').catch(() => { /* the backdrop's own import reports it */ });

const $ = (id: string) => document.getElementById(id)!;
const front = $('front'), errorEl = $('fr-error'), who = $('fr-who'), news = $('fr-news');
const SEL_KEY = 'gridlock.char';
const pref = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } },
};

/** ?play=Name joins straight away as this account's character of that name (dev and testing). */
const guest = new URLSearchParams(location.search).get('play');
const hash = location.hash.replace('#', '').toUpperCase();

const characters = () => loadCharacters().sort((a, b) => b.lastPlayed - a.lastPlayed);
let errTimer = 0;
const showError = (text: string) => {
  errorEl.textContent = text;
  clearTimeout(errTimer);
  errTimer = window.setTimeout(() => { errorEl.textContent = ''; }, 7000);
};

const menu = new Menu($('fr-col'), $('fr-detail'));
const opening = guest ? null : new TitleOpening(front, menu);
// Once the menu's in view, the game's code and models download behind it while the player chooses,
// so joining needs only the connection and the city's last pieces.
if (opening) {
  opening.onReveal = () => {
    const later = (go: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(go, { timeout: 3000 }) : setTimeout(go, 1500));
    later(() => { warmGame(); models.warm(); });
  };
}
const backdrop = opening && new Backdrop($('view') as HTMLCanvasElement, $('fr-veil'), opening);
menu.sound = uiSound;
// The character beside every menu (front/portrait.ts), following the screens.
const portrait = new Portrait(front, menu, () => f.character());
menu.onScreen = () => portrait.update();
watchPhone(() => portrait.update());
const resized = () => portrait.update();
window.addEventListener('resize', resized);
const deps: LaunchDeps = { backdrop, front, loading: $('loading'), modelsReady: models.all, error: showError,
  pause: on => { menu.paused = on; },
  leaving: () => {
    opening?.reveal('join');
    backdrop?.stop();
    window.removeEventListener('resize', resized);
    menu.stop();
    portrait.dispose();
  } };

const f: Front = {
  menu,
  invite: isCode(hash) ? hash : '',
  characters,
  character() {
    // Never one who's dead for good (shared/hardcore.ts): the next one who can play.
    const all = characters().filter((c) => !lockedBy(c.fate));
    return all.find((c) => c.id === pref.get(SEL_KEY)) ?? all[0] ?? null;
  },
  select(id) { pref.set(SEL_KEY, id); drawWho(); menu.refresh(); portrait.update(); pruneGames(); },
  preview: (c) => portrait.preview(c),
  join(code, resume = false) { go({ room: code, resume }); },
  create(g) { go({ create: g }); },
  newCharacter,
  async remove(id) {
    const why = await deleteCharacter(id);
    if (why) { showError(why); return; }
    drawWho();
    if (characters().length) menu.refresh(); else menu.home();
    portrait.update();
  },
  async startOver(id) {
    const c = characters().find((x) => x.id === id);
    if (!c) return;
    const why = await startOverCharacter(id);
    if (why) { showError(`${c.name}: ${why}`); return; }
    drawWho();
    menu.refresh();
    portrait.update();
  },
  error: showError,
};

function go(trip: Trip): void {
  const c = f.character();
  if (!c) { showError(characters().length ? 'Nobody you have can play right now. Make a new character.' : 'Make a character first.'); return; }
  // Brought from before accounts under a name someone else has: a new name first (it's claimed under it).
  if (c.claim === 'name') { showError(`Another player has the name ${c.name}. Pick a new one for them.`); menu.push(builderScreen(f, c)); return; }
  errorEl.textContent = '';
  launch(deps, c, trip);
}

/** The character you'll play as (choosing it opens Characters), and the latest update (What's new):
 *  front/cards.ts. */
const drawWho = () => drawWhoCard(who, f.character());
const drawNews = () => drawNewsCard(news);

/** Games the chosen character's hosts deleted come off their list and Continue (front/screens/gameList.ts). */
function pruneGames(): void {
  const c = f.character();
  if (c) void checkGames(c).then(() => menu.refresh());
}

/** The character builder (front/builder). */
function newCharacter(): void {
  menu.push(builderScreen(f));
}

/** This browser's account and its characters from the server (made silently the first time; the
 *  browser's characters from before accounts claimed into it): lobby/serverCharacters.ts. */
const synced = syncCharacters().then((why) => {
  if (why) showError(why);
  drawWho();
  menu.refresh();
  portrait.update();
  return why;
});

function crossingCharacter(){
  try{
    const saved=sessionStorage.getItem('gridlock.crossing');
    sessionStorage.removeItem('gridlock.crossing');
    const trip=JSON.parse(saved??'null');
    if(isCode(hash)&&trip?.code===hash)return trip.id;
  }catch{}
}
const traveller=crossingCharacter();
if(traveller){
  void synced.then(()=>{
    const c=characters().find(x=>x.id===traveller);
    if(c)launch(deps,c,{room:hash,resume:true});
    else showError('Select your travelling character and join '+hash+'.');
  });
}else if (guest) {
  // ?play=Name (dev and testing): this account's character of that name, made if there's none.
  front.hidden = true;
  void synced.then(async () => {
    const mine = characters().find((c) => c.name.toLowerCase() === guest.toLowerCase() && !c.claim);
    const c = mine ?? await createCharacter(guest, undefined);
    if (typeof c === 'string') { front.hidden = false; showError(c); return; }
    launch(deps, c, isCode(hash) ? { room: hash } : { create: { mode: MODES[0]?.id ?? 'free', public: true, slots: RULES.maxPlayers } });
  });
} else {
  drawWho();
  drawNews();
  who.addEventListener('click', () => { if (menu.screen?.title !== 'Characters') menu.push(charactersScreen(f)); });
  news.addEventListener('click', () => void import('./front/screens/whatsNew').then((m) => { menu.push(m.whatsNewScreen(menu)); drawNews(); }));
  menu.push(mainScreen(f));
  pruneGames();
  // Load-time marks (scripts/front-load.ts, docs/PLAN.md "Performance pass"): the menus are up,
  // the city's scenery models are in, the city's first frame (front/backdrop.ts).
  performance.mark('front:menu');
  (window as unknown as { __front: unknown }).__front = { menu, backdrop, f }; // dev/debug hook
  // The city starts once its scenery is in. Joining takes over this same exterior.
  void models.scenery.then(() => {
    performance.mark('front:models');
    loadAt(0.6);
    // The patch notes (front/news.ts) download while the city builds; the news card and the
    // What's new row fill in when they land.
    void loadNews().then(() => { drawNews(); menu.refresh(); }).catch(() => { /* the card stays hidden */ });
    void loadInfoScreens().catch(() => { /* fetched again when chosen */ });
    return backdrop!.start();
  });
  // No characters yet (once the server's said), or one just checked out (lobby/checkOutExit.ts):
  // straight to the creator.
  const next = createNext();
  void synced.then(() => { if ((next || !characters().length) && menu.screen?.title !== 'New character') newCharacter(); });
  // A new account's login and recovery code, shown once (front/screens/account.ts).
  void synced.then(() => offerRecovery(f, takeFreshRecovery()));
}
