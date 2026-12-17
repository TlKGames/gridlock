import { FISH, FISHING_STOCK } from '../../shared/fishSpecies';
import { weaponThumbs } from '../render/weaponStage';

let thumbs:Map<string,string>|undefined;
export function tacklePicture(id:string){
  if(!FISHING_STOCK.some(it=>it.id===id))return '';
  thumbs??=weaponThumbs(FISHING_STOCK.map(it=>({key:'tackle/'+it.id,parts:it.model})),[192,140]);
  return thumbs.get('tackle/'+id)??'';
}

// Side profiles. Colors run from back to flank to fin.
const palette=[
  '44532a e6c552 e25b21','36434a 98a19e 535865','36575b a3c7c9 6a848b','81523e e3a56f b77a51',
  '32462d 9caf59 647346','1b4e52 deab42 587963','52422b b49854 827049','396255 c6cdaf a78d82',
  '284842 a18842 ce6432','475033 b89d51 9c8150','294739 92a651 957037','223f35 b4c7ad 536e60',
  '35495a bbd0d4 63747c','624731 b69a64 937650','425947 dcd6a1 d7b346','434c50 c7c2af c85642',
  '294b46 729991 395857','1a485e 9bc3d4 466582','3d5037 c3b078 98844c','714c29 d7a34b b16d31',
  '455656 d5dcce 79857b','324953 c2cdc1 728087','514631 b19b71 584b39',
  '132c59 c5dce2 ffd128','008c99 d9ee51 20a5dd','22365a b8c9dc 506493','071e44 80b8ca e8b351'];
const plates=new Map<number,string>();
export function fishPicture(i:number){
  if(plates.has(i))return plates.get(i)!;
  const f=FISH[i], [back,side,fin]=(palette[i]??palette[0]).split(' ');
  const flat=['fluke','starry'].includes(f.id),long=['gar','pike'].includes(f.id);
  const h=flat?1.28:long?.48:Math.min(1.2,.54+f.shape*660);
  const marks=f.pelagic&&f.id!=='mahi'?'<path d="M46 56Q126 45 211 57" fill="none" stroke="#'+fin+'" stroke-width="3"/>':[0,6,9].includes(i)?Array.from({length:7},(_,k)=>'<path d="M'+(68+k*21)+' 7l10 59 8-60" fill="#17262c" opacity=".6"/>').join(''):
    [4,12,14,21].includes(i)?Array.from({length:i===14||i===4?1:6},(_,k)=>'<path d="M40 '+(60-k*6)+' Q130 '+(57-k*5)+' 212 '+(62-k*5)+'" fill="none" stroke="#22392e" stroke-width="'+(k?2:5)+'"/>').join(''):
    Array.from({length:i===3?1:55},(_,k)=>'<ellipse cx="'+(59+k*53%140)+'" cy="'+(53-k*31%32)+'" rx="'+(i===3?6:i===10?5:2)+'" ry="'+(i===3?6:2)+'" fill="'+([8,10].includes(i)?'#f5c779':'#182c2a')+'" opacity=".8"/>').join('');
  const body='M42 54 Q130 '+(flat?-15:0)+' 212 38 L'+(long?264:247)+' 57 Q242 76 195 87 Q121 96 42 65Z';
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 270 120">
  <defs><linearGradient id="skin" x2="0" y2="1"><stop stop-color="#${back}"/><stop offset=".58" stop-color="#${side}"/><stop offset="1" stop-color="#fff2ce"/></linearGradient>
  <clipPath id="body"><path d="${body}"/></clipPath></defs>
  <g transform="translate(0 ${60*(1-h)}) scale(1 ${h})" stroke-linejoin="round">
  <g fill="#${fin}" stroke="#${back}" stroke-width="2"><path d="M53 55L5 29 15 59 5 92 54 64Z M73 45L91 14 108 19 115 8 123 16 130 7 137 14 147 9 173 34Z M80 74L59 98 106 86M158 83L129 110 177 84"/></g>
  <path d="${body}" fill="url(#skin)" stroke="#${back}" stroke-width="2"/>
  <g clip-path="url(#body)">${i===7?'<path d="M41 52L207 64" stroke="#ed7e8b" opacity=".8" stroke-width="12"/>':''}${marks}</g>
  <path d="M195 40Q179 63 198 78M221 64L248 59" fill="none" stroke="#${back}" stroke-width="3"/>
  <path d="M182 60Q162 60 139 83Q168 80 182 60" fill="#${fin}" stroke="#${back}"/>
  <circle cx="219" cy="48" r="7" fill="#f9da8f"/><circle cx="220" cy="48" r="5" fill="#12242b"/><circle cx="222" cy="46" r="1.8" fill="white"/>
  ${i===1?'<path d="M243 59Q267 70 262 95M242 61Q213 67 207 98" stroke="#859399" stroke-width="2" fill="none"/>':''}</g></svg>`;
  const url='data:image/svg+xml,'+encodeURIComponent(svg);
  plates.set(i,url);return url;
}
