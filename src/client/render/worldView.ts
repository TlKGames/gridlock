import { impactPose } from './impactPose';
import { clearance, sinkage } from '../../shared/sim/hull';
import { mooringLines } from './marinas';
import {waterLevel} from '../../shared/world/coastHeight';
import {groundItem} from './groundItem';
import { RodHolders } from './rodHolders';
import { Anglers, swimPose } from './waterPose';
import { depthAt, SWIM_DEPTH } from '../../shared/world/bathymetry';
import { roadBody } from '../../shared/sim/launch';
import { BusBoarding } from './busBoarding';
import { applyCombatPose } from './crouchPose';
import { rowPose, PED_WORN, PED_PARTS, type CombatPose } from '../../shared/sim/combatPose';
import { towAxle } from '../../shared/sim/wheelLift';
// Syncs interpolated entities to meshes each frame, plus per-entity effects and night glows.
import * as THREE from 'three';
import { GAITS, gaitKey } from '../../shared/packs/gaits';
import { type CharLook, PEDS, RULES, VEHICLES, WEAPONS } from '../../shared/packs';
import { EK, FX, GIFT_FALL_MS, PF, PK, REVIVE_SLOT, VF } from '../../shared/protocol';
import { reviveK, reviveTime } from './revivePose';
import { medGear, ON_GURNEY } from './medGear';
import { astride, flies, isJet, onRails, onSkis } from '../../shared/sim/kinds';
import { grinding } from '../../shared/sim/sled';
import { animateLegs } from './legs';
import { poseThrown, thrownModel } from './thrownView';
import { materialOf } from '../../shared/materials';
import type { SwingTimes } from '../../shared/meleeSwing';
import type { EntityStore, ViewEntity } from '../net/entities';
import { floorOf, groundOf, isWayStrip } from '../../shared/world/levels';
import { heightAt } from '../../shared/world/ways';
import { groundAt } from '../../shared/world/terrain';
import { rearLenses } from './rearLenses';
import { hasRearLights, putCarLights } from './carLights';
import { HeadlightLights } from './headlightLight';
import { WetStreaks } from './wetStreaks';
import type { Effects } from './effects';
import { animatePed, FIRE_HOLD, FLINCH_TIME, GUN_GRIPS, makePed, muzzleOf, PED_S, type PedView, pedShadowLod, ridePed, setPedWeapon, STOMP_TIME, SWING_TIME } from './pedMesh';
import { armOutPed, leanPed } from './leanOut';
import { armsOut, leansOut } from '../../shared/sim/leanOut';
import { angleDiff } from '../../shared/math';
import { npcWorn, setPedGear } from './pedGear';
import { animateWheelLift, lampMaterial, makeVehicle, showDamage, sirenMats, type VehicleView } from './vehicleMesh';
import { dropTack, showTack } from './tackView';
import { showCargoDoors } from './cargoDoors';
import { animateWork, plowSpray } from './workParts';
import { snowOffRoad, snowUnder, surfaceUnder } from './roadSnowMap';
import { roll } from './wheelSpin';
import { JumpShadow } from './practiceRamp';
import { trailerRide } from './trailerRide';
import { newRide, type Ride, rideOver } from './vehicleRide';
import { decodeDamage } from './vehicleDamage';
import { NpcPicker } from './npcPicker';
import { Skids } from './skids';
import { SnowTracks } from './snowTracks';
import type { BridgeFade } from './bridgeFade';
import type { RailFade } from './railFade';
import { LampLight } from './lampLight';
import { floatBoat } from './boats';
import { forgetJet, jetPitch, planeBank } from './airportView';
import { HealthBars } from './healthBars';
import { RoverViews } from './roverView';
import { righting } from '../game/righting';
import { liftDone, lifting } from './liftPose';
import { moves } from '../game/moves';
import { moveDone, movePose } from './movePose';
import { xray } from './xray';
import { showPedestrianBody } from './pedestrianBody';
import { atEyeLevel, eyeCamera } from './eyeLevel';
import { showTrafficWheels } from './trafficWheels';
import { CABIN_NEAR, cabinGlass } from './cabinGlass';
import { Seated } from './seated';
import { showCabin, type CabinLive } from './cabinView';

/** At eye level, lamp pools are drawn this far round you (m). */
const POOLS = 160;

export interface OwnState { pitch?: number; roll?: number; flight?: number; drop?:number; diveRate?:number; pid: number; vid: number; x: number; y: number; angle: number; alt: number; driving: boolean; vx: number; vy: number; trailer?: number; crouched?: boolean; pose?: CombatPose }
/** `me`: your own character (drawn in your colors and look, never with a name over it); `down`:
 *  waiting to be got up (server systems/revive.ts), said on their tag. */
export interface PlayerTag { name: string; color: string; look?: CharLook; me?: boolean; down?: boolean }

/** Riders are drawn about 1.1x life, to sit a real-size bike or saddle, and people seated in a car
 *  0.9x, whatever size they're drawn on foot (WorldSpec.pedScale): scales on the ped model. */
const RIDER_SCALE = 1.085 / PED_S;
const SEAT_SCALE = 0.9 / PED_S;
/** Within this of you (m) people's shadows move limb by limb; past it, as one figure. */
const SHADOW_NEAR = 22;
/** A ped row's held gun's fitted parts (item indices after the worn code; server systems/snapshot.ts). */
const partsOf = (d: readonly number[]): string => (d.length > PED_PARTS ? d.slice(PED_PARTS).join(',') : '');
const projGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.8, 6).rotateZ(Math.PI / 2);
const grenadeGeo = new THREE.SphereGeometry(0.16, 8, 6);
const darkMat = new THREE.MeshLambertMaterial({ color: '#2a2c2e' });
const crateGeo = new THREE.BoxGeometry(1.1, 1.1, 1.1).translate(0, 0.55, 0);
const crateBand = new THREE.BoxGeometry(1.14, 0.25, 1.14).translate(0, 0.55, 0);
const crateDark = new THREE.MeshLambertMaterial({ color: '#1a1a1c' });
const crateRed = new THREE.MeshBasicMaterial({ color: '#e0201c' });

// Water first, then opaque hulls and their riders, then the bridge's depth pass.
function setVesselOrder(root: THREE.Object3D, order: number): void {
  root.traverse(part => { if (part instanceof THREE.Mesh) part.renderOrder = order; });
}

export class WorldView {
  private swimDrops=new WeakMap<object,number>();
  private boarding = new BusBoarding();
  private peds = new Map<number, PedView>();
  private jumpShadows = new Map<number, JumpShadow>();
  private vehs = new Map<number, VehicleView>();
  /** Each vehicle's body on its springs (vehicleRide.ts). */
  private rides = new Map<number, Ride>();
  /** A vehicle's ride as drawn last frame: your eyes in your own car go with it (game.ts). */
  rideOf(id: number): Ride | undefined { return this.rides.get(id); }
  private objs = new Map<number, THREE.Object3D>();
  /** Everyone and everything it's drawing: people, vehicles, things lying about (cleared out of a
   *  listing photo, render/listingPhotos.ts). */
  *crowd(): Iterable<THREE.Object3D> {
    for (const v of this.peds.values()) yield v.root;
    for (const v of this.vehs.values()) yield v.root;
    yield* this.objs.values();
  }
  private labels = new Map<number, THREE.Sprite>();
  /** Tagged players, and whether their tag says they're down (it's redrawn when that changes). */
  private tagged = new Map<number, boolean>();
  private time = 0;
  heldRod?:number;
  private holders=new RodHolders();
  holder(pid:number,slot:number,pose?:import('../../shared/fishing').HolderPose){
    this.holders.receive(this.scene,this.time,pid,slot,pose);
  }
  private anglers=new Anglers();
  angler(pose:import('../../shared/fishing').AnglerPose){this.anglers.receive(pose,this.time);}
  /** Your floor (world/levels.ts); people on other upper floors aren't drawn. */
  private myF = 0;
  private store: EntityStore | null = null;

  /** A vehicle not drawn on the street (yours, while it's inside the paint shop). */
  hiddenVehicle = 0;
  /** How high the stair tread under a point is (world/stairs.ts): people climb them; set by the game. */
  stairUnder: (x: number, y: number) => number = () => 0;
  /** You're holding Aim right now: your weapon comes up without waiting for the server to say so. */
  myAim = false;
  /** You're holding Fire right now: the same, so a shot from the hip brings it straight up. */
  myFire = false;
  /** The station your car radio has on air, by name, for the dash (render/dashFace.ts); set by the game. */
  onAir: () => string | null = () => null;
  /** What the cabin you're in shows live (render/cabinView.ts): the weather on your windshield, the
   *  night on its legends, the handbrake, the dark road; set by the game. Its radio is `onAir`'s. */
  readonly cabinLive: CabinLive = { radio: null, rain: 0, snow: 0, night: 0, handbrake: false, dark: false };
  /** Sat down and seeing out of your own eyes (render/seatView.ts): your own body's not drawn, nor
   *  shown through what's in front of you (xray.ts). */
  firstPerson = false;

  /** Other players riding inside vehicles (not drawn: their ped's in the car), by vehicle id: their
   *  names float over the car instead. Set by the game each frame. */
  carTags = new Map<number, PlayerTag[]>();
  private carLabels = new Map<number, { key: string; sprite: THREE.Sprite }>();

  /** Names of the players inside a vehicle, stacked over it in their colors. */
  private carLabel(id: number, root: THREE.Object3D, height: number): void {
    const list = this.carTags.get(id);
    const have = this.carLabels.get(id);
    const key = list?.map((t) => `${t.name}:${t.color}`).join('|') ?? '';
    if (have && have.key !== key) { this.dropCarLabel(id); }
    if (!key) return;
    let l = this.carLabels.get(id);
    if (!l) {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 48 * list!.length + 16;
      const ctx = c.getContext('2d')!;
      ctx.font = 'bold 34px Bahnschrift, Segoe UI, sans-serif';
      ctx.textAlign = 'center'; ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      list!.forEach((t, i) => { ctx.strokeText(t.name, 128, 44 + i * 48); ctx.fillStyle = t.color; ctx.fillText(t.name, 128, 44 + i * 48); });
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
      sprite.scale.set(8, 8 * c.height / 256, 1);
      sprite.renderOrder = 10;
      this.carLabels.set(id, l = { key, sprite });
    }
    if (l.sprite.parent !== root) root.add(l.sprite);
    l.sprite.position.set(0, height + 2.2 + l.sprite.scale.y / 2, 0);
    l.sprite.visible = !atEyeLevel(); // at eye level the HUD marks them (hud/playerMarkers.ts)
  }

  private dropCarLabel(id: number): void {
    const l = this.carLabels.get(id);
    if (!l) return;
    l.sprite.removeFromParent();
    (l.sprite.material as THREE.SpriteMaterial).map?.dispose();
    l.sprite.material.dispose();
    this.carLabels.delete(id);
  }

  /** Tire marks and smoke; `skids.squeal` is the hardest slide this frame, for the tire sound. */
  readonly skids = new Skids();
  /** Tire tracks in lying snow (snowTracks.ts): drawn once a frame by the game, after sync. */
  readonly snowTracks = new SnowTracks();

  /** The roof's height under a point on the street map (collision.ts floorAt), for people up there. */
  roofUnder: (x: number, y: number) => number = () => 0;

  constructor(private scene: THREE.Scene, private fx: Effects, private lamps: { x: number; y: number; h?: number; off?: boolean }[], private shells: THREE.InstancedMesh[], private railFade?: RailFade, private bridgeFade?: BridgeFade, private swimMap?: import('../../shared/world/city').CityMap) {
    this.hpBars = new HealthBars(scene);
    this.rovers = new RoverViews(scene);
    this.lampLight = new LampLight(scene, lamps);
    this.headlights = new HeadlightLights(scene);
    this.streaks = new WetStreaks(fx.glow);
    this.seated = new Seated(scene);
  }

  /** The people in vehicles' seats (seated.ts), and this frame's player tags for their looks. */
  private seated: Seated;
  private tagsNow = new Map<number, PlayerTag>();
  /** Is this ped leaning out of their seat, or a driver's arm out of the window (leanOut.ts: as of
   *  last frame), so drawn as a ped? Yours, out of your own eyes: what you hold is in view as on
   *  foot (game.ts, render/fpWeapon.ts). */
  readonly leaning = (pid: number): boolean => (this.peds.get(pid)?.leanK ?? 0) > 0;

  /** Lamps and car lights reflected in a wet road at eye level (wetStreaks.ts). */
  private streaks: WetStreaks;

  /** Lamp heads lit and their halos at eye level (lampLight.ts). */
  private lampLight: LampLight;
  /** The nearest cars' headlights as real light at eye level (headlightLight.ts). */
  private headlights: HeadlightLights;
  /** What the top-down camera sees, with a margin (camera.ts viewRect), this frame. */
  private seenRect = { x0: -Infinity, y0: -Infinity, x1: Infinity, y1: Infinity };

  sync(store: EntityStore, dt: number, own: OwnState | null, tags: Map<number, PlayerTag>, night: number, view: { x0: number; y0: number; x1: number; y1: number },
    feeders?: [number, number][]): void {
    this.time += dt;
    this.anglers.tick(this.time);
    this.holders.tick(this.time);
    this.store = store;
    this.seenRect = view;
    this.myF = own ? floorOf(own.x) : 0;
    this.skids.begin();
    this.headlights.begin(own?.x ?? (view.x0 + view.x1) / 2, own?.y ?? (view.y0 + view.y1) / 2);
    this.streaks.begin();
    // Vehicles first, so riders (peds sent with a vehicle and a seat) find the bike they sit on.
    this.tagsNow = tags;
    this.boarding.begin();
    this.seated.begin();
    for (const e of store.all.values()) if (e.kind === EK.Veh) this.vehicle(e, dt, own, night, feeders);
    this.boarding.end();
    this.seated.end();
    this.headlights.end(night);
    for (const e of store.all.values()) {
      switch (e.kind) {
        case EK.Ped: this.ped(e, dt, own, tags); break;
        case EK.Proj: this.projectile(e); break;
        case EK.Pickup: this.pickup(e); break;
        case EK.Fire: this.fireEnt(e, night); break;
      }
    }
    this.prune(store.all);
    // From the street you see lamps far down the road, past the top-down view's edge.
    const cx = own?.x ?? (view.x0 + view.x1) / 2, cy = own?.y ?? (view.y0 + view.y1) / 2;
    const pools = atEyeLevel() ? { x0: cx - POOLS, y0: cy - POOLS, x1: cx + POOLS, y1: cy + POOLS } : view;
    if (night > 0.05) this.lampGlows(night, pools);
    this.lampLight.update(night, cx, cy);
    this.fx.glow.update(dt);
    this.fx.beams.update(dt);
  }

  private npcPicker = new NpcPicker();

  hoverName(camera: THREE.Camera, x: number, y: number): string {
    const id = this.entityAt(camera, x, y);
    return this.store?.all.get(id)?.npcName ?? '';
  }

  entityAt(camera: THREE.Camera, x: number, y: number): number {
    if (!this.store) return 0;
    return this.npcPicker.pick(camera, x / window.innerWidth * 2 - 1, 1 - y / window.innerHeight * 2,
      this.store, this.peds, this.vehs, this.shells);
  }

  inspectAt(camera: THREE.Camera, x: number, y: number, own?: { pid: number; vid: number }) {
    if (!this.store) return null;
    return this.npcPicker.inspect(camera, x / window.innerWidth * 2 - 1, 1 - y / window.innerHeight * 2,
      this.store, this.peds, this.vehs, this.scene, own);
  }

  private dropVehicle(id: number, v: VehicleView): void {
    this.jumpShadows.get(id)?.release();
    this.jumpShadows.delete(id);
    v.root.removeFromParent();
    if (v.dents) {
      const { body, shiny, lampOn, lampOff } = v.dents;
      for (const m of [body, shiny, lampOn, lampOff]) m.dispose();
    }
    v.wheels?.material.dispose();
    v.wheels?.depth.dispose();
    xray.forget(v.root);
    dropTack(v);
    this.vehs.delete(id);
    this.rides.delete(id);
    forgetJet(id);
    this.dropCarLabel(id);
    this.skids.forget(id);
    this.snowTracks.forget(id);
  }

  private prune(seen: ReadonlyMap<number, ViewEntity>): void {
    for (const [id, v] of this.peds) if (!seen.has(id) && !this.boarding.walking.has(id)) { v.dispose(); this.peds.delete(id); this.dropTag(id); this.hpBars.drop(id); moves.forget(id); }
    for (const [id, v] of this.vehs) if (!seen.has(id)) this.dropVehicle(id, v);
    for (const [id, o] of this.objs) if (!seen.has(id)) { this.scene.remove(o); this.objs.delete(id); }
    this.rovers.prune(seen);
  }

  dispose(): void { this.holders.dispose(); this.boarding.begin(); this.boarding.end(); this.prune(new Map()); this.seated.dispose(); this.snowTracks.dispose(); }

  /** Is something on strip f drawn? The street and the railway's viaduct always; a building's upper floor
   *  only when it's yours. */
  private shows(f: number): boolean {
    return f === 0 || isWayStrip(f) || f === this.myF;
  }

  private dropTag(id: number): void {
    const l = this.labels.get(id);
    if (l) { l.removeFromParent(); (l.material as THREE.SpriteMaterial).map?.dispose(); l.material.dispose(); this.labels.delete(id); }
    this.tagged.delete(id);
  }

  private ped(e: ViewEntity, dt: number, own: OwnState | null, tags: Map<number, PlayerTag>): void {
    const d = e.data;
    const robot = PEDS[d[2]]?.rover;
    if (robot) { this.rover(e, robot, dt); return; }
    const preview = e.preview;
    const flags = preview ? d[6] | PF.down : d[6];
    const tag = tags.get(e.id);
    let v = this.peds.get(e.id);
    // A player's tag (color, saved look) can arrive after their ped first shows: rebuild then.
    const traits = tag ? 0 : flags & (PF.patch | PF.leftHandAbsent);
    const want = tag ? `${tag.color}:${tag.look ? JSON.stringify(tag.look) : ''}` : traits ? String(traits) : '';
    if (v && (v.lookKey !== want || v.lookArch !== d[2])) { v.dispose(); this.peds.delete(e.id); this.dropTag(e.id); v = undefined; }
    if (tag && this.tagged.has(e.id) && this.tagged.get(e.id) !== !!tag.down) this.dropTag(e.id);
    if (!v) {
      v = makePed(d[10] || e.id, d[2], tag?.color ?? null, tag?.look, flags&PF.player?{head:true}:traits ? { traits } : undefined);
      v.lookKey = want;
      v.lookArch = d[2];
      this.peds.set(e.id, v);
      this.scene.add(v.root);
    }
    // At eye level the HUD marks players instead (hud/playerMarkers.ts): a tag this size reads from
    // above. Set before a rider's early return, so a mounted player's tag follows the view too.
    const label = tag && this.labels.get(e.id);
    if (label) label.visible = !atEyeLevel();
    const fromInside = this.firstPerson && !!own && own.pid === e.id;
    v.torso.visible = !fromInside;
    if (this.ride(e, v, tags, dt, !!own && own.pid === e.id)) {
      // From your own eyes none of you is drawn, as on foot (on a saddle, leaning out, an arm out of
      // the window): leaning or with your arm out, the gun in your hands is in view as it is on foot
      // (game.ts, render/fpWeapon.ts), where you look. Everyone else sees you lean out.
      if (fromInside) v.root.visible = false;
      pedShadowLod(v, false);
      showPedestrianBody(v.shadow, v.root.position, null);
      v.root.matrixWorldAutoUpdate = true; return;
    }
    if (v.root.parent !== this.scene) {
      this.scene.add(v.root);
      v.root.scale.setScalar(1);
      setVesselOrder(v.root, 0);
    }
    // Sitting, you're where the seat has you, facing its way (server systems/seating.ts), not your aim.
    const isMe = own && own.pid === e.id && !own.vid, mine = isMe && !(flags & PF.sit);
    if (isMe && !this.firstPerson) xray.mark(v.root);
    // A jump, climb, vault, hood slide or drop under way (game/moves.ts): its height, facing its way.
    const mv = flags & PF.sit ? null : moves.at(e.id, !!isMe);
    const x = mine ? own!.x : preview?.x ?? e.x, y = mine ? own!.y : preview?.y ?? e.y, a = mv?.heading ?? (mine ? own!.angle : preview?.angle ?? e.angle);
    // Upstairs (world/levels.ts): over the building, at the floor's height; on a train's viaduct,
    // over its corridor at the track's height.
    const g = groundOf(x, y);
    // Up on a roof (out of a helicopter, the roof door, or climbed onto a crate): at its height.
    const fallen = !!(flags & (PF.down | PF.dead)) && !(flags & (PF.stretcher | PF.sit));
    const thrown = fallen && (!!preview || d[REVIVE_SLOT] < -5000);
    const roof = isMe ? own!.alt : e.alt;
    const stairs = this.stairUnder(x, y), floor = heightAt(x, y) + stairs;
    // Wading through deep snow (render/roadSnowMap.ts): sunk in it a little.
    const sink = mv || roof > 0.5 || stairs > 0 || flags & (PF.sit | PF.skate) ? 0 : Math.min(0.25, snowUnder(x, y) * 0.6);
    v.root.position.set(g.x, thrown ? floor + (preview?.alt ?? e.alt) : mv ? floor + mv.z : roof > 0.5 ? roof : floor - sink, g.y);
    const depth=this.swimMap && (flags&PF.player) && !mv && roof<=.3 && !(flags&(PF.sit|PF.stretcher)) ? depthAt(this.swimMap,x,y):0;
    const surface=depth>0&&this.swimMap?waterLevel(this.swimMap,x,y):0;
    if(depth>0)v.root.position.y=surface-Math.min(depth,SWIM_DEPTH);
    if (flags & PF.stretcher) v.root.position.y += ON_GURNEY; // lying on the gurney (render/medGear.ts)
    // Only your floor is drawn: people on another upper floor would float in mid-air. From above,
    // nobody off the screen's edge (and its margin, for shadows cast onto it) is drawn or posed into
    // the world at all: most of the people in town are.
    const seen = isMe || atEyeLevel() || (g.x > this.seenRect.x0 && g.x < this.seenRect.x1 && g.y > this.seenRect.y0 && g.y < this.seenRect.y1);
    v.root.visible = seen && this.shows(g.f) && !(isMe && this.firstPerson);
    v.root.matrixWorldAutoUpdate = seen;
    v.root.rotation.y = -a;
    // Getting someone up: kneeling at them, facing them, as far through as the server says (render/revivePose.ts).
    v.reviveK = flags & PF.busy ? reviveK(d[REVIVE_SLOT]) : -1;
    if (v.reviveK >= 0) {
      v.reviveDur = reviveTime(!!(flags & PF.player));
      const at = this.downNear(e.id, x, y);
      if (at) v.root.rotation.y = -Math.atan2(at.y - y, at.x - x);
    }
    setPedWeapon(v, depth>=SWIM_DEPTH?-1:d[7], partsOf(d));
    setPedGear(v, d[PED_WORN] || (flags & PF.player ? 0 : npcWorn(d[10] || e.id, d[2])), PED_S);
    const speed = isMe ? Math.hypot(own!.vx, own!.vy) : Math.hypot(e.vx, e.vy);
    const stance = isMe ? own!.pose ?? rowPose(d) : e.pose ?? rowPose(d);
    const gait = mv || stance.crouch || stance.side || stance.hug ? undefined
      : tag ? GAITS[gaitKey(tag.look?.gait)] : flags & PF.limp ? GAITS.limp : undefined;
    animatePed(v, dt, speed, !!(flags & PF.aim) || (!!isMe && (this.myAim || this.myFire)), !!(flags & PF.down), !!(flags & PF.dead), !!(flags & PF.busy), !!(flags & PF.hands),
      flags & PF.grief ? 'grief' : flags & PF.candle ? 'candle' : flags & PF.dance ? 'dance' : flags & PF.pole ? 'pole' : flags & PF.lap ? 'lap' : flags & PF.lie ? 'lie' : flags & PF.sit ? 'sit' : flags & PF.carry ? 'carry' : flags & PF.pee ? 'pee' : flags & PF.skate ? 'skate' : null,
      isMe ? this.myAim : !!(flags & PF.sight), gait);
    if (!(flags & (PF.dead | PF.down | PF.busy | PF.sit)) && !mv)
      applyCombatPose(v, stance, speed);
    // Helping a knocked-over robot up (game/righting.ts).
    const helping = righting.pose(e.id);
    if (helping) lifting(v, helping); else liftDone(v);
    if (mv && !(flags & (PF.down | PF.dead))) movePose(v, mv, PED_S, speed); else moveDone(v);
    // A medic's bag, defibrillator and gurney (render/medGear.ts).
    medGear(v, PEDS[d[2]], flags, (v.reviveK ?? -1) >= 0);
    if(depth>=SWIM_DEPTH && !(flags&(PF.dead|PF.down))){
      const drop=isMe ? own!.drop??0 : Math.max(0,-(d[REVIVE_SLOT]??0)/100);
      const last=this.swimDrops.get(v)??drop;
      const shown=isMe?drop:last+(drop-last)*Math.min(1,dt*13);
      this.swimDrops.set(v,shown);
      const rate=isMe ? own!.diveRate??0 : Math.max(-2,Math.min(2,(shown-last)/Math.max(dt,.001)));
      swimPose(v,this.time,speed,e.id,shown,rate);v.root.position.y+=surface;
      if(shown>.4 && Math.random()<dt*6)this.fx.alpha.spawn({x,y,z:surface-shown+.23,
        size:.045,grow:.05,max:Math.min(1.2,shown-.22),vz:.75,r:.77,g:.96,b:1,a:.52,drag:.12});
      if(shown<.4 && speed>.3 && Math.random()<dt*13)this.fx.alpha.spawn({x:x-.27*Math.cos(a),y:y-.27*Math.sin(a),z:surface+.08,
        size:.18,grow:.52,max:.47,r:.78,g:.93,b:.99,a:.48,drag:1});
    } else { this.swimDrops.delete(v); if(v.head)v.head.rotation.z=0; }
    if((flags&PF.player) && !(flags&(PF.dead|PF.down|PF.sit)) && depth<SWIM_DEPTH){
      if(isMe && this.heldRod!==undefined && !this.firstPerson)
        this.anglers.receive({pid:e.id,rod:this.heldRod,angle:a,distance:0,idle:true,wind:false,lift:false,tension:0},this.time);
      if(!isMe || (this.heldRod!==undefined && !this.firstPerson))this.anglers.draw(v,e.id,this.time,dt);
    }
    impactPose(v,dt,PED_S,fallen,preview?.tumble ?? (thrown ? (d[REVIVE_SLOT]+10000)/100 : undefined),
      preview?.alt ?? e.alt,preview?.vx ?? e.vx,preview?.vy ?? e.vy);
    pedShadowLod(v, !!own && (x - own.x) ** 2 + (y - own.y) ** 2 > SHADOW_NEAR ** 2);
    showPedestrianBody(v.shadow, v.root.position, v.root.visible && atEyeLevel() && !(flags & PF.player) && !isMe ? eyeCamera() : null);
    if (flags & PF.pee && v.root.visible) this.fx.pee(x, y, a, PED_S, dt);
    if (flags & PF.burning && Math.random() < 0.6) this.fx.fire(x, y, 0.8);
    if (tag && !this.tagged.has(e.id)) this.addTag(e.id, v, tag, !!isMe);
    // Hurt, anyone (players too): a health bar just above them (healthBars.ts); your own not at eye level.
    this.hpBars.update(e.id, v.root, d[11] ?? 100, !!(flags & PF.dead), !!isMe);
  }

  private hpBars: HealthBars;
  /** Sidewalk robots: peds drawn as a model, not a body (roverView.ts). */
  private rovers: RoverViews;

  private rover(e: ViewEntity, look: { model: string; blink: string; awake?: { blink: string } }, dt: number): void {
    const flags = e.data[6], g = groundOf(e.x, e.y);
    const seen = atEyeLevel() || (g.x > this.seenRect.x0 && g.x < this.seenRect.x1 && g.y > this.seenRect.y0 && g.y < this.seenRect.y1);
    this.rovers.update(e.id, look, g.x, heightAt(e.x, e.y) + this.stairUnder(e.x, e.y), g.y, e.angle, Math.hypot(e.vx, e.vy),
      !!(flags & PF.down), !!(flags & PF.dead), !!(flags & PF.open), !!(flags & PF.awake), seen && this.shows(g.f), dt, righting.rise(e.id));
  }

  /** A rider (sent with the vehicle id and seat): sits on that bike's saddle, moving with it. People
   *  are drawn larger than life to read from the air; on a life-size bike they're scaled to fit. A
   *  passenger aiming or firing leans out of the window (render/leanOut.ts), in a closed car too,
   *  where they're otherwise not drawn. */
  private ride(e: ViewEntity, v: PedView, tags: Map<number, PlayerTag>, dt: number, isMe: boolean): boolean {
    const d = e.data;
    const vid = d[8] ?? 0, seat = d[9] ?? 0;
    const bike = vid ? this.vehs.get(vid) : undefined;
    const veh = vid ? this.store?.all.get(vid) : undefined;
    const spec = veh ? VEHICLES[veh.data[2]] : undefined;
    const saddle = spec?.saddles?.[seat];
    const arm = armsOut(spec ?? VEHICLES[0], seat);
    if (!bike || !spec || (!saddle && !leansOut(spec, seat) && !arm)) return false;
    const parent = spec.runners && bike.trailer ? bike.trailer : bike.root;
    const newSeat = v.root.parent !== parent;
    if (newSeat) parent.add(v.root);
    if (newSeat || v.weapon !== d[7] || (v.weaponParts ?? '') !== partsOf(d)) {
      setPedWeapon(v, d[7], partsOf(d));
      setVesselOrder(v.root, spec.movement === 'boat' ? -2 : 0);
    }
    // Sitting in a car (side by side, front and back) they need to be smaller to fit than astride a bike.
    const k = astride(spec) ? RIDER_SCALE : SEAT_SCALE;
    v.root.scale.setScalar(k);
    // Aiming or firing (and a moment after the last shot), a passenger with a gun leans out.
    const gun = !!v.hold && v.gun.visible && GUN_GRIPS.has(v.hold.grip);
    if (gun && ((d[6] & PF.aim) || (isMe && (this.myAim || this.myFire)))) v.upT = FIRE_HOLD;
    else if (v.upT) v.upT = Math.max(0, v.upT - dt);
    // The driver's arm is out only while the server says (from a shot till a moment after the last:
    // server combat/fire.ts armUntil), your own too.
    const out = gun && (arm ? (d[6] & PF.aim) !== 0 : (v.upT ?? 0) > 0);
    const rel = angleDiff(veh!.angle, e.angle);
    if ((out || (v.leanK ?? 0) > 0) && gun
      && (arm ? armOutPed(v, spec, rel, out, k, dt, (d[6] & PF.across) !== 0) : leansOut(spec, seat) && leanPed(v, spec, seat, rel, out, k, dt))) {
      v.root.visible = bike.root.visible;
      const tag = tags.get(e.id);
      if (tag && !this.tagged.has(e.id)) this.addTag(e.id, v, tag, false);
      return true;
    }
    v.leanK = 0;
    // Back in a closed car's seat: not drawn, as no one in one is.
    if (!saddle) { v.root.visible = false; return true; }
    v.root.quaternion.identity();
    v.root.visible = bike.root.visible;
    ridePed(v, saddle, !!(d[6] & PF.aim), !!spec.runners || (spec.movement === 'wheels' && !!spec.openTop), seat === 0 ? bike.stirrup : undefined);
    if (spec.runners) v.root.position.x += spec.trailer!.hitch!;
    const tag = tags.get(e.id);
    if (tag && !this.tagged.has(e.id)) this.addTag(e.id, v, tag, false);
    return true;
  }

  /** Other players get a floating name in their color (no ground markers). */
  private addTag(id: number, v: PedView, tag: PlayerTag, isMe: boolean): void {
    this.tagged.set(id, !!tag.down);
    // Your own name never shows (alone in a game, no name tags at all), on foot or riding.
    if (isMe || tag.me) return;
    const c = document.createElement('canvas');
    c.width = 512; c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.font = 'bold 34px Bahnschrift, Segoe UI, sans-serif';
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    // Down: their name, then "· Down" in red (as on the eye-level marker, hud/playerMarkers.ts).
    const tail = tag.down ? ' · Down' : '', wn = ctx.measureText(tag.name).width, x0 = 256 - (wn + ctx.measureText(tail).width) / 2;
    ctx.strokeText(tag.name + tail, x0, 44);
    ctx.fillStyle = tag.color;
    ctx.fillText(tag.name, x0, 44);
    if (tail) { ctx.fillStyle = '#ff4a4a'; ctx.fillText(tail, x0 + wn, 44); }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    s.scale.set(16, 2, 1);
    s.visible = !atEyeLevel(); // On the first frame too, the HUD already has the street-view name.
    s.position.set(0, 4.5, 0);
    s.renderOrder = 10;
    v.root.add(s);
    this.labels.set(id, s);
  }

  /** The nearest one lying dead within reach of a reviver `id` at (x, y): who they're getting up. */
  private downNear(id: number, x: number, y: number): { x: number; y: number } | null {
    let best: { x: number; y: number } | null = null, bd = (RULES.revive.reach + 0.5) ** 2;
    for (const o of this.store?.all.values() ?? []) {
      if (o.kind !== EK.Ped || o.id === id || !(o.data[6] & PF.dead)) continue;
      const d = (o.x - x) ** 2 + (o.y - y) ** 2;
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  /** Where a ped's gun muzzle is drawn right now (game x, y and height), for shots to leave it. */
  muzzle(pid: number): { x: number; y: number; z: number } | null {
    const v = this.peds.get(pid);
    const m = v ? muzzleOf(v) : null;
    return m ? { x: m.x, y: m.z, z: m.y } : null;
  }

  /** Whoever fired in a snapshot's effects: their gun stays up, pointed, a moment after
   *  (render/pedMesh.ts FIRE_HOLD). */
  shots(fx: number[][]): void {
    for (const e of fx) {
      const v = e[0] === FX.Shot && e[7] ? this.peds.get(e[7]) : undefined;
      if (v) v.upT = FIRE_HOLD;
    }
  }

  /** A ped swung a melee weapon (`times`: the server's timeline; left out, a throw's quick arm) or
   *  threw something: their arm throws the blow. A heavy swing coming after the light one it grew
   *  from carries on its wind-up. */
  swing(pid: number, times?: SwingTimes, side?: number, heavy = false): void {
    const v = this.peds.get(pid);
    if (!v) return;
    if (heavy && times && v.swingPh && v.swingT !== undefined && v.swingT < v.swingPh.windUp) {
      v.swingFrom = { u: v.swingU ?? 0, t: v.swingT };
      v.swingPh = { ...times, windUp: v.swingT + times.windUp };
      v.swingHeavyOn = true;
      return;
    }
    v.swingT = 0;
    v.swingU = 0;
    v.swingFrom = undefined;
    v.swingPh = times ?? { windUp: 0, active: SWING_TIME, recovery: 0 };
    v.swingSide = side ?? -(v.swingSide ?? 1);
    v.swingHeavyOn = heavy;
    v.swingHeavy = heavy ? 1 : 0;
  }

  /** A blow landed on `pid` from (x, y): they flinch away from it, `strength` times a punch's, for
   *  `dur` s (a stagger's longer). */
  flinch(pid: number, x: number, y: number, strength = 1, dur = FLINCH_TIME): void {
    const v = this.peds.get(pid);
    if (!v) return;
    // The way the blow travels, in their own frame (they face +x, turned by -angle about y).
    const r = Math.atan2(v.root.position.z - y, v.root.position.x - x) + v.root.rotation.y;
    v.flinchT = dur; v.flinchDur = dur; v.flinchX = Math.cos(r); v.flinchZ = Math.sin(r); v.flinchK = strength;
  }

  /** A hit pause: `pid`'s body holds its pose `s` seconds. */
  hold(pid: number, s: number): void {
    const v = this.peds.get(pid);
    if (v) v.holdT = Math.max(v.holdT ?? 0, s);
  }

  /** `pid` stamps on someone down. */
  stomp(pid: number): void {
    const v = this.peds.get(pid);
    if (v) v.stompT = STOMP_TIME;
  }

  private vehicle(e: ViewEntity, dt: number, own: OwnState | null, night: number, feeders?: [number, number][]): void {
    const d = e.data;
    const type = d[2], color = d[6], flags = d[7];
    const spec = VEHICLES[type];
    const wreck = !!(flags & VF.wreck);
    const { overall: dmg, sides } = decodeDamage(d[10] ?? 0);
    if (e.contactDamage) for (let i=0;i<4;i++)
      sides[i]=Math.max(sides[i],(e.contactDamage>>(2+2*i))&3);
    // A wreck has been through a fire and a blast: battered all round, whatever it was before.
    const dents = wreck ? sides.map((l) => Math.max(l, 2)) : sides;
    // What it's made of says how it looks hurt and done for (shared/materials.ts): a burnt-out car,
    // a horse lying in its own colors.
    const mat = materialOf(spec);
    const charred = wreck && !!mat.charred;
    const boat = spec.movement === 'boat';
    const cutaway = onRails(spec) ? this.railFade : boat || flies(spec) ? undefined : this.bridgeFade;
    // Its look from the garage (shared/garage.ts lookCode: a paint finish...); a burnt-out wreck has none.
    const look = charred ? 0 : d[13] ?? 0;
    const key = `${type}:${color}:${charred}:${look}`;
    let v = this.vehs.get(e.id);
    if (!v || v.key !== key) {
      if (v) this.dropVehicle(e.id, v);
      v = makeVehicle(type, color, charred, look);
      if (boat) setVesselOrder(v.root, -2);
      if (cutaway) v.root.traverse((part) => {
        if (part instanceof THREE.Mesh) part.material = cutaway.material(part.material);
      });
      // Turned in its own frame (heading first): a mount rolls onto its side and rears, a car pitches
      // and rolls over a curb (vehicleRide.ts).
      v.root.rotation.order = 'YXZ';
      this.vehs.set(e.id, v);
      this.scene.add(v.root);
    }
    const mine = own && own.vid === e.id && own.driving;
    if (mine && !this.firstPerson) xray.mark(v.root);
    const rx = mine ? own!.x : e.x, ry = mine ? own!.y : e.y, a = mine ? own!.angle : e.angle;
    // On a train's viaduct (world/ways.ts): over its corridor at the track's height; out in the
    // hills (world/terrain.ts), on the slope and tilted with it.
    const g = groundOf(rx, ry);
    // Anything on wheels or legs rides them over the curbs and the hills, on its springs
    // (render/vehicleRide.ts); a train keeps to its rails and a boat floats.
    const plane = spec.movement === 'plane';
    const jet = isJet(spec);
    const rotor=spec.movement==='rotor';
    const ride = !rotor && !onRails(spec) && !boat && !jet && !plane
      ? rideOver(this.rides.get(e.id) ?? this.rides.set(e.id, newRide()).get(e.id)!, spec, rx, ry, a,
        Math.hypot(mine ? own!.vx : e.vx, mine ? own!.vy : e.vy), dt, mine ? own!.alt : e.alt, mine ? own!.flight : flags & VF.flight ? d[14] : undefined)
      : undefined;
    // Down in deep snow on its wheels or legs, on the ground (render/roadSnowMap.ts).
    const sink = ride && (mine ? own!.alt : e.alt) < 0.3 ? Math.min(0.12, snowUnder(rx, ry) * 0.5) : 0;
    const lift = (ride ? ride.z+(ride.support??0) : rotor?groundAt(rx,ry):heightAt(rx, ry)) - sink;
    const x = g.x, y = g.y, alt = (mine ? own!.alt : e.alt) + lift;
    // Its height over the hillside under it (a viaduct still counts as up).
    const above = alt - groundAt(x, y);
    const cs = Math.cos(a) * 1.6, sn = Math.sin(a) * 1.6;
    const pitch = rotor?0:jet ? jetPitch(e.id, rx, ry, e.alt, dt) : ride ? ride.p : Math.atan2(heightAt(rx + cs, ry + sn) - heightAt(rx - cs, ry - sn), 3.2);
    v.root.rotation.x = ride ? ride.r : 0;
    // Down for good (a horse, not a wagon in harness): on its side.
    const down = wreck && !!mat.liesDown && !spec.trailer;
    // Spooked: up on its hind legs (nose up about its middle, lifted so the hind feet stay down).
    const rear = !down && !spec.trailer && flags & VF.rearing ? 0.55 : 0;
    v.rearing = (v.rearing ?? 0) + (rear - (v.rearing ?? 0)) * Math.min(1, dt * 10);
    v.root.position.set(x, alt + (down ? spec.width * 0.45 : 0) + Math.sin(v.rearing) * spec.length * 0.4, y);
    v.root.rotation.y = -a;
    const lifted = flags & VF.liftFront ? 1 : flags & VF.liftRear ? -1 : 0;
    v.root.rotation.z = pitch + (lifted ? lifted * Math.atan2(e.alt, Math.abs(towAxle(spec, lifted === 1 ? -1 : 1))) : 0);
    if (plane) {
      const blend = Math.min(1, dt * 6);
      const airborne = (mine ? own!.alt : e.alt) > 0;
      const roll = airborne ? planeBank(d[15] ?? 0) : 0;
      const nose = airborne ? Math.atan2(d[14] ?? 0, Math.max(18, Math.hypot(e.vx, e.vy))) : 0;
      v.root.rotation.x = v.bank = (v.bank ?? 0) + (roll - (v.bank ?? 0)) * blend;
      v.root.rotation.z = v.nose = (v.nose ?? 0) + (nose - (v.nose ?? 0)) * blend;
    }
    if (v.wheelLift) animateWheelLift(v.wheelLift, spec.length, e.data[14], e.data[15], dt);
    // The wheels roll with it: its speed along its heading.
    if (v.wheels) roll(v.wheels, (mine ? own!.vx : e.vx) * Math.cos(a) + (mine ? own!.vy : e.vy) * Math.sin(a), dt);
    if (mat.liesDown || spec.temper) {
      v.root.rotation.x = down ? Math.PI / 2 : 0;
      v.root.rotation.z = v.rearing + pitch;
    }
    if (spec.movement === 'boat') {
      if (v.containers) v.containers.forEach((box,i) => { box.visible = !!((d[15] ?? 0) & (1 << i)); });
      const payload=d[14]??0;
      const gap=this.swimMap?clearance(this.swimMap,{x,y,angle:a,payload},spec):Infinity;
      floatBoat(v.root, this.fx, spec, this.time + e.id * 1.7, dt, x, y, a, mine ? own!.vx : e.vx, mine ? own!.vy : e.vy, wreck,this.swimMap?waterLevel(this.swimMap,x,y):0,payload,-sinkage(spec,payload)-Math.min(0,gap),gap<=0);
      if(this.swimMap)mooringLines(v.root,this.swimMap,!!(flags&VF.moored),spec);
    }
    // From above, a vehicle off the screen's edge (and its margin) isn't drawn or walked for its
    // matrices at all, as with people (perf review); yours always is.
    const sr = this.seenRect, edge = spec.length;
    const seen = own?.vid === e.id || atEyeLevel() || (x > sr.x0 - edge && x < sr.x1 + edge && y > sr.y0 - edge && y < sr.y1 + edge);
    v.root.visible = seen && e.id !== this.hiddenVehicle && this.shows(g.f) &&
      !(cutaway && cutaway === this.bridgeFade && this.bridgeFade.hidesTraffic(x, y));
    if (roadBody(spec)) {
      const target = mine ? own!.roll ?? 0 : e.contactRoll ?? (flags & VF.rolling ? d[16] : 0);
      const diff = target - (v.bank ?? 0);
      const bank = (v.bank ?? 0) + Math.atan2(Math.sin(diff),Math.cos(diff))*Math.min(1,dt*20);
      v.bank = Math.atan2(Math.sin(bank),Math.cos(bank));
      v.root.rotation.x += v.bank;
      v.root.position.y += Math.abs(Math.sin(bank))*spec.width*.5 + Math.max(0,-Math.cos(bank))*spec.height;
      const airPitch = mine ? own!.pitch : e.contactPitch ?? (flags & VF.flight ? d[15] : undefined);
      if (ride && airPitch !== undefined && ride.airGap!==undefined) {
        ride.p = ride.tp = airPitch;
        v.root.rotation.z = airPitch;
      }
      const gap = mine ? own!.alt : e.alt;
      let shadow = this.jumpShadows.get(e.id);
      if (gap > 0 && seen && !lifted && this.shows(g.f)) {
        if (!shadow) {
          this.jumpShadows.set(e.id, shadow = new JumpShadow());
          this.scene.add(shadow);
        }
        shadow.place(x, y, a, spec.length, spec.width, gap);
      } else if (shadow) {
        shadow.release();
        this.jumpShadows.delete(e.id);
      }
    }
    v.root.matrixWorldAutoUpdate = seen;
    if (mat.dents) showDamage(v, spec, e.id, dents);
    if (v.traffic && v.root.visible) {
      showTrafficWheels(v.cab.body, v.traffic, v.root.position, eyeCamera(), own?.vid === e.id || !!v.dents || wreck);
    }
    if (spec.cargoDoors) showCargoDoors(v, spec, !!(flags & VF.doors), dt);
    if (cutaway && v.dents) {
      v.cab.body.material = cutaway.material(v.dents.body);
      if (v.cab.shiny) v.cab.shiny.material = cutaway.material(v.dents.shiny);
    }
    // Sat in it, at the wheel or not, looking out of your own eyes: its cabin and glass from inside.
    const inside = !!own && own.vid === e.id && this.firstPerson;
    // Whoever's in its seats (seated.ts), made out through its tinted glass, in every view.
    const fromX = own?.x ?? (sr.x0 + sr.x1) / 2, fromY = own?.y ?? (sr.y0 + sr.y1) / 2, d2 = (rx - fromX) ** 2 + (ry - fromY) ** 2;
    // Transit pins carry rounded authoritative positions. Match against the same
    // snapshot, not the delayed render position or a passing bus in traffic.
    if (spec.id === 'bus' && v.root.visible && !wreck && !(flags & VF.burning) && d2 < 60 ** 2 &&
      feeders?.some(([bx, by]) => Math.abs(bx - d[3]) <= .51 && Math.abs(by - d[4]) <= .51)) {
      this.boarding.update(e, alt, this.time, this.peds, this.store!.all, this.tagsNow,
        (ped, speed) => animatePed(ped, dt, speed, false, false, false, false));
    }
    this.seated.place(e.id, v, spec, wreck ? undefined : e.occ, d2, this.store!, this.tagsNow,
      own?.pid ?? 0, own?.vid === e.id, this.firstPerson, this.leaning, spec.id === 'bus' ? this.boarding.walking : undefined);
    // Its glass, the same whoever's in it (glassTint.ts), and its coarse cabin behind it near you.
    const close = d2 < CABIN_NEAR * CABIN_NEAR;
    cabinGlass(v, inside, close);
    if (inside) this.cabinLive.radio = this.onAir();
    showCabin(v, spec, inside, !inside && close, dt, a, mine ? Math.hypot(own!.vx, own!.vy) : inside ? Math.hypot(e.vx, e.vy) : 0, flags, inside ? this.cabinLive : null);
    this.carLabel(e.id, v.root, spec.height);
    if (v.turret) v.turret.rotation.y = -(e.turret - e.angle);
    // Trailer swing relative to the cab: your own rig's is predicted with the cab; others' come
    // from the server, interpolated.
    const trailerAngle = mine && own!.trailer !== undefined ? own!.trailer : a + (e.trailer - e.angle);
    if (v.trailer) {
      if (spec.trailer && !spec.runners && !lifted && (mine ? own!.alt : e.alt) <= 0)
        trailerRide(v.root, v.trailer, spec, trailerAngle, sink);
      else v.trailer.rotation.set(0, -(trailerAngle - a), 0);
    }
    const spinning = (flags & VF.driven) || above > 0.3;
    for (const r of v.rotors) r.rotation.y += dt * (spinning ? 32 : 0);
    for (const r of v.tailRotors) r.rotation.z += dt * (spinning ? 40 : 0);
    if (v.legs.length) animateLegs(v, VEHICLES[e.data[2]], e.x, e.y, dt, !!(flags & VF.lame));
    if (v.tack) v.tack.visible = !!(flags & VF.tack);
    if (v.tackParts) showTack(v, e.data[14]); // what it's wearing (render/tackView.ts)
    const sirenOn = !!(flags & VF.siren);
    const phase = Math.floor(this.time * 6) % 2;
    for (const s of v.sirens) {
      const blue = s.userData.blue as boolean;
      s.material = !sirenOn ? (blue ? sirenMats.blueDim : sirenMats.redDim) : (phase === (blue ? 1 : 0) ? (blue ? sirenMats.blue : sirenMats.red) : (blue ? sirenMats.blueDim : sirenMats.redDim));
      if (cutaway) s.material = cutaway.material(s.material) as typeof s.material;
    }
    if (v.work) {
      // A plow's blade, spreader and beacons; a sweeper's brooms (render/workParts.ts).
      const speed = mine ? Math.hypot(own!.vx, own!.vy) : Math.hypot(e.vx, e.vy);
      // Its amber beacons light the ground around it, the cab's light bar and the tailgate's.
      const amber = animateWork(v.work, !!(flags & VF.work), speed, dt, this.time);
      if (amber > 0) {
        const reach = spec.length * 0.3, ca = Math.cos(a), sa = Math.sin(a), k = (0.1 + night * 0.32) * amber;
        for (const f of [reach, -reach]) this.fx.glow.put(x + ca * f, y + sa * f, alt - above + 0.1, 9 + night * 7, 1, 0, 1, 0.55, 0.08, k);
      }
      plowSpray(v.work, this.fx.alpha, x, y, alt - above, a, spec.width / 2, speed, Math.max(snowUnder(rx, ry), snowOffRoad() * 0.2), dt);
      if (cutaway) for (const b of v.work.beacons) b.material = cutaway.material(b.material as THREE.Material);
    }
    const c = Math.cos(a), s = Math.sin(a);
    if (sirenOn) {
      const col = phase ? [0.2, 0.35, 1] : [1, 0.15, 0.1];
      this.fx.glow.put(x, y, alt - above + 0.1, 9 + night * 6, 1, 0, col[0], col[1], col[2], 0.18 + night * 0.25);
    }
    const lit = !!(flags & VF.lights) && !wreck;
    const signal = !wreck && (flags & (VF.brake | VF.reverse)) && hasRearLights(type) ? flags : 0;
    for (const m of v.lamps) {
      // On a rig the trailer carries the signals. Cab damage stays on the cab.
      const cab = m === v.cab.lamps;
      const disabled = cab && (!!spec.trailer || dents[1] >= 3);
      const side = cab && dents[1] === 2 ? (dents[2] >= dents[3] ? 1 : -1) : 0;
      const lamp = rearLenses(lampMaterial(v, m, lit), disabled ? 0 : signal, side);
      m.material = cutaway?.material(lamp) ?? lamp;
    }
    putCarLights(this.fx.beams, this.fx.glow, spec, type, x, y, a, alt, above, trailerAngle, flags, night, dents, this.streaks, v.trailer);
    if (lit && above < 0.5 && dents[0] < 3) {
      this.headlights.offer(x, y, alt, a, spec.length / 2, 0.25 + 0.75 * night);
    }
    // Smoke from under the hood: a badly hurt vehicle, a smashed front end (the engine's there), or
    // an engine overheating (a leaking radiator: VF.steam).
    const steam = dmg >= 2 || dents[0] >= 2 || !!(flags & VF.steam);
    if (mat.smokes && (flags & VF.smoke || steam) && !wreck && Math.random() < dt * (dents[0] >= 3 ? 12 : 8)) {
      this.fx.smoke(x + c * spec.length * 0.35, y + s * spec.length * 0.35, above + spec.height * 0.8, dmg >= 2 || dents[0] >= 3 ? 0.6 : 0.3);
    }
    if (flags & VF.burning) { this.fx.fire(x, y, spec.width); if (night > 0.1) this.fx.glow.put(x, y, alt - above + 0.1, 10, 1, 0, 1, 0.5, 0.15, 0.35 * night); }
    if (charred && Math.random() < dt * 3) this.fx.smoke(x, y, 1.5, 1);
    // On its rims (the rear tires blown off): sparks off both rear wheels whenever it rolls, or
    // whenever the bare rims spin on the spot (a burnout carried on past the pop), thrown out behind.
    if (flags & VF.rims && !wreck && above < 0.3) {
      const spin = !!(flags & VF.burnout);
      let vx = mine ? own!.vx : e.vx, vy = mine ? own!.vy : e.vy, speed = Math.hypot(vx, vy);
      if (spin && speed < 9) { vx = -c * 9; vy = -s * 9; speed = 9; }
      if (speed > 1.5) {
        const bx = x - c * spec.length * 0.33, by = y - s * spec.length * 0.33, ox = -s * (spec.width / 2 - 0.2), oy = c * (spec.width / 2 - 0.2);
        const k = Math.min(1, speed / 15);
        this.skids.grind(x, y, k);
        if (Math.random() < 0.4 + k * 0.6) { this.fx.rimSparks(bx + ox, by + oy, vx, vy, k); this.fx.rimSparks(bx - ox, by - oy, vx, vy, k); }
        if (night > 0.1) this.fx.glow.put(bx, by, alt - above + 0.1, 3, 1, 0, 1, 0.7, 0.35, 0.15 * k * night);
      }
    }
    // A snowmobile on bare ground (shared/sim/sled.ts): its skis grind, sparking on a street.
    if (onSkis(spec) && !wreck && above < 0.3) {
      const vx = mine ? own!.vx : e.vx, vy = mine ? own!.vy : e.vy, speed = Math.hypot(vx, vy), under = surfaceUnder(rx, ry);
      if (grinding(under.code, speed)) {
        const k = Math.min(1, speed / 12);
        this.skids.grind(x, y, k * 0.8);
        if (under.street && Math.random() < k * 0.5) this.fx.rimSparks(x + c * spec.length * 0.25, y + s * spec.length * 0.25, vx, vy, k * 0.6);
      }
    }
    // Tire marks and smoke when sliding.
    this.skids.update(this.fx, e.id, spec, x, y, a, mine ? own!.vx : e.vx, mine ? own!.vy : e.vy, above, dt, !!(flags & VF.burnout), !!mine && this.cabinLive.handbrake);
    // Its tracks in the snow, on the street (not up on a deck or a viaduct).
    this.snowTracks.vehicle(e.id, type, spec, v, x, y, a, trailerAngle, g.f === 0 && above < 0.3 && !wreck);
  }

  private projectile(e: ViewEntity): void {
    const spec = WEAPONS[e.data[2]];
    let o = this.objs.get(e.id);
    if (!o) {
      // A thrown one: its own little model, tumbling (render/thrownView.ts).
      o = thrownModel(spec) ?? new THREE.Mesh(spec.projectile?.arc ? grenadeGeo : projGeo, darkMat);
      this.objs.set(e.id, o);
      this.scene.add(o);
    }
    const g = groundOf(e.x, e.y);
    const model = !(o as THREE.Mesh).isMesh;
    o.position.set(g.x, (model ? Math.max(0.08, e.alt) : Math.max(0.15, e.alt)) + heightAt(e.x, e.y), g.y);
    o.visible = this.shows(g.f);
    o.rotation.y = -e.angle;
    if (model) poseThrown(o, e.alt, this.time, e.id);
    if (!spec.projectile?.arc) {
      this.fx.alpha.spawn({ x: e.x, y: e.y, z: e.alt, size: 0.6, grow: 2.5, max: 1.2, r: 0.75, g: 0.75, b: 0.72, a: 0.5, drag: 1 });
      this.fx.add.spawn({ x: e.x, y: e.y, z: e.alt, size: 0.9, max: 0.05, r: 1, g: 0.7, b: 0.3 });
    } else if (spec.projectile.fire) this.fx.fire(e.x, e.y, 0.3);
  }

  private pickup(e: ViewEntity): void {
    let o = this.objs.get(e.id);
    const type = e.data[2];
    if (type === PK.frenzy) { this.crate(e, o); return; }
    if (!o) {
      o = groundItem(type, e.data[5], e.data[6] !== undefined);
      this.objs.set(e.id, o);
      this.scene.add(o);
    }
    const g = groundOf(e.x, e.y);
    o.position.set(g.x, heightAt(e.x,e.y)+this.stairUnder(e.x,e.y)+.018, g.y);
    o.visible = this.shows(g.f);
    o.rotation.y = e.id*2.4;
    if (e.data[6] !== undefined) {
      const t = Math.max(0, Math.min(1, (this.store!.serverNow() - e.data[6]) / GIFT_FALL_MS));
      o.position.x += (e.data[7] - g.x) * (1 - t);
      o.position.z += (e.data[8] - g.y) * (1 - t);
      o.position.y += (e.data[9] - o.position.y) * (1 - t * t);
      o.rotation.y += (1 - t) * Math.PI * 2;
      this.fx.glow.put(o.position.x, o.position.z, o.position.y + 0.3, 3, 1, 0, 1, 0.7, 0.2, 0.6);
      return;
    }
    const col = type === PK.cash ? [0.3, 1, 0.4] : type === PK.item ? [0.95, 0.9, 0.75] : [1, 0.85, 0.4];
    if (o.visible) this.fx.glow.put(g.x, g.y, o.position.y + 0.052, 2.4, 1, 0, col[0], col[1], col[2], 0.35);
  }

  /** Kill-frenzy crate: red and black, slowly turning, with a pulsing red glow. */
  private crate(e: ViewEntity, existing: THREE.Object3D | undefined): void {
    let o = existing;
    if (!o) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(crateGeo, crateDark);
      body.castShadow = true;
      const band1 = new THREE.Mesh(crateBand, crateRed);
      const band2 = new THREE.Mesh(crateBand, crateRed);
      band2.rotation.y = Math.PI / 2;
      g.add(body, band1, band2);
      o = g;
      this.objs.set(e.id, o);
      this.scene.add(o);
    }
    const floor = heightAt(e.x, e.y);
    o.position.set(e.x, floor + 0.15 + Math.sin(this.time * 2.5) * 0.15, e.y);
    o.rotation.y = this.time * 0.8;
    const pulse = 0.35 + 0.25 * Math.sin(this.time * 5);
    this.fx.glow.put(e.x, e.y, floor + 0.08, 5, 1, 0, 1, 0.1, 0.05, pulse);
  }

  private fireEnt(e: ViewEntity, night: number): void {
    const r = e.data[4];
    if (Math.random() < 0.9) this.fx.fire(e.x, e.y, r, e.data[5] ?? 0);
    if (Math.random() < 0.5) this.fx.fire(e.x, e.y, r, e.data[5] ?? 0);
    this.fx.glow.put(e.x, e.y, groundAt(e.x, e.y) + (e.data[5] ?? 0) + 0.09, r * 4, 1, 0, 1, 0.45, 0.1, 0.25 + night * 0.3);
  }

  private lampGlows(night: number, v: { x0: number; y0: number; x1: number; y1: number }): void {
    const eyes = atEyeLevel();
    for (const l of this.lamps) {
      if (l.off || l.x < v.x0 || l.x > v.x1 || l.y < v.y0 || l.y > v.y1) continue;
      const floor = heightAt(l.x, l.y), head = l.h ?? floor + 6.55;
      this.fx.glow.put(l.x, l.y, floor + 0.06, 18, 1, 0, 1, 0.78, 0.45, 0.28 * night);
      this.streaks.light(l.x, l.y, head, 1, 0.74, 0.4, 0.75 * night);
      // The head seen from above; at eye level it's lit itself, with a halo (lampLight.ts).
      if (!eyes) this.fx.glow.put(l.x, l.y, head + 0.05, 1.2, 1, 0, 1, 0.9, 0.7, 0.9 * night);
    }
  }
}
