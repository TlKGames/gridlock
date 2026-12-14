import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cameraReport, presets, type CameraSession } from './camera-report';

// Run one browser per preset. Each starts with a fresh profile and consumes
// the exact same serialized traffic. No report can pass on a partial matrix.
export function auditRecording(dir: string, recording: string, frames: number): number {
  const path = process.env.GUARD_REPORT ?? 'camera-audit-' + Date.now() + '.json';
  if (existsSync(path)) throw Error('Report already exists at ' + path);
  const sessions: CameraSession[] = [];
  const metadata = { route: 'Crown Center to Market Street', seed: 1337, frames,
    sha256: createHash('sha256').update(readFileSync(recording)).digest('hex'), sessions };
  const save = (result: object) => {
    writeFileSync(path, JSON.stringify({ ...metadata, ...result }, null, 2), { flag: 'wx' });
    console.log('Saved', path);
  };
  for (const quality of presets) {
    const file = join(dir, quality + '.json');
    console.log('Starting fresh browser for', quality);
    const child = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/perf-guard-draws.ts', '--camera-session', '--no-build', ...(process.argv.includes('--headed') ? ['--headed'] : [])],
      { stdio: 'inherit', env: { ...process.env, GUARD_REPORT: file, GUARD_QUALITY: quality,
        GUARD_RECORDING: recording, GUARD_FRAMES: String(frames) } });
    if (child.status !== 0) {
      const failure = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { error: child.error?.message ?? 'Session failed' };
      save({ complete: false, quality, failure });
      return child.status ?? 1;
    }
    sessions.push(JSON.parse(readFileSync(file, 'utf8')));
  }

  const result = cameraReport(sessions, frames);
  save({ complete: !result.issues.length, ...result });
  const { moving, timed, switches, timedSwitches } = result;
  console.log('Active WebGL renderer', sessions[0].renderer);
  console.log('Valid GPU timers', timed, 'of', moving, 'moving and', timedSwitches, 'of', switches, 'switches');
  console.table(result.pooled.flatMap(({ quality, hour, view, first, repeats }) =>
    [first, repeats.moving].map((s, i) => ({
      quality, hour, view, pass: i ? 'repeats' : 'first',
      intervalTail: s.intervalMs?.slowest1Mean, intervalMax: s.intervalMs?.max,
      submitTail: s.submissionMs?.slowest1Mean, submitMax: s.submissionMs?.max,
      gpuTail: s.gpuMs?.slowest1Mean, gpuMax: s.gpuMs?.max,
    }))));
  for (const issue of result.issues) console.error(issue);
  return result.issues.length ? 2 : 0;
}
