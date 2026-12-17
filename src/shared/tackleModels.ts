import type { WeaponPart, WeaponMat } from './packs/types';

// Parts in centimeters. The inventory, tackle counter and phone share the same models.
export function tackleModel(id:string){
  const parts:WeaponPart[]=[];
  const part=(mat:WeaponMat,x:number,y:number,w:number,h:number,d:number,axis?:WeaponPart['axis'],tilt=0,z=0)=>
    parts.push({mat,x:[x-w/2,x+w/2],y:[y-h/2,y+h/2],z:[z-d/2,z+d/2],shape:axis?'cyl':'box',axis,tilt});
  const dot=(color:WeaponMat,x:number,y:number,r:number,z=0)=>part(color,x,y,r,r,r,'z',0,z);
  const hook=(x:number,y:number)=>{
    part('chrome',x,y,.28,3,.28,'y');
    for(let i=0;i<=9;i++)dot('chrome',x+1-Math.cos(i*.35),y-1.5-Math.sin(i*.35),.43);
    part('steel',x+2,y-.9,.32,1.45,.3,'y',-.2);
  };
  if(id.startsWith('rod_')){
    const len=id==='rod_spin'?198:id==='rod_ul'?168:305;
    const paint=id==='rod_spin'?'#478ac7':id==='rod_ul'?'#3fd4a9':'#d65732';
    part('#cf955a',19,0,38,5,5,'x');
    part('black',2,0,4,6,6,'x');
    part('steel',26,0,11,5.3,5.3,'x');
    for(let i=0;i<6;i++){
      const step=(len-38)/6,x=38+i*step;
      part(paint,x+step/2,0,step,3.8-i*.45,3.8-i*.45,'x');
      part('brass',x,0,4,4.3-i*.45,4.3-i*.45,'x');
      part('chrome',x+step-3,-3,1.6,5,1.6,'y',-.45);
    }
  }else if(id.startsWith('reel_')){
    const trim=id==='reel_2500'?'#f8ae44':'#56bced';
    part('steel',-2,4,7,1,2,'x');part('black',-2,1,1.7,6,2,'y',.32);
    dot('black',-2,-2,6);dot(trim,-2,-2,4,1.3);
    part('steel',2,-2,5,7,7,'x');part(trim,5,-2,4,5,5,'x');
    part('chrome',7,-2,.6,6,6,'x');part('black',8,-2,1.6,3,3,'x');
    part('chrome',-4,-4,6,1,1,'x',.7,4);dot('polymer',-6,-6,2.5,5);
  }else if(id.startsWith('line_')){
    const thread=id==='line_game'?'#ff972e':id==='line_mono'?'#9ed6ec':id==='line_braid'?'#93c15b':'#f2e9c2';
    for(const side of [-1,1])part('black',0,side*2.6,10,.7,10,'y');
    for(let i=0;i<10;i++)part(thread,0,i*.47-2.1,8.5,.46,8.5,'y');
    part('brass',0,3,4,.45,4,'y');
  }else if(id==='rig_float'){
    part('black',0,0,.44,12,.44,'y');
    part('#ff5020',0,5,1,4,1,'y');part('#fcf0b3',0,2,1,1.7,1,'y');
    part('#f8edd0',0,-1,3.7,4,3.7,'y');part('red',0,1,3.8,1,3.8,'y');hook(3,-4);
  }else if(id==='rig_bottom'){
    part('steel',-2,1,2.6,4,2.6,'y',-.5);dot('red',-.7,-1.4,1);hook(1,0);
  }else if(id==='rig_snap'){
    for(const side of [-1,1])part('chrome',side*.54,-1,.23,3,.23,'y',side*.17);
    part('steel',0,1.4,1,2,1,'y');part('chrome',0,-2.4,1.6,.23,.23,'x');
    dot('brass',0,2.6,.8);
  }else if(id==='bait_spoon'){
    part('#eaf7ff',0,0,8,3.1,1,'z');part('#ff4a1a',-.35,.45,5.9,.95,.24,'z',.18,.55);
    dot('black',2.6,.3,.72,.55);dot('brass',-4,0,.85);
    hook(-5,0);hook(-5,-.2);
  }else if(id==='bait_worm'||id==='bait_shrimp'){
    const worm=id==='bait_worm';
    for(let i=0;i<20;i++)dot(worm?(i<4?'#d39169':'#ae5842'):(i%2?'#ffd19e':'#f39271'),
      .48*i,worm?1.5*Math.sin(i*.35):2*Math.sin(i*.2),worm?1.05:2.7-i*.09);
    if(!worm){dot('black',0,.3,.63,1.2);part('#ef7955',9.8,-1.5,2.3,2,.5,'z');}
  }else{
    part(id==='bait_cut'?'#b84637':'#a0cab0',0,0,8,3,2,'z');
    part('#fff3d2',0,-.6,6,1,2.1,'z');
    if(id==='bait_minnow'){
      dot('black',2.5,.35,.66,1);
      for(const side of [-1,1])part('#81a7ae',-4.3,.65*side,2.7,1.25,.6,'z',-side*.53);
    }else part('#e29b82',-2,0,1,3,2.2,'z',-.3);
  }
  for(const part of parts)for(const axis of [part.x,part.y,part.z]){axis[0]/=100;axis[1]/=100;}
  return parts;
}
