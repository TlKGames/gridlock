import { clearDetail } from '../render/detailReach';
import { clearHidden } from '../render/hideable';
import { clearCuts } from '../render/groundsCutaway';
import { clearCabinets } from '../render/arcadeFace';
import { clearArcade } from '../game/arcadeState';
import { clearKeno } from '../game/kenoState';
import { clearJukebox } from '../game/jukeboxState';
import { clearFlights } from '../render/airportView';
import { setFlood, head as floodHead, floodDepth, prepareFlood, CLOSED } from '../../shared/world/flood';
import { gameKeys } from './browserKeys';
import { DiveView, clearDiveCamera } from '../render/diveView';
import { BREATH, swimming } from '../../shared/sim/diving';
import { hullOffset, soundings } from '../../shared/sim/hull';
import { launchAt,slipAt } from '../../shared/world/marinas';
import {sameLandscape} from '../../shared/landscape';
import type { Landscape } from '../../shared/landscape';
import {setTide,waterLevel} from '../../shared/world/coastHeight';
import { WaterArms } from '../render/waterPose';
// Client game: owns rendering, input, prediction and HUD for one connected session.
import { VehicleImpacts } from './vehicleImpacts';
import { PedestrianPreview } from './pedestrianPreview';
import { roadBody } from '../../shared/sim/launch';
import { KeyboardMode } from '../hud/keyboardMode';
import { BTN, type BuyKind, type ChoirSong, EK, type GearView, HEDGE_STEPS, type InputMsg, LIFT_CLOSE, Mode, PF, type PlayerInfo, type Profile, type S2C, type TableView, TICK_HZ, type YouState } from '../../shared/protocol';
import type { CityMap } from '../../shared/world/city';
import { BorderPrompt } from './border';
import { edge,limit,bearing } from '../../shared/world/frontier';
import { waterAt } from '../../shared/world/waterways';
import { LAND_SIGHT, OFFSHORE_LIMIT, offshore, openOcean, seaCourse } from '../../shared/sim/offshore';
import { REGIONS, DEFAULT_REGION } from '../../shared/regions';
import { setDaysPerMonth } from '../../shared/calendar';
import { formatGameDayTime, formatHudDateTime } from '../../shared/gameTime';
import { setSeason, setAwakened } from './season';
import { freezes } from '../../shared/world/weather';
import type { StaticWorld } from '../../shared/world/collision';
import { groundOf, isWayStrip } from '../../shared/world/levels';
import { heightAt } from '../../shared/world/ways';
import type { RailwayView } from '../render/railway';
import { buildCityScene, type CityScene } from '../render/cityScene';
import { joinScreen, tableScreen, type TableSend } from '../hud/cardTable';
import { barSeen } from '../hud/barAway';
import { TableRoom } from '../hud/tableRoom';
import { autoAct } from '../hud/pokerTable';
import { knownVenues } from '../hud/cardMarks';
import { type CardVenue, cardVenues, type TableSpot } from '../../shared/world/tables';
import { Radio } from '../audio/radio';
import { Snotify } from '../audio/snotify';
import { SnotifyApp } from '../hud/snotify';
import { Soundtrack } from '../audio/soundtrack';
import { Sound } from '../audio/sound';
import { Hud } from '../hud/hud';
import { openMenu } from '../hud/menu';
import { uiSound } from '../front/uiSound';
import { CashPops, pickupAmount } from '../hud/cashPop';
import { dealerShop } from '../hud/dealerShop';
import { mechanicShop } from '../hud/mechanicShop';
import { gunShop } from '../hud/gunShop';
import { Showroom } from '../hud/showroom';
import { Gunsmith } from '../hud/gunsmith';
import { inPitBox } from '../../shared/world/circuit';
import { verbOf } from '../../shared/verbs';
import { PlayerMarkers } from '../hud/playerMarkers';
import { GRAVE_COLOR } from '../hud/graveIcon';
import { burstHydrants } from './hydrants';
import { KidCries } from './kidCries';
import { ObjectiveBadge } from '../hud/objectiveBadge';
import { cameraFacing, Compass } from '../hud/compass';
import { type CompassMark, compassMarks, compassPins } from '../hud/compassMarks';
import type { PlacePin } from '../hud/placePins';
import { Phone } from '../hud/phone';
import { InventoryScreen } from '../hud/inventory/screen';
import { DevConsole } from '../hud/devConsole';
import { digitWeapon } from '../hud/inventory/view';
import { Talk } from '../hud/talk';
import { StoryView } from '../story/storyView';
import { Crosshair, zoomFloor } from '../hud/crosshair';
import { gunStats } from '../../shared/weaponParts';
import { PaintGarage } from '../hud/paintGarage';
import { cleanVoice, itemIndex, RADIO, RULES, SERVICES, TABLES, VEHICLES, WEAPONS, ZONES } from '../../shared/packs';
import { solidBoxes } from '../../shared/placing';
import { PlacedView } from '../render/placedView';
import { FrameQueue } from '../render/frameQueue';
import { warmShaders } from '../render/shaderWarm';
import { gearItems } from '../hud/inventory/view';
import { Builder } from './build';
import { flies, floats } from '../../shared/sim/kinds';
import { eyeClear, obstacleLead, propagateVehicleKicks, vehicleObstacles } from './obstacles';
import { MAP_H, MAP_W, type Place } from '../../shared/world/cityTypes';
import { BigMap } from '../hud/bigMap';
import { Minimap } from '../hud/minimap';
import type { Pt } from './route';
import { JobRoute, type Mark, Waypoint } from './waypoint';
import { MenuModal } from '../hud/menuModal';
import type { Connection } from '../net/connection';
import { NetStats } from '../net/netStats';
import { EntityStore, ownSeat } from '../net/entities';
import { ChaseCamera } from '../render/camera';
import { cullDetail } from '../render/detailReach';
import { starLimit } from '../render/starMap';
import { updateSeason,restartSeason } from '../render/seasonLook';
import { SeasonalParticles } from '../render/seasonalParticles';
import { RoadSnowMap } from '../render/roadSnowMap';
import { Effects } from '../render/effects';
import type { Ground } from '../render/ground';
import { ListingPhotos } from '../render/listingPhotos';
import type { Tumbleweeds } from '../render/tumbleweeds';
import type { Gulls } from '../render/gulls';
import type { Stage } from '../render/scene';
import type { StreetProps } from '../render/streetProps';
import type { MunicipalSignsView } from '../render/municipalSigns';
import type { StreetPropsView } from '../render/breakables';
import type { FixturesView } from '../render/fixtures';
import type { Storefronts } from '../render/storefronts';
import type { GasStations } from '../render/gasStations';
import type { HolidayView } from '../render/holidayView';
import { Telescope } from './telescope';
import { HockeyView } from '../render/hockeyView';
import type { RinkView } from '../render/rinkView';
import type { Interiors } from '../render/interiors';
import type { Water } from '../render/water';
import type { JetBridges } from '../render/airportView';
import { type OwnState, type PlayerTag, WorldView } from '../render/worldView';
import { downedInReach, type Patient, revivePrompt } from '../hud/revivePrompt';
import { radarFacing } from './radarSettings';
import { drawShot, routeFx } from './fxRouter';
import { ShotLag } from './shotLag';
import { ThrowAim } from './throwAim';
import { righting } from './righting';
import { eyeDip, moves } from './moves';
import { CombatDebug } from '../render/combatDebug';
import { blendPose } from '../../shared/sim/combatPose';
import { FreeAim } from './freeAim';
import { Inspect } from './inspect';
import { OwnRecoil } from './ownRecoil';
import { PerformancePanel } from '../hud/performancePanel';
import { OnFire } from '../hud/onFire';
import { makeAimAssist } from './aimAssist';
import { Steering } from './steering';
import { Input } from './input';
import { atYard } from '../../shared/commercial';
import { FleetPanel } from '../hud/commercial';
import { depthAt, SWIM_DEPTH } from '../../shared/world/bathymetry';
import { ROD_SLOTS } from '../../shared/gearGrid';
import { railDistance, RODS } from '../../shared/fishing';
import { ShipPanel } from '../hud/ship';
import { port, voyagePrompt } from '../../shared/voyage';
import { WarehousePanel } from '../hud/warehouse';
import { LineView } from '../render/warehouse';
import { FieldPanel } from '../hud/cultivation';
import { fieldAt } from '../../shared/cultivation';
import { FishingPanel } from '../hud/fishing';
import { flightMenu } from '../hud/flightDesk';
import { atDesk, trainerPhase } from '../../shared/sim/trainer';
import { keyName } from './controls';
import { padButtonName } from './gamepad';
import { TouchControls, vehicleNear } from './touch';
import { lawUnits, nearestSiren, nearestVendor, ownEngine, signalGlows, trafficEngines } from './ambient';
import { Ambience } from '../audio/ambience';
import { VendorMusic } from '../audio/vendorMusic';
import { jukeboxTune, VenueMusic, type VenueTune, venueAt, venueStation } from '../audio/venueMusic';
import { jukeboxIn, jukeboxOf, setJukebox } from './jukeboxState';
import type { Interior } from '../../shared/world/interiors';
import { jukeboxScreen } from '../hud/jukeboxScreen';
import { kenoScreen } from '../hud/kenoScreen';
import { setKeno } from './kenoState';
import { arcadeScreen } from '../hud/arcadeScreen';
import { stopCabinet } from '../arcade/screen';
import { arcadeInput, setArcadeBoard, setArcadeOpen, setArcadePlay } from './arcadeState';
import { zooOffice } from '../hud/zooOffice';
import { rinkHut } from '../hud/rinkHut';
import { rinkTune } from '../audio/rinkMusic';
import { setZoo, standBoxes } from './zooState';
import { syncMarket } from './marketState';
import { LivestockView } from '../render/livestock';
import { setOwned } from './ownedState';
import { setTackRoom } from './tackState';
import { worksSteam } from '../render/worksSteam';
import { CampFires, updateShelters } from '../render/campView';
import { CandleLights } from '../render/candles';
import { ChoirSongs } from '../audio/choirSong';
import { FaceTalk } from './faceTalk';
import { MeetCard } from '../hud/meetCard';
import { hearingRows } from '../hud/hearingRows';
import { paroleNotice } from '../../shared/parole';
import { courtNotice } from '../../shared/hearing';
import { JailCard } from '../hud/chargeSheet';
import { finesDue } from '../../shared/fines';
import { setBailSend, setInside } from '../hud/bailRows';
import { currentRace, setRace, setRaceSend } from '../hud/raceRows';
import { RaceHud } from '../hud/raceHud';
import { pylonOrder } from '../render/speedwayView';
import { checkedOutCard } from '../hud/checkedOut';
import { holdExit } from '../lobby/checkOutExit';
import { SeatPrompt } from './seats';
import { SeatView } from '../render/seatView';
import { FpWeapon, type FpState } from '../render/fpWeapon';
import { seatLook, type ViewMode, viewSpot } from './viewMode';
import { CHASE_ZOOM, TOP_ZOOM } from './cameraZoom';
import { nextAllowedView, pickView } from './viewChoice';
import { headroom, onRoomFloor } from './headroom';
import { StairEye } from './stairEye';
import { DoorLeaves } from '../render/doorLeaves';
import { cabinBox } from './carEye';
import { SnowballView } from '../render/snowballs';
import { CornView } from '../render/cornEvent';
import { Fireworks } from '../render/fireworks';
import { atEyeLevel } from '../render/eyeLevel';
import { WeatherView } from '../render/weather';
import { WeatherSound } from '../audio/weatherSound';
import { Color } from 'three';
import { WORLD } from '../../shared/world/worldSpec';
import { Interact } from './interact';
import { type Blip, Jobs } from './jobs';
import { BLIP_KIND, FIRM_GLYPH } from '../hud/placePins';
import { Predictor } from './predict';
import { hookPropHits } from './propHits';
import { hookHedges } from './hedgeHits';
import type { HedgeView } from '../render/hedgeView';
import { QualityGovernor } from './quality';
import { playerFade } from '../render/playerFade';
import { CoverView } from './coverView';
import { CoverHint } from '../hud/coverHint';
import { eyeKick } from '../render/eyeKick';
import { CombatFeel } from './combatFeel';

const STEP = 1 / TICK_HZ;
/** Kneeling over someone you're getting up, your eyes are this much lower (m). */
const KNEEL_DROP = 0.6;
/** Your called car's waypoint on the map as it drives up. */
const CAR_COLOR = '#4fc3ff';
/** Your delivery order's robot on the map as it comes: a cool green, well apart from the job's yellow
 *  (its route in dots, not dashes, as well). */
const ORDER_COLOR = '#39e07a';
/** Closer than this (m), how far to go is as the crow flies, not by road. */
const CROW_M = 150;
/** The keys the open phone takes on foot, game keys or not (hud/phone.ts onKey). */
const PHONE_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Backspace']);
/** The buttons that still work with the city map open; the rest are the game's, and wait. */
const OVER_MAP = new Set(['map', 'menu', 'inventory', 'chat', 'lookEnd', 'scoreOn', 'scoreOff', 'songPrev', 'songNext']);

export class Game {
  private border=new BorderPrompt();
  private oceanX=0;
  private oceanY=0;
  private map: CityMap;
  private stage: Stage;
  private frames: FrameQueue;
  private deferredTime = 0;
  private impacts = new PedestrianPreview();
  private store = new EntityStore();
  private cam: ChaseCamera;
  private ground: Ground;
  private tumbleweeds: Tumbleweeds;
  private gulls: Gulls;
  private view: WorldView;
  private fx: Effects;
  private foliageFx: SeasonalParticles;
  private livestock: LivestockView;
  private campFires: CampFires;
  /** The caroling kids' candles (render/candles.ts), and the song they're singing at a door (audio/choirSong.ts). */
  private candles: CandleLights;
  private choirSongs = new ChoirSongs(new URLSearchParams(location.search).has('mute'));
  private choirNow: ChoirSong | null = null;
  private input: Input;
  private touch: TouchControls;
  private touchLabel: string | null = null;
  private predict: Predictor;
  private hud = new Hud();
  private keyboardMode: KeyboardMode;
  private onFire = new OnFire(this.hud.root);
  private inspect: Inspect;
  private performancePanel = new PerformancePanel(this.hud.root);
  private net = new NetStats();
  private radar: Minimap;
  /** How far to your waypoint and your job's objective (m, by road where there's a route). */
  private heading: { waypoint: number | null; job: number | null } = { waypoint: null, job: null };
  /** Whether this game is public, and whether you're its host (server gameDirectory.ts). */
  private privacy: { public: boolean; host: boolean } | null = null;
  /** Cheats have been used in this game (server systems/cheats.ts: the Online page says so). */
  private cheatsUsed = false;
  /** The game's server settings (shared/roomSettings.ts), as the room last said. */
  private settings: import('../../shared/roomSettings').RoomSettings | null = null;
  /** The pause, controls and place menus (hud/menuModal.ts), in the bar games' box: the game's
   *  controls are off while one's up. */
  private pane = new MenuModal({
    capturing: () => !!this.input.capture || !!this.input.pad.capture,
    opened: () => { this.input.enabled = false; this.input.release(); },
    closed: () => { this.input.enabled = true; },
  });
  private garage = new PaintGarage();
  private shop = new Showroom();
  private smith = new Gunsmith();
  private offscreen: PlayerMarkers;
  private objectiveBadge: ObjectiveBadge;
  /** The compass bar (hud/compass.ts), its markers as of the last HUD pass, and the city's places. */
  private compass: Compass;
  private compassMarks: CompassMark[] = [];
  private compassPins: PlacePin[];
  private phone: Phone;
  private talk: Talk;
  /** Story missions: markers, panels, scenes (client/story). */
  private story: StoryView;
  private faceTalk: FaceTalk;
  /** Who you're talking to: their card beside them (hud/meetCard.ts). */
  private meetCard: MeetCard;
  /** Doing time: the booking slip, and the charge sheet at your cell (hud/chargeSheet.ts). */
  private jailCard: JailCard;
  /** In a race at a speedway: your place, lap and times (hud/raceHud.ts). */
  private raceHud: RaceHud;
  /** The second an open menu was last refreshed (its countdowns). */
  private menuSec = 0;
  private seats: SeatPrompt;
  private seatView: SeatView;
  /** What you hold, in view in first person on foot (render/fpWeapon.ts). */
  private waterArms=new WaterArms();
  private diveView=new DiveView();
  private fpWeapon = new FpWeapon();
  /** \ or L3 steps through the views: top-down, first person, chase (game/viewMode.ts). */
  private viewMode: ViewMode = pickView(null);
  private snowballs: SnowballView;
  private corn: CornView;
  private fireworks: Fireworks;
  private weather: WeatherView;
  private weatherSound = new WeatherSound();
  /** A desert's fog is blown dust (WorldSpec.climate.fog). */
  private dust = WORLD.climate?.fog ? new Color(WORLD.climate.fog) : null;
  /** How wet the ground is, following the rain (render/ground.ts setWet). */
  private wet = 0;
  /** Each street's snow for the shaders (render/roadSnowMap.ts). */
  private roadSnow: RoadSnowMap;
  private crosshair: Crosshair;
  private coverHint: CoverHint;
  /** Hits landing and taken, the spread and the reload ring (game/combatFeel.ts); what you hold. */
  private feel: CombatFeel;
  /** Others' shots, drawn when the world's drawn at the moment they fired (game/shotLag.ts). */
  private shotLag = new ShotLag();
  private armed = { weapon: false, gun: false };
  private gas: GasStations;
  private holiday: HolidayView;
  private telescope: Telescope;
  private hockey: HockeyView;
  private shootingPuck = false;
  private rinks: RinkView;
  private interiors: Interiors;
  /** The client's collision world (prediction); vault gates and doors mirror the server's. */
  private statics: StaticWorld;
  /** The doors round you, swinging (render/doorLeaves.ts); your eyes up and down stairs. */
  private doorLeaves!: DoorLeaves;
  private stairEye = new StairEye();
  /** Kneeling over someone you're getting up (0..1): your eyes this share of KNEEL_DROP lower. */
  private kneel = 0;
  private cover = new CoverView();
  private interact: Interact;
  private jobs: Jobs;
  private sound = new Sound();
  /** The nearest ice cream van's music (audio/vendorMusic.ts). */
  private vendorMusic = new VendorMusic(this.sound);
  private radio = new Radio(new URLSearchParams(location.search).has('mute'));
  /** The phone's music app (audio/snotify.ts, hud/snotify.ts). */
  private snotify = new Snotify(new URLSearchParams(location.search).has('mute'));
  private soundtrack = new Soundtrack(new URLSearchParams(location.search).has('mute'));
  /** A strip club's or bar's sound system while you're in one (audio/venueMusic.ts); the soundtrack stands down. */
  private venueMusic = new VenueMusic(new URLSearchParams(location.search).has('mute'));
  private venueStation: VenueTune | null = null;
  /** Background sound on foot: the zones round you, water, people, height (audio/ambience.ts). */
  private ambience: Ambience;
  private you: YouState | null = null;
  private loadingScreen = document.getElementById('loading');
  private prepareDriver?: () => void;
  private controlsStarted = false;

  // On a slow first frame, spend one already-due simulation step on the
  // keyboard event. The next frame counts only the remaining time.
  private firstKey = (event: KeyboardEvent) => {
    if (!this.running || !this.input.enabled || event.repeat || !this.you) return;
    if (!this.input.axis('footDown', 'footUp') && !this.input.axis('footLeft', 'footRight') &&
        !this.input.axis('brake', 'gas') && !this.input.axis('steerLeft', 'steerRight')) return;
    window.removeEventListener('keydown', this.firstKey);
    const now = performance.now();
    const elapsed = Math.min(0.1, (now - this.last) / 1000);
    if (this.acc + elapsed < STEP) return;
    this.last = now;
    this.acc += elapsed - STEP;
    this.tick(this.ownState(1));
  };
  private players: PlayerInfo[] = [];
  /** A downed player you're standing over: the action key held gets them up (hud/revivePrompt.ts). */
  private downNear: Patient | null = null;
  private owners = new Map<number, string>();
  private fleet = new FleetPanel(this.pane,msg=>this.conn.send(msg),()=>this.input.pressEnter());
  private fishing = new FishingPanel(this.pane, msg => this.conn.send(msg),()=>this.fleet.open(),s=>this.hud.notify(s,'info'),()=>this.phone.refreshReel());
  private warehouse = new WarehousePanel(this.pane, msg => this.conn.send(msg));
  private lineView: LineView;
  private shipPanel = new ShipPanel(this.pane, m => this.conn.send(m), () => this.gameMinutes);
  private byPier = false;
  private byLine = false;
  private fields = new FieldPanel(this.pane, msg => this.conn.send(msg), p => this.bigMap.onWaypoint(p), () => this.gameDay);
  private fieldSite?: ReturnType<typeof fieldAt>;
  private fishAction?: string;
  private boatCastOffset=0;
  private rodBites=new Map<number,boolean>();
  private fishingBoat(){
    const y=this.you;
    return !!y?.vid && VEHICLES[y.vt]?.movement==='boat' && (y.mode===Mode.Driver||y.mode===Mode.Passenger);
  }
  private profile: Profile = { garage: [], owned: [] };
  /** Your inventory as the server last sent it (server game/items), and its screen (hud/inventory). */
  private bag: GearView | null = null;
  private placed!: PlacedView;
  private builder!: Builder;
  private inventory!: InventoryScreen;
  private gameMinutes = 720;
  private flyover?: import('../../shared/protocol').FlyoverMark;
  private salvage?: import('../../shared/protocol').SalvageMark;
  private gameDay = 0;
  /** The date's day (shared/calendar.ts: the game day plus the `month` cheat's shift). */
  private calendarDay = 0;
  private seq = 0;
  private hitFrame = 0;
  private acc = 0;
  private last = performance.now();
  private running = true;
  private bigMap: BigMap;
  private waypoint: Waypoint;
  private jobRoute: JobRoute;
  private chatting = false;
  private console!: DevConsole;

  /** `built`: the city the front end already built behind its menus (render/cityScene.ts), taken
   *  over if it's this game's. */
  static async city(seed: number, built?: CityScene, suburbanLayout: 1 | 2 = 2, landscape?: Landscape): Promise<CityScene> {
    setAwakened(false);
    const canvas = document.getElementById('view') as HTMLCanvasElement;
    if (built && (built.seed !== seed || !sameLandscape(built.city.landscape,landscape) || (built.city.suburbanLayout ?? 2) !== suburbanLayout)) { built.ground.far?.stopWorker(); built.stage.dispose(); built = undefined; }
    return built ?? buildCityScene(seed, canvas, suburbanLayout, landscape);
  }

  constructor(private conn: Connection, private myId: number, private code: string, private onLeave: () => void, cs: CityScene) {
    const canvas = cs.stage.renderer.domElement;
    conn.report = () => this.net.report(conn.rtt, this.store.delay);
    cs.stage.resize(); // back to the game's lens
    const city = cs.city;
    this.map = cs.map;
    this.ambience = new Ambience(this.map);
    const statics = this.statics = cs.statics;
    this.stage = cs.stage;
    this.frames = new FrameQueue(this.stage.renderer.getContext());
    this.stage.renderer.info.autoReset = false; // Count all passes in one gameplay frame.
    this.cam = new ChaseCamera(this.stage.camera);
    this.seatView = new SeatView(this.stage.camera, this.stage.scene);
    this.seatView.lean = this.cover;
    this.seatView.blocker = (x0, y0, x1, y1, z) => statics.raycast(x0, y0, x1, y1, z)?.t ?? null;
    this.seatView.pushOut = (p, z) => eyeClear(this.store, statics, p, z);
    this.ground = cs.ground;
    this.roadSnow = new RoadSnowMap(this.map);
    this.tumbleweeds = cs.tumbleweeds;
    this.gulls = cs.gulls;
    const meshes = cs.meshes;
    this.fx = new Effects(this.stage.scene, this.stage.flash);
    this.foliageFx = new SeasonalParticles(this.stage.scene, city);
    this.lineView = new LineView(this.stage.scene, city);
    this.livestock = new LivestockView(this.stage.scene, city);
    this.campFires = new CampFires(this.stage.scene, city);
    this.candles = new CandleLights(this.stage.scene);
    this.railway = cs.railway;
    this.water = cs.water;
    this.jetBridges = cs.jetBridges;
    this.view = new WorldView(this.stage.scene, this.fx, meshes.lamps, meshes.shells, this.railway.fade, this.water.fade,this.map);
    this.view.roofUnder = (x, y) => statics.floorAt(x, y);
    this.view.onAir = () => { const id = this.radio.onAirStation; return id ? RADIO.find((r) => r.id === id)?.name ?? null : null; };
    this.input = new Input(canvas);
    this.keyboardMode = new KeyboardMode(this.input, () => this.running && !!this.you);
    // The prompt's key: the controller's action button if that's what was used last, else its key.
    this.hud.actionKey = () => (this.input.pad.active ? padButtonName(this.input.pad.buttonFor('action')) : keyName(this.input.bindings.keys('action')[0] ?? 'KeyE'));
    this.input.setFirstPerson(this.viewMode !== 'top');
    // The controller's aim help at eye level looks for people the way the auto-aim does (game/padAim.ts).
    this.input.findTarget = (yaw, cone) => {
      const own = this.you ? this.ownState(1) : null;
      return own ? this.autoAim(own.x, own.y, yaw, cone) : null;
    };
    this.input.onInspect = (x, y) => {
      // Only from above (at eye level a click fires): the spot under the reticle, zoomed or not.
      if (!this.running || !this.you) return;
      const screenX = this.input.anchorX + (x - this.input.anchorX) / this.cam.scope;
      const screenY = this.input.anchorY + (y - this.input.anchorY) / this.cam.scope;
      this.inspect.pick(this.view.inspectAt(this.stage.camera, screenX, screenY));
    };
    // On foot the action waits to see if it's a tap (it acts) or a hold (a look: the 'look' case),
    // unless something wants it held (getting a downed player up) or it's working a menu or build mode.
    this.input.holdLooks = () => {
      const you = this.you;
      return !!you && you.mode === Mode.Foot && !you.down && !this.downNear && !this.builder.active && !this.pane.isOpen;
    };
    this.predict = new Predictor(statics, this.map);
    this.predict.clock = () => this.last;
    this.predict.contacts = new VehicleImpacts(this.store,statics,id=>this.view.rideOf(id),(x,y)=>{
      this.fx.spark(x,y);
      this.sound.play('crash',x,y);
    },id=>!this.settings?.friendlyFire && this.players.some(p=>p.vid===id && p.id!==this.myId));
    this.throwAim = new ThrowAim(this.stage.scene, statics, this.store);
    this.freeAim = new FreeAim(statics, this.store);
    this.combatDebug = new CombatDebug(this.stage.scene, statics, this.store);
    this.furniture = meshes.furniture;
    this.municipal = meshes.municipal;
    this.fixtures = meshes.fixtures;
    this.predict.furniture = meshes.furniture; // your car knocks street props over at once
    hookPropHits(meshes.furniture, this.predict, this.sound, () => (this.you?.vid ? this.view.rideOf(this.you.vid) : undefined));
    // Yard hedges (render/hedgeView.ts): your car breaks through at once, and everyone hears it.
    this.hedges = meshes.hedges;
    this.hedges.attach(this.fx.alpha, statics.hedges);
    this.predict.hedges = this.hedges;
    this.courts = meshes.courts;
    this.fences = meshes.fences;
    this.fences.attach(statics.fences, this.fx.alpha);
    this.predict.onFence = hit => this.fences.predict(hit);
    hookHedges(this.hedges, this.sound, () => (this.you?.vid ? this.view.rideOf(this.you.vid) : undefined));
    this.radar = new Minimap(this.map);
    this.jobs = new Jobs(this.stage.scene, this.hud.root, city);
    this.jobs.myId = myId;
    this.offscreen = new PlayerMarkers(this.hud.root);
    this.objectiveBadge = new ObjectiveBadge(this.hud.root);
    this.compass = new Compass(this.hud.root);
    this.compassPins = compassPins(city);
    this.phone = new Phone(this.hud.root);
    this.phone.reel=this.fishing.app;
    this.phone.reel.equipRod=u=>this.conn.send({t:'item',op:'equip',u});
    this.phone.reel.log.holderLabel=slot=>{
      const action=ROD_SLOTS[slot],item=this.bag?.slots[action],bite=this.rodBites.get(slot);
      const key=keyName(this.input.bindings.keys(action)[0]??'');
      const status=bite?'Bite!':bite===false?'Waiting':item?'Stored':'Empty';
      return [key,status,RODS.find(r=>r.id===item?.id)?.name].filter(Boolean).join(' · ');
    };
    this.phone.reel.log.useHolder=slot=>{
      this.phone.close();
      this.conn.send({t:'fish',op:'holder',slot});
    };
    this.input.rodWheel=(dy,speed)=>this.fishing.reel?.adjust(dy,speed);
    this.talk = new Talk(this.hud.root, this.sound);
    this.faceTalk = new FaceTalk(this.store, this.talk);
    this.inspect = new Inspect(this.store, (m) => this.conn.send(m));
    this.meetCard = new MeetCard(this.hud.root, (id) => this.talk.locate(id));
    this.jailCard = new JailCard(this.hud.root.querySelector('.hud-tr')!, city);
    this.jailCard.onSheetChange = () => this.pane.refresh();
    this.jailCard.onBreakout = (tile, revision) => conn.send({ t: 'breakout', tile, revision });
    this.jailCard.onCheckOut = () => conn.send({ t: 'checkOut' });
    setBailSend((who, bond, place) => conn.send({ t: 'bail', who, bond, ...(place !== undefined ? { place } : {}) }), () => this.myId);
    setRaceSend((id, place) => conn.send({ t: 'buy', kind: 'race', id, place }), () => this.myId, () => city);
    this.raceHud = new RaceHud(this.hud.root, () => this.myId, (r) => city.circuits?.[r.site]?.courses[r.course]?.name ?? '');
    this.story = new StoryView(this.stage.scene, this.hud.root, this.talk, (m) => conn.send(m), (id) => {
      const e = this.store.all.get(id);
      return e ? { x: e.x, y: e.y } : null;
    });
    this.seats = new SeatPrompt(city, this.store);
    this.weather = new WeatherView(this.stage.scene);
    this.snowballs = new SnowballView(this.stage.scene);
    this.corn = new CornView(this.stage.scene);
    this.fireworks = new Fireworks(this.stage.scene, port(city), code);
    this.crosshair = new Crosshair(this.hud.root);
    this.coverHint = new CoverHint(this.hud.root);
    this.feel = new CombatFeel(this.hud.root, this.store, this.sound, this.crosshair);
    this.feel.flinch = (pid, x, y) => this.view.flinch(pid, x, y);
    // A call on your cell: the handset shows who's on the line while they talk.
    this.talk.onLine = (who, via) => { if (via === 'cell') this.phone.line(who); };
    this.phone.send = (msg) => conn.send(msg);
    this.phone.inReach = id => {
      const a = this.talk.locate(id), b = this.ownState(1);
      return !!a && !!b && Math.hypot(a.x - b.x, a.y - b.y) <= 3.25;
    };
    // On foot the open phone takes the arrows, Enter and Backspace (to move, choose and go back) even
    // where they're the game's keys; in a vehicle they stay the game's. The mouse is let go for it.
    this.phone.gameKey = (code) => (this.input.inVehicle || !PHONE_KEYS.has(code)) && this.input.bindings.actionsFor(code).length > 0;
    // (The city map lets the mouse go too, in a vehicle or not: below, once it's made.)
    this.input.wantsCursor = () => this.phone.isOpen && (!this.input.inVehicle || this.fishingBoat());
    // The wheel zooms the chase view and the top view (game/cameraZoom.ts), but while the phone's
    // open it scrolls that.
    this.input.viewZoom = () => (this.viewMode === 'chase' ? CHASE_ZOOM : this.viewMode === 'top' ? TOP_ZOOM : null);
    this.input.phoneWheel = (dy) => this.phone.wheel(dy);
    this.phone.ring = () => this.sound.tune('ringtone');
    this.phone.textTone = () => this.sound.tune('text');
    this.phone.onText = (from) => this.hud.notify(`New message from ${from}`, 'info');
    this.phone.playVoicemail = (parts) => this.talk.play({ t: 'talk', via: 'cell', parts });
    this.phone.hangUp = () => this.talk.hangUp();
    // Snotify: on the phone, and in the car when its radio is on the phone (your liked songs, or
    // everything, shuffled, if nothing's queued).
    const music = this.phone.snotify = new SnotifyApp(this.snotify);
    this.snotify.onChange = (s) => { this.phone.refresh(); if (s) this.radio.phoneSong(s.title, s.artist); };
    this.radio.onPick = (station) => conn.send({ t: 'radio', station, unlessTuned: true });
    this.radio.onRetune = (station) => conn.send({ t: 'radio', station });
    this.radio.onPhone = (on) => { if (on) this.snotify.resume(music.lib.liked(this.snotify.songs)); else this.snotify.pause(); };
    // Snotify's Stations play live, like the car radio: in a car it retunes (for everybody in it).
    music.live = {
      station: () => this.radio.onAirStation,
      now: () => this.radio.onAirNow,
      listen: (id) => {
        if (id !== null) this.snotify.pause();
        const station = this.radio.listen(id);
        if (station !== null) conn.send({ t: 'radio', station });
      },
    };
    // Previous / Next weapon skip songs whenever Snotify is what's playing (not over a station).
    this.input.skipsSongs = () => this.radio.onPhoneSlot || this.snotify.playing;
    this.interact = new Interact(city, this.pane, () => this.gameMinutes, () => this.gameDay, this.phone.orders);
    this.hud.onChat = (text) => conn.send({ t: 'chat', text });
    this.telescope = new Telescope(this.stage, this.input, m => conn.send(m));
    this.input.onUi = (a) => this.ui(a);
    // The inventory (hud/inventory): the game's keys are its own while it's open; 1-5 are its gun slots.
    this.inventory = new InventoryScreen({
      send: (m) => conn.send(m), isToggleKey: (code) => this.input.bindings.keys('inventory').includes(code),
      opened: () => { this.input.enabled = false; this.input.release(); }, closed: () => { this.input.enabled = true; },
      setOptic: u => conn.send({ t: 'optic', op: 'set', u }),
      recoverOptic: () => {
        const stand = this.telescope.mine;
        return stand && (() => conn.send({ t: 'optic', op: 'pack', id: stand.id }));
      },
      place: (i) => this.builder.start(i),
      modify: (u) => this.openSmith('Your workbench', u),
    });
    // The ` console (hud/devConsole.ts): the game's keys are its own while it's open.
    this.console = new DevConsole(this.hud.root, {
      send: (line, words) => conn.send({ t: 'console', line, ...(words ? { words } : {}) }),
      opened: () => { this.input.enabled = false; this.input.release(); }, closed: () => { this.input.enabled = true; },
    });
    this.phone.openBag = () => this.ui('inventory');
    this.phone.garage = () => this.profile.garage;
    this.phone.coverOf = () => this.profile.cover;
    this.input.digitWish = (d) => digitWeapon(this.bag, this.you?.w ?? [], d);
    this.hud.hotbar.onPick = (d) => this.input.pickSlot(d);
    // Touch play on phones and tablets (game/touch.ts): thumbs on the screen, no pad drawn.
    this.input.touch = this.touch = new TouchControls(canvas, this.hud.root, {
      inVehicle: () => this.you?.mode === Mode.Driver || this.you?.mode === Mode.Passenger,
      actionLabel: () => this.touchLabel, overlay: () => this.bigMap.isOpen,
      action: () => this.ui('action'), map: () => this.ui('map'), menu: () => this.ui(this.bigMap.isOpen ? 'map' : 'menu'),
      nextWeapon: () => this.input.nextWeapon(), tapFire: () => this.input.tap('fire'),
      phone: RULES.cellPhone ? () => this.ui('phone') : null, phoneUnread: () => this.phone.unread,
      chat: () => this.openChat(true),
      looking: () => this.viewMode !== 'top', look: (dx, dy) => this.input.touchLook(dx, dy), switchView: () => this.ui('view'),
      splitDrive: () => this.viewMode === 'chase' && this.you?.mode === Mode.Driver,
    });
    // The pad drives whichever overlay is up: the paint shop, the map (B closes it) or a menu.
    this.input.onNav = (c) => {
      if (this.inventory.isOpen) this.inventory.nav(c);
      else if (this.garage.isOpen) this.garage.nav(c);
      else if (this.shop.isOpen) this.shop.nav(c);
      else if (this.smith.isOpen) this.smith.nav(c);
      else if (this.tables.isOpen) this.tables.nav(c);
      else if (this.phone.capturing || this.phone.ringingNow) this.phone.nav(c);
      else if (!this.bigMap.isOpen) this.pane.nav(c);
      else if (c === 'back') this.bigMap.close();
      else this.bigMap.nav(c);
    };
    this.bigMap = new BigMap(this.hud.bigmap, this.hud.bigmapCanvas, this.map, () => this.conn.send({t:'mapStats'}));
    // The city map open: the mouse is let go and shows, to drag, zoom and click the map, and the
    // game's controls stop (you stand, a car rolls on with no gas) until it closes.
    const phoneCursor = this.input.wantsCursor;
    this.input.wantsCursor = () => this.bigMap.isOpen || phoneCursor();
    this.input.paused = () => this.bigMap.isOpen;
    this.waypoint = new Waypoint(city);
    this.jobRoute = new JobRoute(city);
    // Your waypoint goes to the server too: whoever rides with you sees it, in your color.
    this.bigMap.onWaypoint = (p) => {
      const o = this.ownState(1);
      if (!this.waypoint.set(p, o)) return false;
      conn.send({ t: 'waypoint', at: p ? [p.x, p.y] : null });
      return true;
    };
    // Another player picked on the map: the waypoint follows them till it's cleared.
    this.bigMap.onFollow = (p) => {
      const at = this.playerSpot(p);
      if (!this.waypoint.follow(p, at, this.ownState(1))) return;
      conn.send({ t: 'waypoint', at: [at.x, at.y] });
      this.hud.notify(`Your waypoint follows ${p.name}`, 'info');
    };
    this.phone.sellow.mark = (x, y) => { if (this.bigMap.onWaypoint({ x, y })) this.hud.notify('Waypoint set: follow the route on your map', 'info'); };
    this.waypoint.onArrive = () => { this.hud.notify('Waypoint reached', 'info'); conn.send({ t: 'waypoint', at: null }); };
    // Browsers only reveal a controller after one of its buttons is pressed: say when one is seen.
    // Only standard gamepads count (sticks, throttles and headsets also report as gamepads).
    const padName = (g: Gamepad) => g.id.replace(/\s*\(.*$/, '') || 'gamepad';
    window.addEventListener('gamepadconnected', (e) => { if (e.gamepad.mapping === 'standard') this.hud.notify(`Controller connected: ${padName(e.gamepad)}`, 'info'); }, {signal:this.input.events.signal});
    window.addEventListener('gamepaddisconnected', (e) => { if (e.gamepad.mapping === 'standard') this.hud.notify('Controller disconnected', 'warn'); }, {signal:this.input.events.signal});
    conn.on((m) => this.onMessage(m));
    this.buildingUniforms = meshes.uniforms;
    // Sellow's listing photos, taken between frames (render/listingPhotos.ts).
    this.photos = new ListingPhotos(this.stage, this.ground, city, meshes.uniforms.uNight, () => this.view.crowd());
    this.photos.onReady = () => this.phone.refresh();
    this.phone.sellow.photo = (l) => this.photos.photo({ key: l.key, lot: l.lot, x: l.x, y: l.y, price: l.price });
    this.props = meshes.props;
    this.storefronts = cs.storefronts;
    this.gas = cs.gas;
    this.holiday = cs.holiday;
    this.hockey = new HockeyView(this.stage.scene, city);
    this.rinks = cs.rinks;
    this.interiors = cs.interiors;
    this.doorLeaves = new DoorLeaves(this.stage.scene, city, this.statics.doors, this.sound, this.interiors);
    // What's put down in rooms, and build mode (render/placedView.ts, game/build.ts).
    this.placed = new PlacedView(this.stage.scene);
    this.builder = new Builder(city, this.placed, {
      send: (m) => conn.send(m), pad: this.input.pad,
      uOf: (i) => gearItems(this.bag).find((g) => !g.gun && itemIndex(g.id) === i)?.u ?? -1,
    });
    this.view.stairUnder = (x, y) => this.statics.stairs.liftAt(x, y);
    this.quality = new QualityGovernor(this.stage);
  }

  async start(arrival?: ReturnType<Game['changeTown']>): Promise<void> {
    if(arrival){
      this.weather.arrive(arrival.sky);
      this.viewMode=pickView(this.settings,arrival.view);
      this.input.setFirstPerson(this.viewMode!=='top');
    }
    // The connection delivers its queued inventory in a microtask after construction.
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    if (this.you?.mode === Mode.Foot) this.hud.hotbar.prepareIcons();
    const passes = await warmShaders(this.stage.renderer, this.stage.scene, this.stage.camera, this.view.snowTracks);
    this.stage.preparePreset = passes.preparePreset;
    this.prepareDriver = passes.prepareDriver;
    requestAnimationFrame(() => this.frame());
  }

  private railway: RailwayView;
  private photos: ListingPhotos;
  private buildingUniforms: { uNight: { value: number } };
  /** The tables you're at, as the server shows them, by table (a seat held at a bar game while you
   *  play cards is two); the one the open table screen shows; friends whose number you have. */
  private tableViews = new Map<number, TableView>();
  private shownTable = -1;
  private friends = new Set<string>();
  /** Gangs whose back-room game you've been asked to; the card games on the maps. */
  private gangGames = new Set<string>();
  private cardMarks: CardVenue[] = [];
  private allVenues: CardVenue[] | null = null;
  private refreshCardMarks(): void {
    this.allVenues ??= cardVenues(this.map.city);
    this.cardMarks = knownVenues(this.allVenues, this.friends, this.gangGames);
  }

  /** What a venue's speakers play: its jukebox's song while one's on, else its radio. */
  private barTune(venue: Interior): VenueTune | null {
    const box = jukeboxIn(this.map.city, this.map.city.interiors.indexOf(venue));
    const now = box === null ? null : jukeboxOf(box).now;
    return box !== null && now ? jukeboxTune(box, now) : venueStation(this.map, venue);
  }

  /** You own the place a table stands in (a bar's owner runs its jukebox). */
  private ownsBarOf(spot: { interior?: number }): boolean {
    const it = spot.interior === undefined ? undefined : this.map.city.interiors[spot.interior];
    return !!it?.property && !!this.profile?.owned.includes(it.place.id);
  }

  /** A card or casino table's screen (hud/tableRoom.ts): sit down (or meet the friend whose game it
   *  is), then play. Leaving it gets you up from the table. */
  /** A zoo's office at the keepers' hut, in the bar games' box (hud/zooOffice.ts). */
  private openZooOffice(g: number): void {
    const place = this.map.city.services[this.map.city.grounds?.[g]?.place ?? -1];
    if (!place || !this.you || this.tables.isOpen) return;
    this.input.enabled = false;
    this.input.release();
    const send = (op: 'buy' | 'ticket' | 'collect', n?: number) => this.conn.send({ t: 'zoo', op, g, ...(n === undefined ? {} : { n }) });
    const sendPen = (op: 'animal' | 'habitat' | 'staff' | 'stand', p: number, s: string, n?: number) => this.conn.send({ t: 'zoo', op, g, p, s, ...(n === undefined ? {} : { n }) });
    this.tables.open({ screen: () => zooOffice(this.map.city, g, place.name, this.you!, send, sendPen), leave: () => {}, close: () => { this.input.enabled = true; } });
  }

  private openTable(id: number): void {
    const spot = this.map.city.tables[id];
    if (!spot || !this.you || this.tables.isOpen) return;
    // Every message names its table: a seat held at a bar game while you play cards, the server
    // tells the two apart by it (systems/barGames.ts wants()).
    const send: TableSend = (m) => this.conn.send({ t: 'table', table: id, ...m });
    this.input.enabled = false;
    this.input.release();
    this.tableSeated = false;
    this.shownTable = -1;
    // A jukebox: no seat, just its screen; pick songs and pay.
    if (TABLES[spot.spec].game === 'jukebox') {
      this.tables.open({ screen: (a) => jukeboxScreen(spot, this.you!, this.players.find((p) => p.id === this.myId)?.name ?? '', this.ownsBarOf(spot), send, a), leave: () => {}, close: () => { this.input.enabled = true; } });
      return;
    }
    // An arcade cabinet (or its board): no seat; a coin, and the game on its screen.
    if (TABLES[spot.spec].game === 'arcade') {
      this.tables.open({ screen: () => arcadeScreen(this.map.city, spot, this.you!, send, () => this.tables.refresh(), this.sound.out), leave: () => {}, close: () => { stopCabinet(); this.input.enabled = true; } });
      return;
    }
    // A keno screen: no seat either; fill in a ticket and buy it.
    if (TABLES[spot.spec].game === 'keno') {
      this.tables.open({ screen: (a) => kenoScreen(spot, this.you!, send, a), leave: () => {}, close: () => { this.input.enabled = true; } });
      return;
    }
    this.tables.open({
      // Seated at this table, or (a bar's pool table being busy) put on another in the same room.
      screen: (a) => {
        const v = this.viewAt(spot), at = v && this.map.city.tables[v.id];
        this.shownTable = v?.id ?? -1;
        return v && at ? tableScreen(at, v, this.you!, send, a) : joinScreen(spot, this.you!, (k) => this.friends.has(k), send);
      },
      leave: () => { if (this.viewAt(spot)) send({ op: 'leave' }); },
      close: () => { this.input.enabled = true; this.tableSeated = false; },
    });
  }
  /** Your view at this table, or (a bar's pool table being busy) at another of the same game in the
   *  same room, where you were put. */
  private viewAt(spot: TableSpot): TableView | undefined {
    const game = TABLES[spot.spec].game;
    return this.tableViews.get(spot.id) ?? [...this.tableViews.values()].find((v) => {
      const at = this.map.city.tables[v.id];
      return at && at.interior !== undefined && at.interior === spot.interior && TABLES[at.spec].game === game;
    });
  }
  private tables = new TableRoom();
  /** You've sat down at the open table (so its view going away means you were put out). */
  private tableSeated = false;
  private props: StreetProps;
  private municipal: MunicipalSignsView;
  private furniture: StreetPropsView;
  private courts: import('../render/garageCourt').GarageCourt[];
  private fences: import('../render/fenceView').FenceView;
  private hedges: HedgeView;
  private fixtures: FixturesView;
  private water: Water;
  private jetBridges: JetBridges;
  private storefronts: Storefronts;
  private quality: QualityGovernor;

  /** Signal lamps follow the server clock; they also cast a small colored glow. */

  /** The chat box: `now` (a tap) focuses it at once so a phone's keyboard comes up. */
  private openChat(now: boolean): void {
    if (this.chatting) return;
    this.chatting = true;
    this.input.enabled = false;
    this.input.release();
    this.hud.openChat(() => { this.chatting = false; this.input.enabled = true; }, now);
  }

  private ui(a: string): void {
    if (this.telescope?.active) {
      if (a === 'menu' || a === 'action') this.telescope.close();
      return;
    }
    if(a==='rod1'||a==='rod2'||a==='rod3'){
      if(this.input.enabled && !this.phone.isOpen && !this.input.navigating && !this.chatting)
        this.conn.send({t:'fish',op:'holder',slot:Number(a[3])-1});
      return;
    }
    if(this.fishing.reel?.fishing){
      if(a==='menu'){this.fishing.reel.cancel();return;}
      if(a==='action'||a==='view')return;
    }
    // The city map open: only what works over it (closing it, the menu, the bag, chat, the scores).
    if (this.bigMap.isOpen && !OVER_MAP.has(a)) return;
    switch (a) {
      case 'action':
        // One key for everything: a shop/property door (or the dealer lot) opens its menu,
        // otherwise get into the nearest car or out of this one.
        if (this.pane.isOpen) { this.pane.close(); break; }
        // Down: a tap does nothing; held, it's giving up (input.ts sends it held; systems/revive.ts).
        if (this.you?.down) break;
        if (this.downNear) break; // held, it's getting them up (input.ts sends it held)
        if (this.builder.active) { this.builder.place(); break; }
        if (this.telescope.near) { this.telescope.open(); break; }
        if (this.you?.workboat || this.fishAction==='Boatyard') { this.fleet.open(); break; }
        if (this.byPier || this.you?.voyage) {
          this.shipPanel.open();
          break;
        }
        if (this.byLine) { this.warehouse.open(); break; }
        if (this.fields.openDriver(this.map.city)) break;
        if (this.fieldSite) { this.fields.open(this.map.city, this.fieldSite); break; }
        if (this.fishAction==='Fish market' && this.you?.mode === Mode.Foot) { this.fishing.open(); break; }
        if (this.you) {
          const o = this.ownState(1);
          if (this.you.mode === Mode.Foot && o && atDesk(this.map.city,o.x,o.y)) {
            this.pane.open(() => flightMenu(this.you!,this.pane,() => this.input.pressEnter(),msg => {
              this.pane.close();
              this.conn.send(msg);
            }));
            break;
          }
          if (this.you.mode === Mode.Driver && VEHICLES[this.you.vt]?.movement === 'plane') {
            const job = this.you.flightJob;
            if (job) {
              this.pane.open(() => ({title:'Flight in progress',subtitle:'The plane keeps moving. Cancelling returns you to the desk without pay.',
                rows:[{name:'Continue flying',onClick:()=>this.pane.close()},
                  {name:'Cancel flight',onClick:()=>{ this.pane.close(); this.conn.send({t:'flight',op:'cancel',vid:job.vid}); }}]}));
            } else this.input.pressEnter();
            break;
          }
        }
        if (this.builder.pickUp && !this.interact.current) { this.conn.send({ t: 'place', op: 'take', id: this.builder.pickUp.id }); break; }
        const nearDoor = this.ownState(1);
        if (nearDoor && !nearDoor.vid && this.doorLeaves.barnPrompt(nearDoor.x, nearDoor.y,
            this.viewMode === 'top' ? nearDoor.angle : this.input.fpYaw)) {
          this.input.pressEnter();
          break;
        }
        // Seated: E makes it rain (or talks) if there's someone to, else gets you up. By a free seat it
        // sits you down rather than throwing bills from where you stand (client/game/seats.ts).
        if (this.seats.verb === 'stand' && !this.faceTalk.ped) { this.conn.send({ t: 'sit' }); break; }
        if (!this.interact.current && this.seats.verb === 'sit' && (!this.faceTalk.ped || this.faceTalk.rain)) { this.conn.send({ t: 'sit' }); break; }
        if (!this.interact.current && this.faceTalk.serves) { this.serveAt(this.faceTalk.serves); break; }
        if (!this.interact.current && this.faceTalk.ped) { this.conn.send({ t: this.faceTalk.rain ? 'rain' : 'talk', ped: this.faceTalk.ped }); break; }
        if (!this.interact.current) {
          // A locked door in front of you rattles; the server works any other (systems/doorways.ts).
          const o = this.ownState(1);
          if (o && !o.vid) this.doorLeaves.tryLocked(o.x, o.y, this.viewMode === 'top' ? o.angle : this.input.fpYaw);
          this.input.pressEnter();
          break;
        }
        if (!this.interact.current.property && verbOf(this.interact.current.place.verb)?.shop) { this.openShop(this.interact.current.place); break; } // shop counter (hud/showroom.ts)
        if (this.interact.current.place.verb === 'table') { this.openTable(this.interact.current.place.id); break; } // a card or casino table (hud/cardTable.ts)
        if (this.interact.current.place.verb === 'zooOffice') { this.openZooOffice(this.interact.current.place.id); break; } // hud/zooOffice.ts
        if (this.interact.current.place.verb === 'skateHut') { // a rink's skate hut (hud/rinkHut.ts)
          const hut = this.interact.current.place;
          if (this.you) this.interact.toggleMenu(hut, () => rinkHut(hut.name, this.you!, this.rinks.iced, (op) => this.conn.send({ t: 'rink', op, rink: hut.id })));
          break;
        }
        if (this.interact.current.place.verb === 'bench') { this.openSmith(this.interact.current.place.name); break; } // a gun shop's workbench (hud/gunsmith.ts)
        if (this.interact.current.place.verb === 'cell') {
          this.jailCard.opened();
          this.pane.open(() => this.jailCard.sheet(this.you?.bank ?? 0, this.profile.hearing?.status === 'remand'
            ? hearingRows(this.profile.hearing, -1, this.pane, (kind, id, place) => this.conn.send({ t: 'buy', kind, id, place })) : [], this.profile.conduct));
          break;
        }
        if (this.you) this.interact.toggle(() => this.you!, () => this.profile, this.owners, (kind, id, place) => this.conn.send({ t: 'buy', kind, id, place }), () => this.bag);
        break;
      // The action held on foot, and let go (game/actionHold.ts): its card, which then goes a little later.
      case 'look': this.lookAhead(); break;
      case 'lookEnd': this.inspect.letGo(); break;
      case 'chat': this.openChat(false); break;
      case 'map': {
        const o = this.ownState(1);
        if (this.bigMap.isOpen) this.bigMap.close();
        else {
          // What's held as it opens is let go, so a key still down when it closes doesn't walk on.
          this.input.release();
          this.bigMap.open(o?.x ?? MAP_W / 2, o?.y ?? MAP_H / 2);
        }
        break;
      }
      case 'phone':
        if (this.garage.isOpen || this.shop.isOpen || this.smith.isOpen || this.tables.isOpen || this.inventory.isOpen) break;
        if (RULES.cellPhone) this.phone.button();
        break;
      case 'view': this.viewMode = nextAllowedView(this.viewMode, this.settings); this.input.setFirstPerson(this.viewMode !== 'top'); break;
      case 'shoulder': if (this.viewMode === 'chase' && this.you?.mode === Mode.Foot) this.seatView.shoulder = -this.seatView.shoulder; break;
      case 'inventory':
        if (this.garage.isOpen || this.shop.isOpen || this.smith.isOpen || this.tables.isOpen || this.chatting) break;
        if (this.phone.isOpen) this.phone.close();
        if (this.pane.isOpen) this.pane.close();
        if (this.bigMap.isOpen) this.bigMap.close();
        this.inventory.toggle();
        break;
      case 'menu':
        if (this.inventory.isOpen) { this.inventory.close(); return; }
        if (this.garage.isOpen) { this.garage.nav('back'); return; } // up a level; out from the top
        if (this.shop.isOpen) { this.shop.leave(); return; }
        if (this.smith.isOpen) { this.smith.leave(); return; }
        if (this.tables.isOpen) { this.tables.back(); return; }
        if (this.phone.isOpen) { this.phone.close(); return; }
        if (this.bigMap.isOpen) { this.bigMap.close(); return; }
        if (this.pane.isOpen) { uiSound('back'); this.pane.close(); break; }
        uiSound('choose');
        openMenu({ menu: this.pane, sound: this.sound, quality: this.quality, performance: this.performancePanel, input: this.input, code: this.code, record: () => this.profile.felonies ?? {}, stats: () => this.profile.crimes ?? {}, leave: () => this.leave(),
          map: () => this.ui('map'),
          character: () => ({ name: this.players.find((p) => p.id === this.myId)?.name ?? '', cash: this.you?.cash ?? 0, bank: this.you?.bank ?? 0, cars: this.profile.garage.length, places: this.profile.owned.length }),
          privacy: () => this.privacy, setPublic: (pub) => this.conn.send({ t: 'privacy', public: pub }), cheats: () => this.cheatsUsed,
          calendarDay: () => this.calendarDay, settings: () => this.settings, setSetting: (patch) => this.conn.send({ t: 'settings', settings: patch }) });
        break;
      case 'radio': case 'radioPrev': {
        // The car's radio: everybody riding in it hears the change.
        const station = this.radio.next(a === 'radioPrev' ? -1 : 1);
        if (station !== null) this.conn.send({ t: 'radio', station });
        break;
      }
      case 'scoreOn': this.hud.showScore(true, this.players, this.code); break;
      case 'scoreOff': this.hud.showScore(false, this.players, this.code); break;
      // The car's radio on Snotify: Previous / Next weapon skip songs (game/input.ts).
      case 'songPrev': this.snotify.prev(); break;
      case 'songNext': this.snotify.next(); break;
    }
  }

  /** The action held: the card for whoever is under the crosshair (in the top view the reticle, or a
   *  little way out the way you face), else whoever you're facing, else the building or car there. */
  private lookAhead(): void {
    if (!this.running || !this.you) return;
    const p = this.crosshair.spot, near = this.faceTalk.ped;
    const t = this.view.inspectAt(this.stage.camera, p.x, p.y, this.viewMode === 'top' ? undefined : this.you);
    this.inspect.pick(near && t?.kind !== 'entity' ? { kind: 'entity', id: near } : t);
  }

  private onMessage(m: S2C): void {
    if (m.t === 'talk') { this.talk.play(m); return; }
    if (this.story.onMessage(m)) return;
    // No cell phone in this pack: texts are just notices.
    if (m.t === 'text' && !RULES.cellPhone) { this.hud.notify(`${m.from}: ${m.body}`, 'info'); return; }
    if (this.jobs.onMessage(m) || this.phone.onMessage(m)) return;
    switch (m.t) {
      case 'routes':this.bigMap.links=m.links;break;
      case 'border': this.border.show(this.conn,m.text,m.side);break;
      case 'perf': this.performancePanel.server(m.room); break;
      case 'bag': this.bag = m; this.fishing.equip(m.slots.hand); this.hud.setBag(m); this.inventory.set(m); break;
      // Someone you walked up to: their card, and what they say back (after your hello).
      case 'overheard':
        this.talk.reply(m.name, m.says, m.ped, true);
        break;
      case 'meet':
        this.meetCard.show(m.ped, m.card);
        if (m.says) this.talk.reply(m.card[0], m.says, m.ped);
        break;
      case 'mapStats': this.bigMap.layers.receive(m); break;
      case 'inspect': this.inspect.answer(m); break;
      case 's':
        this.hitFrame = m.hf ?? 0;
        this.performancePanel.snapshot();
        this.store.ingest(m.st, m.e, m.k, m.names, m.oc);
        this.inspect.refresh();
        this.gameMinutes = m.gt;
        setTide(this.map.city,m.gt);
        setFlood(this.map.city,m.flood);
        if(m.flood && (m.flood[0]>350 || m.flood[1]>0))prepareFlood(this.map);
        this.fishing.clock(m.gt);
        const newDay = m.gd !== undefined && m.gd !== this.gameDay;
        this.gameDay = m.gd ?? this.gameDay;
        if (newDay && this.pane.isOpen) this.pane.refresh();
        this.calendarDay = m.cd ?? this.gameDay;
        this.snowballs.sync(m.balls, m.st);
        this.corn.sync(m.corn);
        this.fireworks.sync(this.calendarDay, m.gt, m.st);
        syncMarket(this.map.city, this.statics, m.gd, m.gt);
        this.weather.set(m.wx);
        this.weather.bolt(m.bolt);
        if (m.salvage && m.salvage.label !== this.salvage?.label) this.hud.notify(m.salvage.label, 'info');
        if (m.flyover && this.flyover?.count !== m.flyover.count) {
          const n = m.flyover.count;
          this.hud.notify(`Nicky Claus • ${n} police helicopter${n === 1 ? '' : 's'} in pursuit. Follow the gold star.`, 'info');
        }
        this.flyover = m.flyover;
        this.salvage = m.salvage;
        setAwakened(!!m.awakened);
        if (m.sn) this.predict.snow.read(m.sn);
        this.choirNow = m.ch ?? null;
        // In the game, or back from the hospital: the camera comes down onto you.
        if (this.you?.pid !== m.you.pid) this.cam.arrive();
        if (m.you.snowball && !this.you?.snowball) this.hud.notify('Snowball packed', 'info');
        if (m.you.hockey && !this.you?.hockey && this.pane.isOpen) this.pane.close();
        if (this.you?.hockey && this.you.hockey.phase !== 'queue' && !m.you.hockey) this.input.release();
        this.you = m.you;
        this.predict.reconcile(m.you, m.ack);
        this.net.snapshot(this.predict.pulled);
        this.feel.pid = m.you.pid;
        this.combatDebug.receive(m.fx, m.you.pid);
        const sounds = this.predict.contacts?.withoutEchoes(m.fx) ?? m.fx;
        routeFx(sounds, this.fx, this.sound, this.store, this.cam, this.view, m.you.pid, (pid) => this.muzzle(pid, m.you.pid), this.feel, (e) => this.shotLag.hold(m.st, e));
        this.fpWeapon.events(m.fx, m.you.pid);
        this.view.shots(m.fx);
        break;
      case 'players':
        this.players = m.list; this.jobs.players = m.list;
        break;
      case 'props': this.furniture.setDown(m.down); break;
      case 'fences': this.fences.sync(m.down); break;
      case 'hedges': this.hedges.setFlat(m.flat, HEDGE_STEPS); break;
      case 'fate': {
        // Out (time served, bail): the charge sheet, if it's up, goes with the sentence.
        const was = !!this.jailCard.sentence;
        this.jailCard.set(m.fate?.jail ?? null);
        if (m.fate?.jail?.breakout && this.pane.isOpen) this.pane.refresh();
        if (was && !this.jailCard.sentence && this.pane.isOpen) this.pane.close();
        // Checked out: fade to black on the card before the game lets go (lobby/checkOutExit.ts).
        if (m.fate?.gone) holdExit(checkedOutCard());
        break;
      }
      case 'inside': setInside(m.list); this.pane.refresh(); this.phone.refresh(); break; // who's doing time (hud/bailRows.ts)
      case 'race': { // a race at a speedway (server systems/races.ts): the counter, the race panel, the pylon
        const was = currentRace();
        setRace(m.race, m.board);
        this.raceHud.set(m.race);
        this.phone.refreshStreet();
        const site = m.race && this.map.city.circuits?.[m.race.site];
        if (site && m.race) pylonOrder(site, m.race.phase === 'racing' || m.race.phase === 'done' ? m.race.cars.map((c) => c.num) : []);
        if (!m.race || m.race.phase !== was?.phase || m.race.cars.length !== was?.cars.length) this.pane.refresh();
        break;
      }
      case 'campRecovery':
        updateShelters(this.map.city, m.lot, m.rebuilt, m.winter);
        break;
      case 'gates':
        this.statics.openGates.clear();
        for (const k of m.open) this.statics.openGates.add(k);
        this.interiors.setVaults(m.open);
        break;
      case 'doors': this.statics.doors.mirror(m.open); break;
      case 'combatLab': this.statics.placed.set(m.boxes, 'combatLab'); this.combatDebug.setLab(m.boxes); break;
      case 'optics': this.telescope.set(m.list); break;
      case 'placed': this.placed.set(m.list); this.statics.placed.set(solidBoxes(m.list)); break;
      case 'zoo': setZoo(m.g, m.v); this.statics.placed.set(standBoxes(this.map.city), 'zoo'); break;
      case 'owned': setOwned(m.list); this.pane.refresh(); break;
      case 'owners':
        this.owners = new Map(m.list.filter((o): o is [number, string] => o[1] !== null));
        this.storefronts.setOwners(this.owners);
        break;
      case 'fleet': this.fleet.receive(m.view); break;
      case 'holder': {
        this.view.holder(m.pid,m.slot,m.pose);
        if(m.pid===this.you?.pid){
          const previous=this.rodBites.get(m.slot);
          if(m.pose)this.rodBites.set(m.slot,m.pose.bite);
          else this.rodBites.delete(m.slot);
          if(previous!==m.pose?.bite && this.fishing.app.log.page==='holders')this.phone.refreshReel();
        }
        break;
      }
      case 'angler': this.view.angler(m.pose);break;
      case 'ship': this.shipPanel.receive(m.view); break;
      case 'warehouse': this.lineView.receive(m.line); this.warehouse.receive(m.line, m.note); break;
      case 'fields': this.fields.receive(this.map.city, m.fields); break;
      case 'fishBoard': if(this.fishing.app.receiveBoard(m.board))this.phone.refreshReel();break;
      case 'line': this.fishing.line(m.line); break;
      case 'fish': this.fishing.receive(m.view); break;
      case 'profile':
        this.profile = m.p;
        this.hud.setFines(finesDue(m.p.fines), paroleNotice(m.p.parole) || courtNotice(m.p.hearing));
        setTackRoom(m.p.tack, m.p.groom);
        if (this.interact.current?.place.verb === 'court' || this.interact.current?.place.verb === 'cell') this.pane.refresh();
        break;
      case 'jukebox':
        setJukebox(m.table, { now: m.now, queue: m.queue });
        this.tables.refresh();
        break;
      case 'keno':
        setKeno(m.table, m.v);
        this.tables.refresh();
        break;
      case 'arcade':
        setArcadeBoard(m.table, m.rows);
        this.tables.refresh();
        break;
      case 'arcPlay':
        setArcadePlay({ table: m.table, play: m.play, seed: m.seed, wait: m.wait, seated: m.seated, left: m.left, host: m.host, seats: m.seats, seat: m.seat });
        break;
      case 'arcOpen':
        setArcadeOpen(m.table, m.open);
        this.tables.refresh();
        break;
      case 'arcIn':
        arcadeInput(m.table, m.seat, m.n, m.s, m.gone);
        break;
      case 'table':
        if (m.v) this.tableViews.set(m.v.id, m.v);
        else if (m.id !== undefined) this.tableViews.delete(m.id);
        else this.tableViews.clear();
        if (m.v?.bar) barSeen(m.v.bar); // (its turn clock counts down from now)
        if (m.v?.clock !== undefined) barSeen(m.v); // (a card table's while you're away)
        if (m.v) this.tableSeated = true;
        // Put out of the table on screen (thrown out, or shot): it closes. Another table going (a held
        // bar seat forfeit while you're at the jukebox) leaves the screen you're at alone.
        else if (this.tableSeated && this.tables.isOpen && (m.id === undefined || m.id === this.shownTable)) this.tables.leave(false);
        // Poker: what you ticked to do when it came round to you (hud/pokerTable.ts).
        if (m.v) { const id = m.v.id; autoAct(m.v, (msg) => this.conn.send({ t: 'table', table: id, ...msg })); }
        this.tables.refresh();
        break;
      case 'friends':
        this.friends = new Set(m.list.map(([id]) => id)); this.gangGames = new Set(m.games ?? []);
        this.refreshCardMarks(); this.phone.setFriends(m.list); this.tables.refresh();
        break;
      case 'radio': this.radio.set(m.vid, m.station); break;
      case 'privacy': this.privacy = { public: m.public, host: m.host }; this.pane.refresh(); break;
      case 'cheats': this.cheatsUsed = true; this.pane.refresh(); break;
      case 'settings': {
        this.settings = m.settings;
        this.map.city.region = m.settings.region;
        setDaysPerMonth(m.settings.daysPerMonth);
        if (m.cd !== undefined) this.calendarDay = m.cd;
        this.pane.refresh();
        // The host can take a view away: out of it into one still allowed.
        const v = pickView(m.settings, this.viewMode);
        if (v !== this.viewMode) { this.viewMode = v; this.input.setFirstPerson(v !== 'top'); }
        break;
      }
      case 'console': if (m.words) this.console.setWords(m.words); this.console.print(m.lines); break;
      case 'nightFade': {
        const cover = document.createElement('div');
        cover.style.cssText = 'position:fixed;inset:0;pointer-events:none;background:black;z-index:9999';
        document.body.append(cover);
        const fade = cover.animate([{ opacity: 0 }, { opacity: 1, offset: 0.3 },
          { opacity: 1, offset: 0.7 }, { opacity: 0 }], 1400);
        fade.onfinish = fade.oncancel = () => cover.remove();
        break;
      }
      case 'msg':
        if (m.kind === 'chat') this.hud.chatLine(m.text);
        else if (m.kind === 'money') { this.hud.notify(m.text, 'money'); this.sound.play('cash'); this.popCash(m.text); }
        else if (m.kind === 'warn') this.hud.notify(m.text, 'warn');
        else {
          this.hud.feedLine(m.text, m.kind);
        }
        break;
    }
  }

  /** Where the local player is right now (predicted when possible). */
  private ownState(alpha: number): OwnState | null {
    const y = this.you;
    if (!y) return null;
    const p = this.predict;
    if (p.active) {
      const b = p.body, a = p.prev;
      const lerp = (u: number, v: number) => u + (v - u) * alpha;
      return { pid: y.pid, vid: y.vid, driving: y.mode === Mode.Driver, x: lerp(a.x, b.x) + p.errX, y: lerp(a.y, b.y) + p.errY,
        angle: y.mode === Mode.Driver ? a.angle + Math.atan2(Math.sin(b.angle - a.angle), Math.cos(b.angle - a.angle)) * alpha : this.aimAngle, alt: lerp(a.alt, b.alt), vx: b.vx, vy: b.vy,
        roll:b.roll, pitch:b.pitch, flight:b.flight, drop:lerp(a.dive?.[0]??0,b.dive?.[0]??0), diveRate:b.dive?.[1],
        crouched: p.crouched, pose: blendPose(p.prevPose, p.pose, alpha), trailer: p.prevTrailer + Math.atan2(Math.sin(p.trailer - p.prevTrailer), Math.cos(p.trailer - p.prevTrailer)) * alpha };
    }
    const ent = this.store.all.get(y.vid || y.pid);
    if (ent) return { pid: y.pid, vid: y.vid, driving: false, x: ent.x, y: ent.y, angle: ent.angle, alt: ent.alt, vx: ent.vx, vy: ent.vy, trailer: ent.trailer, pose: ent.pose };
    return { pid: y.pid, vid: y.vid, driving: false, x: y.body[0], y: y.body[1], angle: y.body[2], alt: y.body[6], vx: 0, vy: 0 };
  }

  private hoverName = (x: number, y: number) => this.view.hoverName(this.stage.camera, x, y);

  private aimAngle = 0;
  private hudFrame = 0;
  private steering = new Steering();
  private throwAim: ThrowAim;
  private freeAim: FreeAim;
  private combatDebug: CombatDebug;
  /** Kids crying and screaming nearby (game/kidCries.ts). */
  private kidCries?: KidCries;
  /** Your own gun's climb at eye level, shot by shot (game/ownRecoil.ts). */
  private recoil = new OwnRecoil();
  private autoAim = makeAimAssist(this.store, () => this.you?.pid ?? 0, () => this.you?.w[this.you.wi]?.[0] ?? -1);

  private tick(own: OwnState | null): void {
    const inp = this.input;
    if (!this.you || !own) return;
    const afloat=this.fishingBoat();
    const swim=this.you.mode===Mode.Foot && swimming(this.map,own);
    const match = this.you.hockey;
    inp.hockey = !!match && match.phase !== 'queue';
    const rod=!inp.hockey && !swim && (this.you.mode===Mode.Foot || afloat) && !this.you.down && this.you.hp>0 ? this.fishing.reel : undefined;
    inp.rodHeld=!!rod;
    const c = this.steering.step(inp, this.you, own.angle, STEP, own, this.autoAim);
    // Helping a robot up: up to it if you're a step off, then still, facing it, as the server has you
    // (server systems/righting.ts; game/righting.ts).
    const robot = this.store.all.get(righting.robotOf(this.you.pid) ?? -1);
    // At eye level on foot with a gun, it points where the view's middle is, up or down too (or onto
    // whoever the pad's aim help turned you to): game/freeAim.ts.
    const free = this.you.mode === Mode.Foot && !robot ? this.freeAim.aim : null;
    const aim = free && inp.aimHelp && c.aim !== inp.fpYaw ? this.freeAim.assisted(c.aim) ?? free : free;
    if (aim) c.aim = aim.yaw;
    if (robot) {
      const dx = robot.x - own.x, dy = robot.y - own.y, d = Math.hypot(dx, dy), step = d > LIFT_CLOSE;
      c.mx = step ? dx / d : 0; c.my = step ? dy / d : 0;
      c.aim = Math.atan2(dy, dx);
    }
    if(rod){
      if(afloat && inp.fp && !rod.fishing){
        const m=this.stage.camera.matrixWorld.elements;
        this.boatCastOffset=Math.atan2(-m[10],-m[8])-inp.fpYaw;
      }
      const heading=inp.fp?inp.fpYaw+(afloat?this.boatCastOffset:0):inp.mouseDirection()??c.aim;
      rod.input(inp.held('fire'),inp.held('aim')||inp.scoped||!!inp.touch?.sprint,heading,
        inp.enabled && !this.phone.isOpen && !this.bigMap.isOpen && !inp.navigating);
      c.aim=rod.heading;
    }else if(this.fishing.reel?.fishing)this.fishing.reel.cancel();
    if (inp.hockey) c.aim = inp.fp ? inp.fpYaw : inp.mouseDirection() ?? c.aim;
    this.aimAngle = c.aim;
    // On foot the gas slot carries how far you're aiming a throw, a share of its range (game/throwAim.ts).
    inp.crouchAvailable = this.you.mode === Mode.Foot && !this.you.stanceLock && !this.you.down && this.you.hp > 0;
    const msg: InputMsg = [
      ++this.seq, c.mx, c.my, this.you.mode === Mode.Foot ? this.throwAim.share : c.throttle, c.steer,
      Math.round(c.aim * 1000) / 1000,
      inp.takeButtons(swim) | (aim ? BTN.eye : 0),
      inp.takeWeaponWish(),
    ];
    if(rod){
      msg[6]&=~(BTN.fire|BTN.aim|BTN.steady|BTN.reload|BTN.next|BTN.prev|BTN.eye);
      msg[7]=0;
      if(rod.fishing){
        msg[1]=msg[2]=0;
        if(afloat)msg[3]=msg[4]=0;
      }
    }else if (aim) msg[8] = aim.pitch;
    if (match && inp.hockey) {
      const shoot = !!(msg[6] & BTN.fire), pass = !!(msg[6] & BTN.reload);
      if (match.phase === 'live' && ((shoot && !this.shootingPuck) || pass)) {
        this.conn.send({ t: 'rink', rink: match.rink, op: pass ? 'pass' : 'shoot', aim: c.aim });
      }
      if (match.phase === 'faceoff') msg[1] = msg[2] = 0;
      msg[6] &= ~(BTN.fire | BTN.reload | BTN.aim | BTN.steady | BTN.eye | BTN.snowball);
      this.shootingPuck = shoot;
    } else this.shootingPuck = false;
    if (this.telescope.active) {
      msg[1] = msg[2] = msg[6] = 0;
      msg[7] = -1;
    }
    if(swim)msg[6]&=~(BTN.fire|BTN.aim|BTN.steady|BTN.cover);
    if (this.hitFrame && Number.isFinite(this.store.renderTime)) {
      msg[8] ??= 0; msg[9] = Math.max(0, Math.round(this.store.renderTime)); msg[10] = this.hitFrame;
    }
    // Other vehicles where they're drawn: your car or ped stops at them instead of clipping in.
    const vt = this.you.mode === Mode.Driver ? this.you.vt : -1;
    this.predict.obstacles = vehicleObstacles(this.store, own.x, own.y, this.you.vid, vt >= 0 && floats(VEHICLES[vt]));
    this.predict.contactLag = obstacleLead(this.conn.rtt,this.store.delay);
    this.predict.apply(msg);
    this.recoil.tick(STEP, this.you, msg[6], !!aim, this.predict.coverState);
    if (msg[6] & BTN.fire) this.feel.telemetry.input(msg[0]);
    this.conn.send({ t: 'in', i: [msg] });
    this.controlsStarted = true;
    this.net.input();
  }

  /** `ts`: the frame's own time from requestAnimationFrame, on the display's beat. Timing frames
   *  by when this code happens to start (performance.now) wobbles a few ms frame to frame, and
   *  at speed that put your car, and the camera with it, centimeters off on some frames: the
   *  whole world shimmered while your car looked still. */
  private frame(ts = performance.now()): void {
    if (!this.running) return;
    this.stage.renderer.info.reset();
    requestAnimationFrame((t) => this.frame(t));
    const now = ts;
    let dt = Math.max(0, Math.min(0.1, (now - this.last) / 1000));
    this.last = Math.max(this.last, now);
    // The phone takes the controller's sticks to browse it; by touch it's tapped, so thumbs keep going.
    // At the wheel it takes only the D-pad, A and B, as a ringing call does: the sticks and triggers
    // keep driving.
    const phonePad = this.phone.capturing && !this.touch.active, wheel = this.you?.mode === Mode.Driver && !this.fishingBoat();
    this.input.pollPad(dt, this.inventory.isOpen || this.pane.isOpen || this.bigMap.isOpen || this.garage.isOpen || this.shop.isOpen || this.smith.isOpen || this.tables.isOpen || (phonePad && !wheel), this.phone.ringingNow || (phonePad && wheel));
    // From above, on foot, a gun fires only aimed: no hip fire in the top view (game/input.ts held).
    const inHand = this.you?.w[this.you.wi], kind = inHand ? WEAPONS[inHand[0]]?.kind : undefined;
    this.input.fireNeedsAim = !this.input.hockey && !this.fishing.reel && this.viewMode === 'top' && this.you?.mode === Mode.Foot && (kind === 'hitscan' || kind === 'projectile' || kind === 'flame');
    this.predict.thrown = kind === 'thrown';
    this.predict.melee = kind === 'melee'; // jump with Aim held is a dodge (server combat/meleeGuard.ts)
    this.builder.padTick(); // every frame: the HUD's update, which moves the ghost, runs every other one
    // Sample the other vehicles before both local collision prediction and
    // drawing. A rider follows the original buffered view of their own ride.
    const focus = this.predict.active ? this.ownState(1) : null;
    const contactLead = obstacleLead(this.conn.rtt, this.store.delay);
    this.store.update(now, focus ? { x: focus.x, y: focus.y, vid: focus.vid, leadMs: contactLead * 1000 } : undefined);
    // Existing predicted kicks are still part of the pose used by this
    // frame's vehicle collision input; only NEW kicks are added after ticking.
    const beforeKicks = this.predict.kickOffsets(now, contactLead);
    this.predict.contacts?.project(now,contactLead,beforeKicks);
    for (const [id, k] of beforeKicks) {
      const e = this.store.all.get(id);
      if (e) { e.x += k.dx; e.y += k.dy; e.angle += k.da; }
    }
    this.acc += dt;
    this.statics.doors.clock = now / 1000; // doors your own steps open wait for the server (world/doorState.ts)
    let n = 0;
    while (this.acc >= STEP && n < 4) {
      this.acc -= STEP;
      n++;
      this.tick(this.ownState(1));
    }
    if (this.acc > STEP * 4) this.acc = 0;
    // Apply only the additional collision impulses created by today's local
    // ticks. Do not render them a frame late or double-apply earlier kicks.
    const kicks = n ? this.predict.kickOffsets(now, contactLead) : beforeKicks;
    if (n) this.predict.contacts?.project(now,contactLead,kicks,beforeKicks);
    if (n) for (const [id, k] of kicks) {
      const old = beforeKicks.get(id);
      const e = this.store.all.get(id);
      if (e) {
        e.x += k.dx - (old?.dx ?? 0);
        e.y += k.dy - (old?.dy ?? 0);
        e.angle += k.da - (old?.da ?? 0);
      }
    }
    // Continue a fresh hit through nearby vehicles before this frame draws.
    if (kicks.size) propagateVehicleKicks(this.store, kicks, this.you?.vid ?? 0, this.statics, this.you?.pid ?? 0);
    this.predict.decay(dt);
    this.snotify.update(dt, this.sound.musicLevel);
    this.radio.quiet = this.snotify.playing;
    this.input.inVehicle = !!this.you?.vid && this.you.mode !== Mode.Dead;
    this.input.syncPointer();
    this.keyboardMode.update();
    this.radio.update(dt,this.you && this.you.mode !== Mode.Dead ? this.you.vid : 0, this.sound.musicLevel);
    // The soundtrack: each new song from the region you're in (audio/soundtrack.ts).
    const at = this.ownState(1);
    this.soundtrack.update(this.venueStation ? 0 : this.sound.musicLevel,at ? ZONES[this.map.zoneAt(at.x, at.y)]?.id ?? '' : '');
    const clock = formatGameDayTime(this.gameDay, this.gameMinutes, this.calendarDay);
    this.phone.update(dt, this.you, clock);
    const aboard = this.you?.mode === Mode.Driver || this.you?.mode === Mode.Passenger;
    // In a vehicle with a dash mount (VehicleSpec.dash) the phone sits on it, turned on its side.
    this.phone.landscape = aboard && !this.touch.active && !!VEHICLES[this.you?.vt ?? -1]?.dash;
    // Keep stepping controls and prediction above, even if both graphics frames are pending.
    if (!this.frames.available(dt)) {
      this.deferredTime = Math.min(0.1, this.deferredTime + dt);
      return;
    }
    dt = Math.min(0.1, dt + this.deferredTime);
    this.deferredTime = 0;
    const own = this.ownState(this.acc / STEP);
    // A jump, climb, vault, slide or drop of yours (game/moves.ts), from your prediction: you're at its
    // height meanwhile (the camera too).
    const mine = this.predict.moveNow(this.acc / STEP);
    moves.myPid = this.you?.pid ?? 0;
    moves.delay = this.store.delay;
    moves.own(mine.m, mine.t);
    const myMove = own && !own.vid ? moves.at(own.pid, true) : null;
    if (own && myMove) own.alt = myMove.z;
    // Where you are over the map (upstairs, world/levels.ts: over your building, at your floor's
    // height; on a train's viaduct, over its corridor at the track's height: world/ways.ts).
    const up = own ? groundOf(own.x, own.y) : null;
    const riding = own?.vid ? VEHICLES[this.you!.vt] : undefined;
    this.impacts.frame(this.store,this.statics,own,riding,dt,contactLead,!!this.settings?.friendlyFire);
    const waterZ=own?waterLevel(this.map,own.x,own.y):0;
    const upH = !own?0:riding?.movement==='rotor'?this.statics.flightFloor(own.x,own.y):riding?.movement==='boat'?waterZ+hullOffset(this.map,{...own,payload:this.you?.payload},riding):heightAt(own.x,own.y);
    const disp = own && up ? { ...own, x: up.x, y: up.y } : null;
    this.railway.fade?.update(up?.x ?? 0, up?.y ?? 0, upH + (own?.alt ?? 0), up?.f === 0);
    playerFade.update(up?.x ?? 0, up?.y ?? 0, upH + (own?.alt ?? 0), !!own, !!own?.vid, dt);
    const shot = this.story.focus();
    // The held gun's optic sets how far Aim closes in (its row: [weapon, ammo, clip, bought, ...parts]).
    const held = this.you?.w[this.you.wi];
    this.cam.optic = this.seatView.optic = held && held.length > 4 ? gunStats(held[0], held.slice(4)).zoom : 0;
    if (own && disp && up && shot) {
      // A story scene: on whoever's talking, pushed in (client/story).
      const g = groundOf(shot.x, shot.y);
      this.cam.zoom = 1;
      this.cam.update(dt, g.x, g.y, 0, 0, own.alt + upH, g.x, g.y, false, true, 1 / shot.zoom, true);
      this.sound.listenerX = disp.x; this.sound.listenerY = disp.y; this.sound.listenerZ = upH;
    } else if (own && disp && up) {
      // GTA2: centered on you on foot; leads along travel in vehicles. In the top view, as high as
      // the wheel's put it (game/cameraZoom.ts).
      this.cam.zoom = this.viewMode === 'top' ? TOP_ZOOM.now() : 1;
      this.cam.update(dt, disp.x, disp.y, own.vx, own.vy, own.alt + upH, disp.x, disp.y, !!own.vid, this.input.scoped, zoomFloor(this.input), this.touch.active,
        riding && flies(riding) ? own.alt+(riding.movement==='rotor'?upH:0) : 0);
      this.sound.listenerX = disp.x; this.sound.listenerY = disp.y; this.sound.listenerZ = upH;
    }
    // Sat down, the view comes down to your eyes until you stand (render/seatView.ts); \ (or L3)
    // takes it into your eyes, or behind you, anywhere (game/viewMode.ts).
    const sat = own && !own.vid && !shot && this.you ? this.seats.seated(this.you.pid) : null;
    // A passenger looks out from their own seat: where the vehicle's seats have you (net/entities.ts
    // occ), else where your figure's sent (on a saddle, leaning out).
    const seat = own?.vid && !own.driving ? ownSeat(this.store.all.get(own.vid)?.occ, own.pid) ?? this.store.all.get(own.pid)?.data[9] ?? 1 : 0;
    // Roofs share the street coordinates of the room below. Use the same
    // elevation check for the camera and the building cutaway.
    const grounded = !!own && onRoomFloor(own);
    const walkIn = grounded && up?.f === 0 ? this.seats.roomAt(own.x, own.y) : undefined;
    // A chase camera stops under the ceiling or the floor above (game/headroom.ts).
    const ceil = own && up ? headroom(this.map.city, up, upH, walkIn) : undefined;
    // On stairs your eyes climb with the treads under you, eased (game/stairEye.ts).
    // (Mid-move your eyes go with you at once, not eased as up stairs.)
    const stood = !own ? 0 : own.vid ? upH + own.alt : this.stairEye.step(myMove ? 60 : dt, upH + own.alt + this.statics.stairs.liftAt(own.x, own.y));
    const depth=own && !own.vid && own.alt<=.3 && !myMove && !sat?depthAt(this.map,own.x,own.y):0;
    const boatRod=this.fishingBoat() && this.fishing.reel?.fishing;
    const rod=own && !sat && depth<SWIM_DEPTH && !this.you?.down && (this.you?.mode===Mode.Foot || boatRod) ? this.fishing.reel : undefined;
    this.view.heldRod=rod?.model;
    const cameraMode=rod?.fishing?'first':this.viewMode;
    const eyes = !sat && own && up && !shot && this.you?.mode !== Mode.Dead
      ? viewSpot(cameraMode, own, up, stood, this.input, walkIn, riding, seat, ceil, this.seatView) : null;
    if(eyes && depth>0)eyes.floor+=waterZ-upH;
    if(eyes && depth>0)eyes.eye=Math.max(eyes.back===undefined?.34:.78,(eyes.eye??1.65)-Math.min(depth,SWIM_DEPTH));
    if(eyes && depth>=SWIM_DEPTH && eyes.back===undefined)eyes.eye=.36+.033*Math.sin(now*.008);
    const drop=depth>=SWIM_DEPTH ? own?.drop??0 : 0;
    if(eyes && drop>0){
      eyes.floor-=drop;
      if(eyes.back!==undefined){
        const k=Math.min(1,drop/.85);
        eyes.eye=.78-.52*k;
        eyes.back+=(2.7-eyes.back)*k;
      }
    }
    if(eyes && rod?.fishing){
      eyes.angle=rod.heading;eyes.turn=0;
      const targetZ=own?waterLevel(this.map,own.x+Math.cos(rod.heading)*rod.lineRange,own.y+Math.sin(rod.heading)*rod.lineRange):0;
      eyes.pitch=Math.min(.7,rod.railPitch(eyes.floor+(eyes.eye??1.55)-targetZ,0));
      if(boatRod && riding && own){
        eyes.fwd=railDistance(riding,rod.heading-own.angle);
        eyes.eye=1.55+Math.max(.6,riding.height*.45);
        eyes.pitch=rod.railPitch(eyes.eye,eyes.fwd);
        eyes.side=0;
      }
    }
    if (eyes && up && up.f !== 0) eyes.clear = false; // upstairs the street's things aren't round you
    // Kneeling to get someone up, your eyes come down with you (render/revivePose.ts).
    this.kneel += ((this.you?.rv ? 1 : 0) - this.kneel) * Math.min(1, dt * 8);
    if (eyes && this.viewMode === 'first' && eyes.back === undefined) eyes.eye = (eyes.eye ?? 0) - KNEEL_DROP * this.kneel;
    // In your car, your eyes ride its body on its springs: up a curb, a knock (render/vehicleRide.ts).
    const ride = eyes && own?.vid ? this.view.rideOf(own.vid) : undefined;
    if (eyes && ride && own) {
      // rideOf is from the previous render. Sample this frame's ramp
      // height during flight so the camera never adds a stale downslope.
      eyes.floor = (own.alt > 0 && riding && roadBody(riding) ? heightAt(own.x, own.y) : ride.z+(ride.support??0)) + own.alt;
      if (eyes.back === undefined) eyes.pitch = (eyes.pitch ?? 0) - ride.p;
    }
    // Aiming at eye level up against a wall or a car: hug it, lean out past its edge (game/coverView.ts).
    const leaning = !!eyes && !!own && !own.vid;
    // Your gun's recoil climbs your view on foot, settling back (game/ownRecoil.ts); the aim goes with it.
    this.coverHint.update(this.predict.active ? this.predict.coverState : this.you?.cv ?? 0, this.input.enabled && this.you?.mode === Mode.Foot);
    this.recoil.frame(dt);
    if (eyes && own && !own.vid) { eyes.pitch = (eyes.pitch ?? 0) - this.recoil.r.up; eyes.angle += this.recoil.r.side; }
    this.cover.side = leaning ? own?.pose?.side ?? 0 : 0;
    this.cover.hug = leaning ? own?.pose?.hug ?? 0 : 0;
    // A weapon out on foot: the chase view over a shoulder (render/seatView.ts).
    this.seatView.armed = !sat && !own?.vid && this.armed.weapon;
    this.seatView.apply(dt, sat ? { ...sat, floor: heightAt(sat.x, sat.y) } : eyes, sat ? this.input.look() : { x: 0, y: 0 }, !sat && !own?.vid && this.input.scoped);
    // At eye level on foot, the gun points where the view's middle is (game/freeAim.ts), before a kick moves it.
    this.freeAim.frame(this.stage.camera, eyes && own && up && !own.vid && !sat && this.seatView.inside
      ? { x: own.x, y: own.y, alt: own.alt, pid: own.pid, ox: up.x - own.x, oy: up.y - own.y, oh: upH - this.statics.groundAt(own.x, own.y), weapon: held?.[0] ?? -1,
        crouched: own.crouched, pose: own.pose, steady: this.input.fp && this.input.scoped, sight: this.input.aimingNow, cars: this.predict.obstacles } : null);
    if (this.viewMode === 'top' && own && up && !own.vid && !sat) this.freeAim.planar({
      x: own.x, y: own.y, alt: own.alt, pid: own.pid, ox: up.x - own.x, oy: up.y - own.y,
      oh: upH - this.statics.groundAt(own.x, own.y), weapon: held?.[0] ?? -1, pose: own.pose,
      steady: this.input.aimingNow, sight: this.input.aimingNow, cars: this.predict.obstacles,
    }, this.aimAngle, this.input.precisionRegion(), this.input.aimHelp);
    // At eye level, a shot's kick, a blast's shake, a hit's flinch (render/eyeKick.ts); and how the
    // fight's going (game/combatFeel.ts): the crosshair up whenever a gun's out.
    eyeKick.apply(this.stage.camera, dt, this.seatView.k);
    if(own && drop>0 && eyes && this.seatView.k>.99)
      clearDiveCamera(this.map,this.stage.camera.position,own,waterZ,drop);
    const eyeLevel = this.seatView.inside && !!eyes;
    const hull = riding?.movement === 'boat' && !shot && !sat ? riding.length : 0;
    this.water.fade.follow(up?.x ?? 0, up?.y ?? 0, hull, eyeLevel ? this.stage.camera.position : undefined,
      hull && eyeLevel && this.viewMode === 'first' ? cameraFacing(this.stage.camera) : undefined);
    this.armed = this.feel.frame(dt, this.you, own, eyeLevel ? cameraFacing(this.stage.camera) : null, own ? Math.hypot(own.vx, own.vy) : 0,
      !own?.vid && this.input.scoped, this.recoil); // aiming tightens it, as the server's BTN.aim does
    this.crosshair.armed = depth<SWIM_DEPTH && !rod && eyeLevel && this.armed.gun;
    // Your own body's out of the way only looking out of your eyes.
    this.view.firstPerson = this.telescope.active || this.seatView.inside && (!!sat || cameraMode === 'first' || (!own?.vid && this.seatView.closeFoot));
    // Helping a robot up, your eyes go down with you (game/righting.ts).
    if (this.view.firstPerson && !sat && this.you) righting.eye(this.stage.camera, this.you.pid);
    // Taking off, landing, coming over the top: your knees bend, your eyes dip (game/moves.ts).
    if (this.view.firstPerson && !sat && myMove) {
      const dip = eyeDip(myMove);
      this.stage.camera.position.y -= dip.drop;
      this.stage.camera.rotateX(-dip.pitch);
    }
    this.throwAim.frame(shot || sat ? null : this.you, own, this.viewMode, this.input, this.cam, this.aimAngle, !!up && up.f !== 0);
    // On foot in your eyes, what you hold is in view (render/fpWeapon.ts), the arm drawn back while a
    // throw's held ready; in a vehicle, the same while you lean out or put your arm out to shoot.
    this.fpWeapon.windUp = this.throwAim.windUp;
    const fpHands = own && (!own.vid || this.view.leaning(own.pid));
    this.fpWeapon.update(dt, !this.telescope.active && this.view.firstPerson && !sat && !rod && depth<SWIM_DEPTH && fpHands && righting.body(own.pid) === null ? this.fpState(own) : null);
    // A listing photo's taken before the frame's own lighting and render, which put everything back.
    this.photos.pump();
    const vr = this.cam.viewRect();
    this.ground.update(vr);
    this.tumbleweeds.update(dt, vr);
    this.stage.fitShadow(Math.max(vr.x1 - vr.x0, vr.y1 - vr.y0) / 2 - 40);
    // Dev hook: window.__forceTime = minutes previews any time of day locally.
    const forced = (window as unknown as { __forceTime?: number }).__forceTime;
    // The time of year (game/season.ts): the sun's hours, the stars and the foliage follow it.
    const season = setSeason(this.calendarDay, this.gameMinutes);
    this.stage.stars.day = this.calendarDay;
    this.stage.stars.yearT = season.yearT;
    const area=REGIONS[this.map.city.region??DEFAULT_REGION];
    this.weather.freezing = area.cold && freezes(season.season);
    this.stage.setTime(forced ?? this.gameMinutes, this.cam.x, this.cam.y);
    this.gulls.density=area.gulls;
    this.gulls.update(dt, forced ?? this.gameMinutes, this.you ? { x: this.cam.x, y: this.cam.y } : undefined);
    // The weather over it (render/weather.ts): rain, lightning, cloud and fog, kept out of the room
    // you're in, or the cabin you're looking out of.
    const cabin = this.view.firstPerson && riding && up && own ? cabinBox(riding, up.x, up.y, own.angle) : null;
    // At eye level the rain falls round your eyes, not spread over the top-down view's rect (where
    // most of it lands too far off to see but piles up in the middle distance): street audit L3.
    const cp = this.stage.camera.position, R = 22;
    const rainRect = this.view.firstPerson ? { x0: cp.x - R, y0: cp.z - R, x1: cp.x + R, y1: cp.z + R } : vr;
    this.weather.update(dt, rainRect, this.stage.camera.position.y, this.stage.lighting.night, this.interiors.openRoom() ?? cabin, upH);
    // The stars over it (render/starMap.ts): the clock and the year turn them, and the lights around
    // you hide the faint ones.
    this.stage.stars.limit = starLimit(this.map, this.cam.x, this.cam.y);
    this.telescope.update(own && this.you?.mode === Mode.Foot && !this.you.down && !this.you.hockey && !sat && !shot && !rod?.fishing && depth < SWIM_DEPTH
      ? own : null, dt, Math.max(this.weather.sky.cloud, this.weather.sky.fog));
    this.stage.applyWeather(this.weather.sky, this.weather.flash, this.dust);
    if(own && riding && this.map.city.edge==='sea' && (riding.movement==='boat'||this.map.city.exits && own.x<MAP_W+490)){
      const distance=offshore(own.x,own.y);
      const d=distance && riding.movement==='boat' && waterAt(this.map,own.x,own.y)!=='ocean'?0:distance;
      // Sea haze brings the skyline and the radar into range together.
      const fog=this.stage.scene.fog;
      if(fog && 'near' in fog && d>0){
        const k=Math.min(1,d/(riding.movement==='boat'?LAND_SIGHT:limit*.9));
        this.stage.horizonFade(k*k*(3-2*k));
        fog.near=Math.min(fog.near,500-390*k);
        fog.far=Math.min(fog.far,900-608*k);
      }
      if(d>=(riding.movement==='boat'?OFFSHORE_LIMIT:limit)-1){
        const nx=(own.x-Math.max(0,Math.min(MAP_W,own.x)))/d;
        const ny=(own.y-Math.max(0,Math.min(MAP_H,own.y)))/d;
        const drift=Math.max(0,own.vx*nx+own.vy*ny)*dt;
        this.oceanX+=nx*drift;
        this.oceanY+=ny*drift;
      }else if(d===0)this.oceanX=this.oceanY=0;
      this.water.scrollSea(this.oceanX,this.oceanY);
    }else this.water.scrollSea(0,0);
    // Small detail past reach of the camera, now that it's placed and its eye level known (applyWeather).
    cullDetail(this.stage.camera.position);
    // Wet ground soaks in over a minute or so and dries slower.
    const live = this.view.cabinLive, rain = live.rain = this.weather.sky.rain;
    // The rest the cabin you're in shows live (render/cabinView.ts). Out where the sky's dark (the
    // zone's star limit: out of town), the high beams go on with the lights.
    live.fuel = this.you?.fuel;
    live.snow = this.weather.sky.snow; live.night = this.stage.lighting.night;
    live.handbrake = this.input.held('handbrake'); live.dark = this.stage.stars.limit >= 4.25;
    this.wet += (rain - this.wet) * Math.min(1, dt * (rain > this.wet ? 0.05 : 0.02));
    this.ground.setWet(this.wet);
    // The time of year on the city, and the snow lying (render/seasonLook.ts): as deep as the
    // server says, street by street (render/roadSnowMap.ts).
    const snow = this.predict.snow;
    this.roadSnow.update(snow, this.stage.sun);
    updateSeason(dt, season.yearT, season.cold, this.weather.sky.snow, this.weather.sky.storm, snow.receivedGroundIn, rain, area.leaves, area.grass);
    this.foliageFx.update(dt, this.cam.x, this.cam.y);
    const night = this.stage.lighting.night;
    // Lamps, lit signs and headlights come on in the dark: at night, or under a black sky by day.
    const lit = this.stage.lighting.gloom;
    this.buildingUniforms.uNight.value = night;
    signalGlows(this.props, this.store, this.fx.glow, lit, night, vr);
    this.municipal.update(this.store.serverNow() / 1000, this.gameDay, this.calendarDay, forced ?? this.gameMinutes, lit, this.fx.glow);
    this.storefronts.putGlows(this.fx.glow, lit, vr);
    // Tag: a red ring pulsing under whoever's it.
    const it = this.itSpot();
    if (it) this.fx.glow.put(it.x, it.y, 0.09, 3.2 + Math.sin(performance.now() / 160) * 0.7, 1, 0, 1, 0.12, 0.08, 0.7);
    this.gas.putGlows(this.fx.glow, lit, vr);
    this.railway.setLit(lit);
    // December's lights and trees, and the snowmen while snow lies (render/holidayView.ts).
    this.holiday.update(season.month, lit, now / 1000, snow.live && snow.ground > 0);
    // The rinks' ice or roller court (render/rinkView.ts).
    this.hockey.update(this.you?.hockey, this.you?.pid, this.store.all);
    this.rinks.update(season.month);
    // Up on a roof you're outside: the building stays whole under you.
    if (own && up) this.interiors.update(up.x, up.y, grounded, isWayStrip(up.f) ? 0 : up.f);
    if (own) this.doorLeaves.update(dt, own.x, own.y, now / 1000);
    this.interiors.putGlows(this.fx.glow, lit, night);
    this.placed.show(this.interiors.openIndex);
    this.placed.putGlows(this.fx.glow);
    // The camps' burn barrels, alight from dusk (render/campView.ts).
    this.lineView.update(ts, this.cam.x, this.cam.y);
    this.livestock.update(ts, this.cam.x, this.cam.y);
    this.campFires.update(this.fx, this.fx.glow, disp ?? { x: this.cam.x, y: this.cam.y }, night, dt);
    this.candles.update(this.store, this.fx.glow, disp ?? { x: this.cam.x, y: this.cam.y }, night);
    this.view.carTags = this.carTags();
    this.view.myAim = this.input.scoped;
    this.view.myFire = this.input.held('fire');
    this.view.sync(this.store, dt, own, this.tags(), lit, vr, this.you?.transit?.buses);
    // Tire tracks in the snow, around you (render/snowTracks.ts).
    const tracksAt = disp ?? { x: this.cam.x, y: this.cam.y };
    this.view.snowTracks.draw(this.stage.renderer, tracksAt.x, tracksAt.y, dt, this.weather.sky.snow, this.weather.sky.storm);
    const me = this.you?.pid ?? 0;
    this.shotLag.due(this.store.renderTime, (e) => drawShot(e, this.fx, (pid) => this.muzzle(pid, me)));
    const sq = this.view.skids.squeal;
    this.sound.tyres(sq.k, sq.x, sq.y);
    const rim = this.view.skids.rim;
    this.sound.rims(rim.k, rim.x, rim.y);
    this.snowballs.update(this.store.serverNow());
    this.fx.update(dt);
    this.furniture.update(dt, this.stage.camera.position);
    burstHydrants(this.furniture, this.fx, this.sound, dt, vr, disp);
    (this.kidCries ??= new KidCries(this.store, this.sound)).update(disp);
    if (disp) for (const court of this.courts) court.update(disp.x, disp.y);
    this.fences.update(dt);
    this.hedges.update(dt, this.store, vr);
    worksSteam(this.map.city, this.fx, disp, dt);
    this.fixtures.update(dt);
    this.water.update(dt,rain,this.weather.sky.storm,this.stage.camera.position);
    this.jetBridges.update(this.store, dt);
    this.jobs.update(dt, this.you, disp, this.fx.glow, night, this.store.serverNow(), this.players.find((p) => p.id === this.myId), this.sound, up?.f ?? 0, this.snapMark);
    this.story.update(dt, this.fx.glow);
    nearestSiren(this.store, disp, this.sound);
    nearestVendor(this.store, disp, this.vendorMusic);
    ownEngine(this.store, this.you && this.you.mode !== Mode.Dead ? own : null, this.sound, dt);
    trafficEngines(this.store, disp, this.sound, dt);
    const onFoot = !!own && !own.vid && this.you?.mode !== Mode.Dead;
    const beds = this.ambience.update(dt, own && up ? { x: up.x, y: up.y, z: upH, f: up.f, onFoot } : null, night, this.store);
    // The rain and thunder (audio/weatherSound.ts): muffled indoors (upstairs, or in the open room), on the roof in a car.
    const room = this.interiors.openRoom();
    const indoors = !!up && ((up.f > 0 && !isWayStrip(up.f)) || (!!room && up.x > room.x0 && up.x < room.x1 && up.y > room.y0 && up.y < room.y1));
    this.fireworks.update(this.store.serverNow(), this.cam.x, this.cam.y, this.stage.quality === 'low',
      atEyeLevel(), !!up && !indoors && !document.hidden, this.sound);
    this.sound.ambience(this.weatherSound.update(dt, this.weather.sky, this.weather.strikes, own?.vid ? 'car' : indoors ? 'in' : 'out', beds, this.sound, this.weather.distance));
    const venue = onFoot && up ? venueAt(this.map, up) : null;
    this.venueStation = venue ? this.barTune(venue) : null;
    // Out in a park by a rink: its speakers (audio/rinkMusic.ts), fading with distance.
    const rink = !venue && onFoot && up && up.f === 0 ? rinkTune(this.map.city, up.x, up.y, this.gameMinutes) : null;
    if (rink) this.venueStation = rink.tune;
    this.venueMusic.update(dt, this.venueStation, this.sound.musicLevel * (rink?.level ?? 1), this.snotify.playing);
    const lead = this.choirNow ? this.store.all.get(this.choirNow.lead) : undefined;
    this.choirSongs.update(dt, this.choirNow, lead ?? null, disp, this.sound.musicLevel);
    this.combatDebug.metrics = this.feel.telemetry.summary();
    this.combatDebug.frame(own);
    if(own)this.fishing.reel?.draw(this.stage.scene,this.stage.camera,own,!!rod && !this.telescope.active && this.view.firstPerson,this.phone.isOpen?undefined:this.hud.root,this.map);
    const arms=own && !this.telescope.active && this.view.firstPerson && !sat && (!own.vid || boatRod) && (!!rod || depth>=SWIM_DEPTH);
    this.waterArms.show(this.stage.scene,this.stage.camera,dt,own?Math.hypot(own.vx,own.vy):0,
      arms && own ? this.fpState(own)?.who : undefined,rod?.grip,drop,own?.diveRate);
    if (this.loadingScreen && this.you && disp && this.controlsStarted) performance.mark('join-draw-start');
    if(drop>0 && eyes && this.seatView.inside && this.stage.camera.position.y<waterZ)
      this.diveView.render(this.stage,this.map,waterZ,now*.001,this.weather.sky.storm);
    else this.stage.render();
    this.telescope.restore();
    this.fpWeapon.draw(this.stage.renderer, this.stage.camera, this.stage);
    this.frames.submitted();
    if (this.loadingScreen && this.you && disp && this.controlsStarted) performance.mark('join-draw-end');
    // Call bubbles hang beside your head (upstairs: over your building, at your floor's height).
    this.talk.update(this.stage.camera, own && up ? { x: up.x, h: upH + own.alt + 2.9, y: up.y } : null);
    this.meetCard.update(this.stage.camera, own);
    this.raceHud.update(own);
    // Aim held: a crosshair out the way you're aiming. In first person or behind you on foot, it
    // marks where a shot lands (game/freeAim.ts), without a gun 30 m out.
    this.crosshair.impact(this.stage.camera, this.input.enabled && this.input.aimingNow ? this.freeAim.top : null,
      this.input.precisionRegion() === 1 ? 'HEAD' : this.input.precisionRegion() === 3 ? 'LEGS' : 'BODY');
    const lands = this.freeAim.aim;
    if (lands && own && !own.vid) this.crosshair.ahead(this.stage.camera, lands, this.input);
    else if (eyes && own && up && !own.vid) {
      this.crosshair.ahead(this.stage.camera, { x: up.x + Math.cos(this.aimAngle) * 30, h: upH + own.alt + 1.3, y: up.y + Math.sin(this.aimAngle) * 30 }, this.input);
    } else if (eyes && own && up && own.vid && seatLook() !== null) {
      // In a vehicle at eye level: where the camera looks, which is where a drive-by goes (game/steering.ts),
      // swinging with it; dimmed where your seat can't fire, rather than jumping to the edge of the arc.
      const a = own.angle + seatLook()!;
      this.crosshair.ahead(this.stage.camera, { x: up.x + Math.cos(a) * 30, h: upH + own.alt + 1.3, y: up.y + Math.sin(a) * 30 }, this.input, this.input.fireBlocked);
    } else this.crosshair.update(this.stage.camera, own && up && !this.seatView.k ? { x: up.x, h: upH + own.alt + 1.2, y: up.y } : null, this.input, this.cam.scope, this.hoverName, this.viewMode === 'top');
    this.offscreen.update(this.stage.camera, { players: this.players, meId: this.myId, at: (p) => this.playerSpot(p), me: up ?? null,
      it: this.jobs.it, follow: this.waypoint.following?.id });
    // The compass bar retains its original camera-facing behavior. Only the
    // minimap (below) uses the player's facing instead of movement velocity.
    const facing = own && disp && this.seatView.inside && this.you?.mode !== Mode.Dead
      ? (own.vid ? own.angle : cameraFacing(this.stage.camera)) : null;
    this.compass.update(facing, disp ?? { x: 0, y: 0 }, this.compassMarks);
    this.objectiveBadge.update(this.stage.camera, dt, this.you, this.jobs.objectiveAt(this.you), this.heading.job, up?.f ?? 0);
    this.updateHud(own, disp, formatHudDateTime(this.gameMinutes, this.calendarDay), sat?.angle);
    if (this.loadingScreen && this.you && disp && this.controlsStarted) {
      performance.mark('join-playable');
      window.addEventListener('keydown', this.firstKey);
      const warm = this.prepareDriver;
      this.prepareDriver = undefined;
      if (warm) {
        const compile = () => { if (this.running) warm(); };
        if (window.requestIdleCallback) window.requestIdleCallback(compile, { timeout: 5000 });
        else setTimeout(compile, 1500);
      }
      this.loadingScreen.hidden = true;
      this.conn.firstFrame();
      this.loadingScreen = null;
    }
    this.performancePanel.frame(now, this.stage.renderer.info, this.conn.rtt, this.stage.quality,
      !!own && own.vx * own.vx + own.vy * own.vy >= 1, this.you?.mode === Mode.Driver ? this.viewMode : undefined);
  }

  /** Money coming in shows its amount over you (hud/cashPop.ts). */
  private cashPops: CashPops | null = null;
  private popCash(text: string): void {
    const amount = pickupAmount(text), own = this.ownState(1);
    if (!amount || !own) return;
    const up = groundOf(own.x, own.y);
    (this.cashPops ??= new CashPops(this.hud.root, this.stage.camera)).pop(amount, up.x, up.y, heightAt(own.x, own.y) + own.alt + 3);
  }

  /** Where `pid`'s shot leaves their gun as it's drawn (scene x, y over the map, z up): yours out of
   *  your eyes is the gun in view (render/fpWeapon.ts). */
  private muzzle(pid: number, me: number): { x: number; y: number; z: number } | null {
    const fp = pid === me && this.view.firstPerson ? this.fpWeapon.muzzleAt(this.stage.camera) : null;
    return fp ? { x: fp.x, y: fp.z, z: fp.y } : this.view.muzzle(pid);
  }

  /** What the first-person weapon needs this frame: the held weapon (its row: [weapon, ammo, clip,
   *  bought, ...parts]), the reload, your pace and look, and your look for your sleeves. */
  private fpState(own: OwnState): FpState | null {
    const you = this.you, held = you?.w[you.wi], ent = you ? this.store.all.get(you.pid) : undefined;
    if (!you || you.mode === Mode.Dead || !ent) return null;
    const me = this.players.find((p) => p.id === this.myId);
    return { wi: held?.[0] ?? -1, parts: held && held.length > 4 ? held.slice(4) : [], rl: you.rl, wa: you.wa, speed: Math.hypot(own.vx, own.vy),
      yaw: this.input.fpYaw, pitch: this.input.fpPitch, aim: this.input.scoped, fire: this.input.held('fire'), optic: this.seatView.optic,
      revive: you.rv ? you.rv[1] : -1,
      who: { id: ent.data[10] || ent.id, arch: ent.data[2], color: me?.color ?? null, look: me?.look }, move: moves.at(own.pid, true) };
  }

  /** Tag: where whoever's it is now (their smooth on-screen position when known). */
  private itSpot(): { x: number; y: number } | null {
    const id = this.jobs.it;
    const p = id ? this.players.find((x) => x.id === id) : undefined;
    const e = p ? this.store.all.get(p.pid) : undefined;
    return e ? groundOf(e.x, e.y) : p ?? null;
  }

  private tags(): Map<number, PlayerTag> {
    const m = new Map<number, PlayerTag>();
    for (const p of this.players) m.set(p.pid, { name: p.name, color: p.color, look: p.look, ...(p.down ? { down: true } : {}) });
    const me = this.players.find((p) => p.id === this.myId);
    if (this.you && me) m.set(this.you.pid, { name: me.name, color: me.color, look: me.look, me: true });
    return m;
  }


  /** Your character's voice on the phone (guests and older characters get the default). */
  setVoice(v: string | undefined): void {
    this.talk.voice = cleanVoice(v);
  }

  /** Other players inside vehicles, by vehicle id. Riders drawn on a bike or open top have their own
   *  ped (and tag), so they're left out. */
  private carTags(): Map<number, PlayerTag[]> {
    const m = new Map<number, PlayerTag[]>();
    for (const p of this.players) {
      if (p.id === this.myId || !p.vid || this.store.all.has(p.pid)) continue;
      const list = m.get(p.vid) ?? [];
      list.push({ name: p.name, color: p.color });
      m.set(p.vid, list);
    }
    return m;
  }

  /** Where a player is on the map: their ped if it's drawn, else the vehicle they're in (smooth),
   *  else the player list's once-a-second position. */
  /** A moving objective's marker sits on the car or person as drawn (the objective point is the
   *  server's now; what's drawn is a moment behind): the nearest one to it, and its size. */
  private snapMark = (x: number, y: number): { x: number; y: number; size: number } | null => {
    let best: { x: number; y: number; size: number } | null = null, bd = 49;
    const me = this.players.find((p) => p.id === this.myId);
    for (const e of this.store.all.values()) {
      if ((e.kind !== EK.Veh && e.kind !== EK.Ped) || e.id === me?.pid || e.id === me?.vid) continue;
      const d = (e.x - x) ** 2 + (e.y - y) ** 2;
      if (d < bd) { bd = d; best = { x: e.x, y: e.y, size: e.kind === EK.Veh ? 6.5 : 2.6 }; }
    }
    return best;
  };

  /** Where a player is (on the map, and the height of their feet `h`, upstairs or flying included). */
  private playerSpot(p: PlayerInfo): { x: number; y: number; h: number; top?: number } {
    const e = this.store.all.get(p.pid) ?? (p.vid ? this.store.all.get(p.vid) : undefined);
    if (!e) return { x: p.x, y: p.y, h: heightAt(p.x, p.y) };
    const g = groundOf(e.x, e.y);
    // Riding: how tall what they're in stands, a head over its highest saddle (hud/playerMarkers.ts).
    const spec = p.vid ? VEHICLES[this.store.all.get(p.vid)?.data[2] ?? -1] : undefined;
    const top = spec && Math.max(spec.height, ...(spec.saddles ?? []).map((s) => s.z + 1));
    return { x: g.x, y: g.y, h: heightAt(e.x, e.y) + e.alt, ...(top ? { top } : {}) };
  }

  /** `own` where you really are (elevators, doors); `disp` where you are over the map (radar, map, route). */
  private updateHud(own: OwnState | null, disp: OwnState | null, clock: string, seatAngle?: number): void {
    const you = this.you;
    if (!you || !own || !disp) return;
    const seen = you.wl > 0;
    this.hud.update(you, clock, seen);
    this.onFire.set(you.mode !== Mode.Dead && !!((this.store.all.get(you.pid)?.data[6] ?? 0) & PF.burning));
    // Radar, place lookup and menu refresh don't need full frame rate.
    // Paint the first playable frame before the cover fades, then alternate as usual.
    if (this.hudFrame++ % 2 !== 0) return;
    const spot = this.interact.find(own.x, own.y, you, this.jailCard.cellAt(own.x, own.y));
    this.interact.current = spot;
    this.jailCard.update();
    // Once a second, countdowns in an open menu (the charge sheet's, the bail counter's: MenuRow.ticking).
    const sec = Math.floor(performance.now() / 1000);
    if (sec !== this.menuSec) { this.menuSec = sec; if (this.pane.isOpen) this.pane.refresh(); }
    const ring = this.jobs.touch(you, own);
    if (ring) this.conn.send({ t: 'job', booth: ring.id });
    // No door or counter here: someone to talk to, if they're the nearest thing (client/game/faceTalk.ts).
    const facing = this.viewMode === 'top' ? own.angle : this.input.fpYaw;
    // A weapon in your hand doesn't stop a chat; aiming it does (you're pointing it at them). Nor to
    // anyone fighting you (game/faceTalk.ts).
    const chat = spot || you.mode !== Mode.Foot || this.input.scoped ? this.faceTalk.clear() : this.faceTalk.find(own, own.alt + 2.9, facing, this.doorLeaves.facing(own.x, own.y, facing));
    // A seat to take, or get up off (client/game/seats.ts), as the action case weighs them.
    const seat = you.mode !== Mode.Foot ? (this.seats.verb = null) : this.seats.find(own);
    // Build mode, or a thing of yours to pick up (game/build.ts).
    const aim = this.viewMode === 'top' && this.input.mouseActive ? this.cam.screenToWorld(this.input.crosshair().x, this.input.crosshair().y) : null;
    const build = this.builder.prompt(own, aim, this.interiors.openIndex,this.profile.build ?? [], you.mode === Mode.Foot && !spot && !chat && !seat);
    this.downNear = downedInReach(you, own, this.players, this.myId, (p) => this.store.all.get(p.pid) ?? p, this.store.all.values());
    const trainer = you.mode === Mode.Driver && VEHICLES[you.vt]?.movement === 'plane';
    const airspeed = Math.hypot(own.vx,own.vy);
    let flight = '';
    if (trainer && !this.pane.isOpen && !this.bigMap.isOpen && !this.phone.capturing) {
      const key = (id: 'climb' | 'descend') => this.input.pad.active
        ? padButtonName(this.input.pad.buttonFor(id)) : keyName(this.input.bindings.keys(id)[0] ?? '');
      const phase = trainerPhase(own.alt,airspeed,you.climbRate ?? 0);
      const hint = own.alt > 0 ? `${key('climb')} climb · ${key('descend')} descend · Land straight at 40–65 mph`
        : `Hold ${key('climb')} at 52 mph to lift off · Brake to stop`;
      flight = `${phase}   ·   ${Math.round(airspeed*2.23694)} mph   ·   ${Math.round(own.alt*3.28084)} ft\n${hint}`;
    }
    const sortie = you.flightJob;
    if (flight && sortie) {
      const dx = sortie.x-own.x, dy = sortie.y-own.y;
      const angle = Math.atan2(dy,dx)-own.angle;
      const turn = Math.round(Math.atan2(Math.sin(angle),Math.cos(angle))*180/Math.PI);
      const course = Math.abs(turn)<6 ? 'Ahead' : (turn<0 ? 'Left ' : 'Right ')+Math.abs(turn)+'°';
      const target = sortie.step<3 ? (sortie.step+1)+'/3 '+sortie.label+' · 100 ft minimum' : sortie.label;
      const load = sortie.kind==='charter' ? 'Charter · 1 passenger' : 'Cargo · 3 crates';
      flight += '\n'+load+' · '+sortie.remaining+' s left\n'+target+' · '+course+' · '+Math.round(Math.hypot(dx,dy)*3.28084)+' ft';
    }
    const border=own.vid?edge(this.map.city,own.x,own.y):undefined;
    const course=own.vid && VEHICLES[you.vt]?.movement==='boat' && this.map.city.edge==='sea'
      ? (openOcean(waterAt(this.map,own.x,own.y),own.x,own.y)?seaCourse(own.x,own.y):'') : border && border.d>0 ?
        (border.road?'Interstate':border.exit.kind)+' · '+border.exit.side+
        (border.exit.kind==='mountains' && VEHICLES[you.vt]?.movement==='plane' && own.alt<72 ?
          ' · Climb above 237 ft to cross' : own.vx*Math.cos(bearing(border.exit.side))+own.vy*Math.sin(bearing(border.exit.side)) < -1
            ? ' · Approaching town' : ' · Turn back for town') : '';
    if (you.mode===Mode.Foot && !you.down && swimming(this.map,own) && !this.pane.isOpen && !this.bigMap.isOpen && !this.phone.capturing) {
      const key=(id:'jump'|'crouch')=>this.input.pad.active
        ? padButtonName(this.input.pad.buttonFor(id==='crouch'?this.input.diveButton:id))
        : keyName(gameKeys(this.input.bindings,id,this.input.keyboardCaptured(),false)[0]??'');
      const [drop,,air,recover]=this.predict.body.dive??you.dive??[0,0,BREATH,false];
      const hint=recover ? (drop>0?'Low air · Surfacing':'Catch your breath · Release dive') :
        'Hold '+key('crouch')+' to dive · '+key('jump')+' to rise';
      flight=(drop>0 || air<BREATH ? Math.max(0,(drop-.36)*3.28084).toFixed(1)+' ft · Air '+Math.ceil(air*100/BREATH)+'%\n' : '')+hint;
    }
    if(!flight && !this.pane.isOpen && !this.bigMap.isOpen && !this.phone.capturing && floodHead(this.map.city) && own.alt<.3 &&
        (!own.vid || roadBody(VEHICLES[you.vt]))){
      const water=floodDepth(this.map,own.x,own.y);
      flight=water>0 ? 'Floodwater · '+Math.ceil(water*39.37)+' in · '+(you.stalled?'Engine stalled · Wait for shallower water or tow':water>=CLOSED?'Turn back':'Slow down') :
        'Coastal flooding · Check map for road closures';
    }
    const keel=own.vid && VEHICLES[you.vt]?.movement==='boat' ? soundings(this.map,{...own,payload:you.payload},VEHICLES[you.vt]) : '';
    const fieldPrompt = this.fields.driverPrompt(this.map.city, own);
    const freeOnFoot = you.mode === Mode.Foot && own.alt <= .2 && !swimming(this.map,own) && !you.down && !this.pane.isOpen && !this.builder.active && !this.downNear;
    const pier = port(this.map.city);
    this.byPier = freeOnFoot && !!pier && Math.hypot(own.x - pier.x, own.y - pier.y) <= 3;
    const sailing = this.byPier || you.voyage ? voyagePrompt(this.gameMinutes, !!you.voyage) : '';
    this.hud.setFlight(flight ? [flight,course].filter(Boolean).join('\n') : [sailing, keel, course, this.fleet.course(own, !!you.workboat)].filter(Boolean).join('\n'));
    this.byLine = freeOnFoot && this.lineView.near(own.x, own.y);
    this.fieldSite = freeOnFoot ? fieldAt(this.map.city, own.x, own.y) : undefined;
    const nearbyFish = freeOnFoot ? (atYard(this.map.city,own.x,own.y) ? 'Boatyard' : this.fishing.near(this.map,own.x,own.y)) : undefined;
    this.fishAction=nearbyFish;
    const barn = freeOnFoot ? this.doorLeaves.barnPrompt(own.x,own.y,facing) : null;
    const prompt = this.fishing.reel?.fishing || this.pane.isOpen || righting.body(you.pid) !== null ? null // (helping a robot up: game/righting.ts)
      : this.downNear ? revivePrompt(this.downNear, you)
      : barn ? barn
      : this.telescope.near ? 'Look through tripod'
      : you.mode===Mode.Foot && own.alt<=.3 && launchAt(this.map,own.x,own.y) ? 'Launch public skiff'
      : you.workboat ? 'Fishing boat'
      : you.mode===Mode.Driver && VEHICLES[you.vt]?.movement==='boat' && airspeed<3 && slipAt(this.map,own.x,own.y) ? 'Tie up and step off'
      : trainer && sortie ? 'Flight options'
      : trainer ? (own.alt <= 0 && airspeed < 1 ? (you.ownPlane ? 'Store Skylark' : 'Return trainer') : null)
      : you.mode === Mode.Foot && atDesk(this.map.city,own.x,own.y) ? 'Flight school & hangars'
      : sailing ? (you.voyage ? 'Ticket and crew duties' : 'Tickets, cargo and wages')
      : this.byLine ? 'Swiftbox sorting line'
      : fieldPrompt ? fieldPrompt
      : this.fieldSite ? (this.fieldSite.buyer ? 'Grain buyer' : 'Work wheat field')
      : this.fishAction ? this.fishAction
      : this.builder.active ? build
      : this.seats.verb === 'stand' ? chat ?? seat
      : this.seats.verb === 'sit' && !spot && (!chat || this.faceTalk.rain) ? seat
      : this.interact.promptText(spot, this.owners, this.profile) ?? chat ?? seat ?? build;
    const ballKey = !prompt && freeOnFoot && you.snowball ? this.input.bindings.keys('snowball')[0] : undefined;
    if (ballKey) this.hud.setPrompt('Throw snowball', keyName(ballKey));
    else this.hud.setPrompt(prompt);
    // Touch: one chip for whatever the action would do now (the E prompt's place without its
    // district, someone to talk to, or getting in/out). Hidden while the phone has the screen. Down,
    // held to respawn (systems/revive.ts).
    const riding = you.mode === Mode.Driver || you.mode === Mode.Passenger;
    this.touchLabel = you.down ? 'Hold to respawn'
      : this.pane.isOpen || this.bigMap.isOpen || this.phone.capturing ? null : trainer || you.workboat ? prompt : riding ? 'Get out'
      : you.mode !== Mode.Foot ? null : prompt?.split(', ')[0] ?? (vehicleNear(this.store, own.x, own.y) ? 'Get in' : null);
    this.touch.update();
    this.interact.tick(own.x, own.y);
    this.interact.garagePads(own.x, own.y, Math.hypot(own.vx, own.vy), you, (place) => verbOf(place.verb)?.tunes ? this.openPaint(place)
      : SERVICES[place.spec].verb === 'mechanic' ? this.openMechanic(place)
      : this.interact.openService(place, () => this.you!, (kind, id, at) => this.conn.send({ t: 'buy', kind, id, place: at }), () => this.bag));
    this.pane.refresh();
    const ctx = this.hud.radar.getContext('2d', { willReadFrequently: true })!;
    const range = own.vid && VEHICLES[you.vt]?.movement==='boat' ? 280 : own.vid ? 260 : 170;
    const hostiles = you.wl > 0 ? lawUnits(this.store) : [];
    const owned = new Set(this.profile.owned);
    const wp = this.waypoint, fol = wp.following, fp = fol && this.players.find((p) => p.id === fol.id);
    // A waypoint that follows a player moves with them; it's cleared if they leave the game.
    const told = wp.track(fp ? this.playerSpot(fp) : null);
    if (told === 'gone') { this.hud.notify(`${fol!.name} left the game: waypoint cleared`, 'info'); this.conn.send({ t: 'waypoint', at: null }); }
    else if (told) this.conn.send({ t: 'waypoint', at: [told.x, told.y] });
    wp.update(disp);
    const job = this.jobRoute;
    job.update(you.mt ? { x: you.mt[0], y: you.mt[1] } : null, disp);
    const marks = this.waypointMarks(wp, disp, you.vid);
    if (sortie) marks.push({point:{x:sortie.x,y:sortie.y},route:[],color:'#ffbe38'});
    const race = currentRace(), driver = race?.street && race.cars.find(c => c.pid === this.myId);
    if (race?.street && driver && !driver.done && (race.phase === "grid" || race.phase === "racing")) {
      const gate = race.street.gates[driver.gate ?? 0];
      if (gate) marks.push({ point: gate, route: [], color: "#ff982d" });
    }
    // Job blips, a red marker on any of your businesses a gang is leaning on, and (tag) whoever's it.
    const blips = [...this.jobs.blips(you), ...this.story.blips(), ...(this.profile.trouble ?? []).map(([id]) => {
      const p = this.map.city.properties[id];
      return { x: p.x, y: p.y, color: '#ff3b30', shape: 'star' as const, kind: 'trouble' as const, label: `${p.name}: a gang is leaning on it` };
    }), ...(this.profile.places ?? []).map(([x, y, kind, name]): Blip => ({ x, y, color: BLIP_KIND.yours.color, shape: 'dot', kind: 'yours',
      glyph: kind === 'firm' ? FIRM_GLYPH : BLIP_KIND.yours.glyph, label: `${name} · yours` }))];
    if (this.flyover) blips.push({ ...this.flyover, color: '#ffdc55', shape: 'star', label: 'Nicky Claus' });
    if (this.salvage) blips.push({ ...this.salvage, color: '#ff982d', shape: 'star' });
    const it = this.itSpot();
    if (it && this.jobs.it !== this.myId) blips.push({ x: it.x, y: it.y, color: '#ff2a2a', shape: 'star' });
    if (!this.allVenues) this.refreshCardMarks();
    // In first/chase views the radar follows your facing rather than velocity,
    // even when standing still or strafing. The camera orbit does not steer it.
    // Top-down remains north-up, with its original character-arrow direction.
    this.radar.heading = this.viewMode === 'top' ? own.angle : radarFacing(own, this.input.fpYaw, seatAngle);
    this.radar.works = you.works;
    // Looking down on the city, the radar keeps north up like the view does (game/radarSettings.ts).
    this.radar.northUp = this.viewMode === 'top';
    this.radar.drawRadar(ctx, 220, disp.x, disp.y, this.radar.heading, range, this.players, this.myId, owned, hostiles, blips, marks, job.route, this.cardMarks, you.transit, you.towTruck, you.heavyTowTruck, you.yardTractor, this.bigMap.hidden);
    // How far you've to go (by road where there's a route; close by, as the crow flies, since the
    // route runs out to the middle of the street and back): the objective badge shows it.
    const far = (to: Pt | null, route: Pt[]) => {
      if (!to) return null;
      const straight = Math.hypot(to.x - disp.x, to.y - disp.y);
      return route.length > 1 && straight > CROW_M ? route.reduce((s, p, i) => (i ? s + Math.hypot(p.x - route[i - 1].x, p.y - route[i - 1].y) : 0), 0) : straight;
    };
    this.heading = { waypoint: far(wp.point, wp.route), job: far(you.mt ? { x: you.mt[0], y: you.mt[1] } : null, job.route) };
    this.compassMarks = compassMarks({ me: disp, marks, waypointFar: this.heading.waypoint, objective: you.mt ? { x: you.mt[0], y: you.mt[1] } : null,
      objectiveFar: this.heading.job, blips: blips.filter((b) => b.kind || b.shape !== 'star'), pins: this.compassPins, room: this.settings,
      players: this.players.filter((p) => p.id !== this.myId).map((p) => ({ ...this.playerSpot(p), color: p.color, name: p.name, it: p.id === this.jobs.it })) });
    if (this.bigMap.isOpen) {
      this.bigMap.draw({ me: { x: disp.x, y: disp.y, angle: own.angle }, players: this.players, meId: this.myId, owned, owners: this.owners,
        towTruck: you.towTruck, heavyTowTruck: you.heavyTowTruck, yardTractor: you.yardTractor, transit: you.transit, works: you.works, blips, waypoint: wp.point, marks, jobRoute: job.route, cards: this.cardMarks });
    }
  }

  /** Routes to riders' waypoints, by player id (re-planned as you go). */
  private mateRoutes = new Map<number, JobRoute>();
  private graveRoute?: JobRoute;
  /** Roads to things on their way to you: your called car, your delivery order's robot. */
  private comingRoutes: JobRoute[] = [];

  /** Waypoints to draw: yours, and those of the other players riding in your vehicle, each in its
   *  owner's color with a road route from where you are. */
  private waypointMarks(wp: Waypoint, from: { x: number; y: number }, vid: number): Mark[] {
    const mine = this.players.find((p) => p.id === this.myId);
    const marks: Mark[] = wp.point ? [{ point: wp.point, route: wp.route, color: mine?.color ?? '#ff4fd8', follow: wp.following?.id }] : [];
    const seen = new Set<number>();
    for (const p of this.players) {
      if (p.id === this.myId || !vid || p.vid !== vid || !p.wp) continue;
      let r = this.mateRoutes.get(p.id);
      if (!r) this.mateRoutes.set(p.id, r = new JobRoute(this.map.city));
      const point = { x: p.wp[0], y: p.wp[1] };
      r.update(point, from);
      marks.push({ point, route: r.route, color: p.color });
      seen.add(p.id);
    }
    for (const id of this.mateRoutes.keys()) if (!seen.has(id)) this.mateRoutes.delete(id);
    // Where your things lie since you died.
    const g = this.bag?.grave;
    const gr = this.graveRoute ??= new JobRoute(this.map.city);
    gr.update(g ? { x: g[0], y: g[1] } : null, from);
    if (g) marks.push({ point: { x: g[0], y: g[1] }, route: gr.route, color: GRAVE_COLOR, grave: true });
    // Things on their way to you, and the road each is coming by: your called car driving up, your
    // delivery order's robot walking it over.
    for (const [i, [at, color, dots]] of ([[this.you?.cc, CAR_COLOR, false], [this.you?.oc, ORDER_COLOR, true]] as const).entries()) {
      const r = this.comingRoutes[i] ??= new JobRoute(this.map.city);
      r.update(at ? { x: at[0], y: at[1] } : null, from);
      if (at) marks.push({ point: { x: at[0], y: at[1] }, route: r.route, color, ...(dots ? { dots } : {}) });
    }
    return marks;
  }

  /** Talking to someone who serves a place (a dealer's salesman): the place whose room they're in. */
  private serveAt(at: { x: number; y: number }): void {
    const i = this.map.city.interiors.find((r) => !r.property && SERVICES[r.place.spec]?.clerk &&
      at.x >= r.room.x0 && at.x <= r.room.x1 && at.y >= r.room.y0 && at.y <= r.room.y1);
    if (i) this.openShop(i.place);
  }

  /** Shops with a counter (gun shop, dealership): you step up to it (controls off) till you walk out. */
  private openShop(place: Place): void {
    if (this.shop.isOpen || !this.you) return;
    const stock = SERVICES[place.spec].stock ?? [];
    const send = (kind: BuyKind, id: string) => this.conn.send({ t: 'buy', kind, id, place: place.id });
    const close = () => { this.input.enabled = true; };
    this.input.enabled = false;
    this.input.release();
    if (place.verb === 'gunshop') this.shop.open(gunShop({ shop: place.name, stock, you: () => this.you, gear: () => this.bag, buy: send, close }));
    else this.shop.open(dealerShop({ shop: place.name, stock, you: () => this.you, buy: (id) => send('vehicle', id), close }));
  }

  /** A workbench (a gun shop's, or "Modify" at a place of yours): the gunsmith screen, controls off. */
  private openSmith(where: string, gun?: number): void {
    if (this.smith.isOpen || !this.you) return;
    this.input.enabled = false;
    this.input.release();
    this.smith.open({ where, gun, gear: () => this.bag, send: (m) => this.conn.send(m), close: () => { this.input.enabled = true; } });
  }

  /** Mechanic: the car goes up on the stand in the showroom (hidden on the street, controls off). */
  private openMechanic(place: Place): void {
    const you = this.you;
    if (!you?.vid || you.vt < 0 || this.shop.isOpen) return;
    const vid = you.vid;
    this.view.hiddenVehicle = vid;
    this.input.enabled = false;
    this.input.release();
    this.shop.open(mechanicShop({ shop: place.name, type: you.vt, color: this.store.all.get(vid)?.data[6] ?? 0, you: () => this.you,
      buy: (part) => this.conn.send({ t: 'buy', kind: 'repair', id: part, place: place.id }),
      close: () => { this.view.hiddenVehicle = 0; this.input.enabled = true; } }));
  }

  /** Paint shop: the car goes into the garage (hidden on the street, controls off) till it's done. */
  private openPaint(place: Place): void {
    const you = this.you;
    if (!you?.vid || this.garage.isOpen) return;
    const vid = you.vid;
    this.view.hiddenVehicle = vid;
    this.input.enabled = false;
    this.input.release();
    const pit = verbOf(place.verb)?.tunes === 'pit';
    const site = pit && this.map.city.circuits?.find((c) => c.lot === place.lot && c.service === place.spec);
    this.garage.open({ pit, classes: SERVICES[place.spec].circuit?.racing?.classes, shop: pit ? 'Pit tuning' : place.name, type: you.vt, price: SERVICES[place.spec].price ?? 500, wanted: you.wl > 0,
      // A race can move the driver to the starting grid while the garage is open.
      stillHere: site ? () => this.you?.vid === vid && this.you.mode === Mode.Driver && inPitBox(site, this.you.body[0], this.you.body[1]) : undefined,
      color: () => this.store.all.get(vid)?.data[6] ?? 0, cash: () => (this.you?.cash ?? 0) + (this.you?.bank ?? 0), mods: () => this.you?.vmods,
      buy: (kind, id) => this.conn.send({ t: 'buy', kind, id, place: place.id }),
      close: () => { this.view.hiddenVehicle = 0; this.input.enabled = true; } });
  }

  changeTown(){
    const sky={...this.weather.sky};
    const canvas=this.stage.renderer.domElement;
    this.leave(true);
    // Instance owners, table numbers and flights are local to a town.
    restartSeason();
    clearDetail();
    clearHidden();
    clearCuts();
    clearCabinets();
    clearArcade();
    clearKeno();
    clearJukebox();
    clearFlights();
    this.stage.dispose();
    this.stage.renderer.forceContextLoss();
    const next=document.createElement('canvas');
    next.id='view';
    canvas.replaceWith(next);
    this.hud.root.replaceChildren();
    this.hud.root.hidden=true;
    return {view:this.viewMode,sky};
  }

  private leave(travelling=false): void {
    this.border.show(this.conn,'');
    this.phone.close();
    for(const control of [this.input,this.touch,this.bigMap,this.console,this.tables,this.inventory])control.events.abort();
    this.fishing.equip();
    stopCabinet();
    this.keyboardMode.dispose();
    this.performancePanel.remove();
    this.objectiveBadge.remove();
    this.compass.remove();
    this.ground.far?.stopWorker();
    this.combatDebug.dispose();
    window.removeEventListener('keydown', this.firstKey);
    this.frames.dispose();
    this.weather.dispose();
    this.telescope?.dispose();
    this.hockey?.dispose();
    this.snowballs.dispose();
    this.corn.dispose();
    this.fireworks.dispose();
    this.view.dispose();
    this.inspect.remove();
    this.running = false;
    this.soundtrack.stop();
    this.venueMusic.stop();
    this.vendorMusic.dispose();
    this.choirSongs.stop();
    this.conn.close();
    this.radio.dispose();
    this.snotify.dispose();
    this.sound.dispose();
    if(!travelling)this.onLeave();
  }
}
