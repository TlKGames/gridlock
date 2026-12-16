import type { GarageBlock } from '../../shared/world/garageBlock';
import type { PaintContext } from './paintCanvas';

export function paintCourt(ctx: PaintContext, court: GarageBlock): void {
  const { bulb: b, mouth: m } = court;
  ctx.save();
  for (const { drive: d, shell: s, gate, rear } of court.homes) {
    const left = Math.min(s.x0, d.x0), right = Math.max(s.x1, d.x1);
    ctx.fillStyle = '#aaa69b';
    ctx.fillRect(left, s.y0, right - left, s.y1 - s.y0);
    ctx.fillStyle = '#918e86';
    for (let x = left + 3; x < right; x += 3) ctx.fillRect(x, s.y0, .055, s.y1 - s.y0);
    ctx.fillStyle = '#dedaca';
    for (const y of [s.y0 + 1.1, s.y1 - 1.1]) ctx.fillRect(s.x0 + .8, y, s.x1 - s.x0 - 1.6, .1);
    const sign = Math.sign(gate.x - rear.x);
    for (let i = 0; i < 9; i++) {
      ctx.fillStyle = i % 2 ? '#b5a896' : '#c2b7a4';
      ctx.fillRect(rear.x + sign * i, rear.y - .55 + Math.min(1, i / 5), sign * .93, 1.1);
    }
  }
  for (const [extra, color] of [[.35, '#bcb5a9'], [0, '#45484d']] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius + extra, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillRect(m.x + m.left - extra, m.y, m.right - m.left + 2 * extra, b.y - m.y);
  }
  ctx.restore();
}
