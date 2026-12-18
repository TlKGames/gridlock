import { oceanOutlets } from '../../shared/world/watershed';
import { bedField,bedGLSL } from './bedField';
import {TIDE_RANGE,bankLine,seaHeight,MEAN_SEA,BEACH_GRADE} from '../../shared/world/coastHeight';
import * as THREE from 'three';
import { Rng } from '../../shared/rng';
import type { CityMap } from '../../shared/world/city';
import { MOUTH, type Inland, type WaterKind } from '../../shared/world/waterways';

// A periodic height field and its slopes. Hardware mip filtering removes small
// wavelets as the camera rises. The same tile supplies the breakup of foam.
function waveTile(){
  const n=256,h=new Float32Array(n*n),rng=new Rng(5419);
  const ease=(u:number)=>u*u*(3-2*u);
  for(let k=8;k<=128;k*=2){
    const lattice=Float32Array.from({length:k*k},()=>rng.next()-.5);
    const at=(x:number,y:number)=>lattice[(y%k)*k+x%k];
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const x=i*k/n,y=j*k/n,a=Math.floor(x),b=Math.floor(y),u=ease(x-a),v=ease(y-b);
      h[j*n+i]+=Math.pow(8/k,.82)*((1-v)*((1-u)*at(a,b)+u*at(a+1,b))+v*((1-u)*at(a,b+1)+u*at(a+1,b+1)));
    }
  }
  const pixels=new Uint8Array(n*n*4);
  const at=(x:number,y:number)=>h[((y+n)%n)*n+(x+n)%n];
  const byte=(s:number)=>Math.min(255,Math.max(0,128+s*255));
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=(j*n+i)*4;
    pixels[k]=byte(3*(at(i+1,j)-at(i-1,j)));
    pixels[k+1]=byte(3*(at(i,j+1)-at(i,j-1)));
    pixels[k+2]=byte(at(i,j)*.71);
    pixels[k+3]=255;
  }
  const t=new THREE.DataTexture(pixels,n,n);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;
  t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;
  t.generateMipmaps=true;t.needsUpdate=true;
  return t;
}

// Bake distance to each actual shoreline once. The green channel follows the
// tangent of the nearest creek bank so riffles wind around its bends.
function shoreField(a:Inland){
  const n=64,data=new Uint8Array(n*n*4);
  const horizontal=a.x1-a.x0>=a.y1-a.y0;
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=a.x0+(i+.5)*(a.x1-a.x0)/n,y=a.y0+(j+.5)*(a.y1-a.y0)/n;
    let dist=Infinity,tilt=0;
    for(let q=0;q<a.outline.length;q++){
      const p=a.outline[q],b=a.outline[(q+1)%a.outline.length],dx=b.x-p.x,dy=b.y-p.y;
      const t=THREE.MathUtils.clamp(((x-p.x)*dx+(y-p.y)*dy)/(dx*dx+dy*dy||1),0,1);
      const d=(x-p.x-dx*t)**2+(y-p.y-dy*t)**2;
      if(d<dist){dist=d;tilt=horizontal?Math.atan(dy/(dx||.001)):Math.atan(dx/(dy||.001));}
    }
    const k=(j*n+i)*4;
    data[k]=Math.min(255,Math.sqrt(dist)*24);
    data[k+1]=128+tilt*79;
    data[k+3]=255;
  }
  const tex=new THREE.DataTexture(data,n,n);
  tex.minFilter=tex.magFilter=THREE.LinearFilter;tex.needsUpdate=true;
  return tex;
}

const looks={
  ocean:['#073158','#38b6ad',.23,1,1],
  river:['#154950','#87ad83',.12,.75,.32],
  lake:['#103e61','#4fa7a3',.17,.74,.46],
  pond:['#304b38','#839655',.045,.24,.035],
  creek:['#165359','#92c6ad',.22,1.32,.64],
} as const;

// Keep depth writes for spray and glass drawn after the water.
// Coast and river share the same wave phases, even across different meshes.
export class WaterSurface {
  private tile=waveTile();
  readonly scroll={value:new THREE.Vector2()};
  private bank={value:bankLine(MEAN_SEA)};
  private drift={value:0};
  private clock={value:0};
  private weather={value:new THREE.Vector2()};
  constructor(private map:CityMap){}
  update(dt:number,rain:number,storm:number){
    this.clock.value+=dt;
    this.bank.value=bankLine(seaHeight(this.map.city));
    this.drift.value=(MEAN_SEA-seaHeight(this.map.city)) / BEACH_GRADE;
    this.weather.value.set(rain,storm);
  }
  material(kind:WaterKind,a?:Inland){
    const valley=kind==='river'&&!!this.map.city.geography?.valley;
    const {river,shore}=this.map,linked=!!river && this.map.city.edge==='sea' && (kind==='river'||kind==='ocean');
    const openings=kind==='river'||kind==='ocean'?oceanOutlets(this.map.city):[];
    const [deep,shallow,amplitude,speed,foam]=looks[linked||openings.length?'ocean':kind];
    const mat=new THREE.MeshStandardMaterial({color:deep,roughness:.25});
    const showBed=!!this.map.city.landscape;
    mat.transparent=showBed;
    const field=a&&shoreField(a);
    mat.customProgramCacheKey=()=>['surface',kind,valley,linked,openings.length,!!field,showBed].join('-');
    mat.onBeforeCompile=sh=>{
      if(showBed)Object.assign(sh.uniforms,bedField(this.map));
      if(openings.length)Object.assign(sh.uniforms,{
        outlets:{value:openings.map(o=>new THREE.Vector4(o.x,o.y,o.inX,o.inY))},
        outletRadius:{value:new Float32Array(openings.map(o=>o.radius))},
      });
      Object.assign(sh.uniforms,{
        bankLine:this.bank,tideShift:this.drift,seaScroll:this.scroll,waveMap:{value:this.tile},waterTime:this.clock,waterWeather:this.weather,
        waterDeep:{value:new THREE.Color(deep)},waterShelf:{value:new THREE.Color(shallow)},
        riverDeep:{value:new THREE.Color(looks.river[0])},riverShelf:{value:new THREE.Color(looks.river[1])},
        coast:{value:new THREE.Vector4(shore.lo,shore.hiX,shore.hiY,0)},
        channel:{value:new THREE.Vector2(river?(river.y0+river.y1)/2:0,river?(river.y1-river.y0)/2:0)},
        shoreMap:{value:field},bounds:{value:a?new THREE.Vector4(a.x0,a.y0,a.x1-a.x0,a.y1-a.y0):new THREE.Vector4()},
      });
      sh.vertexShader=`
        varying vec2 waterXY;
        uniform float waterTime;
        uniform vec2 waterWeather;
        uniform vec4 coast;
        uniform vec2 channel;
        ${kind==='river'?'attribute vec3 banks; varying vec3 vBanks; uniform float bankLine;':''}
        ${kind==='ocean'?'#define STORM_BEACH\nattribute float sandDepth; attribute vec2 groyne; varying vec2 tip; varying float waterBeach; uniform float tideShift;':''}
      `+sh.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        waterXY=(modelMatrix*vec4(position,1.)).xz;
        ${valley?'vBanks=banks;':kind==='river'?'vBanks=vec3(banks.xy*bankLine,banks.z);':''}
        ${kind==='ocean'?'tip=vec2(groyne.x,max(0.,groyne.y-tideShift)); waterBeach=sandDepth>0.?max(0.,sandDepth+tideShift):0.;':''}
        ${kind==='ocean'||kind==='river'?`
          #ifdef STORM_BEACH
          if(sandDepth>0. && tideShift < -5.){
            vec2 inland=clamp(waterXY,coast.xx,coast.yz)-waterXY;
            float row=length(inland)-sandDepth+5.;
            vec2 drift=inland*(1.-smoothstep(0.,58.,row))*smoothstep(5.,6.,-tideShift);
            transformed.xz+=drift;
            waterXY+=drift;
          }
          #endif
          vec2 edge=min(waterXY-coast.xx,coast.yz-waterXY);
          float dist=${valley?'max(0.,vBanks.x)':kind==='ocean'?'min(length(tip),max(0.,-min(edge.x,edge.y)-waterBeach))':'max(0.,min(waterXY.y-channel.x+channel.y-vBanks.x,channel.x+channel.y-waterXY.y-vBanks.y))'};
          float envelope=smoothstep(0.,7.,dist)*(1.-smoothstep(65.,108.,dist));
          ${kind==='ocean'?'envelope*=smoothstep(0.,5.,tip.x);':''}
          float swellA=sin(dot(waterXY,vec2(.32,.16))+waterTime*1.36);
          float swellB=sin(dot(waterXY,vec2(-.18,.45))+waterTime*1.72);
          float lift=pow(.5+.25*(swellA+swellB),2.);
          transformed.y+=envelope*(lift*${kind==='ocean'?'.19':'.054'}*(1.+waterWeather.y*.65)-.015);
        `:''}
      `);
      sh.fragmentShader=`
        #define BODY_${kind}
        ${valley?'#define VALLEY':''}
        ${showBed?'#define BED_WINDOW\n'+bedGLSL:''}
        ${linked?'#define MOUTH':''}
        ${openings.length?`#define OUTLETS ${openings.length}
          uniform vec4 outlets[OUTLETS];
          uniform float outletRadius[OUTLETS];`:''}
        ${field?'#define BANK_FIELD':''}
        #ifdef BODY_ocean
          varying float waterBeach;
          varying vec2 tip;
        #elif defined(BODY_river)
          varying vec3 vBanks;
        #endif
        varying vec2 waterXY;
        uniform sampler2D waveMap,shoreMap;
        uniform vec4 coast,bounds;
        uniform vec2 channel,waterWeather,seaScroll;
        uniform float waterTime,tideShift;
        uniform vec3 waterDeep,waterShelf,riverDeep,riverShelf;
        const vec3 profile=vec3(${amplitude},${speed.toFixed(2)},${foam.toFixed(3)});
        const vec3 mouthShape=vec3(${MOUTH.offshore}.0,${MOUTH.upstream}.0,${MOUTH.spread});
      `+sh.fragmentShader
        .replace('#include <color_fragment>',surfaceGLSL)
        .replace('#include <roughnessmap_fragment>','float roughnessFactor=waterRough;')
        .replace('#include <normal_fragment_maps>','normal=normalize(mat3(viewMatrix)*waterN);')
        .replace('#include <opaque_fragment>',skyGLSL+'\n#include <opaque_fragment>');
    };
    return mat;
  }
}

const surfaceGLSL=`
  vec2 p=waterXY;
  float d=min(p.x-coast.x,coast.y-p.x);
  float lateral=abs(p.y-channel.x)-channel.y;
  float shoreDist=max(0.,max(-d,max(coast.x-p.y,p.y-coast.z)));
  float fresh=0.;
  vec2 flowDir=vec2(1.,0.);
  vec3 tuning=profile;
  #ifdef MOUTH
    // Keep in sync with riverShare in shared/world/waterways.
    float turnOut=(p.x<coast.x?1.:-1.)*max(0.,-d)*${MOUTH.deflection};
    float side=max(0.,abs(p.y-channel.x-turnOut)-channel.y);
    float share=smoothstep(-mouthShape.x,mouthShape.y,d);
    float ebb=clamp(tideShift*${BEACH_GRADE/TIDE_RANGE},-1.,1.);
    fresh=(share+.38*ebb*share*(1.-share))*(1.-smoothstep(0.,1.+max(0.,-d)*mouthShape.z,side));
    shoreDist=length(vec2(shoreDist,max(0.,-lateral)));
    tuning=mix(profile,vec3(.12,.75,.32),fresh);
  #elif defined(BODY_river)
    fresh=1.;
    shoreDist=max(0.,-lateral);
  #elif defined(BODY_pond)
    shoreDist=4.;
  #endif
  #ifdef VALLEY
    shoreDist=max(0.,vBanks.x);
    flowDir=normalize(vBanks.yz);
  #elif defined(BODY_river)
    shoreDist=max(0.,min(p.y-channel.x+channel.y-vBanks.x,channel.x+channel.y-p.y-vBanks.y));
    flowDir=normalize(vec2(1.,vBanks.z));
  #endif
  #ifdef OUTLETS
    // Match riverShare in the terminal cross-section's local coordinates.
    // A coastal sheet also covers the last part of the river. Give it the
    // same plume inside the banks, avoiding a blue strip through the mouth.
    for(int i=0;i<OUTLETS;i++){
      vec4 o=outlets[i];
      vec2 rel=p-o.xy;
      float along=dot(rel,o.zw);
      float crossBank=dot(rel,vec2(-o.w,o.z));
      if(along<=-mouthShape.x||along>=mouthShape.y||abs(crossBank)>=mouthShape.y)continue;
      float sea=max(0.,-along);
      float side=max(0.,abs(crossBank-sea*${MOUTH.deflection})-outletRadius[i]);
      float plume=1.-smoothstep(0.,1.+sea*mouthShape.z,side);
      #ifdef VALLEY
        plume=1.;
      #endif
      float share=smoothstep(-mouthShape.x,mouthShape.y,along);
      float ebb=clamp(tideShift*${BEACH_GRADE/TIDE_RANGE},-1.,1.);
      fresh=plume*(share+.38*ebb*share*(1.-share));
      #ifdef BODY_ocean
        flowDir=-o.zw;
      #endif
    }
    tuning=mix(profile,vec3(.12,.75,.32),fresh);
  #endif
  #ifdef BANK_FIELD
    vec2 bank=texture2D(shoreMap,(p-bounds.xy)/bounds.zw).rg;
    shoreDist=bank.r*10.625;
    #ifdef BODY_creek
      float angle=(bank.g-.5)*3.22;
      flowDir=vec2(cos(angle),sin(angle));
      if(bounds.w>bounds.z)flowDir=flowDir.yx;
    #endif
  #endif
  #ifdef BODY_ocean
    // Beach geometry carries a signed distance from the actual sand edge.
    shoreDist=min(length(tip),max(0.,shoreDist-waterBeach));
    p+=seaScroll*smoothstep(115.,175.,shoreDist);
  #endif
  float rain=waterWeather.x,wind=waterWeather.y;
  float t=waterTime*tuning.y;
  float run=fresh*.86;
  #ifdef BODY_creek
    run=1.38;
  #endif
  vec2 drift=flowDir*(run*t);
  vec2 q=p-drift;
  mat2 turn=mat2(.8,.6,-.6,.8);
  vec3 broad=texture2D(waveMap,(q+vec2(t*.65,-t*.23))/57.).rgb;
  vec3 chop=texture2D(waveMap,(turn*q+vec2(-t*.31,t*.28))/13.).rgb;
  vec3 detail=texture2D(waveMap,(p+vec2(t*.13,-t*.15)-drift*.77)/3.85).rgb;
  // Refract the bottom through the surface. Bed elevations match the gameplay
  // profiles, with finer sand ripples and stones only visible through shallow water.
  float bed=mix(.146*shoreDist+.41*max(0.,shoreDist-12.),min(7.,.38*shoreDist),fresh);
  #ifdef BODY_lake
    bed=min(10.,.57*shoreDist);
  #elif defined(BODY_pond)
    bed=min(2.65,.4*shoreDist);
  #elif defined(BODY_creek)
    bed=min(1.58,.31*shoreDist);
  #endif
  #ifdef BED_WINDOW
    vec3 nearbyBed=localBed(waterXY);
    // Fade before a refracted line of sight can leave the modeled bed.
    nearbyBed.b*=1.-smoothstep(6.,12.,distance(cameraPosition.xz,waterXY));
    #if !defined(BODY_river) && !defined(BODY_ocean)
      nearbyBed.b*=smoothstep(.08,.58,nearbyBed.r);
    #endif
    float actualDepth=nearbyBed.r;
    #if defined(BODY_river) || defined(BODY_ocean)
      actualDepth=max(.0,actualDepth-tideShift*${BEACH_GRADE});
    #endif
    bed=mix(bed,actualDepth,nearbyBed.b);
  #endif
  float patchiness=texture2D(waveMap,p/26.+.014*chop.xy).b;
  float farFade=1.-smoothstep(22.,135.,length(vViewPosition));
  float offshore=1.-fresh;
  #if !defined(BODY_ocean) && !defined(BODY_river)
    offshore=0.;
  #endif
  float swell=sin(dot(p,vec2(.52,.23))+t*1.62+broad.b*2.2);
  float crossWave=sin(dot(p,vec2(-.21,.93))+t*1.95+chop.b);
  vec2 slope=1.7*(broad.rg-.5)+1.2*((chop.rg-.5)*turn)+(.6+rain)*farFade*(detail.rg-.5);
  slope+=offshore*vec2(.31*swell,.16*crossWave);
  slope+=run*flowDir*(chop.b-.5)*.85;
  float breakers=0.,white=0.;
  float shelf=1.-smoothstep(0.,mix(18.,7.,fresh),shoreDist+2.*(patchiness-.5));
  #ifdef BODY_lake
    shelf=1.-smoothstep(.2,5.,shoreDist);
  #endif
  #ifdef BODY_pond
    shelf=1.-smoothstep(.1,2.8,shoreDist);
    // Local rings grow and die independently on still water.
    vec2 cell=floor(p/4.);
    float age=fract(t*.35+fract(sin(dot(cell,vec2(12.9898,78.233)))*431.34));
    vec2 center=mod(p,4.)-2.;
    float r=length(center);
    slope+=center/max(r,.01)*cos(35.*(r-age*1.55))*(1.-smoothstep(.03,.32,abs(r-age*1.55)))*(1.-age)*farFade;
  #endif
  float lace=chop.b*.48+detail.b*.52;
  float froth=smoothstep(.28,.68,lace);
  #ifdef BODY_creek
    shelf=1.-smoothstep(.1,4.,shoreDist);
    float shoals=smoothstep(.5,.76,patchiness);
    white=shoals*smoothstep(.44,.66,lace);
    slope*=1.+shoals*.75;
  #endif
  #if defined(BODY_ocean) || defined(BODY_lake) || defined(BODY_river)
    // Lines compress as they shoal. No vertical displacement through hulls or piers.
    float phase=.62*shoreDist+3.2*log(1.+shoreDist)+t*1.73+3.6*broad.b+1.12*chop.b;
    float crest=sin(phase);
    float beach=shelf*(1.-fresh);
    breakers=beach*smoothstep(.48,.99,crest+.58*(lace-.5));
    white+=breakers*(.19+.81*froth);
    white+=offshore*smoothstep(.82,1.13,broad.b*.58+chop.b*.36+swell*.18+wind*.19)*froth;
    slope+=beach*vec2(.28,.15)*cos(phase);
    // Long, torn bands of bubbles advect down the channel.
    float streak=texture2D(waveMap,vec2(q.x*.034,q.y*.48)+.055*broad.rg).b;
    white+=fresh*smoothstep(.67,.9,streak)*froth*(.48+shelf);
  #endif
  float reach=.32+.77*offshore+.32*sin(1.83*t+broad.b*4.)+.5*(lace-.5);
  float wash=1.-smoothstep(.04,max(.12,reach+.25),shoreDist);
  white+=wash*(.24+froth);
  float bubbles=clamp(white*tuning.z,0.,1.);
  vec3 waterN=normalize(vec3(slope.x*tuning.x*(1.+wind*.7),1.,slope.y*tuning.x*(1.+wind*.7)));
  float waterRough=mix(.145+.14*wind+.12*(1.-farFade),.68,bubbles);
  vec3 deepTint=mix(waterDeep,riverDeep,fresh),bankTint=mix(waterShelf,riverShelf,fresh);
  vec3 bodyColor=mix(deepTint,bankTint,clamp(shelf*.83+.13*(broad.b-.5),0.,1.));
  bodyColor*=.73+patchiness*.47+chop.b*.14;
  vec3 eyeRay=normalize(cameraPosition-vec3(p.x,.03,p.y));
  vec2 bottom=p-(eyeRay.xz*.61+waterN.xz*.42)*min(4.,bed);
  vec3 grain=texture2D(waveMap,bottom*.68).rgb;
  float stones=grain.b*.4+texture2D(waveMap,bottom*.15).b*.6;
  float sunNet=pow(clamp(1.-abs(chop.b+detail.b-1.)*1.45,0.,1.),5.);
  vec3 bedColor=mix(vec3(.39,.44,.27),vec3(.075,.13,.099),smoothstep(.32,.71,stones));
  bedColor+=vec3(.12,.14,.11)*sunNet;
  float clearWater=.46;
  #ifdef BODY_pond
    clearWater=.22;
  #elif defined(BODY_creek)
    clearWater=.78;
  #endif
  #ifdef BED_WINDOW
    // Lose bottom contrast at grazing angles, under foam and during storms.
    float transmission=(.52+.48*clearWater)*exp(-.27*min(2.7,bed))*smoothstep(.09,.64,eyeRay.y);
    diffuseColor.a=1.-transmission*nearbyBed.b*(1.-bubbles)*(1.-.62*wind);
    clearWater*=1.-nearbyBed.b;
  #endif
  bodyColor=mix(bodyColor,bedColor,clearWater*exp(-bed*.84)*farFade);
  diffuseColor.rgb=mix(bodyColor,vec3(.84,.95,.93),bubbles);
`;
const skyGLSL=`
  // Reflect the scene horizon at grazing angles. Sky fog follows dusk and weather.
  #ifdef USE_FOG
    float facing=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
    float fresnel=.028+.72*pow(1.-facing,4.);
    vec3 reflected=reflect(-normalize(vViewPosition),normal);
    float height=clamp(inverseTransformDirection(reflected,viewMatrix).y,0.,1.);
    vec3 skyTint=fogColor*mix(vec3(.97),vec3(.26,.49,.78),sqrt(height));
    outgoingLight=mix(outgoingLight,skyTint,fresnel*(1.-bubbles));
  #endif
`;
