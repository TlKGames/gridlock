import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { transform, liveGuard } from './harness.mjs'
import { failures, holdGap, longestGap, windows } from './live.mjs'
import { attachGC, installProbe, profileGuard, profileSummary } from './profile.mjs'

test('only advancing game timestamps after movement count, without sliding late windows', () => {
  assert.deepEqual(windows([[5, 1], [100, 2], [101, 2], [5000, 1], [5100, 3], [10101, 4], [15100, 5]], 100),
    [0, 1, 1])
  const bursts = [[100, 1], [3000, 2], [8400, 3], [11000, 4]]
  assert.deepEqual(windows(bursts, 100), [1, 1, 1])
  assert.equal(holdGap(bursts, 100), 5400)
  assert.equal(holdGap([[100, 1], [8000, 2]], 100), 7900)
  assert.equal(longestGap([4, 5, 123, 125]), 118)
})

test('a live result needs hardware, movement, handshake and a full hold', () => {
  const good = { renderer: 'NVIDIA', viewport: [1280, 720], width: 1280, height: 720, quality: 'medium',
    actual: 'medium', ready: 1, welcome: 1, keyMs: 200, packetMs: 205, movedMs: 270, endMs: 15270, windows: [1, 2, 3] }
  assert.deepEqual(failures(good), [])
  for (const change of [{ renderer: 'SwiftShader' }, { holdGapMs: 5000 }, { windows: [5, 0, 8] }, { hidden: true }, { lost: true },
    { actual: 'low' }, { closed: true }, { ready: 2 }, { welcome: 0 }, { packetMs: undefined },
    { movedMs: 20201 }, { endMs: 15269 }, { viewport: [1024, 768] }]) {
    assert.ok(failures({ ...good, ...change }).length)
  }
})

test('live guard keeps the normal socket and omits replay setup', () => {
  const raw = readFileSync(new URL('../perf-guard-draws.ts', import.meta.url), 'utf8')
  const live = liveGuard(raw, 1920, 1080)
  assert.ok(live.includes("GRIDLOCK_DEV: ''"))
  assert.ok(live.includes("stdio: ['ignore','inherit','inherit']"))
  assert.match(live, /liveSession\(/)
  assert.doesNotMatch(live, /this\.close\(\)|cheat tp|GUARD_RECORDING|__drawSnapshot = true/)
  assert.match(live, /width: 1920, height: 1080/)
  const profile = profileGuard(transform(raw, 1280, 720))
  assert.match(profile, /probe\.begin\(round\)/)
  assert.match(profile, /const runs = 5/)
  assert.match(profile, /Tracing\.end/)
  assert.equal(profile, profileGuard(transform(raw.replace(/\r?\n/g, '\r\n'), 1280, 720)))
})

test('GC overlaps merge nested slices and exclude other threads and pre-frame waits', () => {
  const event = { pid: 1, tid: 2, ts: 1000, name: 'V8.GCScavenger', dur: 3000 }
  const frame = { at: 1, interval: 7, queueMs: 3 }
  const passes = { run: { switched: { ...frame, at: 11 }, frames: [frame] } }
  assert.equal(attachGC(passes, []).available, false)
  attachGC(passes, [{ ...event, name: 'gridlock-profile-start' }, event, { ...event, ts: 2000 },
    { ...event, ts: 5000, tid: 5 }, { ...event, ts: 6100 }])
  assert.equal(frame.gcOverlapMs, 3)
  assert.equal(passes.run.switched.gcOverlapMs, 0)
})

test('profile keeps warmup out of paired counts and fails incomplete or unverified data', () => {
  const passes = {}
  for (const [i, policy] of ['warmup','current','default','default','current'].entries()) {
    passes[i] = { frames: Array.from({ length: 720 }, (_, j) => ({ policy, streaming: j === 5, calls: 500,
      ms: 12, interval: j === 5 ? 26 : 15, groundMs: 5, uploadMs: 3, tiles: Number(j === 5) })) }
  }
  const d = { width: 1280, height: 720, unmasked: true, software: false, passes }
  assert.equal(profileSummary(d).complete, true)
  assert.equal(profileSummary(d).groups[0].slowOnStream, 2)
  assert.equal(profileSummary({ ...d, software: true }).complete, false)
  passes[0].frames.pop()
  assert.equal(profileSummary(d).complete, false)
})

test('High diagnostics isolate actor timing and reset buffer counts per frame', () => {
  const canvas = globalThis.HTMLCanvasElement
  globalThis.HTMLCanvasElement = class {}
  try {
    const gl = { createBuffer() { assert.equal(this, gl); return {} } }
    const view = { vehicle() { gl.createBuffer() }, ped() {}, sync() { this.vehicle(); this.ped() } }
    const stage = { renderer: { getContext: () => gl }, render() { gl.createBuffer() } }
    const probe = installProbe({ stage, view, ground: {} }, true)
    const frame = { interval: 5, ms: 4 }
    probe.begin(2)
    view.sync()
    stage.render()
    probe.finish(performance.now(), frame)
    assert.equal(frame.buffers, 2)
    assert(frame.vehicleMs >= 0 && frame.pedMs >= 0)
    gl.createBuffer()
    probe.begin(2)
    probe.finish(performance.now(), frame)
    assert.equal(frame.buffers, 0)
    assert.equal(frame.vehicleMs + frame.pedMs, 0)
  } finally {
    if (canvas === undefined) delete globalThis.HTMLCanvasElement
    else globalThis.HTMLCanvasElement = canvas
  }
})
