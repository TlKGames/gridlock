import { spawn, spawnSync, execFileSync } from 'node:child_process'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import * as fs from 'node:fs'
import assert from 'node:assert/strict'
import { overlap } from './overlap.mjs'
import { longestGap } from './live.mjs'
import { profileGuard, profileSummary } from './profile.mjs'
import { transform, liveGuard } from './harness.mjs'
import { driveGuard, schedule, entryReport, highWindow } from './first-drive.mjs'
import { firstDrive, control, compare, digest, identify, sessions, summarize } from './results.mjs'

const [mode, arg, reference, ...extra] = process.argv.slice(2)
const root = process.cwd(),
  win = process.platform === 'win32'
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
const read = (file) => fs.readFileSync(file, 'utf8')
const hash = (file) => digest(fs.readFileSync(file))
const json = (file) => JSON.parse(read(file))
const port = () =>
  new Promise((ok, no) => {
    const s = createServer()
      .on('error', no)
      .listen(0, '127.0.0.1', () => {
        const n = s.address().port
        s.close(() => ok(n))
      })
  })
const candidate = mode === 'candidate',
  live = mode === 'live',
  stress = mode === 'stress'
assert(
  ['baseline', 'candidate', 'stress', 'live'].includes(mode) &&
    !extra.length &&
    (candidate ? arg && reference : !arg && !reference),
  'Use baseline | candidate <full commit SHA> <baseline folder> | stress | live',
)
assert(
  +process.versions.node.split('.')[0] >= 22 && fs.existsSync('node_modules/tsx'),
  'Use Node 22+ and npm ci at the project root',
)
const head = git(root, 'rev-parse', 'HEAD')
const target = candidate ? arg : (stress || live) ? head : control.sha
if (candidate) assert.equal(target, head, 'Check out the exact candidate first')
const out = process.env.REPLAY_OUTPUT
  ? resolve(process.env.REPLAY_OUTPUT, mode)
  : resolve('..', (live ? 'Gridlock-live-' : 'visual-' + mode + '-') + Date.now())
const method = digest(
  ['first-drive.mjs', 'harness.mjs', 'overlap.mjs', 'results.mjs', 'run.mjs', 'local-only.cjs', 'profile.mjs', ...(live ? ['live.mjs', 'live-sends.cjs'] : [])]
    .map((f) => read(join(import.meta.dirname, f)).replace(/\r\n?/g, '\n'))
    .join('\n'),
)
const matrix = firstDrive ? schedule(sessions) : sessions
const meta = {
  method,
  mode,
  requested: target,
  sourceHead: head,
  dirty: !!git(root, 'status', '--porcelain'),
  started: new Date(),
  node: process.version,
  platform: process.platform,
  steps: [],
  seed: live ? undefined : 1337,
  settings: live ? { sessions, windows: 3, windowMs: 5000 } : {
    sessions: matrix,
    hours: [12, 22],
    views: ['top', 'chase', 'first'],
    rounds: 3,
    scale: 1,
    frames: 120,
    spot: 'Crown Center',
  },
}
const save = () => {
  fs.writeFileSync(join(out, 'index.tmp'), JSON.stringify(meta, null, 2))
  fs.renameSync(join(out, 'index.tmp'), join(out, 'index.json'))
}
function loadBaseline(dir) {
  const a = json(join(dir, 'index.json'))
  assert(a.mode === 'baseline' && a.finished && !a.error, 'Need a completed baseline')
  assert.deepEqual(a.settings, meta.settings, 'Replay schedule changed')
  assert.equal(a.method, method, 'Replay tooling changed. Record a new baseline.')
  assert.equal(hash(join(dir, 'route.json')), control.traffic)
  const data = Object.fromEntries(sessions.map(({ key }) => [key, json(join(dir, key + '.json'))]))
  a.summary = summarize(a, data, control.sha)
  return a
}
const baseline = candidate ? loadBaseline(resolve(reference)) : null
fs.mkdirSync(out)
console.log('Results', out)
const temp = fs.mkdtempSync(join(tmpdir(), 'gridlock-replay-'))
const env = { ...process.env, GRIDLOCK_STORE: 'memory', GRIDLOCK_DATA: join(temp, 'scratch') }
for (const name of Object.keys(env)) if (name.startsWith('GUARD_')) delete env[name]
function run(name, args, options = {}) {
  const log = fs.openSync(join(out, name + '.log'), 'w')
  const step = { name, start: Date.now() }
  meta.steps.push(step)
  save()
  console.log(name)
  return new Promise((ok, no) => {
    const child = spawn(process.execPath, args, {
      cwd: temp,
      env: { ...env, ...options },
      stdio: ['ignore', log, log],
    })
    fs.closeSync(log)
    child.on('error', (e) => {
      step.error = e.message
    })
    child.once('close', (status, signal) => {
      Object.assign(step, { ms: Date.now() - step.start, status, signal })
      save()
      if (status === 0) ok()
      else no(Error('Check ' + name + '.log'))
    })
  })
}
const harness = join(temp, 'scripts/perf-guard-draws.ts')
const route = join(out, 'route.json')
async function session(key, quality) {
  const file = join(out, key + '.json')
  await run(
    key,
    ['--import', 'tsx', 'scripts/perf-guard-draws.ts', '--camera-session', '--no-build', '--headed'],
    {
      GUARD_REPORT: file,
      GUARD_QUALITY: quality,
      GUARD_PORT: String(await port()),
      GUARD_FRAMES: '120',
      GUARD_TIMEOUT_MS: live && key !== 'tile-profile' ? '190000' : stress ? '1500000' : '1200000',
      REPLAY_SIDE: key.endsWith('B') ? 'B' : 'A',
      GUARD_RECORDING: route,
      EXPECTED_GAME_HASH: meta.bundle,
      REPLAY_FILE: meta.filename,
      NODE_OPTIONS: '--require ' + JSON.stringify(join(import.meta.dirname, 'local-only.cjs')),
    },
  )
  const events = read(file + '.ndjson')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  assert(!events.some((e) => e.event === 'page' && e.data?.lost), 'Context lost during ' + key)
  const d = json(file)
  const heaps = events.filter(e => e.event === 'page-metrics')
    .map(e => e.data.find(m => m.name === 'JSHeapUsedSize')?.value).filter(Number.isFinite)
  meta.heap ??= {}
  meta.heap[key] = heaps.length ? { samples: heaps.length, first: heaps[0], peak: Math.max(...heaps), last: heaps.at(-1) } : null
  assert.equal(d.loadedBundle, meta.bundle)
  return d
}

try {
  save()
  if (win) {
    try {
      meta.displays = JSON.parse(
        execFileSync(
          'powershell.exe',
          [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            'Get-CimInstance Win32_VideoController | Select-Object Name,DriverVersion,CurrentRefreshRate,CurrentHorizontalResolution,CurrentVerticalResolution | ConvertTo-Json',
          ],
          { encoding: 'utf8', timeout: 20000 },
        ),
      )
    } catch {
      meta.displays = null
    }
  }
  git(temp, 'init', '-q')
  git(temp, 'fetch', '--no-tags', '--depth=1', root, target)
  git(temp, 'checkout', '-q', '--detach', target)
  meta.sha = git(temp, 'rev-parse', 'HEAD')
  assert.equal(meta.sha, target)
  assert.equal(git(temp, 'status', '--porcelain'), '')
  fs.symlinkSync(join(root, 'node_modules'), join(temp, 'node_modules'), win ? 'junction' : 'dir')
  await run('build', ['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'error'])
  const assets = join(temp, 'dist/assets')
  const files = fs.readdirSync(assets).filter((n) => /^game-.*\.js$/.test(n))
  assert.equal(files.length, 1, 'Expected one game bundle')
  meta.filename = files[0]
  meta.bundle = hash(join(assets, files[0]))
  if (candidate && meta.bundle === control.bundle)
    console.warn('Same game script as the reference. This comparison cannot demonstrate a client change.')
  if (live) await checkLive()
  else await replay()
} catch (e) {
  meta.error = e.message
  console.error(e.message)
  process.exitCode = 1
} finally {
  meta.finished = new Date()
  save()
  if (live && win) {
    const zip = out + '.zip'
    const packed = spawnSync('tar.exe', ['-a', '-cf', zip, '-C', out, '.'], { stdio: 'inherit' })
    if (packed.status !== 0) process.exitCode = 1
    console.log(packed.status === 0 ? 'Saved ' + zip : 'Archive unavailable. Keep ' + out)
  }
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 6, retryDelay: 300 })
}

async function replay() {
  if (candidate) fs.copyFileSync(join(reference, 'route.json'), route)
  else await run('traffic', ['--import', 'tsx', 'scripts/camera-route.ts', '120', route])
  meta.traffic = hash(route)
  assert.equal(meta.traffic, control.traffic, 'Wrong traffic file')
  meta.population = json(route).map((m) => m.e.length + m.k.length)
  identify(meta, target)
  const raw = read(harness)
  meta.harness = digest(raw.replace(/\r\n?/g, '\n'))
  if (candidate) assert.equal(meta.harness, baseline.harness, 'Guard changed. Review the measurement method.')
  save()
  if (stress) {
    // Keep this evidence out of the timing matrix. Compare one process with two.
    fs.writeFileSync(harness, transform(raw, 1280, 720))
    await session('isolated', 'low')
    fs.writeFileSync(harness, transform(raw, 1280, 720, true))
    meta.stressSettings = { minutes: 16, quality: 'low', width: 1280, height: 720, minimumSharedSeconds: 900 }
    const pair = await Promise.allSettled(['A', 'B'].map((id) => session('continuous-' + id, 'low')))
    for (const r of pair) if (r.status === 'rejected') throw r.reason
    meta.overlap = overlap(pair[0].value, pair[1].value)
    console.log('Concurrent coverage', meta.overlap)
    assert(
      meta.overlap.sharedSeconds >= meta.stressSettings.minimumSharedSeconds,
      'Insufficient concurrent rendering. Keep both windows visible and check the traces.',
    )
  } else {
    const desktop = {},
      errors = []
    for (const { key, width, height, quality, hours } of matrix) {
      const guard = transform(raw, width, height)
      fs.writeFileSync(harness, firstDrive ? driveGuard(guard, hours) : guard)
      try {
        desktop[key] = await session(key, quality)
      } catch (e) {
        errors.push(e.message)
        if (/software renderer|swiftshader|llvmpipe/i.test(read(join(out, key + '.log')))) break
      }
    }
    assert(!errors.length, errors.join(', '))
    meta.summary = summarize(meta, desktop, target)
    if (candidate) meta.comparison = compare(baseline, meta, target)
    if (firstDrive) {
      meta.entry = Object.fromEntries(Object.entries(desktop).map(([key, data]) => [key, entryReport(data)]))
      console.table(meta.entry)
      meta.highWindows = { timing: highWindow(desktop['1920-high'], meta.population) }
      meta.firstDriveStalls = []
      for (const [key, data] of Object.entries(desktop)) {
        for (const [pass, row] of Object.entries(data.passes)) {
          if (pass.split('-')[1] !== '1') continue
          row.frames.forEach(({interval, shaders}, i) => {
            if (interval > 100) meta.firstDriveStalls.push({key, pass, step: i + 1, interval, shaders})
          })
        }
      }
      console.log('First-pass moving intervals over 100 ms:', meta.firstDriveStalls.length)
      save()
      // Fresh profiles after timing. Each resolution exercises a different first hour.
      for (const { key, width, height, quality, hours } of matrix.filter(s => s.quality !== 'high')) {
        fs.writeFileSync(harness, driveGuard(transform(raw, width, height), hours, true))
        const trace = await session('trace-' + key, quality)
        assert(trace.diagnosticOnly && Object.keys(trace.programs).length, 'Missing shader trace')
      }
      // Compare with a fresh profile in the original order, then noon first.
      // Both diagnostics keep all 120 route steps and normal screen settings.
      for (const hours of [[22, 12], [12, 22]]) {
        const key = 'high-profile-' + hours[0]
        const drive = driveGuard(transform(raw, 1920, 1080), hours)
        fs.writeFileSync(harness, profileGuard(drive, { highDrive: true }))
        const profile = await session(key, 'high')
        assert(profile.diagnosticOnly && profile.renderer === desktop['1920-high'].renderer,
          'Unexpected High diagnostic adapter')
        meta.highWindows[key] = highWindow(profile, meta.population)
        save()
      }
      console.table(Object.entries(meta.highWindows).flatMap(([source, passes]) =>
        passes.map(({ round, complete, max, stalls }) => ({source, round, complete, max, stalls}))))
    }
    const s = meta.summary
    console.log(
      s.passes,
      'passes,',
      s.moving,
      'moving frames,',
      s.switches,
      'switches,',
      s.missingGpu,
      'missing GPU timings',
    )
    if (s.interruptions.length) console.table(s.interruptions)
    if (!(meta.comparison ?? s).comparable) {
      console.warn(
        'Timing comparison requires review. Check interruptions and missing GPU samples in both indexes.',
      )
      process.exitCode = 2
    }
    if (candidate && meta.comparison.comparable)
      console.table(
        Object.entries(meta.comparison.delta).map(([session, d]) => ({
          session,
          firstMaxDelta: d.first.max,
          warmP95Delta: d.warm.p95,
          warmMaxDelta: d.warm.max,
        })),
      )
  }
}

async function checkLive() {
  const raw = read(harness)
  for (const file of ['live.mjs', 'live-sends.cjs'])
    fs.copyFileSync(join(import.meta.dirname, file), join(temp, 'scripts/visual-replay', file))
  meta.live = {}
  // Exercise the previously missed 720p Medium window first.
  const cases = [...sessions].sort((a, b) => Number(b.key === '1280-medium') - Number(a.key === '1280-medium'))
  for (const { key, width, height, quality } of cases) {
    fs.writeFileSync(harness, liveGuard(raw, width, height))
    try {
      const d = await session(key, quality)
      const sends = [...read(join(out, key + '.log')).matchAll(/^LIVE_SEND ([\d.]+) (\d+)/gm)]
        .map(m => [Number(m[1]), Number(m[2])])
      if (!sends.length) d.failures.push('missing server send timings')
      meta.live[key] = { serverGapMs: longestGap(sends.map(([t]) => t)), holdGapMs: d.holdGapMs,
        failures: d.failures, windows: d.windows, renderer: d.renderer,
        keyToPacketMs: d.keyToPacketMs, transportGapMs: d.transportGapMs, deliveryGapMs: d.deliveryGapMs }
      console.log(key, d.failures.length ? d.failures.join(', ') : 'PASS', d.windows)
      if (d.failures.includes('unverified GPU')) break
    } catch (error) {
      meta.live[key] = { failures: [error.message] }
      console.error(key, error.message)
    }
    save()
  }
  meta.passed = sessions.every(({key}) => meta.live[key]?.failures.length === 0)
  if (!meta.passed) process.exitCode = 1
  save()
  if (!Object.values(meta.live).some(d => d.renderer && !d.failures.includes('unverified GPU'))) return
  console.log('Live checks finished. Running separate 720p Medium tile comparison.')
  await run('traffic', ['--import', 'tsx', 'scripts/camera-route.ts', '120', route])
  meta.traffic = hash(route)
  assert.equal(meta.traffic, control.traffic, 'Wrong traffic file')
  fs.writeFileSync(harness, profileGuard(transform(raw, 1280, 720)))
  const profile = await session('tile-profile', 'medium')
  meta.tileProfile = profileSummary(profile)
  console.table(meta.tileProfile.groups)
  if (!meta.tileProfile.complete) process.exitCode = 2
}
