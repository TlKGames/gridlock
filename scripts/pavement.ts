// Headless checks of street level (world/pavement.ts) and the street props a car runs into
// (world/breakables.ts): the land (sidewalks, lots, parks) is at 0 and the road a curb below it,
// crossings and driveways ramp down to the road, a bridge's road climbs onto its deck, the ground's
// mesh (render/streetGround.ts) lies where the height says, the height is quick to ask; a car too
// slow to knock a hydrant over is stopped by it and says so (the client's thunk), one fast enough
// knocks it flat; tire marks lie on road and sidewalk both, cut at the curb (render/groundSpans.ts).
// `npx tsx scripts/pavement.ts [seed]`
import { STREET_PROPS, ZONES } from '../src/shared/packs';
import { Breakables } from '../src/shared/world/breakables';
import { CityMap, generateCity } from '../src/shared/world/city';
import { CROWN } from '../src/shared/world/launchSurfaces';
import { DECK, DROP, KERB_H, pavementEdges, raisedPavements, roadAt, streetLift } from '../src/shared/world/pavement';
import { newBody } from '../src/shared/sim/physics';
import { groundAt, installGroundLift } from '../src/shared/world/terrain';
import { groundSpans } from '../src/client/render/groundSpans';
import { streetGrades } from '../src/shared/world/streetGrades';
import { streetGround } from '../src/client/render/streetGround';

let failed = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

const seed = Number(process.argv[2] ?? 1337);
const city = generateCity(seed);
const map = new CityMap(city);
const grades=streetGrades(map);
// The block edges are in the survey grid. Query the corresponding world
// position on curved streets, as the street mesh does for its vertices.
const lift = (x: number, y: number) => {
  const point=grades.district?.transform(x,y);
  return streetLift(map,point?.x??x,point?.y??y);
};
check(raisedPavements(map), 'this town has curbs');

// Every curb: the sidewalk at 0 just inside it, the road outside a curb's height down.
let runs = 0, land = 0, roadLow = 0, edgeLen = 0, kerbLen = 0, drops = 0, dropLow = 0;
for (const b of city.blocks) for (const e of pavementEdges(map, b)) {
  edgeLen += e.len;
  for (const [from, to] of e.runs) {
    runs++; kerbLen += to - from;
    const a = (from + to) / 2, x = e.ox + e.ux * a, y = e.oy + e.uy * a;
    // A short run between two dropped curbs never comes up to full height.
    if (to - from < 2 || Math.abs(lift(x + e.nx * 0.1, y + e.ny * 0.1)) < 1e-6) land++;
    if (Math.abs(lift(x - e.nx * 0.5, y - e.ny * 0.5) + KERB_H) < 1e-6) roadLow++;
  }
  // A dropped curb: at the road's level at the edge, halfway up half way in, at 0 past DROP.
  for (const [p, q] of e.drops) {
    if (q - p < 1) continue;
    drops++;
    const a = (p + q) / 2, x = e.ox + e.ux * a, y = e.oy + e.uy * a;
    const at = (d: number) => lift(x + e.nx * d, y + e.ny * d);
    if (Math.abs(at(0) + KERB_H) < 1e-6 && at(DROP / 2) < -KERB_H * 0.3 && at(DROP / 2) > -KERB_H * 0.7 && at(DROP + 0.1) === 0) dropLow++;
  }
}
console.log(`  ${runs} curbs, ${kerbLen.toFixed(0)} m of ${edgeLen.toFixed(0)} m of block edge; ${drops} dropped curbs`);
check(runs > 100, 'there are curbs');
check(land === runs, `the sidewalk inside every curb is at 0 (${land}/${runs})`);
check(roadLow === runs, `the road beside every curb is KERB_H down (${roadLow}/${runs})`);
check(drops > 100 && dropLow === drops, `every dropped curb ramps from the road up to the sidewalk (${dropLow}/${drops})`);

// The land stays at 0: every lot's and park's middle; the road's middle a curb down.
let lots = 0, lotsFlat = 0, parks = 0;
for (const l of city.lots) {
  const cx = (l.rect.x0 + l.rect.x1) / 2, cy = (l.rect.y0 + l.rect.y1) / 2;
  lots++; if (lift(cx, cy) === 0) lotsFlat++;
}
for (const b of city.blocks) if (ZONES[b.zone].layout === 'park' && lift((b.rect.x0 + b.rect.x1) / 2, (b.rect.y0 + b.rect.y1) / 2) === 0) parks++;
check(lotsFlat === lots, `every lot's middle is at 0 (${lotsFlat}/${lots})`);
check(parks > 0, `parks are at 0 (${parks})`);
let roads = 0, roadsLow = 0;
for (const s of city.segs) {
  const x = (s.x0 + s.x1) / 2, y = (s.y0 + s.y1) / 2;
  if (s.bridge || !roadAt(map, x, y)) continue;
  roads++; if (Math.abs(lift(x, y) + KERB_H) < 1e-6) roadsLow++;
}
check(roads > 50 && roadsLow === roads, `every street's middle is KERB_H down (${roadsLow}/${roads})`);

// A bridge: its road on the deck over the water, ramping down to the street across the quay.
const r = map.river, br = city.bridges[0];
if (r && br) {
  const x = (br.x0 + br.x1) / 2;
  check(Math.abs(lift(x, (r.y0 + r.y1) / 2) - DECK - CROWN) < 1e-6, 'a bridge\'s road is on its deck');
  check(Math.abs(lift(x, r.y0 - 3.01) + KERB_H) < 0.01 && lift(x, r.y0 - 1.5) > -KERB_H && lift(x, r.y0 - 1.5) < DECK, 'its approach ramps from the street up onto the deck');
} else console.log('  (no bridge in this town)');

// The ground mesh includes both streetLift and surveyed grades. Check each upward face within 2 cm
// (the curb face's 2 cm row where a curb meets a dropped curb at a corner is a little off), but
// under a bridge's deck, where it stays down out of sight.
installGroundLift(lift);
let tris = 0, off = 0;
for (const [i, j] of [[10, 10], [12, 14], [15, 9], [8, 16], [20, 20]]) {
  const geo = streetGround(map, i * 64, j * 64, 64);
  if (!geo) continue;
  const p = geo.getAttribute('position').array, n = geo.getAttribute('normal').array;
  for (let k = 0; k < p.length; k += 9) {
    if (n[k + 1] < 0.9) continue;
    const x = (p[k] + p[k + 3] + p[k + 6]) / 3 + i * 64 + 32, h = (p[k + 1] + p[k + 4] + p[k + 7]) / 3, y = (p[k + 2] + p[k + 5] + p[k + 8]) / 3 + j * 64 + 32;
    if (r && y > r.y0 && y < r.y1) continue;
    tris++; if (Math.abs(h - (streetLift(map,x,y)+grades.surface(x,y))) > 0.02) off++;
  }
}
check(tris > 500 && off === 0, `the ground's mesh lies within 2 cm of the street's height (${tris} faces, ${off} off)`);
installGroundLift(null);

// Asking is quick (everything drawn asks it, every frame).
const t0 = performance.now();
let sum = 0;
for (let k = 0; k < 200000; k++) sum += lift((k * 7.31) % 2000, (k * 3.17) % 2000);
const us = ((performance.now() - t0) / 200000) * 1000;
check(Number.isFinite(sum) && us < 5, `streetLift ${us.toFixed(2)} µs a call`);

// A hydrant: slow, it stops the car and tells us how hard; fast, it's knocked flat.
const props = new Breakables(city);
const hi = props.list.findIndex((p) => STREET_PROPS[p.kind].id === 'hydrant');
check(hi >= 0, 'there are hydrants');
if (hi >= 0) {
  const p = props.list[hi], spec = STREET_PROPS[p.kind];
  const run = (speed: number) => {
    const b = newBody(p.x - 2.2, p.y);
    b.angle = 0; b.vx = speed; b.vy = 0;
    let knocked = false, into = 0;
    for (let t = 0; t < 30 && !knocked; t++) {
      b.x += b.vx / 30;
      props.meet(b, 2.2, 0.9, () => !knocked, () => { knocked = true; }, true, (_i, v) => { into = Math.max(into, v); });
    }
    return { knocked, into };
  };
  const slow = run(spec.knockSpeed * 0.5), fast = run(spec.knockSpeed * 1.5);
  check(!slow.knocked && slow.into > 0.5, `a slow car is stopped by it (into ${slow.into.toFixed(2)} m/s)`);
  check(fast.knocked, 'a fast car knocks it flat');
}

// Tire marks across the curb: up onto the sidewalk and back off it, every piece lies on the ground
// under it (never below its highest point: sunk under the curb; nor 2 cm over its lowest end unless
// it's the step itself), and the pieces join end to end.
installGroundLift(lift);
let crossings = 0, bad = 0;
for (const b of city.blocks) for (const e of pavementEdges(map, b)) for (const [from, to] of e.runs) {
  if (to - from < 3 || crossings >= 300) continue;
  const a = (from + to) / 2, x = e.ox + e.ux * a, y = e.oy + e.uy * a;
  for (const [sx, sy, tx, ty] of [[x - e.nx * 0.2, y - e.ny * 0.2, x + e.nx * 0.15, y + e.ny * 0.15],
    [x + e.nx * 0.15, y + e.ny * 0.15, x - e.nx * 0.2, y - e.ny * 0.2]]) {
    crossings++;
    const ps = groundSpans(sx, sy, tx, ty);
    let jx = sx, jy = sy;
    for (const s of ps) {
      if (Math.hypot(s.x0 - jx, s.y0 - jy) > 1e-9) bad++;
      jx = s.x1; jy = s.y1;
      const lo = Math.min(groundAt(s.x0, s.y0), groundAt(s.x1, s.y1)), top = Math.max(groundAt(s.x0, s.y0), groundAt(s.x1, s.y1), groundAt((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2));
      if (s.z < top - 1e-6 || (s.z - lo > 0.02 && Math.hypot(s.x1 - s.x0, s.y1 - s.y0) > 0.11)) bad++;
    }
    if (Math.hypot(jx - tx, jy - ty) > 1e-9 || ps.length < 2) bad++;
  }
}
// And along a dropped curb's ramp, 30 cm in, from the curb's run down onto the crossing.
let ramps = 0;
for (const b of city.blocks) for (const e of pavementEdges(map, b)) e.runs.forEach(([from, to], k) => {
  if (to - from < 3 || ramps >= 300 || e.hold[k][1]) return;
  ramps++;
  const at = (a: number) => [e.ox + e.ux * a + e.nx * 0.3, e.oy + e.uy * a + e.ny * 0.3];
  const [sx, sy] = at(to - 1.1), [tx, ty] = at(to + 0.15);
  for (const s of groundSpans(sx, sy, tx, ty)) {
    const top = Math.max(groundAt(s.x0, s.y0), groundAt(s.x1, s.y1));
    if (s.z < top - 1e-6 || s.z - Math.min(groundAt(s.x0, s.y0), groundAt(s.x1, s.y1)) > 0.03) bad++;
  }
});
installGroundLift(null);
check(ramps > 0 && bad === 0, `tire marks down a dropped curb's ramp follow it (${ramps} ramps, ${bad} bad)`);
check(crossings > 0 && bad === 0, `tire marks across the curb lie on road and sidewalk (${crossings} crossings, ${bad} bad)`);
check(groundSpans(0, 0, 0.3, 0).length === 1, 'a mark on level ground is one piece');

console.log(failed ? `${failed} FAILED` : 'all ok');
process.exit(failed ? 1 : 0);
