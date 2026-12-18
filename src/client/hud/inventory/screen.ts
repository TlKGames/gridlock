// The inventory screen (docs/INVENTORY.md): I (or a PlayStation pad's touchpad) opens it over the
// game. Equipment on the left, the grids you carry in the middle, the stash you're at (or who's beside
// you) on the right. Drag things about (R turns one), double-click to use or equip, Ctrl-click to send
// one across to the stash, right-click for the rest; the pad has a cursor (padCursor.ts). Every move
// shows at once and goes to the server, whose next view is the truth.
import type { GearDest, GearItem, GearView } from '../../../shared/gearView';
import { ITEMS, itemIndex } from '../../../shared/packs';
import type { C2S } from '../../../shared/protocol';
import type { NavCmd } from '../../game/input';
import { Drag } from './drag';
import { iconsFor } from './icons';
import { type ItemAct, ItemMenu, tipFor } from './menu';
import { PadCursor } from './padCursor';
import { spotFor,applyMove, type Held, type Spot } from './place';
import { drawCarry, drawEquip, drawSide } from './render';
import { gridsOf,findIn, gearItems } from './view';
import './inventory.css';

export interface InventoryHost {
  send: (m: Extract<C2S, { t: 'item' }>) => void;
  /** The key that opens it (closes it too). */
  isToggleKey: (code: string) => boolean;
  opened: () => void;
  closed: () => void;
  setOptic?: (u: number) => void;
  recoverOptic?: () => (() => void) | undefined;
  /** "Place" on a thing (an ITEMS index): build mode (game/build.ts). */
  place?: (i: number) => void;
  /** "Modify" on a gun (its `u`), at a workbench: the gunsmith screen (hud/gunsmith.ts). */
  modify?: (u: number) => void;
}

export class InventoryScreen {
  readonly events=new AbortController();
  readonly root = document.createElement('div');
  private equip = document.createElement('section');
  private carry = document.createElement('section');
  private side = document.createElement('section');
  private tip = document.createElement('div');
  private view: GearView | null = null;
  private icon: (t: GearItem) => string = () => '';
  private menu: ItemMenu;
  private drag: Drag;
  private pad: PadCursor;
  private padUsed = false;

  constructor(private host: InventoryHost) {
    this.root.className = 'inv';
    this.root.hidden = true;
    const box = document.createElement('div');
    box.className = 'inv-box';
    this.equip.className = 'inv-col inv-equip';
    this.carry.className = 'inv-col inv-carry';
    this.side.className = 'inv-col inv-side';
    box.append(this.equip, this.carry, this.side);
    this.tip.className = 'inv-tip';
    this.tip.hidden = true;
    this.root.append(box, this.tip);
    document.body.appendChild(this.root);
    this.menu = new ItemMenu(this.root);
    const cell = () => parseFloat(getComputedStyle(this.root).getPropertyValue('--cell')) || 46;
    this.drag = new Drag({ root: this.root, view: () => this.view, icon: (t) => this.icon(t), cell, drop: (h, s) => this.place(h, s) });
    this.pad = new PadCursor({
      root: this.root, view: () => this.view, cell, drop: (h, s) => this.place(h, s), use: (t) => this.useOrEquip(t),
      quick: (t) => { if (this.view?.stash) this.act('quick', t.u); }, menu: (t, x, y) => this.openMenu(t, x, y), close: () => this.close(),
    });
    this.listen();
    window.addEventListener('keydown', (e) => this.key(e), {capture:true,signal:this.events.signal});
  }

  get isOpen(): boolean { return !this.root.hidden; }

  /** The server's latest view (it may arrive any time, open or not). */
  set(v: GearView): void {
    if (this.view?.stash?.id !== v.stash?.id) {
      this.drag.cancel();
      this.pad.hide();
      this.menu.close();
      this.tip.hidden = true;
    }
    this.view = v;
    if (this.isOpen && !this.drag.active) this.render();
  }

  toggle(): void { if (this.isOpen) this.close(); else this.open(); }

  open(): void {
    if (this.isOpen) return;
    this.root.hidden = false;
    this.padUsed = false;
    this.render();
    this.host.opened();
  }

  close(): void {
    if (!this.isOpen) return;
    this.drag.cancel();
    this.menu.close();
    this.pad.hide();
    this.tip.hidden = true;
    this.root.hidden = true;
    this.host.closed();
  }

  private render(): void {
    const v = this.view;
    if (!v) return;
    this.icon = iconsFor([...gearItems(v), ...(v.stash?.grid.at.map((p) => p[3]) ?? [])]);
    drawEquip(this.equip, v, this.icon);
    drawCarry(this.carry, v, this.icon);
    const recover = this.host.recoverOptic?.();
    if (recover) {
      const button = document.createElement('button');
      button.textContent = 'Pack deployed tripod';
      button.style.cssText = 'padding:9px;background:#23455b;color:white;border:1px solid #7abdd7;border-radius:6px;cursor:pointer';
      button.onclick = () => { this.close(); recover(); };
      this.carry.prepend(button);
    }
    drawSide(this.side, v, this.icon, {
      selectStash: (id) => this.selectStash(id),
      answer: (offerId, yes) => this.host.send({ t: 'item', op: yes ? 'accept' : 'decline', offerId }),
      trunk: (vid) => this.host.send({ t: 'item', op: 'trunk', vid }),
    });
    if (this.padUsed) this.pad.draw();
  }

  private selectStash(stashId: string): void {
    this.host.send({ t: 'item', op: 'selectStash', stashId });
  }

  private act: ItemAct = (op, u, extra = {}) => {
    // Place: the screen shuts and build mode takes it from there (game/build.ts).
    if (op === 'optic') { this.close(); this.host.setOptic?.(u); return; }
    if (op === 'place') { const t = this.view && gearItems(this.view).find((g) => g.u === u); this.close(); if (t) this.host.place?.(itemIndex(t.id)); return; }
    if (op === 'modify') { this.close(); this.host.modify?.(u); return; }
    this.host.send({ t: 'item', op, u, stashId: this.view?.stash?.id, ...extra });
  };

  /** Puts down what was held where the spot says (at once on screen too). */
  private place(h: Held, spot: Spot): void {
    if (!spot.dest || !this.view) return;
    this.host.send({ t: 'item', op: 'move', stashId: this.view.stash?.id, u: h.u, dest: spot.dest as GearDest });
    applyMove(this.view, h.u, spot.dest);
    this.render();
  }

  /** Double-click / X: a gun or a rig or backpack goes on (or comes off); anything usable is used. */
  private useOrEquip(t: GearItem): void {
    const it = t.gun ? undefined : ITEMS[itemIndex(t.id)];
    if (t.gun || it?.container || t.id.startsWith('rod_')) this.act('equip', t.u);
    else if (it?.use) this.act('use', t.u);
  }

  private openMenu(t: GearItem, x: number, y: number): void {
    if (this.view) this.menu.open(this.view, t, this.act, x, y);
  }

  private thingAt(el: Element | null): GearItem | null {
    const it = el?.closest<HTMLElement>('.inv-it');
    const found = it && this.view ? findIn(this.view, Number(it.dataset.u)) : null;
    return found?.t ?? null;
  }

  private listen(): void {
    const r = this.root;
    r.addEventListener('pointerdown', (e) => {
      this.menu.close();
      this.tip.hidden = true;
      const t = this.thingAt(e.target as Element);
      if (!t) return;
      if (e.button === 0 && (e.ctrlKey || e.metaKey)) { if (this.view?.stash) this.act('quick', t.u); return; }
      this.drag.down(e, (e.target as Element).closest<HTMLElement>('.inv-it')!, t);
    });
    r.addEventListener('dblclick', (e) => { const t = this.thingAt(e.target as Element); if (t) this.useOrEquip(t); });
    r.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const t = this.thingAt(e.target as Element);
      if (t) this.openMenu(t, e.clientX, e.clientY);
    });
    r.addEventListener('pointermove', (e) => {
      if (this.drag.active || this.menu.isOpen) { this.tip.hidden = true; return; }
      const t = this.thingAt(e.target as Element);
      this.tip.hidden = !t;
      if (!t) return;
      this.tip.innerHTML = tipFor(t);
      const w = this.tip.offsetWidth, h = this.tip.offsetHeight;
      Object.assign(this.tip.style, { left: `${Math.min(e.clientX + 16, innerWidth - w - 8)}px`, top: `${Math.min(e.clientY + 16, innerHeight - h - 8)}px` });
    });
  }

  /** Keys while it's open: they're the screen's, not the game's (but for typing a price). */
  private key(e: KeyboardEvent): void {
    if (!this.isOpen || (e.target as HTMLElement | null)?.tagName === 'INPUT') return;
    e.stopPropagation();
    if (e.type !== 'keydown' || e.repeat) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      if (this.menu.isOpen) this.menu.close(); else if (this.drag.active) this.drag.cancel(); else this.close();
    } else if (e.code === 'KeyR' && !this.menu.isOpen) {
      e.preventDefault();
      if(this.drag.active)return this.drag.turn();
      const v=this.view,t=this.thingAt(this.root.querySelector('.inv-grid .inv-it:hover'));
      if(!v||!t)return;
      const from=findIn(v,t.u);
      if(!from||'slot' in from)return;
      const {box,g,k}=from,[x,y,r]=gridsOf(v,box)[g].at[k];
      const held={t,u:t.u,r:!r},spot=spotFor(v,held,{box,g,x,y,px:x,py:y});
      if(spot.ok){this.tip.hidden=true;this.place(held,spot);}
      else this.tip.textContent='No room to rotate here. Drag to a clear spot and press R.';
    }
    else if (this.host.isToggleKey(e.code)) { e.preventDefault(); this.close(); }
  }

  /** The pad's buttons while it's open (game/input.ts onNav). */
  nav(c: NavCmd): void {
    if (!this.isOpen) return;
    this.padUsed = true;
    if (this.menu.isOpen) { this.menu.nav(c); return; }
    const stash = this.view?.stash;
    if (c === 'zoomOut' && stash?.choices && !this.pad.held) {
      const i = stash.choices.findIndex(s => s.id === stash.id);
      this.selectStash(stash.choices[(i + 1) % stash.choices.length].id);
      return;
    }
    this.pad.nav(c);
  }
}
