// Down in the streets or looking down on them: first person and the chase view put the camera among
// the buildings (render/seatView.ts), the top-down camera looks straight down. Things built for one
// view or the other listen here: most cutaways shut at eye level, shop signs stand up, the sky shows.
import * as THREE from 'three';

type Listener = (eyes: boolean) => void;

const listeners: Listener[] = [];
let on = false;
const ahead = new THREE.Vector3();

/** Whether the camera's down in the streets right now. */
export const atEyeLevel = (): boolean => on;
let cam: THREE.Camera | null = null;
/** The camera last watched (for what's drawn by where you're looking from: wetStreaks.ts). */
export const eyeCamera = (): THREE.Camera | null => cam;

/** Called now with the current view and again whenever it changes. */
export function onEyeLevel(fn: Listener): void {
  listeners.push(fn);
  fn(on);
}

/** Each frame once the camera's placed (scene.ts applyWeather): the top-down camera looks straight
 *  down; a view from the street never tips that far (game/input.ts holds your head within 69°). */
export function watchEyeLevel(camera: THREE.Camera): void {
  cam = camera;
  const eyes = camera.getWorldDirection(ahead).y > -0.97;
  if (eyes === on) return;
  on = eyes;
  for (const fn of listeners) fn(eyes);
}
