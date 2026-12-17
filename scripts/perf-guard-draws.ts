// Client draw guard (docs/PERF-BASELINE.md "Budgets"): draw calls, triangles and scene objects at
// a fixed camera downtown at noon, in top-down, chase and first person. These counts don't move
// with the machine's load, so they make a merge gate; frame time is printed, not checked.
// Builds the client, serves it on its own port with a scratch save folder, and drives this
// machine's Chrome (or Edge) headless over the DevTools protocol (no packages). Software WebGL may take several minutes.
// `node --import tsx scripts/perf-guard-draws.ts [--no-build] [url]`
// --vendor-audio traces the first encounter with each music van in isolation.
// --vendor-fallback performs the same trace with worker creation blocked.
// --route replays a compact westbound from Crown Center to Market Street in
// all three views at noon and 22:00. Diagnostic only. GUARD_FRAMES per pass.
// --camera-audit requires hardware WebGL and a timer for every sample.
// Three repeats per preset in fresh profiles. Use --route for software diagnostics.
// GUARD_REPORT saves the raw route and summary. GUARD_QUALITY selects a preset for --route.
// --snapshot takes 40 post-teleport snapshots from the disposable server and
// holds that scene across all views. This isolates drawing from live network updates.
// --profile reports the largest draw groups during the last warm-up frame.
// --sync-warmup drains the graphics queue during warm-up on slow software renderers.
// --quick shortens streaming warm-up for diagnostics and disables budget checks.
// GUARD_TIMEOUT_MS sets the browser deadline (default ten minutes).
// With a url, it uses that server instead. The server must allow the `tp` cheat.
// Exit code 1 if a count is over its limit. Limits are today's counts plus a margin; targets are
// the budgets. When a fix lands, lower its limits in the same change.
// For a before/after: GUARD_SPOT="x y" (or a place's name) measures there instead, unchecked;
// GUARD_HOUR=22 checks a different hour (0–23, diagnostic only outside noon).
// GUARD_FRAMES=120 times more frames (default 10).
import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { auditRecording } from './camera-audit';
import { adapterProblem, type CameraSession } from './camera-report';
import { summarizeCamera } from './camera-metrics';
import { writeFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** [limit, target] per view, at 1024×768, quality high, 12:00 at Crown Center. Set 2026-12-04 after
 *  perf/draw-distance (fix 2) landed, from eight runs at 1f4728a5: top 501–518 calls, 4.6 M
 *  triangles; chase 1,312–1,334 calls, 6.0 M; first 1,238–1,256, 6.0 M; 12.1–12.2 K objects. The
 *  eye-level limits are ~10–15% over that (draw-distance took chase from ~2,190 draws to ~1,320).
 *  Traffic moves the top-down count by ~20.
 *  objectsK raised 2026-12-06 for the wider map (#414): 12.1 K → 14.1 K. The new objects are the city's
 *  instanced tiles over the new land east of x 2048 (2,161 of the 2,500 out there), never on screen
 *  from here. Per frame they cost nothing measured: the matrix pass 6.5 → 6.1 ms, the walk over what's
 *  visible +0.08 ms. */
const BUDGET: Record<string, Record<'calls' | 'trisK' | 'objectsK', [number, number]>> = {
  top: { calls: [560, 400], trisK: [5200, 3000], objectsK: [14.6, 7] },
  chase: { calls: [1500, 1000], trisK: [6600, 3000], objectsK: [14.6, 7] },
  first: { calls: [1500, 1000], trisK: [6600, 3000], objectsK: [14.6, 7] },
};

const args = process.argv.slice(2);
const fallback = args.includes('--vendor-fallback');
const audio = fallback || args.includes('--vendor-audio');
const quick = args.includes('--quick');
const hour = Number(process.env.GUARD_HOUR ?? 12);
if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw Error('Invalid GUARD_HOUR');
const timeout = Number(process.env.GUARD_TIMEOUT_MS ?? 600_000);
if (!Number.isFinite(timeout) || timeout < 1000) throw Error('Invalid GUARD_TIMEOUT_MS');
const given = args.find((a) => a.startsWith('http'));
const session = args.includes('--camera-session');
const audit = session || args.includes('--camera-audit');
const route = audit || args.includes('--route');
const qualities = [process.env.GUARD_QUALITY ?? 'high'];
const runs = audit ? 3 : 1;
if (route && !qualities.every(q => ['low','medium','high'].includes(q))) throw Error('Invalid GUARD_QUALITY');
if (audit && (quick || args.includes('--sync-warmup'))) throw Error('Use --route for abbreviated diagnostics');
if (audio && (route || given || args.includes('--snapshot'))) throw Error('Run --vendor-audio separately');
const snapshot = route || args.includes('--snapshot');
let recording = 'null';
if (snapshot && given) throw Error('--snapshot requires the disposable local server');
const PORT = Number(process.env.GUARD_PORT ?? 5254);
const SPOT = process.env.GUARD_SPOT ?? 'Crown Center', FRAMES = Number(process.env.GUARD_FRAMES ?? (audit ? 120 : 10));
if (!Number.isSafeInteger(FRAMES) || FRAMES < 1) throw Error('Invalid GUARD_FRAMES');
if (audit && FRAMES < 120) throw Error('Camera audit requires 120+ frames');
const base = given ?? `http://localhost:${PORT}`;
const started = performance.now();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const children: ChildProcess[] = [], dirs: string[] = [];
/** Stops the browser and the server, waits for them to go, deletes their folders (with retries while
 *  Windows lets go of the files), then exits: a Chrome profile is ~180 MB, and they'd pile up in
 *  %TEMP%. */
let closing = false;
const exit = async (code: number): Promise<never> => {
  closing = true;
  await Promise.all(children.map((c) => c.exitCode !== null ? null : Promise.race([new Promise((r) => { c.once('exit', r); c.kill(); }), sleep(5000)])));
  for (const d of dirs) try { rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { console.log(`could not delete ${d}`); }
  process.exit(code);
};
process.once('SIGINT', () => void exit(130));
process.once('unhandledRejection', (e) => { console.log(e); void exit(1); });

if (!given && !audio) {
  if (!args.includes('--no-build')) {
    const b = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'error'], { stdio: 'inherit' });
    if (b.status !== 0) await exit(1);
  }
  // Never drive someone else's server.
  if (await fetch(`${base}/api/health`).then(() => true, () => false)) { console.log(`FAIL port ${PORT} is in use (GUARD_PORT=another)`); await exit(1); }
  const data = mkdtempSync(join(tmpdir(), 'gridlock-guard-draws-'));
  dirs.push(data);
  if (session) {
    recording = JSON.stringify(JSON.parse(readFileSync(process.env.GUARD_RECORDING!, 'utf8')));
  } else if (route) {
    if (FRAMES < 2) throw Error('A route requires two or more frames');
    const path = join(data, 'drive.json');
    const recorded = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/camera-route.ts', String(FRAMES), path],
      { env: { ...process.env, GRIDLOCK_DATA: data, GRIDLOCK_STORE: 'memory' }, stdio: 'inherit' });
    if (recorded.status !== 0) await exit(1);
    if (audit) {
      try { await exit(auditRecording(data, path, FRAMES)); }
      catch (error) { console.error(error); await exit(1); }
    }
    recording = readFileSync(path, 'utf8');
  }
  const server = spawn(process.execPath, ['--import', 'tsx', 'src/server/main.ts'], {
    env: { ...process.env, GRIDLOCK_PORT: String(PORT), GRIDLOCK_DEV: '1', GRIDLOCK_DATA: data, GRIDLOCK_STORE: 'memory' }, stdio: ['ignore','ignore','inherit'] });
  children.push(server);
  let up = false;
  for (let i = 0; i < 100 && !up; i++) { await sleep(200); try { up = (await fetch(`${base}/api/health`)).ok; } catch { /* starting */ } }
  if (!up) { console.log(`FAIL the server did not start on ${PORT}`); await exit(1); }
}

const BROWSERS = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  join(process.env.LOCALAPPDATA ?? '', 'Google/Chrome/Application/chrome.exe'),
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
const exe = process.env.CHROME ?? BROWSERS.find((b) => existsSync(b));
if (!exe) { console.log('no Chrome or Edge found (set CHROME=path)'); await exit(1); }
const profile = mkdtempSync(join(tmpdir(), 'gridlock-guard-chrome-'));
// Port 0: Chrome picks a free port and writes it to DevToolsActivePort in its profile, so this never
// attaches to another tool's browser.
const chrome = spawn(exe!, ['--remote-debugging-port=0', `--user-data-dir=${profile}`, ...(session && args.includes('--headed') ? [] : ['--headless=new']), '--window-size=1024,768',
  '--no-first-run', '--no-default-browser-check', '--mute-audio', ...(audio ? ['--autoplay-policy=no-user-gesture-required'] : []), 'about:blank'], { stdio: 'ignore' });
children.push(chrome);
dirs.push(profile);

let page = '';
for (let i = 0; i < 50 && !page; i++) {
  await sleep(200);
  try {
    const port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
    const list = (await (await fetch(`http://127.0.0.1:${port.trim()}/json/list`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
    page = list.find((t) => t.type === 'page')?.webSocketDebuggerUrl ?? '';
  } catch { page = ''; /* starting */ }
}
if (!page) { console.log("FAIL the browser did not start"); await exit(1); }
const ws = new WebSocket(page);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
ws.addEventListener('close', () => {
  if (!closing) { console.log('FAIL browser connection closed'); void exit(1); }
});
let seq = 0;
const waiting = new Map<number, (v: any) => void>();
let loaded = () => {};
ws.addEventListener('message', (e) => {
  const m = JSON.parse(String(e.data));
  if (m.method === 'Page.loadEventFired') loaded();
  if (closing) return;
  if (m.method === 'Inspector.targetCrashed' || m.method === 'Inspector.detached') {
    console.log('FAIL browser page lost', m.method, m.params?.reason ?? '');
    void exit(1);
  }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.args[0]?.value === 'draw-guard')
    console.log('draw-guard', m.params.args[1]?.value);
  if (m.method === 'Page.javascriptDialogOpening') {
    console.log('FAIL browser dialog', m.params.message);
    void exit(1);
  }
  waiting.get(m.id)?.(m.result ?? { exceptionDetails: { text: m.error?.message } });
  waiting.delete(m.id);
});
const send = (method: string, params: object = {}) => new Promise<any>((r) => { const id = ++seq; waiting.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expr: string) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) return { error: r.exceptionDetails.exception?.description ?? r.exceptionDetails.text };
  return r.result?.value;
};
// Software WebGL can take a minute just to load the city.
setTimeout(() => { console.log('FAIL timed out'); void exit(1); }, timeout).unref();

await send('Page.enable');
await send('Runtime.enable');
await send('Inspector.enable');
if (audio) {
  const { vendorTrace } = await import('./vendor-trace');
  await vendorTrace(ws, send, evaluate, fallback);
  await exit(0);
}
// Reject unusable hardware runs before loading a city. Check the actual
// game context again below because Chrome can change adapters on startup.
if (session) {
  const probe = await evaluate(`(async () => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return { error: 'WebGL 2 unavailable' };
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const probe = { renderer, unmasked: !!debug, timer: !!ext };
    if (!ext) return probe;
    const query = gl.createQuery();
    if (!query) return { ...probe, timer: false };
    gl.getParameter(ext.GPU_DISJOINT_EXT);
    gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.endQuery(ext.TIME_ELAPSED_EXT);
    gl.flush();
    for (let i = 0; i < 120; i++) {
      await new Promise(resolve => setTimeout(resolve, 16));
      if (gl.getParameter(ext.GPU_DISJOINT_EXT)) break;
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) continue;
      const ns = gl.getQueryParameter(query, gl.QUERY_RESULT);
      gl.deleteQuery(query);
      return { ...probe, timer: Number.isFinite(ns) && ns > 0 };
    }
    gl.deleteQuery(query);
    return { ...probe, timer: false };
  })()`);
  const error = probe.error || adapterProblem(probe.renderer, probe.unmasked, probe.timer);
  console.log('WebGL check', probe);
  if (error) {
    console.error(error, '— physical GPU audit incomplete.');
    writeFileSync(process.env.GUARD_REPORT!, JSON.stringify({ ...probe, error }), { flag: 'wx' });
    await exit(2);
  }
}
await send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 1, mobile: false });
// A software renderer may still be building the city when a live server
// disconnects the stalled reader. Take a short, ordered stream at the target
// before loading the city. Close only this disposable session intentionally.
if (snapshot) await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.WebSocket = class extends WebSocket {
    constructor(...args) {
      super(...args);
      if (new URL(this.url).pathname !== '/ws') return;
      let count = 0, sent = false, arrived = false;
      this.addEventListener('message', e => {
        if (window.__drawSnapshot) { e.stopImmediatePropagation(); return; }
        const msg = JSON.parse(e.data);
        if (msg.t === 'console') {
          console.log('draw-guard', msg.lines.join(' '));
          if (msg.lines.some(l => l.startsWith('Teleported'))) arrived = true;
        }
        if (msg.t === 's' && !sent) {
          sent = true;
          for (const line of ['cheat god', ${JSON.stringify('cheat tp ' + SPOT)}])
            this.send(JSON.stringify({ t: 'console', line }));
        }
        // The scripted route supplies its own complete keyframe and traffic.
        if (arrived && msg.t === 's' && ++count === ${route ? 1 : 40}) {
          window.__drawSnapshot = true;
          console.log('draw-guard', 'captured ' + count + ' snapshots');
          this.close();
        }
      });
      this.addEventListener('close', e => {
        if (window.__drawSnapshot) e.stopImmediatePropagation();
      });
    }
  };
` });
console.log('draw-guard loading city');
await new Promise<void>((r) => { loaded = r; void send('Page.navigate', { url: `${base}/?mute&play=Guard` }); });

// In the page: wait for the game and its first snapshot, take frames into our own hands (rAF
// stubbed, High and noon by default), go to Crown Center, let the city stream in, then count one
// view at a time.
const MEASURE = `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < ${Math.ceil(timeout / 250)} && !(window.__game && window.__game.ownState(1)); i++) await wait(250);
  const g = window.__game;
  console.log('draw-guard', 'first snapshot');
  if (!g || !g.ownState(1)) return { error: 'the game did not start' };
  const raf = window.requestAnimationFrame.bind(window);
  const nextFrame = () => new Promise(resolve => raf(resolve));
  window.requestAnimationFrame = () => 0;
  g.stage.setQuality('${route ? qualities[0] : 'high'}');
  window.__forceTime = ${hour * 60};
  const r = g.stage.renderer, info = r.info;
  info.autoReset = false;
  const gl = r.getContext(), tq = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  console.log('draw-guard', 'renderer ' + gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  const syncWarmup = ${args.includes('--sync-warmup')};
  const pixel = new Uint8Array(4);
  const step = async (n) => {
    for (let i = 0; i < n; i++) {
      if (syncWarmup) await nextFrame();
      else await wait(16);
      g.frame(performance.now());
      if (syncWarmup) {
        // Wait for the frame without changing scene resolution, render passes or timed samples.
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        if (i % 10 === 9) window.gc?.();
      }
      if (i % 15 === 0) console.log('draw-guard', 'warm ' + (i+1) + '/' + n);
    }
  };
  if (${snapshot}) {
    while (!window.__drawSnapshot) await wait(50);
  } else {
    const arrived = new Promise(resolve => {
      const off = g.conn.on(msg => {
        if (msg.t === 'console' && msg.lines.some(l => l.startsWith('Teleported'))) {
          off();
          resolve();
        }
      });
    });
    g.conn.send({ t: 'console', line: 'cheat god' });
    g.conn.send({ t: 'console', line: ${JSON.stringify(`cheat tp ${SPOT}`)} });
    await arrived;
  }
  await step(${quick ? 8 : 90});
  const out = {};
  if (gl.isContextLost()) return { error: 'WebGL context lost at startup' };
  const route = ${recording};
  if (route) {
    const renderer = gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    const software = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer);
    if (${session} && (software || !debug || !tq)) return { error: 'Game adapter or timer unavailable', renderer };
    let streaming = false, groundMs = 0, shaders = 0, shaderMs = 0;
    // Observe actual ground jobs (including those completed within one update)
    // and WebGL compile/link requests. Drivers may defer compilation.
    const ground = g.ground, update = ground.update;
    ground.update = function (...args) {
      const t = performance.now();
      streaming = !!this.job;
      update.apply(this, args);
      streaming ||= !!this.job;
      groundMs = performance.now() - t;
    };
    for (const method of ['build', 'refine']) {
      const original = ground[method];
      ground[method] = function (...args) { streaming = true; return original.apply(this, args); };
    }
    for (const method of ['compileShader','linkProgram']) {
      const original = gl[method].bind(gl);
      gl[method] = (...args) => {
        const t = performance.now();
        original(...args);
        shaders++;
        shaderMs += performance.now() - t;
      };
    }
    const pending = [];
    const queries = { disjoint: 0, overdue: 0, skipped: 0, invalid: 0 };
    const poll = () => {
      if (!pending.length) return;
      const invalid = gl.getParameter(tq.GPU_DISJOINT_EXT);
      for (let i = pending.length - 1; i >= 0; i--) {
        const { query, frame } = pending[i];
        if (!invalid && !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) continue;
        if (invalid) queries.disjoint++;
        else {
          const ms = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
          if (Number.isFinite(ms) && ms > 0) frame.gpu = ms;
          else queries.invalid++;
        }
        gl.deleteQuery(query);
        pending.splice(i, 1);
      }
    };
    const sample = async (m, measure = true) => {
      // Wait before consuming the next delta. A deferred draw would advance
      // traffic without rendering the recorded camera position.
      const queuedAt = performance.now();
      let deferred = 0;
      while (g.frames && !g.frames.available()) {
        if (gl.isContextLost()) throw Error('Context lost while waiting for a draw');
        deferred++;
        await nextFrame();
      }
      const queueMs = deferred ? performance.now() - queuedAt : 0;
      poll();
      // Keep unchanged rows for delta decoding but never blend traffic with
      // the previous camera pass or a different machine's wall-clock history.
      if (m === route[0]) g.store.all.clear();
      for (const e of g.store.all.values()) { e.samples.length = 0; e.raw = undefined; }
      g.store.ingest(g.store.serverNow(), m.e, m.k, m.names, m.oc);
      if (g.store.all.size !== m.e.length + m.k.length) throw Error('Missing replay traffic');
      g.you = m.you;
      g.predict.active = false;
      g.predict.reconcile(m.you, Number.MAX_SAFE_INTEGER);
      g.input.fpYaw = Math.PI; g.input.fpPitch = 0;
      streaming = false;
      groundMs = shaders = shaderMs = 0;
      const query = measure && tq && !software && pending.length < 64 ? gl.createQuery() : null;
      if (measure && !query) queries.skipped++;
      if (query) gl.beginQuery(tq.TIME_ELAPSED_EXT, query);
      const t = performance.now();
      g.frame(t);
      const ms = performance.now() - t;
      if (query) gl.endQuery(tq.TIME_ELAPSED_EXT);
      if (gl.isContextLost() || !info.render.calls || !g.ownState(1)?.driving ||
          Math.abs(g.ownState(1).x - m.you.body[0]) > 4) throw Error('Invalid driver frame ' + JSON.stringify({
            target: m.you.body[0], actual: g.ownState(1)?.x, driving: g.ownState(1)?.driving,
            lost: gl.isContextLost(), calls: info.render.calls, deferred }));
      const frame = { ms, calls: info.render.calls, tris: info.render.triangles,
        gpu: null, streaming, groundMs, shaders, shaderMs, interval: 0 };
      if (query) pending.push({ query, frame });
      await nextFrame();
      frame.interval = performance.now() - t;
      frame.deferred = deferred;
      frame.queueMs = queueMs;
      frame.interval += queueMs;
      return frame;
    };
    for (const quality of ${JSON.stringify(qualities)}) {
      if (g.stage.quality !== quality) {
        g.stage.setQuality(quality);
        await step(90);
      }
      for (let run = 1; run <= ${runs}; run++) for (const hour of [12, 22]) {
        window.__forceTime = hour * 60;
        g.viewMode = 'first'; g.input.setFirstPerson(true);
        await sample(route[0], false);
        for (const v of ['top','chase','first']) {
          // Exclude the return to Crown Center from the switch timing.
          await sample(route[0], false);
          g.viewMode = v; g.input.setFirstPerson(v !== 'top');
          const switched = await sample(route[0]);
          const frames = [];
          for (const m of route.slice(1)) frames.push(await sample(m));
          if (g.viewMode !== v || g.stage.quality !== quality) throw Error('Replay settings changed');
          for (let k = 0; k < 40 && pending.length; k++) { poll(); if (pending.length) await wait(16); }
          poll();
          queries.overdue += pending.length;
          for (const { query } of pending) gl.deleteQuery(query);
          pending.length = 0;
          const key = [quality, run, hour, v].join('-');
          out[key] = { switched, frames };
          console.log('draw-guard', key + ' ' + frames.length + ' moving frames');
        }
      }
    }
    return { renderer, software, timer: !!tq, unmasked: !!debug, queries, browser: navigator.userAgent,
      width: innerWidth, height: innerHeight, passes: out };
  }
  for (const v of ['top', 'chase', 'first']) {
    console.log('draw-guard', v);
    g.viewMode = v;
    g.input.setFirstPerson(v !== 'top');
    g.input.fpYaw = 0; g.input.fpPitch = 0;
    await nextFrame();
    const switched = performance.now();
    g.frame(switched);
    const switchMs = performance.now() - switched;
    await step(${quick ? 1 : 28});
    // Profile outside the timed interval. The shadow pass uses a separate camera.
    if (${args.includes('--profile')}) {
      const rows = new Map(), original = r.renderBufferDirect;
      r.renderBufferDirect = function (camera, scene, geometry, material, object) {
        let root = object;
        while (root.parent && root.parent !== g.stage.scene) root = root.parent;
        const key = [root.name || root.type, object.isInstancedMesh ? 'instances' : object.type,
          geometry.type, object.material?.type].join('/');
        const row = rows.get(key) ?? { key, calls: 0, shadows: 0 };
        rows.set(key, row);
        row.calls++;
        if (camera === g.stage.sun.shadow.camera) row.shadows++;
        return original.apply(this, arguments);
      };
      try { await step(1); } finally { r.renderBufferDirect = original; }
      console.log('draw-guard', JSON.stringify([...rows.values()].sort((a,b) => b.calls-a.calls).slice(0,8)));
    } else await step(1);
    const calls = [], tris = [], ms = [], queries = [], gpu = [];
    let start;
    for (let i = 0; i < ${FRAMES}; i++) {
      await nextFrame();
      if (!i) start = performance.now();
      info.reset();
      const q = tq ? gl.createQuery() : null;
      if (q) gl.beginQuery(tq.TIME_ELAPSED_EXT, q);
      const s = performance.now();
      g.frame(performance.now());
      ms.push(performance.now() - s);
      if (q) { gl.endQuery(tq.TIME_ELAPSED_EXT); queries.push(q); }
      calls.push(info.render.calls); tris.push(info.render.triangles);
    }
    await nextFrame();
    const pacedFps = 1000 * ms.length / (performance.now() - start);
    if (gl.isContextLost() || calls.some(c => !c) || tris.some(t => !t)) return { error: v + ' did not render' };
    // The GPU's time per frame comes back a few frames later.
    for (let k = 0; k < 40 && queries.length; k++) {
      await wait(16);
      for (let i = queries.length - 1; i >= 0; i--) {
        if (!gl.getQueryParameter(queries[i], gl.QUERY_RESULT_AVAILABLE)) continue;
        if (!gl.getParameter(tq.GPU_DISJOINT_EXT)) gpu.push(gl.getQueryParameter(queries[i], gl.QUERY_RESULT) / 1e6);
        gl.deleteQuery(queries[i]); queries.splice(i, 1);
      }
    }
    let objects = 0;
    g.stage.scene.traverse(() => objects++);
    const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
    const at = g.ownState(1);
    if (!at || g.viewMode !== v) return { error: v + ' unavailable' };
    // The named Crown Center target resolves to the penthouse on the benchmark map.
    if (${SPOT === 'Crown Center'} && !(Math.hypot(at.x - 900, at.y - 796) < 5))
      return { error: 'wrong Crown Center location ' + at.x + ',' + at.y };
    const p95 = [...ms].sort((a,b) => a-b)[Math.ceil(ms.length * .95)-1];
    const mean = ms.reduce((a, b) => a + b, 0) / ms.length;
    out[v] = { p95, pacedFps, switchMs, calls: med(calls), trisK: Math.round(med(tris) / 1000), objectsK: +(objects / 1000).toFixed(1), ms: +med(ms).toFixed(1), meanMs: +mean.toFixed(1),
      gpuMs: gpu.length ? +med(gpu).toFixed(1) : null, at: [Math.round(at.x), Math.round(at.y)] };
    console.log('draw-guard', JSON.stringify(out[v]));
  }
  return out;
})()`;
interface View { p95: number; pacedFps: number; switchMs: number; calls: number; trisK: number; objectsK: number; ms: number; meanMs: number; gpuMs: number | null; at: number[] }
const measured = await evaluate(MEASURE);
const res = measured as Record<string, View> | { error: string };
if ('error' in res) { console.log(`FAIL ${res.error}`); await exit(1); }

if (route) {
  const result = measured as CameraSession;
  const entries = Object.entries(result.passes);
  if (entries.length !== 6 * qualities.length * runs || entries.some(([,p]) => p.frames.length !== FRAMES))
    throw Error('Incomplete route');
  if (session) {
    writeFileSync(process.env.GUARD_REPORT!, JSON.stringify(result), { flag: 'wx' });
    await exit(0);
  }
  const summary = Object.fromEntries(entries.map(([key, pass]) => [key, summarizeCamera(pass)]));
  console.table(Object.entries(summary).map(([pass, s]) => ({
    pass, switchMs: s.switched.ms, movingMs: s.moving.submissionMs!.median, gpuMs: s.moving.gpuMs?.median ?? null,
    slowest1Ms: s.moving.intervalMs!.slowest1Mean, steady: s.steady.intervalMs?.n ?? 0,
    streaming: s.streaming.intervalMs?.n ?? 0, shader: s.shader.intervalMs?.n ?? 0,
    calls: s.medianCalls, triangles: s.medianTriangles,
  })));
  if (result.software) console.log('Software renderer. Hardware performance remains unverified.');
  if (!result.timer || entries.some(([,p]) => p.frames.some(f => f.gpu === null))) console.log('Missing GPU samples are reported as null.');
  const path = process.env.GUARD_REPORT;
  if (path) {
    writeFileSync(path, JSON.stringify({ ...result, summary, frames: FRAMES, runs, qualities, quick }, null, 2), { flag: 'wx' });
    console.log('Saved', path);
  }
  console.log('Route diagnostic complete. No draw budgets checked.');
  await exit(0);
}
let failed = 0;
const checked = hour === 12 && !quick && SPOT === 'Crown Center';
console.log(`client draw guard: ${snapshot ? 'snapshot' : 'live'} ${base}, ${SPOT} at ${hour}:00${checked ? '' : ' (not checked)'}, 1024×768, quality high, ${FRAMES} frames, ${((performance.now() - started) / 1000).toFixed(0)} s`);
for (const [view, r] of Object.entries(res as Record<string, View>)) {
  const parts = (['calls', 'trisK', 'objectsK'] as const).map((k) => {
    const v = r[k], [limit, target] = BUDGET[view][k];
    if (!checked) return `${k} ${v}`;
    if (v > limit) failed++;
    return `${v > limit ? 'FAIL ' : ''}${k} ${v} (limit ${limit}, target ${target}${v > target && v <= limit ? ', over target' : ''})`;
  });
  console.log(`${view.padEnd(6)} ${parts.join('; ')}; first frame ${r.switchMs.toFixed(1)} ms, paced ${r.pacedFps.toFixed(2)} fps; frame ${r.ms} ms median, ${r.meanMs} mean, ${r.p95.toFixed(1)} p95, GPU ${r.gpuMs ?? '–'} ms (not checked) at ${r.at.join(',')}`);
}
console.log(!checked ? 'diagnostic only' : failed ? `${failed} over the limit` : 'all within limits');
await exit(failed ? 1 : 0);
