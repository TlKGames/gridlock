import { inReach, type Tripod, type OpticsOp } from '../../../shared/optics';
import { ITEMS, itemIndex, WANTED, witnessFaction } from '../../../shared/packs';
import { Mode, type S2C } from '../../../shared/protocol';
import { onRoof, ROOF_MIN } from '../../../shared/sim/roofWalk';
import { LEVEL_BAND } from '../../../shared/world/levels';
import { roomAt } from '../ai/doors';
import type { Player } from '../entities';
import { addHeat } from '../systems/wanted';
import type { World } from '../world';
import { carried, find, isGun, stowItem, takeOff } from './gear';

export interface SavedTripod extends Tripod { owner: string; bought: boolean }
interface Watch { target: number; since: number; last: number; warned: boolean; reported: boolean }

// One deployed instrument per character. It is outside all storage grids until
// recovered, so moving a household never sweeps a second copy into its stash.
export class Optics {
  private next = 1;
  private stands = new Map<string, SavedTripod>();
  private watches = new Map<Player, Watch>();
  constructor(private w: World, saved: SavedTripod[] = []) {
    if (!Array.isArray(saved)) return;
    for (const s of saved) {
      if (!s?.owner || !ITEMS[itemIndex(s.item)]?.optic || ![s.x, s.y, s.alt, s.angle].every(Number.isFinite)) continue;
      this.stands.set(s.owner, { ...s, id: this.next++ });
    }
  }
  save() { return [...this.stands.values()]; }
  reset(key: string) { if (this.stands.delete(key)) this.sync(); }
  leave(pl: Player) { this.watches.delete(pl); }
  sendTo(pl: Player) {
    const list = this.save().map(({ owner, bought, ...s }) => ({ ...s, mine: owner === pl.ownerKey }));
    pl.send({ t: 'optics', list } satisfies S2C);
  }
  private sync() { for (const pl of this.w.players.values()) this.sendTo(pl); }

  handle(pl: Player, m: OpticsOp): boolean {
    const w = this.w, p = w.peds.get(pl.pid), s = this.stands.get(pl.ownerKey);
    if (!p || p.dead || pl.down || pl.jailed || p.vehicle || p.down > 0 || pl.mode !== Mode.Foot || pl.hockey) return false;
    const warn = (text: string) => { w.notify('warn', text, pl); return false; };
    const b = p.body;
    if (m.op === 'set') {
      if (s) return warn('Pack your other tripod from inventory first.');
      const f = find(pl.gear, m.u);
      if (!f || isGun(f.t)) return false;
      const spec = ITEMS[f.t.i];
      if (!spec?.optic) return false;
      const x = b.x + Math.cos(b.angle) * 1.15, y = b.y + Math.sin(b.angle) * 1.15;
      const roof = b.alt > ROOF_MIN;
      if (p.sitAt || b.x >= LEVEL_BAND || (roof ? !onRoof(w.statics, x, y, b.alt)
        : roomAt(w, b.x, b.y) || roomAt(w, x, y) || w.map.isWater(x, y) || w.map.onRoad(x, y))
        || w.statics.resolveCircle({ x, y }, 0.42, b.alt, true) || w.statics.raycast(b.x, b.y, x, y, b.alt + 0.8)
        || this.save().some(t => Math.abs(t.alt - b.alt) < 1 && Math.hypot(t.x - x, t.y - y) < 1))
        return warn('Face a clear outdoor spot or a flat roof.');
      if (!takeOff(pl.gear, m.u, 1)) return false;
      this.stands.set(pl.ownerKey, { id: this.next++, item: spec.id, x, y, alt: b.alt, angle: b.angle,
        owner: pl.ownerKey, bought: !!f.t.bought });
      w.notify('info', 'Tripod ready. Use it here or pack it from inventory.', pl);
    } else if (s && m.id === s.id) {
      if (m.op === 'look') {
        if (inReach(s, b) && Number.isFinite(m.yaw) && Number.isFinite(m.pitch)) this.watch(pl, s, m.yaw, m.pitch);
        return false;
      }
      if (m.op !== 'pack') return false;
      if (!stowItem(carried(pl.gear), itemIndex(s.item), 1, { bought: s.bought })) return warn('Make room before packing your tripod.');
      this.stands.delete(pl.ownerKey);
      this.leave(pl);
      w.notify('info', 'Optics packed.', pl);
    } else return false;
    this.sync();
    return true;
  }

  // Only count uninterrupted observation of a visible civilian. Panning
  // across the street, tracking the sky and looking at an empty wall are safe.
  private watch(pl: Player, s: Tripod, yaw: number, pitch: number) {
    const w = this.w, prev = this.watches.get(pl);
    if (prev && w.time - prev.last < 0.24) return;
    let target = 0, nearest = 55;
    if (Math.abs(pitch) < 1.5) w.pedsNear(s.x, s.y, nearest, p => {
      if (p.dead || p.player || p.vehicle || !witnessFaction(p.faction)) return;
      const b = p.body, x = b.x - s.x, y = b.y - s.y, d = Math.hypot(x, y);
      if (d < 3 || d >= nearest || x * Math.cos(yaw) + y * Math.sin(yaw) < d * 0.999
        || Math.abs(s.alt + d * Math.tan(pitch) - b.alt) > 1.1) return;
      if (w.statics.raycast(s.x, s.y, b.x, b.y, Math.min(s.alt, b.alt) + 1.4)) return;
      target = p.id; nearest = d;
    });
    if (!target) { this.leave(pl); return; }
    if (!prev || prev.target !== target || w.time - prev.last > 1) {
      this.watches.set(pl, { target, since: w.time, last: w.time, warned: false, reported: false });
      return;
    }
    prev.last = w.time;
    if (!prev.warned && w.time - prev.since >= 3) {
      prev.warned = true;
      w.notify('warn', 'A neighbor spotted you. “Point that somewhere else!”', pl);
    } else if (!prev.reported && w.time - prev.since >= 7) {
      prev.reported = true;
      w.notify('warn', 'The neighbor called the police.', pl);
      addHeat(pl, Math.max(0, WANTED[0].heat - pl.heat));
    }
  }
}
