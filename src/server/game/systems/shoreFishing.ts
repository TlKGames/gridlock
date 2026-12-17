import { BAITS, buyerAt, castAt, FISH, fishMarkets, LINES, LOG_PAGE, RODS,
  type Catch, type FishCommand, type FishView, type Tackle } from '../../../shared/fishing';
import { spotFor } from '../../../shared/gearGrid';
import { itemIndex } from '../../../shared/packs';
import { Mode, type S2C } from '../../../shared/protocol';
import { uuid } from '../determinism';
import type { Player } from '../entities';
import { carried, detach, everything, isGun, newU, placeIn, rectsOf } from '../items/gear';
import type { World } from '../world';
import { inHours } from './fishMarket';

interface Cast {
  x:number; y:number; target:NonNullable<ReturnType<typeof castAt>>;
  fish:Catch; phase:Exclude<FishView['phase'],'ready'>;
  until:number; tension:number; distance:number; pulling:boolean;
}
const hour = (h:number) => (h%12||12)+(h<12?' AM':' PM');
const rig = (t?:Tackle) => !!t && [t.rod,t.line,t.bait].every(Number.isInteger) &&
  !!RODS[t.rod] && !!LINES[t.line] && !!BAITS[t.bait];

function hooked(w:World, water:'salt'|'fresh', t:Tackle):Catch {
  // Cut bait favours the bigger bottom feeders. A long rod reaches larger fish.
  const heavy = w.rng.next() < [0.2,0.48,0.8][t.bait];
  const species = (water==='salt'?2:0)+(heavy?1:0);
  const f = FISH[species];
  const size = Math.min(1,w.rng.next()*.9+t.rod*.1);
  const inches = Math.round((f.min+(f.max-f.min)*size)*10)/10;
  const pounds = Math.max(.1,Math.round(f.shape*inches**3*10)/10);
  return {species,inches,pounds,price:Math.round(8+f.rate*pounds),id:uuid(),day:w.gameDay+1};
}

export class ShoreFishing {
  private active = new Map<Player,Cast>();
  constructor(private w:World, private checkpoint:()=>void) {}

  leave(pl:Player) { this.active.delete(pl); }

  private angler(pl:Player) {
    const p = this.w.peds.get(pl.pid);
    if (!p || this.w.players.get(pl.id)!==pl || pl.mode!==Mode.Foot || pl.jailed || pl.gone ||
        p.dead || p.down || p.vehicle || p.move || p.body.alt>.2 || this.w.map.isWater(p.body.x,p.body.y)) return;
    return p.body;
  }

  private reply(pl:Player, note='', page=0) {
    const w = this.w, b = this.angler(pl);
    const m = b && buyerAt(w.map,b.x,b.y);
    const spot = b && castAt(w.map,w.statics,b.x,b.y);
    if (!m && !spot) {
      this.leave(pl);
      pl.send({t:'fish',view:null} satisfies S2C);
      return;
    }
    const market = m && inHours((w.gameMinutes/60)%24,[m.spec.open,m.spec.rush]);
    const shop = m ?? fishMarkets(w.map)[0];
    const book = pl.fishing, entries = book?.entries ?? [];
    const ids = new Set<string>();
    for (const {t} of everything(pl.gear)) if (!isGun(t) && t.catchId) ids.add(t.catchId);
    const best:Catch[] = [], held:Catch[] = [];
    for (const c of entries) {
      if (!c.sold && ids.has(c.id)) held.push(c);
      if (!best[c.species] || c.pounds>best[c.species].pounds ||
          c.pounds===best[c.species].pounds && c.inches>best[c.species].inches) best[c.species]=c;
    }
    page = Math.max(0,Math.min(page|0,Math.ceil(entries.length/LOG_PAGE)-1));
    const end = entries.length-page*LOG_PAGE;
    const a = this.active.get(pl);
    pl.send({t:'fish',view:{commercial:!!pl.fleet,phase:a?.phase ?? 'ready',water:spot?.water,market,
      hours:shop && hour(shop.spec.open)+'–'+hour(shop.spec.rush),
      tackle:book?.tackle ?? {rod:0,line:0,bait:0},note,tension:a?.tension,distance:a?.distance,pulling:a?.pulling,
      total:entries.length,page,entries:entries.slice(Math.max(0,end-LOG_PAGE),end).reverse(),
      best:best.filter(Boolean),carried:held}} satisfies S2C);
  }

  private finish(pl:Player, note:string) {
    this.leave(pl);
    this.reply(pl,note);
  }

  update() {
    for (const [pl,a] of this.active) this.advance(pl,a);
  }

  private advance(pl:Player,a:Cast) {
    const w = this.w, b = this.angler(pl);
    if (!b || Math.hypot(b.x-a.x,b.y-a.y)>1.2 || !w.map.isWater(a.target.x,a.target.y) ||
        w.statics.raycast(b.x,b.y,a.target.x,a.target.y,1.8)) {
      this.finish(pl,'Cast ended. Stay by the water.');
      return;
    }
    if (w.time<a.until) return;
    if (a.phase==='waiting') {
      a.phase='bite'; a.until=w.time+6;
      this.reply(pl,'A bite! Set the hook within six seconds.');
    } else this.finish(pl,'The fish got away.');
  }

  handle(pl:Player,msg:FishCommand) {
    const w=this.w;
    if (msg.op==='close') return this.leave(pl);
    const b = this.angler(pl);
    if (!b) return this.finish(pl,'');
    const a = this.active.get(pl);
    if (a) {
      this.advance(pl,a);
      if (!this.active.has(pl)) return;
    }
    if (msg.op==='open' || msg.op==='log') return this.reply(pl,'',msg.page);
    if (msg.op==='release') return this.finish(pl,'Line retrieved.');
    if (msg.op==='sell' && !a) {
      const m = buyerAt(w.map,b.x,b.y);
      if (!m || !inHours((w.gameMinutes/60)%24,[m.spec.open,m.spec.rush])) return this.reply(pl,'The buyer is unavailable.');
      const fish = pl.fishing?.entries.find(c=>c.id===msg.id && !c.sold);
      if (!fish) return this.reply(pl,'No unsold catch with that tag.');
      for (const {t,at} of everything(pl.gear)) {
        if (isGun(t) || t.catchId!==fish.id || t.i!==itemIndex('catch_'+FISH[fish.species].id)) continue;
        detach(pl.gear,at);
        fish.sold=true;
        w.earn(pl,fish.price);
        w.onGear(pl);
        this.checkpoint();
        return this.reply(pl,FISH[fish.species].name+' sold · +$'+fish.price);
      }
      return this.reply(pl,'Bring the tagged catch to the stall.');
    }
    if (msg.op==='cast' && !a) {
      const t=msg.tackle, target=castAt(w.map,w.statics,b.x,b.y);
      if (!target || !t || !rig(t) || itemIndex('catch_yellow_perch')<0) return this.reply(pl,'No clear cast here.');
      if (!carried(pl.gear).some(g=>spotFor(g.w,g.h,rectsOf(g),[1,1]))) return this.reply(pl,'Inventory full. Free one cell before casting.');
      const book = pl.fishing ??= {entries:[],tackle:t};
      book.tackle={rod:t.rod,line:t.line,bait:t.bait};
      const quick = t.bait===(target.water==='salt'?1:0);
      this.active.set(pl,{x:b.x,y:b.y,target,fish:hooked(w,target.water,t),phase:'waiting',
        until:w.time+2+w.rng.next()*3+(quick?0:2)+t.line,tension:25,distance:8+t.rod*4,pulling:false});
      return this.reply(pl,'Watch the float. Wait for a bite.');
    }
    if (!a || !pl.fishing) return;
    const t=pl.fishing.tackle;
    if (msg.op==='strike' && a.phase==='bite') {
      a.phase='fight'; a.until=w.time+40;
      return this.reply(pl,'Hook set. Reel while the line is slack.');
    }
    if ((msg.op==='reel' || msg.op==='ease') && a.phase==='fight') {
      if (msg.op==='reel') {
        a.distance=Math.max(0,a.distance-(t.rod?3:2));
        a.tension+=20+Math.min(15,Math.ceil(a.fish.pounds))+(a.pulling?28:0)-8*t.line;
        a.pulling=true;
      } else {
        a.tension=a.pulling ? Math.max(20,a.tension-(t.rod?24:30)) : a.tension-30;
        a.pulling=false;
      }
      if (a.tension>=100 || a.tension<=0) return this.finish(pl,a.tension>=100?'Line snapped.':'The hook slipped loose.');
      if (!a.distance) {
        a.phase='net'; a.until=w.time+20;
        return this.reply(pl,'Within reach! Net the fish.');
      }
      return this.reply(pl,a.pulling?'The fish is running. Ease the line.':'The fish is tiring. Reel in.');
    }
    if (msg.op==='net' && a.phase==='net') {
      const c=a.fish, name=FISH[c.species].name;
      const i=itemIndex('catch_'+FISH[c.species].id);
      if (i<0 || !placeIn(carried(pl.gear),{u:newU(),i,n:1,catchId:c.id,catchLb:c.pounds})) {
        return this.reply(pl,'Inventory full. Release the fish or make space and retry.');
      }
      pl.fishing.entries.push(c);
      this.leave(pl);
      w.onGear(pl);
      this.checkpoint();
      this.reply(pl,name+' · '+c.inches+' in · '+c.pounds+' lb · $'+c.price);
    }
  }
}
