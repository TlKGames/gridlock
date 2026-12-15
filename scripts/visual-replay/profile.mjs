// This experiment runs only in the isolated route after the live sessions.
// The renderer still uploads full-size tiles and the stream budget is unchanged.
export function installProbe(g, highDrive = false) {
  const clock = performance.mark('gridlock-profile-start').startTime
  const ground = g.ground, renderer = g.stage.renderer
  let row, policy, inTile = false
  function timed(object, key, field) {
    const original = object[key]
    object[key] = function (...args) {
      const start = performance.now()
      try { return original.apply(this, args) }
      finally { if (row) row[field] += performance.now() - start }
    }
  }
  timed(g.stage, 'render', 'renderMs')
  timed(g, 'updateHud', 'hudMs')
  timed(g.view, 'sync', 'viewMs')
  if (highDrive) {
    timed(g.view, 'vehicle', 'vehicleMs')
    timed(g.view, 'ped', 'pedMs')
    const gl = renderer.getContext(), create = gl.createBuffer
    gl.createBuffer = function () {
      const buffer = create.call(this)
      if (row && buffer) row.buffers++
      return buffer
    }
  }
  const texture = ground.texture, init = renderer.initTexture
  ground.texture = function* (...args) {
    const steps = texture.apply(this, args)
    for (;;) {
      const start = performance.now()
      inTile = true
      let step
      try { step = steps.next() }
      finally {
        inTile = false
        if (row) row.textureMs += performance.now() - start
      }
      if (step.done) return step.value
      yield
    }
  }
  renderer.initTexture = function (...args) {
    if (!inTile || !row) return init.apply(this, args)
    const start = performance.now()
    try { return init.apply(this, args) }
    finally { row.uploadMs += performance.now() - start }
  }
  const context = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
    if (inTile && kind === '2d' && this.width === 512 && this.height === 512 && args[0]?.willReadFrequently) {
      if (row) row.tiles++
      if (policy === 'default') return context.call(this, kind)
    }
    return context.call(this, kind, ...args)
  }
  return {
    begin(run) {
      policy = ['warmup', 'current', 'default', 'default', 'current'][run - 1]
      row = { policy, tiles: 0, textureMs: 0, uploadMs: 0, renderMs: 0, hudMs: 0, viewMs: 0 }
      if (highDrive) Object.assign(row, { vehicleMs: 0, pedMs: 0, buffers: 0 })
    },
    finish(t, frame) {
      Object.assign(frame, row, { at: t - clock, afterSubmissionMs: frame.interval - frame.ms })
      row = null
    },
  }
}

// Track the page's main thread only. Nested GC slices must not be added twice.
export function attachGC(passes, events) {
  const anchor = events.find(e => e.name === 'gridlock-profile-start')
  if (!anchor) return { available: false }
  const spans = []
  for (const e of events.filter(e => e.pid === anchor.pid && e.tid === anchor.tid && e.dur > 0 &&
    /^V8\.GC/.test(e.name)).sort((a, b) => a.ts - b.ts)) {
    const lo = (e.ts - anchor.ts) / 1000, hi = lo + e.dur / 1000
    const last = spans.at(-1)
    if (last && lo <= last[1]) last[1] = Math.max(hi, last[1])
    else spans.push([lo, hi])
  }
  if (spans.length) for (const pass of Object.values(passes)) {
    for (const f of [pass.switched, ...pass.frames, ...(pass.entry ? [pass.entry] : [])]) {
      const end = f.at + f.interval - f.queueMs
      f.gcOverlapMs = spans.reduce((n, [lo, hi]) => n + Math.max(0, Math.min(end, hi) - Math.max(f.at, lo)), 0)
    }
  }
  return { available: spans.length > 0, spans }
}

export function profileGuard(source, { highDrive = false } = {}) {
  function change(from, to) {
    if (source.split(from).length !== 2) throw Error('Profile hook changed: ' + from)
    source = source.replace(from, () => to)
  }
  if (!highDrive) change('const runs = audit ? 3 : 1;', 'const runs = 5;')
  change('const sample = async (m, measure = true) => {',
    'const probe = (' + installProbe.toString() + ')(g, ' + highDrive + '); let round; const sample = async (m, measure = true) => {')
  if (highDrive) change('    passes: out', '    diagnosticOnly:true, passes: out')
  // Keep the live tile policy in every High pass. No canvas A/B in this profile.
  change('window.__forceTime = hour * 60;', highDrive ?
    'round = 2; window.__forceTime = hour * 60;' : 'round = run; window.__forceTime = hour * 60;')
  change('const t = performance.now();\n      g.frame(t);', 'probe.begin(round); const t = performance.now();\n      g.frame(t);')
  change('frame.interval = performance.now() - t;', 'frame.interval = performance.now() - t; probe.finish(t,frame);')
  change('const measured = await evaluate(MEASURE);', `
const gcEvents: any[] = [];
let done: () => void;
const ended = new Promise<void>(resolve => { done = resolve });
let lost = false;
ws.addEventListener('message', e => {
  const msg = JSON.parse(String(e.data));
  if (msg.method === 'Tracing.dataCollected') for (const item of msg.params.value) {
    if (item.name === 'gridlock-profile-start' || item.name.startsWith('V8.GC')) gcEvents.push(item);
  }
  if (msg.method === 'Tracing.tracingComplete') { lost = !!msg.params.dataLossOccurred; done(); }
});
const tracing = await send('Tracing.start',{categories:'-*,v8,blink.user_timing',transferMode:'ReportEvents'});
const measured = await evaluate(MEASURE);
if (!tracing.exceptionDetails) {
  await send('Tracing.end');
  const complete = await Promise.race([ended.then(()=>true), sleep(5000).then(()=>false)]);
  if (measured?.passes && complete && !lost) measured.gc = (${attachGC.toString()})(measured.passes, gcEvents);
}`)
  return source
}

export function profileSummary(profile) {
  const groups = []
  const rows = Object.values(profile.passes).flatMap(p => p.frames)
  let complete = !profile.software && profile.unmasked && profile.width === 1280 && profile.height === 720 &&
    rows.length === 3600 && rows.every(f => !f.visibilityInterrupted && f.interval > 0 && f.ms > 0 && f.calls > 0)
  for (const policy of ['current', 'default']) {
    const frames = rows.filter(f => f.policy === policy)
    const streamed = frames.filter(f => f.streaming)
    const median = key => streamed.map(f => f[key]).sort((a,b) => a-b)[Math.ceil(streamed.length / 2)-1]
    const tiles = frames.reduce((n, f) => n + f.tiles, 0)
    if (frames.length !== 1440 || !tiles || !streamed.length) complete = false
    groups.push({
      policy, tiles, streamingFrames: streamed.length,
      groundMedianMs: median('groundMs'), uploadMedianMs: median('uploadMs'),
      slowOnStream: streamed.filter(f => f.interval > 25).length,
      over25: frames.filter(f => f.interval > 25).length,
      slowOverlappingGC: profile.gc?.available ? frames.filter(f => f.interval > 25 && f.gcOverlapMs > 0).length : null,
      fps: 1000 * frames.length / frames.reduce((n, f) => n + f.interval, 0),
    })
  }
  return { complete, groups }
}
