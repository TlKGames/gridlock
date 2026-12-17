// What you can do with a thing (right-click, or RB on the pad), and what it is (hovering): use, equip
// or take off, modify a gun at a workbench, across to the stash, split, drop, give or offer it to a
// player beside you.
import type { GearItem, GearView } from '../../../shared/gearView';
import { ITEMS, itemIndex, WEAPONS, weaponIndex } from '../../../shared/packs';
import type { NavCmd } from '../../game/input';
import { itemNote } from '../itemRows';
import { esc } from '../tableFelt';
import { findIn, specOf } from './view';

/** What the menu sends: an item op on thing `u`. */
export type ItemAct = (op: 'use' | 'equip' | 'quick' | 'split' | 'drop' | 'give' | 'offer' | 'optic' | 'place' | 'modify', u: number, extra?: { n?: number; to?: number; price?: number }) => void;

interface Entry { label: string; run: () => void; price?: (n: number) => void }

/** The menu's entries for thing `t`. */
function entries(v: GearView, t: GearItem, act: ItemAct): Entry[] {
  const where = findIn(v, t.u), inSlot = !!where && 'slot' in where, inStash = !!where && 'box' in where && where.box === 'stash';
  const it = t.gun ? undefined : ITEMS[itemIndex(t.id)];
  const out: Entry[] = [];
  if (it?.use && !inStash) out.push({ label: 'Use', run: () => act('use', t.u) });
  if (it?.optic && !inStash) out.push({ label: 'Set up tripod', run: () => act('optic', t.u) });
  if (it?.place && !inStash) out.push({ label: 'Place', run: () => act('place', t.u) });
  if (t.gun || it?.container || t.id.startsWith('rod_')) out.push({ label: inSlot ? 'Take off' : 'Equip', run: () => act('equip', t.u) });
  // At a workbench (a gun shop's, or at a place of yours): onto the gunsmith screen (hud/gunsmith.ts).
  if (t.gun && v.bench && WEAPONS[weaponIndex(t.id)]?.parts) out.push({ label: 'Modify', run: () => act('modify', t.u) });
  if (v.stash) out.push({ label: inStash ? 'Take' : 'Put in the stash', run: () => act('quick', t.u) });
  if (t.n > 1) out.push({ label: `Split (${Math.floor(t.n / 2)})`, run: () => act('split', t.u, { n: Math.floor(t.n / 2) }) });
  if (!inStash) {
    out.push({ label: t.n > 1 ? `Drop all ${t.n}` : 'Drop', run: () => act('drop', t.u, { n: t.n }) });
    if (t.n > 1) out.push({ label: 'Drop one', run: () => act('drop', t.u, { n: 1 }) });
    for (const [id, name] of v.near) {
      out.push({ label: `Give to ${name}`, run: () => act('give', t.u, { n: t.n, to: id }) });
      out.push({ label: `Sell to ${name}…`, run: () => {}, price: (price) => act('offer', t.u, { n: t.n, to: id, price }) });
    }
  }
  return out;
}

export class ItemMenu {
  private el = document.createElement('div');
  private list: Entry[] = [];
  private sel = 0;

  constructor(root: HTMLElement) {
    this.el.className = 'inv-menu';
    this.el.hidden = true;
    root.appendChild(this.el);
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  get isOpen(): boolean { return !this.el.hidden; }

  open(v: GearView, t: GearItem, act: ItemAct, x: number, y: number): void {
    this.list = entries(v, t, act);
    if (!this.list.length) return;
    this.sel = 0;
    this.el.hidden = false;
    this.draw();
    const r = this.el.getBoundingClientRect();
    Object.assign(this.el.style, { left: `${Math.min(x, innerWidth - r.width - 8)}px`, top: `${Math.min(y, innerHeight - r.height - 8)}px` });
  }

  close(): void { this.el.hidden = true; this.el.replaceChildren(); }

  private draw(): void {
    this.el.replaceChildren();
    this.list.forEach((e, k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = e.label;
      b.classList.toggle('sel', k === this.sel);
      b.onclick = () => this.choose(k);
      this.el.appendChild(b);
    });
  }

  /** "Sell to…": the menu becomes a price to ask. */
  private choose(k: number): void {
    const e = this.list[k];
    if (!e) return;
    if (!e.price) { this.close(); e.run(); return; }
    this.el.replaceChildren();
    const box = document.createElement('div');
    box.className = 'price';
    box.innerHTML = '<input type="number" min="0" step="10" placeholder="Price $"><button type="button">Offer</button>';
    const input = box.querySelector('input')!, go = () => { const n = Math.floor(Number(input.value)); if (n >= 0) { this.close(); e.price!(n); } };
    box.querySelector('button')!.onclick = go;
    input.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') go(); if (ev.key === 'Escape') this.close(); };
    this.el.appendChild(box);
    input.focus();
  }

  /** The pad: up / down to pick, A to choose, B to close. */
  nav(c: NavCmd): void {
    if (c === 'back') { this.close(); return; }
    if (c === 'ok') { this.choose(this.sel); return; }
    if (c === 'up' || c === 'down') { this.sel = (this.sel + (c === 'up' ? -1 : 1) + this.list.length) % this.list.length; this.draw(); }
  }
}

/** The tooltip's text for a thing. */
export function tipFor(t: GearItem): string {
  const s = specOf(t);
  let note = '';
  if (t.gun) {
    const w = WEAPONS[weaponIndex(t.id)];
    note = [w?.clip ? `${t.ammo ?? 0} rounds` : '', `${s.cells[0]}×${s.cells[1]}`].filter(Boolean).join(' · ');
  } else {
    const it = ITEMS[itemIndex(t.id)];
    note = [it?itemNote(it):'',s.cells.join('×')].filter(Boolean).join(' · ');
  }
  const tag = t.bought ? 'Bought: yours to keep' : 'Found: left behind if you die';
  note+=(t.legacy?' · Old packing, expands when moved':'')+' · R to rotate';
  return `<b>${esc(s.name)}${t.n > 1 ? ' ×' + t.n : ''}</b>${t.car ? `For the ${esc(t.car)}<br>` : ''}${esc(note)}${t.full ? '<br>Has things in it' : ''}<br><span class="tag">${tag}</span>`;
}
