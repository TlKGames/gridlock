import { BOATS, METHODS, range, type FleetCommand, type FleetView, type Point } from '../../shared/commercial';
import type { MenuContent,MenuModal,MenuRow } from './menuModal';

export class FleetPanel {
  private view?:FleetView;
  private opened=false;
  private waypoint?:Point & {label:string};
  constructor(private pane:MenuModal,private send:(msg:FleetCommand)=>void,private stepOff:()=>void) {}

  open() {
    this.view=undefined;
    this.opened=true;
    this.pane.open(()=>this.menu());
    this.pane.onClose=()=>{this.opened=false;};
    this.send({t:'fleet',op:'open'});
  }

  receive(v:FleetView|null) {
    if (!this.opened) return;
    if (!v) {this.pane.close();return;}
    this.view=v;
    this.pane.refresh();
  }

  course(body:Point & {angle:number},aboard:boolean) {
    if (!aboard) this.waypoint=undefined;
    const p=this.waypoint;
    if (!p || this.opened) return '';
    const a=Math.atan2(p.y-body.y,p.x-body.x)-body.angle;
    const turn=Math.round(Math.atan2(Math.sin(a),Math.cos(a))*180/Math.PI);
    const steer=Math.abs(turn)<6?'Ahead':(turn<0?'Left ':'Right ')+Math.abs(turn)+'°';
    return p.label+' · '+Math.ceil(range(p,body))+' m · '+(range(p,body)<=12?'Slow down and open Fishing boat':steer);
  }

  private menu():MenuContent {
    const v=this.view,rows:MenuRow[]=[];
    if (!v) return {title:'Fishing boat',subtitle:'Checking the manifest…',rows};
    const act=(op:FleetCommand['op'],index?:number,tag?:string)=>()=>this.send({t:'fleet',op,index,tag});
    const guide=(p:Point,label:string)=>()=>{this.waypoint={x:p.x,y:p.y,label};this.pane.close();};
    const boat=v.boat===undefined?undefined:BOATS[v.boat];
    const title=v.location==='yard'?'Boatyard':v.location==='market'?'Commercial landing':'Fishing boat';
    const subtitle=v.note || (boat?boat.name+' · Hold '+v.count+'/'+boat.capacity+' · $'+v.gross:'Buy a boat with a slip at Herring Quay');
    if (v.location==='yard') {
      if (boat) {
        if (v.active) rows.push({name:'Recall boat',sub:'All passengers must step off first',onClick:act('recall')});
        else {
          if (v.count) rows.push({name:v.cleared?'Warden cleared':'Request warden inspection',
            sub:v.cleared?'Take the manifest to the Fish Market, 4–8 AM':'Required before the market can pay you',disabled:v.cleared,onClick:act('inspect')});
          rows.push({name:'Launch boat',sub:'Invite crew and have them board at the pier',onClick:act('launch')});
        }
      }
      for (const [i,s] of BOATS.entries()) {
        if (i<=(v.boat??-1)) continue;
        const cost=s.price-(boat?.price??0);
        const blocked=v.active || v.count>0 || v.gear.length>0;
        rows.push({name:(boat?'Upgrade to ':'Buy ')+s.name,price:'$'+cost,disabled:blocked,
          sub:blocked?'Moor, retrieve gear and empty the hold first':s.capacity+' units · Includes pot, longline and net',
          onClick:()=>this.pane.ask((boat?'Trade in your boat for the ':'Buy the ')+s.name+' for $'+cost+'?', 'Confirm',act('buy',i))});
      }
    }
    if (v.location==='aboard') {
      rows.push({name:'Step off',sub:'Pull alongside dry land and slow down',onClick:()=>{this.pane.close();this.stepOff();}});
      if (v.guest) return {title,subtitle:'Join the skipper’s crew to work aboard.',rows};
      rows.push({name:'Guide to slip',sub:v.distance+' m '+v.bearing,onClick:guide(v.home,'Home slip')});
      if (v.skipper) rows.push({name:'Moor at pier',sub:'Within 18 m · Everyone steps ashore',onClick:act('moor')});
      rows.push({name:'Crew aboard · '+(1+v.crew),sub:'Split each haul equally among crew aboard at pickup.'});
    }
    if (v.location==='market') {
      const ok=v.trading && v.cleared && !v.active && v.count>0;
      rows.push({name:'Sell full hold',price:'$'+v.gross,disabled:!ok,sub:!v.count?'No cargo':!v.trading?'Market open 4–8 AM':v.active || !v.cleared?'Moor and get Boatyard clearance first':'Your share $'+v.share+' · Crew $'+(v.gross-v.share),
        onClick:()=>this.pane.ask('Sell '+v.count+' units for $'+v.gross+' and settle crew shares?', 'Sell',act('sell',undefined,v.ticket))});
    }
    if (boat) for(const [i,m] of METHODS.entries()) {
      const g=v.gear.find(o=>o.index===i);
      if (v.location==='aboard') {
        if (!g) rows.push({name:'Set '+m.name,sub:m.minutes+' game min · Reserve '+m.max+' units · 60 m offshore',onClick:act('set',i)});
        else {
          rows.push({name:'Guide to '+m.name,sub:g.distance+' m '+g.bearing,onClick:guide(g,m.name)});
          rows.push({name:'Haul '+m.name,sub:g.minutes?g.minutes+' game min left':'Ready · Within 12 m',onClick:act('haul',i,g.tag)});
        }
      } else if(g) rows.push({name:m.name,sub:g.minutes?g.minutes+' game min left':'Ready to haul'});
      if (v.quantities[i]) rows.push({name:v.quantities[i]+' × '+m.catch,fixed:'$'+v.quantities[i]*m.rate});
    }
    if (boat) rows.push({name:'Refresh manifest',onClick:act('open')});
    return {title,subtitle,rows};
  }
}
