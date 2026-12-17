import { gameWindow } from './gameWindow';
// Accessibility, kept on this device across games: how much the camera shakes (blasts, hits taken:
// render/camera.ts, render/eyeKick.ts) and how a storm's lightning flashes (render/weather.ts).
// Both settings menus list them (game/settingsRegistry.ts).

const SHAKE_KEY = 'gridlock.shake', FLASH_KEY = 'gridlock.flashes';

export type Shake = 'full' | 'reduced' | 'off';
export const SHAKES: [Shake, string][] = [['full', 'Full'], ['reduced', 'Reduced'], ['off', 'Off']];
const SHAKE_SCALE: Record<Shake, number> = { full: 1, reduced: 0.4, off: 0 };

const read = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string | null): void => {
  try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private window */ }
};

let shake: Shake | null = null;
let softFlashes: boolean | null = null;
// Earlier Hold was stored as an absent key; those profiles now adopt the new Toggle default.
// Explicit Hold choices from this version persist as 'off'.
let toggleCrouch: boolean | null = null;
export function crouchToggle(): boolean {
  if (toggleCrouch === null) {
    const choice = read('gridlock.crouchToggle');
    toggleCrouch = choice === null ? !gameWindow() : choice !== 'off';
  }
  return toggleCrouch;
}
export function setCrouchToggle(on: boolean): void { toggleCrouch = on; write('gridlock.crouchToggle', on ? 'on' : 'off'); }

export function cameraShake(): Shake {
  if (shake) return shake;
  const v = read(SHAKE_KEY);
  return shake = v === 'reduced' || v === 'off' ? v : 'full';
}
export function setCameraShake(s: Shake): void { shake = s; write(SHAKE_KEY, s === 'full' ? null : s); }
/** What a jolt is multiplied by. */
export const shakeScale = (): number => SHAKE_SCALE[cameraShake()];

/** Lightning drawn as a soft glow instead of bright flickers. */
export function softLightning(): boolean {
  if (softFlashes === null) softFlashes = read(FLASH_KEY) === 'soft';
  return softFlashes;
}
export function setSoftLightning(on: boolean): void { softFlashes = on; write(FLASH_KEY, on ? 'soft' : null); }

let damageFlash: Shake | null = null;
export function damageFlashes(): Shake {
  if (damageFlash) return damageFlash;
  const v = read('gridlock.damageFlash');
  return damageFlash = v === 'off' || v === 'reduced' ? v : 'full';
}
export function setDamageFlashes(s: Shake): void { damageFlash = s; write('gridlock.damageFlash', s === 'full' ? null : s); }
export const damageFlashScale = (): number => SHAKE_SCALE[damageFlashes()];
