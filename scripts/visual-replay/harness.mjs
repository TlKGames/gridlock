// Only touches the runner's temporary copy. Check each integration point exactly once.
export function transform(raw, width, height, concurrent = false) {
  let s = raw.replace(/\r\n?/g, '\n')
  // Older baseline guards rely on this harness to account for deferred draws.
  const nativeQueue = s.includes('frame.interval += queueMs;')
  function change(a, b) {
    if (s.split(a).length !== 2) throw Error('Expected exactly one match for ' + a)
    s = s.replace(a, () => b)
  }
  change('width: 1024, height: 768', 'width: ' + width + ', height: ' + height)
  change('let closing = false;', 'let closeBrowser: undefined | (() => void); let closing = false;')
  change('closing = true;', 'closing = true; if(closeBrowser){try{closeBrowser()}catch{} await sleep(1600)}')
  change(
    'let seq = 0;',
    "let seq = 0; closeBrowser=()=>ws.send(JSON.stringify({id:++seq,method:'Browser.close'}));",
  )
  change(
    "if (m.method === 'Page.loadEventFired')",
    `if(m.method==='Runtime.consoleAPICalled' && m.params.args[0]?.value==='route-checkpoint'){
    const cp=JSON.parse(m.params.args[1].value)
    if(/^(low|medium|high)-[1-9][0-9]*-(12|22)-(top|chase|first)$/.test(cp.key))writeFileSync(process.env.GUARD_REPORT!+'.'+cp.key+'.partial',JSON.stringify(cp))
  }
  if (m.method === 'Page.loadEventFired')`,
  )
  change(
    'out[key] = { switched, frames };',
    "out[key] = { switched, frames }; console.log('route-checkpoint',JSON.stringify({key,renderer,switched,frames}));",
  )
  change(
    'const sample = async (m, measure = true) => {',
    `let visibilityChanges = 0;
    document.addEventListener('visibilitychange', () => visibilityChanges++);
    const sample = async (m, measure = true) => {
      const changesBefore = visibilityChanges, hiddenBefore = document.hidden;
      ${nativeQueue ? '' : `// Wait before advancing the recording. Charge every deferred callback
      // to this sample, outside the GPU timer. Never ingest the same row twice.
      const queuedAt = performance.now();
      let deferred = 0;
      while (g.frames && !g.frames.available()) {
        if (gl.isContextLost()) throw Error('Context lost while waiting for a draw');
        deferred++;
        await nextFrame();
      }
      const queueMs = deferred ? performance.now() - queuedAt : 0;`}`,
  )
  change(
    'frame.interval = performance.now() - t;',
    `frame.interval = performance.now() - t;
      frame.fencePending = (g.frames?.pending?.length ?? 0) > 0;
      ${nativeQueue ? '' : `frame.deferred = deferred;
      frame.queueMs = queueMs;
      frame.interval += queueMs;`}
      frame.visibilityInterrupted = hiddenBefore || document.hidden || changesBefore !== visibilityChanges;`,
  )
  // Include the work before the drive, so moving stalls into preset setup
  // cannot make the whole session appear faster than it was.
  change("  g.stage.setQuality('", `  const presetStart = performance.now(), initialQuality = g.stage.quality;
  g.stage.setQuality('`)
  change('  const r = g.stage.renderer, info = r.info;', `  const presetMs = performance.now() - presetStart;
  const r = g.stage.renderer, info = r.info;`)
  change('  const out = {};\n  if (gl.isContextLost())', `  const setupMs = performance.now() - presetStart;
  const out = {};
  if (gl.isContextLost())`)
  change('height: innerHeight, passes: out', 'height: innerHeight, initialQuality, presetMs, setupMs, passes: out')
  change('timer: !!ext', 'timerExtension: !!ext, timer: !!ext')
  change(
    "console.log('WebGL check', probe);",
    "console.log('WebGL check', probe); writeFileSync(process.env.GUARD_REPORT!+'.probe',JSON.stringify(probe));",
  )
  if (width !== 1024) {
    change(
      'const error = probe.error || adapterProblem(probe.renderer, probe.unmasked, probe.timer);',
      `const problem = probe.error || adapterProblem(probe.renderer, probe.unmasked, probe.timer);
  const error = problem === 'WebGL GPU timer unavailable' ? undefined : problem;
  if(problem && !error) console.log('Desktop timing only. No validated preflight GPU timer.');`,
    )
    change('software || !debug || !tq', 'software || !debug')
    change('const frame = { ms, calls:', 'const frame = { density:g.store.all.size, ms, calls:')
  }
  change(
    'import { tmpdir }',
    `import { appendFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { freemem } from 'node:os';
const trace = (event:string, data:unknown) => appendFileSync(process.env.GUARD_REPORT!+'.ndjson',
  JSON.stringify({time:Date.now(),event,data,free:freemem(),runnerRSS:process.memoryUsage().rss})+'\\n');
let bundleRequest = '';
import { tmpdir }`,
  )
  for (const child of ['server', 'chrome']) {
    change(
      'children.push(' + child + ');',
      `children.push(${child});
  trace('${child}-start',${child}.pid);
  ${child}.on('exit',(code,signal)=>trace('${child}-exit',{code,signal,closing}));
  ${child}.on('error',err=>trace('${child}-error',err.message));`,
    )
  }
  change(
    "ws.addEventListener('close', () => {",
    `ws.addEventListener('close', e => {
    trace('devtools-close',{code:e.code,reason:e.reason,closing});`,
  )
  change(
    'if (closing) return;',
    `if(m.method==='Network.responseReceived' && new URL(m.params.response.url).pathname==='/assets/'+process.env.REPLAY_FILE) bundleRequest=m.params.requestId;
  if(m.method==='Runtime.consoleAPICalled' && m.params.args[0]?.value==='visual-event') trace('page',JSON.parse(m.params.args[1].value));
  if(['Inspector.targetCrashed','Inspector.detached','Network.webSocketFrameError'].includes(m.method)) trace(m.method,m.params);
  if (closing) return;`,
  )
  change(
    "await send('Inspector.enable');",
    `await send('Inspector.enable');
await send('Network.enable',{maxResourceBufferSize:32000000,maxTotalBufferSize:64000000});
await send('Performance.enable');
const version=await send('Browser.getVersion');
trace('version',version);
setInterval(async()=>{
  if(!closing && ws.readyState===1) trace('page-metrics',(await send('Performance.getMetrics')).metrics);
},5000).unref();
await send('Page.addScriptToEvaluateOnNewDocument',{source:\`
  const reportVisual = data => console.log('visual-event', JSON.stringify(data));
  for(const event of ['visibilitychange','blur','focus','freeze','resume']){
    window.addEventListener(event,()=>reportVisual({event,visibility:document.visibilityState,focused:document.hasFocus(),at:performance.now()}),true);
  }
  window.addEventListener('webglcontextlost',e=>reportVisual({lost:true,message:e.statusMessage}),true);
  window.addEventListener('webglcontextrestored',()=>reportVisual({restored:true}),true);
  window.WebSocket=class extends WebSocket{
    constructor(...args){
      super(...args);
      this.addEventListener('close',e=>reportVisual({code:e.code,reason:e.reason,clean:e.wasClean,snapshot:!!window.__drawSnapshot}));
    }
  };
\`});`,
  )
  change(
    'const measured = await evaluate(MEASURE);',
    `const measured = await evaluate(MEASURE);
if(measured?.passes){
  measured.browserVersion=version.product;
  const response=await send('Network.getResponseBody',{requestId:bundleRequest});
  if(!response.body) throw Error('Game response unavailable');
  measured.loadedBundle=createHash('sha256').update(Buffer.from(response.body,response.base64Encoded?'base64':'utf8')).digest('hex');
  if(measured.loadedBundle!==process.env.EXPECTED_GAME_HASH) throw Error('Browser loaded wrong bundle');
}`,
  )
  if (concurrent) {
    // Keep a pair of fresh profiles alive beyond the historical 14m44 crash.
    change(
      "'--window-size=1024,768'",
      `'--window-size=900,720',
      '--window-position='+(process.env.REPLAY_SIDE==='B'?'920,0':'0,0'),
      '--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding',
      '--disable-background-timer-throttling'`,
    )
    change(
      'for (let run = 1; run <= ${runs}; run++)',
      'const deadline = performance.now() + 16 * 60000; for (let run = 1; performance.now() < deadline; run++)',
    )
    change('entries.length !== 6 * qualities.length * runs', 'entries.length < 6 || entries.length % 6 !== 0')
    change(
      'frame.interval = performance.now() - t;',
      `frame.interval = performance.now() - t;
      frame.startedAt = performance.timeOrigin + t - queueMs;`,
    )
  }
  return s
}

// Reuse the existing browser, local server, response verification and cleanup.
// Stop before the replay's socket-closing script is installed.
export function liveGuard(raw, width, height) {
  const source = transform(raw, width, height)
  const end = source.indexOf('// Reject unusable hardware runs')
  if (end < 0 || !source.slice(0, end).includes('const evaluate =')) throw Error('Draw guard startup changed')
  const prefix = source.slice(0, end)
    .replace("['--import', 'tsx', 'src/server/main.ts']", "['--require', './scripts/visual-replay/live-sends.cjs', '--import', 'tsx', 'src/server/main.ts']")
    .replace("GRIDLOCK_DEV: '1'", "GRIDLOCK_DEV: ''")
    .replace("stdio: ['ignore','ignore','inherit']", "stdio: ['ignore','inherit','inherit']")
    .replace("recording = JSON.stringify(JSON.parse(readFileSync(process.env.GUARD_RECORDING!, 'utf8')));", '')
  if (!prefix.includes('live-sends.cjs') || prefix.includes('GUARD_RECORDING') || !prefix.includes("GRIDLOCK_DEV: ''")) throw Error('Unexpected server setup')
  return prefix + `
const { liveSession } = await import('./visual-replay/live.mjs');
await send('Emulation.setDeviceMetricsOverride', { width: ${width}, height: ${height}, deviceScaleFactor: 1, mobile: false });
const save = (d: unknown) => writeFileSync(process.env.GUARD_REPORT!, JSON.stringify(d, null, 2));
try {
  const data = await liveSession({ send, evaluate, ws, base, width: ${width}, height: ${height}, quality: qualities[0], save });
  const response = await send('Network.getResponseBody', {requestId: bundleRequest});
  if (!response.body) throw Error('Game response unavailable');
  data.loadedBundle = createHash('sha256').update(Buffer.from(response.body,response.base64Encoded?'base64':'utf8')).digest('hex');
  save(data);
  if(data.loadedBundle !== process.env.EXPECTED_GAME_HASH) throw Error('Browser loaded wrong bundle');
  await exit(0);
} catch (error) { console.error(error); await exit(1); }
`
}
