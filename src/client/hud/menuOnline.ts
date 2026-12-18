import { cityPlan } from '../../shared/world/geography';
import { LANDMARKS, PRESETS, preset } from '../../shared/landscape';
// Menu › Online: this game's room code (choosing it copies it), who can join, invite links, and the
// game rules (shared/roomSettings.ts) the host switches and everyone else sees.
import { actualMonthLabel, calendarFor, dateOf, DAYS_PER_MONTH, monthLengthLabel, REAL_MONTHS } from '../../shared/calendar';
import { UNIVERSE } from '../../shared/packs';
import { lastView, type RoomSettings, SETTINGS } from '../../shared/roomSettings';
import { copyText, inviteRows } from './inviteLinks';
import type { MenuRow } from './menuModal';

import { REGIONS, nextRegion } from '../../shared/regions';
export interface OnlineDeps {
  code: string;
  /** Public or private, and whether you're the host (who can switch it). */
  privacy: () => { public: boolean; host: boolean } | null; setPublic: (pub: boolean) => void;
  /** The game's rules: the host switches them. */
  calendarDay: () => number;
  settings: () => RoomSettings | null; setSetting: (patch: Partial<RoomSettings>) => void;
  /** Cheats have been used in this game (for the rest of its life). */
  cheats?: () => boolean;
}

function actualMonth(d: OnlineDeps, days: number): string {
  return actualMonthLabel(dateOf(d.calendarDay(), 0, calendarFor(days)));
}

/** Browsing lengths leaves the room date alone until the host chooses one. */
export function monthLengthRows(d: OnlineDeps, done: () => void): MenuRow[] {
  const s = d.settings();
  if (!s) return [];
  const month = actualMonth(d, s.daysPerMonth);
  const host = !!d.privacy()?.host;
  return DAYS_PER_MONTH.map(days => ({
    name: monthLengthLabel(days), sub: days === REAL_MONTHS ? month : undefined,
    fixed: days === s.daysPerMonth ? 'Selected' : undefined,
    disabled: !host,
    onClick: () => {
      if (d.privacy()?.host && days !== d.settings()?.daysPerMonth) d.setSetting({ daysPerMonth: days });
      done();
    },
  }));
}

/** The page's rows; made once per menu, so the invite links and "Copied" keep between redraws. */
export function onlineRows(d: OnlineDeps, chooseLength: () => void): () => MenuRow[] {
  const invites = inviteRows(d.code, UNIVERSE.id);
  let copiedUntil = 0;
  const copyCode = async () => { if (await copyText(d.code)) copiedUntil = Date.now() + 3000; };
  return () => {
    const p = d.privacy(), host = !!p?.host;
    const rows: MenuRow[] = [{ group: 'This game', name: 'Room code', fixed: Date.now() < copiedUntil ? 'Copied' : d.code, onClick: () => void copyCode() }];
    // (The words the front end's new game uses: front/screens/games.ts.)
    if (p) rows.push({ group: 'This game', name: 'Who can join', disabled: !host,
      value: { kind: 'select', text: p.public ? 'Anyone' : 'Invite only', step: () => d.setPublic(!p.public) } });
    // Marked for good once anyone's used a cheat, as the Multiplayer list shows it.
    if (d.cheats?.()) rows.push({ group: 'This game', name: 'Cheats', fixed: 'Cheats used' });
    rows.push(...invites());
    const s = d.settings();
    if (s) rows.push({group:'Game rules',name:'US region',disabled:!host, sub:'Weather, foliage, shorebirds and fish',
      value:{kind:'select',text:REGIONS[s.region].name,step:dir=>d.setSetting({region:nextRegion(s.region,dir)})}});
    if (s?.landscape && UNIVERSE.id==='bayhaven') {
      const {elevation,coast,river,generation}=s.landscape;
      const seed=String(generation?.seed ?? 1337);
      rows.push({group:'Game rules',name:'City seed',fixed:seed,sub:(generation && generation.seed!==1337 ? cityPlan(generation.seed).name : 'Bayhaven')+' · Select to copy',onClick:()=>{void copyText(seed);}});
      const region = generation?.region ? REGIONS[generation.region].name : 'Non-regional';
      const generator = generation ? 'v' + generation.version : 'Classic';
      const recipe = [
        'City seed ' + seed, 'Generator ' + generator, 'Map region ' + region,
        'Elevation ' + elevation + '%', 'Coastal curves ' + coast + '%', 'River bends ' + river + '%',
        'Excluded landmarks: ' + (generation?.omit?.map(k => LANDMARKS[k]).join(', ') || 'none'),
      ].join(' · ');
      rows.push({ group: 'Game rules', name: 'Map recipe', fixed: region + ' · ' + generator,
        sub: 'Fixed at creation · Select to copy map settings', onClick: () => { void copyText(recipe); } });
      if(generation?.omit?.length)rows.push({group:'Game rules',name:'Excluded landmarks',fixed:String(generation.omit.length),
        sub:generation.omit.map(k=>LANDMARKS[k]).join(', ')});
      rows.push({group:'Game rules',name:'Map terrain',fixed:PRESETS[preset(elevation)]+' · '+elevation+'%',
        sub:'Coastal curves '+coast+'% · River bends '+river+'% · Set at creation'});
    }
    if (s) rows.push({ group: 'Game rules', name: 'Days per month', disabled: !host,
      fixed: monthLengthLabel(s.daysPerMonth), onClick: chooseLength,
      sub: s.daysPerMonth === REAL_MONTHS ? actualMonth(d, s.daysPerMonth) : 'Fixed length for every month' });
    if (s) for (const spec of SETTINGS) {
      const on = s[spec.key], locked = lastView(s, spec.key);
      const flip = () => { if (!locked) d.setSetting({ [spec.key]: !on }); };
      // On / Off is a toggle; any other pair of choices (Everyone / Their choice) a selector.
      const toggle = spec.on === 'On' && spec.off === 'Off';
      rows.push({ group: 'Game rules', name: spec.label, disabled: !host || locked,
        sub: locked ? 'At least one camera must stay on' : undefined,
        value: toggle ? { kind: 'toggle', on, set: flip } : { kind: 'select', text: on ? spec.on : spec.off, step: flip } });
    }
    return rows;
  };
}
