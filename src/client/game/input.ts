// Keyboard, mouse buttons and gamepad buttons mapped through rebindable actions. Edge actions latch
// until the next sim tick consumes them; UI actions fire callbacks immediately. Analog sticks and
// triggers are read by Steering straight from `pad`.
import { gameActions, gameKeys, editableTarget } from './browserKeys';
import { CrouchInput } from './crouchInput';
import { crouchToggle } from './accessSettings';
import { REGION, type HitRegion } from '../../shared/sim/hitRegions';
import { BTN } from '../../shared/protocol';
import { AIM_PITCH } from '../../shared/sim/aimRay';
import { ActionHold } from './actionHold';
import { type Action, ACTIONS, Bindings } from './controls';
import { CHASE_ZOOM, type CameraZoom } from './cameraZoom';
import { PAD, Pad, PAD_ACTIONS, type PadAction } from './gamepad';
import { PadLook } from './padLook';
import { type FindTarget, PadAim } from './padAim';
import { assistEveryView } from './steerAssist';
import { fromTouch, type TouchControls } from './touch';
import { aimAssistMode, lookUpDown, mouseLook, padLookScale } from './viewSettings';

/** `look` / `lookEnd`: the action held, and let go after (game/actionHold.ts). */
export type UiAction = 'rod1' | 'rod2' | 'rod3' | 'action' | 'look' | 'lookEnd' | 'chat' | 'map' | 'menu' | 'radio' | 'radioPrev' | 'scoreOn' | 'scoreOff' | 'phone' | 'songPrev' | 'songNext' | 'inventory' | 'view' | 'shoulder';
/** `use` (X / Square) and `turn` (Y / Triangle): the inventory's use and rotate. */
export type NavCmd = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'zoomIn' | 'zoomOut' | 'use' | 'turn';

const EDGE_BTN: Partial<Record<Action, number>> = { prevWeapon: BTN.prev, nextWeapon: BTN.next, horn: BTN.horn, call: BTN.call, hitch: BTN.hitch, snowball: BTN.snowball, reload: BTN.reload };
const KIND = new Map(ACTIONS.map((a) => [a.id, a.kind]));
const PAD_IDS = new Set<string>(PAD_ACTIONS.map((d) => d.id));
/** With the mouse this close (px) to your character, aiming doesn't turn you. */
const AIM_DEAD = 6;
/** First person: how far a pixel of mouse turns your head (rad), and how far up or down it goes
 *  (nearly straight, as far as a gun aims: shared/sim/aimRay.ts). */
const FP_MOUSE = 0.0025, FP_PITCH = AIM_PITCH;
/** A thumb dragged across the screen to look round (rad per CSS px): about half a turn for a
 *  swipe across a phone held sideways, scaled by the look sensitivity like the mouse. */
const TOUCH_LOOK = 0.0048;
/** The left trigger pulled this far is Aim held, on foot. */
const PAD_AIM = 0.3;
/** An Esc this soon (ms) after the browser took the mouse back is the same press. */
const LOST_ESC = 250;
const NAV: [number, NavCmd][] = [[PAD.up, 'up'], [PAD.down, 'down'], [PAD.left, 'left'], [PAD.right, 'right'], [PAD.a, 'ok'], [PAD.b, 'back'], [PAD.rb, 'zoomIn'], [PAD.lb, 'zoomOut'], [PAD.x, 'use'], [PAD.y, 'turn']];

export class Input {
  readonly bindings = new Bindings();
  readonly pad = new Pad();
  /** On foot the right trigger fires (in vehicles it is the gas); set by Steering each tick. */
  triggerFires = true;
  onInspect: (x: number, y: number) => void = () => {};
  private mouseFireTap = false;
  onNav: (c: NavCmd) => void = () => {};
  private navRepeat = -1;
  private down = new Set<string>();
  private edges = 0;
  private crouchInput = new CrouchInput();
  crouchAvailable = true;
  private pressed = new Set<Action>(); // held actions pressed since the last tick (taps shorter than a tick)
  weaponWish = -1;
  /** Which of your weapons number key `d` (1-9, 0) picks, -1 none: the inventory's slots
   *  (hud/inventory). Unset: the d-th weapon. */
  digitWish: ((d: number) => number) | null = null;
  private on = true;
  /** Hold-Ctrl crouching requires capture; the default toggle accepts a tap outside fullscreen. */
  keyboardCaptured: () => boolean = () => false;
  onInputAvailability: () => void = () => {};
  /** Off while a menu, a game or a chat is over the view. In first person it lets the mouse go for
   *  it, and takes it back after, so the mouse turns your head again without a click. Also off
   *  while `paused` says so, whatever else turned it on. */
  get enabled(): boolean { return this.on && !this.paused(); }
  /** Set by the game: something over the view stops the game's controls for as long as it's up
   *  (the city map), however other panes open and close under it. */
  paused: () => boolean = () => false;
  set enabled(v: boolean) {
    if (v === this.on) return;
    this.on = v;
    if (!v) this.release();
    this.onInputAvailability();
    if (!v && document.pointerLockElement) this.releaseMouse();
    // Refused without a click when it was Esc that let it go: then a click takes it, as before.
    else if (v && this.fp && !this.wantsCursor()) this.takeMouse();
  }
  /** Set by the game: the phone is open on foot, or the city map. The mouse is let go and shows, in
   *  every view, so it can be clicked; clicks on the game do nothing and the mouse doesn't turn you. */
  wantsCursor: () => boolean = () => false;
  /** Set by the game: the zoom the wheel puts in this view (game/cameraZoom.ts): the chase view's
   *  distance, the top view's height; none in first person. */
  viewZoom: () => CameraZoom | null = () => null;
  /** Set by the game: a wheel turn (px) the open phone takes and scrolls by; true if it did. */
  phoneWheel: (dy: number) => boolean = () => false;
  /** The view button (the 'view' action's) held in the chase view, and whether the right stick zoomed while it was. */
  private viewHeld = false;
  private viewZoomed = false;
  /** The mouse was let go for the phone last frame (syncPointer). */
  private freed = false;
  /** Only reacquire a lock that the map or phone actually released. */
  private restorePointer = false;
  /** Set by steering each tick: aiming on purpose (Aim held, or the right stick). */
  aimingNow = false;
  get aimHelp(): boolean {
    const mode = aimAssistMode();
    return mode === 'all' || mode === 'controller' && (this.pad.active || !!this.touch?.active);
  }
  /** Set by the game each frame: on foot in the top view with a gun out, which fires only while
   *  aiming (Aim held, or the right stick pointing): no hip fire from above. */
  hockey = false;
  rodHeld=false;
  rodWheel?:(dy:number,speed:boolean)=>void;
  fireNeedsAim = false;
  /** On foot with a throwable out (game/throwAim.ts): top-down, it goes toward the cursor. */
  throwing = false;
  /** When set, the next key or mouse button is handed to this callback instead of the game. */
  capture: ((code: string) => void) | null = null;
  onUi: (a: UiAction) => void = () => {};
  /** Set by the game: whether a press of the action now waits to be a tap or a hold (on foot, with
   *  nothing that wants it held); otherwise it acts on the press (game/actionHold.ts). */
  holdLooks: () => boolean = () => false;
  private hold = new ActionHold();
  /** True while Snotify is what's playing: Previous / Next weapon skip songs instead. */
  skipsSongs: () => boolean = () => false;
  /** You're in a vehicle (the pad's car buttons apply). */
  inVehicle = false;

  /** Previous / Next weapon, unless they're skipping songs: true if they did. */
  private songSkip(a: Action): boolean {
    if ((a !== 'prevWeapon' && a !== 'nextWeapon') || !this.skipsSongs()) return false;
    this.onUi(a === 'prevWeapon' ? 'songPrev' : 'songNext');
    return true;
  }

  /** Mouse aim: while Aim is held, the crosshair is where the mouse is on screen, and you face from
   *  your character (`anchorX/Y`, kept by the HUD each frame) toward it. */
  mouseX = 0;
  mouseY = 0;
  private mouseSeen = false;
  /** When the mouse last moved (performance.now()): the top view's reticle rests after a while still. */
  mouseMovedAt = -1e9;
  anchorX = 0;
  anchorY = 0;
  private aiming = false;
  /** Current facing, kept by Steering so a new aim starts where you already face. */
  facingHint = 0;
  /** First person on foot (\, render/seatView.ts): the mouse (locked to the game) turns you and
   *  tips your head, W/S walk the way you look and A/D sidestep, the left button fires. */
  fp = false;
  /** Where you look in first person: the way (rad, as facings go) and how far down (rad, - up). */
  fpYaw = 0;
  fpPitch = 0;

  readonly events=new AbortController();
  constructor(canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => this.key(e, e.code, true), {signal:this.events.signal});
    window.addEventListener('keyup', (e) => this.key(e, e.code, false), {signal:this.events.signal});
    // Another window takes the focus: everything held is let go, the pad's too (it isn't read
    // again until this window has the focus back: game/gamepad.ts).
    window.addEventListener('blur', () => { this.release(); this.pad.release(); }, {signal:this.events.signal});
    window.addEventListener('mousemove', (e) => {
      if (fromTouch()) return; // a tap's made-up mouse events (game/touch.ts)
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      this.mouseSeen = true;
      this.mouseMovedAt = performance.now();
      // Turned as far as the look (or, Aim held, the aiming) sensitivity says (game/viewSettings.ts).
      if (this.fp && this.enabled && document.pointerLockElement === canvas) {
        const k = FP_MOUSE * mouseLook(this.scoped);
        this.turnHead(e.movementX * k, e.movementY * k * lookUpDown());
      }
      // Moving the mouse is back on keyboard and mouse (the crosshair shows again).
      if (e.movementX || e.movementY) this.pad.active = false;
    }, {signal:this.events.signal});
    // No pointer over the game: aiming shows the crosshair where the mouse is.
    canvas.style.cursor = 'none';
    window.addEventListener('mousedown', (e) => {
      if (fromTouch() && !this.capture) return;
      if (this.capture) { e.preventDefault(); this.takeCapture(`Mouse${e.button}`); return; }
      // While the mouse is let go for the phone, a click on the game does nothing (one on the phone
      // isn't on the game's canvas at all), so working the phone never fires.
      if (this.freed && e.target === canvas) return;
      // After Esc, the first click only recaptures the mouse.
      if (this.fp && e.target === canvas && this.enabled && document.pointerLockElement !== canvas) {
        this.takeMouse();
        return;
      }
      // From above a click inspects what's under the pointer (Aim held: it fires). At eye level (first
      // person, the chase view) a click is always the fire button: from the hip, or aimed.
      if (!this.hockey && !this.rodHeld && e.target === canvas && e.button === 0 && !this.scoped && !this.fp && !this.bindings.actionsFor('Mouse0').includes('aim')) {
        if (this.enabled && !this.navMode) this.onInspect(e.clientX, e.clientY);
        return;
      }
      if (e.target === canvas) { this.pad.active = false; this.press(`Mouse${e.button}`, true); }
    }, {signal:this.events.signal});
    window.addEventListener('mouseup', (e) => {
      this.press(`Mouse${e.button}`, false);
    }, {signal:this.events.signal});
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.lock = canvas;
    document.addEventListener('pointerlockchange', () => this.lockChanged(), {signal:this.events.signal});
    canvas.addEventListener('wheel', (e) => {
      if (!this.enabled) return;
      const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY; // lines (Firefox) as pixels
      // The phone open: the wheel scrolls it, never the camera. Else it zooms the view (the chase
      // view's distance, the top view's height; nothing in first person). Never the weapon.
      if (this.phoneWheel(dy)) return;
      if(this.rodHeld && this.rodWheel)return this.rodWheel(dy,this.down.has('KeyR'));
      this.viewZoom()?.wheel(dy);
    }, { passive: true });
  }

  /** The game's canvas, which holds the mouse in first person. */
  private lock: HTMLCanvasElement | null = null;
  /** The canvas had the mouse at the last pointerlockchange; when it was last taken from the game
   *  (performance.now()). */
  private hadLock = false;
  private releasingMouse = false;

  private releaseMouse(): void {
    if (!this.lock || document.pointerLockElement !== this.lock || this.releasingMouse) return;
    this.releasingMouse = true;
    document.exitPointerLock();
  }

  private lostAt = -1e9;

  /** First person on or off: on, you look the way you already face and the mouse is the game's;
   *  off, the mouse is let go. */
  setFirstPerson(on: boolean): void {
    this.fp = on;
    if (on) {
      this.fpYaw = this.facingHint; this.fpPitch = 0;
      if (!this.wantsCursor()) this.takeMouse();
    } else if (document.pointerLockElement) this.releaseMouse();
    this.syncPointer();
  }

  /** Locks the mouse to the game, quietly. Just after Esc the browser can refuse (Resume too
   *  soon): then the next click on the game takes it (the mousedown above), with nothing said. */
  private takeMouse(): void {
    if (!this.lock || document.pointerLockElement === this.lock) return;
    Promise.resolve(this.lock.requestPointerLock() as Promise<void> | undefined).catch(() => {});
  }

  /** The game had the mouse and the browser took it back (Esc, which never reaches the page as a
   *  key, or another window): the pause menu opens, as Esc would, on that first press. Not when
   *  the game let it go itself (a menu, chat, the phone, the top view): by then it no longer wants
   *  it, and `on` is off while anything is open, so this only ever opens the menu, never shuts one. */
  private lockChanged(): void {
    const locked = !!this.lock && document.pointerLockElement === this.lock;
    // The change event can arrive after a fast trip through overhead view.
    // Resume mouse look only for an exit we requested, never for Esc.
    const intentional = this.releasingMouse;
    this.releasingMouse = false;
    if (!locked && intentional && this.wantsLock()) this.takeMouse();
    else if (!locked && this.hadLock && this.wantsLock()) {
      this.lostAt = performance.now();
      this.onUi('menu');
    }
    this.hadLock = locked;
  }

  /** The game should have the mouse now: first person or the chase view, nothing over the view. */
  private wantsLock(): boolean { return this.fp && this.on && !this.wantsCursor(); }

  /** Free the cursor for the map or phone. Restore mouse look if it was active. */
  syncPointer(): void {
    const lock = this.lock;
    if (!lock) return;
    const free = this.wantsCursor();
    if (free && document.pointerLockElement === lock) {
      this.restorePointer = true;
      this.releaseMouse();
    } else if (!free && this.freed) {
      // Closing an overlay is a user gesture. It must not turn a previously
      // rejected lock into an unsolicited capture on an idle client.
      const restore = this.restorePointer;
      this.restorePointer = false;
      if (restore && this.fp && this.on) this.takeMouse();
    }
    this.freed = free;
    lock.style.cursor = free ? 'default' : 'none';
  }

  /** A thumb dragging to look in first person or the chase view (CSS px across, down): turns your
   *  head the way the mouse does, so the seat and chase cameras follow it too (game/touch.ts). */
  touchLook(dx: number, dy: number): void {
    if (!this.fp || !this.enabled) return;
    const k = TOUCH_LOOK * mouseLook(this.scoped);
    this.turnHead(dx * k, dy * k * lookUpDown());
  }

  /** Turns your head in first person (rad across, rad down). */
  turnHead(dx: number, dy: number): void {
    this.fpYaw += dx;
    this.fpPitch = Math.max(-FP_PITCH, Math.min(FP_PITCH, this.fpPitch + dy));
  }

  private takeCapture(code: string): void {
    const cb = this.capture!;
    this.capture = null;
    cb(code);
  }

  private key(e: KeyboardEvent, code: string, isDown: boolean): void {
    if (this.capture && isDown) {
      e.preventDefault();
      this.takeCapture(code); // the capturer treats 'Escape' as cancel
      return;
    }
    const target = e.target as HTMLElement | null;
    if (editableTarget(target)) { if (!isDown) this.down.delete(code); return; }
    if (isDown) this.pad.active = false;
    // Esc: the menu (or back out of what's open). Where a browser does pass on the Esc that let the
    // mouse go, the menu that opened for it (lockChanged) mustn't shut straight away.
    if (isDown && code === 'Escape') {
      if (!e.repeat && performance.now() - this.lostAt > LOST_ESC) this.onUi('menu');
      return;
    }
    const actions = gameActions(this.bindings, code, this.keyboardCaptured(), crouchToggle());
    // Keep the browser from acting on game keys (Ctrl+R reload, Space scroll, Tab focus...).
    if (this.enabled && (actions.length || (e.ctrlKey && (code === 'KeyW' || this.keyboardCaptured())))) e.preventDefault();
    if (isDown && !e.repeat && code.startsWith('Digit') && this.enabled) this.pickSlot(Number(code.slice(5)));
    if (e.repeat) return;
    this.press(code, isDown);
  }

  private press(code: string, isDown: boolean): void {
    if (isDown) this.down.add(code); else this.down.delete(code);
    for (const a of gameActions(this.bindings, code, this.keyboardCaptured(), crouchToggle())) {
      const kind = KIND.get(a);
      if (a === 'scores') { this.onUi(isDown ? 'scoreOn' : 'scoreOff'); continue; }
      if (a === 'aim') {
        if (isDown && this.enabled) this.startAim();
        else if (!this.held('aim')) {
          this.stopAim();
          if (!this.rodHeld && !this.fp && !this.scoped) { this.down.delete('Mouse0'); this.mouseFireTap = false; }
        }
        continue;
      }
      if (!isDown) continue;
      if (a === 'action' && this.pressAction()) continue;
      if (kind === 'ui') { this.onUi(a as UiAction); continue; }
      if (!this.enabled || this.songSkip(a)) continue;
      if (kind === 'edge') this.edges |= EDGE_BTN[a] ?? 0;
      else if (a === 'fire' && code === 'Mouse0') this.mouseFireTap = true;
      else this.pressed.add(a);
    }
  }

  /** Touch play (game/touch.ts), when the device has a touchscreen: its sticks are merged into the
   *  pad's each frame, its fire / handbrake / sprint read here. */
  touch: TouchControls | null = null;
  /** Touch in a vehicle: the screen direction the left thumb points (length = push), or null. */
  driveStick: { x: number; y: number } | null = null;
  /** Touch driving pulled the handbrake for a turn this tick (game/pointDrive.ts). */
  driveHandbrake = false;

  /** Is the action held (or was it tapped since the last tick)? */
  held(a: Action): boolean {
    if (!this.enabled) return false;
    if (a === 'fire' && this.fireNeedsAim && !this.scoped && !this.aimingNow) return false;
    if (a === 'fire' && this.mouseFireTap) return true;
    if (this.pressed.has(a)) return true;
    const t = this.touch;
    if (t?.active && !this.navMode && ((a === 'fire' && t.fire) || (a === 'handbrake' && (t.handbrake || this.driveHandbrake)) || (a === 'sprint' && t.sprint) || (a === 'action' && t.action))) return true;
    if (a === 'sprint' && this.padRun && !this.navMode) return true;
    if (gameKeys(this.bindings, a, this.keyboardCaptured(), crouchToggle()).some((k) => this.down.has(k))) return true;
    if (this.navMode) return false;
    if (a === 'fire' && this.triggerFires && this.pad.rt > 0.35) return true;
    return PAD_IDS.has(a) && this.pad.held(a as PadAction);
  }

  /** While a menu pane is open the pad drives it instead of the game. */
  private navMode = false;
  get navigating(){return this.navMode;}
  /** Sprint on a stick click: clicked, you run until the left stick's let go (or clicked again). */
  private padRun = false;
  private padLook = new PadLook();
  private padAim = new PadAim();
  /** Who's near the crosshair, for the controller's aim help (set by the game: game/aimAssist.ts). */
  findTarget: FindTarget | null = null;

  /** Polls the controller once per frame: buttons become actions (or menu navigation). */
  /** `callMode`: a call is ringing. The phone takes the D-pad, A and B to pick Answer or Decline
   *  (passed on as nav commands) while the sticks and triggers keep driving. */
  pollPad(dt: number, navMode: boolean, callMode = false): void {
    const pad = this.pad;
    pad.poll();
    this.mergeTouch();
    // The action pressed a moment ago: let go, it acts; still held, it looks (game/actionHold.ts).
    const held = this.bindings.keys('action').some((k) => this.down.has(k)) || (pad.connected && pad.held('action'));
    const told = this.hold.frame(held, this.enabled && !navMode, performance.now());
    if (told) this.onUi(told);
    this.navMode = navMode;
    pad.taken.clear();
    for (const b of pad.kept) pad.taken.add(b);
    if (callMode && !navMode && pad.connected) {
      for (const [b, c] of NAV) {
        if (b === PAD.lb || b === PAD.rb) continue;
        pad.taken.add(b);
        if (pad.rawPressed(b)) this.onNav(c);
      }
    }
    const ly = pad.ly;
    // Sticks and triggers don't reach the game while a menu or chat has the controller.
    if (navMode || !this.enabled) { pad.lx = pad.ly = pad.rx = pad.ry = pad.lt = pad.rt = 0; this.driveStick = null; }
    if (!pad.connected || pad.capture) return;
    if (pad.pressed('menu')) { this.onUi('menu'); return; }
    if (pad.pressed('inventory')) { this.onUi('inventory'); return; }
    if (navMode) {
      this.viewHeld = false;
      for (const [b, c] of NAV) if (pad.rawPressed(b)) this.onNav(c);
      // Holding the stick or D-pad scrolls through the list after a short delay.
      const dir = ly < -0.6 || pad.rawHeld(PAD.up) ? 'up' : ly > 0.6 || pad.rawHeld(PAD.down) ? 'down' : null;
      if (!dir) this.navRepeat = -1;
      else if (this.navRepeat < 0) {
        if (!pad.rawPressed(PAD.up) && !pad.rawPressed(PAD.down)) this.onNav(dir);
        this.navRepeat = 0.4;
      } else if ((this.navRepeat -= dt) <= 0) { this.onNav(dir); this.navRepeat = 0.12; }
      return;
    }
    // In a vehicle a radio button wins a button it shares with Scores (D-pad down).
    const sb = pad.buttonFor('scores');
    const carDown = this.inVehicle && (pad.buttonFor('radioPrev') === sb || pad.buttonFor('radio') === sb);
    if (this.inVehicle && pad.pressed('radioPrev')) this.onUi('radioPrev');
    if (!carDown && pad.pressed('scores')) this.onUi('scoreOn');
    if (pad.released('scores')) this.onUi('scoreOff');
    if (pad.pressed('action') && !this.pressAction()) this.onUi('action');
    if (pad.pressed('map')) this.onUi('map');
    if (this.inVehicle && pad.pressed('radio')) this.onUi('radio');
    if (pad.pressed('phone')) this.onUi('phone');
    // In the chase view the view button (the 'view' action's) goes on letting it go: held, the right stick up and down
    // zooms instead (game/cameraZoom.ts), and then letting go keeps the view.
    if (pad.pressed('view')) { if (this.viewZoom() === CHASE_ZOOM) { this.viewHeld = true; this.viewZoomed = false; } else this.onUi('view'); }
    if (this.viewHeld) {
      if (!pad.held('view')) { this.viewHeld = false; if (!this.viewZoomed) this.onUi('view'); }
      else if (Math.abs(pad.ry) > 0.2) { this.viewZoomed = true; CHASE_ZOOM.stick(pad.ry, dt); }
    }
    // First person (and the chase view): the right stick turns your head, every frame; in a
    // vehicle's seat too (game/carEye.ts).
    if (this.fp && this.enabled && !this.viewHeld) {
      const [dx, dy] = this.padLook.step(dt, pad.rx, pad.ry, this.scoped), k = padLookScale(this.scoped);
      // Aim help on foot, aiming or firing: slower over someone, a gentle snap as Aim comes up
      // (game/padAim.ts).
      const helped = this.aimHelp && pad.active && !this.inVehicle && !!this.findTarget && (this.scoped || this.held('fire'));
      const help = this.padAim.step(this.fpYaw, helped && this.scoped, helped ? this.findTarget : null);
      this.fpYaw += help.snap;
      if (dx || dy) this.turnHead(dx * k * help.slow, dy * k * help.slow * lookUpDown());
    }
    const click = pad.buttonFor('sprint');
    if (click !== 10 && click !== 11 || !this.enabled || this.inVehicle || Math.hypot(pad.lx, pad.ly) < 0.25) this.padRun = false;
    else if (pad.pressed('sprint')) this.padRun = !this.padRun;
    if (!this.enabled) return;
    for (const d of PAD_ACTIONS) {
      if (!pad.pressed(d.id) || this.songSkip(d.id as Action)) continue;
      const kind = KIND.get(d.id as Action);
      if (kind === 'edge') this.edges |= EDGE_BTN[d.id as Action] ?? 0;
      else if (kind === 'held') this.pressed.add(d.id as Action);
    }
  }

  /** Touch sticks become the pad's: the left moves (on foot) or steers with gas and brake (in a
   *  vehicle, pushed up or down); the right aims. A real controller in use wins. */
  private mergeTouch(): void {
    const t = this.touch;
    this.driveStick = null;
    if (!t?.active || this.pad.active) return;
    const pad = this.pad;
    // Top-down the right thumb points where to aim (the right stick's way); out of your eyes and
    // in the chase view it drags to look instead (touchLook), like a mouse, never as a stick.
    pad.rx = this.fp ? 0 : t.rx; pad.ry = this.fp ? 0 : t.ry;
    if (this.triggerFires) { pad.lx = t.lx; pad.ly = t.ly; return; } // on foot
    // In a vehicle the thumb points where to go, as on foot (game/steering.ts drives toward it);
    // split at the wheel in the chase view, the left thumb is gas and brake and the right steers.
    this.driveStick = t.split ? { x: t.steer, y: t.ly } : { x: t.lx, y: t.ly };
  }

  /** Takes up the weapon in slot `d` (1-5: its number key, or a click on the hotbar). */
  pickSlot(d: number): void {
    if (this.enabled) this.weaponWish = this.digitWish ? this.digitWish(d) : (d + 9) % 10;
  }

  /** A tap that counts for one tick, as if the action's key was pressed and let go. */
  tap(a: Action): void {
    if (this.enabled) this.pressed.add(a);
  }

  nextWeapon(): void {
    if (this.enabled) this.edges |= BTN.next;
  }

  axis(neg: Action, pos: Action): number {
    return (this.held(pos) ? 1 : 0) - (this.held(neg) ? 1 : 0);
  }

  // The default pad layout has no crouch button. Reuse Call while swimming.
  get diveButton(): 'crouch'|'call' {
    return this.pad.buttonFor('crouch')>=0?'crouch':'call';
  }

  /** Buttons for this tick (held + latched edges); clears the latches. */
  takeButtons(swimming=false): number {
    let b = this.edges | (this.aimHelp ? 0 : BTN.manualAim);
    this.edges = 0;
    if (this.held('fire') && !this.fireBlocked) b |= BTN.fire;
    if (this.held('handbrake')) b |= BTN.handbrake;
    if (this.held('climb')) b |= BTN.up;
    if (this.held('jump')) b |= BTN.jump;
    if (this.enabled && !this.inVehicle && this.crouchAvailable && this.held('coverHold')) b |= BTN.cover;
    if(swimming){
      this.crouchInput.reset();
      b &= ~BTN.call;
      if(this.enabled && this.crouchAvailable && (this.held('crouch') ||
          (!this.navMode && this.pad.held(this.diveButton)))) b |= BTN.crouch;
    } else if (this.crouchInput.sample(this.held('crouch'), crouchToggle(), this.enabled && !this.inVehicle && this.crouchAvailable && !(b & BTN.jump))) b |= BTN.crouch;
    const region = this.precisionRegion();
    if (region === REGION.head) b |= BTN.preciseHead;
    if (region === REGION.extremity) b |= BTN.preciseLegs;
    if (this.held('sprint') || (!swimming && this.held('gallop'))) b |= BTN.sprint;
    if (this.held('descend')) b |= BTN.down;
    if (this.held('action')) b |= BTN.act; // held over a downed player: getting them up (systems/revive.ts)
    if (this.aimingNow && this.enabled) b |= BTN.aim;
    if (!this.inVehicle && this.aimingNow && this.enabled) b |= BTN.steady; // deliberate aiming in every view: a slower walk, a steadier gun
    if (!this.fp || assistEveryView()) b |= BTN.assist;
    this.mouseFireTap = false;
    this.pressed.clear();
    return this.enabled ? b : b & ~BTN.fire;
  }

  precisionRegion(): HitRegion {
    return !this.fp && !this.inVehicle && this.enabled ? this.held('precisionLegs') ? REGION.extremity
      : this.held('precisionHead') ? REGION.head : REGION.body : REGION.body;
  }

  /** Queues a get-in/get-out for the next sim tick (the action key decides when). */
  pressEnter(): void {
    if (this.enabled) this.edges |= BTN.enter;
  }

  takeWeaponWish(): number {
    const w = this.weaponWish;
    this.weaponWish = -1;
    return w;
  }

  /** The action pressed: true if it waits to be a tap or a hold (game/actionHold.ts). */
  private pressAction(): boolean {
    return this.hold.press(this.enabled && this.holdLooks(), performance.now());
  }

  /** How far along a hold of the action is (0..1), for its cue at the crosshair, or -1 for none. */
  holdCue(): number { return this.hold.cue(performance.now()); }

  release(): void {
    this.crouchInput.reset();
    this.edges = 0; this.weaponWish = -1; this.padRun = false;
    if (this.hold.cancel()) this.onUi('lookEnd');
    this.mouseFireTap = false;
    this.down.clear();
    this.pressed.clear();
    this.stopAim();
    this.touch?.release();
  }

  /** Aim held (right mouse, or the left trigger on foot): the crosshair shows and the camera closes
   *  in, in every view. In a vehicle the left trigger is the brake. */
  get scoped(): boolean { return this.enabled && (this.aiming || (this.triggerFires && this.pad.lt > PAD_AIM)); }

  /** Whether the mouse is in use for the game: it has moved and the controller isn't in hand. */
  get mouseActive(): boolean { return this.mouseSeen && !this.pad.active; }

  /** Where the crosshair goes on screen: the mouse (or, before the mouse has moved at all, a little
   *  way out the way you face). */
  crosshair(): { x: number; y: number } {
    if (this.mouseActive) return { x: this.mouseX, y: this.mouseY };
    return { x: this.anchorX + Math.cos(this.facingHint) * 140, y: this.anchorY + Math.sin(this.facingHint) * 140 };
  }

  /** Where you look sat down (render/seatView.ts), -1..1 across and down: the right stick turns your
   *  head while it's held (back to the front on letting go); otherwise the mouse, from the middle of
   *  the screen out to its edges. */
  look(): { x: number; y: number } {
    if (!this.enabled) return { x: 0, y: 0 };
    if (this.pad.active) return { x: this.pad.rx, y: this.pad.ry };
    if (!this.mouseSeen) return { x: 0, y: 0 };
    const c = (v: number) => Math.max(-1, Math.min(1, v));
    return { x: c((this.mouseX / window.innerWidth) * 2 - 1), y: c((this.mouseY / window.innerHeight) * 2 - 1) };
  }

  /** Facing chosen with the mouse while Aim is held (from your character toward it), or null. */
  mouseAim(): number | null {
    return this.aiming ? this.mouseDirection() : null;
  }

  /** The way from your character (or your vehicle) to the mouse on screen, aiming or not, while
   *  the mouse is in use; null when it isn't or the mouse is right on you. */
  mouseDirection(): number | null {
    if (!this.enabled || !this.mouseActive) return null;
    const dx = this.mouseX - this.anchorX, dy = this.mouseY - this.anchorY;
    return Math.hypot(dx, dy) < AIM_DEAD ? null : Math.atan2(dy, dx);
  }

  /** Set by steering: you're riding and the mouse is behind you, where you can't shoot (the trigger
   *  does nothing, and the crosshair says so). */
  fireBlocked = false;

  private startAim(): void {
    this.aiming = true;
  }

  private stopAim(): void {
    this.aiming = false;
  }
}
