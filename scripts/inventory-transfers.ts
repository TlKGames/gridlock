import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { localEnv } from '../src/server/db/roomStorage';
import { generationFor } from '../src/shared/landscape';
import { itemIndex, weaponIndex } from '../src/shared/packs';
import * as G from '../src/server/game/items/gear';
import { giveGun, gunsIn, stowThing } from '../src/server/game/items/gearGuns';
import { moveThing, quick, equip } from '../src/server/game/items/gearMove';
import { saveGear, loadGear } from '../src/server/game/items/gearSave';
import { spotFor } from '../src/client/hud/inventory/place';

const seed = 3737617447;
const landscape = { elevation:100, coast:0, river:65, generation:generationFor(seed, {}, 'plains') };
const room = new Room('PACK', seed, undefined, 1, 14, false, {...localEnv('PACK'), landscape});
const a = room.join('Sender', {send(){},close(){}});
const b = room.join('Buyer', {send(){},close(){}});
room.stop();
assert(typeof a !== 'string' && typeof b !== 'string');
const w = room.world, p = w.peds.get(a.pid)!, q = w.peds.get(b.pid)!;
const {x,y} = p.body;
Object.assign(q.body,{x,y});
a.gear = G.newGear();
b.gear = G.newGear();
a.cash = a.bank = b.bank = 0;
b.cash = 100;
const all = (gear:G.Gear) => [...G.accessible(gear)].map(({t})=>t);
const reload = (gear:G.Gear) => loadGear(saveGear(loadGear(saveGear(gear))));
const pack = (gear:G.Gear,id:string) => assert.equal(G.stowItem(G.carried(gear),itemIndex(id),1,{gear,bought:true}),1);
for (const id of ['hiking_pack','daypack','schoolbag','sandwich']) pack(a.gear,id);
const [outer,middle,inner,lunch] = all(a.gear);
for (const [child,parent] of [[middle,outer],[inner,middle],[lunch,inner]]) {
  assert.equal(moveThing(a.gear,null,child.u,{box:`bag:${parent.u}`,g:0,x:0,y:0,r:0}),null);
}
pack(b.gear,'hiking_pack');
pack(b.gear,'sandwich');
b.gear.pockets[0].at[0].x = 1;
const before = structuredClone([a.gear,b.gear]);
room.onMessage(a,{t:'item',op:'give',u:outer.u,to:b.id,n:1});
assert.deepEqual([a.gear,b.gear],before);
const sale = () => {
  room.onMessage(a,{t:'item',op:'offer',u:outer.u,n:1,to:b.id,price:20});
  const offer = room.items.trades.offerTo(b)!;
  room.onMessage(b,{t:'item',op:'accept',offerId:offer.id});
}
sale();
assert.deepEqual([a.gear,b.gear],before);
assert.equal(b.cash,100);
assert.equal(a.cash+a.bank,0);
assert.deepEqual(all(reload(a.gear)).map(G.nameOf),all(a.gear).map(G.nameOf));

// Build the exact illegal layout old automatic transfers wrote.
const legacy = structuredClone(b.gear);
const worn = legacy.slots.backpack!;
assert(!G.isGun(worn) && worn.grids);
assert(G.placeIn(worn.grids,structuredClone(outer)));
const recovered = reload(legacy);
assert.equal(all(recovered).length,6);
assert(all(recovered).every(G.isBought));
assert(all(recovered).every(t=>G.bagHeight(t)<=3));
// With no alternative space the original contents remain available for removal.
for (const grid of G.carried(legacy)) {
  while (G.placeIn([grid],{i:itemIndex('sandwich'),u:G.newU(),n:1,bought:true})) {}
}
const full = reload(legacy);
assert.equal(all(full).length,all(legacy).length);
assert(all(full).every(G.isBought));
assert.equal(G.bagHeight(full.slots.backpack!),4);
const savedInner = all(full).find(t=>!G.isGun(t) && t.i===itemIndex('schoolbag'))!;
assert.equal(G.takeOff(full,savedInner.u),savedInner);
assert.equal(G.bagHeight(full.slots.backpack!),3);

// A water drop must leave the whole bag in place. A dry drop remains
// available until the other player has a legal place to carry it.
Object.assign(p.body,{x:270,y:1590});
assert(w.map.isWater(p.body.x,p.body.y));
const drop = (u:number) => room.onMessage(a,{t:'item',op:'drop',u,n:1});
const count = w.pickups.size;
drop(outer.u);
assert.equal(w.pickups.size,count);
assert.deepEqual(a.gear,before[0]);
Object.assign(p.body,{x,y});
drop(outer.u);
const pickup = [...w.pickups.values()].find(k=>k.inside && k.droppedBy===p.id)!;
assert(pickup);
room.items.update();
assert(w.pickups.has(pickup.id));
assert.deepEqual(b.gear,before[1]);
b.gear.pockets[0].at[0].x = 0;
room.items.update();
assert(!w.pickups.has(pickup.id));
assert.equal(all(reload(b.gear)).length,6);
const view = room.items.view(b);
const held = view.pockets[0].at.find(t=>t[3].inside)![3];
assert(!spotFor(view,{t:held,u:held.u,r:false},{box:'backpack',g:0,x:0,y:0,px:0,py:0}).ok);

[a.gear,b.gear]=structuredClone(before);
b.gear.pockets[0].at[0].x=0;
sale();
assert.equal(a.cash+a.bank,20);
assert.equal(b.cash,80);
assert.equal(all(a.gear).length,0);
assert.equal(all(reload(b.gear)).length,6);

// Stepping away clears droppedBy. The true ammo total must outlive that flag.
q.body.x+=18;
const pistol=weaponIndex('pistol');
for (const rounds of [0,1,14,15,16,50]) {
  a.gear=G.newGear();
  giveGun(a.gear,p,pistol,rounds,true);
  drop(gunsIn(a.gear)[0].u);
  p.body.x+=5; room.econ.update(); p.body.x-=5; room.econ.update();
  const [gun]=gunsIn(reload(a.gear));
  assert.equal(gun.h.clip+gun.h.ammo,rounds);
  assert(gun.h.bought);
}
pack(a.gear,'daypack');
const bag = a.gear.slots.backpack!;
assert.equal(equip(a.gear,null,bag.u),null);
const gun = gunsIn(a.gear)[0];
assert.equal(moveThing(a.gear,null,gun.u,{box:`bag:${bag.u}`,g:0,x:0,y:0,r:0}),null);
giveGun(a.gear,p,pistol,2,true);
assert.equal(gunsIn(reload(a.gear)).length,1);
assert.equal(gun.h.ammo+gun.h.clip,52);
const stash=G.newGrid([5,4]);
const incoming = structuredClone(bag); incoming.u = G.newU();
assert(G.placeIn([stash],incoming));
assert.match(quick(a.gear,stash,incoming.u)!,/weapon/);
assert.equal(stash.at.length,1);
assert.equal(stowThing(a.gear,structuredClone(bag)),0);
console.log('Nested transfers, paid sales, two reloads, legacy recovery, water drops, pickup, ammo and ownership passed');
