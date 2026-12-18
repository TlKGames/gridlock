import {point,horizontal,type Side} from '../../shared/world/frontier';
import { tidalMap } from './tidalMap';
import { MapLayers } from './mapLayers';
import { portrait } from '../story/portrait';
import { drawTow, drawTractor, drawYard } from './impoundIcon';
import { drawWorks } from './worksMarks';
// The city map (M): pan by dragging, zoom with the wheel, click to set a waypoint (click it again
// or right-click to clear), hover a pin for its name; the legend (mapLegend.ts) hides or shows kinds.
// Click another player and the waypoint follows them (hud/mapPlayers.ts).
// A controller pans with the D-pad, zooms with the bumpers and drops the waypoint at the center.
// By touch: drag, pinch to zoom, tap for the waypoint (hud/mapTouch.ts).
import { DISTRICTS, FACTIONS, PROPERTIES, RULES } from '../../shared/packs';
import { drawTransit } from './transitMap';
import type { YouState, PlayerInfo } from '../../shared/protocol';
import type { CityMap } from '../../shared/world/city';
import { atmsOf } from '../../shared/world/atms';
import { groundOf } from '../../shared/world/levels';
import { type Mark, validWaypoint } from '../game/waypoint';
import { MAP_H, MAP_W } from '../../shared/world/cityTypes';
import { type CardVenue, cardVenues } from '../../shared/world/tables';
import { CARD_ICON, venueLabel } from './cardMarks';
import type { Blip } from '../game/jobs';
import type { Pt } from '../game/route';
import { graveMark } from './graveIcon';
import { OFFSHORE_LIMIT, offshore } from '../../shared/sim/offshore';
import { MAP_COLORS, bakeCityMap } from './mapArt';
import { drawGlyph } from './mapGlyphs';
import { crosshair, FONT, halo, pin, tooltip, waypointPin } from './mapDraw';
import { gamesAt, iconKey } from './mapPlaces';
import { MapLegend } from './mapLegend';
import { phoneBlip } from './phoneIcon';
import { BLIP_KIND, type PlacePin, placePins } from './placePins';
import { attachMapTouch } from './mapTouch';
import { drawMapPlayers, followed, playerAt } from './mapPlayers';
import { drawPins, GROUP_BELOW, type Pin, type PinMark } from './mapClusters';

const ZOOM_MIN = 0.3, ZOOM_MAX = 3;

export interface MapFrame {
  me: { x: number; y: number; angle: number };
  players: PlayerInfo[]; meId: number;
  owned: Set<number>; owners: Map<number, string>;
  towTruck?: YouState['towTruck'];
  heavyTowTruck?: YouState['heavyTowTruck'];
  yardTractor?: YouState['yardTractor'];
  transit?: YouState['transit'];
  /** The road crews' trucks out on the streets (hud/worksMarks.ts). */
  works?: YouState['works'];
  blips: Blip[];
  /** Your own waypoint (clicking it again clears it). */
  waypoint: Pt | null;
  /** Every waypoint to draw (yours and those of whoever rides with you), in its owner's color. */
  marks: Mark[];
  /** Road route to the job objective (drawn in the objective's yellow). */
  jobRoute: Pt[];
  /** Card games you know of (hud/cardMarks.ts). */
  cards: CardVenue[];
}

const JOB_COLOR = '#ffd21f';


export class BigMap {
  readonly layers: MapLayers;
  links:Partial<Record<Side,{code:string;seed:number}>>={};
  private baked: HTMLCanvasElement;
  private cx = MAP_W / 2;
  private cy = MAP_H / 2;
  private zoom = 0.9;
  private margin = 0;
  private tracking = false;
  private landZoom = 0.9;
  /** Marker kinds the legend has switched off (the radar honors them too). */
  readonly hidden: Set<string>;
  private legend: MapLegend;
  /** Every fixed place's pin (hud/placePins.ts). */
  private places: PlacePin[];
  private pins: Pin[] = [];
  private mouse: { x: number; y: number } | null = null;
  private drag: { x: number; y: number; moved: boolean } | null = null;
  private padMode = false;
  private last: MapFrame | null = null;
  onWaypoint: (p: Pt | null) => boolean = () => false;
  /** Another player picked: the waypoint follows them. */
  onFollow: (p: PlayerInfo) => void = () => {};

  readonly events=new AbortController();
  constructor(private root: HTMLElement, private canvas: HTMLCanvasElement, private map: CityMap, request=()=>{}) {
    this.layers=new MapLayers(root,map,request);
    this.baked = bakeCityMap(map, 1);
    const venues = cardVenues(map.city);
    // Card rooms with their own pin (a casino's floor) list their games on its hover label.
    this.places = placePins(map.city, atmsOf(map.city), venues.filter((v) => v.pinned));
    this.legend = new MapLegend(root, map, this.places, venues.some((v) => !v.pinned));
    this.hidden = this.legend.hidden;
    canvas.addEventListener('mousedown', (e) => { if (e.button === 0) this.drag = { x: e.offsetX, y: e.offsetY, moved: false }; });
    canvas.addEventListener('mousemove', (e) => {
      this.padMode = false;
      this.mouse = { x: e.offsetX, y: e.offsetY };
      if (!this.drag) return;
      const dx = e.offsetX - this.drag.x, dy = e.offsetY - this.drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) this.drag.moved = true;
      if (this.drag.moved) { this.center(this.cx - dx / this.zoom, this.cy - dy / this.zoom); this.drag.x = e.offsetX; this.drag.y = e.offsetY; }
    });
    canvas.addEventListener('mouseleave', () => { this.mouse = null; this.drag = null; });
    window.addEventListener('mouseup', (e) => {
      const d = this.drag;
      this.drag = null;
      if (d && !d.moved && e.target === canvas) this.pick(e.offsetX, e.offsetY);
    }, {signal:this.events.signal});
    canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); this.onWaypoint(null); });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoomAt(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.offsetX, e.offsetY);
    }, { passive: false });
    // Touch: drag, pinch, tap for the waypoint (hud/mapTouch.ts).
    attachMapTouch(canvas, {
      pan: (dx, dy) => { this.center(this.cx - dx / this.zoom, this.cy - dy / this.zoom); },
      zoomAt: (f, sx, sy) => this.zoomAt(f, sx, sy),
      tap: (sx, sy) => this.pick(sx, sy),
    });
  }

  get isOpen(): boolean { return !this.root.hidden; }

  private center(x: number, y: number): void {
    this.tracking=false;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this.cx = Math.max(-this.margin, Math.min(MAP_W+this.margin, x));
    this.cy = Math.max(-this.margin, Math.min(MAP_H+this.margin, y));
    this.pins = [];
  }

  open(x: number, y: number): void {
    this.layers?.open();
    const ground = groundOf(x, y);
    this.margin=offshore(ground.x,ground.y)>0?OFFSHORE_LIMIT:0;
    this.center(ground.x, ground.y);
    this.drag = this.mouse = this.last = null;
    this.root.hidden = false;
    if(this.margin){
      this.tracking=true;
      this.landZoom=this.zoom;
      this.zoom=Math.max(ZOOM_MIN,Math.min(ZOOM_MAX,Math.min(this.canvas.clientWidth,this.canvas.clientHeight)/560));
    }
  }

  close(): void {
    if(this.margin)this.zoom=this.landZoom;
    this.margin=0;
    this.root.hidden = true;
    this.legend.blur();
  }

  /** Controller: D-pad pans, bumpers zoom, A drops/clears the waypoint at the center. */
  nav(c: string): void {
    this.padMode = true;
    const step = 140 / this.zoom;
    if (c === 'up') this.center(this.cx, this.cy - step);
    else if (c === 'down') this.center(this.cx, this.cy + step);
    else if (c === 'left') this.center(this.cx - step, this.cy);
    else if (c === 'right') this.center(this.cx + step, this.cy);
    else if (c === 'zoomIn') this.zoomAt(1.25);
    else if (c === 'zoomOut') this.zoomAt(1 / 1.25);
    else if (c === 'ok') this.pick(this.canvas.clientWidth / 2, this.canvas.clientHeight / 2, false);
  }

  private zoomAt(f: number, sx = this.canvas.clientWidth / 2, sy = this.canvas.clientHeight / 2): void {
    const before = this.toWorld(sx, sy);
    this.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, this.zoom * f));
    const after = this.toWorld(sx, sy);
    this.center(this.cx + (before.x - after.x), this.cy + (before.y - after.y));
  }

  private toWorld(sx: number, sy: number): Pt {
    return { x: this.cx + (sx - this.canvas.clientWidth / 2) / this.zoom, y: this.cy + (sy - this.canvas.clientHeight / 2) / this.zoom };
  }

  private toScreen(x: number, y: number): [number, number] {
    return [(x - this.cx) * this.zoom + this.canvas.clientWidth / 2, (y - this.cy) * this.zoom + this.canvas.clientHeight / 2];
  }

  /** Pick players first. Mouse and touch can also zoom into a grouped pin. */
  private pick(sx: number, sy: number, groups = true): void {
    const target = this.toWorld(sx, sy);
    if (!validWaypoint(target)) return;
    const f = this.last;
    if (f && !this.hidden.has('players')) {
      const follow = followed(f.marks)?.follow;
      const p = playerAt(f.players, f.meId, (x, y) => this.toScreen(x, y), sx, sy, follow);
      if (p) {
        if (follow === p.id) this.onWaypoint(null);
        else this.onFollow(p);
        return;
      }
    }
    const g = groups && this.pins.find(p => p.group && Math.hypot(p.x - sx, p.y - sy) < 13);
    if (g) this.zoomAt(Math.max(2, GROUP_BELOW / this.zoom * 1.05), g.x, g.y);
    else this.toggleWaypoint(target);
  }

  private toggleWaypoint(p: Pt): void {
    const w = this.last?.waypoint;
    if (w && Math.hypot(w.x - p.x, w.y - p.y) * this.zoom < 16) this.onWaypoint(null);
    else this.onWaypoint(p);
  }

  draw(f: MapFrame): void {
    this.last = f;
    if(this.tracking){
      this.cx=f.me.x;
      this.cy=f.me.y;
    }
    const cv = this.canvas, dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const ctx = cv.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = this.margin ? MAP_COLORS.water : '#0b0d10';
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = this.zoom < 1.5;
    const [ox, oy] = this.toScreen(0, 0);
    ctx.drawImage(this.baked, ox, oy, MAP_W * this.zoom, MAP_H * this.zoom);
    tidalMap(ctx,this.map,ox,oy,this.zoom);
    const sample=this.padMode ? null : this.mouse;
    const focus=this.layers?.draw(ctx,ox,oy,this.zoom,this.toWorld(sample?.x??w/2,sample?.y??h/2));
    this.labels(ctx);
    for(const e of this.map.city.exits??[]){
      const link=this.links[e.side],sea=e.kind==='ocean';
      const at=sea?(horizontal(e.side)?MAP_W:MAP_H)/2:e.at;
      const p=point(e.side,at,-56),[x,y]=this.toScreen(p.x,p.y);
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 12px '+FONT;
      halo(ctx,(sea?'OCEAN':'INTERSTATE · '+e.kind.toUpperCase())+(link?' → '+link.code:''),x,y,sea?'#90dbea':'#ffc568');
      if(link)halo(ctx,'Seed '+link.seed,x,y+15,'#fafafa');
    }
    this.route(ctx, f);
    this.pins = [];
    if (!focus) {
      drawTransit(ctx, this.map.city, f.transit, (x, y) => this.toScreen(x, y), false, this.hidden, this.pins);
      if (!this.hidden.has('impound')) drawYard(ctx,this.map.city,(x,y) => this.toScreen(x,y),false,this.pins);
      if (!this.hidden.has('heavyYard')) drawYard(ctx,this.map.city,(x,y) => this.toScreen(x,y),false,this.pins,true);
      if (!this.hidden.has('heavyTruck')) drawTow(ctx, f.heavyTowTruck, (x,y) => this.toScreen(x,y), false, this.pins);
      if (!this.hidden.has('yardTractor')) drawTractor(ctx, f.yardTractor, (x,y) => this.toScreen(x,y), false, this.pins);
      if (!this.hidden.has('towTruck')) drawTow(ctx, f.towTruck, (x,y) => this.toScreen(x,y), false, this.pins);
      if (!this.hidden.has('works')) drawWorks(ctx, f.works, (x, y) => this.toScreen(x, y), false, this.pins);
      // Place pins are gathered, then drawn grouped when zoomed out (mapClusters.ts).
      const marks: PinMark[] = [];
      const mark = (x: number, y: number, color: string, glyph: string, label: string, r = 9, ring?: string) => {
        const [px, py] = this.toScreen(x, y);
        if (px > -20 && py > -20 && px < w + 20 && py < h + 20) marks.push({ x: px, y: py, color, glyph, r, label, ring });
      };
      this.properties(ctx, f, mark); // each kind hides with its own toggle
      for (const p of this.places) if (!this.hidden.has(p.key)) mark(p.x, p.y, p.color, p.glyph, p.label, p.r);
      this.legend.count('cards', f.cards.length);
      if (!this.hidden.has('cards')) for (const v of f.cards) mark(v.x, v.y, CARD_ICON.color, CARD_ICON.glyph, venueLabel(v));
      drawPins(ctx, marks, this.zoom, this.pins, pin);
      this.legend.count('yours', f.blips.filter((b) => b.kind === 'yours').length);
      this.blips(ctx, f.blips);
    }
    if (!this.hidden.has('players')) this.people(ctx, f);
    if (this.padMode) crosshair(ctx, w / 2, h / 2);
    // A pad's crosshair names what it's on (a player: that A makes the waypoint follow them).
    const at = this.padMode ? { x: w / 2, y: h / 2 } : this.mouse;
    if (at && !this.drag?.moved) tooltip(ctx, this.pins, at, w, h, this.legend.box);
  }

  private blips(ctx: CanvasRenderingContext2D, blips: Blip[]): void {
    for (const b of blips) {
      if (b.kind && this.hidden.has(b.kind)) continue;
      const [px, py] = this.toScreen(b.x, b.y);
      if (b.shape === 'phone') {
        if (this.hidden.has('phones')) continue;
        phoneBlip(ctx, px, py, 9, b.color);
        this.pins.push({ x: px, y: py, label: RULES.jobPost === 'post' ? 'Job post with work: walk up to it to take it' : 'Payphone ringing: walk into it to answer' });
        continue;
      }
      if (b.portrait) {
        portrait(ctx, px, py, 15, b.color, b.portrait);
        if (b.label) this.pins.push({ x: px, y: py, label: b.label });
        continue;
      }
      if (b.kind === 'yours') { pin(ctx, px, py, b.color, b.glyph ?? BLIP_KIND.yours.glyph, 8.5); if (b.label) this.pins.push({ x: px, y: py, label: b.label }); continue; }
      // Where to go (the objective, a story mission's start, trouble) shows bigger, with a white
      // ring; a story start or trouble carries its legend glyph.
      const big = b.shape === 'star';
      ctx.fillStyle = b.color; ctx.strokeStyle = big ? '#fff' : '#000'; ctx.lineWidth = big ? 2.5 : 2;
      ctx.beginPath(); ctx.arc(px, py, big ? 8 : 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (b.kind) drawGlyph(ctx, BLIP_KIND[b.kind].glyph, px, py, 7, FONT, b.kind === 'trouble' ? '#fff' : '#111');
      if (b.label) this.pins.push({ x: px, y: py, label: b.label });
    }
  }

  private labels(ctx: CanvasRenderingContext2D): void {
    if (this.zoom < 0.4) return;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const plan=this.map.city.geography;
    if(plan){
      const [x,y]=this.toScreen(MAP_W/2,36);
      ctx.font=`700 18px ${FONT}`;
      halo(ctx,plan.name.toUpperCase(),x,y,'#eee');
    }
    for (const d of plan?.districts ?? DISTRICTS) {
      if (this.map.city.landscape?.generation?.omit?.some(k=>k===d.zone)) continue;
      // (Seeds are fractions of the map's height on both axes: world/worldSpec.ts.)
      const [px, py] = this.toScreen(d.x * MAP_H, d.y * MAP_H);
      ctx.font = `600 ${Math.round(11 + this.zoom * 3)}px ${FONT}`;
      halo(ctx, d.name.toUpperCase().split('').join(' '), px, py, 'rgba(235,238,242,0.75)');
      const gang = d.gang ? FACTIONS.find((g) => g.id === d.gang) : undefined;
      if (gang) { ctx.font = `700 ${Math.round(10 + this.zoom * 2)}px ${FONT}`; halo(ctx, gang.name.toUpperCase(), px, py + 15, gang.color); }
    }
  }

  private route(ctx: CanvasRenderingContext2D, f: MapFrame): void {
    for (const [r, color, dots] of [[f.jobRoute, JOB_COLOR, false] as const, ...f.marks.map((m) => [m.route, m.color, !!m.dots] as const)]) {
      if (r.length < 2) continue;
      ctx.beginPath();
      r.forEach((p, i) => { const [x, y] = this.toScreen(p.x, p.y); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.setLineDash([]); ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.stroke();
      // A mark's `dots` (a delivery robot's) in short dots, apart from the job's dashed yellow.
      ctx.setLineDash(dots ? [0.1, 8] : [12, 8]); ctx.lineWidth = dots ? 4.5 : 3.5; ctx.strokeStyle = color; ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const m of f.marks) {
      const [x, y] = this.toScreen(m.point.x, m.point.y);
      // A followed player is ringed instead (drawn with the players).
      if (m.grave) graveMark(ctx, x, y, 1.5); else if (m.follow === undefined || this.hidden.has('players')) waypointPin(ctx, x, y, 1.3, m.color);
    }
  }

  private properties(ctx: CanvasRenderingContext2D, f: MapFrame,
    mark: (x: number, y: number, color: string, glyph: string, label: string, r?: number, ring?: string) => void): void {
    for (const p of this.map.city.properties) {
      const mine = f.owned.has(p.id), owner = f.owners.get(p.id);
      const [px, py] = this.toScreen(p.x, p.y);
      const spec = PROPERTIES[p.spec];
      const icon = spec.icon;
      const own = mine ? 'yours' : owner ?? `$${spec.price.toLocaleString('en-US')}`;
      const games = gamesAt(this.map.city, p.id);
      const label = games ? `${p.name} · ${own}\n${games}` : `${p.name} · ${own}`;
      if (icon) {
        // Its own pin (a saloon's mug), hidden with its own legend toggle; yours ringed green.
        if (!this.hidden.has(iconKey(icon.label))) mark(p.x, p.y, icon.color, icon.glyph, label, 8.5, mine ? '#6fe08a' : owner ? '#7d8288' : undefined);
        continue;
      } else {
        if (this.hidden.has('property')) continue;
        ctx.fillStyle = mine ? '#6fe08a' : owner ? '#7d8288' : 'rgba(111,224,138,0.6)';
        ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(px, py - 7); ctx.lineTo(px + 6, py - 1); ctx.lineTo(px + 6, py + 6); ctx.lineTo(px - 6, py + 6); ctx.lineTo(px - 6, py - 1); ctx.closePath();
        ctx.fill(); ctx.stroke();
      }
      this.pins.push({ x: px, y: py, label });
    }
  }

  private people(ctx: CanvasRenderingContext2D, f: MapFrame): void {
    const me = this.toScreen(f.me.x, f.me.y);
    drawMapPlayers(ctx, f.players, f.meId, f.marks, (x, y) => this.toScreen(x, y), this.pins, this.legend.box, me);
    const [mx, my] = me;
    ctx.save(); ctx.translate(mx, my); ctx.rotate(f.me.angle);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-8, 7.5); ctx.lineTo(-4, 0); ctx.lineTo(-8, -7.5); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

}
