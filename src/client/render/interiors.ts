import { stairDivider } from '../../shared/world/stairs';
import { streetWindows,hasStreetShell } from './streetWindows';
import {reliefOf} from '../../shared/world/districtRelief';
// Ground-floor cutaways. The interior perimeter shares the exterior footprint:
// the street can also see a room through its open entrance.
import { markBuilding } from './buildingPicking';
import * as THREE from 'three';
import type { City } from '../../shared/world/cityTypes';
import type { Interior, PropKind } from '../../shared/world/interiors';
import { DOOR_EYE, DOOR_EYE_PLAIN, DOOR_TOP_PLAIN, NEAR, roomsNear } from '../roomIndex';
import { furnitureParts, shaded } from './furniture';
import { dressRoom } from './interiorDressing';
import { stockRoom } from './fixtureStock';
import { floorDecals, roomZones } from './floorZones';
import { ClubLights } from './clubLights';
import { workFloor } from './workFloors';
import { CAP_SHADE, floorSlab, lightPools } from './interiorKit';
import { paneNight, STREET_GLASS } from './facadeGlass';
import { eyeCamera, onEyeLevel } from './eyeLevel';
import { RoomFill, roomCeiling } from './roomCeiling';
import { wallDecor } from './wallDecor';
import { wallFinish } from './wallFinish';
import { lowerOf, surfaceOf, tintOf, wallMaterial } from './wallSurface';
import { FLOOR_H, UPPER_WALL_H, groundOf } from '../../shared/world/levels';
import { INTERIOR_PLANS } from '../../shared/packs';
import { WORLD } from '../../shared/world/worldSpec';
import { setHidden,streetRoom } from './hideable';
import { setCut } from './groundsCutaway';
import { Batch, lambert, UNIT } from './instancing';
import type { ParticleLayer } from './particles';
import { StairShade } from './stairShade';
import { StairSigns } from './stairSigns';
import { holed, StairFlights } from './stairFlights';
import { floorCeiling, glazedWall, windowedShell, upperGlass, isPaneMaterial } from './floorShell';

const MODERN_FLOOR: Record<Interior['layout'], string> = {
  shop: '#d9d4c7', kiosk: '#d6d2c6', showroom: '#e4e6e8', diner: '#e3d7c0', club: '#2b2531', saloon: '#6a4a30', warehouse: '#8f8d86', bank: '#cfc6b4', precinct: '#a9aeb3',
  tower: '#bfc3c6', apartments: '#b89a78', casino: '#5a1a24', barroom: '#5e4632', arcade: '#1a1630',
  home: '#a8835e', flats: '#b3a28c', office: '#9aa1a8', workshop: '#86847d', hospital: '#dfe4e2', terminal: '#c4c2bc', barn: '#7a6448', stalls: '#7a6448',
  cells: '#9a9890', mess: '#b9b4a6', sale: '#8a8378', plant: '#a8aaa6', orphanage: '#8f7254',
};
const MODERN_WALL: Record<Interior['layout'], string> = {
  shop: '#ece8df', kiosk: '#ece8df', showroom: '#f2f3f4', diner: '#efe4d2', club: '#3d3346', saloon: '#7a4a2e', warehouse: '#b8b5ad', bank: '#e9e2d2', precinct: '#d8dbdd',
  tower: '#e6e8ea', apartments: '#ebe3d6', casino: '#d6c49a', barroom: '#6b2e2a', arcade: '#1c1a2a',
  home: '#e8dcc8', flats: '#e2ddd2', office: '#e4e6e8', workshop: '#aeaaa0', hospital: '#cfe0dc', terminal: '#e6e7e6', barn: '#8a4a3a', stalls: '#8a4a3a',
  cells: '#d9d2bc', mess: '#d8d4c4', sale: '#b9a27c', plant: '#e4e6e4', orphanage: '#c9b99a',
};
const MODERN_PROP: Record<PropKind, string> = {
  dockTruck: '#243147', dockVan: '#243147',
  counter: '#6e5136', shelf: '#b9bdc2', table: '#7a5a3a', booth: '#a63a3a', bar: '#4a2a1a',
  rack: '#a9773d', desk: '#5f6368', stool: '#2a2a2a', dance: '#7a3aa0', bench: '#7a5a3a', bars: '#4a4e54', gallery: '#8f8a80',
  lift: '#8d949b', stairs: '#6d6a64', bed: '#d9d2c4', piano: '#1e1a18', slots: '#c9a227',
  stage: '#2a2a30', pole: '#dfe3e8', seat: '#3a2a2a', couch: '#4a3a44', pool: '#1f4d6b', dartboard: '#2a1c14', shuffleboard: '#c99a5e', jukebox: '#3a2216', keno: '#1a2a4a',
  fridge: '#2a2d31', stove: '#3a3c40', prep: '#a9afb5', dj: '#1c1c22', curtain: '#9cc7c2', workbench: '#8a6a44',
  cabinet: '#15161c', scoreboard: '#101218',
  departures: '#15181d', belt: '#3a3d42', arch: '#c9ced4', barrier: '#9fc4d4', luggage: '#2a3240',
  // Stairwells (world/stairs.ts): pale treads going up, dark ones going down, a steel rail between,
  // a bright nosing on every tread so the flights read from above.
  step: '#9c968b', stepDown: '#3a3733', rail: '#5d6166', nosing: '#f1ede4', nosingDown: '#77726a',
};
// An older era (WORLD.modern off): plank floors, whitewashed or board walls, wooden fittings; the
// saloon's dance floor is boards too, the hotel's booths are wooden settles.
const OLD_FLOOR: Record<Interior['layout'], string> = {
  shop: '#8a6a48', kiosk: '#8a6a48', showroom: '#8a6a48', diner: '#7e5e40', club: '#6a4a30', saloon: '#6a4a30', warehouse: '#7a6448', bank: '#7a5a3e', precinct: '#7a6448',
  tower: '#8a6a48', apartments: '#8a6a48', casino: '#6a3a2a', barroom: '#6a4a30',
  home: '#7e5e40', flats: '#8a6a48', office: '#8a6a48', workshop: '#7a6448', hospital: '#8a6a48', terminal: '#8a6a48', barn: '#7a6448', stalls: '#7a6448',
  cells: '#9a9890', mess: '#b9b4a6', sale: '#8a8378', plant: '#a8aaa6', orphanage: '#7e5e40',
};
const OLD_WALL: Record<Interior['layout'], string> = {
  shop: '#d8ccb0', kiosk: '#d8ccb0', showroom: '#d8ccb0', diner: '#d2c2a0', club: '#8a5a3a', saloon: '#8a5a3a', warehouse: '#9a7a56', bank: '#cfc2a2', precinct: '#c8b898',
  tower: '#d8ccb0', apartments: '#d8ccb0', casino: '#8a5a3a', barroom: '#8a5a3a',
  home: '#d2c2a0', flats: '#d8ccb0', office: '#d8ccb0', workshop: '#9a7a56', hospital: '#e0d8c4', terminal: '#d8ccb0', barn: '#8a4a3a', stalls: '#8a4a3a',
  cells: '#d9d2bc', mess: '#d8d4c4', sale: '#b9a27c', plant: '#e4e6e4', orphanage: '#c9b99a',
};
const OLD_PROP: Record<PropKind, string> = {
  dockTruck: '#243147', dockVan: '#243147',
  counter: '#5a3a22', shelf: '#7a5a3a', table: '#6a4a2e', booth: '#5a3e26', bar: '#4a2a16',
  rack: '#8a6a40', desk: '#5a3e26', stool: '#3e2a1a', dance: '#9a7650', bench: '#6a4a2e', bars: '#3a3836', gallery: '#7a7468',
  lift: '#6a4a2e', stairs: '#6a4a2e', bed: '#cfc2a2', piano: '#2a1c14', slots: '#8a6a40',
  stage: '#7a5a3a', pole: '#b8a070', seat: '#5a3e26', couch: '#5a3e26', pool: '#1f5a36', dartboard: '#2a1c14', shuffleboard: '#c99a5e', jukebox: '#3a2216', keno: '#1a2a4a',
  fridge: '#6a4a2e', stove: '#2a2624', prep: '#7a5a3a', dj: '#3e2a1a', curtain: '#d8ccb0', workbench: '#6a4a2e',
  cabinet: '#3e2a1a', scoreboard: '#2a1c14',
  departures: '#2a1c14', belt: '#3a3836', arch: '#6a4a2e', barrier: '#6a4a2e', luggage: '#5a3e26',
  step: '#9a7a56', stepDown: '#4a3624', rail: '#4a3624', nosing: '#c9a77c', nosingDown: '#6a5038',
};
const FLOOR = WORLD.modern ? MODERN_FLOOR : OLD_FLOOR;
const WALL = WORLD.modern ? MODERN_WALL : OLD_WALL;
const PROP = WORLD.modern ? MODERN_PROP : OLD_PROP;
const FELT = '#1f6b3e';
/** A room's floor and walls: its hand-made plan's own colors, else the layout's, else plain. */
const floorOf = (i: Interior) => INTERIOR_PLANS[i.layout]?.floor ?? FLOOR[i.layout] ?? '#8f8a80';
const wallOf = (i: Interior) => INTERIOR_PLANS[i.layout]?.wall ?? WALL[i.layout] ?? '#d8d4cc';
/** How far the shell's walls reach out from the room: the wall's thickness less a hair. */
const SHELL = 0.25;
/** A room's under its roof: the sun's shadows never fall on anything in it (it still casts them out
 *  onto the street, which its building would). */
const INDOORS = { cast: true, receive: false };

/** Turning off a group's own world matrix does not stop Three.js from visiting
 *  its children. Skip that walk only for closed, cached ground-floor rooms. */
class RoomRoot extends THREE.Group {
  override updateMatrixWorld(force?: boolean): void {
    if (this.visible) super.updateMatrixWorld(force);
  }
}

/** Shows or hides a room's group. */
export function shown(o: THREE.Object3D, on: boolean): void {
  o.visible = on;
  o.matrixWorldAutoUpdate = on;
}

/** What draws the game tables as models (render/gameTables.ts). */
interface Furnished { drawn: ReadonlySet<object>; show(interior: number, on: boolean): void }

/** Whether (x, y) is inside a room's walls (not in its doorway). */
const inRoom = (i: Interior, x: number, y: number): boolean => x > i.room.x0 && x < i.room.x1 && y > i.room.y0 && y < i.room.y1;
/** How far (m) in from the room's walls you are (their inner face): below 0 outside, -SHELL..0 in a
 *  doorway, just over 0 with your shoulders still in its frame. */
const inset = (i: Interior, x: number, y: number): number => Math.min(x - i.room.x0, i.room.x1 - x, y - i.room.y0, i.room.y1 - y);
/** At eye level the building's cut away only once you're this far in (through the doorway, your
 *  shoulders past its frame), and stays cut till you're back within this much of the wall:
 *  standing in a doorway leaves the roof and walls up, and the frame doesn't flicker. */
const IN_CUT = 0.75, IN_KEEP = 0.3;

export class Interiors {
  /** The open room (city.interiors index; -1: none): what's put down in it shows (render/placedView.ts). */
  private open = -1;
  get openIndex(): number { return this.open; }
  private rooms = new Map<number, THREE.Group>();
  /** Vault doors by interior index (hidden when blown open). */
  private vaultDoors = new Map<number, THREE.Object3D>();

  private unit = UNIT.box();
  /** Dance floors' light shows. */
  private club = new ClubLights();

  /** Grays out everything but the stairwell you're in. */
  private shade: StairShade;
  /** UP and DOWN on the landing of the stairwell you're in. */
  private signs: StairSigns;
  /** The stairs themselves, every floor of them (render/stairFlights.ts). */
  private flights: StairFlights;

  // Vault doors: a thick steel slab with a wheel, standing in the gap in the vault wall.
  private steel = new THREE.MeshStandardMaterial({ color: '#7d848c', metalness: 0.7, roughness: 0.35 });
  private dark = new THREE.MeshLambertMaterial({ color: '#3a3e44' });
  private material = lambert();
  private tint = new THREE.Color();
  private felt: Set<object>;

  /** `tables`: the game tables drawn as models (render/gameTables.ts): their props left out here,
   *  their models shown with their room. The places' rooms are built now (`later`: by prebuild, a
   *  few at a time; any not built yet when you walk in is built then); plain buildings'
   *  (world/genericInteriors.ts) the first time you go in. */
  private furnished: ReadonlySet<object>;
  constructor(private scene: THREE.Scene, private city: City, private tables?: Furnished, later = false) {
    this.furnished = tables?.drawn ?? new Set();
    this.fill = new RoomFill(scene);
    onEyeLevel((on) => this.eyeLevel(on));
    this.shade = new StairShade(scene, city);
    this.signs = new StairSigns(scene, city);
    this.flights = new StairFlights(scene);
    this.felt = new Set(city.tables.map((t) => t.prop).filter((p): p is NonNullable<typeof p> => !!p));
    if (!later) for (const _ of this.prebuild()) { /* all now */ }
  }

  /** Builds the places' rooms not built yet, one a step. */
  *prebuild(): Generator<void> {
    for (let k = 0; k < this.city.interiors.length; k++) {
      const i = this.city.interiors[k];
      if (i.generic || this.rooms.has(k)) continue;
      this.build(i, k);
      yield;
    }
  }

  private baseOf(i:Interior) {
    const r=this.city.buildings[i.building]?.rect??i.room;
    return reliefOf(this.city)?.height((r.x0+r.x1)/2,(r.y0+r.y1)/2)??0;
  }

  private build(i: Interior, k: number): THREE.Group {
    const group = new RoomRoot();
    group.position.y=this.baseOf(i);
    shown(group, false);
    this.rooms.set(k, group);
    this.scene.add(group);
    // A building on grounds is all its model's (render/zooView.ts): only its roof comes off.
    if (i.model) return group;
    if (i.casinoVault) {
      const d = i.casinoVault.box;
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.055, 6, 16).rotateX(Math.PI / 2), this.dark);
      wheel.position.set((d.x0 + d.x1) / 2, 2.06, (d.y0 + d.y1) / 2);
      group.add(wheel);
    }
    if (i.vault) {
      const d = i.vault.door, g = new THREE.Group();
      const slab = new THREE.Mesh(this.unit, this.steel);
      slab.scale.set(d.x1 - d.x0, 3.0, d.y1 - d.y0);
      slab.castShadow = true;
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 6, 16).rotateX(Math.PI / 2), this.dark);
      wheel.position.y = 3.05;
      g.add(slab, wheel);
      g.position.set((d.x0 + d.x1) / 2, 0, (d.y0 + d.y1) / 2);
      group.add(g);
      this.vaultDoors.set(k, g);
    }
    const box = new Batch(this.unit, this.material, INDOORS);
    // The walls and their lower finish each in their surface (render/wallSurface.ts).
    const upper = surfaceOf(i, k), paint = new Batch(this.unit, wallMaterial(upper), INDOORS), lower = new Batch(this.unit, wallMaterial(lowerOf(i)), INDOORS);
    const into = (b: Batch) => (r: Interior['room'], y: number, h: number, color: string) =>
      b.add((r.x0 + r.x1) / 2, y, (r.y0 + r.y1) / 2, r.x1 - r.x0, h, r.y1 - r.y0, color);
    const add = into(box);
    group.add(floorSlab(i.layout, i.room, 0, 0.06, floorOf(i)));
    // The rooms behind the first floored for their use, a hair higher; then mats and rugs.
    for (const z of roomZones(i)) group.add(floorSlab(i.layout, z.rect, 0.004, 0.06, z.color, z.pattern));
    floorDecals(i, add);
    workFloor(i, add);
    // Walls stop a hair inside the footprint: at eye level the building stands round the room (only
    // its door cut), and its facade mustn't fight the shell's outer faces.
    const fp = { x0: i.room.x0 - SHELL, y0: i.room.y0 - SHELL, x1: i.room.x1 + SHELL, y1: i.room.y1 + SHELL };
    const inFp = (r: Interior['room'], y: number, h: number, c: string, to = add) => {
      const q = { x0: Math.max(r.x0, fp.x0), y0: Math.max(r.y0, fp.y0), x1: Math.min(r.x1, fp.x1), y1: Math.min(r.y1, fp.y1) };
      if (q.x1 > q.x0 && q.y1 > q.y0) to(q, y, h, c);
    };
    const cap = shaded(wallOf(i), CAP_SHADE);
    const lining = into(paint);
    const {done,holes}=streetWindows(this.city,i,group,
      (r,y,h,c)=>inFp(r,y,h,c,lining), (r,y,h,c)=>inFp(r,y,h,c), tintOf(upper,wallOf(i)));
    for (const w of i.walls) {
      // A terminal's glass onto the apron: a sill, the pane, mullions.
      if(stairDivider(w))continue;
      if (i.layout === 'stalls' && w.h < i.wallH) {
        inFp(w.rect,0,w.h,'#91633e');
        inFp(w.rect,w.h,.08,'#503b29');
        continue;
      }
      if(done.has(w)){inFp(w.rect,i.wallH,.04,cap);continue;}
      if (w.glass) glazedWall(w.rect, i.room, i.wallH, (r, y, h, c) => inFp(r, y, h, c, into(paint)), group, tintOf(upper, wallOf(i)));
      else inFp(w.rect, 0, i.wallH, tintOf(upper, wallOf(i)), into(paint));
      inFp(w.rect, i.wallH, 0.04, cap);
    }
    wallFinish(i, wallOf(i), inFp, (r, y, h, c) => inFp(r, y, h, c, into(lower)));
    const stood = dressRoom(i, add,holes);
    // The ceiling and its lights, what hangs on the walls and the wall over each doorway (in the walls'
    // surface): shown only from your eyes (from above the doorways must stay open).
    const heads = new Batch(this.unit, wallMaterial(upper), INDOORS), over = new THREE.Group();
    const head = (r: Interior['room'], y: number, h: number) => inFp(r, y, h, tintOf(upper, wallOf(i)), into(heads));
    for (const o of [roomCeiling(i), wallDecor(i, k, [...stood,...holes.map(r=>({r,h:i.wallH}))], wallOf(i), head), over]) if (o) { o.visible = this.eyes; group.add(o); this.ceilings.push(o); }
    heads.build(over);
    // Game tables (world/tables.ts) wear green baize; a plan may color any piece its own way.
    // A dance floor is dark glass under its light show (render/clubLights.ts).
    const dances = WORLD.modern ? i.props.filter((p) => p.kind === 'dance') : [];
    // Stocked shelving and fridges draw their own bodies; the rest stand on the plain furniture.
    const whole = stockRoom(i.layout, i.room, i.props.filter((p) => !this.furnished.has(p) && !this.felt.has(p)), add, i);
    for (const p of i.props) {
      if (p.kind === 'dockTruck' || p.kind === 'dockVan') continue; // LineView draws the models
      if (this.furnished.has(p) || whole.has(p)) continue;
      const c = p.kind === 'table' && this.felt.has(p) ? FELT : dances.includes(p) ? '#0c0c0f' : p.color ?? PROP[p.kind];
      for (const q of furnitureParts(p, i.room)) add(q.r, q.y, q.h, shaded(c, q.shade));
    }
    if (i.layout === 'bank' && WORLD.modern) {
      const panes = upperGlass();
      for (const p of i.props) if (p.kind === 'counter') {
        const r = p.rect, w = r.x1 - r.x0, d = r.y1 - r.y0;
        panes.add((r.x0+r.x1)/2, p.h+.15, (r.y0+r.y1)/2, w >= d ? w - .2 : .018, .63, w >= d ? .018 : d - .2, '#ffffff');
      }
      panes.buildTile(group);
    }
    if (dances.length) this.club.build(i, dances, group, add);
    for (const b of [box, paint, lower]) b.build(group);
    markBuilding(group, i.place.lot);
    return group;
  }

  // An observer can see through several doors without entering any of those rooms.
  // Leave the active room, building cutaway, floor and interactions alone.
  // Only nearby eye-level facades need the furnished room. This lease
  // is independent of an open door, interaction focus or overhead cutaway.
  // All upper rooms in a nearby building share two draws. Retain a small
  // number across corners, and release instance buffers as we travel.
  private upper = new Map<number,THREE.Group>();
  private upperMaterial = lambert();
  private upperView(k:number) {
    const existing=this.upper.get(k);
    if(existing){this.upper.delete(k);this.upper.set(k,existing);return existing;}
    const i=this.city.interiors[k], group=new RoomRoot();
    const box=new Batch(this.unit,this.upperMaterial,{cast:false,receive:false}), panes=upperGlass(true);
    for(const fl of i.floors){
      const base=fl.f*FLOOR_H;
      const add=(r:Interior['room'],y:number,h:number,c:string)=>{
        const center=groundOf((r.x0+r.x1)/2,(r.y0+r.y1)/2);
        box.add(center.x,base+y,center.y,r.x1-r.x0,h,r.y1-r.y0,c);
      };
      add(fl.rect,-.23,.26,floorOf(i));
      add(fl.rect,UPPER_WALL_H,.15,'#ece8db');
      // Keep the preview finish behind the cladding, even at shallow angles.
      const lining: typeof add = (r,y,h,c) => add({
        x0:Math.max(r.x0,fl.rect.x0-SHELL), x1:Math.min(r.x1,fl.rect.x1+SHELL),
        y0:Math.max(r.y0,fl.rect.y0-SHELL), y1:Math.min(r.y1,fl.rect.y1+SHELL),
      },y,h,c);
      const outer=windowedShell(this.city,i,fl,lining,group,wallOf(i),wallOf(i),panes);
      for(const w of fl.walls)if(!outer.has(w))add(w.rect,0,w.h,wallOf(i));
      for(const p of fl.props)for(const q of furnitureParts(p,fl.rect))
        add(q.r,q.y,Math.max(.05,q.h),shaded(PROP[p.kind],q.shade));
    }
    box.buildTile(group);
    panes.buildTile(group);
    group.position.y=this.rooms.get(k)!.position.y;
    this.scene.add(group);
    markBuilding(group,i.place.lot);
    this.upper.set(k,group);
    if(this.upper.size>9){
      for(const [old,g] of this.upper)if(!g.visible){
        this.scene.remove(g);
        for(const m of g.children)if(m instanceof THREE.InstancedMesh)m.dispose();
        this.upper.delete(old);
        break;
      }
    }
    return group;
  }
  // Models live outside the room group, so apply the same visibility to both.
  private showRoom(k: number, on: boolean): void {
    const group = this.rooms.get(k) ?? this.build(this.city.interiors[k], k);
    shown(group, on);
    this.tables?.show(k, on);
  }
  private street=new Set<number>();
  private lastStreet?:{x:number;y:number;enabled:boolean};
  private updateStreet(x:number,y:number,enabled:boolean){
    const last=this.lastStreet;
    if(last&&last.enabled===enabled&&(!enabled||Math.hypot(x-last.x,y-last.y)<1))return;
    this.lastStreet={x,y,enabled};
    const candidates:{k:number;d:number}[]=[];
    const all=this.city.interiors;
    if(enabled)for(const k of roomsNear(all,x,y)){
      const i=all[k],r=i.room;
      const d=Math.hypot(Math.max(0,x-r.x1,r.x0-x),Math.max(0,y-r.y1,r.y0-y));
      if(d<(i.terminal?136:32)&&hasStreetShell(this.city,i))candidates.push({k,d:d-(this.street.has(k)?2:0)});
    }
    candidates.sort((a,b)=>a.d-b.d);
    const next=new Set(candidates.filter((c,j)=>j<5 || all[c.k].terminal || c.d<STREET_GLASS[1]+3).map(c=>c.k));
    for(const k of this.street)if(!next.has(k)){
      streetRoom(all[k].building,0);
      const upper=this.upper.get(k);
      if(upper)shown(upper,false);
      if(k!==this.open&&!this.previews.has(k))this.showRoom(k, false);
    }
    for(const k of next)if(!this.street.has(k)){
      const i=all[k];
      this.showRoom(k, true);
      if(i.floors.length)shown(this.upperView(k),true);
      streetRoom(i.building,i.wallH);
    }
    this.street=next;
  }
  private previews = new Set<number>();
  preview(k: number, on: boolean): void {
    if (on) this.previews.add(k); else this.previews.delete(k);
    if (k !== this.open) this.showRoom(k, on || this.street.has(k));
  }

  /** Whether you're at or in a walk-in room: a place opens as you come near; a plain building only
   *  at its door or inside (walking past a row of them shouldn't open each one). */
  private at(i: Interior, x: number, y: number): boolean {
    const r = i.room, door = Math.hypot(x - i.place.x, y - i.place.y);
    if (this.eyes) return inRoom(i, x, y) || door < (i.generic ? DOOR_EYE_PLAIN : DOOR_EYE);
    if (!i.generic) return x > r.x0 - NEAR && x < r.x1 + NEAR && y > r.y0 - NEAR && y < r.y1 + NEAR;
    return inRoom(i, x, y) || door < DOOR_TOP_PLAIN;
  }

  /** The room whose building is cut away (and the floor you were on), and whether you're inside the
   *  open room. From above the open room's building is cut away; at eye level only once you're in.
   *  A building on grounds loses its roof (and its loft, from the ground floor) only from above: at
   *  eye level its loft is the ceiling. */
  private hid: { k: number; f: number } | null = null;
  private within = false;
  private f = 0;
  private cutaway(): void {
    // A chase camera can remain on the porch after the player enters.
    const eye = eyeCamera();
    const entered = this.within && (this.f > 0 || !eye ||
      inset(this.city.interiors[this.open],eye.position.x,eye.position.z) > 0);
    const k = this.open >= 0 && (!this.eyes || entered) ? this.open : -1;
    const want = k >= 0 && !(this.city.interiors[k].model && this.eyes) ? { k, f: this.f } : null;
    if (want?.k === this.hid?.k && want?.f === this.hid?.f) return;
    if (this.hid) this.cut(this.hid, false);
    if (want) this.cut(want, true);
    this.hid = want;
  }

  private cut({ k, f }: { k: number; f: number }, on: boolean): void {
    const i = this.city.interiors[k];
    if (!i.model) { setHidden(i.building, on); return; }
    const x = (i.room.x0 + i.room.x1) / 2, y = (i.room.y0 + i.room.y1) / 2;
    setCut(`${i.model}_roof`, x, y, on);
    setCut(`${i.model}_loft`, x, y, on && f === 0);
  }

  /** Opens the walk-in place you're at or in (on foot); closes it again when you leave. (x, y) is
   *  where you are over the map and `f` your floor: upstairs, that floor is drawn at its height. */
  update(x: number, y: number, onFoot: boolean, f = 0): void {
    // The lens, especially while backing away in chase view, can be
    // several metres closer to a window than the player is.
    const lens = this.eyes ? eyeCamera()?.position : undefined;
    this.updateStreet(lens?.x ?? x,lens?.z ?? y,this.eyes);
    this.shade.update(x, y, f, onFoot && !this.eyes);
    this.signs.update(x, y, f, onFoot);
    let want = -1, inside: Interior | undefined;
    if (onFoot || f > 0) {
      const all = this.city.interiors;
      for (const k of roomsNear(all, x, y)) if (this.at(all[k], x, y)) { want = k; inside = all[k]; break; }
    }
    // Only the occupied building uses the full cutaway and live stairwell.
    this.showFloor(f > 0 && inside ? inside : null, f, want);
    this.flights.update(inside ?? null, f, inside ? wallOf(inside) : '', inside ? this.baseOf(inside) : 0);
    // Through the door, not in it (IN_CUT); once in, out again as you reach the frame (IN_KEEP).
    const was = this.within && want === this.open;
    this.within = !!inside && (f > 0 || inset(inside, x, y) > (was ? IN_KEEP : IN_CUT));
    this.f = f;
    if (want !== this.open) {
      if (this.open >= 0) this.showRoom(this.open, this.previews.has(this.open) || this.street.has(this.open));
      if (want >= 0) this.showRoom(want, true);
      this.open = want;
    }
    this.cutaway();
    for(const index of this.street){
      const upper=this.upper.get(index);
      if(upper)shown(upper,index!==this.hid?.k);
    }
  }

  /** Upper floors are built when someone's on one and dropped when they leave. */
  private floor: { key: string; group: THREE.Group } | null = null;

  private showFloor(i: Interior | null, f: number, k: number): void {
    // (A building on grounds draws its own upper floor: its model's loft.)
    if (i?.model) i = null;
    const key = i ? `${k}:${f}` : '';
    if ((this.floor?.key ?? '') === key) return;
    if (this.floor) {
      const gone = this.floor.group;
      this.ceilings = this.ceilings.filter((c) => c.parent !== gone);
      this.scene.remove(this.floor.group);
      gone.traverse(o=>{
        if(!(o instanceof THREE.Mesh))return;
        if(o instanceof THREE.InstancedMesh)o.dispose();
        const m=o.material as THREE.MeshLambertMaterial;
        if(!isPaneMaterial(m)){m.map?.dispose();m.dispose();}
      });
      this.floor = null;
    }
    const fl = i?.floors[f - 1];
    if (!i || !fl) return;
    const group = new THREE.Group();
    const base = f * FLOOR_H;
    const box = new Batch(this.unit, lambert(), INDOORS);
    const add = (r: { x0: number; y0: number; x1: number; y1: number }, y: number, h: number, color: string) => {
      const g0 = groundOf(r.x0, r.y0), g1 = groundOf(r.x1, r.y1);
      box.add((g0.x + g1.x) / 2, base + y, (g0.y + g1.y) / 2, g1.x - g0.x, h, g1.y - g0.y, color);
    };
    // The floor slab (a little thicker than the room so it reads as a floor), then walls and furniture.
    const g0 = groundOf(fl.rect.x0, fl.rect.y0), g1 = groundOf(fl.rect.x1, fl.rect.y1);
    for (const r of holed({ x0: g0.x, y0: g0.y, x1: g1.x, y1: g1.y }, fl.stairs)) group.add(floorSlab(i.layout, r, base - 0.25, 0.3, floorOf(i)));
    const cap = shaded(wallOf(i), CAP_SHADE);
    // The outer walls with the facade's windows through them, and a ceiling at eye level (render/floorShell.ts).
    const outer = windowedShell(this.city, i, fl, add, group, wallOf(i), cap);
    for (const w of fl.walls) if (!outer.has(w) && !stairDivider(w)) { add(w.rect, 0, w.h, wallOf(i)); add(w.rect, w.h, 0.04, cap); }
    const ceiling = floorCeiling(fl, shaded(wallOf(i), 0.97));
    ceiling.visible = this.eyes;
    group.add(ceiling);
    this.ceilings.push(ceiling);
    const type = fl.use==='wards'?'hospital':fl.use==='house'?'home':fl.use==='flats'?'flats':fl.use==='storeroom'?'warehouse':'office';
    const whole = stockRoom(type, fl.rect, fl.props, add);
    // A contrasting threshold on the corridor side of each real room.
    for(const d of fl.doors){
      const side=Math.abs(Math.cos(d.angle))>.5;
      const w=side?.42:.68, depth=side?.68:.42;
      add({x0:d.x-w,x1:d.x+w,y0:d.y-depth,y1:d.y+depth},.052,.012,
        fl.use==='wards'?'#719d97':fl.use==='offices'?'#526878':'#936e4e');
    }
    for (const p of fl.props) if (!whole.has(p)) for (const q of furnitureParts(p, fl.rect)) add(q.r, q.y, Math.max(0.05, q.h), shaded(PROP[p.kind], q.shade));
    box.build(group);
    this.scene.add(group);
    markBuilding(group, i.place.lot);
    group.position.y=this.baseOf(i);
    this.floor = { key, group };
  }

  /** The room that's open (roof off) round you, if any: rain stays out of it (render/weather.ts). */
  openRoom(): { x0: number; y0: number; x1: number; y1: number } | null {
    return this.open < 0 ? null : this.city.interiors[this.open].room;
  }

  /** Rooms' ceilings (render/roomCeiling.ts), and whether the view's at your eyes to see them. */
  private ceilings: THREE.Object3D[] = [];
  private eyes = false;
  private fill: RoomFill;

  /** The view's come down to your eyes (render/eyeLevel.ts: first person, the chase view, sat down)
   *  or gone back up: ceilings go on or off (from above they'd hide the room). */
  private eyeLevel(on: boolean): void {
    if (on === this.eyes) return;
    this.eyes = on;
    if(!on)this.updateStreet(0,0,false);
    for (const c of this.ceilings) c.visible = on;
    this.cutaway();
  }

  /** Vault doors blown open (interior indexes) are gone until the vault shuts again. */
  setVaults(open: number[]): void {
    for (const [k, g] of this.vaultDoors) g.visible = !open.includes(k);
  }

  /** The open place's lights, so it isn't a black hole at night. */
  putGlows(layer: ParticleLayer, night: number, skyNight = night): void {
    const i = this.open < 0 ? undefined : this.city.interiors[this.open];
    // At eye level, only once you're in: from the street the building stands round the room.
    const base = i ? this.rooms.get(this.open)!.position.y : 0;
    paneNight.value = skyNight;
    this.fill.set(i, this.eyes && this.within, night, base, this.f);
    if (!i || (this.eyes && !this.within)) return;
    if (this.f > 0) return;
    // Stages are lit day and night, in their own color.
    for (const p of i.props) {
      if (p.kind !== 'stage') continue;
      const c = this.tint.set(p.color ?? PROP.stage), s = p.rect;
      layer.put((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, base + 0.3, Math.max(s.x1 - s.x0, s.y1 - s.y0) * 1.3, 1, 0, c.r, c.g, c.b, 0.35 + 0.25 * night);
    }
    lightPools(layer, i, night, base);
    this.club.glow(i, layer, night, base);
  }
}
