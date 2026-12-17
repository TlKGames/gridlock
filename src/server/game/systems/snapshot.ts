import {floodWire} from '../../../shared/world/flood';
import { hangarView, flightView } from './airliners';
import { recordHitFrame } from '../combat/hitHistory';
import { actionWire } from '../combat/weaponActions';
import { packPose } from '../../../shared/sim/combatPose';
import { poseOf } from '../combat/lean';
import { recoveryMarker } from './towing';
import { busPositions, otherBusPassengers } from './buses';
import { trainPositions, fellowPassengers } from './trains';
import { worksPositions } from './roadCrew';
// Per-player snapshots with interest management.
import { r2 } from '../../../shared/math';
import { GANGS, RULES, TACK, WEAPONS } from '../../../shared/packs';
import { tackCode } from '../../../shared/tack';
import { lookCode, plain } from '../../../shared/garage';
import { tackYou } from './tackStore';
import { levelOf } from '../../../shared/levels';
import { flies, isJet, onSkis } from '../../../shared/sim/kinds';
import { armsOut, leansOut } from '../../../shared/sim/leanOut';
import { burningOut } from '../../../shared/sim/physics';
import { ROOF_MIN } from '../../../shared/sim/roofWalk';
import { objectiveKind, objectivePoint } from '../missions/kinds';
import { rampView } from './rampJobs';
import { MarkKind, type MarkPoint } from '../../../shared/marks';
import { packedDamage } from '../combat/damage';
import { fuelLevel } from './fuel';
import { EK, FULL_SNAP_EVERY, FX, Mode, PF, type PlayerInfo, type S2C, VF, WORN_PACK, type YouState } from '../../../shared/protocol';
import type { Ped, Player, Vehicle } from '../entities';
import type { World } from '../world';
import { isLame } from './spook';
import { allFresh, onRims, packParts } from '../../../shared/sim/parts';
import { STEAM_FROM } from './overheat';
import { shownName } from '../professions';
import { groundOf, isWayStrip, LEVEL_BAND } from '../../../shared/world/levels';
import { salvageMark } from './salvage';
import { weatherWire } from './weather';
import { snowWire } from './roadSnow';
import { carComing } from './carDelivery';
import { orderComing } from './roverOrders';
import { roverOpen } from './rovers';
import { isAwake } from './roverMinds';
import { roomAt } from '../ai/doors';
import { SIGHT, seenFrom } from './sightLines';
import { revivable } from './revive';
import { occupantDelta, occupantRow } from './occupants';
import { moveWire } from './parkour';
import { isRighting } from './righting';
import { rinkIced, skatesOn } from './rinks';

const a2 = (v: number) => Math.round(v * 100) / 100;

/** How much health a ped has left, 0..100 of their kind's full (the client's health bars). */
function healthPct(p: Ped): number {
  return p.dead ? 0 : Math.max(0, Math.min(100, Math.round((100 * p.hp) / Math.max(1, p.spec.hp))));
}

/** What a person's seen holding: a player, whatever they've picked; anyone else, their weapon only
 *  while they mean to use it (fighting, making an arrest, chasing someone down, or firing). At work
 *  behind a bar, on a door, walking about or running away, it's put away. */
const DRAWN = new Set(['attack', 'arrest', 'pursue']);
function heldWeapon(p: Ped): number {
  const h = p.weapons[p.wi];
  if (!h || p.player?.reviving) return -1; // both hands busy getting someone up
  return p.player || p.trigger || (p.ai && DRAWN.has(p.ai.task)) ? h.w : -1;
}

/** The end of a ped row: what they wear, then the parts on the gun in their hands (item indices;
 *  render/gunBuild.ts draws them), sent only when there's something. */
function pedRow(row: number[], p: Ped, worn: number): number[] {
  const parts = row[7] >= 0 ? p.weapons[p.wi].parts : undefined;
  // Downed pedestrians cannot dive or revive. Send vertical velocity
  // in cm/s while tumbling, offset to keep the entire range negative.
  if (!row[8] && p.body.tumble !== undefined) row[9]=-10000+Math.round(p.body.tumble*100);
  // On foot negative values in the revive slot encode submersion in cm.
  if (!row[8] && !row[9] && p.body.dive?.[0]) row[9]=-Math.round(p.body.dive[0]*100);
  if (parts?.length) row.push(worn, ...parts);
  else if (worn) row.push(worn);
  return row;
}

/** On foot, the seat's slot of a ped's row: how far they are through getting someone up (systems/
 *  revive.ts; a medic, ai/tasks.ts), 1..101 (0: they aren't). Everyone sees the hands warmed, then
 *  laid on, in step with it (client render/revivePose.ts). */
export function reviveWork(p: Ped): number {
  const k = p.player?.reviving ? p.player.reviving.t / RULES.revive.hold
    : p.ai?.task === 'revive' && p.ai.workT > 0 ? p.ai.workT / RULES.revive.medic : -1;
  return k < 0 ? 0 : 1 + Math.round(Math.min(1, k) * 100);
}

export function pedFlags(p: Ped): number {
  let f = p.residentFlags ?? 0;
  if (p.dead) f |= PF.dead;
  if (p.dead && revivable(p)) f |= PF.revivable;
  if (Math.hypot(p.body.vx, p.body.vy) > 3) f |= PF.fast;
  if (p.trigger || p.aimHeld) f |= PF.aim; // firing, or a player holding Aim: the weapon comes up
  // Aiming down the sights (a handgun in both hands): a player holding Aim, or anyone else firing
  // (they're aimed at what they shoot). A player firing without Aim holds a handgun in one hand.
  if (p.aimHeld || (!p.player && p.trigger)) f |= PF.sight;
  if (p.burning > 0) f |= PF.burning;
  if (p.down > 0) f |= PF.down;
  if (p.crouched && !p.dead && !p.vehicle && p.down <= 0 && !p.move && !p.sitAt) f |= PF.crouch;
  if (p.player) f |= PF.player;
  if (p.ai && (p.ai.task === 'revive' || p.ai.task === 'extinguish') && p.ai.workT > 0) f |= PF.busy;
  if (p.player?.reviving) f |= PF.busy; // kneeling over someone down, getting them up
  if (p.jumpT > 0) f |= PF.jump;
  if (p.ai?.task === 'surrender') f |= PF.hands;
  // At their spot and passing the time the way it says: dancing, sitting, lying down.
  const post = p.ai?.post;
  if (post?.pose && (p.ai!.task === 'stand' || p.ai!.task === 'guard') && Math.abs(p.body.x - post.x) < 0.6 && Math.abs(p.body.y - post.y) < 0.6) {
    f |= post.pose === 'dance' ? PF.dance : post.pose === 'pole' ? PF.pole : post.pose === 'lap' ? PF.lap : post.pose === 'lie' ? PF.lie : PF.sit;
  }
  if (p.sitAt) f |= PF.sit;
  if (p.carrying) f |= PF.carry;
  if (p.wheeling) f |= PF.wheel; // the gurney in front of him (ai/gurney.ts)
  if (p.onGurney) f |= PF.stretcher;
  if (p.ai?.task === 'pee' && p.ai.workT > 0) f |= PF.pee; // at the wall (ai/relief.ts)
  if (p.spec.rover && roverOpen(p)) f |= PF.open; // its lid broken open (systems/rovers.ts)
  if (p.spec.rover && isAwake(p)) f |= PF.awake; // woken up (systems/roverMinds.ts)
  if (!p.vehicle && p.body.tumble === undefined && p.body.alt > ROOF_MIN) f |= PF.roof; // drawn up on the roof under them
  if (p.vehicle && p.armAcross) f |= PF.across; // the driver's gun arm across the car (shared/sim/leanOut.ts)
  if (p.crying) f |= PF.cry; // a kid (kids/kidMinds.ts)
  if (p.grieving) f |= PF.grief;
  if (p.candle) f |= PF.candle; // out caroling (kids/choir.ts)
  if (p.skating && !p.vehicle && !p.dead) f |= PF.skate; // on a rink in skates (systems/rinks.ts)
  return f;
}

function vehFlags(w: World, v: Vehicle): number {
  let f = 0;
  if (v.body.stalled) f |= VF.stalled;
  if (v.body.roll || v.body.spin) f |= VF.rolling;
  if (v.body.flight !== undefined) f |= VF.flight;
  if (v.tie && !v.wrecked) f |= VF.moored;
  if (v.liftedEnd && !v.spec.hitchAs) f |= v.liftedEnd === 1 ? VF.liftFront : VF.liftRear;
  if (v.siren) f |= VF.siren;
  if (v.tune && !v.wrecked) f |= VF.tune;
  if (v.work && !v.wrecked) f |= VF.work;
  if (v.wrecked) f |= VF.wreck;
  if (v.burning >= 0) f |= VF.burning;
  if (onRims(v.parts)) f |= VF.rims;
  if (v.doorsOpen) f |= VF.doors;
  if (!v.wrecked && (v.heat ?? 0) >= STEAM_FROM) f |= VF.steam;
  if (v.ctl.throttle < 0 || v.ctl.handbrake) f |= VF.brake;
  if (v.seats[0]) f |= VF.driven;
  if (!v.wrecked && v.hp < v.spec.hp * 0.35) f |= VF.smoke;
  const fwd = v.body.vx * Math.cos(v.body.angle) + v.body.vy * Math.sin(v.body.angle);
  if (fwd < -0.5) f |= VF.reverse;
  if (v.rearT > 0) f |= VF.rearing;
  if (!v.body.stalled && v.body.flight === undefined && v.seats[0] && burningOut(v.spec, v.ctl, Math.abs(fwd))) f |= VF.burnout;
  if (isLame(v)) f |= VF.lame;
  // A saddle horse's tack shows as it is (row[13], tackCode) where the pack has tack; else as before.
  if (v.owner && v.spec.comesWhenCalled && !TACK.length) f |= VF.tack;
  const hour = (w.gameMinutes / 60) % 24;
  // Lights on from dusk (5 pm, as the sky starts to go) until 7 am, whenever someone's driving.
  if (v.seats[0] && (hour >= 17 || hour < 7)) f |= VF.lights;
  return f;
}

/** How far off (m) an airliner's sent: the camera's far plane. */
const JET_SIGHT = 900;
/** How long (s) after a passenger stops aiming they're still sent: the client's hold after a shot
 *  (render/pedMesh.ts FIRE_HOLD) and their slide back in. */
const LEAN_SENT = 1.8;
/** A driver's arm is still sent this long (s) after it starts back in, so it's seen coming in
 *  (render/leanOut.ts armOutPed). */
const ARM_IN = 0.6;

// Only shared during one synchronous broadcast. Visibility, names, hit history,
// acknowledgements and delta baselines remain private to each player.
function publicMap(w: World) {
  const works = worksPositions(w);
  return {
    towTruck: recoveryMarker(w,'regular'), heavyTowTruck: recoveryMarker(w,'heavy'), yardTractor: recoveryMarker(w,'tractor'),
    ...(w.city.railway ? { transit: { buses: busPositions(w), trains: trainPositions(w) } } : {}),
    ...(works.length ? { works } : {}),
  };
}

export class SnapshotRows {
  map?: ReturnType<typeof publicMap>;
  readonly people = new Map<number, number[]>();
  readonly cars = new Map<number, number[]>();
  readonly seats = new Map<number, number[]>();
}

export function buildSnapshot(w: World, pl: Player, shared?: SnapshotRows): S2C {
  w.traceStep?.(pl.pid, 'Collect pedestrians');
  const me = w.peds.get(pl.pid);
  const center = me ? w.pedPos(me) : { x: 1000, y: 1000 };
  // Upstairs (world/levels.ts) you also see the street round your building; on the street or a
  // train's viaduct, everything on the street and the viaduct round you (it's drawn over it).
  const below = groundOf(center.x, center.y);
  const R = RULES.interestRadius;
  const R2 = R * R;
  const e: number[][] = [];
  const open = below.f === 0 || isWayStrip(below.f);
  const near = (x: number, y: number, r2 = R2) => {
    if ((x - center.x) ** 2 + (y - center.y) ** 2 < r2) return true;
    if (x < LEVEL_BAND) return below.f > 0 && (x - below.x) ** 2 + (y - below.y) ** 2 < r2;
    const g = groundOf(x, y);
    return open && isWayStrip(g.f) && (g.x - below.x) ** 2 + (g.y - below.y) ** 2 < r2;
  };

  // Boarded mounts are visible behind the boards but cannot be entered through a wall.
  let stalls: YouState['stalls'];
  for (const [place, barn] of w.stables.barns) {
    if (!near(barn.room.x, barn.room.y)) continue;
    for (const s of barn.stalls) {
      if (!s.row) continue;
      e.push(s.row);
      const r = s.ownerHorse;
      if (r?.stable && r.owner === 'player:' + pl.ownerKey) (stalls ??= []).push([place, r.stable.bay + 1, s.row[2]]);
    }
  }
  const names: [number, string][] = [];
  const full = pl.snapCount % FULL_SNAP_EVERY === 0;
  const addPed = (p: Ped) => {
    if (p.vehicle) return;
    if (!near(p.body.x, p.body.y)) {
      if (!open || p.body.x >= LEVEL_BAND || !near(p.body.x, p.body.y, SIGHT * SIGHT)) return;
      // NPCs keep their ID through brief occlusion. For a distant player,
      // recheck this observer's sight line even if the previous row was sent.
      // The sight grid skips the ends of a ray, so check rooms there too.
      if (p.player) {
        if ((below.f === 0 && roomAt(w, below.x, below.y)) || roomAt(w, p.body.x, p.body.y)) return;
        if (!seenFrom(w, below, p.body.x, p.body.y)) return;
      } else if (!pl.sent.has(p.id) && !seenFrom(w, below, p.body.x, p.body.y)) return;
    }
    if (p.npcName && !p.player && (full || !pl.sent.has(p.id))) names.push([p.id, shownName(p.npcName, p.resident)]);
    const known = shared?.people.get(p.id);
    if (known) { e.push(known); return; }
    const worn = p.player ? wornCode(p.player) : 0;
    e.push(pedRow([p.id, EK.Ped, p.arch, r2(p.body.x), r2(p.body.y), a2(p.body.angle), pedFlags(p), heldWeapon(p), 0, reviveWork(p), p.resident?.id ?? 0, healthPct(p), packPose(poseOf(p)), a2(p.body.alt)], p, worn));
    shared?.people.set(p.id, e[e.length - 1]);
  };
  const streetReach = open ? Math.max(R, SIGHT) : R;
  w.pedHash.query(center.x, center.y, below.f === 0 ? streetReach : R, addPed);
  if (below.f > 0) w.pedHash.query(below.x, below.y, streetReach, addPed);
  if (open) for (const way of w.city.ways) if (way.strip !== below.f) w.pedHash.query(below.x + way.strip * LEVEL_BAND, below.y, R, addPed);
  w.traceStep?.(pl.pid, 'Collect vehicles and riders');
  w.traceWork?.('vehicle-rows');
  // Traffic down a long street is kept while you can see it
  // (systems/population.ts, sightLines.ts), and sent that far too.
  const occ: number[][] = [];
  for (const v of w.vehicles.values()) {
    const body = v.body;
    // Ground traffic never needs the aircraft movement lookup.
    // Fixed-wing aircraft are seen from as far as anything's drawn (it comes and goes past that, over the
    // map's edge: systems/airliners.ts), so it never pops in.
    if (v.flightSlot !== undefined || isJet(v.spec) || v.spec.movement === 'plane') {
      if ((body.x - center.x) ** 2 + (body.y - center.y) ** 2 > JET_SIGHT * JET_SIGHT) continue;
    } else {
      const radius2 = body.alt > 3 && flies(v.spec) ? R2 * 1.7 : SIGHT * SIGHT;
      if (!near(body.x, body.y, radius2)) continue;
    }
    const driver = v.seats[0] ? w.peds.get(v.seats[0]) : undefined;
    const driverId = driver && !driver.player && driver.npcName ? driver.id : 0;
    // Driver id and its look (shared/garage.ts lookCode: finish, decals...) precede the optional
    // wheel-lift fields in the vehicle row.
    const old = pl.sent.get(v.id);
    if (full || old?.[12] !== driverId) names.push([v.id, driverId ? shownName(driver!.npcName!, driver!.resident) : '']);
    const known = shared?.cars.get(v.id);
    if (known) e.push(known);
    else {
      const x = r2(v.body.x), y = r2(v.body.y), angle = a2(v.body.angle);
      const flags = vehFlags(w, v), alt = a2(v.body.alt), turret = a2(v.turret);
      const dmg = packedDamage(v), trailer = v.spec.trailer ? a2(v.trailer) : 0, look = lookCode(v.spec, v.mods);
      const tack = v.tack && TACK.length && v.spec.comesWhenCalled;
      // Reuse immutable, unchanged wire rows (mostly parked vehicles).
      // Compare every field. Optional tails always take the full path.
      let row: number[];
      if (!v.body.payload && v.body.flight === undefined && !v.forkReach && !tack && old?.length === 14 && old[1] === EK.Veh && old[2] === v.type &&
          old[3] === x && old[4] === y && old[5] === angle && old[6] === v.color && old[7] === flags &&
          old[8] === alt && old[9] === turret && old[10] === dmg && old[11] === trailer &&
          old[12] === driverId && old[13] === look) row = old;
      else {
        row = [v.id, EK.Veh, v.type, x, y, angle, v.color, flags, alt, turret, dmg, trailer, driverId, look];
        if (v.spec.movement === 'plane') row.push(a2(v.body.vz ?? 0), a2(v.body.av));
        else if (v.cargoMask) row.push(v.body.payload ?? 0, v.cargoMask);
        else if (v.body.payload) row.push(v.body.payload);
        else if (v.body.flight !== undefined) row.push(a2(v.body.flight), a2(v.body.pitch ?? 0));
        else if (v.forkReach) row.push(a2(v.forkReach), a2(v.forkHeight ?? 0));
        else if (tack && v.tack) row.push(tackCode(v.tack));
        if (flags & VF.rolling) {
          while (row.length < 16) row.push(0);
          row.push(a2(v.body.roll ?? 0), a2(v.body.spin ?? 0));
        }
      }
      e.push(row);
      shared?.cars.set(v.id, row);
    }
    // Who's in its seats (systems/occupants.ts). Riders on saddles (bikes, open-top cars, horses) are
    // sent as peds carrying the vehicle and the seat they're on. So is a passenger leaning out to shoot,
    // or a driver with an arm out of the window (shared/sim/leanOut.ts), from any vehicle, facing where
    // they aim, and for a moment after they stop, so they're seen coming back in (the client draws a
    // seated rider sent as a ped as that ped, not in the seat as well: render/seated.ts).
    const seats = shared?.seats.get(v.id) ?? occupantRow(w, v, pl.sentOcc?.get(v.id));
    if (!known) shared?.seats.set(v.id, seats);
    occ.push(seats);
    if (seats.length === 1 && !v.spec.saddles?.length) continue;
    const saddles = v.spec.saddles;
    for (let seat = 0; seat < v.seats.length; seat++) {
      const pid = v.seats[seat];
      const p = pid ? w.peds.get(pid) : undefined;
      if (!p) continue;
      // A passenger leans out while aiming or firing; the driver's arm is out only from a shot till a
      // moment after the last (combat/fire.ts armUntil), the aim flag saying it's out.
      const arm = armsOut(v.spec, seat), armOut = arm && w.time < (p.armUntil ?? -1);
      if (leansOut(v.spec, seat) && (p.trigger || p.aimHeld)) p.leanUntil = w.time + LEAN_SENT;
      const leaning = arm ? w.time < (p.armUntil ?? -1) + ARM_IN : p.leanUntil !== undefined && w.time < p.leanUntil;
      if (!leaning && !(saddles && seat < saddles.length)) continue;
      if (p.npcName && !p.player && (full || !pl.sent.has(p.id))) names.push([p.id, shownName(p.npcName, p.resident)]);
      const f = arm ? (armOut ? pedFlags(p) | PF.aim : pedFlags(p) & ~PF.aim) : pedFlags(p);
      e.push(pedRow([p.id, EK.Ped, p.arch, r2(v.body.x), r2(v.body.y), a2(leaning ? p.aim : v.body.angle), f, heldWeapon(p), v.id, seat, p.resident?.id ?? 0, healthPct(p), packPose(poseOf(p)), a2(v.body.alt)], p, 0));
    }
  }
  w.traceWork?.('vehicle-rows', occ.length);
  w.traceStep?.(pl.pid, 'Collect other entities and effects');
  for (const pr of w.projectiles.values()) {
    if (near(pr.x, pr.y)) e.push([pr.id, EK.Proj, pr.weapon, r2(pr.x), r2(pr.y), a2(pr.angle), a2(pr.z)]);
  }
  for (const pk of w.pickups.values()) {
    if (!near(pk.x, pk.y)) continue;
    const row = [pk.id, EK.Pickup, pk.type, r2(pk.x), r2(pk.y), pk.weapon];
    if (pk.gift) row.push(pk.gift.start, r2(pk.gift.x), r2(pk.gift.y), r2(pk.gift.z));
    e.push(row);
  }
  for (const f of w.fires.values()) {
    if (near(f.x, f.y)) e.push([f.id, EK.Fire, r2(f.x), r2(f.y), a2(f.r), r2(f.z ?? 0)]);
  }
  const fx = w.fx.filter((ev) => ID_EVENTS.has(ev[0]) || ((ev[0] === FX.Damage || ev[0] === FX.Outcome) && (ev[4] === pl.pid || ev[5] === pl.pid)) || near(ev[1], ev[2], R2 * 1.3));
  w.traceStep?.(pl.pid, 'Compare entity changes');
  const oc = occupantDelta(pl, occ, full);
  const { changed, kept } = delta(pl, e);
  w.traceStep?.(pl.pid, 'Build player state');
  const sn = snowWire(w, pl);
  const ch = w.choir?.wire(center);
  return { t: 's', hf: recordHitFrame(w, pl, e), st: Math.round(w.time * 1000), ack: pl.ack, gt: Math.round(w.gameMinutes * 10) / 10, gd: w.gameDay, cd: w.calendarDay, wx: weatherWire(w), flood:floodWire(w.city), bolt: w.bolt, salvage: salvageMark(w, pl), flyover: w.flyover.mark(), corn: w.corn.near(center.x, center.y), balls: w.snowballs.nearby(w, center.x, center.y), awakened: w.salvage?.phase === 'awake' || undefined, ...(sn ? { sn } : {}), you: youState(w, pl, me, stalls, shared), e: changed, k: kept, fx, names, ...(oc.length ? { oc } : {}), ...(ch ? { ch } : {}) };
}

/** Splits entities into changed (sent in full) and unchanged (sent as ids only). */
function delta(pl: Player, all: number[][]): { changed: number[][]; kept: number[] } {
  const full = pl.snapCount++ % FULL_SNAP_EVERY === 0;
  // A stable view needs no new hash table. Check every key before
  // updating any rows, including equal-size swaps at the edge of sight.
  const next = sameIds(pl.sent, all) ? pl.sent : new Map<number, number[]>();
  const changed: number[][] = [], kept: number[] = [];
  for (const d of all) {
    const previous = pl.sent.get(d[0]);
    if (next !== pl.sent || previous !== d) next.set(d[0], d);
    if (!full && previous && (previous === d || sameRow(previous, d))) kept.push(d[0]);
    else changed.push(d);
  }
  pl.sent = next;
  return { changed, kept };
}

function sameIds(before: Map<number, number[]>, rows: number[][]): boolean {
  if (before.size !== rows.length) return false;
  let i = 0;
  for (const id of before.keys()) if (id !== rows[i++][0]) return false;
  return true;
}

/** What a player wears that shows (ped rows' last field, sent only when there's something): the
 *  rig's ITEMS index + 1, plus the backpack's index + 1 times WORN_PACK. */
function wornCode(pl: Player): number {
  const rig = pl.gear.slots.rig, pack = pl.gear.slots.backpack;
  const at = (t: typeof rig) => (t && 'i' in t ? t.i + 1 : 0);
  return at(rig) + at(pack) * WORN_PACK;
}

function sameRow(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 1; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Events keyed by entity id are sent to everyone; the client ignores ids it doesn't know. (The
 *  rest carry a position first, which picks who's near enough to get them.) */
const ID_EVENTS = new Set<number>([FX.Swing, FX.Horn, FX.Throw, FX.Hit, FX.Stomp, FX.Lift, FX.Move]);

/** The driver's own trailer's motion, for the client's prediction (shared/sim/trailerBody.ts). */
function rigMotion(v: Vehicle | undefined, seat: number): number[] {
  const m = v && seat === 0 && v.spec.trailer ? v.trailerMotion : undefined;
  return m && m.at === v!.trailer ? [m.rate, m.vx, m.vy] : [];
}

function youState(w: World, pl: Player, p: Ped | undefined, stalls: YouState['stalls'], shared?: SnapshotRows): YouState {
  const v = p?.vehicle ? w.vehicles.get(p.vehicle) : undefined;
  const b = v && p!.seat === 0 ? v.body : p?.body;
  const ramp = rampView(w, pl);
  const hangar = p && hangarView(w,pl,p);
  const flightJob = v?.spec.movement==='plane' && flightView(w,pl);
  return {
    ...(w.snowballs.held(pl.pid) ? { snowball: true } : {}),
    ...(flightJob ? {flightJob} : {}),
    ...(hangar ? {hangar} : {}),
    ...(v?.voyageDock ? { voyage: true } : {}),
    ...(v?.skipper ? {workboat:true} : {}),
    ...(v?.spec.movement==='plane' && w.registry.get(v)?.hangar ? {ownPlane:true} : {}),
    ...(shared ? shared.map ??= publicMap(w) : publicMap(w)),
    pid: pl.pid, vid: v?.id ?? 0, wa: actionWire(p), cv: p?.coverState ?? 0,
    ...(p?.cook ? { cook: [p.cook.wi, a2(w.time - p.cook.since), WEAPONS[p.weapons[p.wi]?.w]?.projectile?.fuse ?? 0] as [number, number, number] } : {}),
    ...(p ? { pose: [poseOf(p).crouch, poseOf(p).side, poseOf(p).hug] as [number, number, number] } : {}),
    ...(p && (pedFlags(p) & PF.crouch) ? { crouch: 1 as const } : {}),
    ...(p && (p.sitAt || p.down > 0 || pl.reviving || isRighting(pl) || p.skating) ? { stanceLock: 1 as const } : {}),
    mode: pl.mode === Mode.Foot && v ? (p!.seat === 0 ? Mode.Driver : Mode.Passenger) : pl.mode,
    // [x, y, angle, vx, vy, av, alt, trailer angle, skid] — the trailer and a hit's skid for client
    // prediction (rigs; sim/physics.ts Body.skid).
    body: b ? [b.x, b.y, b.angle, b.vx, b.vy, b.av, b.alt, v && p!.seat === 0 && v.spec.trailer ? v.trailer : b.angle, b.skid ?? 0, ...rigMotion(v, p!.seat)] : [0, 0, 0, 0, 0, 0, 0, 0, 0],
    hp: Math.ceil(p?.hp ?? 0), ar: Math.ceil(p?.armor ?? 0), cash: pl.cash, bank: pl.bank, xp: pl.xp, wl: pl.wanted, heat: Math.round(pl.heat),
    // Each gun: [weapon, ammo, clip, bought, ...its fitted parts' item indices].
    w: p ? p.weapons.map((h) => [h.w, h.ammo, h.clip, h.bought ? 1 : 0, ...(h.parts ?? [])]) : [], wi: p?.wi ?? 0, rl: p ? a2(p.reloadT) : 0,
    // Down, and getting someone up (systems/revive.ts).
    ...(pl.down ? { down: Math.ceil(pl.down) } : {}),
    ...(pl.reviving ? { rv: [pl.reviving.pid, Math.min(1, Math.round(pl.reviving.t / RULES.revive.hold * 100) / 100)] as [number, number] } : {}),
    ...(pl.givingUp ? { gu: Math.min(1, Math.round(pl.givingUp / RULES.revive.giveUp * 100) / 100) } : {}),
    // A jump, climb, vault or slide under way (systems/parkour.ts), exact for your prediction.
    ...(p?.move && !v ? { mv: moveWire(p.move, true) } : {}),
    ...(pl.hockey ? { hockey: pl.hockey } : {}),
    ...(skatesOn(w, pl) ? { sk: rinkIced(w) ? 1 : 2, ...(pl.rinkRental !== undefined ? { skr: 1 as const } : {}) } : {}),
    ...(v?.feeder ? { fellowPassengers: otherBusPassengers(v, pl.pid) } : {}),
    ...(v?.spec.movement === 'rail' ? { fellowPassengers: fellowPassengers(w, v) } : {}),
    // A snowmobile's jump and the depth it last rode on, exact for your prediction (sim/sled.ts).
    ...(v?.spec.movement === 'plane' ? { climbRate: v.body.vz ?? 0 } : {}),
    ...(!v && p?.body.dive ? {dive:p.body.dive} : {}),
    ...(v?.spec.movement==='boat' ? {payload:v.body.payload ?? 0} : {}),
    ...(v?.body.stalled ? {stalled:true} : {}),
    ...(v && (v.body.roll || v.body.spin) ? { roll: [v.body.roll ?? 0, v.body.spin ?? 0] as [number,number] } : {}),
    ...(v && v.body.flight !== undefined ? { flight: v.body.flight, attitude: [v.body.pitch ?? 0,v.body.pitchRate ?? 0] as [number,number] } : {}),
    ...(v && onSkis(v.spec) ? { sl: [a2(v.body.vz ?? 0), v.body.bed ?? -1] as [number, number] } : {}),
    vt: v ? v.type : -1, vhp: v ? Math.max(0, Math.round((v.hp / v.spec.hp) * 100) / 100) : 0,
    // Its parts (the driver's prediction drives on them; the mechanic's menu prices them).
    ...(v && w.fuel.eligible(v) ? { fuel: Math.round(fuelLevel(v.fuel)), pump: v.seats[0] ? v.pump : undefined } : {}),
    ...(v && !allFresh(v.parts) ? { vparts: packParts(v.parts) } : {}),
    // What the garage's done to it (the garage's menu shows what it has).
    ...(v && !plain(v.mods) ? { vmods: v.mods } : {}),
    ...(v?.heat ? { vheat: a2(v.heat) } : {}),
    // A blown mount reads 0 (no gallop, as the server will have it); otherwise never quite 0.
    ...(stalls ? { stalls } : {}),
    ...youTack(w, pl, p, v),
    st: v?.spec.stamina ? (v.blown ? 0 : Math.max(0.01, Math.round((v.stamina / v.spec.stamina.gallop) * 100) / 100)) : -1,
    respawn: Math.max(0, a2(pl.respawnT)),
    rs: GANGS.map((g) => Math.round(pl.respect[g] ?? 0)),
    mt: ramp ? [ramp.x, ramp.y] : objectiveOf(w, pl),
    ...(ramp ? { ramp, mk: ramp.active ? MarkKind.Drop : MarkKind.Vehicle } : markOf(w, pl)),
    ...cc(w, pl),
  };
}

/** Your mount: rearing, lame, or held to a canter by a halter or the mane (VF bits), its gallop's
 *  pace under its saddle, how sharply it turns, and the tack on the horse you've got with you
 *  (systems/tackStore.ts). */
function youTack(w: World, pl: Player, p: Ped | undefined, v: Vehicle | undefined): Pick<YouState, 'ml' | 'mp' | 'ms' | 'hk'> {
  const t = tackYou(w, pl, p);
  const ml = v ? (v.rearT > 0 ? VF.rearing : 0) | (isLame(v) ? VF.lame : 0) | (t.reined ? VF.reined : 0) : 0;
  return { ml, ...(t.mp ? { mp: t.mp } : {}), ...(t.ms ? { ms: t.ms } : {}), ...(t.hk !== undefined ? { hk: t.hk } : {}) };
}

/** Your car on its way, and your order's robot, for the map. */
function cc(w: World, pl: Player): Pick<YouState, 'cc' | 'oc'> {
  const car = carComing(w, pl), robot = orderComing(w, pl);
  return {
    ...(car ? { cc: [Math.round(car.x), Math.round(car.y)] as [number, number] } : {}),
    ...(robot ? { oc: [Math.round(robot.x), Math.round(robot.y)] as [number, number] } : {}),
  };
}

/** [x, y] on the map, and the floor when it's upstairs ([x, y, f]: the arrow shows over it there). */
function objectiveOf(w: World, pl: Player): number[] | null {
  const at = (g: { x: number; y: number; f: number }) => (g.f > 0 && !isWayStrip(g.f) ? [r2(g.x), r2(g.y), g.f] : [r2(g.x), r2(g.y)]);
  const story = pl.storyRun?.point;
  if (story) return at(groundOf(story.x, story.y));
  // Summoned to a story mission's start (game/story/story.ts): that's where to go.
  if (!pl.mission) return pl.storyGuide ? [r2(pl.storyGuide.x), r2(pl.storyGuide.y)] : null;
  const p = objectivePoint(w, pl.mission);
  return p ? at(p) : null;
}

/** What the objective is (the marker's shape and icon), its bay's footprint and where to go first. */
function markOf(w: World, pl: Player): Pick<YouState, 'mk' | 'mb' | 'mh'> {
  const m: MarkPoint | null = pl.storyRun?.point ?? (pl.mission ? { x: 0, y: 0, kind: objectiveKind(w, pl.mission) } : pl.storyGuide ? { x: 0, y: 0, kind: MarkKind.Start } : null);
  if (!m) return {};
  return {
    ...(m.kind ? { mk: m.kind } : {}),
    ...(m.bay ? { mb: [a2(m.bay[0]), a2(m.bay[1]), a2(m.bay[2])] } : {}),
    ...(m.hint ? { mh: [r2(m.hint.x), r2(m.hint.y)] } : {}),
  };
}

export function playerList(w: World): PlayerInfo[] {
  return [...w.players.values()].map((pl) => {
    const p = w.peds.get(pl.pid);
    // Where on the map (players upstairs show at their building).
    const pos = p ? groundOf(w.pedPos(p).x, w.pedPos(p).y) : { x: 0, y: 0 };
    return { id: pl.id, name: pl.name, color: pl.color, pid: pl.pid, x: r2(pos.x), y: r2(pos.y), cash: pl.cash, lv: levelOf(pl.xp), felonies: Object.values(pl.felonies).reduce((a, n) => a + n, 0), deaths: pl.deaths, wl: pl.wanted, ping: pl.ping, frags: pl.frags, earned: pl.earned, itS: Math.round(pl.itTime), ...(pl.look ? { look: pl.look } : {}),
      vid: p?.vehicle ?? 0, ...(pl.waypoint ? { wp: pl.waypoint } : {}), ...(pl.down ? { down: 1 as const } : {}) };
  });
}
