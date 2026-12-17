// Player actions and their key bindings: two slots per action, each rebindable. Every action is
// its own setting, grouped by where it applies (on foot, car, helicopter, tank, weapons, general);
// the same key can do different jobs in different groups (Space: jump / handbrake / climb). There
// is no cursor: holding Aim turns mouse motion into a 360° facing; mouse buttons bind like keys.
// Two layouts (game/layouts.ts): Default (fixed, AAA) and Custom (yours: starts from the classic
// keys below and is only ever changed by you).

import { DEFAULT_KEYS, type Layout, layoutOf, setLayout } from './layouts';
import { migrateCombatBindings, COMBAT_KEYS_VERSION } from './combatBindings';

export type Action =
  | 'footUp' | 'footDown' | 'footLeft' | 'footRight' | 'jump' | 'sprint' | 'crouch'
  | 'rod1' | 'rod2' | 'rod3'
  | 'coverHold' | 'call' | 'snowball'
  | 'gas' | 'brake' | 'steerLeft' | 'steerRight' | 'handbrake' | 'horn' | 'gallop' | 'hitch' | 'radioPrev'
  | 'heliForward' | 'heliBack' | 'heliLeft' | 'heliRight' | 'climb' | 'descend'
  | 'turretLeft' | 'turretRight'
  | 'precisionHead' | 'precisionLegs' | 'fire' | 'aim' | 'reload' | 'prevWeapon' | 'nextWeapon' | 'shoulder'
  | 'action' | 'radio' | 'chat' | 'map' | 'scores' | 'phone' | 'inventory' | 'view';

export type ActionKind = 'held' | 'edge' | 'ui';

/** Where an action applies; keys only clash between actions whose contexts overlap. */
export type Context = 'foot' | 'car' | 'air' | 'tank' | 'any';

/** `keys`: the classic keys, Custom's starting point (Default's are game/layouts.ts DEFAULT_KEYS). */
export interface ActionDef { id: Action; label: string; kind: ActionKind; context: Context; group: string; keys: string[] }

const A = (id: Action, label: string, kind: ActionKind, context: Context, group: string, keys: string[]): ActionDef => ({ id, label, kind, context, group, keys });

export const ACTIONS: ActionDef[] = [
  A('rod1','Set down or pick up rod 1','ui','any','Fishing',['KeyJ']),
  A('rod2','Set down or pick up rod 2','ui','any','Fishing',['KeyK']),
  A('rod3','Set down or pick up rod 3','ui','any','Fishing',['KeyL']),
  A('footUp', 'Move up', 'held', 'foot', 'On foot', ['KeyW', 'ArrowUp']),
  A('footDown', 'Move down', 'held', 'foot', 'On foot', ['KeyS', 'ArrowDown']),
  A('footLeft', 'Move left', 'held', 'foot', 'On foot', ['KeyA', 'ArrowLeft']),
  A('footRight', 'Move right', 'held', 'foot', 'On foot', ['KeyD', 'ArrowRight']),
  A('jump', 'Jump, climb, vault or swim up', 'held', 'foot', 'On foot', ['Space']),
  A('crouch', 'Crouch or hold to dive', 'held', 'foot', 'On foot', ['ControlLeft', 'ControlRight']),
  A('coverHold', 'Shelter (hold; Aim to peek)', 'held', 'foot', 'Weapons', ['KeyC']),
  A('precisionHead', 'Top view: aim at head (hold)', 'held', 'foot', 'Weapons', ['KeyV']),
  A('precisionLegs', 'Top view: aim at legs (hold)', 'held', 'foot', 'Weapons', ['KeyB']),
  A('sprint', 'Sprint', 'held', 'foot', 'On foot', ['ShiftLeft']),
  A('snowball', 'Pack / throw snowball', 'edge', 'foot', 'On foot', ['KeyG']),
  A('call', 'Call your car / horse','edge', 'foot', 'On foot', ['KeyH']),
  A('gas', 'Accelerate', 'held', 'car', 'Car', ['KeyW', 'ArrowUp']),
  A('brake', 'Brake / reverse', 'held', 'car', 'Car', ['KeyS', 'ArrowDown']),
  A('steerLeft', 'Steer left', 'held', 'car', 'Car', ['KeyA', 'ArrowLeft']),
  A('steerRight', 'Steer right', 'held', 'car', 'Car', ['KeyD', 'ArrowRight']),
  A('handbrake', 'Handbrake', 'held', 'car', 'Car', ['Space']),
  A('horn', 'Horn / siren / music', 'edge', 'car', 'Car', ['KeyH']),
  A('gallop', 'Gallop (on horseback) / nitrous', 'held', 'car', 'Car', ['ShiftLeft']),
  A('hitch', 'Hitch / unhitch trailer, wagon or sleigh (stopped)', 'edge', 'car', 'Car', ['KeyG']),
  A('heliForward', 'Fly forward', 'held', 'air', 'Helicopter', ['KeyW', 'ArrowUp']),
  A('heliBack', 'Fly back', 'held', 'air', 'Helicopter', ['KeyS', 'ArrowDown']),
  A('heliLeft', 'Turn left', 'held', 'air', 'Helicopter', ['KeyA', 'ArrowLeft']),
  A('heliRight', 'Turn right', 'held', 'air', 'Helicopter', ['KeyD', 'ArrowRight']),
  A('climb', 'Climb', 'held', 'air', 'Helicopter', ['Space']),
  A('descend', 'Descend', 'held', 'air', 'Helicopter', ['ShiftLeft']),
  A('turretLeft', 'Turret left', 'held', 'tank', 'Tank', ['BracketLeft']),
  A('turretRight', 'Turret right', 'held', 'tank', 'Tank', ['BracketRight']),
  A('fire', 'Fire / swing', 'held', 'any', 'Weapons', ['Mouse0']),
  A('aim', 'Aim (hold: crosshair, zoom in)', 'held', 'any', 'Weapons', ['Mouse2']),
  // Everywhere: in a vehicle too (a driver fires one-handed), so nothing in a car shares its key.
  A('reload', 'Reload', 'edge', 'any', 'Weapons', ['KeyR']),
  A('prevWeapon', 'Previous weapon (Snotify playing: previous song)', 'edge', 'any', 'Weapons', ['KeyZ']),
  A('nextWeapon', 'Next weapon (Snotify playing: next song)', 'edge', 'any', 'Weapons', ['KeyX']),
  A('shoulder', 'Chase view: swap the shoulder you look over', 'ui', 'foot', 'Weapons', ['KeyQ']),
  A('action', 'Action: get in/out, talk, shops, property (on foot, hold: info card)', 'ui', 'any', 'General', ['KeyE', 'KeyF']),
  // Never on Reload's key: a driver fires one-handed and reloads (shared/sim/firingArc.ts).
  A('radio', 'Next radio station', 'ui', 'car', 'Car', ['KeyQ', 'Period']),
  A('radioPrev', 'Previous radio station', 'ui', 'car', 'Car', ['Comma']),
  A('chat', 'Chat', 'ui', 'any', 'General', ['KeyT', 'Enter']),
  A('map', 'City map', 'ui', 'any', 'General', ['KeyM']),
  A('scores', 'Scores (hold)', 'ui', 'any', 'General', ['Tab']),
  A('phone', 'Phone', 'ui', 'any', 'General', ['KeyP']),
  A('inventory', 'Inventory', 'ui', 'any', 'General', ['KeyI']),
  A('view', 'View: top-down, first person, chase', 'ui', 'any', 'General', ['Backslash']),
];

/** The order groups are shown in (keyboard and controller tabs). */
export const CONTROL_GROUPS = ['On foot', 'Car', 'Helicopter', 'Tank', 'Weapons', 'General'];

/** Do two contexts ever apply at once? (A tank is driven with the car controls.) */
export function overlaps(a: Context, b: Context): boolean {
  if (a === 'any' || b === 'any' || a === b) return true;
  return (a === 'car' && b === 'tank') || (a === 'tank' && b === 'car');
}

// Bumped when defaults change (v9: every action its own setting, grouped by context; v10/v11: the
// handbrake on Shift as well as Space, then back to Space only).
const STORE = 'gridlock.controls.v11';
export const MAX_KEYS = 2;

/** Readable name for a key code or mouse button. */
export function keyName(code: string): string {
  if (code.startsWith('Mouse')) return ['Left click', 'Middle click', 'Right click', 'Mouse 4', 'Mouse 5'][Number(code.slice(5))] ?? code;
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Arrow')) return `${code.slice(5)} arrow`;
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  const named: Record<string, string> = {
    ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift',
    AltLeft: 'Left Alt', AltRight: 'Right Alt', Space: 'Space', Enter: 'Enter', Tab: 'Tab', Backspace: 'Backspace',
    Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']',
  };
  return named[code] ?? code;
}

/** Inputs every layout has, not rebindable: what they do, by group. */
export const FIXED_KEYS: { group: string; input: string; use: string }[] = [
  { group: 'Weapons', input: '1–9, 0', use: 'Pick a weapon (your inventory\'s slots)' },
  { group: 'Weapons', input: 'Mouse', use: 'Point or look around: in the top view it points (in a vehicle always, on foot with Aim held); in first person and the chase view it looks around' },
  { group: 'General', input: 'Mouse wheel', use: 'Zoom the camera: the chase view in and out, the top view up and down (phone open: scroll it; map open: zoom the map)' },
  { group: 'General', input: 'Arrow keys, Enter, Backspace', use: 'Phone open, on foot: move through it, choose, go back' },
  { group: 'General', input: 'Left click', use: 'Inspect or fire: in the top view it inspects what you click, or fires with Aim held; in first person and the chase view it fires' },
  { group: 'General', input: 'Esc', use: 'Menu; closes whatever\'s open' },
];

/** The classic keys before the radio came off R (what a Custom map saved then still has, if untouched). */
const OLD_RADIO: Partial<Record<Action, string[]>> = { radioPrev: ['KeyQ'], turretLeft: ['Comma'], turretRight: ['Period'] };

/** A saved Custom map with the radio still on Reload's key: the radio loses it, and if that leaves
 *  it no key, it and the keys it moved with that were never changed (Previous on Q, the turret on ,
 *  and .) take the classic ones they have now, as an action new since the save does. */
function offReload(saved: Record<string, string[]>): void {
  const reload = saved.reload ?? ['KeyR'];
  if (!Array.isArray(saved.radio) || !saved.radio.some((k) => k && reload.includes(k))) return;
  saved.radio = saved.radio.filter((k) => k && !reload.includes(k));
  if (saved.radio.length) return;
  delete saved.radio;
  for (const [id, old] of Object.entries(OLD_RADIO)) {
    const s = saved[id]?.filter(Boolean);
    if (s && s.length === old.length && s.every((k, i) => k === old[i])) delete saved[id];
  }
}

export class Bindings {
  /** Custom: the player's own keys (saved). Default is fixed (game/layouts.ts). */
  private map = new Map<Action, string[]>();
  private byKey = new Map<string, Action[]>();
  private layoutNow: Layout;

  constructor() {
    this.defaults();
    this.layoutNow = layoutOf('keys');
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) ?? 'null') as Record<string, string[]> | null;
      if (saved) {
        offReload(saved);
        const migrated = migrateCombatBindings(saved, ACTIONS);
        for (const a of ACTIONS) if (Array.isArray(saved[a.id])) this.map.set(a.id, saved[a.id].filter(k => typeof k === 'string').slice(0, MAX_KEYS));
        // An action added since they saved gets its classic keys, minus any they've given to
        // something that could clash.
        for (const a of ACTIONS) if (!Array.isArray(saved[a.id])) this.map.set(a.id, this.slotsIn('custom', a.id).map((k) => (this.clashes(a.id, k) ? '' : k)));
        if (migrated) this.save();
      }
    } catch { /* corrupt or unavailable storage: defaults */ }
    this.index();
  }

  /** The layout in use: Default (fixed) or Custom (yours). */
  get layout(): Layout { return this.layoutNow; }

  /** Switches layout; Custom's keys are kept whatever's chosen. */
  setLayout(l: Layout): void {
    this.layoutNow = l;
    setLayout('keys', l);
    this.index();
  }

  /** Bound keys (empty slots skipped). */
  keys(a: Action): string[] {
    return this.slots(a).filter(Boolean);
  }

  /** Both slots in order, in the layout in use; '' is an empty slot. */
  slots(a: Action): string[] {
    return this.slotsIn(this.layoutNow, a);
  }

  /** Both slots in a layout. */
  slotsIn(l: Layout, a: Action): string[] {
    const s = l === 'default' ? DEFAULT_KEYS[a] : this.map.get(a) ?? [];
    return Array.from({ length: MAX_KEYS }, (_, i) => s[i] ?? '');
  }

  /** Does Custom already have `code` on an action that could clash with `a`? */
  private clashes(a: Action, code: string): boolean {
    const ctx = ACTIONS.find((d) => d.id === a)!.context;
    return ACTIONS.some((d) => d.id !== a && overlaps(d.context, ctx) && (this.map.get(d.id) ?? []).includes(code));
  }

  actionsFor(code: string): Action[] {
    return this.byKey.get(code) ?? [];
  }

  /** Puts `code` in one slot of `a` in Custom ('' clears it); Default can't be changed. Actions in
   *  other contexts may share the key (Space can jump on foot and handbrake in a car); ones that
   *  could clash lose it. */
  setSlot(a: Action, slot: number, code: string): void {
    if (this.layoutNow !== 'custom') return;
    if (code) {
      const ctx = ACTIONS.find((d) => d.id === a)!.context;
      for (const def of ACTIONS) {
        if (def.id === a || !overlaps(def.context, ctx)) continue;
        this.map.set(def.id, this.slotsIn('custom', def.id).map((k) => (k === code ? '' : k)));
      }
    }
    const cur = this.slotsIn('custom', a).map((k) => (k === code ? '' : k));
    cur[slot] = code;
    this.map.set(a, cur);
    this.save();
  }

  /** Custom back to the classic keys. */
  reset(): void {
    this.defaults();
    this.save();
  }

  /** Custom made a copy of Default (to change from there). */
  copyDefault(): void {
    for (const a of ACTIONS) this.map.set(a.id, [...DEFAULT_KEYS[a.id]]);
    this.save();
  }

  private defaults(): void {
    for (const a of ACTIONS) this.map.set(a.id, [...a.keys]);
  }

  private save(): void {
    this.index();
    try { localStorage.setItem(STORE, JSON.stringify({ ...Object.fromEntries(this.map), [COMBAT_KEYS_VERSION]: ['1'] })); } catch { /* ignore */ }
  }

  /** Key → actions, for the layout in use. */
  private index(): void {
    this.byKey.clear();
    for (const a of ACTIONS) {
      for (const k of this.slots(a.id)) {
        if (!k) continue;
        const list = this.byKey.get(k) ?? [];
        list.push(a.id);
        this.byKey.set(k, list);
      }
    }
  }
}
