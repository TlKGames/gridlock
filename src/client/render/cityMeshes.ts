import { facadePlan } from './facadePlan';
import { fireEscapes } from '../../shared/world/fireEscapes';
import { rainIndex } from './rainCover';
import {reliefOf} from '../../shared/world/districtRelief';
import { DISTRICTS } from '../../shared/packs';
import { addAtms } from './atms';
import { addPhoneKiosks } from './booths';
import { gangSpots } from '../../shared/world/gangSpots';
import { atmsOf } from '../../shared/world/atms';
import { CityMap } from '../../shared/world/city';
import { addBusShelters } from './busShelter';
import { addBusStopSigns, addTowSigns } from './roadSigns';
import { MunicipalSignsView } from './municipalSigns';
import { feederRoute } from '../../shared/world/busRoute';
// Static city geometry: building masses + rooftop detail, signs, containers/fences, trees, lamps.
import * as THREE from 'three';
import { Rng } from '../../shared/rng';
import type { City, Lot } from '../../shared/world/cityTypes';
import { roofDoors } from '../../shared/world/roofDoors';
import { addFireEscapes } from './fireEscapes';
import { BuildingTrim } from './buildingTrim';
import { buildingMaterial, type BuildingUniforms } from './buildingMaterial';
import { turfDistrict, turfGang } from '../../shared/world/gangTurf';
import { decorate, type DetailBatches, type Mass, massesFor } from './buildingDetail';
import { type GraffitiSpot, graffitiSpots } from './buildingSpots';
import { markBuilding } from './buildingPicking';
import { ownInstance } from './hideable';
import { Batch, byTile, lambert, UNIT } from './instancing';
import { playerFade } from './playerFade';
import { withSnow } from './seasonLook';
import { buildRocks } from './rocks';
import { buildTrestles } from './trestles';
import { modelTrees } from './treeModels';
import { buildShrubs } from './shrubView';
import { buildFarmCrops } from './farmCrops';
import { modelContainers } from './containerModels';
import { docksModel } from './models';
import { GarageCourt } from './garageCourt';
import { FenceView } from './fenceView';
import { industrialKit } from './industrialKit';
import { ruralView } from './rural/ruralView';
import { walledView } from './walledView';
import { loadingDock } from '../../shared/world/launchSurfaces';
import { dockMesh } from './loadingDock';
import { speedwayView } from './speedwayView';
import { HouseModels, type Eave } from './houseModels';
import { worksView } from './worksView';
import { groundUnder } from '../../shared/world/terrain';
import { FixturesView } from './fixtures';
import { StreetProps } from './streetProps';
import { buildParks } from './parkView';
import { buildPorticos } from './civicView';
import { buildCamps } from './campView';
import { buildMarkets } from './marketView';
import { buildHarbours } from './harbourView';
import { buildPremises } from './harbourPremises';
import { buildZoos } from './zooView';
import { StreetPropsView } from './breakables';
import { TileBatches } from './tileBatches';
import { Breakables } from '../../shared/world/breakables';
import { Hedges } from '../../shared/world/hedges';
import { HedgeView } from './hedgeView';

/** A crown lobe. Leaves let light through, so its underside isn't the black of a solid ball seen
 *  from below (walking under a tree): the lower half's normals tip up a little to catch the sky.
 *  The upper half, all you see from above, is unchanged. */
function crownGeometry(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const n = g.getAttribute('normal') as THREE.BufferAttribute, v = new THREE.Vector3();
  for (let i = 0; i < n.count; i++) {
    v.fromBufferAttribute(n, i);
    if (v.y < 0) n.setXYZ(i, v.x, -v.y * 0.3 + 0.05, v.z);
    v.fromBufferAttribute(n, i).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

/** A street lamp's head (`off` once the post is knocked down). */
export interface LampSpot { x: number; y: number; off?: boolean; h?: number }

// Lowest exposed elevation on each face (north, east, south, west). The lower
// wing or podium can hide just the bottom of an otherwise visible window.
function wallBases(m: Mass, group: Mass[]): number[] {
  const r = m.r;
  const bases = [m.base, m.base, m.base, m.base];
  for (const other of group) {
    if (other === m) continue;
    const o = other.r;
    const coversX = o.x0 <= r.x0 && o.x1 >= r.x1;
    const coversZ = o.y0 <= r.y0 && o.y1 >= r.y1;
    const covered = [
      coversX && o.y0 < r.y0 && o.y1 >= r.y0,
      coversZ && o.x0 <= r.x1 && o.x1 > r.x1,
      coversX && o.y0 <= r.y1 && o.y1 > r.y1,
      coversZ && o.x0 < r.x0 && o.x1 >= r.x0,
    ];
    covered.forEach((yes, face) => {
      if (yes) bases[face] = Math.max(bases[face], other.h);
    });
  }
  return bases;
}

type CityMass = Mass & { rear?: number; lot: number; owner: number; front: number; wallBases: number[]; door: number };

/** Where the street door is along a mass's front wall (m from its start, the shader's `vAcross`):
 *  the lot's own door only on the mass containing it; -1 for none (an upper mass, a turned
 *  building, a lot with no street front). */
function doorAlong(m: Mass, lot: Lot | undefined): number {
  if (!lot || lot.front < 0 || m.base > 0.5 || m.o) return -1;
  const side = lot.front === 1 || lot.front === 3, r = m.r;
  const lo = side ? r.y0 : r.x0, hi = side ? r.y1 : r.x1;
  const at = lot.door ? (side ? lot.door.y : lot.door.x) : (lo + hi) / 2;
  return at > lo + 0.9 && at < hi - 0.9 ? at - lo : -1;
}

export class CityMeshes {
  readonly homeEaves = new Map<number, Eave[]>();
  readonly trim = new BuildingTrim();
  readonly shells: THREE.InstancedMesh[] = [];
  // Set as they're built (steps), all of them by the end.
  uniforms!: BuildingUniforms;
  lamps!: LampSpot[];
  props!: StreetProps;
  municipal!: MunicipalSignsView;
  furniture!: StreetPropsView;
  /** Yard hedges, each length flattened on its own (render/hedgeView.ts). */
  hedges!: HedgeView;
  fences!: FenceView;
  courts: GarageCourt[] = [];
  /** Fixtures (render/fixtures.ts): update() turns their wheels. */
  fixtures!: FixturesView;
  /** The town squares' monuments, on their own so December's tree can stand in (render/holidayView.ts). */
  readonly monuments = new THREE.Group();
  /** Surfaces on gang turf that can carry graffiti, with the gang that owns them. */
  readonly graffitiSpots: (GraffitiSpot & { gang: string })[] = [];

  /** Builds it all now, or (`later`) nothing yet: the builder runs steps() a piece at a time. */
  constructor(private scene: THREE.Scene, private city: City, later = false, private cityMap = new CityMap(city)) {
    if (!later) for (const _ of this.steps()) { /* all now */ }
  }

  /** The build, a building or a map tile's worth a step. */
  *steps(): Generator<void> {
    const scene = this.scene, city = this.city;
    const roofs = rainIndex(scene).replace('buildings');
    const rng = new Rng(city.seed ^ 0xb11d);
    const glassMat = new THREE.MeshStandardMaterial({ roughness: 0.15, metalness: 0.6 });
    // Awnings, canopies and signs open up over the player (playerFade.ts); gables are roofs.
    const out: DetailBatches = {
      box: new Batch(UNIT.box(), playerFade.wrap(withSnow(lambert()))),
      cyl: new Batch(UNIT.cyl(), playerFade.wrap(withSnow(lambert()))),
      gable: new Batch(UNIT.gable(), withSnow(lambert())),
      glass: new Batch(UNIT.box(), playerFade.wrap(glassMat)),
      flat: new Batch(UNIT.box(), playerFade.wrap(withSnow(lambert())), { cast: false, receive: true }),
    };
    // Give each central skyline one recognizable facade using the existing
    // tallest tower. Keep the world and the decoration RNG untouched.
    const colors = new Map([['Crown Center', '#c7ac78'], ['Exchange Row', '#4f888a'],
      ['Midtown', '#9b604e'], ['Lantern Square', '#cc8543']]);
    const towers = new Map<number, number>();
    for (const [i, b] of city.buildings.entries()) {
      if (b.kind !== 'tower' || b.gen) continue;
      const district = city.blocks[city.lots[b.lot]?.block]?.district;
      if (!colors.has(DISTRICTS[district]?.name)) continue;
      const prev = towers.get(district);
      if (prev === undefined || b.h > city.buildings[prev].h) towers.set(district, i);
    }
    const masses: CityMass[] = [];
    // Walk-in buildings can be hidden (the cutaway): their instances are tagged with the building.
    const open = new Set(city.interiors.map((i) => i.building));
    // Roof doors over real stairwells (world/roofDoors.ts): their housings go where the server's are.
    const doors = new Map(roofDoors(city).map((d) => [d.bi, d]));
    const escapeByOwner=new Map(fireEscapes(city).map(l=>[l.bi,l]));
    const homes = new HouseModels(this.homeEaves);
    for (let bi = 0; bi < city.buildings.length; bi++) {
      yield;
      const b = city.buildings[bi];
      // Only scenery without a walk-in keeps an independent, closed shell.
      if (b.gen && !open.has(bi)) continue;
      const owner = open.has(bi) ? bi : -1;
      const ms = massesFor(b, city.seed, bi);
      const lot = city.lots[b.lot];
      const district = city.blocks[lot?.block]?.district;
      if (towers.get(district) === bi) {
        const color = colors.get(DISTRICTS[district].name)!;
        for (const mass of ms) mass.wall = color;
      }
      const elevation=reliefOf(city)?.height((b.rect.x0+b.rect.x1)/2,(b.rect.y0+b.rect.y1)/2)??0;
      for(const batch of Object.values(out))batch.elevation=elevation;
      for (const m of ms) if (!m.o) roofs.add(m.r, elevation + m.base + m.h);
      if (owner < 0 && homes.draw(b, lot, bi, ms[0].base+elevation, owner)) continue; // a trailer home (houseModels.ts)
      const rear = lot?.courtYard && city.blocks[lot.block].court?.homes.find(g => g.lot === lot.id)?.rear;
      masses.push(...ms.map((m) => ({ ...m, lot: b.lot, owner, rear: rear && m.base === 0 ? rear.y - m.r.y0 : 0, front: b.front ?? lot?.front ?? -1, wallBases: wallBases(m, ms), door: doorAlong(m, lot) })));
      // The farm generators retain their roofs and trim above these walls.
      if (b.gen === 'farmhouse' || b.gen === 'barn') continue;
      // A turned building (a hand-made map): a house gets its pitched roof (and often a stovepipe),
      // turned with it; no other rooftop detail or graffiti spots yet.
      if (b.obb) {
        const o = b.obb, rot = Math.atan2(-o.uy, o.ux), top = ms[0].h;
        if (b.kind === 'house') {
          out.gable.add(o.cx, top, o.cy, o.hl * 2 + 0.8, 1.7, o.hw * 2 + 0.8, b.roof, rot);
          if (rng.chance(0.5)) {
            const t = rng.range(-0.5, 0.5) * o.hl;
            out.box.add(o.cx + o.ux * t, top, o.cy + o.uy * t, 0.35, 2.2, 0.35, '#4a4540', rot);
          }
        }
        continue;
      }
      for (const batch of Object.values(out)) { batch.owner = owner; batch.lot = b.lot; }
      const deco = decorate(b, lot, ms, rng, out, doors.get(bi), this.trim, owner, roofs,escapeByOwner.get(bi));
      // Gang turf: the model's paintable spots, for the graffiti layer.
      const gang = lot ? turfGang(city, turfDistrict(city.blocks[lot.block])) : null;
      if (gang) for (const s of graffitiSpots(b, lot, ms, deco)) this.graffitiSpots.push({ ...s, y: s.y + elevation, gang });
    }
    for (const batch of Object.values(out)) {batch.owner = -1;batch.elevation=0;}
    addFireEscapes(city, out.box);
    yield* this.buildMasses(scene, masses, rng);
    yield;
    for (const batch of Object.values(out)) batch.build(scene);
    this.trim.build(scene);
    homes.build(scene);
    yield;

    // Containers (the Blender model, containerModels.ts; boxes if it didn't load), fences.
    const obs = new Batch(UNIT.box(), lambert());
    const boxes = modelContainers(scene, city.obstacles.filter((o) => o.kind === 'container'), docksModel('container'));
    // Sheds' roller-door hoods, guard posts and services; compounds' chain-link (industrialKit.ts).
    const fenced = industrialKit(scene, city, masses.filter(m=>m.owner<0));
    this.fences = new FenceView(scene, city);
    this.courts = (city.garageBlocks ?? []).map(c => new GarageCourt(scene, c));
    // Generated buildings, and pieces drawn over what collides (rural/ruralView.ts; the models with
    // ?ruralModels), whose boxes aren't drawn.
    const generated = ruralView(scene, city, open);
    // City works yards (worksView.ts): their barns, domes and chain-link, once the models are in.
    const depots = worksView(scene, (city.grounds ?? []).flatMap((g) => (g.depot ? [g.depot] : [])));
    // A walled site's fences, gate, towers and yard with their models (walledView.ts) aren't boxes.
    const walled = walledView(scene, city);
    // A speedway's banked turns, catch fence, canopies and scoring pylon (speedwayView.ts).
    speedwayView(scene, city);
    const platform = loadingDock(city);
    if (platform) scene.add(dockMesh(platform));
    for (const o of city.obstacles) {
      if (generated.has(o.rect)) continue;
      if(o.kind==='rock'&&o.obb&&city.edge==='sea'&&!city.authored)continue; // shoreWorks
      if (o.kind === 'walled' && walled) continue;
      if (o.kind === 'fence' && (fenced || o.fenceKey) && !o.obb) continue;
      if (o.kind === 'pump' || o.kind === 'pole') continue; // gas stations draw their own (gasStations.ts)
      if (o.kind === 'fountain' || o.kind === 'rink' || o.kind === 'zoo' || o.kind === 'ranch' || o.kind === 'works' || o.kind === 'harbour' || o.kind === 'portico' || o.kind === 'tank') continue; // parkView.ts, zooView.ts (zoos, ranches, works), harbourView.ts, civicView.ts, airportView.ts
      if (o.kind === 'depot' && depots) continue; // worksView.ts
      if (o.kind === 'container' && boxes) continue;
      const r = o.rect;
      obs.elevation=reliefOf(city)?.height((r.x0+r.x1)/2,(r.y0+r.y1)/2)??0;
      // Turned (a hand-made map); drawing only, so an angle is fine here.
      if (o.obb) obs.add(o.obb.cx, 0, o.obb.cy, o.obb.hl * 2, o.h, o.obb.hw * 2, o.color, Math.atan2(-o.obb.uy, o.obb.ux));
      else obs.add((r.x0 + r.x1) / 2, 0, (r.y0 + r.y1) / 2, r.x1 - r.x0, o.h, r.y1 - r.y0, o.color);
    }
    obs.build(scene);
    yield;
    // Open country's buttes, mesas, outcrops and boulders; churches, barns, windmills, cacti...
    buildRocks(scene, city);
    buildTrestles(scene, city);
    this.fixtures = new FixturesView(scene, city);
    this.trees(scene, city, rng);
    yield;
    // The street props' meshes, one per shape, drawn by map tile (render/tileBatches.ts): the traffic lights'
    // heads go in with their posts.
    const batches = new TileBatches();
    const breakables = new Breakables(city);
    yield;
    this.props = new StreetProps(scene, city, rng, batches, breakables);
    this.hedges = new HedgeView(new Hedges(city), batches);
    yield;
    // Lamp posts, hydrants, trash cans and boxes: knockable (shared/world/breakables.ts).
    addTowSigns(batches, breakables.towSigns);
    addBusStopSigns(batches, feederRoute(city)?.stops ?? []);
    addBusShelters(batches, city, this.cityMap, rainIndex(scene).replace('bus'));
    addAtms(batches, atmsOf(city));
    addPhoneKiosks(batches, gangSpots(city).booths);
    this.municipal = new MunicipalSignsView(scene, city, breakables, batches);
    this.furniture = new StreetPropsView(scene, breakables, batches, this.cityMap);
    this.furniture.onSignal = (k, down) => {
      this.props.setSignalDown(k, down);
      this.municipal.setSignalDown(k, down);
    };
    yield;
    // Parks, plazas and the zoo (render/parkView.ts, zooView.ts); park lamps light up with the street's.
    // A fishing harbor's wharf, piers, breakwater and light (render/harbourView.ts).
    scene.add(this.monuments);
    this.lamps = [...this.furniture.lamps, ...buildParks(scene, city, this.monuments), ...buildHarbours(scene, city)];
    buildShrubs(scene, city);
    buildFarmCrops(scene, city);
    // Civic buildings' porticos (render/civicView.ts).
    buildPorticos(scene, city);
    // Homeless camps under the L (render/campView.ts).
    buildCamps(scene, city);
    // The squares' market stalls, up on market days (render/marketView.ts).
    buildMarkets(scene, city);
    // Its premises' kit and the boats hauled out in its boatyard (render/harbourPremises.ts).
    buildPremises(scene, city);
    buildZoos(scene, city);
  }

  /** One instanced mesh per map tile so off-screen blocks are culled (also from the shadow pass);
   *  a tile a step. */
  private *buildMasses(scene: THREE.Scene, masses: CityMass[], rng: Rng): Generator<void> {
    const plan = yield* facadePlan(this.city);
    const { mat, uniforms } = buildingMaterial(plan.texture);
    mat.addEventListener('dispose',()=>plan.texture.dispose());
    this.uniforms = uniforms;
    const base = UNIT.box();
    const m4 = new THREE.Matrix4(), c = new THREE.Color();
    const xa = new THREE.Vector3(), ya = new THREE.Vector3(0, 1, 0), za = new THREE.Vector3(), sv = new THREE.Vector3();
    for (const group of byTile(masses, (ms) => [(ms.r.x0 + ms.r.x1) / 2, (ms.r.y0 + ms.r.y1) / 2]).values()) {
      const n = group.length;
      const geo = base.clone();
      const wall = new Float32Array(n * 3), roof = new Float32Array(n * 3), win = new Float32Array(n * 4);
      const rooms = new Float32Array(n*2), pads = new Float32Array(n), rear = new Float32Array(n), bases = new Float32Array(n * 4), door = new Float32Array(n * 4);
      const mesh = new THREE.InstancedMesh(geo, mat, n);
      group.forEach((ms, i) => {
        const r = ms.r, o = ms.o;
        if (o) {
          // Turned (a hand-made map): its length along (ux, uy), straight from the vectors, no angle.
          xa.set(o.ux, 0, o.uy); za.set(-o.uy, 0, o.ux);
          m4.makeBasis(xa, ya, za).scale(sv.set(o.hl * 2, ms.h - ms.base, o.hw * 2)).setPosition(o.cx, ms.base, o.cy);
        } else m4.makeScale(r.x1 - r.x0, ms.h - ms.base, r.y1 - r.y0).setPosition((r.x0 + r.x1) / 2, ms.base, (r.y0 + r.y1) / 2);
        rooms[i*2+1]=plan.starts.get(ms.owner)??0;
        const plot=this.city.buildings[ms.owner]?.rect??r;
        pads[i]=reliefOf(this.city)?.height((plot.x0+plot.x1)/2,(plot.y0+plot.y1)/2)??0;
        m4.elements[13]+=pads[i];
        mesh.setMatrixAt(i, m4);
        if (ms.owner >= 0) ownInstance(ms.owner, mesh, i, m4);
        // Color.set() converts sRGB hex to the linear working space already.
        c.set(ms.wall); wall.set([c.r, c.g, c.b], i * 3);
        c.set(ms.roof); roof.set([c.r, c.g, c.b], i * 3);
        win.set([ms.win, rng.next() * 100, ms.kind, ms.front], i * 4);
        bases.set(ms.wallBases, i * 4);
        // x is the painted door. The remaining components describe a live opening.
        door[i * 4] = ms.door;
        rear[i] = ms.rear ?? 0;
      });
      geo.setAttribute('aRoomH',new THREE.InstancedBufferAttribute(rooms,2));
      geo.setAttribute('aPad',new THREE.InstancedBufferAttribute(pads,1));
      geo.setAttribute('aRear', new THREE.InstancedBufferAttribute(rear, 1));
      geo.setAttribute('aDoor', new THREE.InstancedBufferAttribute(door, 4));
      geo.setAttribute('aWall', new THREE.InstancedBufferAttribute(wall, 3));
      geo.setAttribute('aRoof', new THREE.InstancedBufferAttribute(roof, 3));
      geo.setAttribute('aWin', new THREE.InstancedBufferAttribute(win, 4));
      geo.setAttribute('aWallBases', new THREE.InstancedBufferAttribute(bases, 4));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      mesh.matrixAutoUpdate = false;
      markBuilding(mesh, group.map(m => m.lot));
      this.shells.push(mesh);
      scene.add(mesh);
      yield;
    }
  }

  private trees(scene: THREE.Scene, city: City, rng: Rng): void {
    // The Blender species (treeModels.ts); these lobed crowns only if they didn't load.
    if (modelTrees(scene, city, new Rng(city.seed * 7 + 3))) return;
    const trunk = new Batch(new THREE.CylinderGeometry(0.22, 0.34, 1, 6).translate(0, 0.5, 0), lambert(), { cast: true, receive: false });
    const crown = new Batch(crownGeometry(), playerFade.wrap(lambert()));
    const greens = ['#3f6b35', '#4b7a3a', '#365e30', '#5a8a42', '#2f5530', '#6b8f3a'];
    for (const t of city.trees) {
      const h = 3 + t.r * 0.8, z = groundUnder(t.x, t.y, 0.4); // on a hillside: world/terrain.ts
      trunk.add(t.x, z, t.y, 1, h, 1, '#5a4030');
      // Two or three overlapping lobes per crown read as foliage rather than a ball.
      const g = rng.pick(greens);
      crown.add(t.x, z + h + t.r * 0.4, t.y, t.r, t.r * 0.8, t.r, g, rng.next() * 6);
      for (let k = 0; k < 2; k++) {
        const a = rng.next() * Math.PI * 2, d = t.r * 0.55;
        crown.add(t.x + Math.cos(a) * d, z + h + t.r * rng.range(0.1, 0.6), t.y + Math.sin(a) * d, t.r * 0.7, t.r * 0.6, t.r * 0.7, rng.pick(greens), rng.next() * 6);
      }
    }
    trunk.build(scene);
    crown.build(scene);
  }
}
