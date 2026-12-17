import { LEVELS, PRESETS, preset, type Landscape } from '../../../shared/landscape';
// Games: the games your character has played in (their names, when you last played, and who's
// there now, live from the server; empty ones reopen), and starting a game of your own (its name,
// mode, who can join, how many, its server settings).
import { MODES, type PlayedGame, RULES, UNIVERSE } from '../../../shared/packs';
import type { RoomListing } from '../../../shared/protocol';
import { ago, age, card, el, type Front, list, type NewGame } from '../context';
import type { Row, Screen } from '../menu';
import { fetchHoldings, type Held, heldLines, LiveRooms } from '../rooms';
import { cleanGameName, cleanSettings, defaultSettings, GAME_NAME_MAX, gameName, type RoomSettings, SETTINGS } from '../../../shared/roomSettings';
import { gamesOf } from '../../lobby/characterStore';
import { checkGames, gameListScreen } from './gameList';
import { REGIONS, nextRegion } from '../../../shared/regions';
import { actualMonthLabel, calendarFor, calendarSpec, dateOf, monthLengthLabel, nextMonthLength, REAL_MONTHS, realMonth, seasonOf, shiftToMonth } from '../../../shared/calendar';

const PREFS = 'gridlock.newGame';
/** How many of their games the list shows. */
const LISTED = 8;

function loadPrefs(): NewGame & { settings: RoomSettings } {
  const d = { mode: MODES[0]?.id ?? 'free', public: true, slots: RULES.maxPlayers, settings: defaultSettings() };
  try {
    const p = JSON.parse(localStorage.getItem(PREFS) ?? '{}') as Partial<NewGame>;
    return {
      mode: MODES.some((m) => m.id === p.mode) ? p.mode! : d.mode,
      // (Every new game starts public: a private one is chosen each time, never remembered.)
      public: d.public,
      slots: Math.max(2, Math.min(RULES.maxPlayers, Math.floor(Number(p.slots) || d.slots))),
      settings: cleanSettings(p.settings),
      // (No month: a new game starts in this month, unless one's picked for it, never remembered.)
    };
  } catch { return d; }
}
// (Each game gets a name and a month of its own, and starts public: none is kept for the next.)
const savePrefs = (g: NewGame) => { try { localStorage.setItem(PREFS, JSON.stringify({ ...g, name: undefined, public: undefined, month: undefined })); } catch { /* private window */ } };

const modeOf = (id: string) => MODES.find((m) => m.id === id);
const wrap = (i: number, n: number) => ((i % n) + n) % n;
const day = (t: number) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export function gamesScreen(f: Front): Screen {
  const g = loadPrefs();
  const who = f.character();
  // (Read each time: a game removed or deleted comes off it.)
  const mine = (): PlayedGame[] => { const c = f.character(); return c ? gamesOf(c).slice(0, LISTED) : []; };
  const live = new LiveRooms(() => mine().map((x) => x.code));
  live.tick();
  // Games their hosts deleted come off the list (server/deleteGame.ts).
  if (who) void checkGames(who).then(() => f.menu.refresh());
  // What they hold in each (server/holdings.ts), as of each game's last save.
  let held: Record<string, Held[]> = {};
  if (who) void fetchHoldings(who.id).then((h) => { if (h) { held = h; f.menu.refresh(); } });
  const set = (patch: Partial<NewGame>) => { Object.assign(g, patch); savePrefs(g); };
  // (None chosen: the real month, on the host's clock. The game starts on its 1st either way.)
  const terrain=()=>g.settings.landscape;
  const change=(patch:Partial<Landscape>)=>set({settings:{...g.settings,landscape:{...terrain(),...patch}}});
  const severity=(key:keyof Landscape,label:string,help:string):Row=>({
    label,value:()=>terrain()[key] ? terrain()[key]+'%' : 'Off',
    step:d=>change({[key]:Math.max(0,Math.min(100,terrain()[key]+5*d))}),
    detail:()=>card(label,[help,'Adjust in 5% steps. The map is fixed when you start the game.']),
  });
  const terrainRows:Row[]=UNIVERSE.id==='bayhaven'?[
    {group:'Map terrain',label:'Elevation preset',value:()=>PRESETS[preset(terrain().elevation)],
      step:d=>change({elevation:LEVELS[wrap(preset(terrain().elevation)+d,LEVELS.length)]}),
      detail:()=>card('Elevation preset',['Flat keeps town level. Plains adds gentle grades. Hilly raises neighborhoods and rural ridges. Mountainous gives the steepest climbs.','Coastal curves and river bends are independent.'])},
    severity('elevation','Elevation strength','Controls the rise of streets, terraces and countryside. Flat still preserves curbs, bridge ramps and tidal beaches.'),
    severity('coast','Coastal curves','Adjust how far beaches extend into the sea or curve back into coves. Off keeps a straight beach.'),
    severity('river','River bends','Adjust the banks and width of the river between crossings. Off keeps a straight channel.'),
  ]:[];
  const startMonth = () => g.month ?? realMonth();
  const monthName = () => calendarSpec().months[startMonth() - 1] ?? '';
  // (What's typed, cleaned as the server will store it: shared/roomSettings.ts cleanGameName.)
  const ownName = () => gameName(cleanGameName(g.name), who?.name ?? '');

  const yours = (x: PlayedGame, first: boolean): Row => {
    const r: RoomListing | undefined = live.rooms.find((y) => y.code === x.code);
    // (Going now: under its name, or its host's now. Not: as it was last called.)
    const name = r ? gameName(r.name, r.host) : x.name || `Game ${x.code}`, mode = modeOf(r?.mode || x.mode)?.name;
    const now = (!live.loaded ? 'Checking…' : r && r.players ? `${r.players} of ${r.max} there now` : 'Nobody there') + (r?.cheats ? ' · Cheats used' : '');
    return {
      group: first ? 'Your games' : undefined, label: name,
      sub: `Last played ${ago(x.at)} · ${now}`,
      off: !!r && r.players >= r.max,
      act: () => f.join(x.code, true),
      detail: () => {
        const mineHere = heldLines(held[x.code] ?? []);
        return card(name, [
          `${mode ? `${mode} · ` : ''}code ${x.code}`,
          `Last played ${ago(x.at)} · first ${day(x.first)}`,
          r && r.players ? `Going ${age(r.since)} · hosted by ${r.host}` : 'Everyone has left. Going back opens it again, private, with you in it.',
        ], r && r.players ? list(r.names) : null, ...(mineHere.length ? [el('h4', '', 'Yours here'), list(mineHere)] : []));
      },
    };
  };

  const manage: Row = {
    label: 'Delete or remove games',
    act: () => f.menu.push(gameListScreen(f)),
    detail: () => card('Delete or remove games', ['Delete a game you host, for everyone, once nobody is in it.', 'Or take someone else\'s game off your list.']),
  };

  const newGame = (): Row[] => [
    {
      group: 'New game', label: 'Name',
      input: { placeholder: gameName('', who?.name ?? ''), max: GAME_NAME_MAX, wide: true, value: g.name ?? '',
        change: (t) => { g.name = t; f.menu.resub(); }, enter: (t) => { g.name = t; f.menu.refresh(); } },
      detail: () => card('Name', ['What the game is called in Multiplayer and in everyone\'s list of their games.', `Left empty, it goes by its host's name: ${gameName('', who?.name ?? '')}.`]),
    },
    {
      label: 'Mode', value: () => modeOf(g.mode)?.name ?? g.mode,
      step: (d) => set({ mode: MODES[wrap(MODES.findIndex((m) => m.id === g.mode) + d, MODES.length)].id }),
      detail: () => card(modeOf(g.mode)?.name ?? 'Mode', [modeOf(g.mode)?.blurb ?? '']),
    },
    {
      label: 'Who can join', value: () => (g.public ? 'Anyone' : 'Invite only'),
      step: () => set({ public: !g.public }),
      detail: () => card(g.public ? 'Public game' : 'Private game', g.public
        ? ['Listed in Multiplayer: anyone can join while there\'s room.', 'You can make it private in the game, from the menu\'s Online page.']
        : ['Not listed. Players need the code or an invite link.', 'You can make it public in the game, from the menu\'s Online page.']),
    },
    {
      label: 'Players', value: () => `${g.slots}`,
      step: (d) => set({ slots: Math.max(2, Math.min(RULES.maxPlayers, g.slots + d)) }),
      detail: () => card('Players', [`Up to ${g.slots} in the game, you included.`]),
    },
    {
      // The calendar the game starts on (shared/calendar.ts): its season, daylight and weather.
      label: 'Starting month', value: monthName,
      step: (d) => set({ month: wrap(startMonth() - 1 + d, 12) + 1 }),
      detail: () => card(monthName(), [`The game starts on ${monthName()} 1, in ${seasonOf(startMonth())}: its daylight and weather, and in the depths of winter, snow on the ground.`, 'Left be, it\'s the month it is now.']),
    },
    {
      label: 'US region', value: () => REGIONS[g.settings.region].name,
      step: d => set({ settings: { ...g.settings, region: nextRegion(g.settings.region,d) } }),
      detail: () => card('US region', ['Sets local fish, foliage, bird populations and weather. Older worlds start in the Mid-Atlantic.']),
    },
    ...terrainRows,
    {
      group: 'Game rules', label: 'Days per month', value: () => monthLengthLabel(g.settings.daysPerMonth),
      sub: () => {
        if (g.settings.daysPerMonth !== REAL_MONTHS) return 'Fixed length for every month';
        const spec = calendarFor(REAL_MONTHS);
        return actualMonthLabel(dateOf(shiftToMonth(0, startMonth(), spec), 0, spec));
      },
      step: (d) => set({ settings: { ...g.settings, daysPerMonth: nextMonthLength(g.settings.daysPerMonth, d) } }),
      detail: () => card('Days per month', ['Actual calendar follows each month, including February in leap years. You can also choose a fixed length from 1 to 31 game days.', 'The host can change this in the Online menu.']),
    },
    // The game's rules (shared/roomSettings.ts): yours to change later from the menu's Online page.
    ...SETTINGS.map((s): Row => ({
      label: s.label, value: () => (g.settings[s.key] ? s.on : s.off),
      step: () => set({ settings: { ...g.settings, [s.key]: !g.settings[s.key] } }),
      detail: () => card(s.label, [s.about, 'As host you can change it in the game, from the menu\'s Online page.']),
    })),
    {
      label: 'Start game', sub: () => `${ownName()} · ${modeOf(g.mode)?.name ?? ''} · ${g.public ? 'public' : 'private'} · ${g.slots} players`,
      act: () => f.create({ ...g, name: cleanGameName(g.name), month: startMonth() }),
      detail: () => card('Start game', [`${ownName()}: a new game of ${UNIVERSE.name} with you as host.`, 'Others join with its code, an invite link, or from Multiplayer if it\'s public.']),
    },
  ];

  return {
    title: 'Games',
    rows: () => {
      const games = mine();
      return [...games.map((x, i) => yours(x, i === 0)), ...(games.length ? [manage] : []), ...newGame()];
    },
    tick: () => live.tick(),
  };
}
