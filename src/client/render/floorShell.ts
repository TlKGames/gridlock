import { facadeGlass, paneYaw } from './facadeGlass';
import { gaps } from '../../shared/world/doors';
import * as THREE from 'three';
import type { Rect } from '../../shared/math';
import type { City } from '../../shared/world/cityTypes';
import type { UpperFloor } from '../../shared/world/floors';
import type { Interior } from '../../shared/world/interiors';
import { FLOOR_H, groundOf, UPPER_WALL_H as WALL_H } from '../../shared/world/levels';
import type { Opening } from './streetWindows';
import { WORLD } from '../../shared/world/worldSpec';
import { Batch, lambert, UNIT } from './instancing';

type Add = (r: Rect, y: number, h: number, color: string) => void;

const CEIL = 0.15;
const GLASS = new THREE.MeshLambertMaterial({ color: WORLD.modern ? '#9fb6c8' : '#b9b29a', transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
// Each solid pane already has an outward and an inward face. Blending
// backfaces too would apply the room transition twice upstairs.
const outerPane = () => { const m = GLASS.clone(); m.side = THREE.FrontSide; return m; };
const OUTER = facadeGlass(outerPane());
const APRON = facadeGlass(outerPane(), true);
export const isPaneMaterial=(m:THREE.Material)=>m===GLASS || m===OUTER || m===APRON;
const SILL = WORLD.modern ? '#d9d9d4' : '#6a4a2e';
const PANE_GEO = UNIT.box();

// Work on the simulation strip until mapping an opening to its actual facade.
// Break each wall into clear runs before centering the bays within each room.
export function upperPlan(fl: UpperFloor) {
  const result = new Map<UpperFloor['walls'][number], Opening[]>();
  const home = fl.use === 'house' || fl.use === 'flats';
  const sill=home ? .87 : fl.use==='storeroom' ? 1.55 : .78;
  const head=2.44;
  const obstacles = [...fl.walls.slice(4), ...fl.props.filter(p => p.h+(p.on??0)>sill)];
  for (const wall of fl.walls.slice(0,4)) {
    const r=wall.rect, horizontal=r.x1-r.x0>r.y1-r.y0;
    const lo=horizontal?r.x0:r.y0, hi=horizontal?r.x1:r.y1;
    const spans:Opening[]=[];
    result.set(wall,spans);
    const stops=obstacles.filter(({rect:q})=>q.x0<r.x1+.16 && q.x1>r.x0-.16 &&
      q.y0<r.y1+.16 && q.y1>r.y0-.16).map(({rect:q})=>horizontal?[q.x0,q.x1]:[q.y0,q.y1]);
    stops.sort((a,b)=>a[0]-b[0]);
    stops.push([hi,hi]);
    let at=lo;
    for(const [left,right] of stops){
      const len=left-at, n=Math.max(1,Math.round(len/(home?3.45:3.1)));
      const pitch=len/n, width=Math.min(home?1.54:2.23,pitch-.84);
      if(width>.79)for(let j=0;j<n;j++){
        const a=at+(j+.5)*pitch-width/2;
        spans.push({rect:horizontal?{...r,x0:a,x1:a+width}:{...r,y0:a,y1:a+width},sill,head});
      }
      at=Math.max(at,right);
    }
  }
  return result;
}

export function windowedShell(_city:City,_i:Interior,fl:UpperFloor,add:Add,group:THREE.Group,
    wall:string,cap:string,shared?:Batch) {
  const base=fl.f*FLOOR_H, panes=shared??upperGlass();
  const plan=upperPlan(fl);
  for(const [w,windows] of plan){
    const r=w.rect, h=r.x1-r.x0>r.y1-r.y0;
    const span=(a:number,b:number)=>h?{...r,x0:a,x1:b}:{...r,y0:a,y1:b};
    let at=h?r.x0:r.y0;
    for(const {rect:q,sill,head} of windows){
      const a=h?q.x0:q.y0,b=h?q.x1:q.y1;
      add(span(at,a),0,WALL_H,wall);
      add(q,0,sill,wall);
      add(q,head,WALL_H-head,wall);
      add(q,sill,.06,SILL);
      add(q,head-.06,.06,SILL);
      for(const u of [a+.035,b-.035,...(b-a>1.8?[(a+b)/2]:[])])
        add(span(u-.035,u+.035),sill,head-sill,'#586169');
      const g=groundOf((q.x0+q.x1)/2,(q.y0+q.y1)/2);
      panes.add(g.x,base+sill,g.y,b-a,head-sill,.014,'#ffffff',
        paneYaw(h,h?q.y0<(fl.rect.y0+fl.rect.y1)/2:q.x0<(fl.rect.x0+fl.rect.x1)/2));
      at=b;
    }
    add(span(at,h?r.x1:r.y1),0,WALL_H,wall);
    add(r,WALL_H,.04,cap);
  }
  if(!shared)panes.buildTile(group);
  return new Set(plan.keys());
}
export const upperGlass=(outside=false)=>new Batch(PANE_GEO,outside?OUTER:GLASS,{cast:false,receive:false});

/** A ground-floor wall that's glazed (Box `glass`: a terminal's onto the apron): a sill, the glass to a
 *  head under the ceiling, mullions every few meters. `add` lays the solid parts. */
export function glazedWall(r: Rect, room: Rect, wallH: number, add: Add, group: THREE.Group, wall: string): void {
  const SILL_H = 0.5, HEAD = 0.35, alongX = r.x1 - r.x0 >= r.y1 - r.y0;
  add(r, 0, SILL_H, wall);
  add(r, wallH - HEAD, HEAD, wall);
  const glass = new THREE.Mesh(PANE_GEO, APRON);
  glass.position.set((r.x0 + r.x1) / 2, SILL_H, (r.y0 + r.y1) / 2);
  glass.scale.set(alongX ? r.x1-r.x0 : r.y1-r.y0, wallH - HEAD - SILL_H, .02);
  glass.rotation.y = paneYaw(alongX, alongX ? r.y0<room.y0 : r.x0<room.x0);
  group.add(glass);
  const [s0, s1] = alongX ? [r.x0, r.x1] : [r.y0, r.y1], n = Math.max(1, Math.round((s1 - s0) / 3));
  for (let k = 0; k <= n; k++) {
    const s = s0 + Math.min(s1 - s0 - 0.08, Math.max(0, ((s1 - s0) * k) / n - 0.04));
    add(alongX ? { ...r, x0: s, x1: s + 0.08 } : { ...r, y0: s, y1: s + 0.08 }, SILL_H, wallH - HEAD - SILL_H, SILL);
  }
}

/** Floor f's ceiling (shown from your eyes only), open over its stairwell. */
export function floorCeiling(fl: UpperFloor, color: string): THREE.Group {
  const group = new THREE.Group(), batch = new Batch(UNIT.box(), lambert(), { cast: false, receive: true });
  const g0 = groundOf(fl.rect.x0, fl.rect.y0), g1 = groundOf(fl.rect.x1, fl.rect.y1);
  const r = { x0: g0.x, y0: g0.y, x1: g1.x, y1: g1.y };
  const s = fl.stairs?.rect, h0 = groundOf(s?.x0 ?? 0, s?.y0 ?? 0), h1 = groundOf(s?.x1 ?? 0, s?.y1 ?? 0);
  const hole = s ? { x0: h0.x, y0: h0.y, x1: h1.x, y1: h1.y } : null;
  const parts = hole ? [{ ...r, y1: hole.y0 }, { ...r, y0: hole.y1 }, { x0: r.x0, x1: hole.x0, y0: hole.y0, y1: hole.y1 }, { x0: hole.x1, x1: r.x1, y0: hole.y0, y1: hole.y1 }] : [r];
  const y = fl.f * FLOOR_H + WALL_H;
  for (const p of parts) if (p.x1 - p.x0 > 0.05 && p.y1 - p.y0 > 0.05) batch.add((p.x0 + p.x1) / 2, y, (p.y0 + p.y1) / 2, p.x1 - p.x0, CEIL, p.y1 - p.y0, color);
  // Lintels close the space over each actual swinging leaf. Keep these
  // in the ceiling pass so the overhead camera sees the doorways.
  const offset=fl.f*FLOOR_H;
  for(const d of gaps(fl.walls)){
    const h=d.ax==='y', across=(d.c0+d.c1)/2, along=(d.s0+d.s1)/2;
    const g=groundOf(h?along:across,h?across:along);
    const w=d.s1-d.s0, depth=d.c1-d.c0;
    batch.add(g.x,offset+2.15,g.y,h?w:depth,WALL_H-2.15,h?depth:w,color);
    batch.add(g.x,offset+2.1,g.y,h?w+.13:depth+.045,.075,h?depth+.045:w+.13,'#796c59');
  }
  // Flush lights at the corridor thresholds, with a second pool of light
  // on the room side. Skip partitions and the stair opening.
  const lights=new Batch(UNIT.box(),new THREE.MeshBasicMaterial(),{cast:false,receive:false});
  for(const d of fl.doors)for(const depth of [0,2.2]){
    const x=d.x+Math.cos(d.angle)*depth, z=d.y+Math.sin(d.angle)*depth;
    if(fl.walls.some(({rect:q})=>x>q.x0-.4&&x<q.x1+.4&&z>q.y0-.4&&z<q.y1+.4))continue;
    const g=groundOf(x,z);
    if(hole&&g.x>hole.x0-.4&&g.x<hole.x1+.4&&z>hole.y0-.4&&z<hole.y1+.4)continue;
    const home=fl.use==='house'||fl.use==='flats';
    batch.add(g.x,y-.055,z,.65,.055,.65,home?'#845f43':'#929d9e');
    lights.add(g.x,y-.062,z,.56,.009,.56,home?'#ffedc2':'#effaff');
  }
  lights.buildTile(group);
  batch.buildTile(group);
  return group;
}
