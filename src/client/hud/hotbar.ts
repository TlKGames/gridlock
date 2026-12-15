// The hotbar: the inventory's five weapon slots (Primary, Secondary, Holster, Melee, Throwable: keys
// 1-5) along the foot of the screen, each with its picture and rounds, the one in your hands lit.
// A click on a slot takes it up, as its number key does. On foot only: at the wheel the vehicle's own
// weapon is what's shown (hud.ts).
import './hotbar.css';
import { GUN_SLOTS } from '../../shared/gearGrid';
import type { GearView } from '../../shared/gearView';
import { WEAPONS, weaponIndex } from '../../shared/packs';
import { Mode, type YouState } from '../../shared/protocol';
import { iconsFor } from './inventory/icons';
import { digitWeapon, specOf } from './inventory/view';

interface Cell { el: HTMLButtonElement; pic: HTMLImageElement; name: HTMLElement; ammo: HTMLElement }

export class Hotbar {
  private root = document.createElement('div');
  private cells: Cell[] = [];
  private bag: GearView | null = null;
  /** What's drawn, so the DOM is only touched when it changes. */
  private drawn = '';
  /** Slot `d` (1-5) clicked: set by the game. */
  onPick: (d: number) => void = () => {};

  constructor(parent: HTMLElement) {
    this.root.className = 'hud-hotbar';
    this.root.hidden = true;
    parent.appendChild(this.root);
    GUN_SLOTS.forEach((_, i) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'hb-slot';
      el.tabIndex = -1;
      const key = document.createElement('span');
      key.className = 'hb-key';
      key.textContent = String(i + 1);
      const pic = document.createElement('img');
      pic.alt = '';
      pic.draggable = false;
      const name = document.createElement('span');
      name.className = 'hb-name';
      const ammo = document.createElement('span');
      ammo.className = 'hb-ammo';
      el.append(key, pic, name, ammo);
      // Down, not click: the game takes the mouse up for itself (firing) once it's pressed.
      el.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.onPick(i + 1); });
      this.root.appendChild(el);
      this.cells.push({ el, pic, name, ammo });
    });
  }

  setBag(b: GearView): void { this.bag = b; this.drawn = ''; }

  /** Read the initial icons back before the city draw fills the graphics queue.
   *  Later equipment changes still use the usual cache in update(). */
  prepareIcons(): void {
    const bag = this.bag;
    if (bag) iconsFor(GUN_SLOTS.map(slot => bag.slots[slot]).filter(t => !!t));
  }

  update(you: YouState): void {
    const bag = this.bag;
    const show = !!bag && you.mode === Mode.Foot;
    if (this.root.hidden === show) this.root.hidden = !show;
    if (!show) return;
    const slots = GUN_SLOTS.map((s) => bag.slots[s]);
    const pics = iconsFor(slots.filter((t) => !!t));
    const rows = slots.map((t, i) => {
      const lit = digitWeapon(bag, you.w, i + 1) === you.wi && you.w.length > 0;
      if (!t) return { lit, empty: true, pic: '', name: i === 3 ? 'Fists' : '', ammo: '' };
      const w = t.gun ? weaponIndex(t.id) : -1, held = w >= 0 ? you.w.find((h) => h[0] === w) : undefined;
      const spec = w >= 0 ? WEAPONS[w] : undefined;
      const ammo = !spec || spec.clip === 0 ? (t.n > 1 ? `×${t.n}` : '') : !held ? ''
        : spec.kind === 'thrown' ? `×${held[2] + held[1]}` : `${held[2]} / ${held[1]}`;
      return { lit, empty: false, pic: pics(t), name: specOf(t).name, ammo };
    });
    const key = JSON.stringify(rows);
    if (key === this.drawn) return;
    this.drawn = key;
    rows.forEach((r, i) => {
      const c = this.cells[i];
      c.el.classList.toggle('lit', r.lit);
      c.el.classList.toggle('empty', r.empty);
      if (c.pic.getAttribute('src') !== r.pic) { if (r.pic) c.pic.src = r.pic; else c.pic.removeAttribute('src'); }
      c.pic.hidden = !r.pic;
      c.name.textContent = r.name;
      c.ammo.textContent = r.ammo;
    });
  }
}
