// Control layouts (docs/CONTROLS.md): "Default", laid out the way the big open-world games lay out
// keyboard, mouse and controller, and "Custom", the player's own (the keys they've always had,
// changed however they like). Choosing Default never touches Custom: switching back finds it as it
// was. Keyboard and controller each have their own choice.
//
// Someone who has played before (anything of ours in this browser) is on Custom, so their controls
// stay exactly as they were; someone new starts on Default.
import type { Action } from './controls';
import type { PadAction } from './gamepad';

export type Layout = 'default' | 'custom';
export type Device = 'keys' | 'pad';

const STORE = 'gridlock.layout.v1';

/** The AAA layout for keyboard and mouse: what each action is on (two slots). */
export const DEFAULT_KEYS: Record<Action, string[]> = {
  snowball: ['KeyG'],
  rod1:['KeyJ'], rod2:['KeyK'], rod3:['KeyL'],
  footUp: ['KeyW', 'ArrowUp'], footDown: ['KeyS', 'ArrowDown'], footLeft: ['KeyA', 'ArrowLeft'], footRight: ['KeyD', 'ArrowRight'],
  coverHold: ['KeyC'], precisionHead: ['KeyV'], precisionLegs: ['KeyB'], jump: ['Space'], crouch: ['ControlLeft', 'ControlRight'], sprint: ['ShiftLeft'], call: ['KeyH'],
  gas: ['KeyW', 'ArrowUp'], brake: ['KeyS', 'ArrowDown'], steerLeft: ['KeyA', 'ArrowLeft'], steerRight: ['KeyD', 'ArrowRight'],
  handbrake: ['Space'], horn: ['KeyH'], gallop: ['ShiftLeft'], hitch: ['KeyG'],
  // Radio: Q, with . and , for next and previous.
  radio: ['KeyQ', 'Period'], radioPrev: ['Comma'],
  heliForward: ['KeyW', 'ArrowUp'], heliBack: ['KeyS', 'ArrowDown'], heliLeft: ['KeyA', 'ArrowLeft'], heliRight: ['KeyD', 'ArrowRight'],
  climb: ['Space'], descend: ['ShiftLeft'],
  // The mouse points the turret; these nudge it.
  turretLeft: ['BracketLeft'], turretRight: ['BracketRight'],
  fire: ['Mouse0'], aim: ['Mouse2'], reload: ['KeyR'], prevWeapon: ['KeyZ'], nextWeapon: ['KeyX'], shoulder: ['KeyQ'],
  action: ['KeyF', 'KeyE'], chat: ['KeyT', 'Enter'], map: ['KeyM'], scores: ['Tab'], phone: ['KeyP'], inventory: ['KeyI'],
  view: ['Backslash'],
};

/** The AAA layout for a controller (standard mapping: 0 A/Cross, 1 B/Circle, 2 X/Square,
 *  3 Y/Triangle, 4 LB/L1, 5 RB/R1, 8 View/Share, 9 Menu/Options, 10 L3, 11 R3, 12-15 D-pad up,
 *  down, left, right). */
export const DEFAULT_PAD: Record<PadAction, number> = {
  // L3 sprints on foot (click to run) and sounds the horn driving; R3 changes the view; A calls
  // your car; the touchpad hitches. B reloads everywhere (a driver or pilot fires one-handed), so
  // the radio is D-pad down in a vehicle (taken from Scores: game/input.ts) and descending is X.
  // Every car button's taken, so the previous station is left for Custom.
  coverHold: -1, precisionHead: -1, precisionLegs: -1, jump: 2, crouch: -1, sprint: 10, call: 0, reload: 1, view: 11,
  handbrake: 0, horn: 10, gallop: 2, hitch: 17, radio: 13, radioPrev: -1,
  climb: 0, descend: 2,
  fire: 5, prevWeapon: 14, nextWeapon: 15,
  action: 3, phone: 12, map: 8, scores: 13, menu: 9, inventory: 4,
};

function load(): Record<Device, Layout> {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? 'null') as Partial<Record<Device, Layout>> | null;
    if (saved?.keys && saved.pad) return { keys: saved.keys, pad: saved.pad };
    // First time: anyone who's played before keeps their controls (Custom); someone new gets Default.
    // (What a game leaves behind: characters, rebound keys or buttons, settings, the changelog read.)
    const PLAYED = ['gridlock.characters', 'gridlock.controls', 'gridlock.pad', 'gridlock.changelogSeen', 'gridlock.quality', 'gridlock.char'];
    let played = false;
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i) ?? ''; if (PLAYED.some((p) => k.startsWith(p))) { played = true; break; } }
    const first: Layout = played ? 'custom' : 'default';
    const out = { keys: first, pad: first };
    localStorage.setItem(STORE, JSON.stringify(out));
    return out;
  } catch { return { keys: 'custom', pad: 'custom' }; }
}

/** The layout a device is on now. */
export const layoutOf = (d: Device): Layout => load()[d];

export function setLayout(d: Device, l: Layout): void {
  try { localStorage.setItem(STORE, JSON.stringify({ ...load(), [d]: l })); } catch { /* ignore */ }
}
