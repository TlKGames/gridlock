import { laneOf } from '../src/server/game/ai/route';
import { vehicleBoxes } from '../src/server/game/ai/parking';
import { obbVsObb } from '../src/shared/sim/dynamic';
import { offset } from '../src/server/game/ai/wheelLift';
import { unhitch } from '../src/server/game/systems/hitching';
import assert from 'node:assert/strict';
import { World } from '../src/server/game/world';
import { pedIndex, vehicle, vehicleIndex } from '../src/shared/packs';
import { ResidentPool } from '../src/server/game/residentPool';
import { HouseholdParking } from '../src/server/game/householdParking';
import { createCensus, outAlone, scheduledLot } from '../src/server/game/census';
import { footDestination } from '../src/server/game/ai/commute';
import { updateAi } from '../src/server/game/ai/brain';
import { driveways, insideApron } from '../src/shared/world/driveway';
import { angleDiff, rectContains } from '../src/shared/math';
import { BTN, Mode } from '../src/shared/protocol';
import { towAxle } from '../src/shared/sim/wheelLift';
import { ZONES } from '../src/shared/packs';
import { hitchOffset, trailerCentre } from '../src/shared/sim/physics';
import { heavyImpound, impound } from '../src/shared/world/impound';
import { spawnVehicle, removeVehicle, spawnPed, seatPed } from '../src/server/game/factory';
import { mayEnter, obstructedTurn } from '../src/server/game/ai/junctions';
import { driveTo } from '../src/server/game/ai/driving';
import { processPlayers } from '../src/server/game/systems/players';
import type { Player } from '../src/server/game/entities';
import { activeTow, towStatus, updateTowing, recoveryMarker } from '../src/server/game/systems/towing';
import { updateVehicles, updateNpcPeds } from '../src/server/game/systems/movement';
import { resolveContacts } from '../src/server/game/systems/contacts';
import { updateTrailers } from '../src/server/game/systems/trailers';

const dt = 1/30;
{
  const w = new World(1337), yard = heavyImpound(w.city)!;
  const n = w.map.nearestNode(yard.x+160,yard.y-80);
  const rig = spawnVehicle(w,vehicleIndex('semi'),n.x,n.y,0,3,{owner:'player:test'});
  const driver = spawnPed(w,pedIndex('civilian'),n.x,n.y);
  const player = {id:1,pid:driver.id,ownerKey:'test',queue:[],send:()=>{},mode:Mode.Driver,bustT:0} as unknown as Player;
  w.players.set(1,player); driver.player = player; seatPed(w,driver,rig,0);
  const press = () => {player.queue.push([1,0,0,0,0,0,BTN.hitch,-1]); processPlayers(w,dt);};
  rig.body.vx=4; press(); assert.equal(rig.spec.id,'semi');
  rig.body.vx=0; rig.trailer=0.18;
  const centre = trailerCentre(rig.body,rig.spec,rig.trailer);
  press();
  const trailer = [...w.vehicles.values()].find(v => v.spec.hitchAs)!;
  assert.equal(rig.spec.id,'semi_cab'); assert.deepEqual([trailer.body.x,trailer.body.y],[centre.x,centre.y]);
  assert.equal(w.registry.get(trailer)?.owner,'player:test');
  const detached = new World(w.seed); detached.registry.load(structuredClone(w.registry.save()));
  assert.equal(detached.registry.find(rig.vin)?.model,'semi_cab');
  assert.deepEqual(detached.registry.find(trailer.vin)?.at,centre);
  const x = rig.body.x; rig.body.x += 9; press(); assert.equal(rig.spec.id,'semi_cab');
  rig.body.x=x; rig.body.angle=Math.PI; press(); assert.equal(rig.spec.id,'semi_cab');
  const pin = offset(trailer.body,trailer.spec.length/2);
  const lineUp = (yaw: number, gap: number, side: number) => {
    const angle = trailer.body.angle + yaw*Math.PI/180;
    const start = offset(pin,gap);
    const plate = {x:start.x-side*Math.sin(pin.angle),y:start.y+side*Math.cos(pin.angle),angle};
    Object.assign(rig.body,offset(plate,hitchOffset(vehicle('semi'))));
  };
  for (const [yaw,gap,side] of [[65,0,0],[0,0,1.8],[0,4,0]]) {
    lineUp(yaw,gap,side); press(); assert.equal(rig.spec.id,'semi_cab');
  }
  for (const yaw of [-32,32]) {
    lineUp(yaw,2.6,Math.sign(yaw)*1.1); press(); assert.equal(rig.spec.id,'semi');
    assert.equal(rig.trailer,trailer.body.angle);
    press(); assert.equal(rig.spec.id,'semi_cab');
  }
  Object.assign(rig.body,{x,y:n.y});
  rig.body.angle=0; press(); assert.equal(rig.spec.id,'semi');
  assert.equal(w.vehicles.size,1); assert.equal(w.registry.get(rig)?.freight?.vin,trailer.vin);
  const saved = new World(w.seed); saved.registry.load(structuredClone(w.registry.save()));
  const r = saved.registry.find(rig.vin)!; assert.equal(r.freight?.vin,trailer.vin); assert(!saved.registry.find(trailer.vin));
  press(); const again=[...w.vehicles.values()].find(v => v.spec.hitchAs)!;
  assert.equal(again.vin,trailer.vin); assert.equal(rig.seats[0],driver.id);
  // Another compatible cab can collect it. The trailer keeps its own title
  // and condition when carried by a differently owned vehicle.
  rig.body.x += 18;
  const replacement=spawnVehicle(w,vehicleIndex('semi_cab'),x,n.y,0,7,{owner:'house:8'});
  seatPed(w,driver,replacement,0);
  again.hp=377;
  press(); assert.equal(replacement.spec.id,'semi');
  assert.equal(w.registry.get(replacement)?.freight?.owner,'player:test');
  press();
  const released=w.registry.find(trailer.vin)!;
  assert.equal(released.hp,377); assert.equal(released.owner,'player:test');
}
console.log('Player Hitch control preserves both VINs through detachment, coupling and reload.');

// One open bay can take a loose trailer, but cannot start a two-piece rig call.
{
  const w = new World(1337), yard = heavyImpound(w.city)!;
  for (const bay of yard.longBays.slice(0,-1)) {
    const p = bay.pose;
    const parked = spawnVehicle(w,vehicleIndex('bus'),p.x,p.y,p.angle,2,{owner:'test:parked'});
    const r = w.registry.get(parked)!;
    assert(w.registry.parkHousehold(r,bay.spaces[0]));
    r.impoundBay = bay.spaces[0];
  }
  const a = w.map.nearestNode(yard.x+80,yard.y-80), b = w.map.nearestNode(yard.x-80,yard.y+80);
  const rig = spawnVehicle(w,vehicleIndex('semi'),a.x,a.y,0,1,{owner:'test:cab'});
  const loose = spawnVehicle(w,vehicleIndex('semi_trailer'),b.x,b.y,0,1,{owner:'test:trailer'});
  for (let tick=0;tick<26;tick++) { w.time=tick; w.rebuildHashes(); updateTowing(w,dt); }
  assert.equal(rig.spec.id,'semi');
  assert.equal(w.registry.get(rig)?.towReservation,undefined);
  assert.equal(w.registry.get(rig)?.trailerBay,undefined);
  assert.equal(w.registry.get(loose)?.towReservation,yard.bays.at(-1));
}

// An inaccessible reserved trailer must not monopolize the tractor. The other
// unit clears the abandoned bobtail before attending an unrelated intact rig.
{
  const w = new World(1337), yard = heavyImpound(w.city)!;
  const a = w.map.nearestNode(yard.x+90,yard.y+80), b = w.map.nearestNode(yard.x-80,yard.y+80);
  const other = spawnVehicle(w,vehicleIndex('semi'),b.x,b.y,0,1,{owner:'test:other'});
  const cab = spawnVehicle(w,vehicleIndex('semi'),a.x,a.y,0,1,{owner:'test:cab'});
  const blocked = unhitch(w,cab), reserved = w.registry.get(blocked)!;
  w.registry.reserveTow(reserved,yard.bays[0]);
  const free = spawnVehicle(w,vehicleIndex('semi_trailer'),a.x+25,a.y,0,1,{owner:'test:loose'});
  for (let tick=0; tick<=24; tick++) { w.time=tick; w.rebuildHashes(); updateTowing(w,dt); }
  assert.equal(reserved.towReservation,yard.bays[0]);
  assert.equal(w.registry.get(other)!.towReservation,undefined);
  assert(w.registry.get(cab)!.towReservation !== undefined && w.registry.get(free)!.towReservation !== undefined);
}

// An intact rig sits across the far row of the eastern industrial lot. The opposite
// side of its block has a road behind two warehouses, but no driveway there.
{
  const w = new World(1337), ways = driveways(w.map);
  // Found by shape, not id, so a layout change can't hand it a lot with no driveway.
  const warehousesBehind = (r: typeof w.city.lots[number]['rect']) => w.city.buildings.filter(b => b.kind === 'warehouse'
    && b.rect.x1 > r.x0 && b.rect.x0 < r.x1 && b.rect.y0 > r.y1 - 1 && b.rect.y0 < r.y1 + 15).length;
  const lot = w.city.lots.filter(l => l.use === 'parking' && ZONES[l.zone]?.id === 'industrial' && ways.get(l.id)?.fy === -1
    && l.rect.x1 - l.rect.x0 >= 26 && l.rect.y1 - l.rect.y0 >= 30 && warehousesBehind(l.rect) >= 2)
    .reduce((a, b) => b.rect.x1 > a.rect.x1 ? b : a);
  const gate = ways.get(lot.id)!;
  const cab = spawnVehicle(w,vehicleIndex('semi'),lot.rect.x1-5.9,lot.rect.y1-16.5,Math.PI/2,1,{owner:'test:rig'});
  cab.trailer = Math.PI-0.15;
  for (const [x,y] of [[gate.x-7.2,gate.y+7],[gate.x-7.2,gate.y+3.2],[gate.x-21,lot.rect.y1-5]]) {
    const parked = spawnVehicle(w,vehicleIndex('sedan'),x,y,0);
    seatPed(w,spawnPed(w,pedIndex('civilian'),x,y),parked,0);
  }
  const entered = new Set<number>(), cleared = new Set<number>(), reachedApron = new Set<number>();
  const junction = w.map.nearestNode(gate.x,gate.y), lastInBox = new Set<number>();
  const visits = new Map<number,number>();
  const apron = (b: typeof cab.body) => insideApron(gate,b.x,b.y) && (b.x-gate.x)*gate.fx+(b.y-gate.y)*gate.fy >= 0;
  let trailer: typeof cab | undefined;
  for (let tick=0; tick<30*540; tick++) {
    w.time += dt; w.rebuildHashes(); updateTowing(w,dt); updateVehicles(w,dt);
    updateTrailers(w,dt); w.rebuildHashes(); resolveContacts(w);
    for (const truck of w.vehicles.values()) {
      if (truck.spec.id !== 'wrecker' && truck.spec.id !== 'yardtractor') continue;
      if (cleared.has(truck.id)) continue;
      const b = truck.body;
      if (!entered.has(truck.id)) {
        if (apron(b)) reachedApron.add(truck.id);
        if (rectContains(lot.rect,b.x,b.y)) {
          assert(reachedApron.has(truck.id),'responders enter through the marked driveway');
          entered.add(truck.id);
        }
        const inBox = Math.hypot(b.x-junction.x,b.y-junction.y) < 12;
        if (inBox && !lastInBox.has(truck.id)) visits.set(truck.id,(visits.get(truck.id) ?? 0)+1);
        if (inBox) lastInBox.add(truck.id); else lastInBox.delete(truck.id);
      }
      const load = truck.wheelLoad && w.vehicles.get(truck.wheelLoad);
      if (!load) continue;
      assert(entered.has(truck.id));
      const facing = load.body.angle + (load.liftedEnd === -1 ? Math.PI : 0);
      assert(Math.abs(angleDiff(b.angle,facing)) <= Math.PI/3 + 0.01,'straighten before folding the load');
      for (const unit of [truck,load]) {
        const body = unit.body;
        assert(rectContains(lot.rect,body.x,body.y) || apron(body) || w.map.onRoad(body.x,body.y),
          'the loaded rig cannot leave over the rear or side of the lot');
        for (const end of [1,-1] as const) {
          if (unit.liftedEnd === end) continue;
          const axle = offset(body,towAxle(unit.spec,end));
          for (const side of [-1,1]) {
            const tyre = offset({...axle,angle:body.angle+Math.PI/2},side*unit.spec.width*0.45);
            const depth = (tyre.x-gate.x)*gate.fx + (tyre.y-gate.y)*gate.fy;
            if (depth >= 0 && depth <= gate.span) assert(insideApron(gate,tyre.x,tyre.y) || w.map.onRoad(tyre.x,tyre.y));
          }
        }
      }
      if (w.map.onRoad(b.x,b.y) && w.map.onRoad(load.body.x,load.body.y)) cleared.add(truck.id);
    }
    trailer ??= [...w.vehicles.values()].find(v => v.spec.hitchAs);
    if (trailer && w.registry.get(cab)?.slot && w.registry.get(trailer)?.slot) break;
  }
  assert.equal(cleared.size,2);
  assert([...visits.values()].every(n => n <= 1),'responders do not circle the incident junction');
  assert(trailer && w.registry.get(cab)?.slot && w.registry.get(trailer)?.slot);
  assert.notEqual(w.registry.get(cab)!.slot,w.registry.get(trailer)!.slot);
  console.log('Wrecker and yard tractor used the industrial driveway and delivered both loads.');
}

// Two separate calls across town. A trailer lies diagonally across an Ironworks
// junction, and the second rig has a stationary sedan behind it on Foundry Lane.
{
  const w = new World(1337);
  const junction=w.map.nearestNode(1699,454), road=w.map.nearestSegment(1906,752).seg;
  // Placed by the block, not a fixed x: the sedan sits far enough from the west junction for the
  // wrecker to clear the box behind it, and the cab stops short of the east one.
  const rig=spawnVehicle(w,vehicleIndex('semi'),road.x0+50,road.y0+road.width/2-1,0.08,3,{owner:'test:rig'});
  rig.trailer=0.12;
  const loose=spawnVehicle(w,vehicleIndex('semi_trailer'),junction.x-0.8,junction.y+3,-1.89,1,{owner:'test:loose'});
  for (const [type,x,y,angle] of [
    ['boxtruck',junction.x-1.7,junction.y-junction.wh/2-4.5,Math.PI/2],
    ['suv',junction.x-4.8,junction.y-junction.wh/2-4.5,Math.PI/2],
    ['sedan',rig.body.x-22,road.y0+1.8,0],
  ] as const) {
    const car=spawnVehicle(w,vehicleIndex(type),x,y,angle);
    seatPed(w,spawnPed(w,pedIndex('civilian'),x,y),car,0);
  }
  const cab=w.registry.get(rig)!, first=w.registry.get(loose)!;
  const states=new Set<string>();
  for (let i=0; i<30*750; i++) {
    if (i===180) removeVehicle(w,loose,true); // player leaves before dispatch
    w.time+=dt; w.rebuildHashes(); updateTowing(w,dt);
    const marker=recoveryMarker(w,'tractor')!;
    const shunter=[...w.vehicles.values()].find(v=>v.spec.id==='yardtractor')!;
    assert.deepEqual([marker.x,marker.y],[shunter.body.x,shunter.body.y]);
    states.add(marker.state);    if (cab.recoveryMate && !cab.slot) assert(rig.towedBy,'keep the truck intact until hooked');
    updateVehicles(w,dt); updateTrailers(w,dt); w.rebuildHashes(); resolveContacts(w);
    if (first.slot && cab.slot && cab.recoveryMate && w.registry.find(cab.recoveryMate)?.slot && marker.state==='standby') break;
  }
  assert(first.slot && cab.slot && cab.recoveryMate && w.registry.find(cab.recoveryMate)?.slot,[first.slot,cab.slot,cab.recoveryMate && w.registry.find(cab.recoveryMate)?.slot,towStatus(w,true),towStatus(w,true,true)].join(' | '));
  assert.equal(new Set([first.slot,cab.slot,w.registry.find(cab.recoveryMate)!.slot]).size,3);
  assert.deepEqual(states,new Set(['standby','responding','hauling','returning']));
  console.log('Recovered the offscreen trailer and the curbside rig into three bays with both units tracked.');
}

const w = new World(1337), yard=heavyImpound(w.city)!, regular=impound(w.city)!;
assert.equal(yard.bays.length,4);
for(const bay of yard.longBays.slice(0,2)) {
  const p=bay.pose,v=spawnVehicle(w,vehicleIndex('bus'),p.x,p.y,p.angle,2,{owner:'test:parked'});
  assert(w.registry.parkHousehold(w.registry.get(v)!,bay.spaces[0]));
  w.registry.get(v)!.impoundBay=bay.spaces[0];
}
const n = w.city.nodes.filter(n => n.segs.length===4 && n.stopAxis==='all' && !n.lights)
  .sort((a,b)=>Math.hypot(a.x-yard.x,a.y-yard.y)-Math.hypot(b.x-yard.x,b.y-yard.y))[0];
const census = createCensus(w.city,w.seed);
// Nearest household with an adult at home right now, so whoever collects the rig is not off at a distant job.
const atHome = census.households.filter(h => census.residents.some(r => r.household===h.id && !r.deceased &&
  outAlone(r) && scheduledLot(census,r,w.gameMinutes)===h.lot));
const home = atHome.reduce((a,b) => {
  const distance=(id:number) => { const p=footDestination(w,id).entrance; return Math.hypot(p.x-yard.x,p.y-yard.y); };
  return distance(a.lot)<distance(b.lot) ? a : b;
});
const rig = spawnVehicle(w,vehicleIndex('semi'),n.x,n.y,0,2,{owner:'house:'+home.id});
const smallNode = w.map.nearestNode(regular.x+160,regular.y-80);
const small=spawnVehicle(w,vehicleIndex('suv'),smallNode.x,smallNode.y,0.67,1,{owner:'test:flatbed'});
const cab = w.registry.get(rig)!;
// The taxi waits southbound on the north arm. Not on the arm the cab faces: the wrecker comes up
// that one to its front, and a car held at the stop line there would leave it no way in. Not on the
// west arm either: the trailer lies along it.
const crossing = spawnVehicle(w,vehicleIndex('taxi'),n.x-1.8,n.y-23,Math.PI/2,2,{publicService:true});
const motorist = spawnPed(w,pedIndex('civilian'),crossing.body.x,crossing.body.y);
seatPed(w,motorist,crossing,0);
let passed = false, waited = false, admitted = false;
let checkpoint: ReturnType<typeof w.registry.save> | undefined;
let separate = '', twoClaims = false, concurrent = false, cabTowed = false, freightTowed = false;
for(let i=0;i<30*700;i++) {
  w.time+=dt; w.rebuildHashes();
  const route = [{x:n.x-1.8,y:n.y+10}];
  admitted ||= !obstructedTurn(w,crossing,n,route,true) && mayEnter(w,crossing,n,'v',route[0],false,route);
  if (admitted) driveTo(w,crossing,motorist,n.x-1.8,n.y+38,dt,{ram:false,speed:5,stopAt:1});
  else { waited=true; crossing.ctl.handbrake=true; }
  if (crossing.body.y > n.y+12) passed = true;
  updateTowing(w,dt); updateVehicles(w,dt); updateTrailers(w,dt); w.rebuildHashes(); resolveContacts(w);
  concurrent ||= !!activeTow(w) && !!activeTow(w,true);
  if (!twoClaims && cab.trailerBay!==undefined) {
    assert(cab.towReservation!==undefined && cab.towReservation!==cab.trailerBay);
    const reload=new World(w.seed); reload.registry.load(structuredClone(w.registry.save())); updateTowing(reload,dt);
    assert.equal(reload.registry.find(cab.vin)?.trailerBay,cab.trailerBay);
    twoClaims=true;
  }
  if (!separate && cab.recoveryMate) assert(rig.towedBy, 'rig splits only when the wheel lift has its cab');
  separate ||= cab.recoveryMate ?? '';
  const trailer = separate && w.registry.liveVehicle(separate);
  cabTowed ||= !!rig.towedBy;
  if (!checkpoint && rig.towedBy && cab.impoundBay!==undefined && separate) checkpoint=structuredClone(w.registry.save());
  freightTowed ||= !!trailer && !!trailer.towedBy && w.vehicles.get(trailer.towedBy)?.spec.id==='yardtractor';
  if (cab.slot && separate && w.registry.find(separate)?.slot && w.registry.get(small)?.slot) break;
}
assert(twoClaims && concurrent && cabTowed && freightTowed,'both units collect their part and the flatbed also dispatches');
assert(waited && passed,'waiting traffic crosses the reopened intersection');
assert(cab.slot && separate && w.registry.find(separate)?.slot && w.registry.get(small)?.slot,'all three deliveries complete');
assert(checkpoint);
const restart = new World(w.seed);
restart.registry.load(checkpoint);
const savedCab=restart.registry.find(cab.vin)!, savedTrailer=restart.registry.find(separate)!;
assert(savedCab.towReservation!==undefined && savedTrailer.towReservation!==undefined);
assert.notEqual(savedCab.towReservation,savedTrailer.towReservation);
assert.equal(savedCab.recoveryMate,savedTrailer.vin);
assert.deepEqual(savedTrailer.at,checkpoint.find(r=>r.vin===savedTrailer.vin)!.at);
updateTowing(restart,dt);
assert(activeTow(restart,true),'an interrupted rig call resumes after loading');
console.log('Abandoned rig cleared a four-way stop, with cab, trailer and flatbed load delivered to separate bays.');

const delivered = structuredClone(w.registry.save());
const cabVin = cab.vin;
const deliveredAt = w.time;
let originalDriver: number | undefined;
const pickup = (world: World, traffic: boolean) => {
  const lot = heavyImpound(world.city)!;
  const household = world === w ? census : createCensus(world.city,world.seed);
  const pool = new ResidentPool(world,household,new HouseholdParking(world,household));
  const record = world.registry.find(cabVin)!;
  const truck = world.registry.show(record);
  const road = world.map.nearestSegment(lot.x,lot.y).seg;
  const lane = laneOf(world,road,1,road.lanes-1);
  let follower: ReturnType<typeof spawnVehicle> | undefined, passing: typeof follower;
  let joined = false, waited = false, clear = false;
  for(let i=0; i<30*400; i++) {
    world.time+=dt; world.rebuildHashes();
    if(i%15===0) pool.update();
    const {x,y}=truck.body;
    updateAi(world,dt); updateNpcPeds(world,dt); updateTowing(world,dt);
    updateVehicles(world,dt); updateTrailers(world,dt); world.rebuildHashes(); resolveContacts(world);
    if (record.freight?.vin !== separate) { assert(!joined); continue; }
    assert.equal(world.peds.get(truck.seats[0])?.resident?.household,home.id);
    assert.equal(truck.vin,cabVin);
    if (!joined) {
      const resident = world.peds.get(truck.seats[0])!.resident!;
      originalDriver ??= resident.id;
      assert.equal(resident.id,originalDriver);
      assert.equal(truck.departureBay,undefined);
      assert.equal(record.slot,undefined);
      assert.equal(record.impoundBay,undefined);
      assert(!world.registry.find(separate));
      if (traffic) {
        const approach = (x: number) => {
          const car=spawnVehicle(world,vehicleIndex('sedan'),x,lane.sy,0,2,{publicService:true});
          seatPed(world,spawnPed(world,pedIndex('civilian'),x,lane.sy),car,0);
          return car;
        };
        passing=approach(lot.x-10);
        follower=approach(lane.sx);
      }
      joined=true;
    } else if (!clear) assert(Math.hypot(truck.body.x-x,truck.body.y-y)<0.25,'continuous yard movement');
    const driver=world.peds.get(truck.seats[0])!;
    const boxes=vehicleBoxes(truck.spec,truck.body,truck.trailer);

    if(follower) {
      const other=world.peds.get(follower.seats[0])!;
      waited ||= other.ai?.drive?.why==='yield to tow truck' && Math.hypot(follower.body.vx,follower.body.vy)<0.2;
      for (const v of [follower,passing!]) {
        const car=vehicleBoxes(v.spec,v.body)[0];
        assert(!boxes.some(box=>obbVsObb(box,car)));
      }
      if (!clear) assert(follower.body.x < boxes[1].x,'following car waits behind the reversing trailer');
    }
    if(!clear && driver.ai?.drive &&
       boxes.every(b=>world.map.onRoad(b.x,b.y) && b.y+Math.abs(Math.sin(b.angle))*b.hl+Math.abs(Math.cos(b.angle))*b.hw < lot.y)) {
      if (passing) assert(passing.body.x > lot.x+3,'traffic already in the gate clears first');
      clear=true;
      console.log(world===w ? 'Live' : traffic ? 'Reload with traffic' : 'Reload', 'rig clear in', (i*dt).toFixed(2), 'seconds');
    }
    if(clear && (!follower || (waited && follower.body.x>lot.x+3))) {
      if (traffic) console.log('Waiting car passed the gate in', (i*dt).toFixed(2), 'seconds from dispatch');
      return;
    }
  }
  assert.fail(JSON.stringify({joined,clear,waited,body:truck.body}));
};
function reloaded() {
  const world=new World(w.seed);
  world.time=deliveredAt;
  world.registry.load(structuredClone(delivered));
  for(const r of world.registry.registrations()) if(r.impoundBay!==undefined) world.registry.show(r);
  return world;
}
pickup(w,false);
pickup(reloaded(),false);
pickup(reloaded(),true);
