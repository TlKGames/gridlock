// Runtime entity records for the server simulation.
import type { CharacterSave, CharLook, PedArchetype, VehicleSpec } from '../../shared/packs';
import type { InputMsg, Mode, PlayerNet } from '../../shared/protocol';
import type { Body, Controls, TrailerMotion } from '../../shared/sim/physics';
import type { Parts } from '../../shared/sim/parts';
import type { Rng } from '../../shared/rng';

/** `bought`: a player's own (bought at a counter, or their starting kit): kept when they die. A gun
 *  they picked up isn't, and is left on the body. */
/** A gun in hand or in gear: its rounds, and the parts fitted to it (item indices, one a slot:
 *  shared/weaponParts.ts). */
export interface HeldWeapon { w: number; ammo: number; clip: number; bought?: true; parts?: number[] }

export type TaskName = 'wander' | 'stand' | 'flee' | 'attack' | 'arrest' | 'drive' | 'pursue' | 'respond'
  | 'revive' | 'extinguish' | 'return' | 'cower' | 'guard' | 'surrender' | 'chat' | 'treat' | 'pee' | 'none';

export interface DriveState {
  serviceRoads?: number[];
  /** Turning into this street, take this lane (a plow working its lanes one by one: systems/roadCrew.ts). */
  laneFor?: { seg: number; lane: number };
  patrolTarget?: {x:number;y:number};
  merging?: boolean;
  curbBlocker?: number;
  borrowedLane?: boolean;
  wideTurn?: boolean;
  junctionWait?: number;
  blocker?: number;
  stoppedSince?: number;
  sampledAt?: number;
  lastTrafficStop?: { reason: string; blocker?: number; at: number; duration: number };
  lastPass?: { reason: string; at: number };
  pts: { x: number; y: number; stop?: number; hx?:number; hy?:number; crossingPoints?: number; lanes?: number; axis?: 'h' | 'v' }[];
  seg: number; dir: 1 | -1; lane: number;
  route: number[];          // node ids remaining (route mode)
  routeT: number;
  stuckT: number;
  reverseT: number;
  honkT: number;
  blockT: number;           // time spent blocked by something ahead
  passing: number;          // id of the stationary obstacle being passed
  retryBypassAt?: number;  // earliest retry after an unsafe steering arc
  bypassT: number;          // > 0 while steering around a blockage
  yieldT: number;           // > 0 while pulled over for a siren (counts down once it's gone)
  pullT: number;            // how long we've been pulling over (ease to the curb, then stop)
  why: string;              // what limited speed this tick (diagnostics)
}

export interface Ai {
  task: TaskName;
  t: number;                // time spent in task
  think: number;            // countdown to next perception tick
  target: number;           // entity id
  tx: number; ty: number;   // goal point
  block: number; corner: number; cdir: 1 | -1; crossing: 'none' | 'waiting' | 'walking';
  drive: DriveState | null;
  /** `pose`: how they pass the time once there (dancing, sitting; packs/types PostPose). `doing`: what
   *  the system that put them there has them doing, in words (game/activity.ts): "Dealing cards".
   *  `exact`: walked right onto, as a posed spot is (someone standing beside you to talk). `run`: run
   *  there, not walk (someone making a break for it). `straight`: the way there's already known to
   *  be clear (missions/floorPath.ts), so straight at it. `via`: points walked through on the way
   *  there, in order (a way laid clear: a camp's, game/campLife.ts), each dropped as it's reached. */
  post: { x: number; y: number; angle: number; pose?: import('../../shared/packs/types').PostPose; doing?: string; exact?: boolean; run?: boolean; straight?: boolean;
    via?: { x: number; y: number }[] } | null;
  /** Someone at their post turned to talk with (systems/meet.ts): who, and until when (world time),
   *  they face instead of the post's way (tasks.ts standAt). */
  heed?: { id: number; until: number };
  /** Under a truce for a job (a sit-down: missions/sitDown.ts): a gang member who won't jump players
   *  on sight however little his gang thinks of them. He still fights back. */
  truce?: boolean;
  squad: number;            // dispatch squad id, 0 none
  crew: number;             // vehicle this ped crews (cops, medics), 0 none
  panicT: number;
  enemy: number;            // ped id this ped holds a grudge against
  enemyT: number;
  workT: number;
  /** Peeing (ai/relief.ts): the way to face, at the wall. */
  face?: number;
  /** In a gun fight (ai/combat.ts): bursts, cover, the wind-up. */
  fight?: import('./ai/combat').Fight;
  /** A paramedic's gurney run for a patient too badly hurt to get up where they lie (ai/gurney.ts). */
  gurney?: import('./ai/gurney').GurneyRun;
}

export interface Ped {
  id: number;
  kind: 'ped';
  walkDeferred?: boolean; // transient AI scheduling state
  arch: number;
  spec: PedArchetype;
  faction: string;
  body: Body;
  ctl: Controls;
  hp: number; armor: number;
  dead: boolean; deadT: number;
  down: number;             // knocked-down timer
  /** Draws from a stream of its own, not the world's (a road crew's: game/ownRng.ts). */
  ownRng?: Rng;
  /** Reeling from a blow (s): can't act, slides with the knock (shorter than being floored). */
  stagger?: number;
  /** The last few blows this ped landed: on whom and when, for a combo that floors them. */
  combo?: { target: number; hits: number; t: number };
  /** A melee swing under way (combat/melee.ts); the side the last one came from (fists alternate);
   *  an NPC meaning its next swing to be a heavy one (ai/tasks.ts). */
  swing?: import('./combat/melee').SwingState;
  lastSide?: number;
  heavyWish?: boolean;
  /** An NPC holding its guard up (a player's is Aim held), and when a broken guard can go back up
   *  (combat/meleeGuard.ts). */
  guardWish?: boolean;
  guardOffT?: number;
  burning: number;          // seconds left on fire
  burnOwner?: number;       // ped who last ignited this fire
  weapons: HeldWeapon[];
  wi: number;
  /** The weapon (WEAPONS index) held getting in at the wheel, swapped for a one-handed one there,
   *  given back getting out (combat/driverGun.ts). */
  heldOnEntry?: number;
  /** At the wheel aiming over to the far side: the gun arm across the passenger's seat (shared/sim/leanOut.ts
   *  armAcross, kept with its swap's slack; undefined out of the seat or not aiming). */
  armAcross?: boolean;
  fireCd: number; reloadT: number;
  weaponAction?: import('./combat/weaponActions').OwnedAction;
  weaponSeen?: HeldWeapon;
  outcomeFinalized?: boolean;
  /** How far their gun's climbed and drifted with recoil, and how hot sustained fire has it
   *  (shared/sim/recoil.ts). */
  recoil?: import('../../shared/sim/recoil').Recoil;
  trigger: boolean; triggerPrev: boolean;
  /** Players: aiming on purpose this tick (BTN.aim), as a hold-up needs. */
  aimHeld?: boolean;
  /** A passenger leaning out to shoot (shared/sim/leanOut.ts): sent to clients till then (world time),
   *  so they're seen sliding back in (systems/snapshot.ts). */
  leanUntil?: number;
  /** At the wheel: their arm's out of the window, the gun in it, till then (world time), a moment
   *  after their last shot (shared/sim/leanOut.ts ARM_HOLD). */
  armUntil?: number;
  /** Players with a thrown weapon out: how far they're aiming to throw, a share of its range (0..1;
   *  0 none asked), and while
   *  the trigger's held, the weapon (`wi`) being readied and since when (world time), its fuse
   *  running all the while (combat/throwing.ts). */
  throwAt?: number;
  cook?: { wi: number; since: number; owner: HeldWeapon };
  /** Players: aiming at eye level (BTN.steady): walking slower with a tighter spread (shared/sim/recoil.ts). */
  steady?: boolean;
  /** Authoritative held crouch stance on foot (shared/sim/combatStance.ts). */
  crouched?: boolean;
  crouchAmount?: number;
  coverSide?: number;
  coverHug?: number;
  coverState?: import('../../shared/sim/coverIntent').CoverState;
  /** AI's next stance request, cleared when its attack task ends. */
  coverCrouch?: boolean;
  aimRegion?: 1 | 2 | 3;
  /** Players at eye level on foot (BTN.eye): the aim tipped down (rad, - up); shots follow it
   *  (shared/sim/aimRay.ts). Undefined: level, as from above. */
  manualAim?: boolean;
  aimPitch?: number;
  busTrip?: { from: number; to: number; entrance: import('./ai/commute').Destination };
  railTrip?: { from: number; to: number; entrance: import('./ai/commute').Destination };
  commute?: import('./ai/commute').Destination;
  duty?: string;
  collectingVin?: string;
  arrivedAt?: number;
  outside?: import('./outsideWorkers').OutsideWorker;
  npcName?: string;
  npcGender?: 'male' | 'female';
  /** Players (room profile keys) who've talked with someone who's nobody's resident (systems/meet.ts;
   *  a resident keeps it on the census, Resident.met). */
  metBy?: string[];
  resident?: import('./census').Resident;
  /** Only visible traits and the walking multiplier, cached on binding. */
  residentFlags?: number;
  walkFactor?: number;
  /** Players: the seat they've sat down on (systems/seating.ts). */
  sitAt?: import('../../shared/world/interiors').Spot;
  /** Holding a box in both arms (a story delivery: game/story/verbs/deliver.ts). */
  carrying?: boolean;
  aim: number;
  cash: number;
  vehicle: number; seat: number;
  player: Player | null;
  ai: Ai | null;
  lastHitBy: number; lastHitT: number;
  persistent: boolean;
  revived: boolean;
  /** Down too badly for a paramedic to get up where they lie: the gurney and the hospital
   *  (ai/gurney.ts; set as they fall, combat/damage.ts). */
  badlyHurt?: boolean;
  /** A paramedic wheeling the gurney (ai/gurney.ts); on the patient, the paramedic wheeling them on it. */
  wheeling?: boolean;
  onGurney?: number;
  /** A kid crying (heard by everyone near), and one down beside a parent's body, kicking and
   *  screaming (kids/kidMinds.ts; PF.cry, PF.grief). */
  crying?: boolean;
  grieving?: boolean;
  /** A kid out caroling, holding a lit candle (kids/choir.ts; PF.candle). */
  candle?: boolean;
  swimT: number;
  /** On a rink in skates (systems/rinks.ts): 1 on ice, 2 on a roller court; moves by sim/skate.ts. */
  skating?: 0 | 1 | 2;
  jumpT: number;            // seconds left in a move off the ground (cars pass under: contacts.ts)
  /** A jump, climb, vault, hood slide or drop under way (shared/sim/parkour.ts; systems/parkour.ts). */
  move?: import('../../shared/sim/parkour').Move | null;
}

export interface Vehicle {
  crossing?:boolean;
  awaitingDriver?:boolean;
  flightSlot?: number;
  fuel?: number;
  pump?: import('../../shared/protocol').YouState['pump'];
  towedBy?: number;
  liftedEnd?: 1 | -1; // End held by the wheel lift, positive for the front axle.
  forkReach?: number; // Deployed axle cradle, meters behind the cab center.
  forkHeight?: number;
  wheelLoad?: number; // Entity rolling behind a heavy wrecker.
  recoveryPose?: { x: number; y: number; angle: number }; // Next low-speed maneuver step.
  holdKg?: number; // derived from the live commercial manifest
  cargoMask?: number;
  voyageDock?: import('../../shared/voyage').Pier;
  skipper?: string;
  publicService?: boolean;
  /** Temporary circuit state, never part of a saved registration. */
  raceLoaner?: boolean;
  raceLimit?: number;
  raceReserved?: boolean;
  stationLot?: number;
  /** Where a service vehicle's headed; `stop`: pulling up there at the curb (a delivery). */
  serviceGoal?: {x: number; y: number; returning?: boolean; stop?: boolean; bay?: {x:number;y:number;angle:number}};
  /** A road crew truck at work (systems/roadCrew.ts): no faster than this (m/s), at work
   *  (`work`) while it's clearing streets, and counted as traffic. */
  crawl?: number;
  serviceParked?: boolean;
  waitingForCrew?: boolean;
  recoveryDriver?: number;
  feeder?: { next: number; dwell: number };
  vin: string;
  lock?: import('./vehicleLocks').DoorLock; // dealer stock before registration
  authorizedDriver?: number;
  departureBay?: number;
  parkingTarget?: { index?: number; spaces?: number[]; x: number; y: number; angle: number; lot: number };
  id: number;
  kind: 'veh';
  type: number;
  spec: VehicleSpec;
  body: Body;
  ctl: Controls;
  color: number;
  hp: number;
  burning: number;          // -1 not burning, else seconds on fire
  /** Seconds of burnout the tires have taken, cooling off between (systems/burnout.ts). */
  burnT?: number;
  /** Its mechanical parts besides the engine (its hp): shared/sim/parts.ts. Hits wear them
   *  (combat/parts.ts), a mechanic fixes them (systems/mechanic.ts). */
  parts: Parts;
  /** The snow and wet under it last tick (shared/sim/snow.ts surface code; systems/roadSnow.ts). */
  surface?: number;
  /** How hot its engine runs (0..1) with a leaking radiator, and whether its driver's been told
   *  (systems/overheat.ts). */
  heat?: number; heatTold?: boolean;
  wrecked: boolean; wreckT: number;
  seats: number[];          // ped ids, 0 = empty; seat 0 drives
  siren: boolean;
  turret: number;           // absolute angle
  fireCd: number;
  vw: number;               // selected vehicle weapon
  owner: number;            // player id for garage cars
  persistent: boolean;
  sinkT: number;
  idleT: number;
  tie?: {x:number;y:number;angle:number};
  spot: number;             // parking/fixed spot key that spawned it, -1 none
  stolenBy: number;         // player id who stole it (for chop shop)
  horn: boolean;
  /** A vendor (spec.customers): its music playing (the horn switches it), and who's lined up at it (ai/treats.ts). */
  tune?: boolean;
  /** A work vehicle (spec.works) at work: a plow's blade down, its spreader and a sweeper's brooms
   *  turning, the beacons flashing (the horn switches it). */
  work?: boolean;
  served?: Set<number>;
  line?: number[];
  /** Its radio's station once someone riding in it retunes it (-1 off); until then the station
   *  it came tuned to (picked on the client from its id). */
  radio?: number;
  trailerMotion?: TrailerMotion; // the trailer's yaw rate and velocity (shared/sim/trailerBody.ts)
  plannedTrailer?: number; // Heading checked with the cab during a yard shunt.
  trailer: number;         // articulated trailer heading (semis), else = body angle
  jackknifed?: boolean;    // trailer folded against the cab and the driver told (systems/trailers.ts)
  /** A mount's wind: seconds of gallop it has left (spec.stamina); `blown` once it ran out, until
   *  it has back enough (systems/mounts.ts) to gallop again. */
  stamina: number;
  blown: boolean;
  /** A mount called by this player (their id) is coming to them (systems/mounts.ts); 0 = not. */
  calledBy: number;
  /** An animal a story mission moves itself (a guard dog, story/verbs/guard.ts): it goes under its
   *  own power, and doesn't graze. */
  scripted?: boolean;
  /** Its back doors (spec.cargoDoors, systems/cargoDoors.ts): bullets they've taken, whether they've
   *  swung open, how much is still in it, and the pickups that fell out of it (still lying there or
   *  not). */
  doorHits?: number;
  doorsOpen?: boolean;
  cargoLeft?: number;
  spilled?: number[];
  /** Spooked (systems/mounts.ts): seconds left rearing, then bolting away from (boltX, boltY). */
  rearT: number;
  boltT: number;
  boltX: number;
  boltY: number;
  /** A horse's fitted tack (shared/tack.ts), which goes wherever it goes; on its registration too.
   *  `calmUntil`: game minute it keeps its nerve till (a treat); `ledBy`: the player leading it on
   *  foot (systems/tack.ts: nothing on its head to ride it by). */
  tack?: import('../../shared/tack').HorseTack;
  calmUntil?: number;
  ledBy?: number;
  /** Damage taken on each side (front, rear, left, right), in hit points: what the model shows as
   *  dents, broken lamps and glass (combat/damage.ts damageLevels). */
  dents: number[];
  /** What a tuning garage has done to it (shared/garage.ts): its parts, and the paint a player's own
   *  car keeps; on its registration too. Absent: as it came. */
  mods?: import('../../shared/packs/garageTypes').CarMods;
}

export interface Projectile {
  id: number;
  kind: 'proj';
  weapon: number;
  owner: number;            // ped id
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  angle: number;
  life: number;
  fuse: number;
  /** Source vehicle captured at launch, never inferred from the owner after a seat change. */
  launchVehicle?: number;
}

export interface Pickup {
  gift?: { start: number; x: number; y: number; z: number };
  id: number;
  kind: 'pickup';
  type: number;             // PK.*
  x: number; y: number;
  value: number;            // cash amount, ammo, or how many items
  weapon: number;           // weapon index, or ITEMS index (PK.item)
  life: number;
  catchId?: string; catchLb?: number;
  /** An item pickup that's a car's key: the car (game/items). */
  vin?: string;
  /** Lying about in the street (game/items): counts toward the items kept near each player. */
  street?: boolean;
  /** Fell off a dead player (their owner key): kept longer, and marked on their map till it's gone. */
  grave?: string;
  /** Dropped by someone who'd bought it: picked up, it's still bought (bought gear is owned for good). */
  bought?: true;
  /** Dropped on purpose by this ped: not theirs to pick up again till they've stepped off it. */
  droppedBy?: number;
  /** A real inventory gun carries its actual rounds, even after the dropper steps away. */
  exactAmmo?: true;
  /** A rig or backpack dropped with things in it: its grids' contents (game/items/gearSave.ts). */
  inside?: import('../../shared/packs').SavedPlaced[][];
}

export interface Fire {
  id: number;
  kind: 'fire';
  x: number; y: number; r: number; z?: number;
  life: number;
  owner: number;
}

export interface Player {
  hearing?: import('./systems/hearings').CourtCase;
  reports?: number;
  fines?: import('../../shared/fines').FineCase[];
  ownerKey: string;
  id: number;
  name: string;
  color: string;
  pid: number;              // avatar ped id
  mode: Mode;
  queue: InputMsg[];
  last: InputMsg;
  ack: number;
  /** Ticks in a row with no input from this player waiting (systems/players.ts holds them a moment). */
  starved?: number;
  /** Since their last ping: ticks held waiting for a late input, and ticks run on their last input
   *  after giving up waiting (systems/players.ts; reported in the room's performance sample). */
  held?: number;
  stale?: number;
  dropped?: number;
  /** Their connection as last reported (with their ping) and as the room saw it. */
  net?: PlayerNet;
  cash: number;
  /** Banked money: kept through death and arrest; purchases use it after cash. */
  bank: number;
  deaths: number;
  /** Experience (game/xp.ts; saved with the character): the level is shared/levels.ts levelOf. */
  xp: number;
  /** Felony record: crime kind → times charged, only when busted (saved with the character). */
  felonies: Record<string, number>;
  /** Stats: crime kind → times committed, caught or not (saved with the character). */
  crimes: Record<string, number>;
  /** Committed since the last bust or death: charged (onto `felonies`) if you're busted. */
  pending: Record<string, number>;
  /** Crime kind → world time before it can be recorded again. */
  felonyCd: Record<string, number>;
  heat: number; wanted: number; seenT: number; lethal: boolean;
  /** Cheat (systems/cheats.ts): takes no damage. */
  god?: boolean;
  respawnT: number;
  /** Down, not out (systems/revive.ts): seconds left to be got up before WASTED (0: not down). */
  down?: number;
  /** Who put them down (null: nobody): theirs is the kill if it comes to WASTED, once a life. */
  downBy?: Ped | null;
  /** The action key held (BTN.act): what getting someone up takes; and the one being got up (their
   *  ped: a player down, or anyone lying revivable), how long so far (s). */
  actHeld?: boolean;
  reviving?: { pid: number; t: number };
  /** Down, the action button held to give up: for how long so far (s; RULES.revive.giveUp ends it). */
  givingUp?: number;
  garage: number[];
  /** Car insurance (systems/insurance.ts). */
  cover: import('../../shared/packs/characters').CarCover;
  owned: number[];
  garageCar: number;        // vehicle id spawned from garage
  ping: number;
  send: (msg: unknown) => void;
  sendRaw: (data: string) => void;
  spawnCdT: number;
  bustT: number;
  lastPlace: number;
  gunCrimeT: number;
  seenCheckT: number;
  /** Quantized entity rows from this player's last snapshot, keyed by entity id. */
  sent: Map<number, number[]>;
  snapCount: number;
  /** Who was in each vehicle as last sent to this player (systems/occupants.ts), by vehicle id. */
  sentOcc?: Map<number, number[]>;
  /** The road snow's version this player has (systems/roadSnow.ts snowWire). */
  snowSeen?: number;
  carAttempt?: import('./systems/carSkills').CarAttempt;
  /** Bar and vehicle skills saved with the character. */
  skills: Record<string, number>;
  respect: Record<string, number>;
  /** Callers who've introduced themselves (packs/calls.ts; saved with the character). */
  met: Set<string>;
  /** The story mission being played (game/story; those passed are kept in `met` as "story:<id>"). */
  storyRun?: import('./story/run').Run;
  /** The story mission's start they've been summoned to (one whose start texts you), until they
   *  start it: their objective meanwhile. `hold`: it's urgent, so calls and payphones hold off. */
  storyGuide?: { x: number; y: number; hold: boolean };
  /** Their map waypoint, shared with whoever rides with them. */
  waypoint?: [number, number] | null;
  /** The vehicle they were last told the radio of (radio sync, room.ts). */
  radioVid?: number;
  mission: MissionState | null;
  boothCd: Map<number, number>;   // booth id -> world time it may ring again
  /** Face to face (systems/faceTalk.ts): when you can talk to someone again, and each gang's wait
   *  before its people have work for you again. */
  talkT?: number;
  fleet?: import('./systems/commercial').FishingBoat;
  fishing?: import('../../shared/fishing').FishingBook;
  journal?: import('../../shared/conversations').Encounter[];
  /** When you can next throw bills at a dancer (systems/makeItRain.ts). */
  rainT?: number;
  talkCd?: Map<string, number>;
  /** Jobs blown in a row (a pass resets it): the mentor stops dealing with you past a point. */
  blownRun: number;
  /** Cell phone (missions/cell.ts): when the next call comes, who's ringing and until when, each
   *  contact's wait before it has work again, the gangs whose number you've been texted, when the
   *  welcome call comes, when the mentor next nudges, and the people list last sent. */
  cell: { next: number; ringing: string; ringEnds: number; dialCd: Record<string, number>; known: Set<string>; introAt: number; nudgeAt: number; people: string };
  frags: number;                  // player kills this round
  earned: number;                 // cash earned this round
  itTime: number;                 // seconds spent "it" this round (tag)
  /** The mount (vehicle id) this player last rode, which comes when they whistle; when they may
   *  whistle again (systems/mounts.ts). */
  mount?: number;
  callT?: number;
  /** Told once, this session, how a horse with nothing on its head rides (systems/tack.ts mounted). */
  maneTold?: boolean;
  /** Their spare tack, owned for good (fitted to a horse it's on the horse instead), and whether
   *  they've a grooming kit (systems/tack.ts; saved with the character). */
  tackRoom?: import('../../shared/tack').Fitted[];
  groomKit?: boolean;
  /** What the garage's done to their own cars, one entry a car (each bound to one of their
   *  registrations of its model): saved with the character (systems/carMods.ts). */
  mods?: import('../../shared/packs/garageTypes').CarModsOf[];
  /** What they've done to the sidewalk robots (systems/roverTrouble.ts; saved with the character). */
  robots?: import('../../shared/packs/characters').RobotRecord;
  /** What they carry, guns and all: equip slots and grids (game/items/gear.ts, docs/INVENTORY.md).
   *  Their ped's weapons are made from its gun slots (game/items/gearGuns.ts). */
  gear: import('./items/gear').Gear;
  hockey?: import('../../shared/hockey').Hockey;
  /** A pair of skates rented at a rink's hut (its id: systems/rinks.ts), given back when you leave
   *  the rink behind. Never saved. */
  rinkRental?: number;
  /** Character being played (absent for guests); its progress is sent back to the browser. */
  character?: Pick<CharacterSave, 'id' | 'identity' | 'played'>;
  look?: CharLook;
  /** A character's hardcore rules (their own; the room's settings add to them), the seconds they'd
   *  played before this game and when (epoch ms) they joined it, and how they died (server/fate.ts). */
  hard?: { rules: import('../../shared/hardcore').HardRules; played: number; joined: number; diedOf?: { cause: string; cash: number }; reports?: number; caught?: number; charged?: Record<string, number>;
    /** Their fate as the store keeps it (server/fate.ts), changed only through Room.keepFate. */
    kept?: import('../db/types').CharacterFate };
  /** Cuts this player's connection (their story over: server/fate.ts). */
  close?: () => void;
  /** Room simulation seconds at the last conduct checkpoint. Rebased on every join. */
  conductAt?: number;
  /** Serving a Jail Time sentence (systems/jail.ts): where (the city's interior index, its cell),
   *  till when (epoch ms), the look they came in with, and what they carried (held till they're out). */
  jailed?: { jail: number; cell: number; until: number; ownLook?: CharLook; custody: import('./items/gear').Gear;
    /** The bail on this sentence (systems/bail.ts), none where there's no bail. */
    bail?: number };
  /** Checked out early (server/checkOut.ts), when (epoch ms): leaving clears what they held here. */
  gone?: number;
}

export interface MissionState {
  casino?: import('./missions/casino').CasinoRun;
  spec: number;                   // MISSIONS index
  giver: string;
  rival: string;
  stage: number;
  ends: number;                   // world time (s), 0 = no limit
  targets: number[];              // spawned entity ids (cleaned up afterwards)
  focus: number;                  // entity the objective follows, 0 = fixed point
  point: { x: number; y: number } | null;
  dest: { x: number; y: number } | null;
  kills: number;
  reward: number;
  place: string;
  name: string;
  weapon: number;                 // weapon index handed out for the job, -1 none
  sentKey: string;                // last objective/progress sent to the client
  /** A job indoors or upstairs: the room or floor it's in (missions/indoors.ts). */
  indoors?: import('./missions/indoors').Indoors;
  /** Indoors: who's keeping watch, and whether they've raised the alarm (missions/watch.ts). */
  watch?: import('./missions/watch').Watch;
  /** Indoors: which way to the job's floor from where you are in its building ("Up to the 3rd
   *  floor"), '' when you're on it or outside (missions/indoors.ts floorHint). */
  hint?: string;
  /** meet: when you sat down with them (world time). */
  heldT?: number;
  /** The posts its hands were hired onto (missions/crew.ts), dropped when it ends. */
  crew?: { lot: number; key: string }[];
}

export interface Squad {
  id: number;
  player: number;           // target player id
  key: string;              // which wanted-level squad slot it fills
  vehicle: number;
  members: number[];
  incident?: { target: number; x: number; y: number; expires: number };
}

export type Entity = Ped | Vehicle | Projectile | Pickup | Fire;
