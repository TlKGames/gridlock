import { valleyBridges } from '../../shared/world/watershed';
import { drawValley } from './valley';
import {frontier} from './frontier';
import {shelf,fall} from '../../shared/world/riverIslands';
import { rainIndex } from './rainCover';
import {FloodWater} from './floodWater';
import { MarinaView } from './marinas';
import { Submerged } from './submerged';
import {channelOf} from '../../shared/world/shoreContours';
import {reliefOf} from '../../shared/world/districtRelief';
import {seaHeight,tidal} from '../../shared/world/coastHeight';
import {shoreWorks} from './shoreWorks';
// Regional waterways with shared lighting and wave shaders, plus bridge decks over the river.
import * as THREE from 'three';
import { SEASON_GLSL, seasonUniforms } from './seasonLook';
import { trackUniforms } from './snowTrackLook';
import { BridgeFade } from './bridgeFade';
import { WaterSurface } from './waterSurface';
import type { CityMap } from '../../shared/world/city';
import { waterfrontRails, RAIL_HEIGHT } from '../../shared/world/waterfront';
import { dockFittings, quayRails } from './quayModels';
import { LANE_W } from '../../shared/world/cityTypes';
import { CROWN, bridgeRise } from '../../shared/world/launchSurfaces';
import { WORLD, MAP_H, MAP_W } from '../../shared/world/worldSpec';
import { Batch, lambert, UNIT } from './instancing';
import { addBasins, basinClock } from './basinWater';
import { Beaches } from './beaches';
import { type Inland, type WaterKind } from '../../shared/world/waterways';
import { coastalWater, WATER_Y } from './coastalWater';

// Reuse the cutaway's world position so the deck samples the same street and tire
// textures as its approaches. Limit the effect to the pavement and raised paint.
function bridgeMaterial(fade: BridgeFade): THREE.Material {
  const mat = fade.material(lambert());
  if (!WORLD.modern) return mat;
  const compile = mat.onBeforeCompile.bind(mat);
  const key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, renderer) => {
    compile(sh, renderer);
    seasonUniforms(sh);
    trackUniforms(sh);
    sh.vertexShader = 'varying float vFlatDeckY;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vFlatDeckY = instanceMatrix[3].y + position.y * instanceMatrix[1].y - abs(instanceMatrix[2].y) * 0.5;
    `);
    sh.fragmentShader = 'varying float vFlatDeckY;\n' + sh.fragmentShader
      .replace('#include <common>', `#include <common>
        #define SNOW_TRACKS
        ${SEASON_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (uSnowCover > 0.0 && vFlatDeckY >= 0.099 && vFlatDeckY <= 0.111) {
          diffuseColor.rgb = snowGround(diffuseColor.rgb, vCutawayPosition.xz, 0.0);
        }`);
  };
  mat.customProgramCacheKey = () => key + '|bridge-snow';
  return mat;
}

export class Water {
  readonly fade: BridgeFade;
  private marinas:MarinaView[];
  private bed?:Submerged;
  private runoff?:FloodWater;
  private surface: WaterSurface;
  private moving:THREE.Mesh[]=[];
  private beach:Beaches;
  private moveRoad:(dx:number,dy:number)=>void;


  constructor(scene: THREE.Scene, private map: CityMap) {
    this.moveRoad=frontier(scene,map.city);
    const field=reliefOf(map.city);
    this.fade = new BridgeFade([...valleyBridges(map.city).map(s=>({
      x0:Math.min(s.x0,s.x1)-7,y0:Math.min(s.y0,s.y1)-7,x1:Math.max(s.x0,s.x1)+7,y1:Math.max(s.y0,s.y1)+7
    })),...map.city.bridges.map(b=>{
      const bow=field?.bridgeAt((b.x0+b.x1)/2)?.bow??0;
      return {...b,x0:b.x0+Math.min(0,bow),x1:b.x1+Math.max(0,bow)};
    })]);
    this.marinas=map.marinas.map(m=>new MarinaView(scene,m));
    for(const view of this.marinas)view.update(seaHeight(map.city));
    this.beach=new Beaches(scene,map.city);
    if(tidal(map.city))shoreWorks(scene,map);
    addBasins(scene,map.city);
    if(map.city.landscape&&tidal(map.city)){
      this.bed=new Submerged(scene,map);
      this.runoff=new FloodWater(scene,map);
    }
    this.surface=new WaterSurface(map);
    const materials=new Map<WaterKind,THREE.MeshStandardMaterial>();
    const surface=(geometry:THREE.BufferGeometry,kind:WaterKind='ocean',a?:Inland)=>{
      let material=a?undefined:materials.get(kind);
      if(!material){
        material=this.surface.material(kind,a);
        if(!a)materials.set(kind,material);
      }
      const m = new THREE.Mesh(geometry, material);
      if((kind==='ocean'||kind==='river')&&tidal(map.city)){
        this.moving.push(m);m.position.y=seaHeight(map.city);
      }
      m.renderOrder = -3;
      m.receiveShadow = true;
      scene.add(m);
    };
    const plane = (x0: number, y0: number, x1: number, y1: number,kind:WaterKind='pond') => {
      surface(new THREE.PlaneGeometry(x1 - x0, y1 - y0, Math.ceil((x1-x0)/4),Math.ceil((y1-y0)/4)).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, WATER_Y, (y0 + y1) / 2),kind);
    };
    const far = Math.max(MAP_W,MAP_H)+3000, { lo, hiX, hiY } = map.shore;
    if (map.city.edge === 'sea') {
      const beaches = map.city.beaches ?? [];
      surface(coastalWater('n', -far, far, lo, -far, beaches));
      surface(coastalWater('s', -far, far, hiY, far, beaches));
      surface(coastalWater('w', lo, hiY, lo, -far, beaches));
      surface(coastalWater('e', lo, hiY, hiX, far, beaches));
    }
    if(map.city.geography?.valley)surface(drawValley(scene,map,this.fade),'river');
    const r = map.river;
    if (r) {
      const channel=channelOf(map),height=r.y1-r.y0;
      const geo=new THREE.PlaneGeometry(hiX-lo,height,channel.count,Math.ceil(height/3))
        .rotateX(-Math.PI/2).translate((lo+hiX)/2,WATER_Y,(r.y0+r.y1)/2);
      const pos=geo.attributes.position,banks=new Float32Array(3*pos.count);
      const shift=(x:number)=>(channel.scale(x,true)-channel.scale(x,false))*.5;
      for(let i=0;i<pos.count;i++){
        const x=pos.getX(i);
        banks.set([channel.scale(x,true),channel.scale(x,false),(shift(x+4)-shift(x-4))/8],3*i);
      }
      geo.setAttribute('banks',new THREE.BufferAttribute(banks,3));
      surface(geo,'river');
      for(const a of map.city.islands??[]){
        // Elliptical rings follow the bank profile down below low tide.
        const land=new THREE.RingGeometry(0,1,96,3).rotateX(-Math.PI/2);
        const p=land.attributes.position, colors=[];
        for(let i=0;i<p.count;i++){
          const ring=Math.floor(i/97), radius=[0,shelf-.04,shelf,1][ring];
          const scale=ring?radius*3/ring:0;
          p.setXYZ(i,a.x+p.getX(i)*a.rx*scale,Math.min(0,(shelf-radius)*fall),a.y+p.getZ(i)*a.ry*scale);
          colors.push(...new THREE.Color([0x708648,0x89915b,0xd1bf8a,0x917e59][ring]).toArray());
        }
        land.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
        land.computeVertexNormals();
        const island=new THREE.Mesh(land,new THREE.MeshLambertMaterial({vertexColors:true}));
        island.receiveShadow=true;
        scene.add(island);
      }
    }
    for(const a of map.city.inland??[]) {
      const shape=new THREE.Shape(a.outline.map(p=>new THREE.Vector2(p.x,-p.y)));
      surface(new THREE.ShapeGeometry(shape).rotateX(-Math.PI/2).translate(0,WATER_Y,0),a.kind,a);
    }
    for (const p of map.city.ponds) plane(p.x0, p.y0, p.x1, p.y1);
    const timber = new Batch(UNIT.box(), lambert());
    // Piles and bollards from Blender (quayModels.ts); timber posts if they didn't load.
    const fitted = dockFittings(scene, map.docks, (x, y) => map.isWater(x, y));
    for (const d of map.docks) {
      const w = d.x1 - d.x0, h = d.y1 - d.y0, cx = (d.x0 + d.x1) / 2, cy = (d.y0 + d.y1) / 2;
      const horizontal = w > h, count = Math.round(Math.max(w, h) / 0.35);
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count;
        timber.add(horizontal ? d.x0 + t * w : cx, 0.05, horizontal ? cy : d.y0 + t * h,
          horizontal ? w / count - 0.02 : w, 0.12, horizontal ? h : h / count - 0.02, ['#967552', '#886a4c', '#907153'][i % 3]);
      }
      if (!fitted) for (const x of [d.x0 + 0.18, d.x1 - 0.18]) for (const y of [d.y0 + 0.18, d.y1 - 0.18])
        timber.add(x, 0, y, 0.24, 0.4, 0.24, '#584431');
    }
    timber.build(scene);
    const runs = waterfrontRails(map.city, map.shore, [...map.docks,...map.marinaGaps]);
    // The railing from Blender (quayModels.ts); a concrete parapet if it didn't load.
    const rails = new Batch(UNIT.box(), lambert());
    if (!quayRails(scene, runs)) for (const wall of runs) {
      const w = wall.x1 - wall.x0, l = wall.y1 - wall.y0;
      const x = (wall.x0 + wall.x1) / 2, y = (wall.y0 + wall.y1) / 2;
      // Concrete parapet with a lighter cap, like the rails of the road bridges.
      rails.add(x, 0, y, w, RAIL_HEIGHT - 0.12, l, '#969596');
      rails.add(x, RAIL_HEIGHT - 0.12, y, w, 0.12, l, '#b8b5ac');
    }
    rails.build(scene);
    if (r) this.bridges(scene, map, r);
    // A hand-made map's rivers and ponds: its own polygons (y flipped so the face turns up).
    for (const w of map.city.authored?.water ?? []) {
      const shape = new THREE.Shape(w.map((p) => new THREE.Vector2(p.x, -p.y)));
      surface(new THREE.ShapeGeometry(shape).rotateX(-Math.PI/2).translate(0,WATER_Y,0),'pond');
    }
    if (map.city.authored) this.turnedBridges(scene, map);
  }

  /** A hand-made map's bridges (roads at any angle over its water): a deck just over the water in
   *  the road's color (its parapets are solid obstacles: world/authored.ts). */
  private turnedBridges(scene: THREE.Scene, map: CityMap): void {
    const deckCol = { paved: '#3d3f42', brick: '#7a4636', dirt: '#8f7656' } as const;
    for (const s of map.city.segs) {
      if (!s.bridge) continue;
      const len = Math.hypot(s.x1 - s.x0, s.y1 - s.y0), rot = Math.atan2(-(s.uy ?? 0), s.ux ?? 1);
      const g = new THREE.Group();
      g.position.set((s.x0 + s.x1) / 2, 0, (s.y0 + s.y1) / 2);
      g.rotation.y = rot;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(len, 0.06, s.width), new THREE.MeshLambertMaterial({ color: deckCol[s.surface ?? 'paved'] }));
      deck.position.y = 0.04;
      deck.receiveShadow = true;
      g.add(deck);
      scene.add(g);
    }
  }

  private bridges(scene: THREE.Scene, map: CityMap, r: { y0: number; y1: number }): void {
    const roofs = rainIndex(scene).replace('bridges');
    const deck = new Batch(UNIT.box(), bridgeMaterial(this.fade));
    // Roads and water are practically level in the simulation. Keep the water and boats'
    // color, then restore water-surface depth under each deck before drawing road traffic.
    const channel = new Batch(UNIT.box(), new THREE.MeshBasicMaterial({
      colorWrite: false, depthFunc: THREE.AlwaysDepth,
    }), { cast: false, receive: false });
    for (const b of map.city.bridges) {
      const w = b.x1 - b.x0, len = b.y1 - b.y0, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
      const curve=reliefOf(map.city)?.bridgeAt(cx);
      // Match the crest and lateral offsets of the road deck, including curved spans.
      const step = curve?.step ?? len / 2;
      for (let i = 1; i < (curve?.offsets.length ?? 3); i++) {
        const y0 = b.y0 + (i - 1) * step, a = curve?.offsets[i - 1] ?? 0, z = curve?.offsets[i] ?? 0;
        const h = bridgeRise(b, y0);
        roofs.add({ x0: b.x0 + a, x1: b.x1 + a, y0, y1: y0 + step },
          .1 + h, 0, (bridgeRise(b, y0 + step) - h) / step, (z - a) / step);
      }
      if(!curve)channel.add(cx, .02, cy, w + 0.8, 0.01, len, '#ffffff');
      else for(let i=1;i<curve.offsets.length;i++){
        const a=curve.offsets[i-1],z=curve.offsets[i];
        channel.add(cx+(a+z)/2,.02,b.y0+(i-.5)*curve.step,w+.8,.01,curve.step,'#ffffff',0,0,z-a);
      }
      if (!WORLD.modern) { timberBridge(deck, cx, cy, w, len, r); continue; }
      // Split every layer at the same crest, including paint and parapets.
      const span = (x: number, base: number, width: number, h: number, color: string) => {
        if(curve){
          for(let i=1;i<curve.offsets.length;i++){
            const a=curve.offsets[i-1],z=curve.offsets[i],y=b.y0+(i-.5)*curve.step;
            const h0=bridgeRise(b,y-curve.step/2),h1=bridgeRise(b,y+curve.step/2);
            deck.add(x+(a+z)/2,base+(h0+h1)/2,y,width,h,curve.step,color,0,h1-h0,z-a);
          }
          return;
        }
        for (const side of [-1,1]) deck.add(x, base+CROWN/2, cy+side*len/4, width, h, len/2, color, 0, -side*CROWN);
      };
      span(cx, -1.4, w + 0.6, 1.44, '#5d5f62');
      span(cx, 0.08, w, 0.02, '#3a3d42');
      // Lane markings on the deck.
      span(cx - 0.2, 0.1, 0.15, 0.01, '#e2b93b');
      span(cx + 0.2, 0.1, 0.15, 0.01, '#e2b93b');
      span(cx - LANE_W, 0.1, 0.12, 0.01, '#d8d6cf');
      span(cx + LANE_W, 0.1, 0.12, 0.01, '#d8d6cf');
      // Railings and posts.
      for (const side of [-1, 1]) {
        const x = cx + side * (w / 2 + 0.15);
        span(x, 0, 0.3, 1.0, '#9a978e');
        span(x, 1.0, 0.4, 0.12, '#b8b5ac');
      }
      // Piers in the river.
      for (let y = r.y0 + 12; y < r.y1 - 6; y += 22) deck.add(cx+(curve?.offset(y)??0), -4, y, w * 0.6, 4 + bridgeRise(b,y), 3, '#6d6b66');
    }
    for (const mesh of channel.build(scene)) {
      mesh.renderOrder=-1;
      if(tidal(map.city)){this.moving.push(mesh);mesh.position.y=seaHeight(map.city);}
    }
    deck.build(scene);
  }

  scrollSea(dx:number,dy:number) {
    this.moveRoad(dx,dy);
    this.surface.scroll.value.set(dx,dy);
  }
  update(dt:number,rain=0,storm=0,camera?:THREE.Vector3):void {
    this.runoff?.update(dt);
    if(camera)this.bed?.update(dt,camera);
    const z=seaHeight(this.map.city);
    for(const mesh of this.moving)mesh.position.y=z;
    for(const view of this.marinas)view.update(z);
    this.beach.level.value=z;
    this.surface.update(dt,rain,storm);
    basinClock.value+=dt;
  }
}

/** A trestle bridge before concrete: a plank deck (boards across it) on timber stringers, a rail of
 *  posts and a top rail each side, and pile bents standing in the river. */
function timberBridge(deck: Batch, cx: number, cy: number, w: number, len: number, r: { y0: number; y1: number }): void {
  deck.add(cx, -0.9, cy, w + 0.4, 1.0, len, '#4a3624');
  deck.add(cx, 0.06, cy, w, 0.05, len, '#7a5a3a');
  for (let y = cy - len / 2 + 0.2; y < cy + len / 2; y += 1.1) deck.add(cx, 0.1, y, w, 0.02, 0.08, '#4e3a26');
  for (const side of [-1, 1]) {
    const x = cx + side * (w / 2 + 0.1);
    for (let y = cy - len / 2 + 0.5; y < cy + len / 2; y += 2.4) deck.add(x, 0, y, 0.18, 1.1, 0.18, '#5a4026');
    deck.add(x, 1.0, cy, 0.14, 0.12, len, '#6a4a2e');
  }
  for (let y = r.y0 + 8; y < r.y1 - 4; y += 9) {
    for (let k = -1; k <= 1; k++) deck.add(cx + k * w * 0.35, -4, y, 0.4, 4, 0.4, '#3e2c1a');
    deck.add(cx, -1.2, y, w, 0.3, 0.4, '#3e2c1a');
  }
}
