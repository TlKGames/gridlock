import { iconsFor } from './inventory/icons';
import { itemCells } from '../../shared/gearGrid';
// Items over a counter (packs ITEMS `sold`, RULES.fenceAt): what a place sells for your bag, and the
// goods a fence will take off you. The server checks everything again (game/items/shop.ts).
import { weightText } from '../game/units';
import { ITEMS, RULES } from '../../shared/packs';
import type { ItemSpec } from '../../shared/packs/types';
import type { BuyKind, GearView, YouState } from '../../shared/protocol';
import { gearItems } from './inventory/view';
import type { MenuRow } from './menuModal';
import { partNote } from './partText';

const $ = (n: number) => `$${n.toLocaleString('en-US')}`;

/** Whether a place with this workplace tag sells items or fences goods (so it has a counter to go to). */
export const dealsIn = (tag: string): boolean => RULES.fenceAt.includes(tag) || ITEMS.some((it) => it.sold?.includes(tag));

/** What an item does, in a few words. */
export function itemNote(it: ItemSpec): string {
  if (it.optic) return it.optic.aperture + ' mm · ' + it.optic.powers.join('/') + '×' + (it.optic.tracking ? ' · Tracking' : '');
  if (it.id === 'pickgun') return 'Halves car lock time while carried · Reusable';
  if (it.part) return partNote(it);
  const u = it.use, c = it.container;
  const holds = c ? `${c.wear === 'rig' ? 'Rig' : 'Backpack'}: holds ${c.grids.reduce((n, [w, h]) => n + w * h, 0)} cells` : '';
  const what = holds || (!u ? (it.value ? `Fences for ${$(it.value)}` : '') : 'heal' in u ? `+${u.heal} health` : 'repair' in u
    ? `Patches a vehicle up to ${Math.round(u.upTo * 100)}%` : u.open === 'pick' ? 'Picks car trunks' : 'Forces car trunks');
  const [w, h] = it.cells ?? [1, 1];
  return [what, `${w}×${h}`, weightText(it.weight)].filter(Boolean).join(' · ');
}

/** The counter's stock: `kind` 'item' at a service, 'goods' at a property, 'market' at a stall. */
export function shopRows(tag: string, you: YouState, _bag: GearView | null, buy: (kind: BuyKind, id: string) => void, kind: 'item' | 'goods' | 'market'): MenuRow[] {
  // Room is space now (docs/INVENTORY.md): the server says if it won't fit.
  const gear=gearItems(_bag);
  const items=ITEMS.filter(it=>it.price && it.sold?.includes(tag));
  const picture=typeof document!=='undefined'?iconsFor(items):undefined;
  return items.map((it) => ({
    name: it.name, picture:picture?.(it),
    sub:itemCells(ITEMS.indexOf(it)).join('×')+' · '+(tag==='property:bait_tackle'?gear.filter(t=>t.id===it.id).reduce((n,t)=>n+t.n,0)+' owned · '+(it.id.startsWith('bait_')&&it.id!=='bait_spoon'?'Single cast':'Reusable'):itemNote(it)), price: $(it.price!), group: it.optic ? 'Camera & optics' : it.place ? 'Hardware' : 'To carry',
    affordable: you.cash + you.bank >= it.price!, onClick: () => buy(kind, it.id),
  }));
}

/** Goods you carry that the fence here takes, a whole stack at a time. */
export function fenceRows(tag: string, bag: GearView | null, buy: (kind: BuyKind, id: string) => void): MenuRow[] {
  if (!bag || !RULES.fenceAt.includes(tag)) return [];
  const rows: MenuRow[] = [];
  for (const r of gearItems(bag)) {
    const it = !r.gun ? ITEMS.find((x) => x.id === r.id) : undefined;
    if (it?.value && !r.full) rows.push({ name: `${it.name}${r.n > 1 ? ' ×' + r.n : ''}`, sub: 'Sell', price: $(it.value * r.n), group: 'Goods', onClick: () => buy('fence', String(r.u)) });
  }
  if (!rows.length) rows.push({ name: 'Nothing on you they buy', group: 'Goods', disabled: true });
  return rows;
}
