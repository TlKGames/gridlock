// Check the compressed assets as shipped and catch undefined GLSL fades before packaging.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';

execFileSync(process.execPath, ['scripts/clean-models.mjs'], { stdio: 'inherit' });
const render = new URL('../src/client/render/', import.meta.url);
for (const file of readdirSync(render).filter(name => name.endsWith('.ts'))) {
  const source = readFileSync(new URL(file, render), 'utf8');
  // GLSL smoothstep requires edge0 < edge1. Only check literal pairs.
  for (const [call, low, high] of source.matchAll(/\bsmoothstep\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,/g)) {
    assert.ok(Number(low) < Number(high), file + ' has unordered edges in ' + call);
  }
}
