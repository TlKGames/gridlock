// Browser capture policy with deferred permission/fullscreen transitions; real Chrome is tested separately.
import assert from 'node:assert/strict';
import { KeyboardCapture, captureCodes, type CaptureHost } from '../src/client/game/keyboardCapture';
import { gameActions, gameKeys, safeCrouchKey, editableTarget } from '../src/client/game/browserKeys';
import { Bindings } from '../src/client/game/controls';
import { setLayout } from '../src/client/game/layouts';
const data = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k),
} });
let groups = 0;
async function test(name: string, run: () => void | Promise<void>) { await run(); groups++; console.log(`PASS ${name}`); }
function fixture() {
  const h = { full: false, play: true, supported: true, codes: ['KeyW','KeyR','ControlLeft','Escape'], locks: 0, clears: 0, unlocks: 0, requested: [] as string[] };
  const host: CaptureHost = { supported: () => h.supported, fullscreen: () => h.full, playable: () => h.play, codes: () => h.codes,
    enterFullscreen: async () => { h.full = true; }, lock: async keys => { h.locks++; h.requested = keys; },
    unlock: () => { h.unlocks++; }, clear: () => { h.clears++; } };
  return { h, host, c: new KeyboardCapture(host) };
}
await test('selective capture includes Escape for menus and excludes system shortcuts', () => {
  const keys = captureCodes(['KeyW','KeyR','Escape','Tab','F4','F11','MetaLeft','Mouse0','bogus','KeyR']);
  assert.ok(keys.includes('KeyW') && keys.includes('KeyR') && keys.includes('Digit1'));
  assert.ok(keys.includes('Escape'));
  for (const k of ['Tab','F4','F11','MetaLeft','Mouse0','bogus']) assert.ok(!keys.includes(k));
  assert.equal(new Set(keys).size, keys.length); assert.ok(captureCodes([]).length > 0, 'never lock all accidentally');
});
await test('only successful capture plus actual fullscreen and playability report protected play', async () => {
  const {h,c} = fixture(); assert.equal(c.active,false); await c.request(); assert.equal(c.active,true);
  assert.ok(h.full); assert.ok(h.clears >= 2); assert.ok(h.requested.includes('Escape'));
  h.full=false; assert.equal(c.active,false); c.sync(); assert.ok(h.unlocks); assert.equal(c.state,'windowed');
  h.full=true; c.sync(); assert.equal(c.state,'suspended'); assert.equal(h.locks,1,'no automatic re-prompt');
  await c.request(); assert.equal(c.active,true); c.dispose(); assert.equal(c.active,false);
});
await test('unsupported, denied and failed fullscreen requests stay visibly unprotected', async () => {
  for (const failure of ['unsupported','permission','fullscreen','notreally']) {
    const {h,host,c} = fixture();
    if (failure==='unsupported') h.supported=false;
    if (failure==='permission') host.lock=async()=>{throw Error('denied');};
    if (failure==='fullscreen') host.enterFullscreen=()=>{throw Error('fullscreen failed');};
    if (failure==='notreally') host.enterFullscreen=async()=>{};
    await c.request(); assert.equal(c.active,false,failure); assert.equal(c.state,failure==='unsupported'?'unavailable':'denied');
  }
});
await test('blur, chat, menus, rebinds and late permission responses cannot leave a stale lock', async () => {
  const {h,host,c}=fixture(); let finish!:()=>void;
  host.lock=()=>new Promise<void>(r=>{finish=r;});
  const request=c.request(); h.play=false; c.sync(); finish(); await request;
  assert.equal(c.active,false); assert.ok(h.unlocks); h.play=true; c.sync(); assert.equal(c.active,false);
  host.lock=async()=>{}; await c.request(); assert.equal(c.active,true);
  h.codes.push('KeyJ'); c.sync(); assert.equal(c.active,false); await c.request(); assert.equal(c.active,true);
  h.play=false; c.sync(); assert.equal(c.active,false); h.play=true; c.sync(); assert.equal(c.active,false);
  await c.request(); c.revoke(); c.sync(); assert.equal(c.state,'denied'); assert.equal(c.active,false);
});
await test('concurrent clicks do not create overlapping lock promises', async () => {
  const {h,host,c}=fixture(); let finish!:()=>void;
  host.lock=()=>{h.locks++;return new Promise<void>(r=>{finish=r;});};
  const first=c.request(); await c.request(); assert.equal(h.locks,1); finish(); await first;
  assert.equal(c.active,true);
});
await test('windowed hold crouch uses a free nonmodifier fallback without altering saved controls', () => {
  data.clear(); setLayout('keys','default'); const b=new Bindings(); const before=[...b.keys('crouch')];
  const key=safeCrouchKey(b)!; assert.ok(key && !key.startsWith('Control'));
  assert.ok(gameActions(b,key,false,false).includes('crouch'));
  assert.ok(!gameActions(b,'ControlLeft',false,false).includes('crouch'));
  assert.ok(gameActions(b,'ControlLeft',false,true).includes('crouch'),'default toggle still accepts Ctrl taps');
  assert.ok(gameActions(b,'ControlLeft',true,false).includes('crouch'));
  assert.deepEqual(b.keys('crouch'),before);
  assert.ok(gameKeys(b,'crouch',false,false).includes(key)); assert.ok(!gameKeys(b,'crouch',false,false).includes('ControlLeft'));
  b.setLayout('custom'); b.setSlot('reload',0,key); assert.notEqual(safeCrouchKey(b),key,'never steal another action');
  b.setSlot('crouch',0,'KeyO'); b.setSlot('crouch',1,''); assert.equal(safeCrouchKey(b),null,'custom safe key unchanged');
});
await test('toggle is the unset default, and explicit hold or toggle survives a new module load', async () => {
  data.clear();
  const load = async (id: string) => await import(`../src/client/game/accessSettings.ts?case=${id}`) as typeof import('../src/client/game/accessSettings');
  const first=await load('new'); assert.equal(first.crouchToggle(),true);
  first.setCrouchToggle(false); assert.equal(data.get('gridlock.crouchToggle'),'off');
  assert.equal((await load('hold')).crouchToggle(),false);
  first.setCrouchToggle(true); assert.equal((await load('toggle')).crouchToggle(),true);
});
await test('desktop defaults to hold and honors the player’s toggle setting', async () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {userAgent:'Electron GridlockWindow/1'} });
  try {
    data.clear();
    const load = async (id: string) => await import(`../src/client/game/accessSettings.ts?case=${id}`);
    const settings = await load('desktop');
    assert.equal(settings.crouchToggle(), false);
    settings.setCrouchToggle(true);
    assert.equal((await load('desktop-saved')).crouchToggle(), true);
  } finally {
    if (saved) Object.defineProperty(globalThis, 'navigator', saved);
    else Reflect.deleteProperty(globalThis, 'navigator');
  }
});
await test('text and editable targets are excluded from gameplay interception', () => {
  for(const tagName of ['INPUT','TEXTAREA','SELECT']) assert.ok(editableTarget({tagName} as unknown as EventTarget));
  assert.ok(editableTarget({isContentEditable:true} as unknown as EventTarget));
  assert.equal(editableTarget(null),false); assert.equal(editableTarget({tagName:'CANVAS'} as unknown as EventTarget),false);
});
console.log(`${groups} keyboard-capture groups passed`);
