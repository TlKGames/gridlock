import type { CityMap } from '../../shared/world/city';
import type { VehicleSpec } from '../../shared/packs';
import { seaHeight } from '../../shared/world/coastHeight';
import { at, slipAt } from '../../shared/world/marinas';
import * as THREE from 'three';
import { END, FREEBOARD, GRADE, HEAD, HINGE, LANE, RUN, type Marina } from '../../shared/world/marinas';
import { Batch, lambert, UNIT } from './instancing';

// Each site has three local frames. Local +Z points out to sea, -X runs
// along the quay. Only the deck translation and gangway slope change.
export class MarinaView {
  readonly floats=new THREE.Group();
  readonly gangway=new THREE.Group();
  readonly root=new THREE.Group();
  constructor(scene:THREE.Scene,readonly site:Marina){
    const {root,floats,gangway}=this;
    root.position.set(site.x,0,site.y);
    root.rotation.y=Math.atan2(site.nx,site.ny);
    root.name=site.name+' Marina';
    gangway.matrixAutoUpdate=false;
    root.add(floats,gangway);scene.add(root);
    const mat=lambert(),box=UNIT.box();
    const fixed=new Batch(box,mat),deck=new Batch(box,mat),hinge=new Batch(box,mat);
    const dark='#273746',silver='#b7c7cb',paint='#ffb531',rubber='#1b2530';
    // Grooved concrete launch lane with yellow edge stripes, blue winch
    // housing and a bright launch chevron between the painted lines.
    const lane=(u:number,d:number,w:number,len:number,z:number,h:number,c:string)=>
      fixed.add(-LANE-u,z-GRADE*d,d,w,h,len,c,0,-GRADE*len);
    lane(0,RUN/2,4,RUN,-.28,.288,'#858984');
    for(let i=1;i<36;i++)lane(0,i/3,3.58,.04,.009,.008,'#5a625f');
    for(const sign of [-1,1]){
      lane(sign*1.86,6,.13,12,.006,.012,paint);
      for(let k=0;k<6;k++)lane(sign*(.07+k*.14),3-k*.14,.17,.25,.015,.008,'#f8f2da');
    }
    fixed.add(-LANE-1.72,-.31,1.5,.28,1.13,.28,dark);
    fixed.add(-LANE-1.72,.64,1.5,.5,.34,.48,'#187ea6');
    fixed.add(-LANE-1.72,.98,1.5,.47,.05,.44,paint);
    for(const side of [-1,1]){
      hinge.add(side*1.19,-.19,HINGE/2,.12,.27,HINGE,silver);
      for(const y of [.49,.98])hinge.add(side*1.19,y,HINGE/2,.072,.074,HINGE,silver);
      for(let k=0;k<=5;k++)hinge.add(side*1.19,.04,.1+k*(HINGE-.2)/5,.07,.98,.07,dark);
    }
    hinge.add(0,-.14,HINGE/2,2.32,.11,HINGE,dark);
    for(let k=0;k<32;k++)hinge.add(0,-.05,(k+.5)*HINGE/32,2.32,.05,HINGE/32-.015,k%2?'#aeb8b6':'#99a7a8');
    const wood=['#b38c63','#bc956c','#a77c53','#b88d5f'];
    function pontoon(u:number,start:number,end:number,w:number){
      const length=end-start,mid=(start+end)/2,n=Math.ceil(length/.22);
      deck.add(-u,-.67,mid,w-.14,.5,length-.08,dark);
      deck.add(-u,-.19,mid,w,.13,length,'#705038');
      for(let k=0;k<n;k++)deck.add(-u,-.07,start+(k+.5)*length/n,w,.07,length/n-.009,wood[k%4]);
    }
    pontoon(0,HINGE,HEAD,10.3);
    for(const u of [-4.5,0,4.5]){
      pontoon(u,HEAD,END,1.3);
      for(const side of [-1,1]){
        const edge=-u+side*.59;
        deck.add(edge,-.31,13.5,.14,.14,8,rubber);
        for(const d of [10.4,13.5,16.6]){
          deck.add(edge,-.46,d,.19,.45,.26,'#e4ebda');
          deck.add(edge,.01,d,.08,.1,.14,dark);
          deck.add(edge,.11,d,.1,.046,.36,silver);
        }
      }
      deck.add(-u,-.02,END-.07,1.31,.035,.12,paint);
      if(u!==0){
        const x=-u+Math.sign(u)*.38;
        fixed.add(x,-3,END-.44,.23,4.07,.23,dark);
        fixed.add(x,.81,END-.44,.24,.14,.24,paint);
        fixed.add(x,1.07,END-.44,.25,.13,.25,'#edf4e9');
        deck.add(x,-.12,END-.44,.41,.26,.41,silver);
      }
    }
    // A life ring on the headwalk, clear of the path down the center.
    deck.add(-4.52,0,HINGE+.32,.13,1.12,.13,dark);
    const ring=new THREE.Mesh(new THREE.TorusGeometry(.34,.085,6,20),new THREE.MeshLambertMaterial({color:0xf55a20}));
    ring.position.set(-4.52,.75,HINGE+.22);floats.add(ring);
    for(const s of [-1,1]){
      deck.add(-4.52+s*.34,.69,HINGE+.22,.18,.12,.18,'#faf4dc');
      deck.add(-4.52-.06,.66+s*.34,HINGE+.22,.12,.18,.18,'#faf4dc');
    }
    fixed.buildTile(root);deck.buildTile(floats);hinge.buildTile(gangway);
  }
  update(tide:number){
    this.floats.position.y=tide+FREEBOARD;
    this.gangway.matrix.elements[9]=this.floats.position.y/HINGE;
    this.gangway.matrixWorldNeedsUpdate=true;
  }
}

// A boat rolls independently of the pontoon. Transform the cleats into hull
// space each frame so the two lines stay attached while the gunwale moves.
const lines=new WeakMap<THREE.Object3D,THREE.Group>();
const cord=new THREE.CylinderGeometry(.022,.022,1,5);
const hemp=new THREE.MeshLambertMaterial({color:0xf1c47d});
const up=new THREE.Vector3(0,1,0),start=new THREE.Vector3(),finish=new THREE.Vector3();
const inverse=new THREE.Matrix4(),dir=new THREE.Vector3();
export function mooringLines(root:THREE.Object3D,map:CityMap,tied:boolean,spec:VehicleSpec){
  let group=lines.get(root);
  const slip=tied&&slipAt(map,root.position.x,root.position.z);
  if(!slip){if(group)group.visible=false;return;}
  if(!group){
    group=new THREE.Group();
    for(let i=0;i<2;i++)group.add(new THREE.Mesh(cord,hemp));
    lines.set(root,group);root.add(group);
  }
  group.visible=true;
  root.updateMatrix();
  inverse.copy(root.matrix).invert();
  const {m,center}=slip;
  const forward=Math.cos(root.rotation.y)*m.nx-Math.sin(root.rotation.y)*m.ny>0?1:-1;
  for(let i=0;i<2;i++){
    const side=i?1:-1;
    const cleat=at(m,Math.sign(center)*3.91,side>0?16.6:10.4);
    finish.set(cleat.x,seaHeight(map.city)+FREEBOARD+.12,cleat.y).applyMatrix4(inverse);
    start.set(side*forward*spec.length*.34,spec.height*.66,Math.sign(finish.z)*spec.width*.37);
    const line=group.children[i];
    line.position.lerpVectors(start,finish,.5);
    dir.subVectors(finish,start);
    line.scale.y=dir.length();
    line.quaternion.setFromUnitVectors(up,dir.normalize());
  }
}
