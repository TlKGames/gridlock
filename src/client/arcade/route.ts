// PAPER ROUTE's look (its rules: shared/arcade/route): the street from above at dawn scrolling down
// past the bike, houses both sides (subscribers' in color, the rest gray), mailboxes at the curb,
// the crossroads halfway, the training course past the finish; papers in flight and where they fell.
import { DAYS, mirror, OBSTACLES, STREET } from '../../shared/arcade/route/data';
import { present } from '../../shared/arcade/route/hazards';
import { bikeHeight, type RouteState } from '../../shared/arcade/route/index';
import { BONUS_S0, BONUS_S1, CROSS_S0, CROSS_S1, FINISH, type Hazard, type House } from '../../shared/arcade/route/street';
import type { ArcadeLook } from './look';
import { scoreText, text } from './pixelFont';

const W = 240, H = 320, PX = 6, X0 = STREET.laneLine - W / PX / 2, BIKE_Y = 250;
const sx = (x: number) => Math.round((x - X0) * PX);
const pick = <T,>(a: T[], n: number) => a[n % a.length];

/** Fills the band of x [a, b] on both sides of the street (mirrored), between screen rows y0..y1. */
function both(g: CanvasRenderingContext2D, a: number, b: number, y0: number, y1: number, c: string): void {
  g.fillStyle = c;
  g.fillRect(sx(a), y0, sx(b) - sx(a), y1 - y0);
  g.fillRect(sx(mirror(b)), y0, sx(mirror(a)) - sx(mirror(b)), y1 - y0);
}

function house(g: CanvasRenderingContext2D, h: House, y: (s: number) => number): void {
  const look = h.sub ? STREET.subscriberLook : STREET.plainLook;
  const top = y(h.s1), bot = y(h.s0), front = h.side ? mirror(STREET.front) : STREET.front, back = h.side ? mirror(X0 - 1) : X0 - 1;
  const xa = sx(Math.min(front, back)), xb = sx(Math.max(front, back));
  // Its path and porch, the roof (a ridge down the middle), a window broken, the paper on the step.
  const porch = h.side ? mirror(STREET.porch) : STREET.porch, walk = h.side ? mirror(-3.3) : -3.3, dy = y(h.door);
  g.fillStyle = '#b9b2a0';
  g.fillRect(Math.min(sx(porch), sx(walk)), dy - 3, Math.abs(sx(walk) - sx(porch)), 6);
  g.fillStyle = pick(look.walls, h.look);
  g.fillRect(Math.min(sx(front), sx(porch)), dy - 7, Math.abs(sx(porch) - sx(front)), 14);
  // Walls showing round the eaves; a subscriber's roof in their color, the rest slate.
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.fillRect(xa + 3, top + 3, xb - xa, bot - top);
  g.fillStyle = pick(look.walls, h.look);
  g.fillRect(xa, top, xb - xa, bot - top);
  g.fillStyle = h.sub ? pick(look.accents, h.look >> 4) : pick(look.roofs, h.look >> 2);
  g.fillRect(xa + 2, top + 2, xb - xa - 4, bot - top - 4);
  g.fillStyle = 'rgba(255,255,255,0.15)';
  g.fillRect(xa + 2, top + 2, xb - xa - 4, 2);
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.fillRect(Math.round((xa + xb) / 2), top + 2, 1, bot - top - 4);
  g.fillStyle = pick(look.accents, h.look >> 4);
  g.fillRect(sx(front) - (h.side ? 0 : 2), dy - 4, 2, 8);
  if (h.broken) { g.fillStyle = '#101418'; g.fillRect(sx(front) - (h.side ? 0 : 3), top + 6, 3, 4); }
  if (h.got === 1) { g.fillStyle = '#f4f1e8'; g.fillRect(sx(porch) - 2, dy - 1, 4, 3); }
  // The mailbox: a subscriber's in their color, its flag up until it's had its paper.
  const mx = sx(h.side ? mirror(STREET.mailbox) : STREET.mailbox), my = y(h.box);
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(mx - 1, my - 2, 6, 6);
  g.fillStyle = h.sub ? '#e8e4d8' : '#5c5f63';
  g.fillRect(mx - 2, my - 3, 5, 6);
  g.fillStyle = h.sub ? pick(look.accents, h.look >> 4) : '#44474b';
  g.fillRect(mx - 1, my - 2, 3, 4);
  if (h.sub && h.got !== 2) { g.fillStyle = '#ff4a3a'; g.fillRect(mx + (h.side ? -4 : 3), my - 5, 2, 4); }
}

function hazard(g: CanvasRenderingContext2D, h: Hazard, y: number, t: number): void {
  const o = OBSTACLES[h.type], x = sx(h.x), stunned = h.stun > 0 && (t >> 3) & 1;
  switch (h.type) {
    case 'bin': g.fillStyle = '#2f4f3a'; g.fillRect(x - 2, y - 2, 5, 5); g.fillStyle = '#4c7a5a'; g.fillRect(x - 2, y - 2, 5, 1); break;
    case 'hydrant': g.fillStyle = '#c8342c'; g.fillRect(x - 1, y - 1, 3, 3); break;
    case 'cone': g.fillStyle = '#ff7a1f'; g.fillRect(x - 1, y - 2, 3, 4); g.fillStyle = '#ffffff'; g.fillRect(x - 1, y, 3, 1); break;
    case 'mower':
      g.fillStyle = '#c8342c'; g.fillRect(x - 3, y - 3, 6, 6);
      g.fillStyle = pick(STREET.shirtColours, h.tint); g.fillRect(x - 2, y + 4, 4, 3);
      break;
    case 'dog': {
      const leg = (Math.floor(h.phase) & 1) * 2 - 1;
      g.fillStyle = pick(STREET.furColours, h.tint);
      g.fillRect(x - 2, y - 3, 4, 6); g.fillRect(x - 1, y - 5, 2, 2);
      g.fillRect(x - 3, y - 2 + leg, 1, 2); g.fillRect(x + 2, y - 2 - leg, 1, 2); g.fillRect(x, y + 3, 1, 2);
      break;
    }
    case 'jogger': {
      const arm = (Math.floor(h.phase) & 1) ? 1 : -1;
      g.fillStyle = pick(STREET.shirtColours, h.tint); g.fillRect(x - 2, y - 1, 5, 3);
      g.fillRect(x - 3, y + arm, 1, 1); g.fillRect(x + 3, y - arm, 1, 1);
      g.fillStyle = '#d9a27a'; g.fillRect(x - 1, y - 2, 3, 2);
      break;
    }
    case 'tire': g.fillStyle = '#1a1a1c'; g.fillRect(x - 2, y - 3, 4, 6); g.fillStyle = '#4a4a4e'; g.fillRect(x - 1, y - 1, 2, 2); break;
    default: {
      // A car: across the street when it's crossing, along it otherwise.
      const [hx, hs] = o.box!, w = Math.round(hx * 2 * PX), l = Math.round(hs * 2 * PX);
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x - w / 2 + 2, y - l / 2 + 2, w, l);
      g.fillStyle = pick(STREET.carColours, h.tint); g.fillRect(x - w / 2, y - l / 2, w, l);
      g.fillStyle = '#9fc4d8';
      if (o.behaviour === 'cross') g.fillRect(h.dir > 0 ? x + w / 2 - 8 : x - w / 2 + 5, y - l / 2 + 1, 3, l - 2);
      else g.fillRect(x - w / 2 + 1, h.dir < 0 ? y + l / 2 - 8 : y - l / 2 + 5, w - 2, 3);
      g.fillStyle = 'rgba(255,240,190,0.8)';
      if (o.behaviour !== 'cross') { const fy = h.dir < 0 ? y + l / 2 : y - l / 2 - 1; g.fillRect(x - w / 2 + 1, fy, 2, 1); g.fillRect(x + w / 2 - 3, fy, 2, 1); }
    }
  }
  if (stunned) { g.fillStyle = '#ffe66b'; g.fillRect(x - 3, y - 7, 1, 1); g.fillRect(x + 2, y - 8, 1, 1); }
}

function bike(g: CanvasRenderingContext2D, s: RouteState): void {
  if (s.grace > 0 && (s.t >> 2) & 1) return;
  const x = sx(s.x), lean = Math.round(s.xv / 3);
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x - 1, BIKE_Y - 3, 4, 11);
  if (s.crash > 0) {
    g.fillStyle = '#1b1d22'; g.fillRect(x - 5, BIKE_Y, 10, 2);
    g.fillStyle = '#2f5d7c'; g.fillRect(x + 2, BIKE_Y - 4, 4, 3);
    g.fillStyle = '#d9a27a'; g.fillRect(x + 6, BIKE_Y - 4, 2, 2);
    return;
  }
  const lift = Math.round(bikeHeight(s.air) * 9);
  // Wheels in line, the bars, the rider (blue jacket, the bag of papers at the hip), the cap.
  g.fillStyle = '#1b1d22'; g.fillRect(x, BIKE_Y - 7 - lift, 2, 14);
  g.fillStyle = '#c0c4ca'; g.fillRect(x - 3, BIKE_Y - 5 - lift, 8, 1);
  g.fillStyle = '#2f5d7c'; g.fillRect(x - 2 + lean, BIKE_Y - 2 - lift, 6, 5);
  g.fillStyle = '#e9b44c'; g.fillRect(x + 4 + lean, BIKE_Y - 1 - lift, 3, 4);
  g.fillStyle = '#c8342c'; g.fillRect(x - 1 + lean, BIKE_Y - 4 - lift, 4, 3);
}

function street(g: CanvasRenderingContext2D, cam: number, y: (s: number) => number): void {
  g.fillStyle = '#41633a'; g.fillRect(0, 0, W, H);
  // Mown stripes, a lot apart, so the street's going by shows.
  g.fillStyle = '#466b3e';
  for (let s = Math.floor((cam - 14) / 7) * 7; s < cam + 45; s += 14) { const a = y(s + 7), b = y(s); g.fillRect(0, a, sx(-3.3), b - a); g.fillRect(sx(mirror(-3.3)), a, W, b - a); }
  both(g, -3.3, -1.9, 0, H, '#9d9a91');
  both(g, -1.9, STREET.curb, 0, H, '#7f7d77');
  g.fillStyle = '#3a3d42'; g.fillRect(sx(STREET.curb), 0, sx(STREET.farCurb) - sx(STREET.curb), H);
  g.fillStyle = '#c9a93a';
  for (let s = Math.floor(cam / 4) * 4 - 16; s < cam + 45; s += 4) g.fillRect(sx(STREET.laneLine), y(s + 2), 1, 2 * PX);
  // The crossroads: the street across, its crossings.
  const c0 = y(CROSS_S1), c1 = y(CROSS_S0);
  if (c1 > -10 && c0 < H + 10) {
    g.fillStyle = '#3a3d42'; g.fillRect(0, c0 + 12, W, c1 - c0 - 24);
    g.fillStyle = '#9d9a91'; g.fillRect(0, c0, W, 12); g.fillRect(0, c1 - 12, W, 12);
    g.fillStyle = '#d8d4c8';
    for (let x = sx(STREET.curb); x < sx(STREET.farCurb); x += 5) { g.fillRect(x, c0 + 13, 3, 6); g.fillRect(x, c1 - 19, 3, 6); }
  }
  // The finish line, and the training course's start and end.
  for (const [at, c] of [[FINISH, '#f4f1e8'], [BONUS_S0, '#e9b44c'], [BONUS_S1, '#e9b44c']] as const) {
    const fy = y(at);
    if (fy < -4 || fy > H) continue;
    for (let x = sx(STREET.curb); x < sx(STREET.farCurb); x += 4) { g.fillStyle = ((x >> 2) & 1) ? c : '#1b1d22'; g.fillRect(x, fy, 4, 3); }
  }
}

export const ROUTE_LOOK: ArcadeLook<RouteState> = {
  draw(g, s, hi) {
    const cam = s.s, y = (at: number) => Math.round(BIKE_Y - (at - cam) * PX);
    const near = (at: number) => at > cam - 14 && at < cam + 46;
    street(g, cam, y);
    for (const h of s.houses) if (h.s1 > cam - 14 && h.s0 < cam + 46) house(g, h, y);
    g.fillStyle = '#e8e4d8';
    for (const p of s.landed) if (near(p.s)) g.fillRect(sx(p.x) - 1, y(p.s) - 1, 3, 2);
    for (const t of s.things) {
      if (!near(t.s) || (t.done && t.kind !== 'ramp')) continue;
      const x = sx(t.x), ty = y(t.s);
      if (t.kind === 'bundle') { g.fillStyle = '#f4f1e8'; g.fillRect(x - 3, ty - 2, 7, 5); g.fillStyle = '#c8342c'; g.fillRect(x, ty - 2, 1, 5); }
      else if (t.kind === 'target') { g.fillStyle = '#f4f1e8'; g.fillRect(x - 3, ty - 3, 7, 7); g.fillStyle = '#c8342c'; g.fillRect(x - 2, ty - 2, 5, 5); g.fillStyle = '#f4f1e8'; g.fillRect(x, ty, 1, 1); }
      else if (t.kind === 'ramp') { g.fillStyle = '#8a6a3c'; g.fillRect(x - 6, ty - 3, 12, 6); g.fillStyle = '#b08a52'; g.fillRect(x - 6, ty - 3, 12, 2); }
      else { g.fillStyle = '#ff7a1f'; g.fillRect(x - 1, ty - 2, 3, 4); g.fillStyle = '#ffffff'; g.fillRect(x - 1, ty, 3, 1); }
    }
    for (const h of s.hazards) if (near(h.s) && present(h)) hazard(g, h, y(h.s), s.t);
    bike(g, s);
    for (const p of s.flying) {
      const x = sx(p.x), floor = y(p.s);
      g.fillStyle = '#17213199'; g.fillRect(x - 2, floor, 5, 2);
      g.save(); g.translate(x, floor - Math.round(p.z * 8)); g.rotate(p.t * p.vx);
      g.fillStyle = '#202735'; g.fillRect(-4, -2, 8, 5);
      g.fillStyle = '#fffde8'; g.fillRect(-3, -1, 6, 3);
      g.fillStyle = '#c8342c'; g.fillRect(0, -1, 1, 3);
      g.restore();
    }
    for (const p of s.pops) text(g, p.text, sx(p.x), y(p.s) - Math.round((1 - p.t) * 14) - 4, p.text === 'CANCEL' ? '#ff6b5a' : '#ffe66b', 1, 'center');
    // The dawn over all of it, warmer up the street.
    const dawn = g.createLinearGradient(0, 0, 0, H);
    dawn.addColorStop(0, 'rgba(255,170,90,0.14)'); dawn.addColorStop(1, 'rgba(255,170,90,0)');
    g.fillStyle = dawn; g.fillRect(0, 0, W, H);
    // The score line; the bag, the falls left and the subscribers along the foot.
    g.fillStyle = 'rgba(10,12,16,0.75)'; g.fillRect(0, 0, W, 12); g.fillRect(0, H - 14, W, 14);
    text(g, `1UP ${scoreText(s.score)}`, 4, 3, '#ffffff');
    text(g, `HI ${scoreText(Math.max(hi, s.score))}`, W - 4, 3, '#29d3c4', 1, 'right');
    const day = DAYS[Math.min(s.day, DAYS.length - 1)].name;
    for (let i = 0; i < s.papers; i++) { g.fillStyle = '#f4f1e8'; g.fillRect(4 + i * 4, H - 10, 3, 6); }
    for (let i = 0; i < s.lives; i++) { g.fillStyle = '#2f5d7c'; g.fillRect(96 + i * 7, H - 10, 5, 6); }
    text(g, `SUBS ${s.houses.filter((h) => h.sub).length}`, W - 4, H - 10, '#e9b44c', 1, 'right');
    if (s.phase === 'intro') {
      text(g, day, W / 2, 120, '#e9b44c', 2, 'center');
      text(g, `SUBSCRIBERS ${s.houses.filter((h) => h.sub).length}`, W / 2, 142, '#f4f1e8', 1, 'center');
    } else if (s.phase === 'bonus' && s.s < BONUS_S0) text(g, 'TRAINING COURSE', W / 2, 120, '#e9b44c', 1, 'center');
    if (s.phase === 'tally' && s.tally) {
      if (s.week.length === DAYS.length) {
        g.fillStyle = '#111b2bed'; g.fillRect(10, 47, 220, 221);
        g.fillStyle = '#e9b44c'; g.fillRect(10, 47, 220, 3); g.fillRect(10, 265, 220, 3);
        text(g, 'SUNDAY EDITION', 120, 62, '#ffe69a', 2, 'center');
        text(g, 'DAY      KEPT  LOST    POINTS', 27, 91, '#73ded2');
        s.week.forEach((d, i) => {
          const y = 108 + 16 * i;
          if (!(i % 2)) { g.fillStyle = '#21334a'; g.fillRect(20, y - 4, 200, 15); }
          text(g, DAYS[i].name.slice(0, 3), 27, y, '#fffde8');
          text(g, String(d.kept), 101, y, '#fffde8', 1, 'right');
          text(g, String(d.lost), 137, y, d.perfect ? '#73ded2' : '#ff987a', 1, 'right');
          text(g, String(d.score - (s.week[i - 1]?.score ?? 0)), 205, y, '#fffde8', 1, 'right');
        });
        text(g, `WEEK  ${scoreText(s.score)}`, 120, 232, '#ffe69a', 2, 'center');
        return;
      }
      g.fillStyle = 'rgba(10,12,16,0.85)'; g.fillRect(28, 96, W - 56, 96);
      text(g, `${day} DONE`, W / 2, 104, '#e9b44c', 1, 'center');
      text(g, `DELIVERED ${s.tally.kept}`, W / 2, 124, '#f4f1e8', 1, 'center');
      text(g, `CANCELED ${s.tally.lost}`, W / 2, 138, s.tally.lost ? '#ff6b5a' : '#7d7f84', 1, 'center');
      if (s.tally.perfect) { text(g, 'PERFECT DAY 1000', W / 2, 158, '#ffe66b', 1, 'center'); text(g, 'A NEW SUBSCRIBER', W / 2, 172, '#29d3c4', 1, 'center'); }
    }
  },
};
