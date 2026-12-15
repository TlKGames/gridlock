// One local A/B run. Pin HEAD before the baseline so a checkout change stops the pair.
import { spawnSync, execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
const root = resolve(import.meta.dirname, '../..')
const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
const out = resolve(root, '..', 'Gridlock-replay-' + Date.now())
mkdirSync(out)
console.log('Candidate', sha)
console.log('Saving locally in', out)
for (const args of [['baseline'], ['candidate', sha, join(out, 'baseline')]]) {
  const result = spawnSync(process.execPath, [join(import.meta.dirname, 'run.mjs'), ...args], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, REPLAY_OUTPUT: out },
  })
  if (result.status !== 0) process.exitCode = result.status ?? 1
  if (result.status !== 0 && result.status !== 2) break
}
if (process.platform === 'win32') {
  const zip = out + '.zip'
  const packed = spawnSync('tar.exe', ['-a', '-cf', zip, '-C', out, '.'], { stdio: 'inherit' })
  console.log(packed.status === 0 ? 'Saved ' + zip : 'Archive unavailable. Keep ' + out)
}
