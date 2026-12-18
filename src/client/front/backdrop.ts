// The live city behind the front end's menus (docs/FRONTEND.md): the last played city built once
// (render/cityScene.ts) and shot like a film's opening: slow aerial orbits round its towers and
// long drifts over its streets, at its last observed date/time, a dip to black between shots. Joining a
// game hands the built city over (handOver), so the game starts without building it again. It's
// built a piece at a time between the menus' own work (render/cityScene.ts cityBuild), drawn as soon
// as everything outside is up. Collision and rooms finish behind the game's loading screen.
import * as THREE from 'three';
import { texturesIn } from '../render/sceneTextures';
import type { Building } from '../../shared/world/cityTypes';
import type { CityScene, CityView } from '../render/cityScene';
import type { Stage } from '../render/scene';
import { titleWorld } from './lastWorld';
import { snowLiesIn } from '../../shared/world/weather';
import { setSeason } from '../game/season';
import { restartSeason, updateSeason } from '../render/seasonLook';
import { QUALITY_CHANGED, savedQuality } from '../game/quality';
import { menuFrameDue } from '../render/menuFrames';
import type { TitleOpening } from './titleOpening';
import { BackdropSnow } from './backdropSnow';
import { loadAt, loadToward } from './loadBar';

/** Lets the page get on with anything waiting (input, the menus) before the next piece of work. */
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Seconds a shot holds; the dip to black either side of a cut. */
const SHOT = 13, DIP = 0.7;
/** A long lens: the city stacks up behind its towers. */
const FOV = 34;
/** First visits alone use a slowly warming afternoon; a remembered world keeps its observed clock. */
const LIGHT_RATE = 0.6;

interface Shot { from: (k: number) => THREE.Vector3; at: (k: number) => THREE.Vector3; focus: { x: number; y: number } }

export class Backdrop {
  /** What's drawn: the city as far as it's been built, once you can see it. */
  private cs: CityView | null = null;
  /** The build still going, and the whole city once it's done. */
  private finish: (() => Promise<CityScene>) | null = null;
  private raf = 0;
  private shot: Shot | null = null;
  private t = 0;
  private readonly preview = titleWorld();
  private clock = this.preview.minutes;
  private last = 0;
  private towers: Building[] = [];
  private v = new THREE.Vector3();
  /** Handed over (or never wanted): the city isn't built here. */
  private gone = false;
  /** The first frame's been drawn (a load-time mark, lobby.ts). */
  private drawn = false;
  private shadowAt = -Infinity;
  private gpu: WebGL2RenderingContext | null = null;
  private fence: WebGLSync | null = null;
  private applyQuality = (): void => { this.stage?.setBackdrop(true, savedQuality() ?? 'medium'); };
  /** The last played date, not the host computer's month. Boot installed its calendar length. */
  private cday = this.preview.cd;
  /** In a snowy month, its fresh snow and the snow falling. */
  private snow: BackdropSnow | null = null;

  constructor(private canvas: HTMLCanvasElement, private veil: HTMLElement, private opening: TitleOpening) {}

  /** Build the exterior once, then start the live camera. */
  async start(): Promise<void> {
    try { await this.run(this.preview.seed); } catch (e) { this.fail(e); }
  }

  /** The stage being drawn on, once there's a view. */
  private stage: Stage | null = null;

  /** The city failed to build: the menus stay over the seasonal artwork, nothing is left on the canvas (the build
   *  takes its stage with it; anything after that, here), and joining a game builds the city anew. */
  private fail(e: unknown): void {
    console.error('The backdrop city failed to build', e);
    this.gone = true;
    this.clearFence();
    window.removeEventListener(QUALITY_CHANGED, this.applyQuality);
    cancelAnimationFrame(this.raf);
    this.veil.style.opacity = '1';
    this.cs?.ground.far?.stopWorker();
    this.snow?.remove(); this.snow = null;
    this.stage?.dispose();
    this.stage = null; this.cs = null; this.finish = null;
    this.opening.reveal('error');
  }

  private async run(seed: number): Promise<void> {
    await pause(60);
    if (this.gone) return;
    // The menu and portrait can initialize while the city renderer downloads.
    const { cityBuild, finishBuild } = await import('../render/cityScene');
    if (this.gone) return;
    const build = cityBuild(seed, this.canvas, 2, this.preview.landscape);
    this.finish = () => finishBuild(build);
    let view: CityView | null = null;
    while (!view) {
      const step = build.next();
      if (step.done) {
        const complete = step.value;
        this.finish = async () => complete;
        view = complete;
        break;
      }
      view = step.value;
      if (!view) { loadToward(0.88, 0.03); await pause(0); if (this.gone) return; }
    }
    this.stage = view.stage;
    const gl = view.stage.renderer.getContext();
    this.gpu = 'fenceSync' in gl ? gl : null;
    this.applyQuality();
    window.addEventListener(QUALITY_CHANGED, this.applyQuality);
    this.towers = view.city.buildings.filter((b) => !b.obb && b.h > 14).sort((a, b) => b.h - a.h).slice(0, 60);
    this.cut();
    this.pose(view, 0);
    // The first frame's shaders, compiled off the page's back where the browser can.
    loadAt(0.9);
    try { await view.stage.renderer.compileAsync(view.stage.scene, view.stage.camera); } catch { /* compiles on first draw */ }
    if (this.gone) return;
    loadAt(0.95);
    // Its textures (the ground's canvases, the models' maps) up to the graphics card one at a time.
    // Uploaded in the first frame they cost it a few hundred milliseconds.
    for (const t of texturesIn(view.stage.scene)) {
      view.stage.renderer.initTexture(t);
      loadToward(0.99, 0.1);
      await pause(0);
      if (this.gone) return;
    }
    this.cs = view;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  /** The joining screen covers the city. Keep the partial build for the game. */
  stop(): void {
    this.gone = true;
    this.clearFence();
    window.removeEventListener(QUALITY_CHANGED, this.applyQuality);
    cancelAnimationFrame(this.raf);
    this.veil.style.opacity = '1';
  }

  /** Finish the saved build after the game models arrive. With no build, the game makes its own. */
  async handOver(): Promise<CityScene | undefined> {
    const cs = await this.finish?.();
    this.cs = null; this.finish = null; this.stage = null;
    cs?.stage.setBackdrop(false, savedQuality() ?? 'high');
    cs?.stage.camera.up.set(0, 0, -1);
    this.snow?.remove(); this.snow = null;
    restartSeason(); // the game's snow is the server's, from its first frame
    return cs;
  }

  private frame = (now: number): void => {
    const cs = this.cs;
    if (!cs) return;
    if (document.hidden || !menuFrameDue(now, this.last)) {
      this.raf = requestAnimationFrame(this.frame);
      return;
    }
    try {
      // Sample the preceding draw without blocking or suspending the live camera.
      // Several more submissions may be needed before its fence signals on a busy GPU.
      const gl = this.gpu;
      if (this.fence && !this.opening.needsPresentation) this.clearFence();
      if (this.drawn && this.opening.needsPresentation) {
        const result = gl && this.fence ? gl.clientWaitSync(this.fence, 0, 0) : undefined;
        if (!gl || result === undefined || result === gl.ALREADY_SIGNALED || result === gl.CONDITION_SATISFIED) {
          this.clearFence();
          this.opening.presented(performance.now(), this.t >= DIP && this.t <= SHOT - DIP);
        } else if (result === gl.WAIT_FAILED) this.clearFence();
      }
      this.pose(cs, Math.min(0.1, (now - this.last) / 1000));
      this.last = now;
      cs.stage.render();
      if (gl && !this.fence && this.opening.needsPresentation) {
        // Submit explicitly while the opaque cover can prevent the canvas from compositing.
        this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
      }
    } catch (e) { this.fail(e); return; }
    if (!this.drawn) {
      this.drawn = true;
      performance.mark('front:city');
      this.opening.cityDrawn();
    }
    this.raf = requestAnimationFrame(this.frame);
  };

  private clearFence(): void {
    if (this.fence) this.gpu?.deleteSync(this.fence);
    this.fence = null;
  }

  /** Moves the shot on by `dt` and sets the camera, light and ground for it. */
  private pose(cs: CityView, dt: number): void {
    this.t += dt;
    // A saved game's clock stays at its last observed time; only a first visit has the film's drift.
    if (!this.preview.room) {
      this.clock += dt * LIGHT_RATE;
      this.cday += Math.floor(this.clock / 1440);
      this.clock %= 1440;
    }
    if (this.t > SHOT) this.cut();
    const shot = this.shot!, k = this.t / SHOT;
    const cam = cs.stage.camera;
    if (cam.fov !== FOV) { cam.fov = FOV; cam.updateProjectionMatrix(); }
    cam.up.set(0, 1, 0);
    cam.position.copy(shot.from(k));
    cam.lookAt(shot.at(k));
    // The dip to black at either end of the shot.
    this.veil.style.opacity = String(Math.max(0, 1 - Math.min(this.t, SHOT - this.t) / DIP));
    const f = shot.focus, r = 300;
    cs.ground.update({ x0: f.x - r, y0: f.y - r, x1: f.x + r, y1: f.y + r });
    cs.stage.fitShadow(170);
    const season = setSeason(this.cday, this.clock);
    cs.stage.stars.day = this.cday;
    cs.stage.stars.yearT = season.yearT;
    cs.stage.setTime(this.clock, f.x, f.y);
    // The sun and seasonal scenery move slowly. Refresh immediately at a cut and periodically
    // within the shot; handOver restores per-frame shadows for traffic and the player.
    if (this.t - this.shadowAt >= 1) { cs.stage.sun.shadow.needsUpdate = true; this.shadowAt = this.t; }
    cs.meshes.uniforms.uNight.value = cs.stage.lighting.night;
    cs.water.update(dt,0,0,cs.stage.camera.position);
    // The month's look, by the game's own hooks (game.ts frame): the trees, lawns and snow lying
    // (render/seasonLook.ts), the rinks and December's lights. In a snowy month, a fresh cover on
    // the streets and a light snow falling (front/backdropSnow.ts), at the remembered time of day.
    const snowy = snowLiesIn(season.month, season.season);
    if (snowy && !this.snow) this.snow = new BackdropSnow(cs);
    this.snow?.update(dt, cs, f);
    updateSeason(dt, season.yearT, season.cold, this.snow?.sky.snow ?? 0, this.snow?.sky.storm ?? 0, this.snow?.offRoad ?? 0);
    cs.holiday.update(season.month, cs.stage.lighting.gloom, performance.now() / 1000, snowy);
    cs.rinks.update(season.month);
  }

  /** The next shot: an orbit round a tower, or a drift high over the streets. */
  private cut(): void {
    this.t = 0;
    this.shadowAt = -Infinity;
    const b = this.towers[Math.floor(Math.random() * this.towers.length)];
    const cx = b ? (b.rect.x0 + b.rect.x1) / 2 : 1000, cy = b ? (b.rect.y0 + b.rect.y1) / 2 : 1000, h = b?.h ?? 20;
    const a0 = Math.random() * Math.PI * 2, turn = (Math.random() < 0.5 ? -1 : 1) * (0.28 + Math.random() * 0.2);
    if (Math.random() < 0.65) {
      // Round a tower, a little above its roof, the streets falling away behind it.
      const R = 95 + Math.random() * 55, H = h + 22 + Math.random() * 30;
      this.shot = {
        from: (k) => this.v.set(cx + Math.cos(a0 + turn * k) * R, H - 6 * k, cy + Math.sin(a0 + turn * k) * R),
        at: () => new THREE.Vector3(cx, h * 0.55, cy),
        focus: { x: cx, y: cy },
      };
    } else {
      // High over the city, drifting across it, looking out ahead.
      const dx = Math.cos(a0), dy = Math.sin(a0), H = 85 + Math.random() * 30, run = 70;
      const sx = cx - dx * 160, sy = cy - dy * 160;
      this.shot = {
        from: (k) => this.v.set(sx + dx * run * k, H, sy + dy * run * k),
        at: (k) => new THREE.Vector3(sx + dx * (run * k + 150), 0, sy + dy * (run * k + 150)),
        focus: { x: sx + dx * 120, y: sy + dy * 120 },
      };
    }
  }
}
