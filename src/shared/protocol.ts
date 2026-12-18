// Wire protocol (JSON over WebSocket). Hot-path messages use compact arrays.
import type { CharacterProgress, CharLook } from './packs/characters';
import type { RoomSettings } from './roomSettings';
import type { StoryMarker, StoryPanel } from './story/types';

/** A story bubble: who's named on it ('' you), what they say, the ped it hangs over (0: beside
 *  you), and their color. */
export type FlightKind = 'charter' | 'cargo';
export const FLIGHT_PAY = { charter: 450, cargo: 600 };
export type StoryBubble = [name: string, text: string, ped: number, color: string];
/** Someone you've walked up and talked to (server systems/meet.ts): their name, what they do
 *  ('' nothing to say), how they feel about you, and what they're up to (on shift, off work...). */
export type MeetCard = [name: string, title: string, feeling: string, state: string];
/** A player doing time with bail on it: their player id, name, the bail, when they're out (epoch ms). */
export type Inmate = [id: number, name: string, bail: number, until: number, court?: boolean];

export const HOME_HANDOFF_SECONDS = 90;
export const TICK_HZ = 30;
/** Elapsed-time target, independent of the fixed simulation step. */
export const TICK_BUDGET_MS = 33;
// A stalled room can recover up to four seconds of simulation. Leave additional
// space for unacknowledged inputs in transit between client, lobby and room.
export const MAX_RECOVERY_TICKS = 4 * TICK_HZ;
export const INPUT_HISTORY = MAX_RECOVERY_TICKS + TICK_HZ;
export const SNAP_EVERY = 2;             // snapshots at 15 Hz
export const INTERP_DELAY_MS = 120;
export const PROTOCOL_VERSION = 99; // 99: linked towns and border crossing requests
/** A hedge's flattening on the wire ('hedges'): 0 standing .. HEDGE_STEPS flat. */
export const HEDGE_STEPS = 20;
/** Every Nth snapshot carries every entity in full (others list unchanged ones in `k`). */
export const FULL_SNAP_EVERY = 30;

// Input buttons (bitmask).
export const BTN = {
  fire: 1, handbrake: 2, sprint: 4, up: 8, down: 16,
  enter: 32, interact: 64, reload: 128, next: 256, prev: 512, horn: 1024, jump: 2048,
  aim: 4096, // deliberately aiming (Aim held / right stick): what a hold-up takes
  call: 8192, // whistle for your mount (systems/mounts.ts)
  hitch: 16384, // hitch or unhitch a trailer or wagon (systems/hitching.ts)
  assist: 32768, // steer assist on: top-down, or every view by the setting (client game/steerAssist.ts)
  act: 65536, // the action key held (not just pressed): getting someone down up (server systems/revive.ts)
  steady: 131072, // deliberate on-foot aiming in every view: a slower walk, a tighter spread (sim/physics.ts footPace)
  preciseHead: 1048576, // top-down precision: aim at the head, never a promised hit
  snowball: 16777216, // pack or throw on foot
  manualAim: 8388608, // player opted out of automatic target selection
  preciseLegs: 2097152, // top-down precision: aim at the legs
  cover: 4194304, // hold deliberate shelter; Aim peeks, Sprint/Jump disengage
  crouch: 524288, // hold to crouch on foot; jump and unavailable states cancel it
  eye: 262144, // on foot at eye level (chase or first person): shots take the input's pitch (shared/sim/aimRay.ts)
} as const;
/** Edge-triggered buttons must not repeat when the server re-uses a stale input. */
export const EDGE_BUTTONS = BTN.enter | BTN.interact | BTN.reload | BTN.next | BTN.prev | BTN.call | BTN.hitch | BTN.horn | BTN.snowball;

/** [seq, mx, my, throttle, steer, aim, buttons, weaponWish, pitch]: `pitch` the aim tipped down (rad,
 *  - up), used with BTN.eye; otherwise the server selects target height before spread. Optional tail: rendered server time
 *  in ms and a server-issued hit-frame reference. Invalid/stale history falls back to current poses. */
export type InputMsg = [number, number, number, number, number, number, number, number, number?, number?, number?];

/** `deposit` / `withdraw`: id is dollars or 'all'; place is a bank's service id, or -1 - an ATM's id. */
/** `collect` / `payoff`: your business's safe, a crew at its door; `meet`: id is a gang, at your club. */
/** `item` / `goods`: id is an item to buy at a service / a property's counter; `fence`: id is the bag
 *  slot to sell, at a service that fences goods (server game/items). */
export type BuyKind = 'parole' | 'plead' | 'trial' | 'fine' | 'livestock' | 'stable' | 'market' | 'weapon' | 'ammo' | 'armor' | 'heal' | 'vehicle' | 'property' | 'garage' | 'respray' | 'repair' | 'chop' | 'sell' | 'deposit' | 'withdraw'
  | 'collect' | 'payoff' | 'meet' | 'floor'  // floor: id is the floor to ride to, place the interior index
  | 'mod'                                     // the tuning garage (server systems/carMods.ts): id a part (packs CAR_PARTS)
  | 'tack' | 'fit' | 'unfit' | 'goods'        // horse tack (server systems/tackStore.ts): "id:color", a tack room index, a slot, a goods id
  | 'lapdance'                                 // a private dance at a club's bar (place: the property)
  | 'item' | 'goods' | 'fence'
  | 'own' | 'till'                             // buy a service (ServiceSpec.owned), empty its till
  | 'knacker'                                  // sell the animal you're riding at a works' gate
  | 'race';                                    // a race office (server systems/races.ts): start:<course>:<laps>:<cars>, join, leave

/** A service a player can own (server game/ownedServices.ts): who does, its staff and how many are on
 *  shift now; `till` only to its owner. */
export interface OwnedView {
  herd?: import('./livestock').Herd;
  /** Public pen stages in pack order, -1 for absent or shipped. */
  pens?: number[];
  place: number; owner: string | null; staff: number; on: number; mine?: boolean; till?: number }

/** The bag (server game/items): `slot` is a row of your bag (or of the stash, for `unstash`), `n`
 *  how many. `give` / `offer` hand it to player `to` (offer: for `price`, which they answer by `offerId` with `accept` or
 *  `decline`); `stash` / `unstash` at a property of yours; `trunk` opens parked car `vid`'s trunk. */
// The inventory's view and moves (docs/INVENTORY.md).
import type { GearDest, GearView, ItemOp } from './gearView';
export type { GearDest, GearGrid, GearItem, GearPlaced, GearView, ItemOffer, ItemOp } from './gearView';

export interface InspectionTarget { kind: 'entity' | 'building'; id: number }
export interface Inspection { title: string; rows: [string, string][] }

export interface PaymentReceipt {
  id: string; request: string; sender: string; recipient: string; amount: number; note?: string;
}
export type C2S =
  | { t:'cross'; side:import('./world/frontier').Side }
  | { t: 'mapStats' }
  | import('./commercial').FleetCommand
  | import('./voyage').CrewCommand
  | import('./voyage').Passage
  | import('./warehouse').LineCommand
  | import('./cultivation').FieldCommand
  | import('./fishing').FishCommand
  | import('./ome').OMeCommand
  | { t: 'pay'; request: string; recipient: string; amount: number; note?: string }
  | { t: 'inspect'; kind?: InspectionTarget['kind']; id: number }
  /** `char`: the player's character from their browser; without it `name` plays an unsaved guest. */
  /** `universe`: the one this page runs (a new room is made in it; a room in another is refused). */
  | { t: 'hello'; v: number; universe: string; room: string; create: boolean; mode?: string; resume?: boolean; frameReady?: boolean;
    /** Who's joining: this browser's account key (client lobby/account.ts) and one of its characters
     *  by id; the server plays its own copy (server/lobbyJoin.ts). No character, no join. */
    key?: string; charId?: string;
    /** A new game: listed for anyone to join (the default) or only by its code; how many can play. */
    public?: boolean; slots?: number;
    /** The name a new game is listed under (shared/roomSettings.ts cleanGameName), or a reopened
     *  one's from the player's list of their games; none: it's named for its host. */
    gameName?: string;
    /** A new game's server settings (shared/roomSettings.ts). */
    settings?: Partial<RoomSettings>;
    /** A new game's starting month (1-12, shared/calendar.ts); none: the universe's own start. */
    month?: number;
    /** A new game's month length in game days (shared/calendar.ts DAYS_PER_MONTH); none: the universe's. */
    days?: number;
    /** A headless monitor (scripts/monitor.ts) watching a running room with the server's MONITOR_KEY:
     *  it gets the room's performance samples, roster and snapshot beats, and takes no place in it. */
    watch?: string }
  /** Sent once after a round trip following the first playable frame, only by clients advertising frameReady. */
  | { t: 'ready' }
  | { t: 'in'; i: InputMsg[] }
  /** The host makes their game public or private (server lobby.ts). */
  | { t: 'privacy'; public: boolean }
  /** The host changes server settings (the lobby passes only the host's on to the room). */
  | { t: 'settings'; settings: Partial<RoomSettings> }
  | { t: 'job'; booth: number }
  /** Story (server game/story): you've finished seeing panels or a scene (`id` from storyPlay). */
  | { t: 'storyAck'; id: number }
  | import('./grow').GrowRequest
  | { t: 'chapters'; op: 'list' | 'retry' | 'replay' | 'cancel'; id?: string }
  | { t: 'buy'; kind: BuyKind; id: string; place: number }
  | { t: 'chat'; text: string }
  | { t: 'call'; accept: boolean }        // answer / decline the call that's ringing
  | { t: 'dial'; gang: string }           // ring a contact to ask for work
  | import('./conversations').SocialRequest
  | { t: 'talk'; ped: number }            // talk to someone you're standing next to
  | { t: 'rain'; ped: number }            // throw a bundle of bills at a dancer (make it rain)
  | { t: 'sit' }                          // sit on the nearest free seat, or get up off yours
  | { t: 'giveUp' }                       // down (server systems/revive.ts): WASTED now
  | { t: 'cover'; op: 'buy' | 'claim'; n: number } // Insurance app: cover a car type (n), or claim open claim n
  | { t: 'orderHomes' }
  | { t: 'order'; item: string; home?: string; counter?: import('./delivery').OrderCounter }          // delivery app: a sidewalk robot brings you this item (server systems/roverOrders.ts)
  // Posts bail for player `who` (yourself from the charge sheet; another at a bail bonds counter,
  // `place`, or by phone): in full, or through a bondsman (`bond`). Server systems/bail.ts.
  | { t: 'bail'; who: number; bond: boolean; place?: number }
  /** From the charge sheet: end this character for good (server/checkOut.ts). */
  | { t: 'checkOut' }
  | { t: 'breakout'; tile: number; revision: number } // -1 starts a board, 0..8 select a tile
  | { t: 'callcar'; model?: number }      // have one of your cars (a vehicle type you own) brought to you
  | { t: 'cheat'; number: string }        // a number dialed on the phone's keypad (cheat codes)
  | { t: 'console'; line: string; host?: boolean; words?: boolean } // a line typed at the ` console (host: set by the lobby, never the client's; words: send what Tab completes)
  | { t: 'flight'; op: FlightKind | 'cancel'; vid?: number }
  | { t: 'hangar'; op: 'buy' | 'deploy' | 'recover'; vin?: string }
  | import('./optics').OpticsOp
  | { t: 'rink'; op: 'rent' | 'buy' | 'return' | 'join' | 'leave' | 'pass' | 'shoot'; rink: number; aim?: number } // at a rink's skate hut (server systems/rinks.ts)
  | { t: 'radio'; station: number; unlessTuned?: boolean } // retune the radio of the car you're in (-1 off); unlessTuned: your station for getting in, kept only if nobody's tuned it yet
  | { t: 'waypoint'; at: [number, number] | null } // your map waypoint (shared with whoever rides with you)
  /** The phone's property app (server game/sellow.ts): `list` asks for the listings; buy a listing
   *  (`key`) sold in the app, or sell one of yours to the market. Between players (sellowDeals.ts):
   *  `ask` lists yours at `amount`, `withdraw` takes it down; `offer` `amount` on another player's,
   *  `unoffer` takes yours back; `accept` / `decline` an offer (`id`) on yours. */
  | { t: 'sellow'; op: 'list' | 'buy' | 'sell' | 'ask' | 'withdraw' | 'offer' | 'unoffer' | 'accept' | 'decline' | 'rent' | 'letout' | 'unlet' | 'leave'; terms?: string; rentQuote?: string; key?: string; amount?: number; id?: number }
  /** Putting a thing from your bag down in a room of yours (`u` the thing, room `k`, aimed at x, y,
   *  `r` quarter turns), or picking one of yours back up (shared/placing.ts, server items/placements.ts). */
  | { t: 'place'; op: 'put'; u: number; k: number; x: number; y: number; r: number }
  | { t: 'place'; op: 'take'; id: number }
  /** A zoo's office (server game/zoo/zooBook.ts), grounds `g`: buy it, set the ticket (`n`), empty
   *  the till; buy `n` of animal `s` into pen `p` (n < 0 sells), or works on it (`s`: 'ground:<id>',
   *  'pool', 'shelter', 'glass'); take on (`n` 1) or let go (-1) one of job `s`; put stand `s` up in
   *  slot `p` (`s` '': pull it down). */
  | { t: 'zoo'; op: 'buy' | 'ticket' | 'collect' | 'animal' | 'habitat' | 'staff' | 'stand'; g: number; n?: number; p?: number; s?: string }
  | { t: 'item'; op: ItemOp; offerId?: string; stashId?: string; u?: number; n?: number; to?: number; price?: number; vid?: number; dest?: GearDest }
  /** Your crew (server systems/crews.ts): ask another player (`id`) to join it, say yes or no to
   *  the player who asked you, or leave it. */
  | { t: 'crew'; op: 'invite' | 'accept' | 'decline' | 'leave'; id?: number }
  /** At a card or casino table (world/tables.ts, server systems/cardTables.ts): `sit` (table id,
   *  n: your buy-in at poker), `leave`, or a play: `op` the move, `n`/`m` amounts or choices, `k`
   *  card indexes, `s` a name (a bet, a cheat); `bets`: several at once (roulette: [kind, number,
   *  amount] each, all on one spin); `f`: darts' match, first to [legs, sets] (games/dartsMatch.ts). */
  | { t: 'table'; op: string; table?: number; n?: number; m?: number; k?: number[]; s?: string; bets?: [string, number, number][]; f?: number[] }
  /** `net`: how the connection has been for this player since their last ping (client/net/netStats.ts). */
  | { t: 'ping'; ts: number; net?: NetReport };

/** A player's side of the connection over the last couple of seconds, sent with their ping. */
export interface NetReport {
  /** Round trip (ms, smoothed) and how far behind the others are drawn (ms, interpolation delay). */
  rtt: number; delay: number;
  /** Their own car or ped pulled back by the server's word: the largest pull (m) and how many over 0.5 m. */
  snap: number; snaps: number;
  /** The longest the browser went without sending an input (ms; a long frame or a stall). */
  stall: number;
  /** The longest wait between snapshots arriving (ms). */
  gap: number;
}

/** A player's connection as the room saw it over the last report: their NetReport, plus the ticks
 *  the server held them waiting for late inputs (`held`) and ran them on their last input once it
 *  gave up waiting (`stale`). */
export interface PlayerNet extends NetReport { name: string; held: number; stale: number; dropped?: number }

/** How a spoken exchange reaches you: down a payphone's line, a cell's, or face to face. */
export type TalkVia = 'payphone' | 'cell' | 'face';

/** A buy's `place` for a deposit made in the phone's Bank app, anywhere. */
export const PHONE_BANK = -1_000_000;
export const EK = { Ped: 0, Veh: 1, Proj: 2, Pickup: 3, Fire: 4 } as const;
/** Ped rows have combat pose at [12], altitude at [13], optional worn gear at [14] and gun parts from [15]. */
/** A player's ped row ends with what they wear that shows, when they wear any: the rig's ITEMS
 *  index + 1, plus the backpack's index + 1 times this (server snapshot wornCode). */
export const WORN_PACK = 1024;
/** A ped row's [8] is the vehicle they're in (0: on foot) and [9] their seat in it; on foot [9] is how
 *  far they are through getting someone up, 1..101. Zero is idle. Negative values give a diver's drop in cm.
 *  While down/dead, values below -5000 encode vertical impact speed in cm/s minus 10000. */
export const REVIVE_SLOT = 9;

/** `roof`: up on a roof (body.alt), drawn at the roof's height under them. `pole`: dancing on a
 *  pole (packs PostPose). */
/** `lap`: a dancer giving someone a lap dance (server systems/lapDances.ts). `carry`: a box held in
 *  both arms (a story delivery: server game/story/verbs/deliver.ts). `lie`: lying down asleep on the
 *  ground (packs PostPose: someone bedded down in a camp, server game/campLife.ts). `sight`: aiming
 *  down the sights (a player holding Aim, anyone else firing): a handgun in both hands.
 *  `revivable`: someone (not a player) lying dead who can still be got up, by a medic or a player
 *  holding the action button over them (server systems/revive.ts). `across`: a driver aiming over
 *  to the far side, the gun arm reaching across the passenger's seat (shared/sim/leanOut.ts armAcross). */
export const PF = { dead: 1, fast: 2, aim: 4, burning: 8, down: 16, player: 32, busy: 64, jump: 128, hands: 256, dance: 512, sit: 1024, roof: 2048, pole: 4096, lap: 8192, carry: 16384, pee: 32768, open: 65536, awake: 131072, lie: 262144, sight: 524288, revivable: 1048576, wheel: 2097152, stretcher: 4194304, across: 8388608, cry: 16777216, grief: 33554432, candle: 67108864, skate: 134217728, crouch: 268435456, limp: 1 << 29, patch: 1 << 30, leftHandAbsent: 1 << 31 } as const;
/** `skate`: skating on a rink (server systems/rinks.ts): drawn striding and gliding (client
 *  render/skatePose.ts), on ice or a roller court by the month. */
/** `cry`: a kid crying (server kids/kidMinds.ts): heard, quietly. `grief`: a kid down beside (or on)
 *  a parent's body, kicking and screaming (client render/griefPose.ts). `candle`: a kid out caroling
 *  with the choir (server kids/choir.ts), holding a lit candle in both hands (render/candles.ts). */
/** The song carolers are singing (server kids/choir.ts): heard from `lead` (a ped id: the grown-up
 *  walking with them), the radio's file (`st` its station folder), started at `start` (Unix ms, the
 *  radio clock: client audio/radioClock.ts) and `dur` long (s). */
export interface ChoirSong { lead: number; st: string; file: string; start: number; dur: number }
/** `wheel`: a paramedic wheeling the gurney (server ai/gurney.ts): the client draws it GURNEY_AHEAD m in
 *  front of him. `stretcher`: lying on it, wheeled: drawn lying on top of it. */
export const GURNEY_AHEAD = 1.15;
/** `open`: a sidewalk robot's lid broken open (server systems/rovers.ts): the client draws it hanging open.
 *  `awake`: a robot that's woken up (server systems/roverMinds.ts): its light flashes green twice. */
/** `pee`: stood at a wall peeing on it (server ai/relief.ts): the client draws the stream and puddle.
 *  He stands PEE_OFF m from the wall, facing it, so the stream knows where it lands. */
export const PEE_OFF = 0.8;
/** `rearing` / `lame`: a mount spooked up on its hind legs, or hurt to a limp (systems/mounts.ts). */
/** `burnout`: gas and handbrake together, wheels spinning on the spot (sim/physics.ts burningOut).
 *  (16384 was the rear tires burning after a burnout; nothing sets it now.) */
/** `work`: a work vehicle at work (VehicleSpec.works): blade down, spinners turning, beacons flashing. */
// VF.flight appends vertical speed and pitch at vehicle row indices 14 and 15.
// VF.rolling places roll and angular velocity at indices 16 and 17.
export const VF = { siren: 1, wreck: 2, burning: 4, brake: 8, lights: 16, driven: 32, smoke: 64, reverse: 128, rearing: 256, lame: 512, burnout: 1024, liftFront: 2048, liftRear: 4096, tune: 8192, rims: 32768, steam: 65536, doors: 131072, tack: 262144, reined: 524288, work: 1048576, flight: 2097152, moored: 4194304, rolling: 8388608, stalled: 16777216 } as const;
/** `tack`: a horse that's someone's own wears its saddle and bridle (the model's `tack` part), in a
 *  universe without tack of its own (packs TACK: then the vehicle row carries its tack code).
 *  `reined`: (YouState.ml only) your mount's in a halter, no faster than a canter. */
/** `steam`: an overheating engine (a leaking radiator: server systems/overheat.ts). `doors`: a
 *  truck's back doors shot open (server systems/cargoDoors.ts). */
/** `item`: something for the bag (server game/items): the pickup's weapon field is its ITEMS index. */
/** Gift pickup rows append release time (server ms) and world x, y, height. */
export const GIFT_FALL_MS = 3000;
export const PK = { cash: 0, weapon: 1, health: 2, armor: 3, frenzy: 4, item: 5 } as const;

/** Shot: [0, x0, y0, x1, y1, weapon index, HIT, shooter ped, end height?, start height?, victim?, region?, damage?]: a shot
 *  Hitscan appends the actual victim, shared/sim/hitRegions REGION, and health + armor removed.
 *  Zero damage means no hit confirmation (friendly-fire protection, god mode). Older non-bullet
 *  effects omit these fields. Top-down shots keep neutral body damage; they do not infer headshots.
 *  A shot
 *  fired from (x0, y0), the gun's muzzle (shared/sim/gunHold.ts); the heights (m over the ground)
 *  where it ended and where it left the gun, when given (a gun's shot always: level, both the same).
 *  Hit: [8, attacker ped, victim ped, weapon index, finisher (1: a combo's last blow, floors them),
 *  reaction (shared/meleeSwing.ts REACT: 0 a flinch, 1 a stagger, 2 knocked down), heavy (1: a heavy
 *  swing's)]: a melee blow landing. Stomp: [9, attacker ped, victim ped]: a boot coming down on
 *  someone lying on the ground. Swing: [3, ped, weapon index, heavy, wind-up, active, recovery (ms,
 *  from now), side (1, or -1 mirrored)]: a melee swing starting (server combat/melee.ts); sent again
 *  with heavy 1 when the trigger's held into a heavy one, its wind-up what's left of it. */
/** Throw/launch: [7, ped, weapon, muzzle x, muzzle y, height, yaw]. Weapon kind selects arm throw or launcher recoil. */
export const FX = { Shot: 0, Boom: 1, Blood: 2, Swing: 3, Horn: 4, Splash: 5, Spark: 6, Throw: 7, Hit: 8, Stomp: 9, Rain: 10, Lift: 11, Move: 12, Blowout: 13, Damage: 14, Outcome: 15, SnowThrow: 16, SnowHit: 17 } as const;
/** Damage and Outcome payloads are defined in shared/combatEvents.ts; Shot appends attack ID [13] and input ack [14]. */
/** Boom: [1, x, y, radius, kind (BOOM), height over terrain?]: something blowing up (server combat/damage.ts explode, a
 *  fire bomb bursting in systems/projectiles.ts). How it sounds goes by its kind: a `blast` (a car
 *  going up, a rocket, a shell) the deep boom; a `fire` bomb glass smashing and the fire catching;
 *  a `sharp` charge (a grenade, thrown or launched) a crack. Water's only ever FX.Splash. */
export const BOOM = { blast: 0, fire: 1, sharp: 2 } as const;
/** Blowout: [13, x, y, vehicle, cooked (1: a burnout's, a bigger cloud of smoke)]: a tire
 *  going with a bang and a rush of air, the moment it pops and never otherwise (server combat/parts.ts blowout). */
/** Move: [12, ped, kind, t (ms), dur (ms), x0, y0, z0, x1, y1, z1, top, vx, vy, edge]: a jump, climb,
 *  vault, hood slide or drop off something setting out (shared/sim/parkour.ts; server
 *  systems/parkour.ts; client game/moves.ts). [12, ped, 0]: it ended early (a knock). */
/** Rain: [10, x, y, bills, landing height (cm), from x, from y]: a bundle of bills thrown from
 *  (from x, from y) at a dancer at (x, y), fluttering down to the stage under her. */
/** Lift: [11, helper ped, robot ped, how long (ms)]: someone heaving a knocked-over robot back onto its
 *  wheels (server systems/righting.ts; client game/righting.ts). 0 ms: called off, it's left lying.
 *  Farther from it than LIFT_CLOSE (m), the helper steps up to it first (both ends walk them in). */
export const LIFT_CLOSE = 1.1;
export const HIT = { none: 0, flesh: 1, metal: 2, wall: 3 } as const;

export const Mode = { Foot: 0, Driver: 1, Passenger: 2, Dead: 3, Busted: 4 } as const;
export type Mode = (typeof Mode)[keyof typeof Mode];

export const MAX_SNOWBALLS = 24;
export interface YouState {
  snowball?: boolean;
  /** Held throwable: [inventory slot, elapsed fuse time, total fuse]; absent until accepted. */
  cook?: [number, number, number];
  /** Authoritative action phase and elapsed time; rounds transfer at the shared reload load point. */
  wa?: import('./sim/weaponAction').ActionWire;
  pid: number;
  /** Authoritative pose at the acknowledged input: crouch fraction, lateral lean (m), hug fraction. */
  pose?: [number, number, number];
  /** Deliberate cover cue (not invulnerability): tucked, peeking, or muzzle blocked. */
  cv?: import('./sim/coverIntent').CoverState;
  vid: number;
  mode: Mode;
  body: number[];          // [x, y, angle, vx, vy, av, alt, trailer angle, skid, trailer yaw rate, trailer vx, vy]
  /** Crouched, and temporarily unable to crouch (seated, reviving, skating). */
  crouch?: 1; stanceLock?: 1;
  hp: number;
  ar: number;
  cash: number;
  bank: number;            // banked money
  xp: number;              // experience (the level: shared/levels.ts)
  wl: number;              // wanted level 0..5
  heat: number;
  w: number[][];           // [weaponIndex, ammo, clip, 1 if bought (kept when you die)]
  wi: number;              // index into w
  rl: number;              // reload time left
  vt: number;              // vehicle type index (-1 on foot)
  towTruck?: { x: number; y: number; loaded: boolean; heavy: boolean; state: 'standby' | 'responding' | 'hauling' | 'returning' };
  heavyTowTruck?: YouState['towTruck'];
  yardTractor?: YouState['towTruck'];
  transit?: { buses: [number, number][]; trains: [number, number][] };
  /** Work vehicles a road crew's driving (plows, sweepers): [x, y, vehicle type], for the maps. */
  works?: [number, number, number][];
  /** Your called car on its way to you (server systems/valet.ts): where it is. */
  cc?: [number, number];
  /** Your delivery app order's robot on its way to you (server systems/roverOrders.ts): where it is. */
  oc?: [number, number];
  fellowPassengers?: number; // other passengers on this transit service
  fuel?: number;           // whole percent, only for occupied motor vehicles on fuel maps
  pump?: 'full' | 'filling' | 'busy' | 'offline';
  vhp: number;             // vehicle health fraction
  vparts?: number[];       // its parts (sim/parts.ts packParts); absent: all as new
  /** What the garage's done to it (shared/garage.ts), while you drive it: absent, as it came. */
  vmods?: import('./packs/garageTypes').CarMods;
  vheat?: number;         // how hot its engine runs, 0..1 (hundredths); absent: cool
  st: number;              // the mount's wind (stamina) 0..1; -1 when not riding something with gaits
  ml: number;              // your mount: VF.rearing (no control) | VF.lame (no faster than a trot) | VF.reined (a halter: no gallop)
  mp?: number;             // your mount's gallop under its saddle (× its breed's; shared/tack.ts), absent: as bred
  hangar?: { flights: FlightKind[]; available: boolean; planes: { vin: string; home: string; state: 'stored' | 'deployed' | 'recoverable' }[] };
  flightJob?: {kind:FlightKind; vid:number; x:number; y:number; label:string; step:number; remaining:number};
  workboat?: boolean;
  voyage?: boolean;
  ownPlane?: boolean;
  climbRate?: number;      // fixed-wing vertical velocity in m/s
  dive?: import('./sim/diving').Dive;
  payload?: number; // boat crew, carried items and catch in kg
  roll?: [number, number]; // angle and angular velocity
  stalled?: boolean;
  attitude?: [number,number]; // road vehicle pitch and pitch rate
  flight?: number;         // car vertical velocity, including zero at the apex
  sl?: [number, number];   // your snowmobile: [speed up in the air off a berm, the depth it last rode on] (sim/sled.ts), absent: not on one
  ms?: number;             // how sharply your mount answers a turn (× its breed's; by the mane, less), absent: as bred
  stalls?: [number, number, number][]; // your boarded horses near this barn: place, stall number, model
  hk?: number;             // the tack on the horse you've got with you (shared/tack.ts tackCode), -1: no horse with you
  respawn: number;         // seconds until respawn while dead/busted
  down?: number;           // down, not out (server systems/revive.ts): whole seconds left to be got up
  rv?: [number, number];   // getting someone up: their ped id, how far along 0..1 (hundredths)
  gu?: number;             // down, the action button held to give up: how far along 0..1 (hundredths)
  /** A jump, climb, vault, slide or drop under way (FX.Move's numbers after the ped): your client
   *  predicts it from there (game/predict.ts). */
  mv?: number[];
  /** Skates on (server systems/rinks.ts: rented or your own): 1 this month's rinks are ice, 2 roller
   *  courts; absent, none. On a rink's surface you skate (shared/sim/skate.ts; game/predict.ts). */
  sk?: number;
  hockey?: import('./hockey').Hockey;
  /** The skates on are rented (given back at the hut's window, or once you leave the rink); absent,
   *  they're your own (hud/rinkHut.ts). */
  skr?: 1;
  rs: number[];           // respect per gang (GANGS order)
  ramp?: { kind: 'bags' | 'fuel'; stand: number; pay: number; active: boolean; x: number; y: number; seconds: number; hold: number };
  mt: number[] | null;     // current mission objective position [x, y], or [x, y, floor] upstairs
  mk?: number;             // what it is (shared/marks.ts MarkKind); absent: Go
  mb?: number[];           // its footprint [width, depth, angle] (a parking bay)
  mh?: number[];           // where to do what comes first [x, y] (the van's cargo doors)
}

export interface MissionInfo {
  title: string;
  giver: string;           // faction id, or '' for crates
  brief: string;
  objective: string;       // what to do right now
  ends: number;            // server time (ms) the job runs out, 0 = no limit
  progress?: string;       // e.g. "5 / 12"
  /** A story mission's giver as the panel shows them, and their color (giver is '' then). */
  who?: string;
  color?: string;
  /** Not a mission yet: where a story mission sends you, to start it (server game/story). `hold`:
   *  it's urgent, so no other work rings meanwhile; `free`: payphones ring as usual. */
  guide?: 'hold' | 'free';
  /** A story mission's need on the job panel: its name and how full (0–1). A story clock (`ends`)
   *  runs on past 0, counting how late. */
  meter?: [label: string, v: number];
}

export interface PlayerInfo {
  id: number;
  name: string;
  color: string;
  pid: number;
  x: number; y: number;
  cash: number;
  lv?: number;             // their level (shared/levels.ts)
  felonies: number;        // total felonies on record
  deaths: number;
  wl: number;
  ping: number;
  frags: number;           // player kills this round
  earned: number;          // cash earned this round
  itS?: number;            // seconds spent "it" this round (tag)
  look?: CharLook;         // saved characters' chosen look (guests use the archetype look)
  vid: number;             // the vehicle they're in (0 on foot)
  wp?: [number, number];   // their map waypoint: shown to everyone riding with them
  down?: 1;                // down, not out (server systems/revive.ts): someone can get them up
}

export interface Profile {
  parole?: import('./parole').Parole;
  conduct?: import('./parole').Conduct;
  hearing?: import('./hearing').Hearing;
  fines?: import('./fines').FineCase[];
  garage: number[];        // vehicle type indexes
  /** Spare horse tack (shared/tack.ts Fitted) and whether you've a grooming kit. */
  tack?: { id: string; colour: number }[];
  groom?: boolean;
  /** Car insurance (server systems/insurance.ts). */
  cover?: import('./packs/characters').CarCover;
  owned: number[];         // property ids
  /** The rooms you can put things down in (city.interiors indexes): your properties' and homes'. */
  build?: number[];
  felonies?: Record<string, number>; // the record: crime kind → times charged (busted)
  crimes?: Record<string, number>;   // stats: crime kind → times committed
  /** Your businesses' safes: [property id, dollars inside]. */
  safes?: [number, number][];
  /** Gangs leaning on your businesses: [property id, gang id, when they clean out the safe (server ms)]. */
  trouble?: [number, string, number][];
  /** Your homes and firms bought on the phone, for the maps: [door x, door y, 'home' | 'firm', name]. */
  places?: [number, number, 'home' | 'firm', string][];
}

export interface RoomPerformance {
  /** For every late tick, group by the single longest phase. Tuple values are
   *  count, phase alone over budget, max phase ms and max whole tick ms. */
  budget?: { ticks: number; late: number; byPhase: Record<string, [number, number, number, number]>;
    /** Overdue updates sent between normal snapshot ticks in this window. */
    extraSnapshots?: number;
    /** Within population-led misses, largest interval count and peak ms. */
    population?: Record<string, [number, number]> };
  /** Peak GC pause and interval between room timer callbacks, in milliseconds. */
  transport?: { heartbeatMs?: number; workerWaitMs: number; queuedBytes: number; deflateSendMs: number; plainSendMs: number };
  backlogMs?: number; gcMs?: number; gapMs?: number; queueMs?: number;
  /** Room thread CPU consumed during the slowest tick, when supported by Node. */
  cpuMs?: number;
  /** Longest phase within this reporting interval's slowest tick. */
  worstPhase?: { name: string; ms: number };
  tickHz: number; meanMs: number; worstMs: number; heapMiB: number; peds: number; vehicles: number;
  /** Each player's latest connection report. */
  net?: PlayerNet[];
}

/** A song picked on a jukebox: what it is and who put it on (`next`: paid to jump the queue). */
/** A song on a jukebox's queue: `k` its catalog code (shared/jukebox.ts), so its cover shows. */
export interface JukeboxPick { k: number; title: string; artist?: string; by: string; next?: boolean }
/** The song a jukebox is playing: its station folder and file (the radio's), and when it started
 *  (Unix ms, on the radio clock) and how long it runs (s). */
export interface JukeboxNow extends JukeboxPick { st: string; file: string; start: number; dur: number }

/** A bar's keno screen (server systems/keno.ts, games/keno.ts): the last draw's number and its twenty
 *  numbers in the order drawn, seconds to the next draw, and your ticket there (spots, bet a draw,
 *  draws bought and left, what it's won so far and on the last draw it played). */
export interface KenoTicketView { spots: number[]; bet: number; draws: number; left: number; won: number; last?: { game: number; caught: number; paid: number } }
export interface KenoView { game: number; drawn: number[]; next: number; ticket: KenoTicketView | null }

export interface SalvageSave {
  phase: 'pickup' | 'awake';
  x: number; y: number;
  deliveries: number;
}
export interface FlyoverMark { x: number; y: number; count: number }
export interface SalvageMark { x: number; y: number; label: string }

export type S2C =
  | {t:'border';text:string;side?:import('./world/frontier').Side}
  | {t:'travel';code:string}
  | {t:'routes';links:Partial<Record<import('./world/frontier').Side,{code:string;seed:number}>>}
  | { t: 'mapStats'; residents:number[]; jobs:number[] }
  | { t: 'fleet'; view: import('./commercial').FleetView | null }
  | { t: 'ship'; view: import('./voyage').ShipView }
  | { t: 'warehouse'; line: import('./warehouse').Line; note?: string }
  | { t: 'fields'; fields: import('./cultivation').FieldView[] }
  | { t:'fishBoard'; board:import('./fishingLog').FishBoard }
  | { t:'holder'; pid:number; slot:number; pose?:import('./fishing').HolderPose }
  | { t:'angler'; pose:import('./fishing').AnglerPose }
  | { t: 'line'; line: import('./fishing').LineState }
  | { t: 'fish'; view: import('./fishing').FishView | null }
  | import('./ome').OMeReply
  | { t: 'payment'; request: string; status: 'pending' | 'rejected'; reason: string }
  | { t: 'payment'; request: string; status: 'paid'; receipt: PaymentReceipt }
  | { t: 'perf'; room: RoomPerformance }
  /** To a monitor: watching `room`. */
  | { t: 'watching'; room: string; universe: string; players: string[] }
  /** To a monitor, when the room sends its snapshots: the room's clock (ms) and the bytes of
   *  snapshot JSON it sent the players this time. */
  | { t: 'beat'; st: number; bytes: number; players: number;
    /** Where the time goes between the room and the monitor: the server's wall clock (ms) when the
     *  room sent the beat (`wt`, in its thread) and when the main thread handed it to the socket
     *  (`mt`); that socket's bytes still queued then (`buf`); the main thread's longest event-loop
     *  stall over the last second (`lag`, ms). */
    wt?: number; mt?: number; buf?: number; lag?: number }
  | { t: 'inspect'; kind?: InspectionTarget['kind']; id: number; info: Inspection | null }
  /** Room calendar day and month length, so the loading screen can show its season before the first snapshot. */
  | { t: 'welcome'; landscape?: RoomSettings['landscape']; suburbanLayout?: 1 | 2; id: number; room: string; seed: number; maxPlayers: number; dpm: number; cd?: number }
  /** `universe`: the room is in that universe (the page switches to it and asks again). */
  | { t: 'reject'; reason: string; universe?: string }
  /** Whether the game's listed and whether you host it; with what it goes by now (its name, or its
   *  host's: roomSettings.ts gameName) and its mode, for your list of games (lobby/characterStore.ts
   *  noteGame). Told again when the host changes. */
  | { t: 'privacy'; public: boolean; host: boolean; name: string; mode: string }
  /** The game's server settings: on joining, and whenever the host changes them. */
  | { t: 'settings'; settings: RoomSettings; cd?: number }
  /** Cheats have been used in this game (server systems/cheats.ts): on joining one, and at the first. */
  | { t: 'cheats' }
  /** e: changed/new entities; k: ids still in view and unchanged since the last snapshot. gd: the
   *  game day; cd: the calendar day (shared/calendar.ts: gd plus the `month` cheat's shift). sn:
   *  the snow on the streets when it's changed (shared/sim/snow.ts RoadSnow.wire). */
  | { t: 's'; st: number; hf?: number; ack: number; gt: number; gd?: number; cd?: number; bolt?: [number, number, number, number]; salvage?: SalvageMark; flyover?: FlyoverMark; corn?: import('./seasonalFields').FieldPose; balls?: number[]; awakened?: boolean; wx?: [number, number, number]; flood?: import('./world/flood').FloodWire; sn?: number[]; you: YouState; e: number[][]; k: number[]; names?: [number, string][]; fx: number[][];
      /** Who sits in a vehicle, when it changes (server systems/occupants.ts): [vehicle, then per seat
       *  ped (0: empty), archetype, resident]. */
      oc?: number[][];
      /** Carolers singing within earshot (server kids/choir.ts): heard from their grown-up. */
      ch?: ChoirSong }
  | { t: 'players'; list: PlayerInfo[] }
  | { t: 'owners'; list: [number, string | null][] }
  | { t: 'profile'; p: Profile }
  | { t: 'campRecovery'; lot: number; rebuilt: number; winter: boolean }
  | { t: 'nightFade' }
  | { t: 'msg'; kind: 'info' | 'chat' | 'kill' | 'money' | 'warn'; text: string }
  | { t: 'console'; lines: string[]; words?: Record<string, string[]> } // what a console line printed back (words: what Tab completes, '' the commands)
  | { t: 'mission'; m: MissionInfo | null; result?: 'passed' | 'failed'; retry?: string }
  /** `ends`: server ms the round ends (timed modes); `it`: the player id who's "it" (tag). */
  | { t: 'mode'; mode: string; round: number; ends?: number; it?: number }
  | { t: 'round'; mode: string; winner: string; standings: [string, number][] }
  | { t: 'pong'; ts: number; st: number }
  /** Cell phone: a contact (gang id) calling, a call missed, or a call over (with what they said). */
  /** `name`/`sub`: a caller the phone doesn't know (a crewmate) and what they want, for the ring. */
  | { t: 'call'; gang: string; state: 'ring' | 'missed' | 'end'; text?: string; name?: string; sub?: string }
  /** A text message to the phone. */
  | { t: 'text'; from: string; body: string }
  | { t: 'orderHomes'; homes: { id: string; label: string }[] }
  | { t: 'orderError'; reason: string }
  /** Your phone or counter order (systems/roverOrders.ts): on its way with `robot` (its name), or '' once it's
   *  handed over, refunded or gone (the app's rows can be picked again). */
  | { t: 'orderOut'; robot: string; destination?: string; waiting?: boolean }
  /** A spoken exchange on the phone (packs/calls.ts): each part is [caller, situation, exchange
   *  index], played in order; `via` sets how it sounds (a payphone's line, or a cell's), or
   *  `face`: in person with `ped`, whose bubbles are drawn over them (systems/faceTalk.ts). */
  | { t: 'talk'; via: TalkVia; parts: [string, string, number][]; ped?: number }
  /** You walked up to someone and talked (systems/meet.ts): their card over them, and what they
   *  say back (after your own hello, which comes as a `talk`). */
  | import('./conversations').SocialReply
  | { t: 'meet'; ped: number; card: MeetCard; says: string }
  /** Story (server game/story, shared/story/types.ts): the missions you can start, where. */
  | { t: 'story'; markers: StoryMarker[] }
  | import('./grow').GrowReply
  | { t: 'chapters'; entries: { id: string; title: string; op: 'retry' | 'replay' | 'cancel'; detail: string }[] }
  | { t: 'storyCut'; id: number }
  /** Story: comic panels, or a scene (letterbox, the camera on a point or a ped, `zoom` pushing
   *  in, bubbles), to play and then answer with storyAck `id`. */
  | { t: 'storyPlay'; id: number; panels?: StoryPanel[]; scene?: { focus: [number, number] | number; zoom: number; lines: StoryBubble[] } }
  /** Story: bubbles said while you play (in the car, on the way); nothing waits on them. */
  | { t: 'storyLines'; lines: StoryBubble[] }
  /** Story: someone watching (`ped`), what they can see drawn on the ground: `range` m, `cone` rad
   *  wide, facing `face` and looking `sweep` rad either side every `period` s, `at` s into it.
   *  `ped` 0: nobody's watching now. */
  | { t: 'storySight'; ped: number; range?: number; cone?: number; face?: number; sweep?: number; period?: number; at?: number }
  /** People (packs/calls.ts PEOPLE_CONTACTS) whose number you have. */
  | { t: 'people'; ids: string[] }
  /** The other players in the room, for your phone's contacts: [player id, name, color, 1 if in
   *  your crew, 1 if they've asked you to join theirs]. Resent whenever any of it changes. */
  | { t: 'crew'; list: [number, string, string, number, number][] }
  /** A player asking you to join their crew. */
  | { t: 'crewAsk'; from: number; name: string }
  /** A car's radio was retuned (by anyone riding in it), or you got into a car someone retuned:
   *  its station (-1 off). Everybody in the car hears the same broadcast. */
  | { t: 'radio'; vid: number; station: number }
  /** A message left on your phone when you missed someone's call: parts as in `talk`. */
  | { t: 'voicemail'; from: string; parts: [string, string, number][] }
  /** Vault doors standing open (interior indexes; world/interiors.ts). */
  | { t: 'gates'; open: number[] }
  /** Only emitted by the isolated loopback combat-lab script; no client command enables it. */
  | { t: 'combatLab'; boxes: import('./world/shapes').Box2[] }
  /** Everything put down in rooms: sent on joining and whenever it changes; mine marks yours. */
  | { t: 'optics'; list: import('./optics').Tripod[] }
  | { t: 'placed'; list: import('./placing').Placed[] }
  /** A zoo's office: how it stands (shared/zoo/view.ts), grounds `g`. */
  | { t: 'zoo'; g: number; v: import('./zoo/view').ZooView }
  /** The services players can own (ServiceSpec.owned): every one, on joining and whenever one changes. */
  | { t: 'owned'; list: OwnedView[] }
  /** Doors standing open (world/doors.ts id * 2, + 1 when swung toward +n): the whole list, sent when
   *  any door opens or shuts, and on joining. */
  | { t: 'doors'; open: number[] }
  /** Street props knocked flat (world/breakables.ts index, and the way it fell in centiradians);
   *  the whole list, sent when it changes and on joining. */
  | { t: 'props'; down: [number, number][] }
  | { t: 'fences'; down: [string, number][] }
  /** Yard hedges flattened (world/hedges.ts index, and how far in twentieths: 20 flat); the whole
   *  list, sent when it changes and on joining. */
  | { t: 'hedges'; flat: [number, number][] }
  /** The character's progress, for the browser to save (sent every few seconds and after buys). */
  | { t: 'save'; id: string; p: CharacterProgress }
  /** A character's hardcore rules and fate as the server keeps them (server/fate.ts), to save with
   *  it: on joining, and when One Life ends them (the connection's cut after) or they're sent down. */
  | { t: 'fate'; id: string; rules?: import('./hardcore').HardRules; fate?: import('./hardcore').Fate }
  /** Who in the game is doing Jail Time with bail on it (server systems/bail.ts): sent to everyone
   *  when it changes, for the bail bonds counter, the phone's Bail app and the charge sheet. */
  | { t: 'inside'; list: Inmate[] }
  /** A race at a speedway (server systems/races.ts; null: none on) and the race offices' best-laps
   *  boards: twice a second while there's a race, and on joining. */
  | { t: 'race'; race: import('./race').RaceView | null; board: import('./race').BestLaps }
  /** A table you're playing at, as you see it (null: you've left table `id`; a seat can be held at a
   *  bar game while you play at another table, so there can be two). */
  | { t: 'table'; v: TableView | null; id?: number }
  /** A bar's jukebox (server systems/jukebox.ts), to everyone when it changes. */
  | { t: 'jukebox'; table: number; now: JukeboxNow | null; queue: JukeboxPick[] }
  /** An arcade cabinet's high-score table (server systems/arcade.ts): to everyone when it changes,
   *  every one that has on joining. */
  | { t: 'arcade'; table: number; rows: import('./arcade/types').ArcadeRow[] }
  /** Your coin went in: a play on that cabinet, the game's seed (its `play` id goes back with the score).
   *  On a cabinet for several: `wait` while others can still join (`seated` so far, `left` seconds of
   *  the window, `host` for the one who can start it now); then the start, with how many `seats` and
   *  yours (`seat`, 0 the first coin, then in the order they joined). */
  | { t: 'arcPlay'; table: number; play: number; seed: number; wait?: boolean; seated?: number; left?: number; host?: boolean; seats?: number; seat?: number }
  /** A cabinet for several with a coin in and a seat free (or not any more). */
  | { t: 'arcOpen'; table: number; open: boolean }
  /** Another seat's inputs on a cabinet for several, from step `n`, a character a step
   *  (shared/arcade/types.ts packInput); `gone` when they've left. */
  | { t: 'arcIn'; table: number; seat: number; n: number; s: string; gone?: boolean }
  /** A bar's keno screen: to everyone when it draws, and to you when your ticket changes. */
  | { t: 'keno'; table: number; v: KenoView }
  /** Friends with a card game whose number you have: [id, name]; and the gangs whose back-room
   *  game you've been invited to (or sat in), so the map can show it. */
  | { t: 'friends'; list: [string, string][]; games?: string[] }
  /** The property app's listings (asked for with `sellow` `list`, resent after you buy or sell). */
  /** `open`: the listing to open (one you've just bought). */
  | { t: 'sellow'; list: SellowListing[]; trends: number[][]; open?: string }
  /** Your bag, when it or what's around you changes. */
  | ({ t: 'bag' } & GearView);

/** What a listing is, for the property app's filters (their names: RULES.listings.kinds). */
export type SellowKind = 'house' | 'flat' | 'business' | 'grounds';

/** A property as the phone's property app lists it (server game/sellow.ts): for sale, a player's, or
 *  yours. `key` names where it's from and which ('home:12', 'firm:3', 'prop:7', 'owned:2', 'zoo:0').
 *  `what` says what it is (a business's trade); `district` where; `area` m² and `rooms` (homes);
 *  `takings` what a business takes a day, `staff` its people. `close`: how it's bought, 'app' here,
 *  'offer' from its player owner, '' not for sale; `sell` what selling yours here pays. `estimate` its
 *  Sellestimate (server game/sellestimate.ts), and `di` its district's index into the message's
 *  `trends` (its price history: the estimate scaled by them). A player's own listing: `ask` their
 *  price (close 'offer' to anyone else), the `offers` on it (theirs to see), and `myOffer` yours.
 *  Homes to rent (server game/rentals.ts): `rent` a day if it's up for rent; let, `tenant` who rents
 *  it (shown to its owner) and its `tenantRent`; `renting` you do, and `owed` rent you're behind. */
export interface SellowListing {
  canPlace?: boolean; // A walk-in equipment room exists at this address.
  /** Exact city lot for the photo (the x/y position remains the navigation waypoint). */
  key: string; kind: SellowKind; name: string; what: string; district: string; lot: number; x: number; y: number; price: number;
  area?: number; rooms?: number; garage?: number; takings?: number; staff?: number;
  owner?: string; mine?: boolean; close: 'app' | 'offer' | ''; sell?: number;
  estimate: number; di: number;
  ask?: number; offers?: { id: number; from: string; amount: number }[]; myOffer?: number;
  /** Home offer terms to echo when bidding. Only the landlord sees the tenant's name. */
  terms?: string;
  /** Echo this rental listing's ID and displayed daily rent when signing. */
  rentQuote?: string;
  rent?: number; tenant?: string; tenantRent?: number; renting?: boolean; owed?: number;
  /** An apartment: its building, its floor (the street level 1) and its number on the door ("3A";
   *  server game/flats.ts). */
  building?: string; floor?: number; apt?: string;
}

/** A firm (server game/firms.ts): its building's door, what clears in a day at full staff (`net`),
 *  its price (yours: what you'd get for it), who owns it; `buy`: it can be bought. */
export interface FirmListing { id: number; lot: number; suite: number; x: number; y: number; name: string; trade: string; zone: string;
  staff: number; net: number; price: number; owner: string; mine?: boolean; buy?: boolean }

/** A home on the market or a player's (server game/housing.ts): its door, district, floor (m²) and
 *  price (a player's: what it's worth); `owner` the player's name, `mine` yours. */
export interface HomeListing { id: number; lot: number; unit: number; x: number; y: number; zone: string; area: number; price: number; owner?: string; mine?: boolean }

/** A card or casino table as one player sees it (server systems/cardTables.ts builds it; the pane,
 *  client hud/cardTable.ts, draws it). Cards are 0..51 (games/cards.ts), -1 face down. */
export interface TableView {
  id: number;
  name: string;
  game: string;
  stakes: [number, number];
  /** Poker: your chips at the table (house games bet straight from your cash). */
  chips: number;
  /** What's been happening, newest last. */
  log: string[];
  /** A card table: you've stepped away mid-hand, your seat held (server systems/cardAway.ts), and
   *  the seconds left on your move (counted down from when this came; none: nothing's on you). */
  away?: boolean;
  clock?: number;
  poker?: {
    street: string; board: number[]; pot: number; toCall: number; minTo: number; maxTo: number; yourTurn: boolean;
    you: number; dealer: number; acting: number;
    /** `last`: what each last did ("Raise to 400", "Fold", "SB"). */
    seats: { name: string; stack: number; bet: number; folded: boolean; allIn: boolean; out: boolean; cards: number[]; drew?: number; last?: string }[];
    /** Between hands: you can rebuy (you're out of chips) or the next deal is coming. */
    between: boolean;
    /** The main pot, then side pots; the big blind (or the smallest bet); the last showdown. */
    pots: number[];
    big: number;
    result: { seat: number; won: number; hand: string }[] | null;
    /** The one to act thinking it over (or the next deal coming): [seconds left, of]. */
    clock: [number, number] | null;
    /** Between hands: how far you may top up your chips to (the table's biggest buy-in). */
    topTo: number;
  };
  bj?: { hands: { cards: number[]; bet: number; total: number }[]; active: number; dealer: number[]; dealerTotal: number; phase: string; outcome: string[] };
  /** Roulette: the last number, the ones before it, and the last spin's bets [kind, number,
   *  amount, back] (back: what each paid, stake included; 0 lost). */
  roulette?: { last: number; history: number[]; bets: [string, number, number, number][] };
  dice?: { variant: string; point: number; main: number; bet: number; side: string; last: [number, number] | null; said: string; history: number[] };
  /** Craps (shared/games/craps.ts): the point (0 off), your bets [kind, number, amount, odds],
   *  the last rolls (newest first). */
  craps?: { point: number; bets: [string, number, number, number][]; last: [number, number] | null; said: string; history: number[] };
  slots?: { reels: number[] | null; won: number };
  /** Faro: `dealt` per rank (deuce .. ace), what the casekeeper's counted out of the box. */
  faro?: { turn: [number, number] | null; bets: [number, number][]; left: number; said: string; dealt: number[] };
  /** Pool, darts and shuffleboard (server systems/barGames.ts): the match. */
  bar?: BarMatchView;
  pool?: PoolView;
  darts?: DartsView;
  shuffle?: ShuffleView;
  /** Cheating (RULES.cardCheats), when you could right now: which moves, and the cards you've
   *  peeked at (seat index → cards). */
  cheats?: string[];
  peeked?: [number, number[]][];
}

/** A pool or darts match (server systems/barGames.ts): the two sides (you're `you`), the stake each
 *  put in and the pot; `waiting`: you're alone at it (play a regular, or wait for a challenger);
 *  `busy`: a shot's still rolling or the regular's thinking; `over`: it's won (play again or leave). */
/** A bar game at a table: the sides (two, or at darts one to six), who's up, the stake and the pot.
 *  `host`: you sat down first and start the game (darts); `practice`: on your own, for nothing. */
export interface BarMatchView { names: string[]; you: number; stake: number; pot: number; waiting: boolean; busy: boolean; over: boolean; winner: number; turn: number; said: string; wins: number[]; variant?: string;
  host?: boolean; practice?: boolean;
  /** Your knack at this game (shared/games/barSkill.ts): level, XP, the cue or darts you play with. */
  knack?: import('./games/barSkill').Knack;
  /** Each side's card: their look (players with a character) and their level at this game. */
  seats?: BarSeat[];
  /** Mid-match, the sides stepped away from the table (their seats held; server systems/barClock.ts). */
  away?: boolean[];
  /** Seconds left on the turn now, when sent (a player's turn, nothing moving). */
  clock?: number }
export interface BarSeat { look?: CharLook; rating: number }
/** The game (games/poolGames.ts), the balls as [number, x, y] in meters (on the table only); `call`:
 *  this shot calls its pocket (the 8); `push`: nine-ball's push out ('may' this shot, 'choose' take it
 *  or hand it back); `fouls` in a row each side. `shot`: the last shot, to replay from `before`
 *  ([number, x, y, on]: exact, so the replay matches) with the cue ball struck at (vx, vy) with `spin`
 *  and `side` (games/pool.ts simulate). Moves send the cue's angle ×10000, power ×1000, then k: spin
 *  and side ×100, the pocket called (-1 none), 1 for a push out; where to place the cue ball in mm;
 *  'take' (n 1) or hand back (n 0) after a push out. */
export interface PoolView {
  kind: '8ball' | '9ball';
  balls: [number, number, number][];
  groups: ['solids' | 'stripes' | null, 'solids' | 'stripes' | null];
  hand: '' | 'anywhere' | 'kitchen';
  breakShot: boolean;
  call: boolean;
  push: '' | 'may' | 'choose';
  fouls: [number, number];
  shot: { id: number; before: [number, number, number, number][]; vx: number; vy: number; spin: number; side: number } | null;
}
/** The game at the board (games/dartsGame.ts): its mode and name (with its rules), the round, what
 *  everyone's aiming at this round (if it's the same for all), each player's line on the scoreboard
 *  (cricket: their marks on 20 down to 15 and the bull), this turn's darts [x mm, y mm (up the board),
 *  label, 1 if it's shown again in the slow replay], where the thrower would aim [number, 1/2/3];
 *  practice: one player, no money; `match`: played in legs (and sets), which leg this is and the legs
 *  (this set's) and sets each has won. A throw sends where you let go, in mm. */
export type DartsDart = [number, number, string, number];
export interface DartsView {
  mode: string; name: string; round: number; target: string;
  players: { score: string; note?: string; out?: boolean; marks?: number[] }[];
  darts: DartsDart[]; aim: [number, number]; bust?: boolean; practice?: boolean;
  match?: { leg: string; legs: number[]; sets?: number[] };
}
/** Shuffleboard (games/shuffleRules.ts): the weights on the board as [n, x, y] in meters (n 0..3 the
 *  first side's), the score, who threw first this frame, weights thrown in it (8: the frame's done and
 *  scored, the board still showing). `slide`: the last throw, to replay from `before` ([n, x, y]:
 *  exact) with weight `n` let go at (x, y) at (vx, vy) (games/shuffleboard.ts simulate). A throw
 *  sends where you let go across the board (mm), the heading ×10000, then k: the power ×1000 and how
 *  far down the board you let go (mm). */
export interface ShuffleView {
  weights: [number, number, number][];
  score: [number, number];
  first: number;
  thrown: number;
  frame: number;
  /** Each frame played: what each side scored in it. */
  frames: [number, number][];
  slide: { id: number; before: [number, number, number][]; n: number; x: number; y: number; vx: number; vy: number } | null;
  /** The weight in the thrower's hand, where it is now (meters), for the other screens to watch. */
  hand?: [number, number] | null;
}

/** A game as the front end lists it (server lobby.ts): public ones, or ones asked for by code. */
export interface RoomListing {
  code: string; universe: string; players: number; max: number; names: string[];
  /** Its mode (packs MODES id), host's name, when it started (epoch ms) and whether it's listed. */
  mode: string; host: string; since: number; public: boolean;
  /** The name its host gave it ('' for none: roomSettings.ts gameName names it for the host). */
  name: string;
  /** Cheats have been used in it (for the rest of its life). */
  cheats?: boolean;
}

export const PLAYER_COLORS = ['#ff5a4f', '#4fa3ff', '#ffd34f', '#5fe07a', '#c77dff', '#ff9a3c', '#3ce0e0', '#ff6ec7'];
