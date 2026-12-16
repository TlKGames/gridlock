// Car insurance, as GTA Online does it (RULES.insurer; the phone's Insurance app, client
// hud/phoneCover.ts): every car you own is insured, so nothing you bought is ever gone for good. When
// one is destroyed it's out of your garage until you claim it back, paying the excess (nothing if
// another player wrecked it: they get the bill), and the new one is ready to call from the Cars app a
// minute later. Claims are saved with the character.
import { RULES, VEHICLES } from '../../../shared/packs';
import type { CarCover } from '../../../shared/packs/characters';
import { excessOf, MAX_GARAGE_CARS } from '../../../shared/cover';
import { textTo } from '../missions/cell';
import type { Player, Vehicle } from '../entities';
import type { World } from '../world';
import { ensureOwned } from './carDelivery';
import { wreckVehicle } from '../combat/damage';

const count = (list: number[], vi: number) => list.filter((x) => x === vi).length;
const takeOne = (list: number[], vi: number) => { const k = list.indexOf(vi); if (k >= 0) list.splice(k, 1); return k >= 0; };

/** Pays from cash, then the bank; false (nothing taken) if there isn't enough. */
function pay(pl: Player, amount: number): boolean {
  if (pl.cash + pl.bank < amount) return false;
  const fromCash = Math.min(pl.cash, amount);
  pl.cash -= fromCash;
  pl.bank -= amount - fromCash;
  return true;
}

/** One of your cars has been destroyed (combat/damage.ts wreckVehicle): it's off your garage; insured,
 *  there's a claim to make. Whoever else wrecked it pays the excess now. */
export function carDestroyed(w: World, v: Vehicle): void {
  const ins = RULES.insurer;
  const owner = w.registry.get(v)?.owner;
  if (!ins || !owner?.startsWith('player:')) return;
  const key = owner.slice('player:'.length);
  const pl = [...w.players.values()].find((p) => p.ownerKey === key);
  if (!pl || !takeOne(pl.garage, v.type)) return;
  const name = VEHICLES[v.type].name;
  takeOne(pl.cover.insured, v.type);
  // Another player did it: the excess is on them.
  const culprit = v.stolenBy && v.stolenBy !== pl.id ? w.players.get(v.stolenBy) : undefined;
  let fee = excessOf(v.type);
  if (culprit) {
    const billed = Math.min(fee, culprit.cash + culprit.bank);
    pay(culprit, billed);
    textTo(culprit, ins.name, `You destroyed ${pl.name}'s insured ${name}. We've billed you $${billed.toLocaleString('en-US')} for their excess.`);
    w.onCars(culprit);
    fee = 0;
  }
  pl.cover.claims.push([v.type, fee, 0]); // every lost owned car keeps its replacement entitlement
  textTo(pl, ins.name, `Your ${name} has been destroyed. Claim it in the Insurance app${fee ? ` ($${fee.toLocaleString('en-US')} excess)` : `, the excess is covered`}.`);
  w.onCars(pl);
}

/** The Insurance app: `buy` cover for a car type you own that isn't yet; `claim` open claim `k`.
 *  Returns what to tell the player. */
export function coverOp(w: World, pl: Player, op: 'buy' | 'claim', n: number): string {
  const ins = RULES.insurer;
  if (!ins) return 'No insurance here.';
  if (op === 'buy') return `Every car you own is insured with ${ins.name}.`;
  const c = pl.cover.claims[n];
  if (!c || c[2]) return 'Nothing to claim.';
  if (c[1] && !pay(pl, c[1])) return `The excess is $${c[1].toLocaleString('en-US')}.`;
  c[1] = 0;
  c[2] = Date.now() + ins.wait * 1000;
  w.onCars(pl);
  return `Claim made. Your ${VEHICLES[c[0]].name} will be ready in ${Math.round(ins.wait)} seconds.`;
}

/** Every second or so: claims whose replacement is ready go back in the garage, still insured. */
export function tickInsurance(w: World): void {
  const now = Date.now();
  for (const pl of w.players.values()) {
    // A replacement must not overflow the garage limit and disappear on the next character load.
    // Leave excess ready claims intact until there is a free slot; do not charge for them again.
    const space = Math.max(0, MAX_GARAGE_CARS - pl.garage.length);
    const ready = pl.cover.claims.filter((c) => c[2] && c[2] <= now).slice(0, space);
    if (!ready.length) continue;
    pl.cover.claims = pl.cover.claims.filter((c) => !ready.includes(c));
    for (const [vi] of ready) {
      pl.garage.push(vi);
      pl.cover.insured.push(vi);
      textTo(pl, RULES.insurer?.name ?? 'Insurance', `Your replacement ${VEHICLES[vi].name} is ready. Call it from the Cars app.`);
    }
    ensureOwned(w, pl);
    w.onCars(pl);
  }
}

/** Dev only ("/wreck"): destroys your own car nearest you (within 100 m), to try a claim. */
export function devWreck(w: World, pl: Player): void {
  const p = w.peds.get(pl.pid);
  if (!p) return;
  const at = w.pedPos(p), owner = 'player:' + pl.ownerKey;
  let best: Vehicle | undefined, d = 100 * 100;
  for (const v of w.vehicles.values()) {
    const dd = (v.body.x - at.x) ** 2 + (v.body.y - at.y) ** 2;
    if (!v.wrecked && dd < d && w.registry.get(v)?.owner === owner) { d = dd; best = v; }
  }
  if (best) { best.hp = 0; wreckVehicle(w, best); }
}

/** Cover from a save, made safe: insured cars only ones in the garage, claims well-formed.
 *  Never truncate valid claims. Network message limits bound browser input; server saves may
 *  legitimately contain many claims. Invalid rows are discarded, not converted to real cars. */
export function loadCover(raw: CarCover | undefined, garage: number[]): CarCover {
  const insured: number[] = [];
  for (const vi of Array.isArray(raw?.insured) ? raw.insured : []) {
    if (Number.isInteger(vi) && count(insured, vi) < count(garage, vi)) insured.push(vi);
  }
  const claims: CarCover['claims'] = [];
  for (const c of Array.isArray(raw?.claims) ? raw.claims : []) {
    if (!Array.isArray(c) || c.length !== 3) continue;
    const [vi, fee, ready] = c;
    if (!Number.isInteger(vi) || vi < 0 || vi >= VEHICLES.length || VEHICLES[vi].movement === 'plane' || !Number.isFinite(fee) || !Number.isFinite(ready)) continue;
    claims.push([vi, Math.max(0, Math.min(fee, excessOf(vi))), Math.max(0, ready)]);
  }
  return { insured, claims };
}
