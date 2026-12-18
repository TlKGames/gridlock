import { cityPlan } from '../../../shared/world/geography';
import { generationFor, LANDMARKS, landmarks, type Landmark, CLASSIC_SEED, parseCitySeed, LEVELS, PRESETS, preset, type Landscape } from '../../../shared/landscape';
// Games: the games your character has played in (their names, when you last played, and who's
// there now, live from the server; empty ones reopen), and starting a game of your own (its name,
// mode, who can join, how many, its server settings).
import { MODES, type PlayedGame, RULES, UNIVERSE } from '../../../shared/packs';
import type { RoomListing } from '../../../shared/protocol';
import { ago, age, card, el, type Front, list, type NewGame } from '../context';
import type { Row, Screen } from '../menu';
import { fetchHoldings, type Held, heldLines, LiveRooms } from '../rooms';
import { cleanGameName, cleanSettings, defaultSettings, GAME_NAME_MAX, gameName, lastView, type RoomSettings, SETTINGS } from '../../../shared/roomSettings';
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
  const severity=(key:'coast'|'elevation'|'river',label:string,help:string):Row=>({
    label,value:()=>key==='river' || terrain()[key] ? terrain()[key]+'%' : 'Off',
    step:d=>change({[key]:Math.max(0,Math.min(100,terrain()[key]+5*d))}),
    detail:()=>card(label,[help,'Adjust in 5% steps. The map is fixed when you start the game.']),
  });
  const terrainRows:Row[]=UNIVERSE.id==='bayhaven'?[
    {group:'Map terrain',label:'Elevation preset',value:()=>PRESETS[preset(terrain().elevation)],
      step:d=>change({elevation:LEVELS[wrap(preset(terrain().elevation)+d,LEVELS.length)]}),
      detail:()=>card('Elevation preset',['Flat keeps town level. Plains adds gentle grades. Hilly raises neighborhoods and rural ridges. Mountainous gives the steepest climbs.','Coastal curves and river bends are independent.'])},
    severity('elevation','Elevation strength','Controls the rise of streets, terraces and countryside. Flat still preserves curbs, bridge ramps and tidal beaches.'),
    severity('coast','Coastal curves','Adjust how far beaches extend into the sea or curve back into coves. Off keeps a straight beach.'),
    severity('river','River bends','At 0%, generated cities keep gentle bends and Classic Bayhaven has straight riverbanks. Increase the percentage for stronger bends.'),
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

  const layouts = ['Classic Bayhaven', 'Random City', 'Custom Seed'];
  let layout = UNIVERSE.id === 'bayhaven' ? 1 : 0;
  let custom = '';
  const modes = ['Seed','On','Off'] as const;
  const choices: Partial<Record<Landmark,typeof modes[number]>> = {};
  const previewSeed = () => layout===1 ? undefined : layout===0 ? CLASSIC_SEED : parseCitySeed(custom);
  const sites: Screen = {
    title: 'Map landmarks',
    rows: () => landmarks.map((key):Row=>({
      label: LANDMARKS[key], value:()=>{
        const seed=previewSeed();
        if(choices[key] && choices[key]!=='Seed')return choices[key]!;
        if(seed===undefined)return 'Seed';
        return generationFor(seed)?.omit?.includes(key) ? 'Seed · Off' : 'Seed · On';
      },
      step:d=>{ choices[key]=modes[wrap(modes.indexOf(choices[key] ?? 'Seed')+d,modes.length)]; },
      detail:()=>card(LANDMARKS[key],[
        'Seed lets the city decide. Classic Bayhaven includes every landmark by default.',
        'On reserves space for this landmark. Off frees the land for other uses. Match these choices when sharing a seed.',
      ]),
    })),
  };
  const cityRows = (): Row[] => UNIVERSE.id !== 'bayhaven' ? [] : [
    { group: 'City', label: 'Layout', value: () => layouts[layout],
      step: d => { layout = wrap(layout + d, layouts.length); },
      detail: () => card(layouts[layout], [layout === 0 ? 'Original Bayhaven streets and districts (1337).' :
        layout === 1 ? 'Generate a new city each time. Find its seed in Online to share it.' :
        'Enter a whole number from 0 to 4294967295. Match terrain settings to recreate the same landscape.']) },
    ...(layout === 2 ? [{
      label: 'City seed', input: { placeholder: '0–4294967295', max: 10, wide: true, value: custom,
        change: (t:string) => { custom=t; f.menu.resub(); }, enter: (t:string) => { custom=t; f.menu.refresh(); } },
      sub: () => {
        const seed=parseCitySeed(custom);
        if(seed===undefined)return 'Enter a number from 0 to 4294967295';
        if(seed===CLASSIC_SEED)return 'Classic Bayhaven';
        const plan=cityPlan(seed,g.settings.region,terrain().river),v=plan.valley!;
        const edge=['North','East','South','West'];
        return plan.name+' · River '+edge[v.from]+' to '+edge[v.to];
      },
    }] : []),
    { label:'Map landmarks', act:()=>f.menu.push(sites),
      sub:()=>landmarks.filter(k=>choices[k] && choices[k]!=='Seed').length+' overrides · '+landmarks.length+' landmarks' },
  ];
  const start = () => {
    let seed = layout === 2 ? parseCitySeed(custom) : CLASSIC_SEED;
    if (seed === undefined) return;
    if (layout === 1) {
      do { seed = crypto.getRandomValues(new Uint32Array(1))[0]; } while (seed === CLASSIC_SEED);
    }
    const landscape = { ...terrain() };
    delete landscape.generation;
    const generation = generationFor(seed,choices,g.settings.region);
    if(generation) landscape.generation=generation;
    f.create({ ...g, settings: { ...g.settings, landscape }, name: cleanGameName(g.name), month: startMonth() });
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
      detail: () => card('US region', ['Sets new city borders, fish, foliage, birds and weather. Older worlds start in the Mid-Atlantic.']),
    },
    ...cityRows(),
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
      sub: () => lastView(g.settings, s.key) ? 'At least one camera must stay on' : '',
      step: () => {
        if (!lastView(g.settings, s.key)) set({ settings: { ...g.settings, [s.key]: !g.settings[s.key] } });
      },
      detail: () => card(s.label, [s.about, 'As host you can change it in the game, from the menu\'s Online page.']),
    })),
    {
      label: 'Start game', sub: () => layout === 2 && parseCitySeed(custom) === undefined ? 'Enter a valid city seed first' : `${ownName()} · ${modeOf(g.mode)?.name ?? ''} · ${g.public ? 'public' : 'private'} · ${g.slots} players`,
      act: start,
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
