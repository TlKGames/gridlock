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
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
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
const route = args.includes('--route');
if (audio && (route || given || args.includes('--snapshot'))) throw Error('Run --vendor-audio separately');
const snapshot = route || args.includes('--snapshot');
let recording = 'null';
if (snapshot && given) throw Error('--snapshot requires the disposable local server');
const PORT = Number(process.env.GUARD_PORT ?? 5254);
const SPOT = process.env.GUARD_SPOT ?? 'Crown Center', FRAMES = Number(process.env.GUARD_FRAMES ?? 10);
if (!Number.isSafeInteger(FRAMES) || FRAMES < 1) throw Error('Invalid GUARD_FRAMES');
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
    if (b.status) await exit(1);
  }
  // Never drive someone else's server.
  if (await fetch(`${base}/api/health`).then(() => true, () => false)) { console.log(`FAIL port ${PORT} is in use (GUARD_PORT=another)`); await exit(1); }
  const data = mkdtempSync(join(tmpdir(), 'gridlock-guard-draws-'));
  if (route) {
    if (FRAMES < 2) throw Error('A route requires two or more frames');
    const path = join(data, 'drive.json');
    const recorded = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/camera-route.ts', String(FRAMES), path],
      { env: { ...process.env, GRIDLOCK_DATA: data, GRIDLOCK_STORE: 'memory' }, stdio: 'inherit' });
    if (recorded.status !== 0) await exit(1);
    recording = readFileSync(path, 'utf8');
  }
  const server = spawn(process.execPath, ['--import', 'tsx', 'src/server/main.ts'], {
    env: { ...process.env, GRIDLOCK_PORT: String(PORT), GRIDLOCK_DEV: '1', GRIDLOCK_DATA: data, GRIDLOCK_STORE: 'memory' }, stdio: ['ignore','ignore','inherit'] });
  children.push(server);
  dirs.push(data);
  let up = false;
  for (let i = 0; i < 100 && !up; i++) { await sleep(200); try { up = (await fetch(`${base}/api/health`)).ok; } catch { /* starting */ } }
  if (!up) { console.log(`FAIL the server did not start on ${PORT}`); await exit(1); }
}

const BROWSERS = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
const exe = process.env.CHROME ?? BROWSERS.find((b) => existsSync(b));
if (!exe) { console.log('no Chrome or Edge found (set CHROME=path)'); await exit(1); }
const profile = mkdtempSync(join(tmpdir(), 'gridlock-guard-chrome-'));
// Port 0: Chrome picks a free port and writes it to DevToolsActivePort in its profile, so this never
// attaches to another tool's browser.
const chrome = spawn(exe!, ['--remote-debugging-port=0', `--user-data-dir=${profile}`, '--headless=new', '--window-size=1024,768',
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
        if (arrived && msg.t === 's' && ++count === 40) {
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
// stubbed, quality pinned high, noon by default), go to Crown Center, let the city stream in, then count one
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
  g.stage.setQuality('high');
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
    const med = a => [...a].sort((a,b) => a-b)[a.length >> 1];
    await nextFrame();
    const sample = async m => {
      // Each sample is a recorded driver pose, independent of local input.
      g.store.ingest(g.store.serverNow(), m.e, m.k, m.names, m.oc);
      g.you = m.you;
      g.predict.active = false;
      g.predict.reconcile(m.you, Number.MAX_SAFE_INTEGER);
      g.input.fpYaw = Math.PI; g.input.fpPitch = 0;
      const t = performance.now();
      g.frame(t);
      const ms = performance.now() - t;
      if (gl.isContextLost() || !info.render.calls || !g.ownState(1)?.driving ||
          Math.abs(g.ownState(1).x - m.you.body[0]) > 4) throw Error('Invalid driver frame at ' + m.you.body[0]);
      const calls = info.render.calls, tris = info.render.triangles;
      if (syncWarmup) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      await nextFrame();
      return { ms, calls, tris, interval: performance.now() - t };
    };
    for (const hour of [12, 22]) {
      window.__forceTime = hour * 60;
      g.viewMode = 'first'; g.input.setFirstPerson(true);
      await sample(route[0]);
      for (const v of ['top','chase','first']) {
        // Reset the position before changing views. Exclude both reset and
        // switch from the following moving-frame distribution.
        await sample(route[0]);
        g.viewMode = v; g.input.setFirstPerson(v !== 'top');
        const switched = await sample(route[0]);
        const frames = [];
        for (const m of route.slice(1)) frames.push(await sample(m));
        if (g.viewMode !== v) throw Error('View changed during replay');
        const ms = frames.map(f => f.ms).sort((a,b) => a-b);
        const intervals = frames.map(f => f.interval).sort((a,b) => a-b);
        const p95 = a => a[Math.ceil(a.length * .95) - 1];
        out[hour + '-' + v] = { switchMs: switched.ms, medianMs: med(ms), p95Ms: p95(ms),
          switchInterval: switched.interval, medianInterval: med(intervals), p95Interval: p95(intervals),
          n: frames.length, calls: med(frames.map(f => f.calls)), trisK: Math.round(med(frames.map(f => f.tris))/1000) };
        console.log('draw-guard', hour + ' ' + v + ' ' + JSON.stringify(out[hour + '-' + v]));
      }
    }
    return out;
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
const res = await evaluate(MEASURE) as Record<string, View> | { error: string };
if ('error' in res) { console.log(`FAIL ${res.error}`); await exit(1); }

if (route) {
  if (Object.keys(res).length !== 6) throw Error('Incomplete route');
  console.log('Route diagnostic complete. Frame submissions and next-frame intervals. No draw budgets checked.');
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
