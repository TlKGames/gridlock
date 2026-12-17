import type { CityMap } from '../../shared/world/city';
import { MAP_H, MAP_W } from '../../shared/world/cityTypes';
import { groundAt } from '../../shared/world/terrain';
import { ZONES } from '../../shared/packs';
import type { S2C } from '../../shared/protocol';

const modes=['Standard','Elevation','Zoning','Population','Jobs'] as const;
type Mode=typeof modes[number];
type Stats=Extract<S2C,{t:'mapStats'}>;
const zones=['#d489ef','#a598ff','#f8c464','#42c994','#abda6a','#539adb','#fa9279','#da7446','#7689ae','#37bada','#479549','#a8926a'];
const heights=['#398194','#64ae97','#bbcc7e','#f2b55a','#e87652','#ba7568','#fff1cc'];
const counts=['#323e53','#416ba1','#2eb4b6','#b5da81','#ffbf58','#fc704e'];
const bin=(n:number,limits:number[])=>limits.filter(v=>n>=v).length;
const feet=[0,3,6,10,20,40], people=[1,10,25,50,100];
export class MapLayers {
  private mode:Mode='Standard';
  private stats?:Stats;
  private refresh=0;
  private panel=document.createElement('div');
  private key=document.createElement('div');
  private readout=document.createElement('div');
  private elevation?:HTMLCanvasElement;
  private row=0;
  private total=0;
  private buttons:HTMLButtonElement[]=[];

  constructor(private root:HTMLElement,private map:CityMap,private request:()=>void){
    this.panel.className='map-layers';
    const nav=document.createElement('div');
    this.buttons=modes.map(mode=>{
      const button=document.createElement('button');
      button.textContent=mode;
      button.onclick=()=>{this.mode=mode;this.open();button.blur();};
      nav.append(button);
      return button;
    });
    this.panel.append(nav,this.key,this.readout);
    root.append(this.panel);
    this.open();
  }

  open(){
    this.buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(this.mode===modes[i])));
    this.root.classList.toggle('thematic',this.mode!=='Standard');
    this.key.replaceChildren();
    this.readout.textContent='';
    const swatch=(color:string,label:string)=>{
      const tag=document.createElement('span');
      tag.style.borderColor=color;
      tag.textContent=label;
      this.key.append(tag);
    };
    if(this.mode==='Zoning'){
      const used=new Set(this.map.city.blocks.map(b=>b.zone));
      used.forEach(i=>swatch(zones[i]??ZONES[i].mapColor,ZONES[i].name));
    }else if(this.mode==='Elevation'){
      ['Below 0','0–3','3–6','6–10','10–20','20–40','40+ ft'].forEach((s,i)=>swatch(heights[i],s));
    }else if(this.mode!=='Standard'){
      ['0','1–9','10–24','25–49','50–99','100+'].forEach((s,i)=>swatch(counts[i],s));
      this.refresh=0;
      if(this.stats)this.receive(this.stats);
    }
  }
  receive(stats:Stats){
    this.stats=stats;
    this.total=this.values()!.reduce((n,v)=>n+v,0);
  }
  private values(){return this.mode==='Jobs'?this.stats?.jobs:this.stats?.residents;}

  // Rasterize once in small batches. Keep waterways transparent and probe
  // the precise street/deck height under the cursor independently of zoom.
  private relief(){
    const step=5;
    if(!this.elevation){
      this.elevation=document.createElement('canvas');
      this.elevation.width=Math.ceil(MAP_W/step);
      this.elevation.height=Math.ceil(MAP_H/step);
    }
    const cv=this.elevation,c=cv.getContext('2d')!,until=performance.now()+3;
    while(this.row<cv.height && performance.now()<until){
      const y=(this.row+.5)*step;
      for(let i=0;i<cv.width;i++){
        const x=(i+.5)*step;
        // The live tide path owns the intertidal strip. Never bake exposed
        // sand into the elevation cache where it would cover a rising tide.
        const {lo,hiX,hiY,river}=this.map.shore;
        if(this.map.city.edge==='sea'&&(x<lo||x>hiX||y<lo||y>hiY||
          river&&y>river.y0&&y<river.y1&&!this.map.city.bridges.some(b=>x>=b.x0&&x<=b.x1)))continue;
        if(this.map.isWater(x,y))continue;
        c.fillStyle=heights[bin(groundAt(x,y)/.3048,feet)];
        c.fillRect(i,this.row,1,1);
      }
      this.row++;
    }
    return cv;
  }

  draw(ctx:CanvasRenderingContext2D,ox:number,oy:number,zoom:number,{x,y}:{x:number;y:number}){
    if(this.mode==='Standard')return false;
    ctx.save();
    ctx.globalAlpha=.6;
    const block=this.map.blockAt(x,y);
    let label='';
    if(this.mode==='Elevation'){
      const cv=this.relief();
      ctx.drawImage(cv,ox,oy,cv.width*5*zoom,cv.height*5*zoom);
      label=this.map.isWater(x,y)?'Water':(groundAt(x,y)/.3048).toFixed(1)+' ft above city datum';
      if(this.row<cv.height)label+=' · Mapping terrain…';
    }else{
      const zoning=this.mode==='Zoning';
      if(!zoning && performance.now()>=this.refresh){
        this.refresh=performance.now()+30000;
        this.request();
      }
      const data=this.values();
      if(zoning || data)for(const b of this.map.city.blocks){
        const r=b.rect;
        ctx.fillStyle=zoning?zones[b.zone]??ZONES[b.zone].mapColor:counts[bin(data![b.id],people)];
        ctx.fillRect(ox+r.x0*zoom,oy+r.y0*zoom,(r.x1-r.x0)*zoom,(r.y1-r.y0)*zoom);
      }
      if(zoning)label=block?ZONES[block.zone].name:'Move over a block';
      else if(!data)label='Loading census…';
      else label=(block?data[block.id]:'—')+(this.mode==='Jobs'?' primary jobs':' residents')+' on block · '+this.total.toLocaleString()+' citywide';
    }
    ctx.restore();
    if(this.readout.textContent!==label)this.readout.textContent=label;
    return true;
  }
}
