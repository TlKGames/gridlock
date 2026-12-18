import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { WebSocket } from 'ws';

type Message = { t: string; [key: string]: unknown };
class Socket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  bufferedAmount = 0;
  readonly got: Message[] = [];
  send(data: string, done?: (error?: Error) => void): void {
    const msg = JSON.parse(data) as Message;
    this.got.push(msg); this.emit('sent', msg); done?.();
  }
  ping(data: string): void { this.emit('pong', Buffer.from(data)); }
  close(): void { if (this.readyState === 3) return; this.readyState = 3; this.emit('close'); }
  terminate(): void { this.close(); }
  say(msg: object): void { this.emit('message', Buffer.from(JSON.stringify(msg))); }
  welcome(): Promise<Message> {
    return new Promise((resolve, reject) => {
      const finish = (msg: Message) => {
        if (msg.t !== 'welcome' && msg.t !== 'reject') return;
        clearTimeout(timer); this.off('sent', finish);
        if (msg.t === 'reject') reject(new Error(String(msg.reason))); else resolve(msg);
      };
      const timer = setTimeout(() => { this.off('sent', finish); reject(new Error('Worker join timed out')); }, 60_000);
      this.on('sent', finish);
    });
  }
}
import { Lobby } from '../src/server/lobby';
import { PROTOCOL_VERSION } from '../src/shared/protocol';
import { hi } from './players';
import { VEHICLES } from '../src/shared/packs';
import { spawnVehicle,seatPed } from '../src/server/game/factory';
import { bearing,edge,opposite,point,terrain, type Exit } from '../src/shared/world/frontier';
import type { LocalRoom } from '../src/server/roomHost';
import { loadRoom } from './saveStore';
import { stepVehicle,newBody,emptyControls } from '../src/shared/sim/physics';
let lobby=new Lobby();
async function enter(name:string,code:string,create=false){
  const s=new Socket();
  // Independent drivers have independent room-opening allowances.
  lobby.attach(s as unknown as WebSocket, name);
  const welcome=s.welcome();
  s.say({t:'hello',v:PROTOCOL_VERSION,universe:'bayhaven',room:code,create,settings:{landscape:{generation:{seed:1,version:1}}},resume:!create,...hi(name)});
  await welcome;
  const r=(lobby as unknown as {rooms:Map<string,LocalRoom>}).rooms.get(code)!.room;
  r.stop();
  const pl=[...r.world.players.values()].find(p=>p.name===name)!;
  const ped=r.world.peds.get(pl.pid)!;
  return {s,r,pl,ped};
}
type Seat=Awaited<ReturnType<typeof enter>>;
function drive(a:Seat,movement:string,exit:Exit){
  const w=a.r.world,angle=bearing(exit.side);
  const pos=point(exit.side,exit.at,355);
  const type=VEHICLES.findIndex(v=>v.movement===movement&&!v.trailer);
  const v=w.vehicles.get(a.ped.vehicle)??spawnVehicle(w,type,pos.x,pos.y,angle,1);
  Object.assign(v.body,pos,{angle,alt:movement==='plane'?95:0,vx:22*Math.cos(angle),vy:22*Math.sin(angle)});
  v.hp=87;v.fuel=63;
  seatPed(w,a.ped,v,0);
  return v;
}
async function cross(a:Seat,exit:Exit){
  const w=a.r.world;
  a.r.crossing.tick();
  w.time+=6;
  a.r.crossing.tick();
  assert(a.s.got.some(m=>m.t==='border'&&m.side===exit.side));
  a.s.say({t:'cross',side:exit.side});
  for(let i=0;i<200 && !a.s.got.some(m=>m.t==='travel');i++)await new Promise(resolve=>setTimeout(resolve,50));
  const code=a.s.got.find(m=>m.t==='travel')?.code;
  assert(typeof code==='string','No redirect '+exit.kind+' '+JSON.stringify(a.s.got.filter(m=>m.t==='msg'||m.t==='border').slice(-3)));
  a.s.close();
  return code;
}
try{
  const a=await enter('Captain','PORT',true),friend=await enter('Friend','PORT');
  const rules={friendlyFire:false,oneLife:true,jailTime:true,bail:false,viewFirst:false,viewChase:false,compassPlayers:false};
  a.s.say({t:'settings',settings:rules});
  const original={...a.r.world.settings};
  assert.equal(original.oneLife,true);
  const exits=a.r.world.city.exits!;
  const sea=exits.find(e=>e.kind==='ocean')!;
  a.r.world.calendarShift=271-a.r.world.gameDay;
  a.r.world.gameMinutes=755;
  a.r.world.weather={from:1,to:2,t:.6,until:a.r.world.time+200};
  const outbound=drive(a,'boat',sea);
  outbound.radio=3;
  const vin=outbound.vin;
  const code=await cross(a,sea);
  assert.equal(friend.r.size,1);
  assert.equal(loadRoom('PORT')?.atlas?.links[sea.side]?.code,code);
  assert.equal(loadRoom(code)?.atlas?.incoming[0].ride.vin,vin);
  const inherited=loadRoom(code)!.settings!;
  assert(inherited.landscape?.generation, "new town must save its generated map");
  assert.deepEqual(inherited,{...original,landscape:inherited.landscape});
  assert.notEqual(inherited.landscape.generation?.seed,original.landscape.generation?.seed);
  friend.s.close();
  await lobby.closeAll();
  lobby=new Lobby();
  const b=await enter('Captain',code);
  const boat=b.r.world.vehicles.get(b.ped.vehicle)!;
  assert.equal(b.r.world.calendarDay,271);
  assert.equal(b.r.world.gameMinutes,755);
  assert.equal(b.r.world.weather.to,2);
  assert.equal(b.r.world.weather.from,1);
  assert.equal(b.r.world.weather.until-b.r.world.time,194); // cross advances the departure clock six seconds
  assert.equal(boat.radio,3);
  assert(b.s.got.some(m=>m.t==='radio'&&m.vid===boat.id&&m.station===3));
  assert(!b.s.got.some(m=>m.t==='msg'&&m.text==='Captain joined'));
  assert.equal(boat.vin,vin);assert.equal(boat.hp,87);assert.equal(boat.fuel,63);
  const back=edge(b.r.world.city,boat.body.x,boat.body.y)!.exit;
  assert.equal(back.side,opposite(sea.side));assert.equal(back.kind,'ocean');
  assert.equal(terrain(b.r.world.seed)[b.r.world.city.exits!.indexOf(back)],'ocean');
  // Local host edits in a neighboring town must never overwrite the original on a return trip.
  b.s.say({t:'settings',settings:{bail:true,friendlyFire:true}});
  assert(b.r.world.settings.bail);
  b.r.world.gameMinutes=780;
  drive(b,'boat',back);
  assert.equal(await cross(b,back),'PORT');
  const c=await enter('Captain','PORT');
  assert.deepEqual(c.r.world.settings,original);
  assert.equal(c.r.world.gameMinutes,780);
  assert.equal(c.r.world.vehicles.get(c.ped.vehicle)?.vin,vin);
  const other=await enter('Friend','PORT');
  drive(other,'boat',sea);
  assert.equal(await cross(other,sea),code);
  assert.equal(loadRoom(code)?.settings?.bail,true);
  for(const exit of exits.filter(e=>e.kind!=='ocean')){
    const movement=exit.kind==='forest'?'wheels':'plane';
    const rider=await enter(exit.kind,'PORT');
    const v=drive(rider,movement,exit);
    if (movement==='wheels') {
      const reg=rider.r.world.registry.get(v)!;
      assert(reg.taken);
      reg.reported=true;
    }
    const angle=bearing(exit.side);
    const body=newBody(0,0,angle);
    Object.assign(body,point(exit.side,exit.at,-86),{alt:movement==='plane'?96:0,vx:32*Math.cos(angle),vy:32*Math.sin(angle)});
    for(let i=0;i<900;i++)stepVehicle(body,v.spec,{...emptyControls(),throttle:1},1/30,rider.r.world.statics,true);
    const end=edge(rider.r.world.city,body.x,body.y);
    assert(end && end.d>=375 && end.d<390 && !body.crashed,JSON.stringify({end,body}));
    const destination=await cross(rider,exit);
    const arrived=await enter(exit.kind,destination);
    const ride=arrived.r.world.vehicles.get(arrived.ped.vehicle)!;
    assert.equal(ride.vin,v.vin);
    const entry=edge(arrived.r.world.city,ride.body.x,ride.body.y)!.exit;
    assert.equal(entry.kind,exit.kind);assert.equal(entry.side,opposite(exit.side));
    if (movement==='wheels') {
      const target=arrived.r.world;
      assert(target.registry.hot(arrived.ped,ride));
      await arrived.r.persist();
      arrived.s.close();
      const resumed=await enter(exit.kind,destination);
      const current=target.vehicles.get(resumed.ped.vehicle)!;
      assert.equal(current?.vin,v.vin);
      assert(target.registry.hot(resumed.ped,current));
      resumed.s.close();
      // A confirmed deletion allows the original town to replace just this link.
      assert.equal(await lobby.deleteGame(destination,arrived.pl.character!.id,'Test destination'),null);
      const next=await enter('NewDriver','PORT');
      const car=drive(next,movement,exit);
      const record=next.r.world.registry.get(car)!;
      record.reported=record.disguised=true;
      const replacement=await cross(next,exit);
      assert.notEqual(replacement,destination);
      assert.equal(loadRoom(replacement)?.settings?.bail,false);
      assert.equal(loadRoom('PORT')?.atlas?.links[exit.side]?.code,replacement);
      const again=await enter('NewDriver',replacement);
      const moved=again.r.world.registry.find(car.vin);
      assert(moved?.reported && moved.disguised && moved.taken);
      again.s.close();
    } else arrived.s.close();
  }
  c.s.close();
  console.log('Independent travel, saved links, ocean round trip, mountain flight and forest interstate passed');
}finally{await lobby.closeAll();}
