export interface CameraFrame {
  ms: number; interval: number; gpu: number | null; calls: number; tris: number;
  streaming: boolean; groundMs: number; shaders: number; shaderMs: number;
}

export interface CameraPass { switched: CameraFrame; frames: CameraFrame[] }

function distribution(values: number[]) {
  if (!values.length) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  const percentile = (p: number) => sorted[Math.ceil(sorted.length * p) - 1];
  const tail = sorted.slice(-Math.ceil(sorted.length / 100));
  return { n: sorted.length, median: percentile(.5), p95: percentile(.95), max: sorted.at(-1)!,
    slowest1Mean: sorted.length >= 100 ? tail.reduce((a,b) => a + b, 0) / tail.length : null };
}

function timing(frames: CameraFrame[]) {
  return { submissionMs: distribution(frames.map(f => f.ms)), intervalMs: distribution(frames.map(f => f.interval)),
    gpuMs: distribution(frames.flatMap(f => f.gpu === null || !Number.isFinite(f.gpu) || f.gpu <= 0 ? [] : [f.gpu])) };
}

export function summarizeCamera({ switched, frames }: CameraPass) {
  return { switched, ...summarizeMotion(frames) };
}

export function summarizeMotion(frames: CameraFrame[]) {
  return { moving: timing(frames),
    steady: timing(frames.filter(f => !f.streaming && !f.shaders)),
    streaming: timing(frames.filter(f => f.streaming)), shader: timing(frames.filter(f => f.shaders)),
    both: frames.filter(f => f.streaming && f.shaders).length,
    groundMs: distribution(frames.map(f => f.groundMs)), shaderCallMs: distribution(frames.filter(f => f.shaders).map(f => f.shaderMs)),
    medianCalls: distribution(frames.map(f => f.calls))?.median, medianTriangles: distribution(frames.map(f => f.tris))?.median };
}
