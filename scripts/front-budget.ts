// Guards how much the front screen loads before its menus can draw (docs/PLAN.md "Performance pass";
// scripts/front-load.ts times it in a browser). Builds the client in memory (nothing written) and
// checks:
//   - the boot (main.ts's chunk) and the front end (lobby.ts's, and everything it imports up front)
//     stay inside their budgets;
//   - the game's own code (game/game.ts) is a chunk of its own the front end only imports on demand
//     (front/launch.ts), never up front;
//   - the patch notes (changelog.ts, hundreds of KB of text) aren't up front either (front/news.ts).
// `npx tsx scripts/front-budget.ts`. Raise a budget on purpose, in the same change as what needs it.
import { build } from 'vite';
import type { OutputChunk, RollupOutput } from 'rollup';

const KB = 1024;
/** Budgets in KB, minified (before gzip) as Vite writes them; some 12-15% over today's (December 15
 *  2026: boot 27, front end 1,203 of which three.js is 612). Before the load pass of December 15 the
 *  front end carried the whole changelog: 1,699 KB; before the first pass the game's code was in the
 *  front end's chunk too: 2,255 KB up front. */
const BUDGET = { boot: 280, front: 1400 };

let failed = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};

const out = (await build({ logLevel: 'silent', build: { write: false } })) as RollupOutput | RollupOutput[];
const chunks = (Array.isArray(out) ? out : [out]).flatMap((o) => o.output).filter((c): c is OutputChunk => c.type === 'chunk');
const byFile = new Map(chunks.map((c) => [c.fileName, c]));
const holding = (path: string) => chunks.find((c) => Object.keys(c.modules).some((m) => m.replace(/\\/g, '/').endsWith(path)));

/** A chunk and everything it imports up front, transitively. */
function upFront(c: OutputChunk, seen = new Set<OutputChunk>()): Set<OutputChunk> {
  if (seen.has(c)) return seen;
  seen.add(c);
  for (const f of c.imports) { const d = byFile.get(f); if (d) upFront(d, seen); }
  return seen;
}
const size = (set: Iterable<OutputChunk>) => Math.round([...set].reduce((n, c) => n + Buffer.byteLength(c.code), 0) / KB);

const boot = chunks.find((c) => c.isEntry);
const front = holding('src/client/lobby.ts');
const game = holding('src/client/game/game.ts');
if (!boot || !front || !game) {
  console.log('FAIL could not find the boot, front end or game chunk');
  process.exit(1);
}
const bootSet = upFront(boot), frontSet = upFront(front);
// Boot selects a universe. Count the selected packs and assets along with the
// lobby, even though alternate cities are no longer in the browser entry point.
const bayhaven = holding('src/universes/bayhaven/index.ts');
const assets = holding('src/universes/bayhaven/client.ts');
if (!bayhaven || !assets) throw new Error('Missing Bayhaven pack or browser assets');
for (const c of [boot, bayhaven, assets]) upFront(c, frontSet);
check(!bootSet.has(bayhaven), 'boot waits for city selection before loading Bayhaven');
check(size(bootSet) <= BUDGET.boot, `boot: ${size(bootSet)} KB (budget ${BUDGET.boot})`);
check(size(frontSet) <= BUDGET.front, `Bayhaven front end including boot and city packs: ${size(frontSet)} KB over ${frontSet.size} chunks (budget ${BUDGET.front})`);
check(game !== front && !frontSet.has(game) && !bootSet.has(game), `the game's code is its own chunk, loaded on demand (${game.fileName}, ${Math.round(Buffer.byteLength(game.code) / KB)} KB)`);
const notes = holding('src/client/changelog.ts');
check(!!notes && !frontSet.has(notes), `the patch notes are fetched after the menu, not up front (${notes?.fileName ?? 'missing'})`);
check(!!(front.dynamicImports.includes(game.fileName) || [...frontSet].some((c) => c.dynamicImports.includes(game.fileName))), 'the front end imports the game on demand');
console.log(failed ? `${failed} failed` : 'all ok');
process.exit(failed ? 1 : 0);
