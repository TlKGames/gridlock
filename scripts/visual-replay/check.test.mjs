import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { profileGuard } from './profile.mjs'
import { driveGuard, schedule, entryReport, highWindow } from './first-drive.mjs'
import { transform } from './harness.mjs'
import { compare, control, digest, sessions, summarize } from './results.mjs'

const source = readFileSync(new URL('../perf-guard-draws.ts', import.meta.url), 'utf8')
test('Windows and LF produce identical guards and drift fails closed', () => {
  for (const { width, height } of sessions) {
    const actual = transform(source, width, height)
    assert.equal(actual, transform(source.replace(/\r?\n/g, '\r\n'), width, height))
    assert(actual.includes('width: ' + width + ', height: ' + height))
    assert(actual.includes('Network.getResponseBody'))
    assert(actual.includes('webglcontextlost'))
    assert(actual.indexOf('const presetStart =') < actual.indexOf('g.stage.setQuality('))
    assert(actual.indexOf('const setupMs =') > actual.indexOf('await step(${quick'))
    assert(actual.includes('initialQuality, presetMs, setupMs, passes: out'))
    assert.throws(() => transform(source.replace('timer: !!ext', 'timer: false'), width, height))
  }
})

function fixture() {
  const run = { ...control, seed: 1337, population: Array(121).fill(181) }
  const frame = () => ({ density: 181, ms: 5, calls: 900, tris: 2000000, fencePending: false, queueMs: 0, interval: 12, gpu: 8 })
  const desktop = {}
  for (const { key, width, height, quality } of sessions) {
    const passes = {}
    for (const round of [1, 2, 3])
      for (const hour of [12, 22])
        for (const camera of ['top', 'chase', 'first']) {
          passes[[quality, round, hour, camera].join('-')] = {
            switched: frame(),
            frames: Array.from({ length: 120 }, frame),
          }
        }
    desktop[key] = {
      width,
      height,
      passes,
      renderer: 'NVIDIA',
      initialQuality: 'high', presetMs: 10, setupMs: 5000,
      unmasked: true,
      software: false,
      browser: 'Chrome',
      loadedBundle: control.bundle,
    }
  }
  return { run, desktop }
}
test('self-comparison and different candidate bundle', () => {
  const { run, desktop } = fixture()
  run.summary = summarize(run, desktop, control.sha)
  assert.equal(run.summary.complete, true)
  assert.equal(run.summary.moving, 12960)
  assert.equal(run.summary.switches, 108)
  assert.equal(run.summary.passes, 108)
  const self = compare(run, run, control.sha)
  assert.equal(self.delta['1920-high'].first.max, 0)
  assert.equal(self.delta['1920-high'].first.medianGpuMs, 0)
  assert.equal(run.summary.sessions['1280-low'].warm.medianSubmissionMs, 5)
  assert.equal(run.summary.sessions['1280-low'].warm.meanCalls, 900)
  const next = { ...run, sha: 'a'.repeat(40), bundle: digest('changed') }
  for (const d of Object.values(desktop)) d.loadedBundle = next.bundle
  Object.assign(desktop['1280-low'], { presetMs: 40, setupMs: 5100 })
  Object.assign(desktop['1280-low'].passes['low-1-12-top'].frames[0], { interval: 120, queueMs: 4.5, shaders: 3, tris: 1928000, fencePending: true })
  next.summary = summarize(next, desktop, next.sha)
  const delta = compare(run, next, next.sha)
  assert.equal(delta.delta['1280-low'].first.max, 108)
  assert.equal(delta.delta['1280-low'].first.queueMs, 4.5)
  assert.equal(delta.delta['1280-low'].first.over25, 1)
  assert.equal(delta.delta['1280-low'].first.p99, 0)
  assert.equal(delta.delta['1280-low'].first.meanTriangles, -100)
  assert.equal(delta.delta['1280-low'].first.fencedFrames, 1)
  assert.equal(delta.delta['1280-low'].first.shaderFrames, 1)
  assert.equal(delta.delta['1280-low'].first.shaderStalls, 1)
  assert.equal(delta.delta['1280-low'].presetMs, 30)
  assert.equal(delta.delta['1280-low'].setupMs, 100)
  assert.equal(delta.delta['1280-low'].warm.max, 0)
  assert.equal(delta.identicalBundle, false)
})
test('reject wrong commit, build, traffic, adapter, population and incomplete routes', () => {
  const { run, desktop } = fixture()
  for (const change of [
    { sha: 'b'.repeat(40) },
    { bundle: digest('bad') },
    { traffic: digest('wrong route') },
  ]) {
    assert.throws(() => summarize({ ...run, ...change }, desktop, control.sha))
  }
  const d = desktop['1280-low'],
    p = d.passes['low-1-12-top']
  const check = () => summarize(run, desktop, control.sha)
  d.loadedBundle = digest('different browser response')
  assert.throws(check)
  d.loadedBundle = run.bundle
  d.renderer = 'SwiftShader'
  assert.throws(check)
  d.renderer = 'NVIDIA'
  p.switched.density++
  assert.throws(check)
  p.switched.density--
  p.frames.pop()
  assert.throws(check)
})
test('real query results override a failed probe, unavailable values remain missing', () => {
  const { run, desktop } = fixture()
  const d = desktop['1280-low']
  d.probe = { timer: false }
  assert(summarize(run, desktop, control.sha).complete)
  d.passes['low-1-12-top'].switched.gpu = null
  const s = summarize(run, desktop, control.sha)
  assert.equal(s.missingGpu, 1)
  assert.equal(s.complete, false)
})

test('preserve pauses and distinguish capture completeness from comparability', () => {
  const { run, desktop } = fixture()
  const baseline = { ...run, summary: summarize(run, desktop, control.sha) }
  const pass = desktop['1280-low'].passes['low-1-22-first']
  pass.frames[114].interval = 117386.4
  pass.switched.visibilityInterrupted = true
  pass.frames[1].interval = 1500
  pass.frames[1].gpu = 1499
  run.summary = summarize(run, desktop, control.sha)
  const pair = compare(baseline, run, control.sha)
  assert.equal(pair.complete, true)
  assert.equal(pair.comparable, false)
  assert.deepEqual(
    run.summary.interruptions.map((x) => x.step),
    [0, 115],
  )
  assert.equal(run.summary.sessions['1280-low'].first.max, 117386.4)
})

import { overlap } from './overlap.mjs'
test('stress requires actual simultaneous frames and leaves ordinary timing unchanged', () => {
  const regular = transform(source, 1280, 720)
  const stress = transform(source, 1280, 720, true)
  assert.equal(stress, transform(source.replace(/\r?\n/g, '\r\n'), 1280, 720, true))
  assert(stress.includes('frame.startedAt = performance.timeOrigin'))
  assert(!regular.includes('frame.startedAt'))
  assert(stress.includes('window-position='))
  const page = (seconds, flags = {}) => ({
    passes: {
      one: {
        frames: seconds.flatMap((s) =>
          [10, 30].map((t) => ({ startedAt: s * 1000 + t, calls: 500, interval: 17, ...flags })),
        ),
      },
    },
  })
  const a = page([1, 2, 3, 4, 5])
  assert.equal(overlap(a, page([6, 7])).sharedSeconds, 0)
  assert.equal(overlap(a, page([1, 2], { visibilityInterrupted: true })).sharedSeconds, 0)
  assert.equal(overlap(a, page([1, 2], { interval: 32000 })).sharedSeconds, 0)
  assert.deepEqual(overlap(a, page([2, 3, 5, 6])), {
    leftSeconds: 5,
    rightSeconds: 4,
    sharedSeconds: 3,
    longestSharedStreak: 2,
  })
})

test('a queued replay waits for a free slot and charges those callbacks to the frame', async () => {
  const guard = transform(source, 1280, 720)
  const start = guard.indexOf('const changesBefore =')
  const end = guard.indexOf('poll();', start)
  const accounting = guard.slice(guard.indexOf('frame.interval = performance.now() - t;'), guard.indexOf('return frame;', end))
  assert.ok(start > 0 && end > start && end < guard.indexOf('g.store.ingest(', start))
  // Exercise the generated code with a clock and two deferred animation callbacks.
  const sample = new Function('g', 'gl', `return (async () => {
    let time = 20, visibilityChanges = 0
    const document = {hidden:false}, performance = {now:()=>time}
    const nextFrame = async () => { time += 10 }
    ${guard.slice(start, end)}
    const frame = {}, t = performance.now()
    await nextFrame()
    ${accounting}
    return frame
  })()`)
  let checks = 0
  const frame = await sample({frames:{available:()=> ++checks === 3}}, {isContextLost:()=>false})
  assert.equal(frame.interval, 30)
  assert.equal(frame.deferred, 2)
  assert.equal(frame.queueMs, 20)
  assert.equal((await sample({}, {})).interval, 10)
  await assert.rejects(sample({frames:{available:()=>false}}, {isContextLost:()=>true}), /Context lost/)
  const {run, desktop} = fixture()
  const frames = desktop['1280-low'].passes['low-1-12-top'].frames
  Object.assign(frames[0], frame)
  const stats = summarize(run, desktop, control.sha).sessions['1280-low'].passes['low-1-12-top']
  assert.equal(stats.deferred, 2)
  assert.equal(stats.fps, 120000 / (119 * 12 + 30))
})

test('first drive separates direct draw tracing from timing and reverses the second schedule', () => {
  const cases = schedule(sessions)
  assert.deepEqual(cases.map(s => s.quality), ['low','medium','high','high','medium','low'])
  for (const { width, height, hours } of cases) {
    const raw = transform(source, width, height)
    const timed = driveGuard(raw, hours), traced = driveGuard(raw, hours, true)
    assert.equal(hours[0], width === 1280 ? 12 : 22)
    assert(timed.includes('for (const hour of ' + JSON.stringify(hours) + ')'))
    assert(timed.includes('const entry = await sample(route[0]);'))
    assert(!timed.includes('frame.programMaterials'))
    assert(traced.includes('frame.programMaterials'))
    assert(traced.includes('diagnosticOnly:true'))
    assert(!timed.includes('preparePreset = undefined'))
    assert(!traced.includes('preparePreset = undefined'))
  }
  const {run, desktop} = fixture()
  desktop['1280-low'].diagnosticOnly = true
  assert.throws(() => summarize(run, desktop, control.sha), /Trace supplied/)
})

test('a trace associates a new program with the draw that requested it', () => {
  const guard = driveGuard(transform(source, 1280, 720), [12, 22], true)
  const hook = guard.slice(guard.indexOf('const draw = r.renderBufferDirect'), guard.indexOf('const pending = [];'))
  const record = guard.slice(guard.indexOf('const step = route.indexOf(m)'), guard.indexOf('if (query) pending.push'))
  const run = new Function(`
    let shaders = 0
    const r = {
      renderBufferDirect() { shaders += 3 },
      properties: {get: () => ({ currentProgram: {id:8, cacheKey:'test'} })}
    }
    ${hook}
    r.renderBufferDirect(null,null,null,{id:42, type:'MeshLambertMaterial'}, {type:'Mesh'})
    const route = Array.from({length:121}, (_,i) => i), m = 73, frame = {}
    ${record}
    return frame
  `)
  const frame = run()
  assert.deepEqual(frame.programMaterials, [[8,42]])
  assert.equal(frame.links[0].material, 42)
  assert.equal(frame.links[0].calls, 3)
})

test('High profiling preserves the schedule and checks steps 61–67 including both endpoints', () => {
  const {run, desktop} = fixture()
  const d = desktop['1920-high']
  const frames = d.passes['high-1-12-first'].frames
  for (const i of [59, 60, 66, 67]) frames[i].interval = 120
  frames[66].gpu = null
  const rows = highWindow(d, run.population)
  assert.deepEqual(rows.map(r => r.stalls), [2, 0, 0])
  assert.deepEqual(rows.map(r => r.complete), [false, true, true])
  assert.deepEqual(rows[0].window.map(f => f.step), Array.from({length:17}, (_, i) => i + 56))
  frames[60].density++
  assert.throws(() => highWindow(d, run.population), /Wrong High/)
  for (const hours of [[12,22], [22,12]]) {
    const guard = profileGuard(driveGuard(transform(source,1920,1080), hours), {highDrive:true})
    assert(guard.includes('diagnosticOnly:true'))
    assert(guard.includes('for (const hour of ' + JSON.stringify(hours) + ')'))
    assert(guard.includes('const runs = audit ? 3 : 1'))
    assert(guard.includes('round = 2;'))
  }
})

test('first driver total counts setup exactly once and rejects a missing entry', () => {
  const d = { snapshotObservedMs: 8000, setupMs: 1200, presetMs: 91, passes: { top: {} } }
  assert.throws(() => entryReport(d), /Missing first driver/)
  d.passes.top.entry = { interval: 70, shaders: 0 }
  assert.deepEqual(entryReport(d), { start: 9200, interval: 70, shaderCalls: 0, throughEntry: 9270, gpu: null, interrupted: false })
})
