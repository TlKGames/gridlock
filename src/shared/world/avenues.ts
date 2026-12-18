import type { RoadLayout } from './roadgen';
import type { RoadNode,Segment,RoadLine } from './cityTypes';
import type { Point } from './watershed';

const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const side=(a:Point,b:Point,c:Point)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const cell=(lines:RoadLine[],v:number)=>{
  let i=0;
  while(i+1<lines.length-1 && lines[i+1].pos<v)i++;
  return i;
};

// The local frontage loops end where the valley begins. Join them to
// surveyed avenues by visibility, reserving every new link for routing.
export function avenues(L:RoadLayout,nodes:RoadNode[],segs:Segment[]){
  const w=L.geography!.valley!;
  const local=nodes.slice();
  const ids=new Map<Point,RoadNode>();
  function junction(p:Point){
    const known=ids.get(p);
    if(known)return known;
    const n:RoadNode={id:nodes.length,...p,i:cell(L.xs,p.x),j:cell(L.ys,p.y),
      segs:[],lights:false,wv:10,wh:10};
    ids.set(p,n);nodes.push(n);
    return n;
  }
  function join(a:RoadNode,b:RoadNode,bridge=false,main=false){
    const axis=Math.abs(a.x-b.x)>Math.abs(a.y-b.y)?'h':'v';
    if(axis==='h'?a.x>b.x:a.y>b.y)[a,b]=[b,a];
    const length=distance(a,b),id=segs.length;
    segs.push({id,a:a.id,b:b.id,x0:a.x,y0:a.y,x1:b.x,y1:b.y,
      axis,ux:(b.x-a.x)/length,uy:(b.y-a.y)/length,lanes:1,width:main?10:8,
      bridge,parking:false,sidewalk:2,name:bridge?'River Bridge':main?'River Parkway':'Crosstown'});
    for(const n of [a,b]){
      n.segs.push(id);n.lights=false;
      if(n.segs.length>=3)n.stopAxis='all';
    }
  }
  for(const [k,path] of w.avenues.entries()){
    for(let i=1;i<path.length;i++)join(junction(path[i-1]),junction(path[i]),false,k<2);
  }
  for(const i of w.crossings)join(junction(w.avenues[0][i]),junction(w.avenues[1][i]),true,true);
  const parent=nodes.map(n=>n.id);
  function root(i:number):number{
    while(i!==parent[i])i=parent[i]=parent[parent[i]];
    return i;
  }
  for(const s of segs)parent[root(s.a)]=root(s.b);
  const candidates=[];
  for(const a of ids.values())for(const b of local){
    const d=distance(a,b);
    if(d>340 || d<(L.geography!.formed?32:22) || L.xs[b.i].rail || L.ys[b.j].rail)continue;
    candidates.push({a,b,d});
  }
  // Prefer a through street to a dead end when a second surveyed
  // corridor is in sight. Do not shortcut between vertices on one curve.
  for(const a of ids.values())if(a.segs.length===1)for(const b of ids.values()){
    const d=distance(a,b);
    if(d>63&&d<200&&root(a.id)!==root(b.id))candidates.push({a,b,d});
  }
  candidates.sort((x,y)=>x.d-y.d);
  const used:RoadNode[]=[];
  for(const {a,b,d} of candidates){
    const required=root(a.id)!==root(b.id);
    if(!required && a.segs.length!==1 && (d>165||used.some(p=>distance(p,a)<115)))continue;
    if(!required&&d>205)continue;
    if(a.segs.length>=4||b.segs.length>=4)continue;
    // No junction through a parcel, across a different street or across
    // the channel. Ordinary local connectors never become bridges.
    let ok=true;
    for(let t=8;t<d-6;t+=6){
      const x=a.x+(b.x-a.x)*t/d,y=a.y+(b.y-a.y)*t/d;
      if(L.cellCluster[cell(L.ys,y)*(L.xs.length-1)+cell(L.xs,x)]>=0){ok=false;break;}
    }
    if(!ok || w.channel.some(p=>Math.abs(side(a,b,p))<d*(p.radius+13) &&
      (p.x-a.x)*(p.x-b.x)+(p.y-a.y)*(p.y-b.y)<0))continue;
    for(const s of segs){
      const p=nodes[s.a],q=nodes[s.b];
      if(p===a||p===b||q===a||q===b){
        const o=p===a||p===b?p:q,other=o===p?q:p,target=o===a?b:a;
        // Leave room for the inside curb and stop line. Reject turns back along the incoming arm.
        const limit=L.geography!.formed?(o.segs.length===1?-.16:.55):.84;
        if((target.x-o.x)*(other.x-o.x)+(target.y-o.y)*(other.y-o.y)>d*distance(o,other)*limit){ok=false;break;}
      }else if(side(a,b,p)*side(a,b,q)<=0 && side(p,q,a)*side(p,q,b)<=0){ok=false;break;}
    }
    if(!ok)continue;
    join(a,b);used.push(a);
    parent[root(b.id)]=root(a.id);
  }
  if(L.geography?.frontage)trimSpurs(nodes,segs);
}

// Remove dangling survey lines before assigning persistent IDs. Keep local
// frontage streets and crossings, even when they are the only access to a lot.
function trimSpurs(nodes:RoadNode[],segs:Segment[]){
  const ends=nodes.filter(n=>n.segs.length===1),removed=new Set<number>();
  for(const n of ends){
    if(n.segs.length!==1)continue;
    const s=segs[n.segs[0]];
    if(s.ux===undefined||s.bridge)continue;
    removed.add(s.id);
    const next=nodes[s.a===n.id?s.b:s.a];
    next.segs=next.segs.filter(id=>id!==s.id);
    n.segs=[];
    if(next.segs.length===1)ends.push(next);
    if(next.segs.length<3)delete next.stopAxis;
  }
  const remap=new Map<number,number>();
  let k=0;
  for(const n of nodes)if(n.segs.length){
    remap.set(n.id,k);n.id=k;nodes[k++]=n;n.segs=[];
  }
  nodes.length=k;k=0;
  for(const s of segs)if(!removed.has(s.id)){
    s.a=remap.get(s.a)!;s.b=remap.get(s.b)!;
    nodes[s.a].segs.push(k);nodes[s.b].segs.push(k);
    s.id=k;segs[k++]=s;
  }
  segs.length=k;
}
