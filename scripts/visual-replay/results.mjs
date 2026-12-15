import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

// Branch 01's parent and Update 633 have the same verified game and traffic hashes.
export const joinParent = '5ca8a396a1509c2ab4cdbb7184b857082eb53b1d'
export const firstDrive = process.env.GRIDLOCK_FIRST_DRIVE === '1'
export const control = firstDrive ? {
  sha: '7fac6a2e5001bc83c7f595ee7429f81a64bc717d',
  bundle: '3774fa047249907779fe8bdc54ff29d7c325516b36358383be891436c42ec56e',
  traffic: 'd6982796e16d1b5ebe6f10f616e6c33f5e1df08f6d51f72d49d7a36ecfd54419',
} : {
  sha: process.env.GRIDLOCK_JOIN_REPLAY === '1' ? joinParent : 'f927592ae5ee9cbbdc2aae797d17e0a16383252c',
  bundle: '2f17a7298550bb9679e359bf7ff8e733a43c587b841cb01d6ec608f53f40747c',
  traffic: 'd6982796e16d1b5ebe6f10f616e6c33f5e1df08f6d51f72d49d7a36ecfd54419',
}
export const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
export const sessions = [1280, 1920].flatMap((width) =>
  ['low', 'medium', 'high'].map((quality) => ({
    width,
    height: width === 1280 ? 720 : 1080,
    quality,
    key: width + '-' + quality,
  })),
)

export function identify(run, expected) {
  assert.match(expected, /^[a-f0-9]{40}$/)
  assert.equal(run.sha, expected, 'Wrong checkout')
  assert.equal(run.traffic, control.traffic, 'Wrong traffic recording')
  assert.match(run.bundle, /^[a-f0-9]{64}$/)
  if (expected === control.sha) assert.equal(run.bundle, control.bundle, 'Wrong reference bundle')
  assert.equal(run.seed, 1337)
  assert.equal(run.population.length, 121)
  assert(run.population.every((n) => Number.isSafeInteger(n) && n > 0))
}

const positive = (n) => Number.isFinite(n) && n > 0
function stats(frames) {
  const times = frames.map((f) => f.interval).sort((a, b) => a - b)
  const max = times.at(-1)
  const mean = key => frames.reduce((sum, f) => sum + f[key], 0) / frames.length
  const median = key => frames.map(f => f[key]).sort((a, b) => a - b)[Math.ceil(frames.length / 2) - 1]
  return {
    fps: 1000 * times.length / times.reduce((sum, ms) => sum + ms, 0),
    meanCalls: mean('calls'),
    medianSubmissionMs: median('ms'),
    ...(frames.every(f => positive(f.gpu)) ? { medianGpuMs: median('gpu') } : {}),
    ...(frames.every(f => Number.isFinite(f.tris)) ? { meanTriangles: mean('tris') } : {}),
    ...(frames.every(f => typeof f.fencePending === 'boolean') ?
      { fencedFrames: frames.filter(f => f.fencePending).length } : {}),
    ...(frames.every(f => Number.isFinite(f.queueMs) && f.queueMs >= 0) ?
      { queueMs: frames.reduce((sum, f) => sum + f.queueMs, 0) } : {}),
    deferred: frames.reduce((sum, f) => sum + (f.deferred ?? 0), 0),
    shaderFrames: frames.filter(f => f.shaders > 0).length,
    shaderStalls: frames.filter(f => f.shaders > 0 && f.interval > 100).length,
    median: times[Math.ceil(times.length / 2) - 1],
    p95: times[Math.ceil(0.95 * times.length) - 1],
    p99: times[Math.ceil(0.99 * times.length) - 1],
    max,
    peakSample: frames.findIndex((f) => f.interval === max) + 1,
    over25: times.filter((n) => n > 25).length,
    over33: times.filter((n) => n > 33.3).length,
    over100: times.filter((n) => n > 100).length,
  }
}

export function summarize(run, desktop, expected) {
  identify(run, expected)
  const result = { passes: 0, moving: 0, switches: 0, missingGpu: 0, interruptions: [], sessions: {} }
  for (const { width, height, quality, key } of sessions) {
    const d = desktop[key]
    assert(d, 'Missing session ' + key)
    assert(!d.diagnosticOnly, 'Trace supplied as timing data')
    assert(
      d.width === width &&
        d.height === height &&
        d.unmasked &&
        d.software === false &&
        d.renderer &&
        !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(d.renderer) &&
        d.browser,
      'Invalid hardware session ' + key,
    )
    assert.equal(d.loadedBundle, run.bundle, 'Loaded bundle mismatch')
    assert.equal(Object.keys(d.passes).length, 18)
    const rows = (result.sessions[key] = {
      initialQuality: d.initialQuality,
      presetMs: d.presetMs,
      setupMs: d.setupMs,
      snapshotObservedMs: d.snapshotObservedMs,
      titleRevealMs: d.titleRevealMs,
      ...(key === '1920-high' ? { nightChase37: [1, 2, 3].map(round =>
        d.passes['high-' + round + '-22-chase']?.frames[36]?.interval) } : {}),
      renderer: d.renderer,
      browser: d.browserVersion || d.browser,
      passes: {},
    })
    for (const round of [1, 2, 3])
      for (const hour of [12, 22])
        for (const camera of ['top', 'chase', 'first']) {
          const id = [quality, round, hour, camera].join('-')
          const p = d.passes[id]
          assert(p?.frames.length === 120, 'Incomplete ' + id)
          const all = [p.switched, ...p.frames]
          for (const [i, f] of all.entries()) {
            assert(
              f && positive(f.calls) && positive(f.interval) && Number.isFinite(f.ms) && f.ms >= 0,
              'Bad sample ' + id + ' ' + i,
            )
            assert.equal(f.density, run.population[i], 'Traffic mismatch ' + id + ' ' + i)
            if (!positive(f.gpu)) result.missingGpu++
            // Elapsed GPU and submission times can overlap. Flag unexplained
            // callback delays for review without deleting or correcting samples.
            const gap = f.interval - Math.max(f.ms, positive(f.gpu) ? f.gpu : 0)
            if (f.visibilityInterrupted || gap >= 1000) {
              result.interruptions.push({
                key,
                id,
                step: i,
                interval: f.interval,
                ms: f.ms,
                gpu: f.gpu,
                reason: f.visibilityInterrupted ? 'visibility changed' : 'long callback gap',
              })
            }
          }
          rows.passes[id] = {
            ...stats(p.frames),
            switchMs: p.switched.interval,
            ...(p.entry ? { entryMs: p.entry.interval, entryShaderCalls: p.entry.shaders } : {}),
            missingGpu: all.filter((f) => !positive(f.gpu)).length,
          }
          result.passes++
          result.switches++
          result.moving += p.frames.length
        }
    for (const [name, rounds] of [
      ['first', [1]],
      ['warm', [2, 3]],
    ]) {
      const group = Object.entries(d.passes).filter(([id]) => rounds.includes(Number(id.split('-')[1])))
      rows[name] = stats(group.flatMap(([, p]) => p.frames))
    }
  }
  assert.deepEqual([result.passes, result.moving, result.switches], [108, 12960, 108])
  result.complete = result.missingGpu === 0
  result.comparable = result.complete && !result.interruptions.length
  return result
}

export function compare(a, b, expected) {
  identify(a, control.sha)
  identify(b, expected)
  assert.deepEqual(a.population, b.population)
  assert.deepEqual(a.displays, b.displays, 'Display or driver changed')
  const delta = {}
  for (const { key } of sessions) {
    const x = a.summary.sessions[key],
      y = b.summary.sessions[key]
    assert(x.renderer === y.renderer && x.browser === y.browser, 'Adapter or browser changed')
    const diff = (u, v) =>
      Object.fromEntries(
        ['fps', 'meanCalls', 'meanTriangles', 'medianSubmissionMs', 'medianGpuMs', 'fencedFrames',
          'deferred', 'queueMs', 'shaderFrames', 'shaderStalls', 'median', 'p95', 'p99', 'max', 'over25', 'over33', 'over100', 'switchMs', 'entryMs', 'entryShaderCalls']
          .filter((k) => k in u && k in v)
          .map((k) => [k, v[k] - u[k]]),
      )
    assert.equal(x.initialQuality, y.initialQuality, 'Initial quality changed')
    delta[key] = {
      ...(Number.isFinite(x.setupMs) && Number.isFinite(y.setupMs) ?
        { presetMs: y.presetMs - x.presetMs, setupMs: y.setupMs - x.setupMs } : {}),
      first: diff(x.first, y.first),
      warm: diff(x.warm, y.warm),
      passes: Object.fromEntries(Object.keys(x.passes).map((id) => [id, diff(x.passes[id], y.passes[id])])),
    }
  }
  return {
    baseline: a.sha,
    candidate: b.sha,
    identicalBundle: a.bundle === b.bundle,
    complete: a.summary.complete && b.summary.complete,
    comparable: a.summary.comparable && b.summary.comparable,
    delta,
  }
}
