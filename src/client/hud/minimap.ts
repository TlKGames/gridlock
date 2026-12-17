import { tidalMap } from './tidalMap';
import { portrait } from '../story/portrait';
import { drawTow, drawTractor, drawYard } from './impoundIcon';
import { drawWorks } from './worksMarks';
// Radar: the baked city map around you, place pins, players, hostiles, job blips, and waypoint
// routes as dashed lines in their owners' colors (markers cling to the edge when out of range).
// It turns with you, the way you're facing at the top (an N on the rim marks north), unless the
// setting holds it north-up (game/radarSettings.ts), and in the top-down view it's always north-up;
// the pins and labels stay upright either way.
import { PROPERTIES } from '../../shared/packs';
import { drawTransit } from './transitMap';
import type { YouState, PlayerInfo } from '../../shared/protocol';
import type { CityMap } from '../../shared/world/city';
import { atmsOf } from '../../shared/world/atms';
import { type CardVenue, cardVenues } from '../../shared/world/tables';
import type { Blip } from '../game/jobs';
import { CARD_ICON } from './cardMarks';
import type { Pt } from '../game/route';
import type { Mark } from '../game/waypoint';
import { graveMark } from './graveIcon';
import { MAP_COLORS, bakeCityMap } from './mapArt';
import { drawGlyph } from './mapGlyphs';
import { iconKey } from './mapPlaces';
import { followed, followRing, playerDot, RADAR_PLAYER_R } from './mapPlayers';
import { radarNorthUp } from '../game/radarSettings';
import { phoneBlip } from './phoneIcon';
import { type PlacePin, placePins } from './placePins';

const SCALE = 0.5; // px per meter in the baked image
const JOB_COLOR = '#ffd21f';
const FONT = 'Bahnschrift, "Segoe UI", sans-serif';
/** How fast the turned radar catches up with you (1/s: about 60% of the way in 1/15 s). */
const TURN_RATE = 14;

/** A small round pin with its glyph (the big map's, shrunk); `ring` marks it yours. */
function smallPin(ctx: CanvasRenderingContext2D, px: number, py: number, color: string, glyph: string, r = 5.5, ring = '#000'): void {
  ctx.fillStyle = color; ctx.strokeStyle = ring; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  drawGlyph(ctx, glyph, px, py, r, FONT);
}

export class Minimap {
  readonly baked: HTMLCanvasElement;
  /** A round radar (the HUD's); false: square to the edges (the car's dash screen). */
  round = true;
  private places: PlacePin[];
  /** How far the radar's turned (radians, eased toward `heading`; 0: north-up), and when it last was (ms). */
  private turn = 0;
  private turnedAt = 0;
  /** Direction to put at the top (radians from east; game/radarSettings.ts radarFacing).
   *  On foot this is where you face, not your velocity. Unset: use the drawn angle. */
  heading?: number;
  /** The road crews' trucks out on the streets (hud/worksMarks.ts). */
  works?: YouState['works'];
  /** Held north-up whatever the setting (the top-down view, which never turns). */
  northUp = false;

  /** `baked`: another radar's city image to share. */
  constructor(private map: CityMap, baked?: HTMLCanvasElement) {
    this.baked = baked ?? bakeCityMap(map, SCALE);
    this.places = placePins(map.city, atmsOf(map.city), cardVenues(map.city).filter((v) => v.pinned));
  }

  /** Draws the radar centered on (x, y) with `range` meters to the edge. `hidden`: the kinds the
   *  map legend has switched off. */
  drawRadar(ctx: CanvasRenderingContext2D, size: number, x: number, y: number, angle: number, range: number, players: PlayerInfo[], meId: number,
    owned: Set<number>, hostiles: { x: number; y: number }[], blips: Blip[] = [], marks: Mark[] = [], jobRoute: Pt[] = [], cards: CardVenue[] = [], transit?: YouState['transit'], tow?: YouState['towTruck'], heavy?: YouState['heavyTowTruck'], tractor?: YouState['yardTractor'],
    hidden: ReadonlySet<string> = new Set()): void {
    const k = size / 2 / range;
    ctx.save();
    ctx.clearRect(0, 0, size, size);
    if (this.round) {
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
      ctx.clip();
    }
    ctx.fillStyle = MAP_COLORS.water;
    ctx.fillRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = true;
    // Turned so the way you're heading points up; eased, so a quick turn doesn't jerk it (the same
    // ease at any frame rate, and from where it was after a pause).
    const north = this.northUp || radarNorthUp();
    const want = north ? 0 : -(this.heading ?? angle) - Math.PI / 2;
    const swing = Math.atan2(Math.sin(want - this.turn), Math.cos(want - this.turn));
    const now = performance.now(), dt = Math.min(0.25, Math.max(0, (now - this.turnedAt) / 1000));
    this.turnedAt = now;
    this.turn = Math.abs(swing) < 1e-3 ? want : this.turn + swing * (1 - Math.exp(-dt * TURN_RATE));
    const rot = this.turn, cos = Math.cos(rot), sin = Math.sin(rot), c = size / 2;
    // Turned, the corners reach farther than the edge: the image covers range × √2.
    const reach = rot ? range * Math.SQRT2 : range, src = reach * 2 * SCALE;
    ctx.save(); ctx.translate(c, c); ctx.rotate(rot);
    ctx.drawImage(this.baked, (x - reach) * SCALE, (y - reach) * SCALE, src, src, -reach * k, -reach * k, reach * 2 * k, reach * 2 * k);
    tidalMap(ctx,this.map,-x*k,-y*k,k);
    ctx.restore();
    const to = (wx: number, wy: number) => {
      const dx = (wx - x) * k, dy = (wy - y) * k;
      return [c + dx * cos - dy * sin, c + dx * sin + dy * cos] as const;
    };
    drawTransit(ctx, this.map.city, transit, to, true, hidden);
    if (!hidden.has('impound')) drawYard(ctx,this.map.city,to,true);
    if (!hidden.has('heavyYard')) drawYard(ctx,this.map.city,to,true,undefined,true);
    if (!hidden.has('towTruck')) drawTow(ctx, tow, to, true);
    if (!hidden.has('heavyTruck')) drawTow(ctx, heavy, to, true);
    if (!hidden.has('yardTractor')) drawTractor(ctx, tractor, to, true);
    if (!hidden.has('works')) drawWorks(ctx, this.works, to, true);
    const clampEdge = (px: number, py: number) => {
      const dx = px - size / 2, dy = py - size / 2, m = size / 2 - 9;
      const d = this.round ? Math.hypot(dx, dy) : Math.max(Math.abs(dx), Math.abs(dy));
      return d > m ? [size / 2 + (dx / d) * m, size / 2 + (dy / d) * m] as const : [px, py] as const;
    };
    // Road routes: the job's in the objective's yellow, each waypoint's (yours, and those of whoever
    // rides with you) in its owner's color; a mark's `dots` in short dots.
    for (const [r, color, dots] of [[jobRoute, JOB_COLOR, false] as const, ...marks.map((m) => [m.route, m.color, !!m.dots] as const)]) {
      if (r.length < 2) continue;
      ctx.beginPath();
      r.forEach((p, i) => { const [px, py] = to(p.x, p.y); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.stroke();
      ctx.setLineDash(dots ? [0.1, 5.5] : [7, 5]); ctx.lineWidth = dots ? 3.4 : 2.5; ctx.strokeStyle = color; ctx.stroke();
      ctx.setLineDash([]);
    }
    const off = (px: number, py: number) => px < -6 || py < -6 || px > size + 6 || py > size + 6;
    // Each place under its own glyph, so places of like color (a hospital, a heliport) still tell apart.
    for (const p of this.places) {
      if (hidden.has(p.key)) continue;
      const [px, py] = to(p.x, p.y);
      if (!off(px, py)) smallPin(ctx, px, py, p.color, p.glyph, p.r ? p.r * 0.6 : 5.5);
    }
    if (!hidden.has('cards')) for (const v of cards) {
      const [px, py] = to(v.x, v.y);
      if (!off(px, py)) smallPin(ctx, px, py, CARD_ICON.color, CARD_ICON.glyph);
    }
    for (const p of this.map.city.properties) {
      const [px, py] = to(p.x, p.y);
      if (off(px, py)) continue;
      const icon = PROPERTIES[p.spec].icon;
      if (icon) {
        // Its own small pin (a saloon's mug), ringed green when it's yours.
        if (!hidden.has(iconKey(icon.label))) smallPin(ctx, px, py, icon.color, icon.glyph, 5.5, owned.has(p.id) ? '#6fe08a' : '#000');
        continue;
      }
      if (hidden.has('property')) continue;
      ctx.fillStyle = owned.has(p.id) ? '#6fe08a' : 'rgba(111,224,138,0.35)';
      ctx.beginPath(); ctx.moveTo(px, py - 5); ctx.lineTo(px + 5, py + 4); ctx.lineTo(px - 5, py + 4); ctx.fill();
    }
    for (const b of blips) {
      if (b.kind && hidden.has(b.kind)) continue;
      if (b.shape === 'phone' && hidden.has('phones')) continue;
      // The job objective and ringing phones stick to the radar edge so you always know which way to go.
      const [px, py] = b.shape === 'star' || b.shape === 'phone' ? clampEdge(...to(b.x, b.y)) : to(b.x, b.y);
      if (px < -6 || py < -6 || px > size + 6 || py > size + 6) continue;
      if (b.shape === 'phone') { phoneBlip(ctx, px, py, 6.5, b.color); continue; }
      if (b.portrait) {
        portrait(ctx, px, py, 9, b.color, b.portrait);
        continue;
      }
      if (b.kind === 'yours') { smallPin(ctx, px, py, b.color, b.glyph ?? '⌂'); continue; }
      ctx.fillStyle = b.color; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (b.shape === 'star') { ctx.moveTo(px, py - 7); ctx.lineTo(px + 6, py + 5); ctx.lineTo(px - 6, py + 5); ctx.closePath(); }
      else ctx.arc(px, py, 3.5, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    for (const m of marks) {
      const [px, py] = clampEdge(...to(m.point.x, m.point.y));
      if (m.grave) { graveMark(ctx, px, py); continue; }
      if (m.follow !== undefined && !hidden.has('players')) continue; // the player it follows is ringed (below)
      ctx.fillStyle = m.color; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(px, py, 2.2, 0, Math.PI * 2); ctx.fill();
    }
    for (const h of hostiles) {
      const [px, py] = to(h.x, h.y);
      ctx.fillStyle = Math.floor(performance.now() / 250) % 2 ? '#ff3b30' : '#3b6bff';
      ctx.beginPath(); ctx.arc(px, py, 3, 0, Math.PI * 2); ctx.fill();
    }
    const fm = followed(marks);
    if (!hidden.has('players')) for (const p of players) {
      if (p.id === meId) continue;
      const [px, py] = clampEdge(...to(p.x, p.y));
      if (fm?.follow === p.id) followRing(ctx, px, py, RADAR_PLAYER_R + 4, fm.color);
      playerDot(ctx, px, py, RADAR_PLAYER_R, p.color, !!p.down);
    }
    // Turned with you: an N on the rim where north is (facing due north too, or it would blink).
    if (!north) {
      const m = c - 11, nx = c + m * sin, ny = c - m * cos;
      ctx.fillStyle = 'rgba(11,13,16,0.85)'; ctx.beginPath(); ctx.arc(nx, ny, 8, 0, Math.PI * 2); ctx.fill();
      ctx.font = `700 11px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff'; ctx.fillText('N', nx, ny + 0.5);
    }
    // Self arrow.
    ctx.translate(size / 2, size / 2);
    ctx.rotate(angle + rot);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000';
    ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-6, 5.5); ctx.lineTo(-3, 0); ctx.lineTo(-6, -5.5); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
}
