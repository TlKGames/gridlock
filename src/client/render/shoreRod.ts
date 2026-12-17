import { BufferGeometry, CylinderGeometry, Group, Line, LineBasicMaterial, Mesh, MeshStandardMaterial,
  SphereGeometry, Vector3, type Camera, type Scene } from 'three';
import type { LineState } from '../../shared/fishing';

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
  private root=new Group();
  private stem=new Group();
  private float=new Group();
  private catchModel=new HookedFish();
  private pieces:Mesh[]=[];
  private line=new Line(new BufferGeometry().setFromPoints([new Vector3(),new Vector3(),new Vector3()]),
    new LineBasicMaterial({color:0xe8f4fa,transparent:true,opacity:.8}));
  private tip=new Vector3();
  private from=new Vector3();
  private axis=new Vector3(0,1,0);
  private delta=new Vector3();
  constructor(private rod:number){
    this.root.add(this.stem,this.float,this.line,this.catchModel);
    this.line.frustumCulled=false;
    for(let i=0;i<16;i++){
      const r=.016-i*.00078;
      const piece=new Mesh(new CylinderGeometry(r-.00078,r,1,8),
        new MeshStandardMaterial({color:i<3?0xba8752:i%5===0?0xe7b961:[0x193a49,0x691c18,0x15504b][rod]}));
      this.stem.add(piece);
      this.pieces.push(piece);
    }
    const spool=new Mesh(new CylinderGeometry(.052,.052,.078,20),new MeshStandardMaterial({color:0xd2a246,metalness:.35}));
    spool.rotation.x=Math.PI/2;
    spool.position.set(.205,-.135,-.55);
    this.stem.add(spool);
    const lever=new Mesh(new CylinderGeometry(.007,.007,.1,8),new MeshStandardMaterial({color:0x999999}));
    lever.rotation.z=Math.PI/2;lever.position.x=-.05;
    const handle=new Mesh(new CylinderGeometry(.013,.013,.055,8),new MeshStandardMaterial({color:0x1b2425}));
    handle.rotation.z=Math.PI/2;
    handle.position.set(-.12,0,.045);
    this.crank.add(lever,handle);
    this.stem.add(this.crank);
    const mount=new Mesh(new CylinderGeometry(.012,.012,.08),new MeshStandardMaterial({color:0x22292c}));
    mount.position.set(.205,-.11,-.55);
    this.stem.add(mount);
    for(const side of [1,-1]){
      const cap=new Mesh(new SphereGeometry(.048,12,8),new MeshStandardMaterial({color:side>0?0xff4115:0xfffada}));
      cap.position.y=side*.035;
      this.float.add(cap);
    }
  }
  draw(scene:Scene,camera:Camera,own:{x:number;y:number},s:LineState|undefined,power:number,lift:boolean,flight:number,wind=false,rig=0,speed=1){
    if(!this.root.parent)scene.add(this.root);
    this.stem.position.copy(camera.position);
    this.stem.quaternion.copy(camera.quaternion);
    const now=performance.now(),bite=s?.phase==='bite';
    const load=bite?.44+.32*Math.sin(now*.023):s?.tension??0;
    const dt=Math.min(.1,(now-this.last)/1000);
    this.last=now;
    this.lift+=((lift?1:0)-this.lift)*Math.min(1,dt*12);
    const casting=s?(1-flight)**3:power;
    const rise=casting*.85+this.lift*.46+.012*Math.sin(now*.003);
    this.stem.position.add(this.delta.set(0,.09*rise,.03*casting).applyQuaternion(camera.quaternion));
    this.crank.position.set(.201,-.135,-.55);
    if(wind)this.crank.rotation.x+=dt*11*speed;
    this.grip.right.set(.222,-.16+.09*rise,-.388+.03*casting);
    this.grip.left.set(.061,-.135+.09*rise-.05*Math.sin(this.crank.rotation.x),-.55+.05*Math.cos(this.crank.rotation.x)+.03*casting);
    const length=[1.95,3.05,1.65][this.rod];
    this.from.set(.235,-.19,-.26);
    for(let i=0;i<this.pieces.length;i++){
      const p=this.pieces[i],k=(i+1)/16;
      this.tip.set(.235-.18*k,-.19+k*(.41+rise)-load*k*k*.62,-.26-k*length);
      this.delta.subVectors(this.tip,this.from);
      p.position.lerpVectors(this.from,this.tip,.5);
      p.scale.y=this.delta.length()+.002;
      p.quaternion.setFromUnitVectors(this.axis,this.delta.normalize());
      this.from.copy(this.tip);
    }
    this.line.visible=!!s;
    this.float.visible=!!s && rig===0 && !s.fish;
    this.catchModel.visible=false;
    if(!s)return;
    this.stem.localToWorld(this.tip);
    const target=this.float.position;
    target.set(own.x+Math.cos(s.angle)*s.distance,.09+.015*Math.sin(now*.005),own.y+Math.sin(s.angle)*s.distance);
    if(bite){
      target.y+=.14*Math.sin(now*.016)-.1;
      target.x+=Math.sin(s.angle)*.25*Math.sin(now*.012);
      target.z-=Math.cos(s.angle)*.25*Math.sin(now*.012);
    }
    this.float.scale.setScalar(Math.max(1,s.distance/13));
    target.lerp(this.tip,1-flight);
    target.y+=Math.sin(flight*Math.PI)*1.8;
    if(s.fish){
      target.set(-.15,.22,-Math.max(1.15,(s.strike?.length??0)*1.25)).applyQuaternion(camera.quaternion).add(camera.position);
      this.catchModel.follow(s.strike && {...s.strike,jump:false},target,s.angle+Math.PI/2,now*.001);
    }else this.catchModel.follow(s.strike,target,s.angle,now*.001);
    const pos=this.line.geometry.attributes.position;
    pos.setXYZ(0,this.tip.x,this.tip.y,this.tip.z);
    this.delta.lerpVectors(this.tip,target,.5);
    pos.setXYZ(1,this.delta.x,this.delta.y-.18*(1-load),this.delta.z);
    pos.setXYZ(2,target.x,target.y,target.z);
    pos.needsUpdate=true;
  }
  hide(){this.root.removeFromParent();this.catchModel.visible=false;}
  dispose(){
    this.root.removeFromParent();
    this.root.traverse(o=>{if(o instanceof Mesh||o instanceof Line){o.geometry.dispose();o.material.dispose();}});
  }
}
