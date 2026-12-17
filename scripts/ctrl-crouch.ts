// Actual keyboard-to-input and persisted-binding migration. No browser renderer required.
import assert from 'node:assert/strict';
import { Bindings, ACTIONS } from '../src/client/game/controls';
import { setAimAssistMode } from '../src/client/game/viewSettings';
import { setLayout } from '../src/client/game/layouts';
import { setCrouchToggle } from '../src/client/game/accessSettings';
import { migrateCombatBindings, COMBAT_KEYS_VERSION } from '../src/client/game/combatBindings';
import { register } from 'node:module';
// The input module imports touch styles; only that non-code asset is ignored in this Node test.
register('data:text/javascript,' + encodeURIComponent(`export async function load(url, context, next) {
  if (url.endsWith('/touch.css')) return {format:'module',source:'export {};',shortCircuit:true};
  return next(url,context);
}`), import.meta.url);
import { BTN } from '../src/shared/protocol';
const data = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v),
  removeItem: (k: string) => data.delete(k), key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size; },
} });
const handlers = new Map<string, ((e: unknown) => void)[]>();
Object.defineProperty(globalThis, 'window', { configurable: true, value: { addEventListener: (n: string, f: (e: unknown) => void) => handlers.set(n, [...handlers.get(n) ?? [], f]) } });
Object.defineProperty(globalThis, 'document', { configurable: true, value: { addEventListener: () => {}, pointerLockElement: null, hasFocus: () => true } });
const canvas = { style: {}, addEventListener: () => {} } as unknown as HTMLCanvasElement;
const { Input } = await import('../src/client/game/input');
let groups = 0;
function check(name: string, fn: () => void) { fn(); console.log(`PASS ${name}`); groups++; }
const store = 'gridlock.controls.v11';
const ctrls = ['ControlLeft', 'ControlRight'];
check('Default, classic reset, and Default copies use Ctrl crouch and mouse-only fire', () => {
  data.clear(); const b = new Bindings();
  for (const l of ['default', 'custom'] as const) {
    b.setLayout(l); assert.deepEqual(b.keys('crouch'), ctrls); assert.deepEqual(b.keys('fire'), ['Mouse0']);
    assert.ok(!b.actionsFor('KeyC').includes('crouch'));
  }
  b.setSlot('crouch', 0, 'KeyN'); b.reset(); assert.deepEqual(b.keys('crouch'), ctrls);
  b.setSlot('fire', 0, 'KeyL'); b.copyDefault(); assert.deepEqual(b.keys('fire'), ['Mouse0']);
});
check('old saved layouts migrate once, including Ctrl-only fire, without resetting other actions', () => {
  for (const fire of [['Mouse0', 'ControlLeft'], ['ControlRight'], ['KeyL', 'ControlLeft']]) {
    data.clear(); setLayout('keys', 'custom');
    localStorage.setItem(store, JSON.stringify({ fire, crouch: ['KeyC'], reload: ['KeyO'], aim: ['Mouse2'] }));
    const b = new Bindings(); assert.deepEqual(b.keys('crouch'), ctrls);
    assert.ok(b.keys('fire').every(k => !ctrls.includes(k))); assert.ok(b.keys('fire').length);
    assert.deepEqual(b.keys('reload'), ['KeyO']);
    assert.deepEqual(JSON.parse(localStorage.getItem(store)!)[COMBAT_KEYS_VERSION], ['1']);
    b.setSlot('crouch', 0, 'KeyC'); assert.ok(new Bindings().keys('crouch').includes('KeyC'), 'later deliberate edits survive');
  }
});
check('custom crouch, explicit unbound choices, and Ctrl assigned elsewhere are respected', () => {
  for (const crouch of [['KeyN'], []]) {
    const s = { fire: ['Mouse0', 'ControlLeft'], crouch };
    assert.equal(migrateCombatBindings(s, ACTIONS), true); assert.deepEqual(s.crouch, crouch);
    assert.equal(migrateCombatBindings(s, ACTIONS), false);
  }
  const s = { fire: ['Mouse0', 'ControlLeft'], reload: ['ControlRight'] } as Record<string, string[]>;
  migrateCombatBindings(s, ACTIONS); assert.deepEqual(s.crouch, ['ControlLeft']); assert.deepEqual(s.reload, ['ControlRight']);
  const unbound = { fire: [], crouch: ['KeyC'] }; migrateCombatBindings(unbound, ACTIONS); assert.deepEqual(unbound.fire, []);
  data.clear(); setLayout('keys', 'custom');
  localStorage.setItem(store, JSON.stringify({ [COMBAT_KEYS_VERSION]: ['1'], crouch: ['KeyC'], coverHold: [] }));
  const custom = new Bindings(); assert.deepEqual(custom.keys('crouch'), ['KeyC']); assert.deepEqual(custom.keys('coverHold'), []);
  localStorage.setItem(store, JSON.stringify({ [COMBAT_KEYS_VERSION]: ['1'], crouch: ['KeyC'] }));
  assert.deepEqual(new Bindings().keys('coverHold'), [], 'new cover must not steal deliberately customized C');
  data.clear(); localStorage.setItem(store, '{broken'); const b = new Bindings();
  assert.deepEqual(b.keys('fire'), ['Mouse0']); assert.deepEqual(b.keys('crouch'), ctrls);
});
check('both Ctrl keys generate crouch, never fire, across camera and vehicle contexts', () => {
  data.clear(); setLayout('keys', 'default'); setCrouchToggle(false);
  const input = new Input(canvas); input.keyboardCaptured = () => true;
  const key = (code: string, down: boolean, ctrlKey = false) => {
    let prevented = false;
    const e = { code, repeat: false, target: canvas, ctrlKey, preventDefault: () => { prevented = true; } };
    for (const f of handlers.get(down ? 'keydown' : 'keyup') ?? []) f(e);
    return prevented;
  };
  for (const eye of [false, true]) for (const inCar of [false, true]) for (const ctrl of ctrls) {
    input.fp = eye; input.inVehicle = inCar; input.takeButtons();
    assert.ok(key(ctrl, true, true)); const bits = input.takeButtons();
    assert.equal(!!(bits & BTN.fire), false); assert.equal(!!(bits & BTN.crouch), !inCar);
    assert.ok(!(input.takeButtons() & BTN.fire)); key(ctrl, false); input.takeButtons();
  }
  input.inVehicle = false; input.takeButtons();
  key('KeyC', true); const coverBits = input.takeButtons();
  assert.ok(!(coverBits & (BTN.crouch | BTN.fire))); assert.ok(coverBits & BTN.cover); key('KeyC', false);
  input.inVehicle = true; key('KeyC', true); assert.ok(!(input.takeButtons() & BTN.cover)); key('KeyC', false); input.inVehicle = false;
  for (const ctrl of ctrls) {
    key(ctrl, true, true); assert.ok(key("KeyW", true, true));
    for (let tick = 0; tick < 60; tick++) {
      assert.ok(input.held("footUp")); assert.ok(input.takeButtons(true) & BTN.crouch);
    }
    key(ctrl, false); assert.ok(input.held("footUp")); key("KeyW", false);
    assert.ok(!input.held("footUp")); assert.ok(!(input.takeButtons(true) & BTN.crouch));
  }
  key('ControlLeft', true, true); assert.ok(key('KeyR', true, true), 'Ctrl+R cannot refresh the game');
  assert.ok(input.takeButtons() & BTN.reload); key('KeyR', false); key('ControlLeft', false); input.takeButtons();
  input.fp = true; Object.assign(document, { pointerLockElement: canvas });
  for (const f of handlers.get('mousedown') ?? []) f({ target: canvas, button: 0 });
  assert.ok(input.takeButtons() & BTN.fire, 'left click still fires');
  for (const f of handlers.get('mouseup') ?? []) f({ target: canvas, button: 0 });
  input.takeButtons();
  const held=input.pad.held.bind(input.pad);
  assert.equal(input.diveButton,'call');input.pad.held=a=>a==='call'||a==='gallop';
  assert.equal(input.takeButtons(true) & (BTN.call|BTN.sprint|BTN.crouch),BTN.crouch);
  input.pad.held=held;
  setCrouchToggle(true); input.takeButtons(true); key('ControlRight', true);
  assert.ok(input.takeButtons(true) & BTN.crouch);assert.ok(input.takeButtons(true) & BTN.crouch);
  key('ControlRight', false);assert.ok(!(input.takeButtons(true) & BTN.crouch));
  setCrouchToggle(true); input.takeButtons(); key('ControlRight', true); assert.ok(input.takeButtons() & BTN.crouch);
  key('ControlRight', false); assert.ok(input.takeButtons() & BTN.crouch);
  key('ControlRight', true); assert.ok(!(input.takeButtons() & BTN.crouch)); key('ControlRight', false); input.takeButtons();
  key('ControlRight', true); input.takeButtons();
  for (const f of handlers.get('blur') ?? []) f({});
  assert.ok(!(input.takeButtons() & (BTN.crouch | BTN.fire)), 'focus loss clears toggle without shooting');
  setCrouchToggle(false);
  input.fp = false; input.pad.active = false; input.fireNeedsAim = true;
  input.bindings.setLayout('custom'); input.bindings.setSlot('aim', 0, 'KeyU');
  let inspections = 0; input.onInspect = () => { inspections++; };
  const left = (event: string) => { for (const f of handlers.get(event) ?? []) f({ target: canvas, button: 0 }); };
  left('mousedown'); left('mouseup'); assert.equal(inspections, 1);
  key('KeyU', true); left('mousedown'); assert.ok(input.takeButtons() & BTN.fire);
  assert.equal(inspections, 1); key('KeyU', false); left('mouseup');
  assert.ok(input.takeButtons() & BTN.manualAim, 'mouse opts out by default');
  input.pad.active = true; assert.ok(!(input.takeButtons() & BTN.manualAim));
  setAimAssistMode('off'); assert.ok(input.takeButtons() & BTN.manualAim);
  input.pad.active = false; setAimAssistMode('all'); assert.ok(!(input.takeButtons() & BTN.manualAim));
});
check('rapid chase to overhead to first-person keeps playing, external unlock still pauses', () => {
  let changed = () => {};
  const doc = {
    pointerLockElement: null as HTMLCanvasElement | null,
    addEventListener(name: string, handler: () => void) {
      if (name === 'pointerlockchange') changed = handler;
    },
    exitPointerLock() { this.pointerLockElement = null; },
  };
  Object.defineProperty(globalThis, 'document', { configurable: true, value: doc });
  const surface = Object.assign(canvas, { requestPointerLock() { doc.pointerLockElement = canvas; } });
  const input = new Input(surface);
  let menus = 0;
  input.onUi = action => { if (action === 'menu') menus++; };
  input.setFirstPerson(true);
  changed();
  input.setFirstPerson(false);
  // Delay exit completion until after the second switch requests mouse look.
  doc.pointerLockElement = canvas;
  input.setFirstPerson(true);
  doc.pointerLockElement = null;
  changed();
  assert.equal(menus, 0);
  assert.equal(doc.pointerLockElement, canvas);
  changed();
  doc.pointerLockElement = null;
  changed();
  assert.equal(menus, 1);
});
console.log(`${groups} input groups passed`);
