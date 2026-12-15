// The character you're playing as, posed beside every front menu (docs/FRONTEND.md): on the title
// screen bottom right from mid-stomach up, their name beside them as an opening credit (front.css
// body.fr-title .fr-credit); on the other screens head to toe between the menu column and the panel,
// the camera easing from one to the other. One figure for all of them, built once. The builder
// shows its own (Screen.ownFigure), so this one steps aside; a phone has none (front/phone.ts: the
// character rides in its card). Characters shows whoever has focus (preview).
import type { CharacterSave } from '../../shared/packs';
import { inside, jailUniform, uniformLook } from '../../shared/hardcore';
import { Stage } from './builder/stage';
import type { Menu } from './menu';
import { isPhone } from './phone';

/** The title screen's figure: its center 56 px plus 30% of the height in from the right. */
const TITLE_X = (w: number, h: number) => w - 56 - 0.3 * h;
/** Beside a menu: midway between the column's right edge and the panel's left (front.css). */
const BESIDE_X = (w: number) => (64 + Math.min(470, 0.42 * w) + w - 56 - Math.min(380, 0.28 * w)) / 2;

export class Portrait {
  private stage: Stage | null = null;
  private shown = '';
  /** Disposed: off into a game, and nothing brings the figure back. */
  private gone = false;
  /** Who to show instead of the chosen character (the one with focus in Characters). */
  private other: CharacterSave | null = null;

  constructor(private front: HTMLElement, private menu: Menu, private chosen: () => CharacterSave | null) {}

  /** Shows `c` for now (null: back to the chosen one). */
  preview(c: CharacterSave | null): void {
    this.other = c;
    this.update();
  }

  /** After the screen, the chosen character or the window changed. */
  update(): void {
    // Off in a game (the menu stopped, its screens gone): never again.
    if (this.gone) return;
    const c = this.other ?? this.chosen();
    const screens = this.menu.screens, title = screens.length <= 1;
    if (!c) { this.stage?.dispose(); this.stage = null; this.shown = ''; return; }
    // A phone shows the character in its card (front/phone.css), not as a figure of its own.
    if (screens.some((s) => s.ownFigure) || isPhone()) { this.stage?.pause(true); return; }
    const stage = this.stage ??= new Stage(this.front, this.front.querySelector('.fr-top'),
      { view: 'bust', facing: -0.3, anchor: TITLE_X, idle: true });
    if (title) stage.pose('bust', TITLE_X, -0.3); else stage.pose('stand', BESIDE_X, -0.5);
    // Doing time (shared/hardcore.ts): in the uniform, behind their cell's bars.
    const jailed = inside(c.fate), look = jailed ? uniformLook(c.look, jailUniform()) : c.look;
    const key = c.id + JSON.stringify(look);
    if (key !== this.shown) { this.shown = key; stage.show(look); }
    stage.bars(jailed);
    stage.pause(false);
  }

  /** Off into a game. */
  dispose(): void { this.gone = true; this.stage?.dispose(); this.stage = null; this.shown = ''; }
}
