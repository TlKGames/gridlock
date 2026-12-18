// Cheats, dialed on the phone like GTA IV's (client hud/phoneKeypad.ts): each universe lists its
// numbers (Universe.cheats: number → command line) and this runs the commands: money, weapons, health,
// god mode, the wanted level, a vehicle, repairs, the time of day, the month, the weather, and teleporting (to your map
// waypoint, a place or district by name, or coordinates). However it's run (dialed on the phone, or
// typed at the console: systems/console.ts, whose typing and replies stay private), everyone in the
// game is told who used which cheat, and on whom, so nobody's fooled in a shared game; and from the
// first one on the game's marked as one where cheats were used (World.cheated).
import { CHEATS, DISTRICTS, ITEMS, itemIndex, VEHICLES, WANTED, WEAPONS, vehicleIndex } from '../../../shared/packs';
import { carried, stowItem } from '../items/gear';
import { onMap } from '../../../shared/world/cityTypes';
import type { Ped, Player, Vehicle } from '../entities';
import { giveWeapon, spawnVehicle, unseatPed } from '../factory';
import type { World } from '../world';
import { addHeat, clearHeat } from './wanted';
import { fixPart } from './mechanic';
import { setWeather } from './weather';
import { setSnow } from './roadSnow';
import { calendarSpec, dateOf, formatDate, shiftToMonth } from '../../../shared/calendar';
import { WEATHER_KINDS } from '../../../shared/world/weather';
import { forceStalk } from './stalker';
import { floats } from '../../../shared/sim/kinds';

/** A cheat: its arguments and what it does (the console's help), what its first argument can be
 *  (`words`: what the console's Tab steps through after it), and what it does. */
interface Cheat { args: string; about: string; words?: (w: World) => string[]; run: (w: World, pl: Player, me: Ped, a: string[]) => string }

/** The weapons a player can be handed (not a vehicle's own guns), by id. */
const handGuns = () => WEAPONS.filter((s) => !s.vehicleOnly).map((s) => s.id);

const COMMANDS: Record<string, Cheat> = {
  money: { args: '[amount]', about: 'Cash in hand (10,000 if no amount).', words: () => ['1000', '10000', '100000', '1000000'], run: (_w, pl, _me, [n]) => {
    const add = n === undefined ? 10000 : Math.round(Number(n));
    if (!Number.isFinite(add)) return 'Usage: money [amount]';
    pl.cash = Math.max(0, pl.cash + add);
    return `$${add.toLocaleString('en-US')} · you have $${pl.cash.toLocaleString('en-US')}`;
  } },
  guns: { args: '[name]', about: 'Every weapon, loaded (or one, by id or name).', words: handGuns, run: (w, pl, me, a) => {
    if (a.length) return COMMANDS.gun.run(w, pl, me, a);
    // A player carries what their gear has room for (docs/INVENTORY.md); the rest is left out.
    let left = 0;
    WEAPONS.forEach((s, i) => { if (!s.vehicleOnly && s.kind !== 'melee' && giveWeapon(me, i, s.clip * 6 || 10) < 0) left++; });
    return left ? `Every weapon you have room for, loaded (${left} wouldn't fit).` : 'Every weapon, loaded.';
  } },
  gun: { args: '<name> [ammo]', about: 'One weapon (by id or name).', words: handGuns, run: (_w, _pl, me, a) => {
    const ammo = Number(a[a.length - 1]);
    const name = (Number.isFinite(ammo) ? a.slice(0, -1) : a).join(' ');
    const i = find(WEAPONS.filter((s) => !s.vehicleOnly), name);
    if (i < 0) return `No weapon called "${name}". Try: ${WEAPONS.filter((s) => !s.vehicleOnly).map((s) => s.id).join(', ')}`;
    const s = WEAPONS.filter((s) => !s.vehicleOnly)[i];
    me.wi = giveWeapon(me, WEAPONS.indexOf(s), Number.isFinite(ammo) ? ammo : s.clip * 6 || 10);
    return s.name;
  } },
  ammo: { args: '', about: 'Refill every weapon you carry.', run: (_w, _pl, me) => {
    for (const h of me.weapons) { const s = WEAPONS[h.w]; if (s.clip > 0) { h.clip = s.clip; h.ammo = Math.max(h.ammo, s.clip * 6); } }
    return 'Ammo refilled.';
  } },
  item: { args: '<id> [n]', about: 'Items into your bag (bought: yours for good).', words: () => ITEMS.map((s) => s.id), run: (_w, pl, _me, [id, n]) => {
    const i = itemIndex(id ?? '');
    if (i < 0) return `No item called "${id ?? ''}". Try: ${ITEMS.map((s) => s.id).join(', ')}`;
    const got = stowItem(carried(pl.gear), i, Math.max(1, Math.floor(Number(n) || 1)), { bought: true, gear: pl.gear });
    return got ? `${got} × ${ITEMS[i].name}` : 'No room in your bag.';
  } },
  heal: { args: '', about: 'Full health and armor.', run: (_w, _pl, me) => { me.hp = me.spec.hp; me.armor = 100; me.burning = 0; return 'Healed, armor on.'; } },
  god: { args: '', about: 'Toggle taking no damage.', run: (_w, pl) => { pl.god = !pl.god; return pl.god ? 'God mode on.' : 'God mode off.'; } },
  wanted: { args: '<0..N | +1 | -1>', about: 'Set your wanted level (0 clears it), or raise or lower it.',
    words: () => ['+1', '-1', ...Array.from({ length: WANTED.length + 1 }, (_, i) => String(i))], run: (_w, pl, _me, [n = '0']) => {
    const by = /^[+-]/.test(n) ? pl.wanted : 0;
    const level = Math.max(0, Math.min(WANTED.length, by + Math.round(Number(n))));
    if (!Number.isFinite(level)) return `Usage: wanted <0..${WANTED.length}>`;
    clearHeat(pl);
    if (level > 0) addHeat(pl, WANTED[level - 1].heat);
    return level ? `Wanted level ${pl.wanted}.` : 'Wanted level cleared.';
  } },
  car: { args: '<name>', about: 'A vehicle beside you (by id or name); a boat on the water nearest you.', words: () => VEHICLES.map((v) => v.id), run: (w, _pl, me, a) => {
    const name = a.join(' ');
    const i = name ? find(VEHICLES, name) : vehicleIndex(VEHICLES.find((v) => v.roles.includes('traffic'))!.id);
    if (i < 0) return `No vehicle called "${name}". Try: ${VEHICLES.map((v) => v.id).join(', ')}`;
    const at = w.pedPos(me), heading = me.vehicle ? w.vehicles.get(me.vehicle)!.body.angle : me.aim;
    // Beside you (either side), else ahead or behind, where the whole of it fits; else the street.
    // A boat goes on the water: beside you if its whole hull fits there, else the nearest open water.
    const s = VEHICLES[i], c = Math.cos(heading), n = Math.sin(heading), afloat = floats(s);
    const hl = s.length / 2, hw = s.width / 2;
    const ok = afloat ? (x: number, y: number) => w.map.isWater(x, y) : (x: number, y: number) => clear(w, x, y);
    const fits = (x: number, y: number) => [[hl, hw], [hl, -hw], [-hl, hw], [-hl, -hw], [0, 0]]
      .every(([f, r]) => ok(x + c * f - n * r, y + n * f + c * r));
    const tries = [[0, hw + 2], [0, -hw - 2], [hl + 2.5, 0], [-hl - 2.5, 0], [0, hw + 5], [0, -hw - 5]]
      .map(([f, r]) => ({ x: at.x + c * f - n * r, y: at.y + n * f + c * r }));
    const spot = tries.find((p) => fits(p.x, p.y)) ?? (afloat ? waterNear(at.x, at.y, fits) : roadNear(w, at.x, at.y));
    if (!spot) return `No water near you for the ${s.name}. Go to the river or the coast.`;
    spawnVehicle(w, i, spot.x, spot.y, heading);
    return s.name;
  } },
  fix: { args: '', about: 'Repair the vehicle you\'re in.', run: (w, _pl, me) => {
    const v = me.vehicle ? w.vehicles.get(me.vehicle) : undefined;
    if (!v) return 'Get in a vehicle first.';
    fixPart(v, 'all'); v.dents = [0, 0, 0, 0]; v.burning = -1;
    return `${v.spec.name} repaired.`;
  } },
  time: { args: '<hh | hh:mm | hhmm>', about: 'Set the time of day (19, 19:30 or 1930).',
    words: () => ['00:00', '06:00', '09:00', '12:00', '15:00', '18:00', '21:00'], run: (w, _pl, _me, [t]) => {
    const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(t ?? '') ?? /^(\d{2})(\d{2})$/.exec(t ?? '');
    if (!m || Number(m[1]) > 23 || Number(m[2] ?? 0) > 59) return 'Usage: time <hh | hh:mm | hhmm>, e.g. time 22:30 or time 1930';
    w.gameMinutes = Number(m[1]) * 60 + Number(m[2] ?? 0);
    return `It's ${m[1].padStart(2, '0')}:${(m[2] ?? '00')}.`;
  } },
  month: { args: '<1-12 | name>', about: 'Set the month (the day and time stay); the season, daylight and weather follow.',
    words: () => calendarSpec().months.map((m) => m.toLowerCase()), run: (w, _pl, _me, [n]) => {
    const spec = w.calendar, q = (n ?? '').toLowerCase();
    const named = q.length >= 3 ? spec.months.findIndex((m) => m.toLowerCase().startsWith(q)) + 1 : 0;
    const month = named || Math.round(Number(n));
    if (!(month >= 1 && month <= 12)) return 'Usage: month <1-12 | name>, e.g. month 1 or month jan';
    w.calendarShift += shiftToMonth(w.calendarDay, month, spec);
    const d = dateOf(w.calendarDay, w.gameMinutes, spec);
    return `It's ${formatDate(d, spec)} ${d.year}: ${d.season}.`;
  } },
  choir: { args: '', about: 'The children\'s home choir comes caroling in the streets around you (in their season: their songs\' month).', run: (w, _pl, me) => {
    if (!w.choir?.spec) return 'No choir in this town.';
    if (w.choir.now) return 'The choir\'s already out.';
    if (!w.choir.songs().length) return 'Not the season for caroling.';
    const at = w.pedPos(me);
    return w.choir.goOut(at.x, at.y) ? 'Here comes the choir.' : 'Nowhere near here for them to sing (try a quiet neighborhood).';
  } },
  weather: { args: `<${WEATHER_KINDS.join(' | ')}>`, about: 'Change the weather.', words: () => [...WEATHER_KINDS], run: (w, _pl, _me, [k]) =>
    setWeather(w, (k ?? '').toLowerCase()) ? `The weather turns: ${k.toLowerCase()}.` : `Usage: weather <${WEATHER_KINDS.join(' | ')}>` },
  snow: { args: '<inches>', about: 'Lay snow on every street (up to 6 inches), and three times as much off them; 0 clears it.', run: (w, _pl, _me, [n]) => {
    const inches = Number(n);
    if (!(inches >= 0)) return 'Usage: snow <inches>, e.g. snow 6 or snow 0';
    return `${setSnow(w, inches)} inches on the streets.`;
  } },
  stalk: { args: '', about: 'Something loose in the city goes for someone you can see.', run: (w, _pl, me) =>
    forceStalk(w, w.pedPos(me)) ? 'Watch the street.' : 'Nobody in sight it would go for.' },
  tip: { args: '', about: 'The nearest sidewalk robot, on its side in front of you (for a while).', run: (w, _pl, me) => {
    let r: Ped | undefined, bd = 250;
    for (const p of w.peds.values()) {
      const d = Math.hypot(p.body.x - me.body.x, p.body.y - me.body.y);
      if (p.spec.rover && !p.dead && !p.vehicle && d < bd) { r = p; bd = d; }
    }
    if (!r) return 'No sidewalk robot near.';
    r.body.x = me.body.x + Math.cos(me.body.angle) * 1.8; r.body.y = me.body.y + Math.sin(me.body.angle) * 1.8;
    r.body.vx = r.body.vy = 0;
    r.down = Math.max(r.down, 60);
    return `${r.npcName ?? r.spec.name} is on its side in front of you.`;
  } },
  tp: { args: '[place | district | x y]', about: 'Teleport: to your map waypoint, or a place, district or point.',
    words: (w) => [...new Set([...(w.city.geography?.districts ?? DISTRICTS).map((d) => d.name), ...w.city.services.map((s) => s.name), ...w.city.properties.map((p) => p.name)])], run: (w, pl, me, a) => {
    const goal = target(w, pl, a);
    if (typeof goal === 'string') return goal;
    const spot = clear(w, goal.x, goal.y) ? goal : roadNear(w, goal.x, goal.y);
    teleport(w, me, spot.x, spot.y);
    return `Teleported${goal.name ? ` to ${goal.name}` : ''}.`;
  } },
};

/** A number dialed on the phone: runs its cheat, if it's one; what the handset shows. */
export function dial(w: World, pl: Player, number: string): string {
  const line = CHEATS[number.replace(/\D/g, '')];
  return line ? cheat(w, pl, line) : 'Number not in service';
}

/** Runs one command line (`money 10000`) on `pl` (`by` someone else: the console, systems/console.ts);
 *  what to tell whoever ran it. Everyone in the game hears of it, and the game's marked for good. */
export function cheat(w: World, pl: Player, line: string, by: Player = pl): string {
  const [word, ...args] = line.trim().split(/\s+/);
  const name = (word ?? '').toLowerCase();
  // Only the table's own entries (a typed `constructor` is no cheat).
  const c = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
  if (!c) return `Unknown cheat "${name}". Cheats: ${Object.keys(COMMANDS).join(', ')}`;
  const me = w.peds.get(pl.pid);
  if (!me || me.dead) return by === pl ? 'Not while you\'re dead' : `Not while ${pl.name}'s dead`;
  const said = c.run(w, pl, me, args);
  // Everyone hears of it: who, which (with what it was given) and on whom; on someone else, they're
  // told what came of it too.
  const what = [name, ...args].join(' '), on = by === pl ? '' : ` on ${pl.name}`;
  w.broadcast({ t: 'msg', kind: 'warn', text: `${by.name} used a cheat: ${what}${on}.` });
  if (by !== pl) pl.send({ t: 'msg', kind: 'info', text: said });
  if (!w.cheated) { w.cheated = true; w.broadcast({ t: 'cheats' }); }
  return said;
}

/** The cheats and what they do (the console's help). */
export const cheatList = () => Object.entries(COMMANDS).map(([k, c]) => `${k}${c.args ? ` ${c.args}` : ''}: ${c.about}`);

/** The cheats' names (what the console's Tab completes after `cheat`). */
export const cheatNames = () => Object.keys(COMMANDS);

/** What each cheat's first argument can be (the console's Tab after `cheat <name> `), by cheat. */
export function cheatWords(w: World): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [k, c] of Object.entries(COMMANDS)) if (c.words) out[k] = c.words(w);
  return out;
}

/** By id, then by name, then by a name containing it. */
function find(list: { id: string; name: string }[], q: string): number {
  const s = q.toLowerCase().replace(/[\s_-]/g, '');
  const norm = (t: string) => t.toLowerCase().replace(/[\s_-]/g, '');
  const exact = list.findIndex((x) => norm(x.id) === s || norm(x.name) === s);
  return exact >= 0 || !s ? exact : list.findIndex((x) => norm(x.name).includes(s) || norm(x.id).includes(s));
}

function target(w: World, pl: Player, a: string[]): { x: number; y: number; name?: string } | string {
  if (!a.length) return pl.waypoint ? { x: pl.waypoint[0], y: pl.waypoint[1], name: 'your waypoint' } : 'Set a waypoint on the map first (or tp <place | district | x y>).';
  if (a.length === 2 && a.every((s) => Number.isFinite(Number(s)))) {
    const [x, y] = a.map(Number);
    return onMap(x, y) ? { x, y } : 'Off the map.';
  }
  const q = a.join(' ');
  const places = [...w.city.services, ...w.city.properties];
  const p = find(places.map((pl, i) => ({ id: String(i), name: pl.name })), q);
  if (p >= 0) return { x: places[p].x, y: places[p].y, name: places[p].name };
  const d = find((w.city.geography?.districts ?? DISTRICTS).map((d) => ({ id: d.name, name: d.name })), q);
  if (d >= 0) {
    const district = (w.city.geography?.districts ?? DISTRICTS)[d];
    const block = w.city.blocks.find(b=>b.district===d);
    if (block) return { x:block.rect.x0, y:block.rect.y0, name:district.name };
  }
  return `Nowhere called "${q}".`;
}

/** Open ground: not in the water, not inside a building. */
function clear(w: World, x: number, y: number): boolean {
  return !w.map.isWater(x, y) && !w.city.buildings.some((b) => x > b.rect.x0 && x < b.rect.x1 && y > b.rect.y0 && y < b.rect.y1);
}

/** The nearest point within WATER_REACH (m) where a boat's hull fits (`fits`), ring by ring out. */
const WATER_REACH = 400;
function waterNear(x: number, y: number, fits: (x: number, y: number) => boolean): { x: number; y: number } | null {
  // A meter at a time close in (to come alongside the bank, where you can step aboard), then 3.
  for (let d = 1; d <= WATER_REACH; d += d < 30 ? 1 : 3) {
    const steps = Math.max(12, Math.ceil((2 * Math.PI * d) / (d < 30 ? 1 : 3)));
    for (let k = 0; k < steps; k++) {
      const a = (2 * Math.PI * k) / steps, px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
      if (fits(px, py)) return { x: px, y: py };
    }
  }
  return null;
}

/** The nearest point on a street. */
function roadNear(w: World, x: number, y: number): { x: number; y: number } {
  const s = w.map.nearestSegment(x, y).seg;
  const dx = s.x1 - s.x0, dy = s.y1 - s.y0;
  const t = Math.max(0, Math.min(1, ((x - s.x0) * dx + (y - s.y0) * dy) / (dx * dx + dy * dy || 1)));
  return { x: s.x0 + dx * t, y: s.y0 + dy * t };
}

/** You (and the vehicle you drive, with whoever's aboard) to a point, standing still. */
function teleport(w: World, me: Ped, x: number, y: number): void {
  const v: Vehicle | undefined = me.vehicle ? w.vehicles.get(me.vehicle) : undefined;
  if (v && me.seat === 0) {
    v.body.x = x; v.body.y = y; v.body.vx = v.body.vy = v.body.av = 0;
    return;
  }
  if (v) unseatPed(w, me, false);
  me.body.x = x; me.body.y = y; me.body.vx = me.body.vy = 0;
}
