import type {LineState} from '../../shared/fishing';
import * as T from 'three';
import { FISH } from '../../shared/fishSpecies';

// Length is one metre from tail to lip, facing +X. The book, swimming
// schools and the fish on a line all use these same coloured triangles.
type Form = 'perch'|'cat'|'trout'|'drum'|'bass'|'sun'|'pike'|'flat'|'cod'|'gar'|'carp'|'tuna'|'mahi'|'mullet';
type Paint = 'bars'|'spots'|'eye'|'band'|'rainbow'|'brook'|'flecks'|'lines'|'scales'|'silver'|'gold'|'stars';
type Spec = [Form,number,number,number,Paint,string];
const designs:Record<string,Spec>={
  // body depth, beam, tail span and back / flank / belly / fins
  yellow_perch:['perch',.30,.145,.26,'bars','364821 edc346 ffecc9 ed641e'],
  channel_cat:['cat',.22,.19,.26,'spots','243541 8196a3 e5dfc8 526575'],
  sea_trout:['trout',.22,.126,.21,'spots','264c50 a2c6c1 fbf4de 637f85'],
  red_drum:['drum',.265,.15,.24,'eye','6e3526 e19758 fbe4be ac4d30'],
  largemouth:['bass',.315,.16,.23,'band','263b22 9fae52 f4ecbc 526536'],
  bluegill:['sun',.449,.16,.255,'bars','174a56 c5ac3f ff9832 438883'],
  smallmouth:['bass',.296,.152,.246,'bars','463525 b98748 f5dba3 885b31'],
  rainbow:['trout',.226,.13,.214,'rainbow','285249 abd2bb fdf1dd a96568'],
  brook:['trout',.257,.14,.214,'brook','243e34 7d8c45 f49049 e84b26'],
  walleye:['perch',.232,.126,.25,'bars','364025 bda04a f9eeca 937a41'],
  pike:['pike',.167,.106,.227,'flecks','243c27 638247 e4e3ac cb7135'],
  crappie:['sun',.383,.132,.26,'spots','17352e b8c7ab f4f0d6 48635b'],
  striper:['bass',.258,.153,.25,'lines','293e58 b9d1d6 fcf6de 566b79'],
  fluke:['flat',.445,.094,.173,'spots','694830 b28b57 e2be78 8c6339'],
  snook:['bass',.203,.112,.244,'band','34554c d9d9a3 fcf7d8 e3b838'],
  surfperch:['sun',.338,.151,.23,'bars','39474e cec8b2 f5e3cc db4c36'],
  lingcod:['cod',.234,.18,.21,'spots','213f3b 679888 c9d5bf 35564f'],
  bluefish:['drum',.228,.13,.254,'silver','143f62 81b2cf f5f4da 436990'],
  gar:['gar',.128,.103,.181,'spots','324430 b2a36a f5e4b8 90723f'],
  carp:['carp',.332,.212,.276,'scales','6e4526 de9d42 f6db9d bd632e'],
  white_perch:['perch',.32,.156,.246,'silver','364853 c5d4ce fff3de 687d7f'],
  mullet:['mullet',.198,.154,.23,'lines','243e54 b3ccd0 f7eecf 698794'],
  starry:['flat',.49,.099,.197,'stars','3e382c 97825c dbba86 e09a45'],
  yellowfin:['tuna',.274,.185,.372,'gold','092555 779cbe e6f3f5 ffd11e'],
  mahi:['mahi',.238,.111,.307,'flecks','006a91 46d5ad f2e537 117dc8'],
  albacore:['tuna',.251,.171,.341,'silver','142d55 94b6ca faf9ec 354e76'],
  bluefin:['tuna',.31,.225,.389,'silver','091b40 527baa e2eaf2 d59a42'],
};
type Point=[number,number,number];
const blend=(a:T.Color,b:T.Color,t:number)=>a.clone().lerp(b,t);
export const catchSpecies=(id:string)=>id.startsWith('catch_')?FISH.findIndex(f=>f.id===id.slice(6)):-1;
export const flatFish=(i:number)=>designs[FISH[i].id][0]==='flat';

export function fishGeometry(i:number){
  const id=FISH[i].id;
  const [form,depth,beam,span,paint,palette]=designs[id];
  const [back,side,belly,fin]=palette.split(' ').map(hex=>new T.Color('#'+hex));
  const ink=new T.Color('#101e27'), ivory=new T.Color('#fff4d9'), gold=new T.Color('#ffc43c');
  const tuna=form==='tuna', flat=form==='flat', long=form==='pike'||form==='gar', deep=form==='sun';
  const fork=tuna||form==='mahi'||id==='bluefish';
  const xyz:number[]=[],rgb:number[]=[];
  function tri(a:Point,b:Point,c:Point,color:T.Color){
    xyz.push(...a,...b,...c);
    for(let j=0;j<3;j++)rgb.push(color.r,color.g,color.b);
  }
  function quad(a:Point,b:Point,c:Point,d:Point,color:T.Color){
    tri(a,b,c,color);tri(a,c,d,color);
  }
  // A faceted spine, with a narrow caudal peduncle and a species-specific head.
  const cheek=form==='gar'?.21:long?.30:form==='mahi'?.367:deep?.305:.339;
  const eyeX=form==='gar'?.242:long?.33:form==='mahi'?.414:flat?.351:.37;
  const stations=[-.354,-.29,-.18,-.04,.105,cheek-.05,cheek,eyeX,.458,.5];
  const widths=long?[.25,.58,.88,1,1,.96,.87,.53,.39,.26]:
    tuna?[.125,.34,.69,.94,1,.78,.59,.49,.2,.025]:
    flat?[.19,.47,.82,1,.97,.78,.68,.52,.22,.05]:
    form==='mahi'?[.22,.38,.57,.76,.89,.99,1,.95,.77,.28]:
    [.24,.48,.78,.95,1,.87,.716,.594,.33,.075];
  const ring=[[-1,0],[-.72,.71],[-.26,1],[.22,1],[.68,.75],[1,0]];
  const rise=(x:number)=>form==='mahi'?x*.108:deep?.012-x*x*.14:form==='carp'?-x*.068:0;
  function point(j:number,k:number,s:number):Point{
    const [y,z]=ring[k],x=stations[j];
    const jaw=j>=7&&(form==='bass'||form==='cod'||long||form==='mahi');
    return [x,rise(x)+depth*.5*widths[j]*y-(jaw&&y>0?widths[j]*(j-7)*.019:0),s*beam*.5*z*widths[j]];
  }
  for(const j of [0,stations.length-1])for(let k=0;k<5;k++)
    quad(point(j,k,1),point(j,k+1,1),point(j,k+1,-1),point(j,k,-1),side);
  const bands=[belly,blend(side,belly,.44),side,blend(side,back,.42),back];
  // Markings are clipped into each flat facet instead of floating decals.
  for(const s of [-1,1])for(let j=0;j<stations.length-1;j++)for(let k=0;k<5;k++){
    const a=point(j,k,s),b=point(j+1,k,s),c=point(j+1,k+1,s),d=point(j,k+1,s);
    const p=(u:number,v:number):Point=>[0,1,2].map(n=>
      (1-v)*(a[n]*(1-u)+b[n]*u)+v*(d[n]*(1-u)+c[n]*u)) as Point;
    const skin=j>=6?blend(bands[k],side,.33):bands[k];
    quad(a,b,c,d,skin);
    if(j>5)continue;
    const mark=(u:number,v:number):Point=>{
      const q=p(u,v);q[2]+=s*.0016;return q;
    };
    const stripe=(v:number,h:number,col:T.Color)=>quad(mark(0,v),mark(1,v),mark(1,v+h),mark(0,v+h),col);
    if(k===2&&paint==='rainbow')stripe(.05,.68,new T.Color('#ef7d8b'));
    if(k===2&&paint==='band')stripe(.36,id==='snook'?.2:.47,blend(back,ink,.35));
    if(k===2&&paint==='gold')stripe(.18,.29,gold);
    if(paint==='lines'&&k>=1&&k<=3)for(const v of [.14,.68])stripe(v,.105,back);
    if(paint==='bars'&&k>=2&&j>0)
      quad(mark(.25,0),mark(.25+.09*k,0),mark(.29+.11*k,1),mark(.21,1),blend(skin,back,.78));
    if(paint==='scales'&&k>0&&k<4)for(let n=0;n<3;n++)
      tri(mark(n/3,.58),mark((n+.45)/3,.11),mark((n+1)/3,.58),blend(skin,back,.31));
    if(['spots','rainbow','brook','stars','flecks'].includes(paint)&&k>=(flat?1:2)&&k<5&&j>0){
      for(let l=0;l<2;l++){
        const u=.22+.5*l,v=.23+((j*13+k*7+l*3)%7)*.085;
        const col=id==='mahi'?new T.Color('#1359a4'):paint==='brook'?(k===2?new T.Color('#ff6928'):gold):
          paint==='flecks'?new T.Color('#e5da7c'):blend(back,ink,.54);
        quad(mark(u-.105,v),mark(u,v-.185),mark(u+.105,v),mark(u,v+.185),col);
      }
    }
  }
  // Bevel the leading edge and split the tail into swept lobes.
  const forkX=fork?-.375:form==='cat'?-.41:flat?-.502:-.46;
  for(const s of [-1,1]){
    const a:Point=[-.322,0,0],tip:Point=[-.5,s*span/2,0],mid:Point=[forkX,0,0];
    const ray:Point=[-.426,s*span*.28,.008];
    tri(a,tip,ray,fin);tri(mid,ray,tip,blend(fin,back,.25));tri(a,ray,mid,fin);
  }
  function fan(x:number,y:number,to:number,top:number,sweep:number,color:T.Color){
    const root:Point=[x,y,0],tip:Point=[x+sweep,top,0],end:Point=[to,y*.72,0];
    const fold:Point=[(to+x+sweep)*.5,top*.85,.006];
    tri(root,tip,fold,color);tri(root,fold,end,blend(color,back,.3));
  }
  if(flat){
    for(const dir of [-1,1])for(let j=1;j<7;j++){
      const a=point(j,dir>0?5:0,1),b=point(j+1,dir>0?5:0,1);
      quad(a,b,[b[0]-.04,b[1]*1.19,0],[a[0]-.04,a[1]*1.19,0],paint==='stars'&&j%2?ink:fin);
    }
  }else{
    const front=long?-.14:form==='mahi'?.4:form==='carp'?.07:.21;
    fan(front,depth*(long?.3:.4),long?-.31:form==='mahi'?-.29:0,depth*(deep?.76:.87),-.075,form==='mahi'?fin:blend(back,fin,.46));
    if(!long&&form!=='mahi')fan(-.05,depth*.35,-.28,depth*.64,tuna?-.19:-.062,fin);
    fan(-.105,-depth*.32,-.27,-depth*.63,tuna?-.14:-.06,fin);
    if(tuna)for(let n=0;n<4;n++)for(const sign of [-1,1]){
      const x=-.186-n*.043,y=sign*(.09-n*.021);
      fan(x,y*.87,x-.031,y+sign*.028,-.023,gold);
    }
  }
  function disc(x:number,y:number,z:number,r:number,color:T.Color){
    const at=(j:number):Point=>[x+Math.cos(j*Math.PI/4)*r,y+Math.sin(j*Math.PI/4)*r,z];
    for(let j=0;j<8;j++)tri([x,y,z],at(j),at(j+1),color);
  }
  for(const s of [-1,1]){
    const z=s*beam*.505;
    const end:Point=[id==='albacore'?-.205:.007,-depth*.31,z*1.59];
    if(!flat||s===1){
      tri([.215,0,z*.71],[.192,-depth*.16,z*.74],end,blend(fin,back,.32));
      tri([.215,0,z*.71],[.037,-.018,z*1.52],end,fin);
    }
    if(flat&&s<0)continue;
    const x=eyeX,y=rise(x)+depth*(flat?.09:.095),r=deep?.035:long?.016:.024;
    const eye=(x:number,y:number)=>{
      const e=s*(beam*.5*widths[7]+.005);
      // Inset the eye socket into the cheek so the rim stays attached in profile.
      for(let k=0;k<8;k++){
        const rim=(j:number):Point=>[x+Math.cos(j*Math.PI/4)*r*1.18,y+Math.sin(j*Math.PI/4)*r*1.18,e];
        tri(rim(k),rim(k+1),[x,y,0],back);
      }
      disc(x,y,e,r*1.18,ink);disc(x,y,e+.001*s,r,ivory);
      disc(x+.002,y,e+.002*s,r*.74,ink);disc(x+.006,y+.006,e+.003*s,r*.23,ivory);
    };
    eye(x,y);if(flat)eye(x-.011,y-.063);
    if(paint==='eye'||id==='bluegill')disc(paint==='eye'?-.26:.24,depth*.116,paint==='eye'?z*.63:z,.024,ink);
    const lip=rise(.5);
    tri([.5,lip,s*.006],[.402,lip-.023,z*.56],[.45,lip-.016,z*.43],ink);
    if(form==='cat'||form==='carp'){
      const n=form==='cat'?.14:.052;
      for(const dir of [-1,1]){
        const tip:Point=[.476+dir*n*.53,lip-n*.71,z*.91];
        tri([.47,lip,z*.23],[.452,lip-.009,z*.26],tip,ink);
        tri(tip,[tip[0]+.009,tip[1],tip[2]],[tip[0]-.026,tip[1]-n*.58,z*1.1],ink);
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geometry.computeVertexNormals();
  return geometry;
}

export class FishModel extends T.Mesh<T.BufferGeometry,T.MeshLambertMaterial>{
  private beat={value:0};
  constructor(readonly species:number,geometry=fishGeometry(species)){
    super(geometry,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
    this.rotation.order='YXZ';
    if(flatFish(species))this.rotation.x=-Math.PI/2;
    this.material.onBeforeCompile=shader=>{
      shader.uniforms.fishBeat=this.beat;
      shader.vertexShader='uniform float fishBeat;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        float flex=1.-smoothstep(-.54,.16,position.x);
        transformed.z+=.115*flex*sin(fishBeat+position.x*6.);
      `);
    };
  }
  swim(phase:number){this.beat.value=phase;}
}

// Small orthographic rasterizer for the field guide. Draw the actual triangles
// into a transparent thumbnail without creating a second WebGL context.
export function fishPortrait(i:number,width=384,height=192,angle=.23){
  const model=fishGeometry(i),{position,color}=model.attributes;
  const pixels=new Uint8ClampedArray(width*height*4);
  const depth=new Float32Array(width*height).fill(-Infinity);
  const projected=Array.from({length:position.count},(_,j)=>new T.Vector3()
    .fromBufferAttribute(position,j).applyEuler(new T.Euler(-angle,-.23,.035)));
  const bounds=new T.Box3().setFromPoints(projected),mid=bounds.getCenter(new T.Vector3());
  const size=bounds.getSize(new T.Vector3()),scale=.93*Math.min(width/size.x,height/size.y);
  for(const p of projected)p.sub(mid).multiplyScalar(scale);
  const light=new T.Vector3(.35,.72,.6).normalize();
  for(let j=0;j<projected.length;j+=3){
    const a=projected[j],b=projected[j+1],c=projected[j+2];
    const u=b.clone().sub(a),v=c.clone().sub(a),normal=u.clone().cross(v);
    const area=normal.z;
    if(Math.abs(area)<1e-6)continue;
    normal.normalize().multiplyScalar(Math.sign(area));
    const rgb=new T.Color().fromBufferAttribute(color as T.BufferAttribute,j)
      .multiplyScalar(.51+.73*Math.max(0,normal.dot(light))).convertLinearToSRGB();
    for(let y=Math.ceil(Math.min(a.y,b.y,c.y));y<=Math.max(a.y,b.y,c.y);y++)
      for(let x=Math.ceil(Math.min(a.x,b.x,c.x));x<=Math.max(a.x,b.x,c.x);x++){
        const s=((x-a.x)*v.y-(y-a.y)*v.x)/area,t=((y-a.y)*u.x-(x-a.x)*u.y)/area;
        if(s<0||t<0||s+t>1)continue;
        const z=a.z+s*u.z+t*v.z,k=(Math.floor(height/2)-y)*width+Math.floor(width/2)+x;
        if(z<=depth[k])continue;
        depth[k]=z;
        pixels[k*4]=rgb.r*255;pixels[k*4+1]=rgb.g*255;pixels[k*4+2]=rgb.b*255;pixels[k*4+3]=255;
      }
  }
  model.dispose();
  return pixels;
}

export class HookedFish extends T.Group {
  private model?:FishModel;
  private first=-1;
  constructor(){super();this.visible=false;}
  follow(info:LineState['strike'],point:T.Vector3,angle:number,time:number,landed=false){
    this.visible=!!info;
    if(!info){this.first=-1;return;}
    if(this.first<0)this.first=time;
    const t=time-this.first;
    const cycle=(t+.06)%4.6;
    const jump=info.jump&&cycle<.72?4.9*cycle*(.72-cycle):0;
    const species=info.species??info.color;
    if(this.model?.species!==species){
      this.model?.removeFromParent();
      this.model?.geometry.dispose();
      this.model?.material.dispose();
      this.model=new FishModel(species);
      this.add(this.model);
    }
    this.model.swim(t*19);
    this.model.position.x=landed?0:-.46;
    this.scale.setScalar(info.length);
    this.rotation.order='YXZ';
    this.rotation.y=Math.PI-angle+.36*Math.sin(t*9);
    this.rotation.z=jump>0?.7-cycle*1.94:.1;

    this.position.copy(point);
    if(!landed)this.position.y+=jump-.23+.038*Math.sin(t*9);
    // The terminal follows the mouth, including on jumps and the catch screen.
    point.set(this.model.position.x+.46,0,0).applyQuaternion(this.model.quaternion);
    point.multiplyScalar(info.length).applyQuaternion(this.quaternion).add(this.position);
  }
}
