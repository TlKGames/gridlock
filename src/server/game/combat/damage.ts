// Applying damage, deaths, drops and explosions.
import { blastShield } from './blastExposure';
import { stanceOf, stanceDrop } from '../../../shared/sim/combatStance';
import { DAMAGE, OUTCOME } from '../../../shared/combatEvents';
import { attackReport, flushReport, reportDamage, reportOutcome, type AttackReport } from './reports';
import { REGION, type HitRegion } from '../../../shared/sim/hitRegions';
import { cancelWeaponAction } from './weaponActions';
import { carDestroyed } from '../systems/insurance';
import { FACTIONS, lawfulFaction, RULES, UNARMED, WEAPONS } from '../../../shared/packs';
import { materialOf } from '../../../shared/materials';
import { parks } from '../../../shared/sim/kinds';
import { armorOf } from '../../../shared/garage';
import { BOOM, FX, Mode, PK } from '../../../shared/protocol';
import { onAttacked, onNoise } from '../ai/reactions';
import type { HeldWeapon, Ped, Vehicle } from '../entities';
import { unseatPed } from '../factory';
import { roverWrecked } from '../systems/roverTrouble';
import { crime } from '../systems/wanted';
import { untouchable } from '../../../shared/kids';
import { shotInDoors } from '../systems/cargoDoors';
import { wearParts } from './parts';
import type { World } from '../world';

export interface DamageOpts {
  fire?: boolean; blast?: boolean; melee?: boolean; vehicle?: boolean;
  attack?: AttackReport; weapon?: number; region?: HitRegion; from?: { x: number; y: number } | null;
}

/** The share of fire damage armor takes (the rest burns through to health). */
const FIRE_ARMOR = 0.5;
/** The height (m) a blast is tested for walls at (`shielded`): over curbs, under most walls. */
const BLAST_Z = 1;

export function protectedPlayer(w: World, target: Ped, attackerId: number): boolean {
  return !w.settings.friendlyFire && !!target.player && target.id !== attackerId && !!w.peds.get(attackerId)?.player;
}

function protectedVehicle(w: World, v: Vehicle, attackerId: number): boolean {
  if (w.settings.friendlyFire || !w.peds.get(attackerId)?.player) return false;
  return v.seats.some(id => id !== attackerId && !!w.peds.get(id)?.player);
}

export function damagePed(w: World, v: Ped, amount: number, attackerId: number, opts: DamageOpts = {}): void {
  if (v.dead || !Number.isFinite(amount) || amount <= 0 || v.player?.god || untouchable(v.spec)) return;
  const attacker = attackerId ? w.peds.get(attackerId) : undefined;
  // Friendly fire off (the host's setting): nothing one player does harms another.
  if (protectedPlayer(w, v, attackerId)) return;
  const beforeHp = Math.max(0, v.hp), beforeArmor = Math.max(0, v.armor);
  const kind = opts.fire ? DAMAGE.fire : opts.blast ? DAMAGE.blast : opts.melee ? DAMAGE.melee : opts.vehicle ? DAMAGE.vehicle : DAMAGE.other;
  const report = opts.attack ?? attackReport(w, attackerId, opts.weapon, kind, opts.from === undefined && opts.fire ? null : opts.from);
  if (v.armor > 0) {
    const a = Math.min(v.armor, opts.fire ? amount * FIRE_ARMOR : amount);
    v.armor -= a;
    amount -= a;
  }
  v.hp -= amount;
  const fresh = v.lastHitBy !== attackerId || w.time - v.lastHitT > 4;
  v.lastHitBy = attackerId;
  v.lastHitT = w.time;
  if (attacker && attacker.id !== v.id) {
    if (fresh && attacker.player) {
      crime(w, attacker, lawfulFaction(v.faction) ? 'assaultLaw' : 'assault', v.body.x, v.body.y);
      w.onHurt(v, attacker);
    }
    onAttacked(w, v, attacker);
  }
  // A robot (PedArchetype.rover) throws sparks, not blood.
  if (!opts.fire && !v.vehicle) {
    if (v.spec.rover) w.emit(FX.Spark, Math.round(v.body.x), Math.round(v.body.y));
    else w.emit(FX.Blood, Math.round(v.body.x * 10) / 10, Math.round(v.body.y * 10) / 10);
  }
  reportDamage(report, v, Math.max(0, beforeHp - Math.max(0, v.hp)), Math.max(0, beforeArmor - v.armor), opts.region ?? REGION.body, beforeArmor > 0 && v.armor <= 0);
  if (v.hp <= 0) killPed(w, v, attacker ?? null, !!opts.vehicle, report);
  if (!opts.attack) flushReport(w, report);
}

/** `byVehicle`: run down by the killer's vehicle (vehicular homicide rather than murder). */
export function killPed(w: World, v: Ped, killer: Ped | null, byVehicle = false, report?: AttackReport): void {
  // Dead (or down: systems/revive.ts) can't die again. A kid never dies (shared/kids.ts).
  if (v.dead || untouchable(v.spec)) return;
  // How a player died, for a One Life memorial (server/fate.ts), before the fire's put out.
  if (v.player?.hard) v.player.hard.diedOf = { cause: causeOf(w, v, killer, byVehicle), cash: v.player.cash };
  cancelWeaponAction(v);
  v.dead = true;
  if (v.resident) { v.resident.deceased = true; w.services?.pool?.refresh(v.resident); }
  // Run down, or burning: too badly hurt to get up where they lie, so the gurney (ai/gurney.ts); now
  // and then anyone else too. Never a player (always got up where they lie: systems/revive.ts).
  if (!v.player) v.badlyHurt = byVehicle || v.burning > 0 || w.rng.chance(RULES.medics.gurney);
  v.deadT = 0;
  v.hp = 0;
  v.burning = 0;
  v.trigger = false;
  if (v.vehicle) unseatPed(w, v, true);
  const pos = v.body;
  // A player goes down first, nothing lost yet (systems/revive.ts); what a death costs comes at WASTED.
  const down = !!v.player && downs(w, v);
  v.outcomeFinalized = !down;
  if (!down) deathDrops(w, v);

  const kp = killer?.player;
  // A wrecked robot is no murder: it goes on the wrecker's kill count (systems/roverTrouble.ts).
  if (v.spec.rover) roverWrecked(v, killer);
  else if (kp && killer!.id !== v.id) {
    crime(w, killer!, lawfulFaction(v.faction) ? 'murderLaw' : byVehicle ? 'vehicularHomicide' : 'murder', pos.x, pos.y);
  }
  if (v.player) {
    const pl = v.player;
    pl.mode = Mode.Dead;
    if (down) {
      // Down: RULES.revive.window seconds for someone to get them up (systems/revive.ts).
      pl.down = RULES.revive.window;
      pl.respawnT = WASTED_S;
      w.notify('kill', kp && kp !== pl ? `${kp.name} downed ${pl.name}` : `${pl.name} is down`);
    } else {
      pl.deaths++;
      pl.respawnT = WASTED_S;
      w.notify('kill', kp && kp !== pl ? `${kp.name} killed ${pl.name}` : `${pl.name} got wasted`);
    }
  } else if (kp) {
    w.notify('kill', `${kp.name} took out ${aPed(v.spec.name)}`, kp);
  }
  onNoise(w, pos.x, pos.y, 25, killer?.id ?? 0, true);
  // Down, the kill isn't theirs yet: it's credited at WASTED (systems/revive.ts), so a player got up
  // and downed again counts once.
  if (down) v.player!.downBy = killer;
  else w.onKill(killer, v);
  const event = report ?? attackReport(w, killer?.id ?? 0, -1, byVehicle ? DAMAGE.vehicle : DAMAGE.other);
  reportOutcome(event, v, down ? OUTCOME.down : OUTCOME.eliminated);
  if (!report) flushReport(w, event);
}

const rand = (w: World) => w.rng.range(-0.8, 0.8);

/** "a police officer", "an Argo 7 soldier", "a SWAT officer": a gang's name or a word in capitals
 *  stays as written, anything else starts small; "a" or "an" by the first letter. */
export function aPed(name: string): string {
  const first = name.split(' ')[0];
  const keep = first.length > 1 && first === first.toUpperCase() || FACTIONS.some((f) => name.startsWith(f.name + ' '));
  const n = keep ? name : name.charAt(0).toLowerCase() + name.slice(1);
  return `${/^[aeiou]/i.test(n) ? 'an' : 'a'} ${n}`;
}

/** How long WASTED shows before the respawn (s). */
export const WASTED_S = 5;

/** Whether a dead player goes down (revivable) rather than straight to WASTED: not drowned. */
const downs = (w: World, v: Ped): boolean => RULES.revive.window > 0 && !w.map.isWater(v.body.x, v.body.y);

/** What a death leaves on the ground: cash, and the best gun (a player: what they didn't buy, guns
 *  and all, game/items/losses.ts). A player's at WASTED, not while they're down. */
export function deathDrops(w: World, v: Ped): void {
  const pos = v.body;
  const cash = v.player ? Math.floor(v.player.cash * RULES.deathCashLoss) : v.cash;
  if (v.player) v.player.cash -= cash;
  else v.cash = 0;
  const dropped: number[] = [];
  if (cash > 0) dropped.push(dropPickup(w, PK.cash, pos.x + rand(w), pos.y + rand(w), cash, -1));
  const usable = (h: HeldWeapon) => h.w !== UNARMED && (h.ammo + h.clip > 0 || WEAPONS[h.w].clip === 0);
  if (!v.player) {
    const best = [...v.weapons].reverse().find(usable);
    if (best) dropped.push(dropPickup(w, PK.weapon, pos.x + rand(w), pos.y + rand(w), Math.max(best.ammo + best.clip, 0), best.w));
  }
  w.onBody(v, pos.x, pos.y, dropped.filter((id) => id > 0));
}

/** "Shot by Vic", "Run down by a cop", "Burned to death"… */
function causeOf(w: World, v: Ped, killer: Ped | null, byVehicle: boolean): string {
  if (killer && killer !== v) {
    const who = killer.player ? killer.player.name : aPed(killer.spec.name);
    return `${byVehicle ? 'Run down' : 'Killed'} by ${who}`;
  }
  if (killer === v) return 'Killed by their own hand';
  if (v.burning > 0) return 'Burned to death';
  if (w.map.isWater(v.body.x, v.body.y)) return 'Drowned';
  return 'Wasted';
}

/** The pickup's id, or 0 when it fell in the water. */
export function dropPickup(w: World, type: number, x: number, y: number, value: number, weapon: number): number {
  if (w.map.isWater(x, y)) return 0;
  const id = w.id();
  w.pickups.set(id, { id, kind: 'pickup', type, x, y, value, weapon, life: 90 });
  return id;
}

/** Which side of the vehicle faces a point: 0 front, 1 rear, 2 left, 3 right. */
export function sideFacing(v: Vehicle, x: number, y: number): number {
  const c = Math.cos(v.body.angle), s = Math.sin(v.body.angle);
  const lx = (x - v.body.x) * c + (y - v.body.y) * s, ly = -(x - v.body.x) * s + (y - v.body.y) * c;
  // Measured against the body's shape, so a hit near a corner of a long truck still reads as a side.
  if (Math.abs(lx) / (v.spec.length / 2) >= Math.abs(ly) / (v.spec.width / 2)) return lx >= 0 ? 0 : 1;
  return ly < 0 ? 2 : 3;
}

/** Damage per side as levels 0-3 (scuffed, dented, smashed), from the share of the vehicle's
 *  hit points that side has taken. */
const DENT_LEVELS = [0.06, 0.18, 0.35];
function dentLevel(d: number, hp: number): number {
  if (!d) return 0;
  let level = 0;
  for (const threshold of DENT_LEVELS) if (d >= threshold * hp) level++;
  return level;
}
export function damageLevels(v: Vehicle): number[] {
  return v.dents.map(d => dentLevel(d, v.spec.hp));
}

/** Same two-bit levels as damageLevels, without temporary arrays per visible car. */
export function packedDamage(v: Vehicle): number {
  let bits = v.wrecked ? 3 : v.hp < v.spec.hp * 0.35 ? 2 : v.hp < v.spec.hp * 0.7 ? 1 : 0;
  for (let i = 0; i < v.dents.length; i++) bits |= dentLevel(v.dents[i], v.spec.hp) << (2 + i * 2);
  return bits;
}

/** `from`: where the hit came from (the shooter, the blast, the other car): that side of the body
 *  takes the dent, and the parts there wear (combat/parts.ts; `shot`: a bullet, which can puncture
 *  a tire). Without it (fire, flames) the damage is spread round the body, and only the engine
 *  (its health) suffers. */
export function damageVehicle(w: World, v: Vehicle, amount: number, attackerId: number, from?: { x: number; y: number }, shot = false): void {
  if (v.wrecked || !Number.isFinite(amount) || amount <= 0) return;
  // Friendly fire off: a car with another player in it can't be shot or blown up under them by a player.
  if (v.voyageDock) return;
  if (protectedVehicle(w, v, attackerId)) return;
  if (v.flightSlot !== undefined) return w.flyover.damage(w, v, amount, attackerId);
  // Armor fitted at the garage takes part of it (shared/garage.ts armorOf).
  amount *= armorOf(v.spec, v.mods)?.hull ?? 1;
  // The dents show the hit in full; the vehicle loses only part of it in health (RULES.vehicleHpTake).
  v.hp -= amount * RULES.vehicleHpTake;
  // A bullet in a truck's cargo doors isn't felt up in the cab (the driver notices later, or not).
  let unfelt = false;
  if (from) {
    const side = sideFacing(v, from.x, from.y);
    v.dents[side] += amount;
    wearParts(w, v, amount, side, shot);
    if (shot && side === 1) { shotInDoors(v); unfelt = !!v.spec.cargoDoors; }
  } else for (let i = 0; i < 4; i++) v.dents[i] += amount / 4;
  const attacker = w.peds.get(attackerId);
  if (attacker && !unfelt) {
    for (const sid of v.seats) {
      const occ = sid ? w.peds.get(sid) : undefined;
      if (occ && occ.id !== attackerId) onAttacked(w, occ, attacker);
    }
  }
  if (v.hp <= 0 && v.burning < 0) {
    v.hp = 0;
    if (attacker?.player) v.stolenBy = attacker.player.id; // remembered for kill credit
    // A horse or a wagon goes down where it is; anything with fuel burns, then blows.
    if (!materialOf(v.spec).explodes) wreckVehicle(w, v);
    else v.burning = 0;
  }
}

export function landingDamage(w: World, v: Vehicle): void {
  const speed = v.body.landing;
  if (speed === undefined) return;
  v.body.landing = undefined;
  // Vertical impact only. Never credit the car's forward speed as a wall hit.
  if (speed > RULES.wallSafe) damageVehicle(w, v, (speed - RULES.wallSafe) * RULES.wallDamage, 0);
}

/** Running into a wall: `impact` is the speed into it (from stepVehicle), (vx, vy) the velocity
 *  just before, so the side you were heading with takes the dent. Gentle bumps do nothing. */
export function wallCrash(w: World, v: Vehicle, impact: number, vx: number, vy: number): void {
  if (impact <= RULES.wallSafe) return;
  const sp = Math.hypot(vx, vy) || 1;
  if (impact > 12 && v.body.alt < 0.5)
    w.fuel.impact(w.time, v.body.x + vx / sp * v.spec.length / 2, v.body.y + vy / sp * v.spec.length / 2, v.seats[0] || 0, true);
  const excess = impact - RULES.wallSafe;
  // A fast, square hit crushes more than a scrape. Keep light contacts near
  // the pack's base damage and cap the bonus at 50% for severe impacts.
  const progressive = parks(v.spec) || v.spec.movement === 'boat';
  const damage = excess * RULES.wallDamage * (progressive ? 1 + Math.min(0.5, excess / 40) : 1);
  damageVehicle(w, v, damage, 0, { x: v.body.x + (vx / sp) * 50, y: v.body.y + (vy / sp) * 50 });
  if (impact > 12) w.emit(FX.Spark, Math.round(v.body.x + (vx / sp) * v.spec.length / 2), Math.round(v.body.y + (vy / sp) * v.spec.length / 2));
}

/** Turns a burning vehicle into a wreck with a blast; one whose material doesn't explode (a
 *  horse, a wagon: shared/materials.ts) just goes down, throwing its riders. */
export function wreckVehicle(w: World, v: Vehicle): void {
  // A player's own car: off their garage, and a claim if it was insured (once, however it's wrecked).
  if (!v.wrecked) { v.wrecked = true; carDestroyed(w, v); }
  v.burning = -1;
  v.wreckT = 0;
  v.siren = false;
  if (!materialOf(v.spec).explodes) {
    for (const sid of v.seats) {
      const occ = sid ? w.peds.get(sid) : undefined;
      if (occ && !occ.dead) { unseatPed(w, occ, true); damagePed(w, occ, 15, 0); }
    }
    v.body.vx = 0; v.body.vy = 0; v.body.av = 0;
    return;
  }
  const credit = v.stolenBy ? w.players.get(v.stolenBy) : undefined;
  const creditPed = credit ? w.peds.get(credit.pid) : undefined;
  for (const sid of v.seats) {
    const occ = sid ? w.peds.get(sid) : undefined;
    if (occ && !occ.dead) {
      if (protectedPlayer(w, occ, creditPed?.id ?? 0)) unseatPed(w, occ, true);
      else killPed(w, occ, creditPed ?? null);
    }
  }
  explode(w, v.body.x, v.body.y, 7, 140, creditPed?.id ?? 0, v.id, BOOM.blast, { z: v.body.alt + 0.05, weapon: -1 });
}

/** A blast at (x, y); `kind` how it sounds (protocol BOOM: a grenade's is `sharp`). */
export function explode(w: World, x: number, y: number, radius: number, dmg: number, attackerId: number, skipVeh = 0, kind: number = BOOM.blast, at?: { z: number; weapon: number }): void {
  w.emit(FX.Boom, Math.round(x * 10) / 10, Math.round(y * 10) / 10, radius, kind, at?.z ?? 0);
  const z = w.statics.groundAt(x, y) + Math.max(0.01, at?.z ?? BLAST_Z);
  const report = attackReport(w, attackerId, at?.weapon ?? -1, DAMAGE.blast, { x, y });
  const attacker = w.peds.get(attackerId);
  if (attacker?.player) crime(w, attacker, 'explosion', x, y);
  w.pedsNear(x, y, radius, (p) => {
    if (p.dead || untouchable(p.spec) || protectedPlayer(w, p, attackerId)) return;
    const h = w.statics.groundAt(p.body.x, p.body.y) + p.body.alt + (p.down > 0 ? 0.3 : 1.1 - stanceDrop(stanceOf(p)));
    const d = Math.hypot(p.body.x - x, p.body.y - y, at ? h - z : 0);
    if (d >= radius || (at ? blastShield(w, x, y, z, p.body.x, p.body.y, h, 0.4, skipVeh) : shielded(w, x, y, p.body.x, p.body.y))) return;
    const k = Math.pow(1 - d / radius, 0.7);
    const dx = (p.body.x - x) / (d || 1), dy = (p.body.y - y) / (d || 1);
    p.body.vx += dx * 14 * k; p.body.vy += dy * 14 * k;
    // Only a close blast floors you (players are a bit sturdier).
    if (k > (p.player ? 0.5 : 0.3)) p.down = Math.max(p.down, 1.5 * k);
    damagePed(w, p, dmg * k, attackerId, { blast: true, from: { x, y }, attack: report });
  });
  w.vehiclesNear(x, y, radius + 4, (v) => {
    if (v.id === skipVeh || protectedVehicle(w, v, attackerId)) return;
    const h = w.statics.groundAt(v.body.x, v.body.y) + v.body.alt + v.spec.height / 2;
    const d = Math.hypot(v.body.x - x, v.body.y - y, at ? h - z : 0);
    const k = Math.max(0, 1 - Math.max(0, d - v.spec.length / 3) / radius);
    if (k <= 0 || (at ? blastShield(w, x, y, z, v.body.x, v.body.y, h, v.spec.width / 2, v.id, skipVeh) : shielded(w, x, y, v.body.x, v.body.y, v.spec.width / 2))) return;
    const push = (dmg * 60 * k) / v.spec.mass;
    v.body.vx += ((v.body.x - x) / (d || 1)) * push;
    v.body.vy += ((v.body.y - y) / (d || 1)) * push;
    v.body.av += (w.rng.next() - 0.5) * push * 0.3;
    damageVehicle(w, v, dmg * 2.4 * k, attackerId, { x, y });
  });
  flushReport(w, report);
  if ((!at || at.z < 0.1) && w.rng.chance(0.35) && !w.map.isWater(x, y)) spawnFire(w, x, y, 2.5, 8, attackerId);
  onNoise(w, x, y, 70, attackerId, true);
  w.onExplosion(x, y, radius, attackerId);
}

/** A wall between a blast at (x, y) and what's at (tx, ty) takes it: both lines to either side of
 *  them (`half` m out) meet a wall at waist height. Doors, open or shut, let it through, as a lamp
 *  post or a sign (one line) doesn't stop it. */
function shielded(w: World, x: number, y: number, tx: number, ty: number, half = 0.4): boolean {
  const dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy);
  if (d < 0.8) return false;
  const sx = (-dy / d) * half, sy = (dx / d) * half;
  return !!w.statics.raycast(x, y, tx + sx, ty + sy, BLAST_Z, false) && !!w.statics.raycast(x, y, tx - sx, ty - sy, BLAST_Z, false);
}

export function spawnFire(w: World, x: number, y: number, r: number, life: number, owner: number, z = 0): void {
  if (w.fires.size > 60 || w.map.isWater(x, y)) return;
  const id = w.id();
  w.fires.set(id, { id, kind: 'fire', x, y, z, r, life, owner });
}
