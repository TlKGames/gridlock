// Footprints include the arrow, the pin's entrance animation and the label.
// The distance stays on the inward side of an edge marker.
type Rect = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;
export type Side = 'above' | 'below' | 'left' | 'right';

export function placeBadge(x: number, y: number, side: Side, label: number, w: number, h: number, blocks: Rect[], edge = true) {
  const wide = side === 'above' || side === 'below' ? Math.max(32, label / 2 + 6) : 32;
  const left = side === 'left' ? 31 + label : wide, right = side === 'right' ? 31 + label : wide;
  const top = side === 'above' ? 46 : 32, bottom = side === 'below' ? 46 : 32;
  const cx = w / 2, cy = h / 2;
  const clear = (a: number, b: number) =>
    (!edge || a + right <= w * 0.4 || a - left >= w * 0.6 || b + bottom <= h * 0.4 || b - top >= h * 0.6) &&
    a >= left && a <= w - right && b >= top && b <= h - bottom &&
    !blocks.some(r => a + right > r.left && a - left < r.right && b + bottom > r.top && b - top < r.bottom);

  // Move inward on the original bearing first. Jump to each intersecting
  // rectangle's near edge instead of testing every pixel.
  const dx = x - cx, dy = y - cy;
  let t = 1;
  for (let i = 0; i <= blocks.length && t > 0; i++) {
    const a = cx + dx * t, b = cy + dy * t;
    if (clear(a, b)) return { x: a, y: b };
    let next = t;
    for (const r of blocks) {
      if (a + right <= r.left || a - left >= r.right || b + bottom <= r.top || b - top >= r.bottom) continue;
      const tx = dx > 0 ? (r.left - right - cx) / dx : dx < 0 ? (r.right + left - cx) / dx : -Infinity;
      const ty = dy > 0 ? (r.top - bottom - cy) / dy : dy < 0 ? (r.bottom + top - cy) / dy : -Infinity;
      next = Math.min(next, Math.max(tx, ty) - 0.001);
    }
    if (next === t) break;
    t = next;
  }
  // A scoreboard or a tall side stack may block the entire ray. The
  // nearest free point is on a boundary. The arrow keeps its bearing.
  const xs = [x, left, w - right, cx, w * 0.4 - right, w * 0.6 + left];
  const ys = [y, top, h - bottom, cy, h * 0.4 - bottom, h * 0.6 + top];
  for (const r of blocks) {
    xs.push(r.left - right, r.right + left);
    ys.push(r.top - bottom, r.bottom + top);
  }
  let best = Infinity, result = null;
  for (const a of xs) for (const b of ys) {
    // Prefer a spot in the target quadrant when a direct retreat is blocked.
    const across = (a - cx) * dx < 0 || (b - cy) * dy < 0;
    const d = (a - x) ** 2 + (b - y) ** 2 + (edge && across ? w * w + h * h : 0);
    if (d < best && clear(a, b)) { best = d; result = { x: a, y: b }; }
  }
  return result;
}

// Sample only on layout changes. The HUD is assembled before the first
// objective update. Observe the individual panels, not the empty space in
// the right flex column or the full-screen overlays.
export class HudLayout {
  blocks: Rect[] = [];
  label = 0;
  private observer: ResizeObserver;

  constructor(root: HTMLElement, label: HTMLElement, changed: () => void) {
    const panels = [...root.querySelectorAll<HTMLElement>(
      '.hud-tr,.hud-tr > .hud-stars,.hud-tr > .hud-mode,.hud-br,.hud-feed,.hud-bl,.hud-chat,.hud-score,.hud-mission,.hud-prompt,.hud-note,' +
      '.hud-hotbar,.compass-bar,.performance-panel,.inspection-panel,.race-hud,.race-count')];
    this.observer = new ResizeObserver(() => {
      this.blocks = panels.map(el => el.getBoundingClientRect()).filter(r => r.width && r.height);
      this.label = label.offsetWidth;
      changed();
    });
    for (const el of [root, label, ...panels]) this.observer.observe(el);
  }

  remove(): void { this.observer.disconnect(); }
}
