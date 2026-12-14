// The city map's legend: one button per kind of marker (icon, name, how many there are) that
// shows or hides it with a click, in folding groups (Shops & garages, Money, Transport...) each
// with a switch for the lot, plus a search box and All / None (which act on what the search
// shows). Plain DOM over the map so it reads at full size and clicks on it never land on the map
// underneath. What's hidden and which groups are folded are remembered in this browser.
import type { MapGroup } from '../../shared/packs/types';
import type { CityMap } from '../../shared/world/city';
import { GROUPS, legendRows, type Row } from './mapLegendRows';
import type { PlacePin } from './placePins';

const STORE = 'gridlock.mapHidden';
const FOLD_STORE = 'gridlock.mapFolded';

type GroupId = MapGroup;
interface Group { id: GroupId; name: string; rows: Row[]; box: HTMLElement; toggle: HTMLButtonElement }

export class MapLegend {
  /** Marker kinds switched off: service verbs, 'property' and 'players'. */
  readonly hidden: Set<string>;
  private folded: Set<string>;
  private buttons = new Map<string, HTMLButtonElement>();
  private counts = new Map<string, HTMLElement>();
  private groups: Group[] = [];
  readonly box = document.createElement('div');
  private search: HTMLInputElement;
  private empty: HTMLElement;

  /** `places`: every fixed pin (hud/placePins.ts); `cards`: card games without a pin of their own. */
  constructor(root: HTMLElement, map: CityMap, places: PlacePin[], cards = false) {
    this.hidden = load(STORE); this.folded = load(FOLD_STORE);
    const { rows, count } = legendRows(map, places, cards);

    const box = this.box;
    box.className = 'map-legend';
    box.addEventListener('mousedown', (e) => e.stopPropagation());
    box.addEventListener('wheel', (e) => e.stopPropagation());
    const head = document.createElement('div');
    head.className = 'ml-head';
    head.innerHTML = '<span>Show</span>';
    // On a phone the list folds away behind "Show" so the map has the screen (game/touch.css).
    head.firstElementChild!.addEventListener('click', () => box.classList.toggle('unfolded'));
    head.append(button('All', 'ml-bulk', () => this.set(this.shown(), false)), button('None', 'ml-bulk', () => this.set(this.shown(), true)));

    // Typing here never reaches the game (game/input.ts skips keys aimed at an input).
    this.search = document.createElement('input');
    this.search.type = 'search';
    this.search.className = 'ml-search';
    this.search.placeholder = 'Search';
    this.search.spellcheck = false;
    this.search.addEventListener('input', () => this.filter());
    this.search.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (this.search.value) { this.search.value = ''; this.filter(); } else this.search.blur();
    });

    const list = document.createElement('div');
    list.className = 'ml-groups';
    for (const [id, name] of GROUPS) {
      const members = rows.filter((r) => r.group === id);
      if (members.length) list.append(this.group(id, name, members, count));
    }
    this.empty = document.createElement('div');
    this.empty.className = 'ml-empty';
    this.empty.textContent = 'Nothing matches';
    this.empty.hidden = true;
    list.append(this.empty);

    box.append(head, this.search, list);
    root.append(box);
    this.refresh();
  }

  /** A count that changes as you play (the card games you know of). */
  count(key: string, n: number): void {
    const c = this.counts.get(key);
    if (c && c.textContent !== String(n)) c.textContent = String(n);
  }

  /** The map closed: let go of the keyboard. */
  blur(): void { this.search.blur(); }

  private group(id: GroupId, name: string, rows: Row[], count: Map<string, number>): HTMLElement {
    const box = document.createElement('div');
    box.className = 'ml-group';
    box.classList.toggle('folded', this.folded.has(id));
    const head = document.createElement('div');
    head.className = 'ml-ghead';
    const fold = button('', 'ml-gfold', () => {
      if (this.search.value.trim()) return; // a search shows every match
      if (this.folded.has(id)) this.folded.delete(id); else this.folded.add(id);
      box.classList.toggle('folded', this.folded.has(id));
      save(FOLD_STORE, this.folded);
    });
    fold.innerHTML = '<span class="ml-chev">▾</span>';
    const label = document.createElement('span');
    label.className = 'ml-gname';
    label.textContent = name;
    fold.append(label);
    const toggle = button('', 'ml-switch', () => {
      const keys = rows.map((r) => r.key);
      this.set(keys, keys.every((k) => !this.hidden.has(k)));
    });
    toggle.title = `Show or hide all of ${name}`;
    head.append(fold, toggle);
    const body = document.createElement('div');
    body.className = 'ml-list';
    for (const r of rows) {
      const b = button('', 'ml-row', () => this.set([r.key], !this.hidden.has(r.key)));
      const nm = document.createElement('span');
      nm.className = 'ml-name';
      nm.textContent = r.label;
      b.append(r.icon, nm);
      const n = count.get(r.key);
      if (n !== undefined || r.key === 'cards') {
        const c = document.createElement('span'); c.className = 'ml-count'; c.textContent = String(n ?? 0); b.append(c);
        this.counts.set(r.key, c);
      }
      this.buttons.set(r.key, b);
      body.append(b);
    }
    box.append(head, body);
    this.groups.push({ id, name, rows, box, toggle });
    return box;
  }

  /** The rows the search leaves showing (all of them with no search). */
  private shown(): string[] {
    return [...this.buttons].filter(([, b]) => !b.hidden).map(([k]) => k);
  }

  private filter(): void {
    const q = this.search.value.trim().toLowerCase();
    let any = false;
    for (const g of this.groups) {
      const whole = !q || g.name.toLowerCase().includes(q);
      let hits = 0;
      for (const r of g.rows) {
        const hit = whole || `${r.label} ${r.kind ?? ''}`.toLowerCase().includes(q);
        this.buttons.get(r.key)!.hidden = !hit;
        if (hit) hits++;
      }
      g.box.hidden = !hits;
      g.box.classList.toggle('folded', !q && this.folded.has(g.id));
      g.box.classList.toggle('searching', !!q);
      any ||= hits > 0;
    }
    this.empty.hidden = any;
  }

  private set(keys: string[], off: boolean): void {
    for (const k of keys) { if (off) this.hidden.add(k); else this.hidden.delete(k); }
    save(STORE, this.hidden);
    this.refresh();
  }

  private refresh(): void {
    for (const [k, b] of this.buttons) {
      const on = !this.hidden.has(k);
      b.classList.toggle('off', !on);
      b.setAttribute('aria-pressed', String(on));
    }
    for (const g of this.groups) {
      const on = g.rows.filter((r) => !this.hidden.has(r.key)).length;
      g.toggle.classList.toggle('on', on === g.rows.length);
      g.toggle.classList.toggle('mixed', on > 0 && on < g.rows.length);
      g.toggle.setAttribute('aria-pressed', on === g.rows.length ? 'true' : on ? 'mixed' : 'false');
    }
  }
}

function load(key: string): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(key) ?? '[]') as string[]); } catch { return new Set(); }
}

function save(key: string, set: Set<string>): void {
  try { localStorage.setItem(key, JSON.stringify([...set])); } catch { /* private window */ }
}

function button(text: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.textContent = text;
  b.tabIndex = -1; // keys belong to the game; a focused button would eat Space/Enter
  b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
  return b;
}
