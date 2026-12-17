// The player's settings, defined once for both settings menus: the front end's (front/screens/
// settings.ts) and the in-game menu's (hud/menuSettings.ts). Each has its page, its kind (a toggle,
// a selector or a slider), how to read and change it, how to put it back to its default, and a line
// about it (the front end's side panel shows it). Everything is saved on this device under the keys
// it always had. The game hands in what it has live (its Sound, graphics governor and performance
// monitor); the front end has none of those and goes by what's saved.
import { RADIO_DEFAULT_ABOUT, RADIO_DEFAULT_LABEL, radioDefaultName, resetRadioDefault, stepRadioDefault } from '../audio/radioDefault';
import { savedVolume, saveVolume, type Sound, VOLUME, type VolumeKind } from '../audio/sound';
import { PERFORMANCE_KEY, type PerformancePanel } from '../hud/performancePanel';
import type { Quality } from '../render/scene';
import { damageFlashes, setDamageFlashes, crouchToggle, setCrouchToggle, cameraShake, setCameraShake, setSoftLightning, SHAKES, softLightning } from './accessSettings';
import { CHASE_ZOOM, type CameraZoom, TOP_ZOOM } from './cameraZoom';
import { fullscreenOn, fullscreenText, setFullscreen } from './fullscreen';
import { aimAssistMode, setAimAssistMode } from './viewSettings';
import { compassPrefs, compassRows, resetCompass, setCompassOn } from './compassSettings';
import { MIRROR_ABOUT, MIRROR_LABEL, mirrorReflections, setMirrorReflections } from './mirrorSettings';
import { setUnitSystem, unitSystem } from './units';
import { savedQuality, saveQuality, type QualityGovernor } from './quality';
import { RADAR_ABOUT, RADAR_LABEL, radarNorthUp, setRadarNorthUp } from './radarSettings';
import { assistEveryView, setAssistEveryView, STEER_ASSIST_ABOUT } from './steerAssist';
import { FOV_MAX, FOV_MIN, resetFov, SENS_MAX, SENS_MIN, setFov, setInvert, setSens, VIEW_ABOUT, viewPrefs } from './viewSettings';

export type SettingsPage = 'gameplay' | 'camera' | 'controls' | 'graphics' | 'audio' | 'hud' | 'accessibility';
export const PAGES: [SettingsPage, string][] = [
  ['gameplay', 'Gameplay'], ['camera', 'Camera'], ['controls', 'Controls'], ['graphics', 'Graphics'],
  ['audio', 'Audio'], ['hud', 'HUD'], ['accessibility', 'Accessibility'],
];

interface Base { id: string; page: SettingsPage; label: string; about: string; reset(): void }
export interface ToggleSetting extends Base { kind: 'toggle'; get(): boolean; set(on: boolean): void }
export interface SelectSetting extends Base { kind: 'select'; text(): string; step(d: -1 | 1): void }
export interface SliderSetting extends Base {
  kind: 'slider'; min: number; max: number;
  /** One press left or right. */
  nudge: number;
  get(): number; set(v: number): void; format(v: number): string;
}
export type Setting = ToggleSetting | SelectSetting | SliderSetting;

/** What the game has live; the front end passes nothing. */
export interface SettingsHost { sound?: Sound; quality?: QualityGovernor; performance?: PerformancePanel }

const read = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string | null): void => {
  try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private window */ }
};

type Spec<S extends Setting> = Omit<S, 'kind' | 'page'>;
const toggle = (page: SettingsPage, s: Spec<ToggleSetting>): ToggleSetting => ({ kind: 'toggle', page, ...s });
const select = (page: SettingsPage, s: Spec<SelectSetting>): SelectSetting => ({ kind: 'select', page, ...s });
const slider = (page: SettingsPage, s: Spec<SliderSetting>): SliderSetting => ({ kind: 'slider', page, ...s });

/** A selector over a fixed list of choices, stepping either way and around. */
function choices<T>(list: [T, string][], get: () => T, set: (v: T) => void): Pick<SelectSetting, 'text' | 'step'> {
  const at = () => Math.max(0, list.findIndex(([v]) => v === get()));
  return { text: () => list[at()][1], step: (d) => set(list[(at() + d + list.length) % list.length][0]) };
}

const zoom = (id: string, label: string, z: CameraZoom): SelectSetting =>
  select('camera', { id, label, about: z.about(), text: z.label, step: (d) => z.step(d), reset: () => z.reset() });

const QUALITIES: [Quality, string][] = [['high', 'High'], ['medium', 'Medium'], ['low', 'Low']];

function volume(h: SettingsHost, k: VolumeKind, label: string, about: string): SliderSetting {
  const live = { master: 'masterPercent', game: 'gamePercent', music: 'musicPercent' } as const;
  const setLive = { master: 'setMaster', game: 'setGame', music: 'setMusic' } as const;
  const set = (v: number) => (h.sound ? h.sound[setLive[k]](v) : saveVolume(k, v));
  return slider('audio', {
    id: `volume.${k}`, label, about, min: 0, max: 100, nudge: 5, format: (v) => `${v}%`,
    get: () => (h.sound ? h.sound[live[k]] : savedVolume(k)), set, reset: () => set(VOLUME[k].def),
  });
}

function sensitivity(id: 'look' | 'aim' | 'pad' | 'driving', label: string): SliderSetting {
  return slider('controls', {
    id: `view.${id}`, label, about: VIEW_ABOUT[id], min: SENS_MIN, max: SENS_MAX, nudge: 10, format: (v) => `${v}%`,
    get: () => viewPrefs()[id], set: (v) => setSens(id, v), reset: () => setSens(id, 100),
  });
}

/** Every setting, in page order. */
export function allSettings(h: SettingsHost = {}): Setting[] {
  const perfOn = () => (h.performance ? h.performance.enabled : read(PERFORMANCE_KEY) === 'on');
  const setPerf = (on: boolean) => { if (h.performance) { if (h.performance.enabled !== on) h.performance.toggle(); } else write(PERFORMANCE_KEY, on ? 'on' : 'off'); };
  const quality = () => (h.quality ? h.quality.choice : savedQuality() ?? 'high');
  const setQuality = (q: Quality) => { if (h.quality) h.quality.choose(q); else saveQuality(q); };
  return [
    toggle('accessibility', { id: 'crouchToggle', label: 'Toggle crouch',
      about: 'Press Crouch once to stay low, and again to stand when there is room. Off: hold Crouch. Menus, jumping and vehicles clear the toggle.',
      get: crouchToggle, set: setCrouchToggle, reset: () => setCrouchToggle(false) }),
    toggle('gameplay', { id: 'steerAssist', label: 'Steer assist in every view', about: STEER_ASSIST_ABOUT,
      get: assistEveryView, set: setAssistEveryView, reset: () => setAssistEveryView(false) }),

    slider('camera', { id: 'view.fov', label: 'Field of view', about: VIEW_ABOUT.fov, min: FOV_MIN, max: FOV_MAX, nudge: 2,
      format: (v) => `${v}°`, get: () => Math.round(viewPrefs().fov), set: setFov, reset: resetFov }),
    zoom('chaseZoom', 'Chase camera distance', CHASE_ZOOM),
    zoom('topZoom', 'Top camera height', TOP_ZOOM),

    select('controls', { id: 'aimAssist', label: 'Aim assist', about: 'Turn toward nearby targets when aiming or firing. Choose which input devices receive help.',
      ...choices([['off', 'Off'], ['controller', 'Controller and touch'], ['all', 'All inputs']], aimAssistMode, setAimAssistMode),
      reset: () => setAimAssistMode('controller') }),
    sensitivity('look', 'Mouse look'),
    sensitivity('aim', 'Aiming'),
    sensitivity('driving', 'Driving sensitivity'),
    sensitivity('pad', 'Controller look'),
    toggle('controls', { id: 'view.invert', label: 'Invert up and down', about: VIEW_ABOUT.invert,
      get: () => viewPrefs().invert, set: setInvert, reset: () => setInvert(false) }),

    select('graphics', { id: 'fullscreen', label: 'Fullscreen', about: 'Tap Esc for the game menu. With keyboard permission, hold Esc to leave fullscreen.',
      text: fullscreenText, step: () => { void setFullscreen(!fullscreenOn()); }, reset: () => { void setFullscreen(false); } }),
    select('graphics', { id: 'quality', label: 'Quality',
      about: 'High looks best. Medium and Low run faster on slower computers. It stays where you put it.',
      ...choices(QUALITIES, quality, setQuality), reset: () => setQuality('high') }),
    toggle('graphics', { id: 'mirrors', label: MIRROR_LABEL, about: MIRROR_ABOUT,
      get: mirrorReflections, set: setMirrorReflections, reset: () => setMirrorReflections(false) }),

    volume(h, 'master', 'Master volume', 'Everything at once: the game\'s sounds and the music.'),
    volume(h, 'game', 'Game volume', 'Everything you hear in the street: engines, guns, people, the city.'),
    volume(h, 'music', 'Music volume', 'Car radios, Snotify, and music in clubs and bars.'),
    select('audio', { id: 'radioDefault', label: RADIO_DEFAULT_LABEL, about: RADIO_DEFAULT_ABOUT,
      text: radioDefaultName, step: (d) => stepRadioDefault(d), reset: resetRadioDefault }),

    select('hud', { id: 'units', label: 'Measurement units', about: 'Units used for speed, distance, weight and area on this device.',
      ...choices([['us', 'U.S. customary'], ['metric', 'Metric']], unitSystem, setUnitSystem), reset: () => setUnitSystem('us') }),
    toggle('hud', { id: 'radar', label: RADAR_LABEL, about: RADAR_ABOUT,
      get: () => !radarNorthUp(), set: (on) => setRadarNorthUp(!on), reset: () => setRadarNorthUp(false) }),
    toggle('hud', { id: 'compass', label: 'Compass', about: compassRows()[0].about,
      get: () => compassPrefs().on, set: setCompassOn, reset: resetCompass }),
    toggle('hud', { id: 'performance', label: 'Performance monitor', about: 'Show FPS, ping, server tick time and memory. Open Performance details in the pause menu for the full report.',
      get: perfOn, set: setPerf, reset: () => setPerf(false) }),

    select('accessibility', { id: 'shake', label: 'Camera shake', about: 'How much blasts and hits shake the camera.',
      ...choices(SHAKES, cameraShake, setCameraShake), reset: () => setCameraShake('full') }),
    select('accessibility', { id: 'damageFlashes', label: 'Damage flashes', about: 'Reduce or hide fireworks and hit flashes. Incoming damage direction stays visible.',
      ...choices(SHAKES, damageFlashes, setDamageFlashes), reset: () => setDamageFlashes('full') }),
    select('accessibility', { id: 'lightning', label: 'Lightning flashes', about: 'Softened smooths lightning and dims fireworks.',
      ...choices([[false, 'Full'], [true, 'Softened']], softLightning, setSoftLightning), reset: () => setSoftLightning(false) }),
  ];
}

/** The compass markers' sub-list (HUD › Compass markers): one toggle per kind of marker. */
export function compassMarkers(): ToggleSetting[] {
  return compassRows().filter((r) => r.kind !== null).map((r) => toggle('hud', {
    id: `compass.${r.kind}`, label: r.label, about: r.about, get: r.on, set: (on) => { if (on !== r.on()) r.flip(); }, reset: resetCompass,
  }));
}

/** A page's settings. */
export const pageSettings = (page: SettingsPage, h: SettingsHost = {}): Setting[] => allSettings(h).filter((s) => s.page === page);

/** Puts every setting on a page back to its default. */
export function restorePage(page: SettingsPage, h: SettingsHost = {}): void {
  for (const s of pageSettings(page, h)) s.reset();
}
