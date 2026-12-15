// Other players on the maps: a big dot in their color (with their name on the big map, hud/bigMap.ts;
// on the radar, hud/minimap.ts), and the one your waypoint follows ringed in its color. Picking one on
// the big map (a click, a tap, or a pad's A at the crosshair) sets a waypoint that follows them
// (game/waypoint.ts); picking them again clears it.
import type { PlayerInfo } from '../../shared/protocol';
import type { Mark } from '../game/waypoint';
import type { Pin } from './mapClusters';
import { FONT, halo } from './mapDraw';

/** A player's dot on the big map and on the radar (px). */
export const MAP_PLAYER_R = 9, RADAR_PLAYER_R = 7;
/** How near a player's dot (px) a click or the crosshair picks them. */
const PICK_PX = 18;

type ToScreen = (x: number, y: number) => [number, number];

/** A player's dot: their color, a dark edge and a white rim inside it, so any color reads on the map.
 *  Down (waiting for someone to get them up, systems/revive.ts), a red cross on white over it. */
export function playerDot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, down = false): void {
  ctx.fillStyle = color; ctx.strokeStyle = '#000'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(x, y, r - 2.5, 0, Math.PI * 2); ctx.stroke();
  if (!down) return;
  const a = r * 0.75, b = r * 0.28;
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(x, y, r - 2.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e8261c';
  ctx.fillRect(x - b, y - a, b * 2, a * 2);
  ctx.fillRect(x - a, y - b, a * 2, b * 2);
}

/** The ring round the player your waypoint follows, in the waypoint's color. */
export function followRing(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(0,0,0,0.7)';
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 3; ctx.strokeStyle = color;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
}

/** The player a waypoint follows, if one does. */
export const followed = (marks: readonly Mark[]): Mark | undefined => marks.find((m) => m.follow !== undefined);

const priority = (p: PlayerInfo, follow?: number) => (p.down ? 2 : 0) + Number(follow === p.id);

type Box = { x: number; y: number; rx: number; ry: number };

/** Try nearby rows on both sides of the dot, keeping the text and its halo in CSS pixels.
 *  If a crowd fills the nearby space, keep the dot and its full tooltip. */
function nameBox(x: number, y: number, width: number, w: number, h: number, legend: HTMLElement, taken: Box[]): Box | null {
  const ry = 11;
  for (let row = 0; row < 6; row++) {
    for (const side of [-1, 1]) {
      const cy = y + side * (29 + row * 23);
      if (cy < ry || cy > h - ry) continue;
      const left = cy - ry < legend.offsetTop + legend.offsetHeight ? legend.offsetLeft + legend.offsetWidth + 4 : 0;
      const rx = Math.min(width, w - left) / 2;
      if (w - left < 32) continue;
      const cx = Math.max(left + rx, Math.min(w - rx, x));
      if (!taken.some(b => Math.abs(cx - b.x) < rx + b.rx && Math.abs(cy - b.y) < ry + b.ry)) {
        return { x: cx, y: cy, rx, ry };
      }
    }
  }
  return null;
}

/** Everyone else on the big map, named, each with a hover label saying what picking them does. */
export function drawMapPlayers(ctx: CanvasRenderingContext2D, players: readonly PlayerInfo[], meId: number, marks: readonly Mark[],
  to: ToScreen, pins: Pin[], legend: HTMLElement, me: [number, number]): void {
  const f = followed(marks), w = ctx.canvas.clientWidth, h = ctx.canvas.clientHeight;
  const taken: Box[] = [{ x: me[0], y: me[1], rx: 13, ry: 13 }];
  const dots = [];
  for (const p of players) {
    if (p.id === meId) continue;
    const [x, y] = to(p.x, p.y), on = f?.follow === p.id;
    const r = on ? 17 : 11;
    if (x < -r || y < -r || x > w + r || y > h + r) continue;
    taken.push({ x, y, rx: r, ry: r });
    dots.push({ p, x, y, on, priority: priority(p, f?.follow) });
  }
  // Give scarce rows to downed and followed players first, independent of packet order.
  dots.sort((a, b) => b.priority - a.priority || a.p.id - b.p.id);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `700 14px ${FONT}`;
  for (const { p, x, y, on } of dots) {
    const name = p.down ? `${p.name} · Down` : p.name;
    pins.push({ x, y, label: `${name}\n${on ? 'Your waypoint follows them' : 'Set a waypoint that follows them'}` });
    const width = ctx.measureText(name).width;
    const box = nameBox(x, y, width + 8, w, h, legend, taken);
    if (!box) continue;
    taken.push(box);
    ctx.save();
    ctx.translate(box.x, box.y);
    if (width > box.rx * 2 - 8) ctx.scale((box.rx * 2 - 8) / width, 1);
    halo(ctx, name, 0, 0, '#fff');
    ctx.restore();
  }
  // Paint priority dots last so a stack cannot bury the red cross.
  for (const { p, x, y, on } of dots.reverse()) {
    if (on) followRing(ctx, x, y, MAP_PLAYER_R + 5, f!.color);
    playerDot(ctx, x, y, MAP_PLAYER_R, p.color, !!p.down);
  }
}

/** The player whose dot is under a screen point, if any (the nearest). */
export function playerAt(players: readonly PlayerInfo[], meId: number, to: ToScreen, sx: number, sy: number, follow?: number): PlayerInfo | null {
  let best: PlayerInfo | null = null, bd = PICK_PX;
  for (const p of players) {
    if (p.id === meId) continue;
    const [px, py] = to(p.x, p.y), d = Math.hypot(px - sx, py - sy);
    if (d > bd || d >= PICK_PX) continue;
    if (d === bd && best) {
      const delta = priority(p, follow) - priority(best, follow);
      if (delta < 0 || (delta === 0 && p.id > best.id)) continue;
    }
    bd = d; best = p;
  }
  return best;
}
