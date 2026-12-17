import { BoxGeometry, Group, Mesh, MeshLambertMaterial, Vector3, type Scene } from 'three';
import type { HolderPose } from '../../shared/fishing';

const cube=new BoxGeometry(),axis=new Vector3(0,0,1),delta=new Vector3();
const steel=new MeshLambertMaterial({color:0x697b83}),blank=new MeshLambertMaterial({color:0x18303b}),
  nylon=new MeshLambertMaterial({color:0xc2e4de}),signal=new MeshLambertMaterial({color:0xff5520,emissive:0x8c2500});
const bands=[0x31daba,0xffbf49,0xba99ff].map(color=>new MeshLambertMaterial({color}));
function span(mesh:Mesh,a:Vector3,b:Vector3,gauge:number){
  mesh.position.lerpVectors(a,b,.5);
  delta.subVectors(b,a);
  mesh.scale.set(gauge,gauge,delta.length());
  mesh.quaternion.setFromUnitVectors(axis,delta.normalize());
}

class Stand {
  root=new Group();
  private part(material:MeshLambertMaterial){
    const mesh=new Mesh(cube,material);
    this.root.add(mesh);
    return mesh;
  }
  private shaft=this.part(blank);
  private tip=this.part(blank);
  private line=this.part(nylon);
  private float=this.part(signal);
  private flag=this.part(signal);
  private joint=new Vector3();
  private end=new Vector3();
  private grip=new Vector3(0,.74,0);
  constructor(public pose:HolderPose,public last:number){
    const post=this.part(steel);
    post.scale.set(.075,.85,.075);post.position.y=.34;
    const foot=this.part(blank);
    foot.scale.set(.25,.07,.21);foot.position.y=.03;
    const sleeve=this.part(bands[pose.slot]);
    sleeve.position.y=.7;sleeve.scale.set(.34,.12,.13);sleeve.rotation.z=.35;
    const reel=this.part(steel);
    reel.position.set(.18,.66,0);reel.scale.set(.13,.17,.12);
    this.flag.scale.set(.08,.1,.06);
    this.float.scale.set(.09,.18,.09);
  }
  step(t:number){
    const p=this.pose,k=p.bite?.55+.34*Math.sin(19*t):.025*Math.sin(t*2);
    const length=[1.95,3.05,1.65][p.rod];
    this.root.position.set(p.x,p.height+(p.boat?.036*Math.sin(t*1.6):0),p.y);
    this.root.rotation.y=-p.angle;
    this.joint.set(.53*length,.74+length*(.29-.09*k),0);
    this.end.set(length*.88,.74+length*(.46-.42*k),0);
    span(this.shaft,this.grip,this.joint,.036);
    span(this.tip,this.joint,this.end,.024);
    this.flag.position.copy(this.end);
    this.flag.material=p.bite?signal:bands[p.slot];
    this.float.visible=p.rig===0;
    this.float.position.set(p.distance,(p.surface??0)+.115-this.root.position.y+(p.bite?.14*Math.sin(16*t)-.12:.02*Math.sin(3*t)),0);
    span(this.line,this.end,this.float.position,.01);
  }
}

// A late joiner receives the next nearby pose. Expire drawings if an angler
// walks outside replication range or the room disappears mid-cast.
export class RodHolders {
  private stands=new Map<string,Stand>();
  receive(scene:Scene,now:number,pid:number,slot:number,pose?:HolderPose){
    const key=pid+'/'+slot,old=this.stands.get(key);
    if(!pose){old?.root.removeFromParent();this.stands.delete(key);return;}
    if(old){old.pose=pose;old.last=now;return;}
    const stand=new Stand(pose,now);
    this.stands.set(key,stand);
    scene.add(stand.root);
  }
  tick(now:number){
    for(const [key,stand] of this.stands){
      if(now-stand.last>1.5){stand.root.removeFromParent();this.stands.delete(key);}
      else stand.step(now);
    }
  }
  dispose(){
    for(const stand of this.stands.values())stand.root.removeFromParent();
    this.stands.clear();
  }
}
