// Guns in a player's gear (docs/INVENTORY.md): one of each kind, ammo in it. Only those in an equip
// slot can be used: the ped's weapons are fists, then the gun slots in order (the number keys).
// Everything that hands a player a gun comes through here (factory.giveWeapon).
import { GUN_SLOTS } from '../../../shared/gearGrid';
import { UNARMED, WEAPONS } from '../../../shared/packs';
import type { HeldWeapon, Ped } from '../entities';
import { carried, everything, fitsSlot, type Gear, type GunThing, isGun, newU, placeIn, removeWhere, stowItem, type Thing } from './gear';

/** The weapon lists made from gear, so a list replaced elsewhere is noticed and made again. */
const made = new WeakMap<Ped, HeldWeapon[]>();
export const armedFromGear = (p: Ped): boolean => made.get(p) === p.weapons;

/** A throwable is always carried with one ready when the stack has a supply. */
export function readyThrowable(h: HeldWeapon): void {
  if (h.clip === 0 && h.ammo > 0 && WEAPONS[h.w].kind === 'thrown') { h.ammo--; h.clip++; }
}

export const gunsIn = (gear: Gear): GunThing[] => [...everything(gear)].flatMap(({ t }) => (isGun(t) ? [t] : []));

/** The ped's usable weapons, from the slots: what was in hand stays in hand if it's still there. */
export function arm(gear: Gear, p: Ped): void {
  const was = p.weapons[p.wi]?.w;
  const fists = p.weapons.find((h) => h.w === UNARMED) ?? { w: UNARMED, ammo: 0, clip: 0 };
  const list = [fists, ...GUN_SLOTS.flatMap((s) => { const t = gear.slots[s]; return t && isGun(t) ? [t.h] : []; })];
  for (const h of list) readyThrowable(h);
  p.weapons = list;
  made.set(p, list);
  const k = p.weapons.findIndex((h) => h.w === was);
  if (k !== p.wi || k < 0) p.reloadT = 0;
  p.wi = gear.slots.hand ? 0 : Math.max(0, k);
}

/** Whether a gun of this kind would go anywhere (one you have takes its ammo). */
export function roomForGun(gear: Gear, wi: number): boolean {
  if (gunsIn(gear).some((t) => t.h.w === wi)) return true;
  const t: GunThing = { u: 0, h: { w: wi, ammo: 0, clip: 0 } };
  return GUN_SLOTS.some((s) => !gear.slots[s] && fitsSlot(s, t)) || placeIn(carried(gear).map((g) => ({ ...g, at: [...g.at] })), t);
}

/**
 * Gives a gun (or, one of that kind already had, its ammo): into an empty slot that takes it, else
 * the first space in the grids. `force` (a job's gun): failing both, it takes the slot and what was
 * there is handed back as `out` for the caller to put down. Returns its place in the ped's weapons,
 * the weapon in hand if it went in a grid, or -1 if it went nowhere.
 */
export function giveGun(gear: Gear, p: Ped, wi: number, ammo: number, bought = false, force = false): { wi: number; out?: Thing } {
  const spec = WEAPONS[wi];
  const had = gunsIn(gear).find((t) => t.h.w === wi);
  let out: Thing | undefined;
  if (had) {
    had.h.ammo += ammo;
    readyThrowable(had.h);
    if (bought) had.h.bought = true;
  } else {
    const clip = Math.min(spec.clip, ammo);
    const t: GunThing = { u: newU(), h: { w: wi, ammo: ammo - clip, clip, ...(bought ? { bought: true as const } : {}) } };
    const slot = GUN_SLOTS.find((s) => !gear.slots[s] && fitsSlot(s, t));
    if (slot) gear.slots[slot] = t;
    else if (!placeIn(carried(gear), t)) {
      const s = force ? GUN_SLOTS.find((x) => fitsSlot(x, t)) : undefined;
      if (!s) return { wi: -1 };
      out = gear.slots[s];
      gear.slots[s] = t;
      if (out && placeIn(carried(gear), out)) out = undefined;
    }
  }
  arm(gear, p);
  const k = p.weapons.findIndex((h) => h.w === wi);
  return { wi: k >= 0 ? k : p.wi, ...(out ? { out } : {}) };
}

/** Puts a thing from somewhere else (another player, a stash) on you, as it is: a gun in an empty
 *  slot or your grids (one of that kind you have takes its ammo); a rig or backpack worn if you've
 *  none on; items onto stacks of them, then free space. How many of it went (a gun: 1 or 0). */
export function stowThing(gear: Gear, t: Thing, p?: Ped): number {
  let got = 0;
  if (isGun(t)) {
    const had = gunsIn(gear).find((g) => g.h.w === t.h.w);
    if (had) {
      // Preflight all loose parts together before changing ammo, ownership, or any stack. The
      // clone retains actual grid/stack sizes; serializing a save could sanitize them differently.
      const grids = carried(gear), parts = t.h.parts ?? [], opts = { bought: !!t.h.bought };
      if (parts.length) {
        const trial = structuredClone(grids);
        for (const i of parts) if (stowItem(trial, i, 1, opts) !== 1) return 0;
        for (const i of parts) stowItem(grids, i, 1, opts);
      }
      had.h.ammo += t.h.ammo + t.h.clip;
      readyThrowable(had.h);
      if (t.h.bought) had.h.bought = true; got = 1;
    }
    else {
      const slot = GUN_SLOTS.find((s) => !gear.slots[s] && fitsSlot(s, t));
      if (slot) { gear.slots[slot] = t; got = 1; } else got = placeIn(carried(gear), t) ? 1 : 0;
    }
  } else got = stowItem(carried(gear), t.i, t.n, { catchId: t.catchId, catchLb: t.catchLb, vin: t.vin, bought: !!t.bought, gear, inside: t.grids });
  if (got && p) arm(gear, p);
  return got;
}

/** Takes away every gun of yours that passes `test` (wherever it is). */
export function takeGuns(gear: Gear, p: Ped | undefined, test: (h: HeldWeapon) => boolean): Thing[] {
  const gone = removeWhere(gear, (t) => isGun(t) && test(t.h));
  if (p) arm(gear, p);
  return gone;
}
