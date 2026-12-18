import { fishPortrait } from '../render/fishModels';
import { FISH, FISHING_STOCK } from '../../shared/fishSpecies';
import { weaponThumbs } from '../render/weaponStage';

let thumbs:Map<string,string>|undefined;
export function tacklePicture(id:string){
  if(!FISHING_STOCK.some(it=>it.id===id))return '';
  thumbs??=weaponThumbs(FISHING_STOCK.map(it=>({key:'tackle/'+it.id,parts:it.model})),[192,140]);
  return thumbs.get('tackle/'+id)??'';
}

const portraits=new Map<number,string>();
export function fishPicture(i:number){
  if(!FISH[i])return '';
  const saved=portraits.get(i);
  if(saved)return saved;
  const canvas=document.createElement('canvas');
  canvas.width=384;canvas.height=192;
  const ctx=canvas.getContext('2d')!;
  const art=ctx.createImageData(canvas.width,canvas.height);
  art.data.set(fishPortrait(i,canvas.width,canvas.height));
  ctx.putImageData(art,0,0);
  const url=canvas.toDataURL();
  portraits.set(i,url);
  return url;
}
