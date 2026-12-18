// Plots kept for places still to come (packs RESERVES): a prison, a speedway. The road layout claims
// each its cells first (pickReserves, before the airport), whatever their zone: the cells whose
// middles fall inside its size around its point, on the side of the river its point is, and a block
// more on the nearer side while it's still well short of its size. The lot
// builder makes the block one open lot marked with its reserve, ringed by paved roads (roadgen.ts).
// Server and clients both run this: arithmetic only, no randomness.
import {Rng} from '../rng';
import { RESERVES } from '../packs';
import { MAP_H } from './worldSpec';
import type { RoadLine } from './cityTypes';
import type { Run } from './campus';

/** A reserve short of this much of its size, line to line, takes in a block more. */
const GROW = 0.92;

/** Finds each reserve its cells. `taken(i, j)`: the cell is already someone's. A reserve that would
 *  cross a railway's corridor, or overlap one claimed before it, gets none. */
export function pickReserves(xs: RoadLine[], ys: RoadLine[], riverRow: number,
  taken: (i: number, j: number) => boolean, claim: (run: Run, reserve: number) => void, omit:ReadonlySet<string>=new Set(), generated=false, seed?:number): void {
  const nx = xs.length - 1, ny = ys.length - 1;
  const mid = (ls: RoadLine[], k: number) => (ls[k].pos + ls[k + 1].pos) / 2;
  const sites=RESERVES.map((spec,ri)=>({spec,ri}));
  if(generated && riverRow<0)sites.sort((a,b)=>b.spec.size[0]*b.spec.size[1]-a.spec.size[0]*a.spec.size[1]);
  sites.forEach(({spec,ri}) => {
    if (omit.has(spec.id)) return;
    // Keep the racetrack south of the river and the farm buyers north of
    // it even when the channel moves. Slide plots to avoid earlier claims.
    if(generated){
      const south=spec.id==='speedway';
      const rng=new Rng((seed??0)^Math.imul(ri+1,0x729abcd));
      const [tx,ty]=seed===undefined?spec.at:[rng.range(.14,1.36),riverRow<0?rng.range(.1,.9):south?rng.range(.59,.89):rng.range(.09,.36)];
      const [width,height]=spec.size;
      let best:Run|undefined, score=Infinity;
      const last=south||riverRow<0?ny:riverRow;
      for(let j=south?riverRow+1:0;j<last;j++){
        let end=j+1;
        while(end<=ny && ys[end].pos-ys[j].pos<height*(south?1:GROW))end++;
        if(end>last)break;
        for(let i=0;i<nx;i++){
          let right=i+1;
          while(right<=nx && xs[right].pos-xs[i].pos<width*GROW)right++;
          if(right>nx)break;
          const cost=Math.abs((xs[right].pos+xs[i].pos)/2-tx*MAP_H)+Math.abs((ys[end].pos+ys[j].pos)/2-ty*MAP_H);
          // A rural site's perimeter must meet a through road. Otherwise
          // the surrounding merged farm blocks can strand its entire loop.
          if(!xs[i].arterial && !xs[right].arterial && !ys[j].arterial && !ys[end].arterial)continue;
          if(cost>=score)continue;
          let ok=true;
          for(let x=i;x<right && ok;x++){
            if(x>i && (xs[x].rail || xs[x].highway))ok=false;
            for(let y=j;y<end;y++)if(taken(x,y) || (y>j && ys[y].highway))ok=false;
          }
          if(ok){score=cost;best={i0:i,i1:right-1,j0:j,j1:end-1};}
        }
      }
      if(best)claim(best,ri);
      return;
    }
    const cx = spec.at[0] * MAP_H, cy = spec.at[1] * MAP_H;
    const [w, h] = spec.size;
    // Its rows stay on the side of the river its point is.
    const north = riverRow < 0 || cy < ys[riverRow].pos;
    const cols: number[] = [], rows: number[] = [];
    const side = (j: number) => j !== riverRow && (riverRow < 0 || (j < riverRow) === north);
    for (let i = 0; i < nx; i++) if (Math.abs(mid(xs, i) - cx) <= w / 2) cols.push(i);
    for (let j = 0; j < ny; j++) if (side(j) && Math.abs(mid(ys, j) - cy) <= h / 2) rows.push(j);
    // Smaller than a block: the block its point is in.
    if (!cols.length) { const i = xs.findIndex((l, k) => k < nx && xs[k + 1].pos > cx); if (i >= 0) cols.push(i); }
    if (!rows.length) { const j = ys.findIndex((l, k) => k < ny && ys[k + 1].pos > cy); if (j >= 0 && side(j)) rows.push(j); }
    if (!cols.length || !rows.length) return;
    const run: Run = { i0: cols[0], i1: cols[cols.length - 1], j0: rows[0], j1: rows[rows.length - 1] };
    // Still well short of its size: a block more on the side nearer its point, while there is one.
    const grow = (ls: RoadLine[], n: number, c: number, want: number, lo: 'i0' | 'j0', hi: 'i1' | 'j1', ok: (k: number) => boolean) => {
      while (ls[run[hi] + 1].pos - ls[run[lo]].pos < want * GROW) {
        const a = run[lo] - 1, b = run[hi] + 1, okA = a >= 0 && ok(a), okB = b < n && ok(b);
        if (!okA && !okB) break;
        if (okA && (!okB || Math.abs(mid(ls, a) - c) <= Math.abs(mid(ls, b) - c))) run[lo] = a; else run[hi] = b;
      }
    };
    grow(xs, nx, cx, w, 'i0', 'i1', () => true);
    grow(ys, ny, cy, h, 'j0', 'j1', side);
    for (let i = run.i0 + 1; i <= run.i1; i++) if (xs[i].rail) return;
    for (let j = run.j0 + 1; j <= run.j1; j++) if (ys[j].rail) return;
    for (let j = run.j0; j <= run.j1; j++) for (let i = run.i0; i <= run.i1; i++) if (taken(i, j)) return;
    claim(run, ri);
  });
}
