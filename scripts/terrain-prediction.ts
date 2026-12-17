// Two live room seats with an independent client collision map. Delay both
// input and snapshots and replay a burst of queued packets in order.
import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { spawnVehicle,seatPed } from '../src/server/game/factory';
import { vehicleIndex } from '../src/shared/packs';
import { Mode, TICK_HZ, type InputMsg, type S2C } from '../src/shared/protocol';
import { CityMap,generateCity } from '../src/shared/world/city';
import { StaticWorld } from '../src/shared/world/collision';
import { prepareFlood,setFlood } from '../src/shared/world/flood';
import { setTide } from '../src/shared/world/coastHeight';
import { setWeather } from '../src/server/game/systems/weather';
import { stormStep } from '../src/server/game/systems/stormSurge';
import { Predictor } from '../src/client/game/predict';
import { offshore, LAND_SIGHT } from '../src/shared/sim/offshore';

for(const seed of [1337,42]){
  const room=new Room('BOAT',seed,undefined,7),w=room.world;
  const inbox: {due:number;msg:Extract<S2C,{t:'s'}>}[]=[];
  let tick=0,seen=0;
  const driver=room.join('Captain',{send(data){
    if(!data.startsWith('{"t":"s",'))return;
    const due=tick>=180 && tick<198?198:tick+3;
    inbox.push({due,msg:JSON.parse(data)});
  },close(){}});
  const other=room.join('Passenger',{send(data){if(data.startsWith('{"t":"s",'))seen++;},close(){}});
  room.stop();
  if(typeof driver==='string'||typeof other==='string')throw Error('Join failed');
  const boat=spawnVehicle(w,vehicleIndex('speedboat'),350,-100,-Math.PI/2);
  for(const [i,pl] of [driver,other].entries()){
    seatPed(w,w.peds.get(pl.pid)!,boat,i);
    pl.mode=i?Mode.Passenger:Mode.Driver;
  }
  const city=generateCity(seed,{suburbanLayout:2,landscape:w.city.landscape});
  const map=new CityMap(city),pred=new Predictor(new StaticWorld(city),map);
  pred.clock=()=>tick*1000/TICK_HZ;
  w.gameMinutes=seed===1337?720:1080;
  assert(setWeather(w,'storm'));
  for(let i=0;i<120;i++)stormStep(w,.5);
  const inputs:InputMsg[]=[];
  let max=0,corrections=0,received=0,seq=0;
  for(;tick<360;tick++){
    if(inputs.length>=3)driver.queue.push(inputs.shift()!);
    room.tick();
    while(inbox.length && inbox[0].due<=tick){
      const {msg}=inbox.shift()!;
      assert.equal(msg.you.mode,Mode.Driver);
      assert(msg.flood);
      setTide(city,msg.gt);
      setFlood(city,msg.flood);
      prepareFlood(map);
      const {x,y}=pred.body,active=pred.active;
      pred.reconcile(msg.you,msg.ack);
      if(active){
        const error=Math.hypot(pred.body.x-x,pred.body.y-y);
        max=Math.max(max,error);
        if(error>.05)corrections++;
      }
      received++;
    }
    if(pred.active){
      const input:InputMsg=[++seq,0,0,1,Math.sin(tick/24)*.08,0,0,-1];
      pred.apply(input);
      inputs.push(input);
    }
  }
  const distance=offshore(boat.body.x,boat.body.y);
  console.log({seed,distance,max,corrections,received,seen});
  assert(distance>LAND_SIGHT && received>170 && seen>=received && max<.5);
}
