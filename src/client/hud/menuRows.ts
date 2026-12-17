// One row of an in-game menu (hud/menuModal.ts), built from its MenuRow: the name on the left, and on
// the right a price, slots (a key or button each), or a setting's value in one column the same width
// on every row: a toggle or selector as ‹ value ›, a slider with its readout, or read-only text.
import { uiSound } from '../front/uiSound';

export interface MenuSlot {
  text: string;
  /** Waiting for input / currently selected. */
  active?: boolean;
  empty?: boolean;
  /** None: shown, not changeable (focus passes over it). */
  onClick?: () => void;
}

/** A setting's value: a toggle, a selector (‹ › step it), or a slider. Read live (functions), so a
 *  slider being dragged isn't redrawn under the pointer. */
export type MenuValue =
  | { kind: 'toggle'; on: boolean; set: (on: boolean) => void }
  | { kind: 'select'; text: string; longLabel?: boolean; step: (d: -1 | 1) => void }
  | { kind: 'slider'; min: number; max: number; nudge: number; get: () => number; set: (v: number) => void; format: (v: number) => string };

export interface MenuRow {
  name: string;
  picture?:string;
  sub?: string;
  price?: string;
  affordable?: boolean;
  disabled?: boolean;
  group?: string;
  onClick?: () => void;
  slots?: MenuSlot[];
  value?: MenuValue;
  /** Read-only text in the value column, in the normal text color (a fixed input, a room code). */
  fixed?: string;
  /** Read-only text that changes by itself (a countdown): redrawn in place on each refresh, the
   *  menu not rebuilt (which would lose a click landing as it's rebuilt). */
  ticking?: () => string;
  /** The same for the small line under the name (in place of `sub`). */
  tickingSub?: () => string;
  /** Column headings over the slots ("Primary", "Secondary"): drawn small, never focused. */
  head?: string[];
  /** Set apart from the rows above (Restore defaults, at the foot of a page). */
  gap?: boolean;
}

/** What the menu keeps of a built row: what it focuses, what left / right does there, and the
 *  sliders to bring up to date in place. */
export interface Built {
  focus: HTMLElement[];
  step?: (d: -1 | 1) => void;
  slider?: { input: HTMLInputElement; out: HTMLElement; get: () => number; format: (v: number) => string };
}

const el = (tag: string, cls: string, text = ''): HTMLElement => { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; };

/** `changed`: called after a click or step here changed something (the menu redraws what moved). */
export function buildRow(r: MenuRow, changed: () => void): { row: HTMLElement; built: Built | null } {
  if (r.head) {
    const row = el('div', 'mm-row mm-head');
    row.appendChild(el('div', 'mm-nm', r.name));
    for (const h of r.head) row.appendChild(el('div', `mm-colhead${r.head.length === 1 ? ' wide' : ''}`, h));
    return { row, built: null };
  }
  const live = !r.disabled;
  const v = r.value;
  const acts = live && (!!r.onClick || v?.kind === 'toggle' || v?.kind === 'select');
  const row = el('div', `mm-row${r.gap ? ' gap' : ''}${r.disabled ? ' disabled' : ''}${r.slots ? ' slotted' : ''}${acts && !r.slots ? ' act' : ''}${v || r.fixed !== undefined || r.ticking ? ' valued' : ''}${v?.kind === 'slider' && live ? ' live' : ''}`);
  if(r.picture){
    const image=new Image(66,48);image.alt='';image.src=r.picture;
    row.appendChild(image);
  }
  const nm = row.appendChild(el('div', 'mm-nm', r.name));
  if (r.sub) nm.appendChild(el('small', '', r.sub));
  else if (r.tickingSub) nm.appendChild(el('small', '', r.tickingSub()));
  if (r.price) row.appendChild(el('div', `mm-pr${r.affordable === false ? ' no' : ''}`, r.price));
  // (A lone › opens a list of its own: it sits where the other rows' › do.)
  if (r.fixed !== undefined && !v) row.appendChild(el('div', `mm-val fixed${r.fixed === '›' ? ' more' : ''}`, r.fixed));
  else if (r.ticking && !v) row.appendChild(el('div', 'mm-val fixed', r.ticking()));
  if (r.slots) {
    const focus: HTMLElement[] = [];
    for (const s of r.slots) {
      const b = el('button', `mm-slot${s.active ? ' on' : ''}${s.empty ? ' empty' : ''}${s.onClick ? '' : ' fixed'}${r.slots.length === 1 ? ' wide' : ''}`, s.text) as HTMLButtonElement;
      b.type = 'button';
      row.appendChild(b);
      if (!s.onClick) { b.disabled = true; continue; }
      const click = s.onClick;
      // Kept from the game's own mouse handling (game/input.ts), which would take this click for a
      // key being bound.
      b.addEventListener('mousedown', (e) => e.stopPropagation());
      b.addEventListener('click', (e) => { e.stopPropagation(); click(); changed(); });
      focus.push(b);
    }
    return { row, built: live && focus.length ? { focus } : null };
  }
  if (v) return { row, built: valued(row, v, live, changed) };
  if (r.onClick && live) {
    const act = r.onClick;
    row.addEventListener('click', () => { uiSound('choose'); act(); changed(); });
    return { row, built: { focus: [row] } };
  }
  return { row, built: null };
}

function valued(row: HTMLElement, v: MenuValue, live: boolean, changed: () => void): Built | null {
  const box = row.appendChild(el('div', `mm-val ${v.kind}`));
  if (v.kind === 'select' && v.longLabel) box.classList.add('long-label');
  if (v.kind === 'slider') {
    const input = box.appendChild(document.createElement('input'));
    input.type = 'range';
    input.min = String(v.min); input.max = String(v.max); input.step = '1';
    input.value = String(v.get());
    input.disabled = !live;
    input.tabIndex = -1;
    const out = box.appendChild(el('b', '', v.format(v.get())));
    const fill = () => input.style.setProperty('--k', `${((v.get() - v.min) / (v.max - v.min)) * 100}%`);
    fill();
    input.addEventListener('input', () => { v.set(Number(input.value)); out.textContent = v.format(v.get()); fill(); });
    if (!live) return null;
    const step = (d: -1 | 1) => {
      const now = v.get(), next = Math.max(v.min, Math.min(v.max, now + d * v.nudge));
      if (next === now) return;
      v.set(next);
      input.value = String(v.get());
      out.textContent = v.format(v.get());
      fill();
      uiSound('move');
    };
    return { focus: [row], step, slider: { input, out, get: v.get, format: v.format } };
  }
  const text = v.kind === 'toggle' ? (v.on ? 'On' : 'Off') : v.text;
  const left = box.appendChild(el('button', 'mm-step', '‹')) as HTMLButtonElement;
  box.appendChild(el('span', v.kind === 'toggle' && v.on ? 'on' : '', text));
  const right = box.appendChild(el('button', 'mm-step', '›')) as HTMLButtonElement;
  left.type = right.type = 'button';
  if (!live) { left.disabled = right.disabled = true; return null; }
  const step = (d: -1 | 1) => { uiSound('move'); if (v.kind === 'toggle') v.set(!v.on); else v.step(d); changed(); };
  left.addEventListener('click', (e) => { e.stopPropagation(); step(-1); });
  right.addEventListener('click', (e) => { e.stopPropagation(); step(1); });
  row.addEventListener('click', () => step(1));
  return { focus: [row], step };
}
