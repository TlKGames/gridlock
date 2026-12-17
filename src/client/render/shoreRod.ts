import {waterLevel} from '../../shared/world/coastHeight';
import { DoubleSide, MeshBasicMaterial, RingGeometry,TorusGeometry,CylinderGeometry, Group, Mesh, MeshStandardMaterial,
  SphereGeometry, Vector3, type Camera, type Scene } from 'three';
import type {CityMap} from '../../shared/world/city';
import {Filament,Shoal} from './fishingWater';
import {weaponModel} from './weaponMesh';
import {BAITS,RIGS,REELS,type Tackle,type LineState} from '../../shared/fishing';

// World geometry, lit by the city's sun and occluded by the actual shoreline.
export class HookedFish extends Group {
  private scaleColor=new MeshStandardMaterial({roughness:.3,metalness:.14});
  private tail=new Mesh(new CylinderGeometry(.035,.14,.21,3),this.scaleColor);
  private first=-1;
  constructor(){
    super();
    const body=new Mesh(new SphereGeometry(.5,12,8),this.scaleColor);
    body.scale.set(.8,.28,.17);
    this.tail.rotation.z=Math.PI/2;
    this.tail.position.x=-.41;
    this.tail.scale.z=.31;
    this.add(body,this.tail);
    for(const side of [-1,1]){
      const eye=new Mesh(new SphereGeometry(.025,6,5),new MeshStandardMaterial({color:0x172221}));
      eye.position.set(.27,.04,side*.061);this.add(eye);
    }
    this.visible=false;
  }
  follow(info:LineState['strike'],point:Vector3,angle:number,time:number){
    this.visible=!!info;
    if(!info){this.first=-1;return;}
    if(this.first<0)this.first=time;
    const t=time-this.first;
    const cycle=(t+.06)%4.6;
    const jump=info.jump&&cycle<.72?4.9*cycle*(.72-cycle):0;
    this.scaleColor.color.set([0x859348,0x748b93,0x729d99,0xb07846][info.color]);
    this.scale.setScalar(info.length);
    this.rotation.order='YXZ';
    this.rotation.y=Math.PI-angle+.36*Math.sin(t*9);
    this.rotation.z=jump>0?.7-cycle*1.94:.1;
    this.tail.rotation.y=.82*Math.sin(t*19);
    this.position.copy(point);
    this.position.y+=jump-.11+.048*Math.sin(t*9);
    point.y+=jump;
  }
}
export class ShoreRod {
  readonly grip={right:new Vector3(),left:new Vector3()};
  private crank=new Group();
  private last=performance.now();
  private lift=0;
  private flutter=0;
  private root=new Group();
  private stem=new Group();
  private blank=new Group();
  private terminal=new Group();
  private reel=new Group();
  private reelType=-1;
  private baitType=-1;
  private catchModel=new HookedFish();
  private shoal=new Shoal();
  private pieces:Mesh[]=[];
  private line=new Filament();
  private tip=new Vector3();
  private from=new Vector3();
  private axis=new Vector3(0,1,0);
  private delta=new Vector3();
  private launch=new Vector3();
  private released=false;
  private wasInFlight=false;
  private ring=new Mesh(new RingGeometry(.91,1,40),new MeshBasicMaterial({color:0xd8ffff,side:DoubleSide,transparent:true,depthWrite:false}));
  constructor(private rod:number){
    this.root.add(this.stem,this.line,this.terminal,this.catchModel,this.ring,this.shoal);
    this.stem.add(this.blank);
    this.ring.rotation.x=-Math.PI/2;
    for(let i=0;i<16;i++){
      const r=i<3?.021:.014-i*.00065;
      const piece=new Mesh(new CylinderGeometry(r*.94,r,1,8),
        new MeshStandardMaterial({color:i<3?0xbf915f:i%5===0?0xe7b961:[0x193a49,0x691c18,0x15504b][rod]}));
      if(i>3&&i%3===0){
        const guide=new Mesh(new TorusGeometry(.013,.0025,5,12),new MeshStandardMaterial({color:0xc5cdd3}));
        guide.rotation.x=Math.PI/2;guide.position.z=.019;
        piece.add(guide);
      }
      this.blank.add(piece);this.pieces.push(piece);
    }
    this.blank.add(this.reel,this.crank);
    this.crank.position.set(-.064,-.084,-.13);
    const lever=new Mesh(new CylinderGeometry(.009,.009,.095,8),new MeshStandardMaterial({color:0xc7c7c7}));
    lever.rotation.z=Math.PI/2;lever.position.x=-.045;
    const handle=new Mesh(new CylinderGeometry(.014,.014,.06,8),new MeshStandardMaterial({color:0x1b2425}));
    handle.rotation.z=Math.PI/2;handle.position.set(-.11,0,.045);
    this.crank.add(lever,handle);
  }
  // These meshes share the inventory model cache. Detach before local disposal.
  private kit(t:Tackle){
    if(this.reelType!==(t.reel??0)){
      this.reelType=t.reel??0;
      const it=REELS[this.reelType];
      this.reel.clear();this.reel.add(weaponModel('gear/'+it.id,it.model));
      this.reel.rotation.y=Math.PI/2;this.reel.position.set(-.023,-.058,-.136);
      this.reel.scale.setScalar(this.reelType?1.32:1.12);
    }
    const key=t.bait+10*(t.rig??0);
    if(this.baitType!==key){
      this.baitType=key;this.terminal.clear();
      const rig=RIGS[t.rig??0],bait=BAITS[t.bait];
      const mount=weaponModel('gear/'+rig.id,rig.model),food=weaponModel('gear/'+bait.id,bait.model);
      food.position.set(t.bait===4?0:-.028,t.rig===0?-.095:t.rig===2?0:-.012,0);
      this.terminal.add(mount,food);
    }
  }
  draw(scene:Scene,camera:Camera,own:{x:number;y:number},s:LineState|undefined,power:number,lift:boolean,
    flight:number,wind=false,rig=0,speed=1,t:Tackle={rod:0,bait:rig===2?4:0,rig,line:0},elapsed=-1,map?:CityMap){
    if(!this.root.parent)scene.add(this.root);
    this.kit(t);
    const now=performance.now(),time=now/1000,bite=s?.phase==='bite';
    const dt=Math.max(0,Math.min(.1,(now-this.last)/1000));this.last=now;
    const load=bite?.44+.32*Math.sin(now*.023):s?.tension??0;
    this.lift+=((lift?1:0)-this.lift)*(1-Math.exp(-dt*13));
    const u=Math.min(1,Math.max(0,flight));
    const swing=elapsed<0?0:Math.min(1,elapsed/.23),sweep=swing*swing*(3-2*swing);
    const back=Math.sin(power*1.57)*(1-sweep);
    const snap=elapsed<0?0:Math.sin(swing*Math.PI);
    const bounce=elapsed<.18?0:Math.sin((elapsed-.18)*24)*Math.exp(-8*(elapsed-.18));
    const pitch=.29+back*1.15+this.lift*.47-.21*snap-.25*bounce+.013*Math.sin(time*2);
    this.stem.position.copy(camera.position);this.stem.quaternion.copy(camera.quaternion);
    this.blank.position.set(.18+.075*back-.09*snap,-.123+.083*back+.035*snap+.06*this.lift,-.43+.125*back-.15*snap);
    this.blank.rotation.set(pitch,-.135-.22*back+.21*snap,-.16*back,'YXZ');
    if(wind)this.crank.rotation.x+=dt*11*speed;
    this.grip.right.copy(this.blank.position);
    this.grip.left.set(-.174,-.084-.045*Math.sin(this.crank.rotation.x),-.13+.045*Math.cos(this.crank.rotation.x));
    this.grip.left.lerp(this.delta.set(-.045,0,.112),Math.min(1,back*1.8+snap));
    this.grip.left.applyQuaternion(this.blank.quaternion).add(this.blank.position);
    const length=[1.95,3.05,1.65][this.rod];
    this.from.set(0,0,.21);
    for(let i=0;i<16;i++){
      const piece=this.pieces[i],k=(i+1)/16;
      this.tip.set(0,k*k*(.36*snap-.12*back-.22*bounce-load*length*.29),.21-k*length);
      this.delta.subVectors(this.tip,this.from);
      piece.position.lerpVectors(this.from,this.tip,.5);
      piece.scale.y=this.delta.length()+.002;
      piece.quaternion.setFromUnitVectors(this.axis,this.delta.normalize());
      this.from.copy(this.tip);
    }
    this.blank.localToWorld(this.tip);
    const target=this.terminal.position;
    this.terminal.visible=this.line.visible=!s?.fish;
    if(elapsed<0)this.released=false;
    if(!s)this.catchModel.follow(undefined,target,0,time);
    if(s&&flight>0&&!this.wasInFlight)this.released=false;
    this.wasInFlight=!!s&&flight>0;
    this.ring.visible=this.catchModel.visible=false;
    this.shoal.visible=!!map&&!!s&&!s.fish;
    if(map&&!s)this.shoal.nearby(map,{...own,angle:Math.atan2(-camera.matrixWorld.elements[10],-camera.matrixWorld.elements[8])},time);
    if(this.shoal.visible&&map&&s)this.shoal.swim(map,own,s.angle,s.distance,time,bite);
    if(!s||flight<=0){
      this.released=false;
      target.copy(this.tip);target.y-=.61;
      target.x+=.075*Math.cos(time*3);target.z+=.07*Math.sin(time*3);
      this.terminal.scale.setScalar(1.5);this.terminal.quaternion.copy(camera.quaternion);
      this.line.span(camera,this.tip,target,.015,t.line);
      return;
    }
    if(!this.released){this.launch.copy(this.tip);this.released=true;}
    const a=s.angle,d=s.distance;
    target.set(own.x+Math.cos(a)*d,.176+.021*Math.sin(time*5),own.y+Math.sin(a)*d);
    const surface=map?waterLevel(map,target.x,target.z):0;target.y+=surface;
    if(bite){
      target.y+=.14*Math.sin(now*.016)-.1;
      target.x+=Math.sin(a)*.25*Math.sin(now*.012);
      target.z-=Math.cos(a)*.25*Math.sin(now*.012);
    }
    if(u<1){
      target.lerp(this.launch,1-u);
      target.y+=4*u*(1-u)*(.38+d*.061);
    }
    const size=Math.max(1.25,target.distanceTo(camera.position)*(rig===0?.17:.34));
    this.terminal.scale.setScalar(size);
    // Keep the surface silhouette visible over opaque water. A retrieved
    // spoon flashes faster under tension, then flutters on the drop.
    const flutter=this.flutter+=dt*(wind?8*speed+3:4);
    this.terminal.rotation.set((1-u)*15,Math.PI*1.5-a+(rig===2?.65*Math.sin(flutter):0),
      rig===2?(wind?.24:.62)*Math.sin(flutter*.75):0);
    if(flight>=1 && !s.fish){
      const age=flight-1,ring=age<.75?age/.75:(time*1.55)%1;
      this.ring.visible=age<.75||wind||bite;
      this.ring.position.copy(target);this.ring.position.y=surface+.16;
      this.ring.scale.setScalar(.12+ring*.68);
      this.ring.material.opacity=(1-ring)*.8;
    }
    if(s.fish){
      target.set(-.15,.22,-Math.max(1.15,(s.strike?.length??0)*1.25)).applyQuaternion(camera.quaternion).add(camera.position);
      this.catchModel.follow(s.strike && {...s.strike,jump:false},target,a+Math.PI/2,time);
    }else this.catchModel.follow(s.strike,target,a,time);
    if(s.strike)this.terminal.visible=false;
    this.line.span(camera,this.tip,target,Math.max(.012,(1-load)*(wind?.038:.15)+(1-u)*.19),t.line);
  }
  hide(){this.root.removeFromParent();this.released=false;this.catchModel.visible=false;}
  dispose(){
    this.hide();this.reel.clear();this.terminal.clear();
    this.root.traverse(o=>{if(o instanceof Mesh){o.geometry.dispose();o.material.dispose();}});
  }
}
