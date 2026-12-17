// Run separately from browser and regression jobs to avoid CPU contention.
// node --expose-gc --import tsx scripts/terrain-audit.ts 1337
import assert from 'node:assert/strict';
import { setImmediate as yieldTurn } from 'node:timers/promises';
import { PerformanceObserver, type PerformanceEntry } from 'node:perf_hooks';
import { gcOverlap } from './stallTrace';
import { Room } from '../src/server/room';
import { setWeather } from '../src/server/game/systems/weather';
import { stormStep } from '../src/server/game/systems/stormSurge';
import { closedRoad, floodWire } from '../src/shared/world/flood';
import { seaHeight } from '../src/shared/world/coastHeight';
import { at } from '../src/shared/world/marinas';
import { Rng } from '../src/shared/rng';
import { TICK_HZ } from '../src/shared/protocol';
import { slotText, store } from './saveStore';

const seed=Number(process.argv[2]??1337);
assert(Number.isSafeInteger(seed) && global.gc,'Supply an integer seed and enable --expose-gc');
const rng=new Rng(seed);
Math.random=()=>rng.next();
const room=new Room('WATR',seed,undefined,7),w=room.world;
const counts=[0,0,0];
for(const [i,name] of ['Quay','Hospital','River'].entries()){
  const pl=room.join(name,{send(data){if(data.startsWith('{"t":"s",'))counts[i]++;},close(){}});
  if(typeof pl==='string')throw Error(pl);
  if(i!==1)Object.assign(w.peds.get(pl.pid)!.body,at(w.map.marinas[i],0,-2));
}
room.stop();
const heap=()=>Math.round(process.memoryUsage().heapUsed/1048576);
const round=(n:number)=>Math.round(n*100)/100;
const closed=()=>w.city.segs.filter(s=>closedRoad(w.city,s)).length;
const collected=async()=>{await yieldTurn();global.gc!();return heap();};
const collections:PerformanceEntry[]=[];
const observer=new PerformanceObserver(batch=>collections.push(...batch.getEntries()));
observer.observe({entryTypes:['gc']});
const checkpoints: (()=>void)[]=[];
const residents=room.census.residents.length;
console.log({seed,residents,heapMiB:await collected()});
for(const [label,time,sky] of [
  ['day',720,'clear'],['night',0,'clear'],['onset',720,'storm'],
  ['peak',720,'storm'],['ebb',1080,'storm'],['return',720,'clear']
] as const){
  w.gameMinutes=time;
  assert(setWeather(w,sky));
  // Only fast-forward water between plateaus. The onset runs in real ticks.
  if(label==='peak'||label==='ebb'||label==='return'){
    for(let j=0;j<300;j++)stormStep(w,.5);
  }
  const before=counts.slice(),samples:number[]=[],late:Record<string,number>={};
  const misses:{tick:number;start:number;ms:number;phase:string;phaseMs:number;cpuMs:number}[]=[];
  let thread=0,peakHeap=heap(),last=0,largest=0,phase='',worst=0,where='',part=0,index=0;
  function mark(key:string){
    const now=performance.now(),dt=now-last;
    if(dt>largest){phase=key;largest=dt;}
    last=now;
  }
  for(let i=0;i<15*TICK_HZ;i++){
    largest=0;
    const cpu=process.threadCpuUsage();
    const start=last=performance.now();
    room.tick(mark);
    mark('tail');
    const elapsed=last-start;
    const spent=process.threadCpuUsage(cpu);
    thread+=(spent.user+spent.system)/1000;
    samples.push(elapsed);
    if(elapsed>33){
      late[phase]=(late[phase]??0)+1;
      misses.push({cpuMs:round((spent.user+spent.system)/1000),tick:i,start,ms:elapsed,phase,phaseMs:round(largest)});
    }
    if(elapsed>worst){worst=elapsed;part=largest;where=phase;index=i;}
    if(i%TICK_HZ===0){peakHeap=Math.max(peakHeap,heap());await yieldTurn();}
  }
  await yieldTurn();
  await yieldTurn();
  collections.push(...observer.takeRecords());
  collections.sort((a,b)=>a.startTime-b.startTime);
  for(const {start,ms,...row} of misses){
    console.log('LATE',JSON.stringify({seed,label,...row,ms:round(ms),gcMs:round(gcOverlap(start,ms,collections))}));
  }
  collections.length=0;
  samples.sort((a,b)=>a-b);
  const percentile=(q:number)=>round(samples[Math.ceil(samples.length*q)-1]);
  const sent=counts.map((n,i)=>n-before[i]);
  assert(sent.every(n=>n>0 && n===sent[0]));
  assert.equal(w.players.size,3);
  if(label==='peak')assert(closed()>0);
  if(label==='return')assert.equal(floodWire(w.city),undefined);
  console.log(JSON.stringify({seed,label,ticks:samples.length,threadMean:round(thread/samples.length),p95:percentile(.95),p99:percentile(.99),
    worst:round(worst),index,where,part:round(part),late,peakHeap,retained:await collected(),
    peds:w.peds.size,vehicles:w.vehicles.size,sent,sea:round(seaHeight(w.city)),closed:closed()}));
  if(label==='peak'||label==='return'){
    await room.persist();
    const text=slotText('WATR','current')!,level=floodWire(w.city),minutes=w.gameMinutes;
    const total=room.census.residents.length,closures=closed();
    // Keep the second world out of the heap and tick measurements.
    checkpoints.push(()=>{
      store.putSync('LOAD','bayhaven',text,JSON.parse(text).version);
      const loaded=new Room('LOAD',seed,undefined,undefined,undefined,true);
      loaded.stop();
      const city=loaded.world.city;
      assert.deepEqual(floodWire(city),level);
      assert.equal(loaded.world.gameMinutes,minutes);
      assert.equal(city.segs.filter(s=>closedRoad(city,s)).length,closures);
      assert.equal(loaded.census.residents.length,total);
      console.log('Reload',label,Buffer.byteLength(text),'bytes');
    });
  }
}
observer.disconnect();
for(const verify of checkpoints)verify();
