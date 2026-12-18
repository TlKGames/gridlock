import { gameWindow } from '../game/gameWindow';
// While the game is in the foreground, extend the fullscreen menu's Escape lock to game keys.
import { ACTIONS } from '../game/controls';
import { editableTarget } from '../game/browserKeys';
import { KeyboardCapture } from '../game/keyboardCapture';
import { fullscreenKeysAllowed, fullscreenOn, menuKeys } from '../game/fullscreen';
import type { Input } from '../game/input';

let changingTown=false;
export function enterTown(){
  changingTown=true;
  location.reload();
  // Restore the guard if another browser extension cancels navigation.
  setTimeout(()=>{changingTown=false;},1500);
}

export class KeyboardMode {
  readonly capture: KeyboardCapture;
  private events = new AbortController();
  private lastPlayable = false;
  private playable: () => boolean;
  constructor(private input: Input, playing: () => boolean) {
    const keyboard = (navigator as Navigator & { keyboard?: { lock(keys: string[]): Promise<void> } }).keyboard;
    this.playable = () => fullscreenKeysAllowed() && playing() && input.enabled && !input.wantsCursor()
      && !input.capture && !input.pad.capture && !document.hidden && document.hasFocus() && !editableTarget(document.activeElement);
    this.capture = new KeyboardCapture({
      supported: () => typeof keyboard?.lock === 'function',
      fullscreen: fullscreenOn, playable: this.playable,
      codes: () => ACTIONS.flatMap(a => input.bindings.keys(a.id)),
      enterFullscreen: () => Promise.reject(new Error('Fullscreen must be selected in Settings')),
      lock: keys => keyboard!.lock(keys), unlock: menuKeys,
      clear: () => { input.release(); input.pad.release(); },
    });
    const desktop = gameWindow();
    input.keyboardCaptured = () => desktop || this.capture.active;
    input.onInputAvailability = () => this.update();
    const { signal } = this.events;
    // Browsers may handle Ctrl+W before the page receives any key event.
    if (!desktop) window.addEventListener('beforeunload', e => {
      if (playing() && !changingTown) { e.preventDefault(); e.returnValue = true; }
    }, { signal });
    for (const name of ['blur', 'focus', 'pagehide']) window.addEventListener(name, () => this.update(), { signal });
    for (const name of ['fullscreenchange', 'visibilitychange', 'focusin']) document.addEventListener(name, () => this.update(), { signal });
  }
  update(): void {
    this.capture.sync();
    const play = this.playable();
    if (play && !this.lastPlayable && !this.capture.busy) void this.capture.request();
    this.lastPlayable = play && (!this.capture.busy || this.capture.state === 'requesting');
  }
  dispose(): void {
    this.events.abort(); this.capture.dispose();
    this.input.keyboardCaptured = () => false; this.input.onInputAvailability = () => {};
  }
}
