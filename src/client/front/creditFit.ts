// The title screen's credit (cards.ts drawWho, front.css .fr-credit), in the open city between the
// menu and the figure (front.css --cw). The first name runs three quarters of that width (--fw, set
// here); under it the last name runs half as wide, flush with its right edge, and the record fills
// the other half to its left. A short name stops growing at a height (a share of its width, and of
// the window's height, so the block always fits the window) and is tracked out the rest of the way,
// as a title designer justifies a line. Fitted again whenever the block's width or the window
// changes: the window resizing, the title screen showing it.

/** How much of the open width the first name runs. */
const SPAN = 0.75;
/** The tallest a name's letters get (font size, as a share of the first name's width). */
const FIRST_MAX = 0.75, LAST_MAX = 0.375;
/** ...and as a share of the window's height. */
const FIRST_TALL = 0.42 * SPAN, LAST_TALL = 0.21 * SPAN;
/** The most a short name is tracked out between letters (a share of its font size). */
const TRACK_MAX = 0.4;
/** The size names are measured at. */
const PROBE = 100;

let watch: ResizeObserver | null = null;
/** How tall the credit is, watched on its own (front.css --credit-h: on a phone the menu above ends
 *  over it), so the menu follows it whatever resizes it: the window, a phone turned, the fit. */
let tall: ResizeObserver | null = null;
let refit: (() => void) | null = null;
let remeasure: (() => void) | null = null;
// (And measured again a frame later, once everything the new size moves has settled.)
addEventListener('resize', () => { refit?.(); requestAnimationFrame(() => remeasure?.()); });

/** Sizes a line so it runs `width` px, no taller than `max` px, then spaces its letters out to
 *  the width if it's still short (the last letter's space taken back, so it ends flush right). */
function fitTo(line: HTMLElement, width: number, max: number): void {
  line.style.letterSpacing = '';
  line.style.marginRight = '';
  line.style.fontSize = `${PROBE}px`;
  const w = line.offsetWidth;
  if (!w) return;
  const size = Math.min(max, (PROBE * width) / w);
  line.style.fontSize = `${size}px`;
  const gaps = [...(line.textContent ?? '')].length - 1, short = width - line.offsetWidth;
  if (gaps < 1 || short < 1) return;
  const track = Math.min(TRACK_MAX * size, short / gaps);
  line.style.letterSpacing = `calc(0.015em + ${track}px)`;
  line.style.marginRight = `${-track}px`;
}

export function fitCredit(credit: HTMLElement, first: HTMLElement, last: HTMLElement | null): void {
  watch?.disconnect();
  tall?.disconnect();
  const measure = () => { if (credit.offsetHeight) document.body.style.setProperty('--credit-h', `${credit.offsetHeight}px`); };
  remeasure = measure;
  tall = new ResizeObserver(measure);
  tall.observe(credit, { box: 'border-box' });
  const fit = () => {
    const open = credit.clientWidth, H = innerHeight;
    if (!open) return; // not on screen (another screen's up): fitted when it shows
    const W = Math.round(open * SPAN);
    const limit = parseFloat(getComputedStyle(credit).getPropertyValue('--name-limit')) || Infinity;
    credit.style.setProperty('--fw', `${W}px`);
    fitTo(first, W, Math.min(FIRST_MAX * W, FIRST_TALL * H, limit));
    if (last) fitTo(last, W / 2, Math.min(LAST_MAX * W, LAST_TALL * H, limit / 2));
    measure();
  };
  refit = fit;
  watch = new ResizeObserver(fit);
  watch.observe(credit);
  // Measured in its own face: once the credit's font is in (it loads on first use).
  void document.fonts.load(`${PROBE}px "Bebas Neue"`).then(fit, fit);
}
