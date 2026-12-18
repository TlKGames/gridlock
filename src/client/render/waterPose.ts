import { BoxGeometry, Group, Mesh, MeshLambertMaterial, Vector3, type Camera, type Scene } from 'three';
import {weaponModel} from './weaponMesh';
import {BAITS} from '../../shared/fishSpecies';
import { HookedFish } from './fishModels';
import type { AnglerPose } from '../../shared/fishing';
import { POLE_L, POLE_R, reach, SHOULDER_L, SHOULDER_R } from './armIk';
import type { PedView } from './pedMesh';
import { dressOf } from './pedDress';
import type { FpState } from './fpWeapon';

const axis=new Vector3(0,0,1);
const target=new Vector3();
const elbow=new Vector3();
export class WaterArms {
  private root=new Group();
  private cloth=new MeshLambertMaterial();
  private skin=new MeshLambertMaterial();
  private limbs=[-1,1].map(side=>{
    const fore=new Mesh(new BoxGeometry(.098,.098,1),this.cloth);
    const hand=new Mesh(new BoxGeometry(.095,.088,.14),this.skin);
    this.root.add(fore,hand);
    return {fore,hand,side};
  });
  private phase=0;
  private who?:FpState['who'];
  show(scene:Scene,camera:Camera,dt:number,speed:number,who?:FpState['who'],grip?:{left:Vector3;right:Vector3},drop=0,rate=0){
    this.root.visible=!!who;
    if(!who)return;
    if(!this.root.parent)scene.add(this.root);
    if(this.who?.id!==who.id || this.who.look!==who.look || this.who.color!==who.color){
      this.who=who;
      const d=dressOf(who.id,who.arch,who.color,who.look);
      this.skin.color.set(d.skin);
      this.cloth.color.set(d.top.fore==='skin'?d.skin:d.colours[d.top.fore]??d.colours.top);
    }
    this.root.position.copy(camera.position);
    this.root.quaternion.copy(camera.quaternion);
    this.phase+=dt*(speed>1.7?6.1:4.2);
    for(const {side,fore,hand} of this.limbs){
      const phase=this.phase;
      if(grip)hand.position.copy(side<0?grip.left:grip.right);
      else {
        const pull=Math.min(1,speed/1.45);
        const dive=Math.min(1,drop/.6);
        hand.position.set(side*(.265+Math.sin(phase)*.2),-.21+.063*Math.cos(phase)-.07*Math.sin(phase),-.47-pull*.18*Math.cos(phase));
        // Streamline, sweep out, then recover beneath the chin.
        const sweep=.5-.5*Math.cos(phase);
        hand.position.lerp(target.set(side*(.08+.32*sweep),-.16-.11*sweep-.058*rate,
          -.71+.36*sweep+.06*Math.sin(phase)),dive);
      }
      elbow.set(side*.32,-.37,-.08);
      fore.position.lerpVectors(elbow,hand.position,.5);
      target.subVectors(hand.position,elbow);
      fore.scale.z=target.length();
      fore.quaternion.setFromUnitVectors(axis,target.normalize());
      hand.quaternion.copy(fore.quaternion);
    }
  }
}

interface CastPose {lure:Group;fish:HookedFish;start:number;last:number;pose:AnglerPose;rod:Group;line:Mesh;tip:Mesh;float:Mesh;crank:number}
const blank=new BoxGeometry(1,1,1);
const graphite=new MeshLambertMaterial({color:0x192832});
const thread=new MeshLambertMaterial({color:0xe8f5ff});
const cork=new MeshLambertMaterial({color:0xe8832c});
function span(mesh:Mesh,a:Vector3,b:Vector3,width:number){
  mesh.position.lerpVectors(a,b,.5);
  target.subVectors(b,a);
  mesh.scale.set(width,width,target.length());
  mesh.quaternion.setFromUnitVectors(axis,target.normalize());
}
const grip=new Vector3(.46,1.24,.15),tip=new Vector3();
export class Anglers {
  private streams=new Map<number,CastPose>();
  receive(pose:AnglerPose,now:number){
    const current=this.streams.get(pose.pid);
    if(current){if(current.pose.idle&&!pose.idle)current.start=now;current.pose=pose;current.last=now;return;}
    const rod=new Group(),line=new Mesh(blank,thread),tip=new Mesh(blank,graphite),float=new Mesh(blank,cork);
    float.scale.set(.085,.16,.085);
    const fish=new HookedFish();
    const lure=weaponModel('gear/bait_spoon',BAITS[4].model);
    lure.scale.setScalar(1.8);
    rod.add(line,tip,float,fish,lure);
    this.streams.set(pose.pid,{lure,fish,start:now,last:now,pose,rod,line,tip,float,crank:0});
  }
  tick(now:number){
    for(const [pid,s] of this.streams){
      s.rod.visible=false;
      if(now-s.last>.75){
        s.rod.removeFromParent();
        s.fish.traverse(o=>{if(o instanceof Mesh){o.geometry.dispose();o.material.dispose();}});
        this.streams.delete(pid);
      }
    }
  }
  draw(v:PedView,pid:number,now:number,dt:number){
    const s=this.streams.get(pid);
    if(!s)return;
    const p=s.pose,elapsed=now-s.start;
    const u=Math.max(0,Math.min(1,(elapsed-.16)/(.47+p.distance*.015)));
    const swing=p.idle?0:Math.max(0,1-elapsed/.23);
    const snap=Math.sin(Math.PI*swing);
    grip.set(.46-.22*swing+.15*snap,1.24+.24*swing,.15+.09*swing);
    if(s.rod.parent!==v.root)v.root.add(s.rod);
    s.rod.visible=true;
    v.root.rotation.y=-p.angle;
    v.body.rotation.y=0;
    v.gun.visible=false;v.weapon=-2;
    s.line.visible=!p.idle;
    s.float.visible=!p.idle && !p.rig && !p.strike;
    const pitch=p.idle?.48:.22-(p.bite?.19+.12*Math.sin(now*23):0)+swing*swing*(3-2*swing)*1.18-.22*snap+(p.lift?.45:0)-p.tension*.24;
    const len=[1.95,3.05,1.65][p.rod];
    tip.set(grip.x+Math.cos(pitch)*len,grip.y+Math.sin(pitch)*len,.06);
    span(s.tip,grip,tip,.028);
    s.float.position.set(p.distance,(p.surface??0)+.09-v.root.position.y,0).lerp(tip,1-u);
    s.float.position.y+=4*u*(1-u)*(.38+p.distance*.061)+(p.bite?.14*Math.sin(now*16)-.1:0);
    s.lure.visible=!p.idle&&p.rig===2&&!p.strike;
    if(s.lure.visible){
      s.lure.position.copy(s.float.position);s.lure.position.y+=.08;
      s.lure.rotation.x=Math.sin(now*11)*.55;
    }
    s.fish.follow(p.strike,s.float.position,0,now);
    span(s.line,tip,s.float.position,.009);
    if(p.wind)s.crank+=dt*11;
    reach(v.armR,v.foreR,SHOULDER_R,grip,POLE_R);
    reach(v.armL,v.foreL,SHOULDER_L,target.set(grip.x-.05+.045*Math.cos(s.crank),grip.y-.04+.045*Math.sin(s.crank),.02),POLE_L);
  }
}

export function swimPose(v:PedView,time:number,speed:number,id:number,drop=0,rate=0){
  const stroke=time*(speed>1.7?6.1:4.2)+id,reach=Math.min(1,speed/1.4);
  const dive=Math.min(1,drop/.65);
  const lean=(.18+reach*.92)*(1-dive)+dive*(1.46+.27*rate);
  v.root.position.y=-1.33*Math.cos(lean)+reach*.108*(1-dive)+.04*Math.sin(stroke*2)-drop;
  // Rotate about the upper torso, keeping the swimmer on their sim position.
  v.root.translateX(-1.18*Math.sin(lean)*dive);
  v.body.rotation.z=-lean;
  if(v.head)v.head.rotation.z=lean*.8;
  for(const side of [-1,1]){
    const arm=side<0?v.armL:v.armR,fore=side<0?v.foreL:v.foreR,leg=side<0?v.legL:v.legR;
    arm.rotation.set(-side*(.82+.42*Math.cos(stroke)),0,1.44+reach*1.08+.75*Math.sin(stroke));
    fore.rotation.set(0,0,.63+.4*Math.cos(stroke));
    if(dive){
      const sweep=.5-.5*Math.cos(stroke);
      arm.rotation.x+=(-side*(.13+1.12*sweep)-arm.rotation.x)*dive;
      arm.rotation.z+=(3.08-1.6*sweep-arm.rotation.z)*dive;
      fore.rotation.z+=(.09+.94*sweep-fore.rotation.z)*dive;
    }
    leg.rotation.z=side*(.31+.09*dive)*Math.sin(stroke*2);
  }
}
