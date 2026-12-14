// One isolated browser profile per preset, all consuming the same recording.
import { summarizeCamera, summarizeMotion, type CameraFrame, type CameraPass } from './camera-metrics';

export const presets = ['low', 'medium', 'high'] as const;
export interface CameraSession {
  renderer: string; software: boolean; timer: boolean; unmasked: boolean;
  width: number; height: number; browser: string;
  passes: Record<string, CameraPass>;
}

export function adapterProblem(renderer: string, unmasked: boolean, timer: boolean): string | undefined {
  if (/swiftshader|llvmpipe|softpipe|software|basic render|lavapipe|warp\b/i.test(renderer)) return 'Software renderer';
  if (!unmasked || !/nvidia|geforce|radeon|\bAMD\b|intel|apple (gpu|[ma]\d)|adreno|mali/i.test(renderer)) return 'Unidentified adapter';
  if (!timer) return 'WebGL GPU timer unavailable';
}

function valid(frame: CameraFrame) {
  return Number.isFinite(frame.ms) && frame.ms >= 0 && Number.isFinite(frame.interval) && frame.interval > 0 &&
    frame.calls > 0 && Number.isSafeInteger(frame.calls);
}

export function cameraReport(sessions: CameraSession[], count: number) {
  if (count < 120 || !Number.isSafeInteger(count) || sessions.length !== presets.length) throw Error('Incomplete camera matrix');
  const issues = new Set<string>();
  const groups: Record<string, ReturnType<typeof summarizeCamera>> = {};
  const pooled = [];
  let moving = 0, timed = 0, switches = 0, timedSwitches = 0;
  for (const [index, quality] of presets.entries()) {
    const s = sessions[index];
    const problem = adapterProblem(s.renderer, s.unmasked, s.timer);
    if (problem || s.software) issues.add(quality + ' — ' + (problem ?? 'Software renderer'));
    if (s.renderer !== sessions[0].renderer) issues.add('Adapter changed between presets');
    if (s.width !== 1024 || s.height !== 768) issues.add('Viewport changed');
    if (Object.keys(s.passes).length !== 18) throw Error('Expected 18 passes at ' + quality);
    for (const hour of [12, 22]) for (const view of ['top', 'chase', 'first']) {
      const repeats: CameraFrame[] = [];
      for (const run of [1, 2, 3]) {
        const key = [quality, run, hour, view].join('-');
        const p = s.passes[key];
        if (!p || p.frames.length !== count || !valid(p.switched) || !p.frames.every(valid)) throw Error('Invalid pass ' + key);
        const good = (f: CameraFrame) => f.gpu !== null && Number.isFinite(f.gpu) && f.gpu > 0;
        if (good(p.switched)) timedSwitches++;
        timed += p.frames.filter(good).length;
        switches++;
        moving += p.frames.length;
        if (run > 1) repeats.push(...p.frames);
        groups[key] = summarizeCamera(p);
      }
      // Keep both repeat switches individually in groups. Only pool motion.
      const first = groups[[quality, 1, hour, view].join('-')];
      pooled.push({ quality, hour, view, first: first.moving, repeats: summarizeMotion(repeats) });
    }
  }
  if (timed !== moving || timedSwitches !== switches) issues.add('Missing or invalid GPU queries');
  return { issues: [...issues], moving, timed, switches, timedSwitches, groups, pooled };
}
