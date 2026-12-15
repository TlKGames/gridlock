import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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
    assert.throws(() => transform(source.replace('timer: !!ext', 'timer: false'), width, height))
  }
})

function fixture() {
  const run = { ...control, seed: 1337, population: Array(121).fill(181) }
  const frame = () => ({ density: 181, ms: 5, calls: 900, interval: 12, gpu: 8 })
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
  const next = { ...run, sha: 'a'.repeat(40), bundle: digest('changed') }
  for (const d of Object.values(desktop)) d.loadedBundle = next.bundle
  desktop['1280-low'].passes['low-1-12-top'].frames[0].interval = 120
  next.summary = summarize(next, desktop, next.sha)
  const delta = compare(run, next, next.sha)
  assert.equal(delta.delta['1280-low'].first.max, 108)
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
