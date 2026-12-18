// Drawing the inventory screen from the view: the equip slots, the grids you carry, and the side
// (the stash you're at, or who's beside you, an offer to you, a trunk you could open). Things carry
// data-u, grids data-box / data-g, slots data-slot: the screen finds what's under the pointer by them.
import { weightText } from '../../game/units';
import { type EquipSlot, turned } from '../../../shared/gearGrid';
import type { GearGrid, GearItem, GearView } from '../../../shared/gearView';
import { esc } from '../tableFelt';
import { specOf } from './view';

type Icon = (t: GearItem) => string;

/** The equip slots as drawn: label and box size in cells. */
export const SLOT_BOXES: [EquipSlot, string, number, number][] = [
  ['rig', 'Rig', 3, 3], ['backpack', 'Backpack', 3, 3],
  ['rod1','Rod 1',2,1], ['rod2','Rod 2',2,1], ['rod3','Rod 3',2,1],
  ['hand', 'Main hand', 6, 1],
  ['primary', 'Primary', 6, 2], ['secondary', 'Secondary', 6, 2],
  ['holster', 'Holster', 2, 2], ['melee', 'Melee', 2, 2], ['throw', 'Throwable', 2, 2],
];

const cellPx = (n: number) => `calc(var(--cell) * ${n})`;

/** A thing, `r` turned on its side; in a grid it sits at its cells, in a slot it fills the box. */
export function thingEl(t: GearItem, r: boolean, icon: Icon, at?: [number, number]): HTMLElement {
  const s = specOf(t),sizeCells=t.legacy??s.cells,[w, h] = turned(sizeCells, r);
  const el = document.createElement('div');
  el.className = `inv-it${t.gun ? ' gun' : ''}${t.bought ? '' : ' found'}`;
  el.dataset.u = String(t.u);
  if (at) Object.assign(el.style, { left: cellPx(at[0]), top: cellPx(at[1]), width: cellPx(w), height: cellPx(h) });
  const url = icon(t);
  // In a grid the picture is the thing's cells (turned with it); in a slot it's fitted to the box.
  const size = at ? ` style="width:${cellPx(sizeCells[0])};height:${cellPx(sizeCells[1])}"` : '';
  const img = url ? `<img src="${url}" alt="" class="${r ? 'r' : ''}"${size}>` : '';
  const n = t.gun ? (t.ammo ? `<span class="n ammo">${t.ammo}</span>` : '') : t.n > 1 ? `<span class="n">${t.n}</span>` : '';
  el.innerHTML = `${img}<span class="nm">${esc(t.car ? `${s.name} (${t.car})` : s.name)}</span>${n}${t.full ? '<span class="full"></span>' : ''}`;
  return el;
}

export function gridEl(g: GearGrid, box: string, k: number, icon: Icon): HTMLElement {
  const el = document.createElement('div');
  el.className = 'inv-grid';
  el.dataset.box = box;
  el.dataset.g = String(k);
  Object.assign(el.style, { width: cellPx(g.w), height: cellPx(g.h) });
  for (const [x, y, r, t] of g.at) el.appendChild(thingEl(t, r === 1, icon, [x, y]));
  return el;
}

function slotEl(slot: EquipSlot, label: string, w: number, h: number, t: GearItem | undefined, icon: Icon): HTMLElement {
  const el = document.createElement('div');
  el.className = 'inv-slot';
  el.dataset.slot = slot;
  Object.assign(el.style, { width: cellPx(w), height: cellPx(h) });
  el.innerHTML = `<label>${label}</label>`;
  if (t) el.appendChild(thingEl(t, false, icon));
  return el;
}

const head = (text: string, right = '') => { const h = document.createElement('h3'); h.innerHTML = `<span>${text}</span>${right ? `<b>${right}</b>` : ''}`; return h; };
const row = (els: HTMLElement[]) => { const d = document.createElement('div'); d.className = 'inv-row'; d.append(...els); return d; };

/** The equipment column. */
export function drawEquip(col: HTMLElement, v: GearView, icon: Icon): void {
  col.replaceChildren(head('Equipment'));
  const box = (s: EquipSlot) => { const [, label, w, h] = SLOT_BOXES.find((b) => b[0] === s)!; return slotEl(s, label, w, h, v.slots[s], icon); };
  const pair = (a: EquipSlot[]) => { const d = document.createElement('div'); d.className = 'inv-pair'; d.append(...a.map(box)); return d; };
  col.append(box('hand'), pair(['rod1','rod2','rod3']), pair(['rig', 'backpack']), box('primary'), box('secondary'), pair(['holster', 'melee', 'throw']));
}

/** The grids you carry: pockets, then the rig's and backpack's (if you wear them). */
export function drawCarry(col: HTMLElement, v: GearView, icon: Icon): void {
  const grids = (list: GearGrid[], box: string) => row(list.map((g, k) => gridEl(g, box, k, icon)));
  col.replaceChildren(head('Inventory', weightText(v.kg)), grids(v.pockets, 'pockets'));
  col.append(head('Rig'), v.rig.length ? grids(v.rig, 'rig') : empty('No rig on'));
  col.append(head('Backpack'), v.backpack.length ? grids(v.backpack, 'backpack') : empty('No backpack on'));
  function bags(list:GearGrid[],depth:number) {
    for (const g of list) for (const [,,,t] of g.at) if (t.inside) {
      const label=head('↳ '.repeat(depth)+esc(specOf(t).name), t.inside.reduce((n,b)=>n+b.at.length,0)+' stacks');
      col.append(label,grids(t.inside,'bag:'+t.u));
      bags(t.inside,depth+1);
    }
  }
  bags([...v.pockets,...v.rig,...v.backpack],1);
}
const empty = (text: string) => { const p = document.createElement('div'); p.className = 'inv-empty'; p.textContent = text; return p; };

/** What the side buttons do. */
export interface SideActs { selectStash: (id: string) => void; answer: (offerId: string, yes: boolean) => void; trunk: (vid: number) => void }

/** The side: the stash you're at; else an offer to you, a trunk, who's beside you (or nothing). */
export function drawSide(col: HTMLElement, v: GearView, icon: Icon, acts: SideActs): void {
  col.replaceChildren();
  if (v.stash) {
    const { id, name, choices, grid } = v.stash;
    if (choices) {
      const select = document.createElement('select');
      select.className = 'inv-stashes';
      select.setAttribute('aria-label', 'Choose stash');
      for (const spot of choices) select.add(new Option(spot.name, spot.id, false, spot.id === id));
      select.onchange = () => {
        const next = select.value;
        select.value = id!; // Keep the label aligned with the grid until the server replies.
        acts.selectStash(next);
      };
      col.append(head('Stash', 'LB / L1 to cycle'), select);
    } else col.append(head(esc(name)));
    col.append(gridEl(grid, 'stash', 0, icon));
  }
  if (v.offer) {
    const o = v.offer, s = specOf(o.item);
    const card = document.createElement('div');
    card.className = 'inv-card';
    card.innerHTML = `<div><b>${esc(o.name)}</b> offers you ${esc(s.name)}${o.item.n > 1 ? ' ×' + o.item.n : ''} for <b>$${o.price.toLocaleString('en-US')}</b></div><div class="btns"><button type="button" class="primary">Accept</button><button type="button">Decline</button></div>`;
    if (o.item.taggedFish) {
      const warning = document.createElement('div');
      warning.textContent = 'Only the original angler can sell tagged fish at the fish market.';
      card.lastElementChild!.before(warning);
    }
    const [yes, no] = card.querySelectorAll('button');
    yes.onclick = () => acts.answer(o.id, true);
    no.onclick = () => acts.answer(o.id, false);
    col.append(head('Offer'), card);
  }
  if (v.trunk) {
    const t = v.trunk, b = document.createElement('button');
    b.type = 'button';
    b.textContent = `Open the ${t.name}'s trunk`;
    b.onclick = () => acts.trunk(t.vid);
    col.append(head('Trunk'), b);
  }
  if (v.near.length) {
    const list = document.createElement('div');
    list.className = 'inv-people';
    list.innerHTML = v.near.map(([, name]) => `<span>${esc(name)}</span>`).join('');
    col.append(head('Beside you'), list);
  }
}
