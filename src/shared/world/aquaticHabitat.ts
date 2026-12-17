import { DEFAULT_REGION, REGIONS, type Region } from '../regions';
import { TIDE_RANGE } from './coastHeight';
import { WATER, type WaterKind } from './waterways';

// Coordinates are world meters. Patch density follows the local flow and
// light at the bed. Root locations never depend on the camera or game clock.
export function bedNoise(seed:number,x:number,y:number){
  let n=Math.imul(x*2,73856093)^Math.imul(y*2,19349663)^seed;
  n=Math.imul(n^(n>>>16),0x45d9f3b);
  return ((n^(n>>>16))>>>0)/4294967296;
}
export function vegetation(kind:WaterKind,depth:number,x:number,y:number,seed:number,region:Region=DEFAULT_REGION){
  const tidal=kind==='river'||kind==='ocean';
  const low=depth-(tidal?TIDE_RANGE:0);
  const marine=kind==='ocean';
  if(low<.32||depth>(marine?4.1:kind==='pond'?1.9:3.25))return;
  const climate=REGIONS[region];
  const patch=.5+.25*Math.sin(x*.86+y*.3+seed)+.25*Math.cos(y*1.13-x*.35);
  const current=WATER[kind].flow*(1.3-.7*patch);
  const chance=(patch-.22)*climate.grass*(1-current*.83)*Math.min(1,(4.2-depth)*.62);
  if(bedNoise(seed,x,y)>=chance)return;
  const variety=bedNoise(seed+799,x,y);
  const type:'turtlegrass'|'eelgrass'|'waterweed'|'pondweed'|'tapegrass'=marine?(region==='gulf'||region==='southeast'?'turtlegrass':'eelgrass'):
    current>.36?'waterweed':climate.cold?'pondweed':'tapegrass';
  const height=Math.min(low*.8,(.38+.68*variety)*(1-.62*current));
  return {type,height,current,variety} as const;
}
