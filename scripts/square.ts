// Town squares (world/squares.ts, squareLayout.ts): one per SquareSpec where its district has room,
// a whole block ringed by streets; its walks clear (nothing solid, no tree, no bench on them), its
// benches seatable, its monument, features and clock solid and inside the green, nothing out in the
// streets; lots across its streets marked as facing it, their buildings fronting its street.
// `npx tsx scripts/square.ts [seed...]`
import assert from 'node:assert/strict';
import { RULES, SQUARES } from '../src/shared/packs';
import { CityMap, generateCity } from '../src/shared/world/city';
import { DIR_VEC, type Dir, SIDEWALK_W } from '../src/shared/world/cityTypes';
import { parkPlan } from '../src/shared/world/parkLayout';
import { outdoorSeatsNear } from '../src/shared/world/seats';

if (!SQUARES.length) { console.log('No squares in this universe: skipped.'); process.exit(0); }
const seeds = process.argv.length > 2 ? process.argv.slice(2).map(Number) : [...new Set([RULES.citySeed, 1337, 1345, 1386, 1428, 4242])];
for (const seed of seeds) {
  const c = generateCity(seed), map = new CityMap(c);
  const lots = c.lots.filter((l) => l.square !== undefined);
  assert(lots.length >= 1, `seed ${seed}: a square at least`);
  for (const lot of lots) {
    const spec = SQUARES[lot.square!], plan = parkPlan(lot)!, r = lot.rect, block = c.blocks[lot.block];
    const tag = `seed ${seed} ${spec.name}`;
    assert.equal(lot.name, spec.name);
    assert.equal(block.lots.length, 1, `${tag}: the whole block`);
    // Ringed by streets: road just past the sidewalk on all four sides.
    const b = block.rect, mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2;
    for (const [x, y] of [[mx, b.y0 - 2], [mx, b.y1 + 2], [b.x0 - 2, my], [b.x1 + 2, my]]) assert(map.onRoad(x, y), `${tag}: a street along every side`);
    // Everything inside the green.
    const inside = (x: number, y: number, m = 0) => x >= r.x0 - m && x <= r.x1 + m && y >= r.y0 - m && y <= r.y1 + m;
    for (const p of plan.pieces) assert(inside(p.x, p.y), `${tag}: ${p.kind} inside the green`);
    const kinds = new Set(plan.pieces.map((p) => p.kind));
    assert(kinds.has(spec.monument), `${tag}: its ${spec.monument}`);
    for (const f of spec.features) assert(kinds.has(f), `${tag}: its ${f}`);
    if (spec.clock) assert(kinds.has('clock'), `${tag}: its clock`);
    // Solid where they should be: the monument, the features and the clock stop you.
    const solid = c.obstacles.filter((o) => o.kind === 'fountain' && inside((o.rect.x0 + o.rect.x1) / 2, (o.rect.y0 + o.rect.y1) / 2));
    assert.equal(solid.length, plan.solids!.length, `${tag}: monument, features and clock are solid`);
    for (const o of solid) assert(inside(o.rect.x0, o.rect.y0) && inside(o.rect.x1, o.rect.y1), `${tag}: nothing solid out in the street`);
    // The walks clear: past the plazas, nothing solid, no tree trunk, no bench, lamp or trash can on them.
    const trees = c.trees.filter((t) => inside(t.x, t.y));
    // Tree capacity depends on the space left between walks, furniture and plazas.
    assert(trees.length > 0 && plan.trees!.every(p => trees.some(t => t.x === p.x && t.y === p.y)), `${tag}: planned trees on the lawns`);
    for (const [x, y] of [[mx, r.y0], [mx, r.y1], [r.x0, my], [r.x1, my]]) {
      assert(plan.walks!.some(w => (w.x0 === x && w.y0 === y) || (w.x1 === x && w.y1 === y)), `${tag}: walk to each street`);
      assert(!map.isWater(x, y), `${tag}: dry entrance`);
    }
    for (const t of trees) assert(inside(t.x, t.y, -1), `${tag}: trees in from the street`);
    for (const w of plan.walks!) {
      const len = Math.hypot(w.x1 - w.x0, w.y1 - w.y0);
      for (let d = 0; d <= len; d += 0.5) {
        const x = w.x0 + ((w.x1 - w.x0) * d) / len, y = w.y0 + ((w.y1 - w.y0) * d) / len;
        if (plan.rounds!.some((q) => Math.hypot(q.x - x, q.y - y) < q.r + 0.5)) continue;
        assert(!solid.some((o) => x > o.rect.x0 && x < o.rect.x1 && y > o.rect.y0 && y < o.rect.y1), `${tag}: nothing solid on a walk at ${x.toFixed(1)},${y.toFixed(1)}`);
        assert(!trees.some((t) => Math.hypot(t.x - x, t.y - y) < w.half + 1), `${tag}: no tree on a walk at ${x.toFixed(1)},${y.toFixed(1)}`);
        for (const p of plan.pieces) {
          if (p.kind === 'clock') continue;
          assert(Math.hypot(p.x - x, p.y - y) > w.half - 0.05 || plan.rounds!.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < q.r), `${tag}: ${p.kind} on a walk at ${p.x.toFixed(1)},${p.y.toFixed(1)}`);
        }
      }
    }
    // Benches seatable: two seats each, off anything solid.
    const benches = plan.pieces.filter((p) => p.kind === 'bench');
    assert(benches.length >= 16, `${tag}: benches (${benches.length})`);
    for (const p of benches) {
      const seats = outdoorSeatsNear(c, p.x, p.y, 1.2);
      assert(seats.length >= 2, `${tag}: a bench you can sit on at ${p.x.toFixed(1)},${p.y.toFixed(1)}`);
      for (const s of seats) assert(!solid.some((o) => s.x > o.rect.x0 && s.x < o.rect.x1 && s.y > o.rect.y0 && s.y < o.rect.y1), `${tag}: a seat inside something solid`);
    }
    // The lots across its streets face it.
    const facing = c.lots.filter((l) => l.facesSquare === lot.square);
    // The number varies with lot widths. Project each street frontage onto the square
    // and compare the actual lot IDs, including narrow blocks with just three fronts.
    const expected = c.lots.filter(l => {
      if (l.front < 0 || l.alley || l.square !== undefined || l.block === lot.block) return false;
      const [dx, dy] = DIR_VEC[l.front];
      const front = l.rect;
      const width = dx ? front.y1 - front.y0 : front.x1 - front.x0;
      const span = dx ? b.y1 - b.y0 : b.x1 - b.x0;
      const x = (front.x0 + front.x1) / 2 - mx, y = (front.y0 + front.y1) / 2 - my;
      const gap = -x * dx - y * dy - (dx ? front.x1 - front.x0 + b.x1 - b.x0 : front.y1 - front.y0 + b.y1 - b.y0) / 2;
      const overlap = (width + span) / 2 - Math.abs(x * dy - y * dx);
      return gap >= 0 && gap <= 34 && overlap > Math.min(4, width / 2);
    });
    // A neighbouring block can have only side or rear edges along this street.
    assert.deepEqual(facing.map(l => l.id), expected.map(l => l.id), `${tag}: street frontage`);
    console.log(`${tag}: ${Math.round(r.x1 - r.x0)}×${Math.round(r.y1 - r.y0)} m, ${benches.length} benches, ${trees.length} trees, ${facing.length} lots facing it`);
  }
  // The buildings facing a square front its street (citystats.ts checks the whole city).
  const fronts = (b: (typeof c.buildings)[number]) => {
    const l = c.lots[b.lot], r = l.rect;
    if (l.front === -1) return true;
    const [dx, dy] = DIR_VEC[l.front as Dir];
    const x = dx > 0 ? r.x1 : dx < 0 ? r.x0 : (r.x0 + r.x1) / 2, y = dy > 0 ? r.y1 : dy < 0 ? r.y0 : (r.y0 + r.y1) / 2;
    return [1, SIDEWALK_W + 1.5].some((d) => map.onRoad(x + dx * d, y + dy * d));
  };
  assert(c.buildings.filter((b) => c.lots[b.lot].facesSquare !== undefined).every(fronts), `seed ${seed}: the buildings facing a square front its street`);
}
console.log('Town squares passed.');
