import type {ItemSpec,WeaponMat,WeaponPart} from './packs/types';
import { FISH } from './fishSpecies';

// Pack models face the viewer. Dimensions below in cm, exported in meters.
export function itemModel(id:string):WeaponPart[]{
  const p:WeaponPart[]=[];
  const box=(mat:WeaponMat,x:number,y:number,w:number,h:number,d:number,z=0,tilt=0,axis?:WeaponPart['axis'])=>{
    const span=(a:number,b:number):[number,number]=>[(a-b/2)/100,(a+b/2)/100];
    p.push({mat,x:span(x,w),y:span(y,h),z:span(z,d),shape:axis?'cyl':'box',axis,tilt});
  };
  const disc=(mat:WeaponMat,x:number,y:number,w:number,h:number,d:number,z=0,tilt=0)=>box(mat,x,y,w,h,d,z,tilt,'z');
  const can=(mat:WeaponMat,y:number,w:number,h:number)=>box(mat,0,y,w,h,w,0,0,'y');
  const pair=(fn:(side:number)=>void)=>{fn(-1);fn(1);};
  const white='#fff3d8',tan='#c38a4d',blue='#428eb1',red='#ce443a',green='#608642';
  const bag:Record<string,[number,number,WeaponMat]>={
    chest_rig:[26,24,'#847c55'],tac_vest:[35,39,'olive'],daypack:[33,38,'#337183'],duffel:[56,21,'#39455c'],
    hiking_pack:[50,55,'#9d5530'],schoolbag:[25,34,'#c74339'],messenger:[39,24,'#90683d'],
    assault_pack:[37,52,'#56613f'],frame_pack:[50,68,'#425f65']};
  if(bag[id]){
    const [w,h,c]=bag[id],vest=id==='tac_vest'||id==='chest_rig';
    box(c,0,0,w,h,vest?6:16);
    box('black',0,h*.48,w*.35,h*.14,3);
    box(c,0,-h*.14,w*.85,h*.49,6,9);
    box('black',0,h*.09,w*.87,1,1,12);
    pair(s=>{box('polymer',s*w*.28,0,3,h,2,12);box('steel',s*w*.28,-2,4,4,2,13);});
    if(vest)for(let i=-1;i<=1;i++)box('olive',i*w*.31,-6,w*.27,10,5,14);
    if(id==='frame_pack')pair(s=>box('steel',s*24,0,3,72,3));
  }else if(id.startsWith('catch_')){
    const i=FISH.findIndex(f=>f.id===id.slice(6)),f=FISH[i];
    if(!f)return [];
    const l=(f.min+f.max)*1.27,h=l*Math.min(.39,.095+f.shape*370);
    const c:WeaponMat=['#b89b44','#728384','#7cb1ae','#c68049','#6d8c51'][i%5] as WeaponMat;
    disc(c,0,0,l*.8,h,h*.5);
    pair(s=>box(c,-l*.404,s*h*.19,l*.22,h*.26,1,0,-s*.55));
    box(c,-l*.07,h*.44,l*.24,h*.45,1,0,.3);
    disc('#eee3bc',0,-h*.2,l*.65,h*.38,h*.47);
    pair(s=>{disc('black',l*.27,h*.12,h*.14,h*.14,1,s*h*.26);
      for(let j=0;j<4;j++)disc('olive',l*(-.22+j*.12),h*.18,h*.09,h*.19,1,s*h*.255);});
  }else if(id.startsWith('crop_')||id==='weed'){
    const c=['#769655','#488156','#6c844a','#8d7940','#877497'][Number(id[5])||0] as WeaponMat;
    if(id.endsWith('jar')){can('#97bdab',0,8,10);can('steel',5,8,2);box(c,0,0,6,5,1,4);}
    else for(let j=-2;j<=2;j++)disc(c,2*j,0,3,9-Math.abs(j),2,0,-j*.5);
    box('#d4b986',0,-3,6,1,3,1);
  }else if(id.startsWith('optic_')){
    if(id==='optic_field'){
      pair(s=>box('steel',s*5,0,9,15,9,0,0,'y'));
      box('black',0,1,8,4,4);
    }else{
      const big=id==='optic_dob', len=big?54:40, bore=big?20:11;
      box(big?tan:id==='optic_auto'?blue:white,0,0,len,bore,bore,0,0,'x');
      pair(s=>box('steel',s*len/2,0,4,bore+1,bore+1,0,0,'x'));
      box('steel',0,-bore/2-3,len-4,5,6);
      box('black',-len/2-4,0,6,5,5);
    }
  }else if(id.startsWith('cue_')){
    box(id==='cue_maple'?tan:id==='cue_carbon'?'black':'wood',0,0,144,2,2,0,0,'x');
    box('black',-48,0,32,3,3);box('brass',-30,0,3,3,3);box(blue,72,0,2,2,2);
  }else if(id.startsWith('darts_')){
    for(let y=-3;y<=3;y+=3){
      box('steel',0,y,14,.35,.4);box(id==='darts_brass'?'brass':'chrome',2,y,5,1,1);
      box(id==='darts_pro'?blue:red,-5,y,3,2.4,.4,0,.35);
    }
  }else if(id.startsWith('weights_')){
    box('chrome',0,0,27,2,2);
    pair(s=>box(id==='weights_pro'?'black':blue,s*10,0,5,12,12,0,0,'x'));
  }else switch(id){
    case 'soda':case 'coffee':case 'painkillers':
      can(id==='coffee'?tan:id==='soda'?red:'#d48028',0,7,11);can(white,5.5,8,1.5);can(white,-.5,7.2,4);
      box(id==='coffee'?'wood':blue,0,0,3,2,.5,3.6);break;
    case 'burger':case 'sandwich':case 'loaf':case 'candy':case 'cheese':
      if(id==='burger'){can(tan,0,16.4,8);can(green,0,17,2);can('wood',-1.5,17,2);can('#ffb738',1,17,.6);}
      else if(id==='loaf'){disc(tan,0,0,15,7,7);for(let i=-1;i<=1;i++)box(white,i*4,1,1,4,1,3,.35);}
      else if(id==='cheese'){box('#ffbd37',0,0,12,7,7);pair(s=>disc(tan,s*3,s,2,2,1,3.5));}
      else{box(id==='candy'?red:tan,0,0,13,6,5);box(id==='candy'?white:green,0,0,14,2,5.2);}
      break;
    case 'apple':case 'orange':
      disc(id==='apple'?red:'#ff9822',0,0,9,9,8);box('wood',0,4,1,3,1);disc(green,2,5,4,2,1,0,.4);break;
    case 'bouquet':
      for(let i=-2;i<=2;i++){box(green,i,0,.8,11,1,0,-i*.26);disc(i%2?red:white,i*2.5,5-Math.abs(i),4,4,4);}
      box(tan,0,-2,4,2,3);break;
    case 'tape':case 'bandages':case 'watch':
      if(id==='watch')box('wood',0,0,4,15,2);
      disc(id==='tape'?'steel':white,0,0,8,8,4);disc(id==='watch'?'black':tan,0,0,5,5,1,2);
      if(id==='watch')box('brass',0,0,.5,4,1,3,.5);break;
    case 'medkit':case 'toolkit':
      box('black',0,8,12,5,3);box(id==='medkit'?white:blue,0,0,id==='medkit'?24:38,17,10);
      if(id==='medkit'){box(red,0,0,11,4,1,5);box(red,0,0,4,11,1,5);}
      else{box('black',0,2,38,1,11);pair(s=>box('chrome',s*10,2,4,5,2,6));}break;
    case 'crowbar':box(red,0,0,42,2,2);box('steel',-22,2,2,7,2,0,-.6);box('steel',21,-1,6,2,2,0,-.3);break;
    case 'carkey':case 'pickgun':case 'lockpicks':
      box('steel',2,0,9,1,1);box('black',-3,0,5,4,2);
      if(id==='carkey'){disc('chrome',-3,0,2,2,1,1);pair(s=>box('steel',4+s,1,1,1,1));}
      else if(id==='pickgun')box(red,-3,-3,3,6,2,0,-.35);
      else pair(s=>box('chrome',2,2*s,9,.6,.5,0,.35*s));break;
    case 'phone':case 'tablet':case 'laptop':{
      const w=id==='laptop'?35:id==='phone'?7:15,h=id==='laptop'?22:14;
      box('black',0,0,w,h,1);box(blue,0,0,w-1,h-2,.5,.6);box('#83c9dc',0,2,w*.7,1,.2,1);
      if(id==='laptop')box('steel',0,-h/2,w,1,18,9);break;}
    case 'camera':case 'speaker':
      box('polymer',0,0,id==='camera'?19:14,10,6);
      if(id==='camera'){box('steel',0,5,7,3,5);disc('steel',0,0,9,9,6,5);disc('#21485e',0,0,7,7,2,8);}
      else pair(s=>{disc('black',s*3.6,0,6,6,1,3);disc('steel',s*3.6,0,2,2,1,4);});break;
    case 'sunglasses':case 'headphones':
      pair(s=>disc('black',s*4,0,6,5,2));box('steel',0,0,3,1,1);
      if(id==='headphones'){pair(s=>box('polymer',s*6,3,2,8,2));box('polymer',0,7,13,2,2);}
      else pair(s=>box('steel',s*6,2,1,1,10,-5));break;
    case 'skates':pair(s=>{box('black',s*4,0,5,9,4);box('polymer',s*4,-3,7,4,5);box('chrome',s*4,-6,7,1,1);});break;
    case 'chain':case 'jewellery':
      for(let i=0;i<18;i++){const a=i*Math.PI/9;disc('brass',Math.cos(a)*(id==='chain'?6:10),Math.sin(a)*5,2,1.6,1,0,a);}
      if(id==='jewellery')box('#55cde4',0,-5,4,4,2,0,.78);break;
    case 'goldbar':box('brass',0,0,22,9,6);box('#ffd877',0,0,17,6,2,3);break;
    case 'wallet':case 'parcel':box(id==='wallet'?'wood':tan,0,0,13,9,id==='wallet'?2:8);
      box(id==='wallet'?'black':white,2,0,3,9,id==='wallet'?2.2:8.2);break;
    case 'fabric_pot':case 'pot_plastic':case 'air_filter':{
      const w=id==='pot_plastic'?23:13;
      can(id==='fabric_pot'?'olive':'polymer',0,w,w);can('steel',w*.45,w+2,2);can('black',w*.51,w-2,1);break;}
    case 'clamp_lamp':case 'grow_panel':
      box('steel',0,0,14,3,12);box('#fff1a8',0,-2,13,1,11);
      if(id==='clamp_lamp'){box('black',-6,-10,2,23,2);box('steel',-4,-20,6,2,2);}break;
    case 'dry_rack':case 'trim_table':case 'mix_bench':{
      const rack=id==='dry_rack',w=rack?14:29,h=rack?28:13;
      pair(s=>box('steel',s*(w/2-1),0,2,h,9));box('wood',0,h/2,w,2,11);
      if(rack||id==='mix_bench')box('steel',0,-4,w,1,10);
      if(rack)box('steel',0,4,w,1,10);break;}
  }
  return p;
}
export function withModel(it:ItemSpec):ItemSpec{
  return it.model?.length?it:{...it,model:itemModel(it.id)};
}
