// How you see and look, kept on this device across games: the first-person field of view (on foot
// and in a vehicle's seat: render/seatView.ts), how far the mouse turns your head looking around (in
// first person and the chase view) and while Aim is held, the same for the right stick, and whether
// up and down are inverted (game/input.ts, game/padLook.ts). The front end's Settings and the pause
// menu list the same values; a change is live.

const KEY = 'gridlock.viewPrefs'; // (not gridlock.view: that's the view you were in, game/viewChoice.ts)

/** The game's own lens: 50° tall (render/scene.ts). The field of view is shown and kept across, as
 *  it would be on a 16:9 screen, the way games usually give it. */
const BASE_TALL = 50, WIDE = 16 / 9;
const rad = (deg: number) => (deg * Math.PI) / 180;
const across = (tall: number) => (2 * Math.atan(Math.tan(rad(tall) / 2) * WIDE) * 180) / Math.PI;
/** About 79°: the lens as it was before there was a setting. */
const BASE_FOV = across(BASE_TALL);
export const FOV_MIN = 60, FOV_MAX = 110;
/** Sensitivities as percentages of the game's own. */
export const SENS_MIN = 20, SENS_MAX = 300;

export type AimAssistMode = 'off' | 'controller' | 'all';
export interface ViewPrefs { aimAssist: AimAssistMode; fov: number; look: number; aim: number; driving: number; pad: number; invert: boolean }
type Sens = 'look' | 'aim' | 'pad' | 'driving';

const DEFAULTS: ViewPrefs = { aimAssist: 'controller', fov: BASE_FOV, look: 100, aim: 100, driving: 100, pad: 100, invert: false };
const clampTo = (v: unknown, lo: number, hi: number, def: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def);

let prefs: ViewPrefs | null = null;

export function viewPrefs(): ViewPrefs {
  if (prefs) return prefs;
  let raw: Partial<ViewPrefs> | null = null;
  try { raw = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { /* private window, or not ours */ }
  return prefs = {
    fov: clampTo(raw?.fov, FOV_MIN, FOV_MAX, DEFAULTS.fov),
    driving: clampTo(raw?.driving, SENS_MIN, SENS_MAX, 100),
    look: clampTo(raw?.look, SENS_MIN, SENS_MAX, 100), aim: clampTo(raw?.aim, SENS_MIN, SENS_MAX, 100), pad: clampTo(raw?.pad, SENS_MIN, SENS_MAX, 100),
    invert: raw?.invert === true,
    aimAssist: raw?.aimAssist === 'off' || raw?.aimAssist === 'all' ? raw.aimAssist : 'controller',
  };
}

function save(p: ViewPrefs): void {
  prefs = p;
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private window */ }
}

export const aimAssistMode = () => viewPrefs().aimAssist;
export const setAimAssistMode = (aimAssist: AimAssistMode): void => save({ ...viewPrefs(), aimAssist });
export function setFov(deg: number): void { save({ ...viewPrefs(), fov: clampTo(deg, FOV_MIN, FOV_MAX, BASE_FOV) }); }
export function setSens(which: Sens, pct: number): void { save({ ...viewPrefs(), [which]: clampTo(Math.round(pct), SENS_MIN, SENS_MAX, 100) }); }
export function setInvert(on: boolean): void { save({ ...viewPrefs(), invert: on }); }
export function resetFov(): void { setFov(BASE_FOV); }

/** The camera zoom that gives the chosen field of view in your eyes (1: the game's own lens). */
export function fovZoom(): number {
  return Math.tan(rad(BASE_TALL) / 2) / (Math.tan(rad(viewPrefs().fov) / 2) / WIDE);
}

/** How far a turn of the mouse (`aiming`: Aim held) or the stick goes, against the game's own; and
 *  up and down's sign. */
export const mouseLook = (aiming: boolean): number => (viewPrefs().look / 100) * (aiming ? viewPrefs().aim / 100 : 1);
export const padLookScale = (aiming: boolean): number => (viewPrefs().pad / 100) * (aiming ? viewPrefs().aim / 100 : 1);
export const lookUpDown = (): number => (viewPrefs().invert ? -1 : 1);

export const fovLabel = (): string => `${Math.round(viewPrefs().fov)}°`;

/** The game's own lens, as the slider shows it. */
export const FOV_DEFAULT = Math.round(BASE_FOV);

export const VIEW_ABOUT = {
  fov: `How wide you see in first person, on foot and in a vehicle's seat (as on a 16:9 screen; the game's own is ${FOV_DEFAULT}°).`,
  look: 'How far the mouse turns your head looking around, in first person and the chase view.',
  aim: 'How far the mouse or the stick turns you while you aim, against your look sensitivity.',
  driving: 'How quickly the steering reaches full lock with keys or a stick. Lower for gentler turns at speed.',
  pad: 'How fast the right stick turns your head, in first person and the chase view.',
  invert: 'Mouse and stick: push up to look down.',
};
