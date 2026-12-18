// Focused replay of the seeded-world audit and its original failing checks.
// Delegate isolation, scheduling, timeouts and failures to the normal test runner.
import { spawnSync } from 'node:child_process';

const checks = [
  'economy-speedway', 'river-crossings', 'road-clearance', 'town-travel', 'town-worker',
  'inventory-transfers', 'terrain-assets', 'mountain-grades', 'rear-lights', 'ground-survey',
  'render-assets', 'traffic-recovery', 'tow-generated', 'bus-boarding', 'feeder-routes',
  'fish-models', 'river-fishing', 'river-outlets', 'shore-fishing', 'fishing-services', 'fishing-loop',
  'simulation-lookups', 'starting-month', 'outside-workers', 'npc-walking', 'camps',
  'camera-switch', 'keyboard-capture', 'menu-rules', 'ship-voyage', 'ship-employment',
  'terrain', 'free-aim-slopes', 'redrock', 'redrock/building-inspection', 'redrock/calendar',
  'redrock/revive-memory', 'redrock/seen-in-cars', 'redrock/service-shifts', 'plain-interiors',
];
const run = spawnSync(process.execPath, ['scripts/test-all.mjs', ...checks, ...process.argv.slice(2)], { stdio: 'inherit' });
if (run.error) throw run.error;
process.exitCode = run.status ?? 1;
