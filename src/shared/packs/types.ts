import type { KenoSpec } from '../games/keno';
import type { ShopHours } from '../shopHours';
import type { StoreyUse } from '../world/storeyRooms';
import type { GunSlot, PartSlot, PartSpec } from './partTypes';
// Pack schemas. Packs hold nouns (content, numbers, names). The engine holds verbs and
// only ever refers to pack entries through these fields, never by a pack id.

/** A box in a vehicle/prop model, in fractions of the object's length (x), width (y), height (z). */
export interface Part {
  x: [number, number];   // -0.5..0.5 along length (+ = front)
  y: [number, number];   // -0.5..0.5 across width (+ = right side)
  z: [number, number];   // 0..1 of height
  paint: Paint;
  /** Optional side silhouette [x, z] points; when set the part is this outline extruded across y. */
  profile?: [number, number][];
  /** `leg_*`: a mount's leg (front/rear, left/right), swung by its gait from the top of the box. */
  tag?: 'rotor' | 'tailrotor' | 'turret' | 'barrel' | 'siren' | 'headlight' | 'taillight' | 'leg_fl' | 'leg_fr' | 'leg_rl' | 'leg_rr';
}

export type Paint = 'body' | 'glass' | 'dark' | 'chrome' | 'trim' | 'headlight' | 'taillight'
  | 'red' | 'blue' | 'white' | 'black' | 'yellow' | 'olive' | 'tire' | `#${string}`;

/** `legs`: a ridden animal (a horse, a team pulling a wagon): no wheels, the rider sits astride.
 *  `jet`: an airliner, flown by its airport's timetable (no wheels drawn: its model has its gear).
 *  `sled`: a snowmobile: skis steer, a track drives (no wheels drawn), ridden astride (sim/sled.ts). */
export type Movement = 'wheels' | 'bike' | 'tracks' | 'rotor' | 'boat' | 'legs' | 'rail' | 'jet' | 'plane' | 'sled';

export interface CrimeSpec {
  /** Heat added when a lawful unit sees it (civilian witnesses report half). */
  heat: number;
  /** Label on the offender's felony record; crimes without one (gunfire) only add heat. */
  felony?: string;
  /** Seconds before the same felony is recorded again for one player. */
  cooldown?: number;
  /** Bail a count of it adds (RULES.bail; default its heat times `perHeat`). */
  bail?: number;
}

/** Fractions of the body width lost toward the ends and the top. */
export interface BodyShape {
  nose: number;     // width lost at the very front (rounded corners)
  tail: number;     // width lost at the very back
  tumble: number;   // width lost at the roof (cabin narrower than the body)
  round?: number;   // length fraction over which the ends curve in; default 0.16
  hips?: number;    // extra width over the rear wheels (sports cars), fraction of width
}

/** A tune for a vendor's music box. `melody` (and an optional `bass` line under it) are notes with their
 *  lengths in `unit`s, "E5:2 F#5:1 r:1" (r a rest); `unit` is the note value one counts (8: an eighth,
 *  16: a sixteenth) at `bpm` quarter notes a minute. */
export interface VendorSong { name: string; bpm: number; unit: 8 | 16; melody: string; bass?: string }

export interface VehicleSpec {
  /** Front and rear wheel radii in metres for unequal axles. */
  wheelRadii?: [number, number];
  id: string;
  name: string;
  movement: Movement;
  length: number; width: number; height: number;
  mass: number;
  maxSpeed: number;     // m/s
  accel: number;        // m/s^2
  brake: number;        // m/s^2
  reverse: number;      // max reverse speed m/s
  grip: number;         // lateral grip (1/s)
  turnIn?: number;      // oversteer when steering at speed, 0..0.5 (GTA2 turn_in); default 0.15
  /** How it copes with snow on the road (sim/snow.ts): 1 an ordinary car (the default); more, better
   *  (a 4x4, a heavy truck on duals, a tank's tracks); less, worse (a bike, wide tires on a
   *  rear-drive sports car). */
  traction?: number;
  turnRate: number;     // rad/s at full lock
  hp: number;
  seats: number;
  price: number;        // dealer price; also chop-shop value base
  colors: number[] | 'civil' | 'bright' | 'dull';
  roles: string[];      // spawn roles: traffic, parked, police, ambulance, fire, military, ...
  siren?: boolean;
  /** A work vehicle (a snow plow, a street sweeper): the horn button switches its work on and off
   *  (VF.work): its blade down, its spinners turning, its amber beacons flashing (client
   *  render/workParts.ts). Traffic doesn't pull over for it, as it does for a siren. */
  works?: boolean;
  /** A plow: how wide a strip of the street its blade clears while it works (m, across, the blade
   *  angled), the middle of it this far ahead of the vehicle's middle (m). */
  blade?: { width: number; ahead: number };
  /** Sound voices (src/client/audio/sound.ts): the horn it honks and the engine heard while you
   *  drive it. Without them it has no horn / no engine sound. */
  horn?: string;
  /** A vendor whose horn is a tune (an ice cream truck): people strolling within this many meters
   *  hear it, and some come and line up at its curbside hatch (server ai/treats.ts). */
  customers?: number;
  /** A vendor's music (its horn switches it on and off): songs played on a music box, one per van, looped
   *  (client audio/vendorMusic.ts). */
  songs?: VendorSong[];
  /** A truck whose back doors give (server systems/cargoDoors.ts): `hits` bullets in them and they
   *  swing open, and `n` of `item` (a pack item id) tumble out behind it as it goes. */
  cargoDoors?: { hits: number; item: string; n: number };
  engine?: string;
  /** A ridden animal's gaits (sim/mount.ts): speeds (m/s) at a walk, trot, canter (a full
   *  throttle) and gallop (Sprint); how fast it picks speed up and lets it go (m/s²); its turn rate
   *  (rad/s) standing or walking and at a gallop; how fast it backs up. With `gaits` a vehicle
   *  moves as a mount, not a car. */
  gaits?: { walk: number; trot: number; canter: number; gallop: number; accel: number; slow: number; turnSlow: number; turnFast: number; back: number };
  /** How far a stride carries it against a horse's (render/legs.ts; default 1): a penguin's short
   *  steps (~0.3) swing its feet often, a giraffe's long ones (~1.6) slowly. */
  stride?: number;
  /** A mount's wind: it can gallop for up to `gallop` seconds, then has to canter while it gets its
   *  wind back, `recover` seconds of gallop per second off it (default 0.5: half as fast as it
   *  spends it). */
  stamina?: { gallop: number; recover?: number };
  /** A mount's temperament (server/game/systems/mounts.ts): `nerve` 0..1, how often it holds steady
   *  when a gun goes off or something blows up near it (else it rears, then bolts if nobody holds
   *  it); `buck` 0..1, how readily a rearing horse throws its rider; `lame`, the share of its health
   *  below which it limps (no faster than a trot) until it heals. */
  temper?: { nerve: number; buck: number; lame: number };
  /** Comes at a whistle (the Call key) to the player who last rode it. */
  comesWhenCalled?: boolean;
  /** Livestock: left to itself it grazes, standing and ambling about near where it was found
   *  (systems/graze.ts); spooked, it bolts like a loose horse. */
  grazes?: boolean;
  /** A big cat loose in the city (server systems/stalker.ts): about once in `every` seconds a player
   *  spends in sight of one of its `prey` (ped ids) out in the street, it comes out of nowhere at
   *  him, pounces and mauls him, then runs off (or is shot). */
  stalks?: { prey: string[]; every: number };
  /** Horse-drawn runners with seats pivoting on the trailer hitch. */
  runners?: boolean;
  /** A team-drawn wagon: unhitching (the Hitch key, stopped) leaves the wagon standing as
   *  `wagon` and you driving the bare `team` (vehicle ids). */
  hitch?: { team: string; wagon: string };
  /** A wagon standing without its team (seats 0): a team backed up to its pole hitches on and it
   *  becomes this vehicle (whose `hitch.team` is that team). */
  hitchAs?: string;
  /** What it's made of (shared/materials.ts says what each does): `metal` (default: sparks, dents,
   *  smokes, burns and blows up), `wood` (dust, goes down), `flesh` (bleeds, falls and lies down). */
  material?: 'metal' | 'wood' | 'flesh';
  armored?: boolean;    // occupants immune to small arms
  /** A garage can fit it with armor plating (packs/garageTypes.ts PartNeeds). */
  armorable?: boolean;
  /** A garage can fit it with a lift kit (trucks and SUVs). */
  liftable?: boolean;
  openTop?: boolean;    // occupants can be shot
  crushes?: boolean;    // drives over cars
  weapons?: string[];   // vehicle weapon ids fired by the driver
  /** A driver-aimed turret and how fast it traverses (rad/s): tanks, gun trucks. Without one,
   *  mounted weapons fire straight ahead. */
  turret?: number;
  /** Seats you sit on in plain sight (motorcycles, open-top cars), in seat order (0 drives): where
   *  the hips go (meters from the center, x + = forward, y + = to the driver's right; height off the
   *  ground) and how far they lean forward (radians; negative leans back into a seat). Riders are
   *  drawn; occupants of other vehicles aren't. */
  saddles?: { x: number; y?: number; z: number; lean: number }[];
  /** Places to sit in an open load bed (a pickup's), seats after the cab's `seats`: players ride
   *  there once the cab's full, seen by everyone and in the open (shared/sim/truckBed.ts). Where the
   *  hips go (meters, as `saddles`) and which way they face (rad from ahead, + to the right). */
  bed?: { x: number; y: number; z: number; facing: number }[];
  /** The driver's eyes, looking out in first person (meters, as `saddles`: x forward, y to the
   *  right, z off the ground). Without it the client works it out from the size (game/carEye.ts). */
  eye?: { x: number; y: number; z: number };
  /** Authored body shared with another vehicle type, e.g. a detached tractor. */
  bodyModelId?: string;
  /** What its dash is like ('sport', 'mdt', 'fleet'...): with one, your phone sits on the dash on its
   *  side while you ride (client hud/phone.ts landscape). Without (a horse, a 1930s car) it's in hand. */
  dash?: string;
  /** Its rear side and back windows' glass (client render/glassTint.ts): 'privacy', dark (SUVs,
   *  vans, limos); without, light like the front ones. The windshield's always clear. */
  glass?: 'privacy';
  model: Part[];
  /** Plan-view body shaping (seen from above): without it the body is a straight-sided box. */
  shape?: BodyShape;
  /** Meters behind the center that the vehicle pivots on when it turns (its rear axle). Without it,
   *  vehicles turn about their center (arcade cars). */
  rearAxle?: number;
  /** Bare tractor: fifth-wheel center and back of the solid cab, meters behind its center. */
  fifthWheel?: { offset: number; cabRear: number };
  /** Front and rear axle distances for a wheel lift, as fractions of model length. */
  towAxles?: [number, number];
  /** Truck-style turning: tightest circle at a crawl (m) and most cornering force (m/s²). */
  minTurnRadius?: number;
  maxLateral?: number;
  /** Articulated trailer (engine shared/sim/trailer.ts); its box runs back from the hitch. `hitch`:
   *  meters behind the vehicle's center (the fifth wheel or ball); `axle`: meters from the hitch
   *  back to the trailer's axle, the middle of a tandem (default 0.8 of its length), what it swings
   *  on; `fold`: the most it can swing off the tractor's line (rad, default 1.45), where it
   *  jackknifes. Its weight (engine shared/sim/trailerBody.ts; the tractor's is the vehicle's
   *  `mass`): `mass`, kg as it usually runs loaded (default half the tractor's); `brakes`, what its
   *  own brakes do on dry pavement (m/s², default 4.5: past its tires' grip they lock); `sway`, how
   *  readily its tires give at speed (default 1, 0 none). `stalls`: horses it carries (engine
   *  systems/horseboxes.ts). */
  trailer?: { length: number; width: number; height: number; model: Part[]; hitch?: number; axle?: number; fold?: number;
    mass?: number; brakes?: number; sway?: number; stalls?: number };
}

export type WeaponKind = 'melee' | 'hitscan' | 'projectile' | 'thrown' | 'flame';

/** One piece of a street prop's model, standing at the prop's spot (`out`: meters out over the
 *  road, for a lamp's arm and head; `lamp`: lights up at night). */
export interface StreetPropPart {
  shape: 'cyl' | 'box' | 'stopFace'; w: number; h: number; d?: number; y?: number; out?: number; color: string; lamp?: boolean;
  /** Traffic-light arms reach across their own road: `arm` spans the reach, `end` hangs at its tip. */
  span?: 'arm' | 'end';
}

/** A fixture part: a box-model part (fractions of the fixture's size, +x its front), in one of a
 *  few shapes; `spin` turns about its own x axis (a windmill's wheel). */
export interface FixturePart {
  x: [number, number]; y: [number, number]; z: [number, number];
  /** A color, or 'body': the fixture's own color (one of its `colors`, per fixture). */
  paint: `#${string}` | 'body';
  shape?: 'box' | 'cyl' | 'cone' | 'gable';
  spin?: boolean;
}

/**
 * A fixture: something built or growing that the world places (shared/world/fixtures.ts) and the
 * renderer draws from its parts: a church, a water tower, a barn, a corral, a windmill, a cactus.
 * `site` says where: in place of a generated building on a street lot ('lot'), on a town square
 * ('square'), in a homestead's yard beside the house ('yard'), out in open country ('wild'), or on
 * the street lot beside a railway station, facing the track ('station': a depot).
 * `chance` per lot (or, 'wild', per 10,000 m²), at most `most` per town (district). `solid`: its
 * footprint ('box'), a trunk of that radius (m), or an outline with a gate in front ('ring': a
 * corral); none, it can be walked through.
 */
export interface FixtureSpec {
  /** Named structure that can be inspected together with its lot. */
  buildingName?: string;
  id: string;
  site: 'lot' | 'square' | 'yard' | 'wild' | 'station';
  zones: string[];
  chance: number;
  most?: number;
  /** Footprint (m: along its front, x; across, y) and height (m). */
  size: [number, number]; height: number;
  solid?: 'box' | 'ring' | number;
  colors?: string[];
  parts: FixturePart[];
}

/** Street furniture vehicles can knock over (packs/streetProps.ts). */
export interface StreetPropSpec {
  id: string; name: string;
  /** Its footprint (m): what a vehicle hits. */
  radius: number;
  /** A vehicle at least this fast (m/s) knocks it flat; slower, it's in the way like a wall. */
  knockSpeed: number;
  /** Damage the vehicle takes knocking it over, and the share of its speed it keeps. */
  carDamage: number; slow: number;
  /** Where the city puts it: down the roads `every` meters, on block curbs (`perBlock` min..max,
   *  `busyOnly`: only on busy blocks), at each lit junction's approaches (`signal`), or in front of
   *  the buildings facing a back alley (`alley`: `perLot` min..max a building, standing against its
   *  wall clear of the door, or fixed up on it, `onWall`; world/alleyProps.ts). */
  along: 'road' | 'kerb' | 'signal' | 'stop' | 'alley'; every?: number; perBlock?: [number, number]; busyOnly?: boolean;
  perLot?: [number, number]; onWall?: boolean;
  /** Its footprint's depth out from the wall (m), when it's longer along the wall than out from it
   *  (a dumpster): the room it needs in front of a building. `radius` otherwise. */
  depth?: number;
  /** What knocking it over throws up; `jet`: a column of water out of the broken stub for as long
   *  as it's down (a hydrant). */
  fx?: 'spark' | 'water' | 'jet';
  parts: StreetPropPart[];
  /** A model built in Blender (art/street.py) drawn in place of `parts` once it's loaded: +x out
   *  toward the road. `parts` still say where a lamp's head is and stand in until then. */
  model?: string;
  /** A traffic light's heads (along 'signal'), drawn live by the client: one over each approaching
   *  lane hung under the `span: 'arm'` part, and one on a bracket on the side of the post. */
  head?: SignalHeadSpec;
}

/** A park's skating rink (world/rinks.ts places one in each park with room for it): boards round a
 *  surface that's ice in some months and a roller court the rest, a hut renting and selling skates,
 *  and skaters going round while anyone's near. Sizes are the models' (the universe's art). */
export interface RinkSpec {
  /** What the map calls it. */
  name: string;
  /** Its pin on the map (at the hut) and legend row. */
  icon: MapIcon;
  /** The surface: its length and width and its corners' radius (m), as the models are built. */
  length: number; width: number; corner: number;
  /** The months (1-12) it's ice; the rest of the year it's a roller court. */
  ice: number[];
  /** The models: a 2 m board, the gate, a corner, the two surfaces, the hut, the lace-up bench. */
  models: { board: string; gate: string; corner: string; ice: string; court: string; hut: string; bench: string };
  /** The hut: a pair rented for the visit (given back when you leave the rink behind) or bought to
   *  keep, the item `skates` (ItemSpec id); dollars. */
  rent: number; buy: number; skates: string;
  /** The rink's speakers: the first of these stations on the dial (a holiday's only in its month). */
  music?: string[];
  /** On skates (sim/skate.ts): top speed and push (m/s, m/s²), the glide's slowing (per s) and
   *  the hard stop's (m/s²), how fast you carve round (rad/s), and the speed into the boards or a
   *  turn past which you go down (m/s). On roller skates the glide slows by `roll` times as much. */
  skate: { top: number; push: number; glide: number; stop: number; carve: number; fall: number; roll: number };
  /** Skaters going round while someone's near: how many, and the share of them that are kids. */
  skaters: number; kids: number;
}

/** Garden hedges round a modern town's yards (world/hedges.ts): too dense to walk through freely, too
 *  soft to stop a car dead. */
export interface HedgeSpec {
  /** On foot in a standing hedge: this share of your pace (a flattened one lets you by quicker). */
  footPace: number;
  /** A vehicle in a standing hedge loses speed at this rate (per s), more at speed: × (1 + speed /
   *  `dragSpeed`). */
  drag: number; dragSpeed: number;
  /** At or above this speed (m/s) a vehicle breaks straight through, flattening what it hits, and
   *  keeps `keep` of its speed. */
  breakSpeed: number; keep: number;
  /** A vehicle `refMass` heavy (kg) is slowed as given; a lighter one more (bikes), a heavier one
   *  less: × refMass / mass, held between `heavy` and `light`. */
  refMass: number; light: number; heavy: number;
  /** Pushing through slowly flattens it by this share per meter driven in it. */
  wearPerMeter: number;
  /** Damage a car takes breaking through a meter-and-a-quarter hedge (more for a taller one). */
  carDamage: number;
  /** Game days a flattened hedge takes to grow back in full. */
  regrowDays: number;
}

/** What a traffic light's heads look like: housing, backplate and its reflective border colors,
 *  the lens size (m), each lens lit and dark (red, amber, green), the side head's height (m). */
export interface SignalHeadSpec {
  housing: string; backplate: string; border: string; lens: number;
  lit: [string, string, string]; dark: [string, string, string]; poleY: number;
}

/** How a gun kicks and spreads as it fires (shared/sim/recoil.ts). Angles in radians. */
export interface WeaponRecoil {
  /** Each shot the aim climbs this much, and drifts this much aside (+ right: mostly the same way
   *  every shot, a little random on top). */
  kick: number;
  drift: number;
  /** It settles back toward where you aimed at this rate (rad/s). */
  recover: number;
  /** The cone a shot lands in, aimed and standing still; the most sustained fire widens it by. */
  cone: number;
  bloom: number;
  /** The cone's this many times wider running flat out, and fired from the hip (not aiming). */
  move: number;
  hip: number;
}

export interface WeaponSpec {
  id: string;
  name: string;
  kind: WeaponKind;
  slot: number;            // 0 melee .. 7 heavy
  damage: number;
  rate: number;            // shots per second
  range: number;
  spread: number;          // radians (a gun with `recoil`: its pellets' spread; melee: its arc)
  /** A gun's kick and cone (left out: the engine makes one from `spread`, no kick). */
  recoil?: WeaponRecoil;
  /** Equip seconds and fraction of a magazine reload when rounds transfer. Defaults preserve old packs. */
  handling?: { equip: number; loadAt: number };
  /** Hitscan: full-damage meters, damage share at max range, and regional multipliers. Armor stays global. */
  ballistics?: { fullDamage: number; minimum: number; head: number; limb: number };
  pellets?: number;
  auto: boolean;
  clip: number;            // 0 = no ammo (melee)
  reload: number;          // seconds
  vehicleMul: number;      // damage multiplier vs vehicles
  price: number;           // 0 = not sold
  ammoPrice: number;       // price per clip refill bundle
  ammoBundle: number;
  projectile?: { speed: number; fuse?: number; radius: number; blast: number; fire?: boolean; arc?: boolean };
  tracer: string;
  sound: string;
  /** Melee: the sound of it landing (else `sound`), how hard it shoves who it hits (m/s) and how
   *  long they reel, unable to act (s). */
  hitSound?: string;
  knockback?: number;
  stagger?: number;
  /** Melee: someone already down in front of you gets stomped on instead (this much damage), and
   *  stays down a moment longer (fists). */
  stomp?: number;
  /** Melee: how the blow's swung (shared/meleeSwing.ts; left out, worked out from `hold` and `size`). */
  swing?: MeleeSwing;
  hold: 'fist' | 'one' | 'two' | 'heavy' | 'throw';
  /** Where the other hand holds it, meters along the model from the grip (+ toward the muzzle);
   *  left out, it's worked out from the hold and the model's length. */
  support?: number;
  /** Carried on the shoulder rather than at the hip (a rocket launcher). */
  shoulder?: boolean;
  vehicleOnly?: boolean;
  driveBy?: boolean;       // usable from a car window
  /** Display length of the held mesh in meters (0 = nothing in the hand). */
  size: number;
  /** The weapon's 3D model (packs/weaponModels.ts), in the hand and in the gun shop. */
  model?: WeaponPart[];
  /** The space it takes in the inventory grid, [wide, tall] in cells (default 2×1). */
  cells?: [number, number];
  /** Which equip slot carries it (docs/INVENTORY.md): a long gun goes in Primary or Secondary.
   *  Default by kind: melee 'melee', thrown 'throw', anything else 'long'. */
  carry?: GunCarry;
  /** The slots it takes parts in, and what fits each (packs/partTypes.ts). */
  parts?: Partial<Record<PartSlot, GunSlot>>;
}

/** A melee weapon's swing (seconds, radians, meters). It winds up, sweeps from `arc[0]` to `arc[1]`
 *  (relative to the aim, + to the left) through the active part, then recovers. `reach`: from the
 *  body's middle to the weapon's tip at full stretch. `heft` (0..1): how heavy it is, which says how
 *  hard a blow rocks who it lands on (a flinch, a stagger, a knockdown). `cleave`: it carries on
 *  through someone into whoever's next in the arc (a bat, a pipe; not a fist or a blade's tip). */
export interface MeleeSwing { windUp: number; active: number; recovery: number; arc: [number, number]; reach: number; heft: number; cleave?: boolean }

export type { GunSlot, PartMods, PartSlot, PartSpec } from './partTypes';

/** The kinds of equip slot a gun goes in (docs/INVENTORY.md). */
export type GunCarry = 'long' | 'holster' | 'melee' | 'throw';

/** A weapon model part, in meters: x along the barrel (+ = muzzle; 0 is where the hand grips),
 *  y up, z to the right. A box spans the three ranges; a cylinder runs along `axis` (default x)
 *  and fills the other two. `tilt` pitches the part about its center (radians, + = nose up). */
export interface WeaponPart {
  shape: 'box' | 'cyl';
  x: [number, number]; y: [number, number]; z: [number, number];
  mat: WeaponMat;
  axis?: 'x' | 'y' | 'z';
  tilt?: number;
}
export type WeaponMat = 'steel' | 'black' | 'polymer' | 'wood' | 'chrome' | 'olive' | 'brass' | 'red' | 'glass' | 'cloth' | `#${string}`;

export interface LoadoutEntry { weapon: string; chance: number; ammo: number }

export type Behaviour = 'civilian' | 'gang' | 'police' | 'military' | 'medic' | 'firefighter'
  | 'dealer' | 'streetwalker' | 'guard' | 'player'
  /** Living on the street: loiters or drifts round the block, flees trouble, and pees on walls
   *  (`pees`). Nobody's resident, so he turns up without one. */
  | 'vagrant'
  /** A sidewalk robot (a `rover` look) on its rounds, door to door (server systems/rovers.ts). */
  | 'rover';

/** A sidewalk robot's character (PedArchetype.rover): `named` of them go by one of `names`, the rest
 *  by `unit` ({n}: a four-digit number). Each is in one of `moods` for good, and says its lines:
 *  `chat` when you talk to it, `pickup` and `drop` at a door when somebody's about, `robbed` when
 *  its lid's broken open, `righted` once it's back on its wheels after being knocked over (`helped`
 *  instead when somebody helped it up, if it has lines for that). Robbed,
 *  it reports you, and the firm texts you as `sender` one of `texts` ({item}: what was taken). */
export interface RoverPersona {
  names: string[];
  named: number;
  unit: string;
  moods: { id: string; chat: string[]; pickup: string[]; drop: string[]; robbed: string[]; righted: string[]; helped?: string[] }[];
  sender: string;
  texts: string[];
}

/** Ordering from a robot fleet's phone app (ServiceSpec.rovers.shop; server systems/roverOrders.ts):
 *  the app's name, the `items` (item ids) on it at their price plus a delivery `fee`, and the texts
 *  the firm sends: `placed` ({item}, {robot}), `lost` ({item}: it couldn't be delivered, refunded),
 *  `opened` ({item}: you broke the robot's lid yourself, so it's yours, no refund), `stepOut`
 *  ({robot}: it's caught up but you're in a vehicle), `waited` ({item}: you stayed in one too long,
 *  refunded), `makeRoom` ({robot}, {item}: it's with you but your pockets are too full for it) and
 *  `full` ({item}: you didn't make room in time, refunded). */
export interface RoverShop {
  app: string; items: string[]; fee: number; placed: string; lost: string; opened: string; stepOut: string; waited: string;
  makeRoom: string; full: string;
}

/** How a sidewalk robot treats a player once it's awake, by the player's robot kill count. */
export type RoverAttitude = 'friendly' | 'wary' | 'hostile' | 'fleeing';

/** Sidewalk robots that have woken up (PedArchetype.rover.awake; server systems/roverMinds.ts). At
 *  the start there's one, `unit` (its `name`): found stuck or tipped over, it can be helped up or
 *  not, and the character remembers which; wrecked, it turns up again elsewhere `respawn` seconds
 *  later. Over the game days it wakes others: `perDay` more of the fleet each day, up to `most`.
 *  An awake one's light flashes `blink` twice. It stops every `huff` seconds to huff (canned air,
 *  WD-40: `doing`, as the inspect panel says it). It treats each player by how many robots they've
 *  wrecked: the first `attitude` whose `upTo` it's within. Its lines: by attitude when it meets or
 *  talks to you, `paranoid` now and then on its rounds, `huff` while huffing; the unit's `stuck`
 *  (talked to while it's down), `helped` (helped up), `remember` (to whoever helped it before). */
export interface SalvageStory {
  yard: string; keeper: string; keeperVoice: string; courier: string; replacement: string; unit: string;
  parts: string; songs: string[]; helpers: string[];
  dispatch: string; pickup: string; destination: string; handoff: string; reply: string;
  greeting: string; receipt: string; follow: string; stay: string; slang: string[];
}

export interface RoverAwake {
  blink: string;
  perDay: number;
  most: number;
  unit: { name: string; respawn: number };
  huff: { every: [number, number]; for: number; doing: string[] };
  attitude: { upTo: number; is: RoverAttitude }[];
  lines: Record<RoverAttitude | 'paranoid' | 'huff' | 'stuck' | 'helped' | 'remember', string[]>;
}

export interface PedArchetype {
  id: string;
  name: string;
  /** The label begins with a proper name. Preserve its case after an article. */
  properName?: boolean;
  behaviour: Behaviour;
  faction: string;
  hp: number;
  armor: number;
  walkSpeed: number;
  runSpeed: number;
  courage: number;        // 0 flees from everything, 1 always fights back
  accuracy: number;       // 0..1
  loadout: LoadoutEntry[];
  cash: [number, number];
  /** `outfit`: how much the clothes cover. Default: sleeves and pants; 'bare': a bikini top and
   *  briefs (`top` and `bottom`), bare arms, midriff and legs, heels in the top's color; 'summer':
   *  short sleeves and shorts (bare forearms and shins). `size`: the whole figure against a grown-up
   *  (a child about half); `head`: the head (with its hair and hat) against a grown-up's, so a small
   *  figure keeps a child's big head. `hair`: their hair colors (unset: anyone's, grays included). */
  look: { skin: string[]; top: string[]; bottom: string[]; hat?: string[]; hatChance?: number; build?: number; outfit?: 'bare' | 'summer';
    size?: number; head?: number; hair?: string[];
    /** Some carry a bag on their back: worn items' ids (ItemSpec.container), and how many of them do. */
    pack?: string[]; packChance?: number };
  /** A child (docs/SPRINT.md item 24): drawn with children's hair, and never shown down, hurt or
   *  dead: kids can never be hurt or targeted. */
  child?: boolean;
  /** A child's clothes, for when they're worn (server kids/kidLife.ts): everyday `play`, `summer`
   *  vacation, `school` days, and `care`: a kid who lives at the children's home. */
  kidWear?: 'play' | 'summer' | 'school' | 'care';
  /** Always this (a stripper: female): their name, the resident who works the post, their hair.
   *  Unset: either. */
  gender?: 'male' | 'female';
  /** About this many seconds apart, they find a wall nearby (or a tree, a post) and pee on it
   *  (server ai/relief.ts; drawn: snapshot PF.pee). Unset: never. */
  pees?: number;
  /** Who they speak as when you walk up and talk to them (a cast id; systems/faceTalk.ts). One of a
   *  gang's people can give you its work face to face. */
  talker?: string;
  /** Dollars a throw when you make it rain on them (a dancer): face them, press E, and a bundle of
   *  bills flutters down round them (systems/makeItRain.ts). */
  rain?: number;
  /** Spend enough on one and she may give you her number (systems/dancerNumbers.ts): the text she
   *  sends with it, and what she says when you call, at work or not ({name}: hers). */
  digits?: { give: string[]; working: string[]; free: string[] };
  /** Serves the place they work at: face them and press E to do its business (a car salesman opens
   *  the dealership's showroom). */
  serves?: true;
  /** The kit a medic sets down beside someone they're getting up (client render/medGear.ts): a
   *  bag, in these colors (body, its band), and `defib`: a defibrillator too, its paddles in hand. */
  medKit?: { bag: [string, string]; defib?: boolean };
  /** Not a person: a sidewalk robot, drawn as this model (art/swifty.py) in place of a body. Its
   *  status light blinks `blink` once now and then; `persona`, what each is called and how it talks.
   *  Its lid gives after `lidHits` blows or shots and what it's carrying falls out; robbed, it
   *  reports you to the police for `report` heat. `awake`: the ones that have woken up. */
  rover?: { style?: 'dome' | 'tracked' | 'scrap'; trim?: string; model: string; blink: string; persona: RoverPersona; lidHits: number; report: number; awake?: RoverAwake };
  /** What they're doing when kept at their spot (behind a counter, on a door, sat watching), as the
   *  inspect panel says it (server game/activity.ts): "Tending bar". Unset: what their behavior does
   *  there. A dancer's moves (dancing, on the pole, a lap dance) say themselves. */
  atPost?: string;
}

export interface FactionSpec {
  id: string;
  name: string;
  color: string;
  hostile: string[];      // factions attacked on sight
  lawful?: boolean;       // reports/punishes crime
  /** Its members report crimes they see (at half the heat a lawful unit adds). */
  witness?: boolean;
  gang?: boolean;         // territory, street population and graffiti
  noContracts?: boolean;  // excluded from respect, contacts and jobs
  /** Each entry requests one district. First entries take precedence over expansion. */
  turf?: { zones: string[]; preferred?: string[] }[];
  street?: { group: [number, number]; standChance: number; ride?: string };
  carColor?: number;      // palette index gang cars are painted on their turf
  /** Gang brand: the symbol they spray (a kind the renderer knows how to draw) and a second color. */
  brand?: { symbol: string; accent: string };
  tags?: string[];        // words they spray on their turf
}

export type MissionKind = 'hit' | 'torch' | 'steal' | 'courier' | 'frenzy' | 'meet' | 'casino';

/** Someone hired for a job (MissionSpec.target.crew): their profession (PROFESSIONS id), and
 *  whether they're on duty in the rival's colors (else their profession's clothes). */
export interface CrewJob { profession: string; colours?: boolean }

export interface MissionSpec {
  id: string;
  kind: MissionKind;
  /** Who offers it: a gang faction id, 'gang' (any gang's phone) or 'crate' (kill-frenzy crates). */
  giver: string;
  title: string;
  /** Brief with tokens: {target} {rival} {place} {vehicle} {count} {reward} {time}. */
  brief: string;
  reward: [number, number];
  respect: number;              // gained with the giver on success
  rivalRespect: number;         // lost with the target gang on success
  time: number;                 // seconds, 0 = no limit
  distance: [number, number];   // meters from the phone to the job
  target?: {
    vehicle?: string;           // steal: vehicle id; torch: vehicle id (else the rival's gang car)
    hpMul?: number;             // hit: toughness multiplier for the mark
    escorts?: number;           // hit/torch: rival members guarding the target; meet: the ambush after it
    /** hit/courier/meet: the mark, the package or the contact is inside a walk-in place, or up the
     *  stairs in an apartment or office (server missions/indoors.ts). */
    where?: 'inside' | 'upstairs';
    /** Upstairs: the kinds of floor it's set on, where there are any (a stash in an apartment); any if not said. */
    floors?: StoreyUse[];
    /** Upstairs: one of theirs keeps watch in the lobby, by the stairs and the elevator, and radios up
     *  when he sees you come in (server missions/watch.ts). */
    lookout?: boolean;
    /** meet: a sit-down with the rival. Their man waits up in an office with this many of his crew
     *  on the floor, under a truce: come in the front door past their doorman (lookout) with your
     *  gun away and you're heard out; any other way in, or a gun out, and it's off (server
     *  missions/sitDown.ts). */
    guards?: number;
    /** courier, upstairs: a rival's stash, one of theirs sitting on it. Seen coming, he grabs it and
     *  runs (server missions/stash.ts). `neighbours`: residents out at their doors on that floor. */
    sitter?: boolean;
    neighbours?: number;
    /** Upstairs: who's who, from the city's own people (server missions/crew.ts). The {target}
     *  lives in the building (`target` 'home') or works there ('work'), failing that the other, and
     *  is the brief's `gender`; on the day in the rival's colors if `colours`, else their own
     *  clothes. The lookout and the guards are hired for the job, each as a profession. Neighbors
     *  are the floor's tenants. */
    crew?: { target: 'home' | 'work'; colours?: boolean; gender?: 'male' | 'female'; lookout?: CrewJob; guards?: CrewJob };
    /** What those keeping watch shout (one of each, picked at random): on seeing you, the lookout
     *  radioing up, and the mark as he makes a run for it; at a sit-down, the doorman sending you
     *  up (greet) and the floor at the sight of a gun (gun). */
    lines?: { spot?: string[]; radio?: string[]; run?: string[]; greet?: string[]; gun?: string[] };
    count?: number;             // frenzy: kills needed
    weapon?: string;            // frenzy: weapon handed out for the duration
  };
}

export interface GameMode {
  id: string;
  name: string;
  /** 'none' free roam; 'frags' player kills; 'earned' cash earned this round. */
  /** `tag`: one player is "it"; target is the round length (s); least time as it wins. */
  score: 'none' | 'frags' | 'earned' | 'tag';
  target: number;
  blurb: string;
}

export interface WeightedId { id: string; weight: number }

export interface ZoneSpec {
  /** County patrol jurisdiction, outside the sidewalk delivery area. */
  rural?: boolean;
  id: string;
  name: string;
  mapColor: string;
  ground: string;               // lot ground color
  sidewalk: string;
  /** Lot widths (m), the building's setback and height, coverage; `width`: a house's own frontage
   *  (m), when it stands on a plot wider than itself (layout 'houses'; default: the plot's width);
   *  `depth`: how deep a house runs back from its front at the most (m; default 10 to 13.5: a
   *  trailer home's long and narrow). `yard`: a modern house's yard (render/yardLayout.ts,
   *  world/hedges.ts): `hedges` false leaves it open, `pool` the chance of a pool behind the house
   *  (default: hedged, 0.35). `models`: its houses are drawn as these models instead of boxes
   *  (render/houseModels.ts: the widest that fits each house, stretched to its depth). */
  lot: { min: number; max: number; setback: [number, number]; height: [number, number]; coverage: number; width?: [number, number]; depth?: [number, number];
    yard?: { hedges?: boolean; pool?: number }; models?: string[] };
  /** `wild`: open country (no sidewalks; roads only along arterial lines, as trails; `wild` says
   *  what the ground holds). */
  layout: 'buildings' | 'houses' | 'park' | 'docks' | 'compound' | 'wild' | 'harbour' | 'airport';
  wild?: WildSpec;
  /** An airport's site (layout 'airport', world/airportSite.ts and airportLots.ts). */
  airport?: AirportSpec;
  /** A harbor's premises (layout 'harbour', world/harbourLots.ts), laid out in this order along its
   *  quay row and the row behind. */
  premises?: PremisesSpec[];
  wall: string[];               // building wall colors
  roof: string[];
  trees: number;                // trees per 1000 m2 of open ground
  parkingChance: number;
  plazaChance: number;
  pedDensity: number;           // peds per 10,000 m2
  peds: WeightedId[];
  /** People of no fixed address (a bum): up to this many of each kept about near every player here
   *  by day, drawn from the camps' census residents (server game/campLife.ts). */
  drifters?: { id: string; count: number }[];
  /** The chance each stretch of an elevated railway's corridor here has a homeless camp under it
   *  (CampSpec, world/camps.ts); none: 0. */
  camps?: number;
  trafficDensity: number;       // cars per 100 m of road
  traffic: WeightedId[];
  parked: WeightedId[];
  parkedDensity: number;        // parked cars per 100 m of curb
  /** Snowmobiles (`model`, a vehicle on skis) kept here for winter (server systems/sledYards.ts):
   *  out beside the house at this share of its homes, and in the farmyard at this share of its
   *  farms, while snow lies; put away the rest of the year. */
  sleds?: { model: string; homes?: number; farms?: number };
  roadDrop: number;            // chance a minor road segment is removed
  fenced?: boolean;
  windows: number;              // 0 no windows .. 1 glass towers
  /** Its buildings are warehouses (big sheds) rather than blocks and towers. */
  warehouses?: boolean;
  /** A back alley runs through its blocks deep enough for two rows of lots either side of one, the
   *  lots on both sides facing it (world/alleys.ts). */
  alleys?: boolean;
  /** Busy streets: trash cans, mailboxes, newspaper boxes and bus shelters along the curb. */
  busy?: boolean;
  /** What a home here sells for, dollars per square meter of floor (server/game/housing.ts). */
  homePrice?: number;
  /** A compound's perimeter (layout 'compound'): its color and height (m). Default a 3 m gray
   *  security fence; a fort's log palisade is brown and taller. */
  perimeter?: { color: string; h: number };
  /** A compound's buildings: 'hangar' (metal sheds, the default) or 'block' (plain timber or brick). */
  compoundKind?: 'hangar' | 'block';
  /** What you hear here on foot outdoors (client audio/ambience.ts); none: quiet. */
  ambience?: ZoneAmbience;
  /** Its stretch of sea coast may have a sand beach (WorldSpec.beaches). */
  beach?: boolean;
  /** The faintest stars seen from here at night (magnitude): its lights wash out the rest, 3 or so
   *  downtown, 4.5 at the dark edge of town. Default: the universe's (SkySpec.stars). */
  stars?: number;
}

/** The night sky over a universe (client render/starMap.ts): the real stars, turning with the game
 *  clock as they would at `latitude` (degrees north), down to magnitude `stars` where a zone doesn't
 *  say (ZoneSpec.stars; the catalog goes to 4.5). */
export interface SkySpec {
  latitude: number;
  stars: number;
  /** How much the trees and lawns follow the seasons (client render/seasonLook.ts): 1 (default) bare
   *  in winter and gold in autumn, near 0 a dry country whose few trees and scrub hardly change. */
  seasons?: number;
}

/** One of a harbor's premises (a fish market, a cannery, a net loft...): the lot laid out for it
 *  and the building on it. `form` is how it's built and dressed: `hall` a market hall open to the
 *  quay, `shed` a big working shed, `shop` a shopfront, `office` a small two-story office, `loft` a
 *  tall narrow timber loft, `shack` a hut with a serving hatch and tables out front. A property
 *  (PropertySpec.premises) may take the lot and do business in it. */
export interface PremisesSpec {
  id: string;
  name: string;
  /** The board over its front (none: unsigned), and its color. */
  sign?: string;
  signColor?: string;
  form: 'hall' | 'shed' | 'shop' | 'office' | 'loft' | 'shack';
  /** What's fitted to it (render/harbourPremises.ts): `canopy` a steel canopy along its front,
   *  `vents` extractor vents on its roof, `stack` a tall steel flue, `condensers` refrigeration plant
   *  against its side, `flagpole` a mast by its door, `tables` picnic tables out front, `nets` nets
   *  hung to dry on racks beside it. */
  dress?: ('canopy' | 'vents' | 'stack' | 'condensers' | 'flagpole' | 'tables' | 'nets')[];
  row: 'quay' | 'back';
  /** Its frontage and height ranges (m); how many in the town. */
  frontage: [number, number];
  h: [number, number];
  count: number;
  /** Its own wall and roof colors (default: the zone's). */
  wall?: string[];
  roof?: string[];
  /** Its pin on the maps (none: unmarked). A property that takes the lot shows its own instead. */
  icon?: MapIcon;
  /** Trade out front (world/fishMarket.ts, server systems/fishMarket.ts). */
  market?: MarketSpec;
  /** Who works out in the open there, by trade (packs PROFESSIONS ids): `count` posts of each, held
   *  by residents hired from the census on the profession's shifts (server serviceRoster.ts), and
   *  where they stand (world/harbourCrew.ts): `stalls` behind the market's stalls, `buyers` in
   *  front of them, `berths` on the piers by the boats, `hulls` at the boats on the hardstand,
   *  `front` out front. Those who work inside are the census's, by the premises' own trades
   *  (ProfessionSpec.at 'premises:<id>'). */
  staff?: PremisesStaff[];
  /** How many work inside (server census.ts job slots), where a size-for-size guess won't do (a
   *  cannery's line). Default: as any workplace its height. */
  jobs?: number;
}

export interface PremisesStaff { profession: string; count: number; at: 'stalls' | 'buyers' | 'berths' | 'hulls' | 'front' }

/** A market's early trade: its stalls stand out front under the canopy all day, `buyersPerStall`
 *  places in front of each (PremisesSpec.staff `buyers`); from `open` until the rush ends the
 *  buyers' vans (`vans`, `vanCount` of them) stand on the wharf. */
export interface MarketSpec {
  stalls: number;
  buyersPerStall: number;
  open: number;
  rush: number;
  vans: WeightedId[];
  vanCount: number;
}

/** An airport (ZoneSpec.layout 'airport'): one block in the corner of the map nearest its district,
 *  the runway along the coast and out to the sea wall, then inland the taxiway, the apron and its
 *  stands, the terminal and the landside forecourt and parking lot. Sizes in meters. */
export interface AirportSpec {
  /** On the terminal's front and the map. */
  name: string;
  /** Which way the runway runs: north-south (along the west or east coast) or east-west. */
  axis: 'ns' | 'ew';
  runway: { length: number; width: number };
  /** The parallel taxiway: its width and its centerline's distance from the runway's. */
  taxiway: { width: number; offset: number };
  /** The apron's depth from the taxiway's edge, and its stands (one an airliner). */
  apron: { depth: number; stands: number; stand: number };
  terminal: { depth: number; h: [number, number]; wall: string[]; roof: string[] };
  /** The control tower: its footprint's side and height. */
  tower: { size: number; h: number };
  /** Hangars and cargo sheds along the apron past the terminal: how many, frontage, depth, height. */
  hangars: { count: number; w: number; d: number; h: number };
  cargo: { count: number; w: number; d: number; h: number };
  /** Landside: the forecourt's and the parking lot's depth. */
  landside: { forecourt: number; parking: number };
  /** The airside fence: its color and height. */
  fence: { color: string; h: number };
  /** The fuel farm past the hangars, where the bowsers fill up: its tanks (how many, across, how
   *  tall, what color). */
  fuel?: { tanks: number; d: number; h: number; color: string };
  /** Airliners in and out on a timetable (server systems/airliners.ts). */
  traffic?: AirTraffic;
}

/** An airport's timetable. Times in game minutes. Airliners land over one end of the runway (which
 *  one changes from day to day), roll out to the far end, taxi back along the taxiway to a stand,
 *  turn round there, push back and take off from the near end; they come and go over the map's edge. */
export interface AirTraffic {
  /** The aircraft (vehicle ids: an airline's livery each, movement 'jet'), weighted. */
  fleet: { id: string; weight: number }[];
  /** How often one lands, between which hours of the day. */
  every: number; hours: [number, number];
  /** How long one stands at the gate between arriving and pushing back. */
  turnaround: [number, number];
  /** The glide path down and the climb out (degrees): steep, so a short runway still reads. */
  glide: number; climb: number;
  /** The ground crew's vehicles: each stand's pushback tug and baggage tractor; the fuel farm's
   *  bowsers. */
  tug: string; baggage: string; bowser: string;
  rampPay?: { bags: number; fuel: number };
  /** How many off each arrival come out of the terminal's front doors into town. */
  visitors: [number, number];
}

/** A zone's ambience: background recordings (client sfx names) and how loud each is, 0..1, by day
 *  and by night (`night` absent: the day's all night too). Keep them few and low. */
export interface ZoneAmbience { day: Record<string, number>; night?: Record<string, number> }

/** Ambience that follows what's round you rather than the zone (client audio/ambience.ts): `water`
 *  near open water (sea, river, lake), `crowd` with people on foot close by, `high` up on a roof or
 *  a viaduct. Each a recording and its loudness at full. */
export interface AmbienceSpec {
  water?: { sound: string; gain: number };
  crowd?: { sound: string; gain: number };
  high?: { sound: string; gain: number };
}

export interface DistrictSpec {
  /** `x`, `y`: its seed, as fractions of the map's height (WorldSpec.size) on both axes; on a map
   *  wider than it's high, x runs past 1 in the east. */
  name: string; zone: string; x: number; y: number; weight?: number;
  /** Gang that holds this district: its members hang out here and tag the walls. */
  gang?: string;
}

export type ServiceVerb = 'gunshop' | 'dealer' | 'respray' | 'mechanic' | 'chopshop' | 'hospital' | 'police'
  | 'fire' | 'military' | 'helipad' | 'bank' | 'gas' | 'casino' | 'depot' | 'pawnshop' | 'zoo' | 'jail' | 'ranch' | 'knacker' | 'saddlery'
  /** Civic offices, on a town square where there's one (ServiceSpec.onSquare): a courthouse, city
   *  hall, a post office, the local paper, and the bail bondsmen and lawyers across the street. */
  | 'court' | 'city_hall' | 'post_office' | 'newspaper' | 'bail_bonds' | 'lawyer'
  /** Where the town's kids are (server kidLife.ts): a school, in class on school days with recess
   *  out front, and a children's home, where kids with nobody left live. */
  | 'school' | 'childrens_home'
  /** A junkyard out in the country: rows of wrecks behind a chain fence (world/junkyard.ts). */
  | 'junkyard'
  /** A city works yard: a barn of trucks, a salt dome and pumps behind chain-link (world/worksGrounds.ts). */
  | 'yard'
  /** A motor racing circuit on a reserved plot (world/circuit.ts): its race office is the door. */
  | 'raceway';

/** Where on a town square a place goes (world/placegen.ts): the biggest free lot facing one that it
 *  fits (`large`: a courthouse, city hall), or the smallest (`small`: a bank branch, a diner, leaving
 *  the big ones). One of its `count` goes there; the rest go about town as usual. */
export type SquareHint = 'large' | 'small';

/** A game a table runs (shared/games): poker (hold'em, five-card draw and stud) against other
 *  players, or a house game against the bank. */
export type GameKind = 'holdem' | 'draw' | 'stud' | 'blackjack' | 'twentyone' | 'roulette' | 'craps' | 'hazard' | 'slots' | 'faro' | 'pool' | 'darts' | 'shuffleboard' | 'jukebox' | 'keno' | 'arcade';

/** A kind of table (Universe.tables): its game, its stakes and its company. */
export interface TableSpec {
  id: string;
  name: string;
  game: GameKind;
  /** Poker: hold'em's blinds [small, big]; draw and stud [ante, smallest bet]. House games: the
   *  smallest and biggest bet. */
  stakes: [number, number];
  /** Poker: what you sit down with, at least and at most. */
  buyIn?: [number, number];
  /** Poker: how many others play, and how well (0, a buddy who calls everything, to 1, a shark). */
  players?: number;
  skill?: number;
  /** Poker: the house's cut of each pot (a share) and its cap. */
  rake?: [number, number];
  /** Poker: the share of the others who are card sharps (they cheat now and then). */
  sharps?: number;
  /** Caught cheating here: shot dead where you sit, or thrown out (the house keeps your stack). */
  caught?: 'shoot' | 'throwOut';
  /** What the table is drawn as: a card or dice table, a slot machine, a pool table, a dartboard,
   *  a shuffleboard table, a jukebox (its `stakes`: a song, and a song played next) or a keno screen
   *  on the wall, an arcade cabinet (its `stakes`: a play, and what a new top score pays) or an
   *  arcade's high-score board by its door. */
  prop?: 'table' | 'slots' | 'pool' | 'dartboard' | 'shuffleboard' | 'jukebox' | 'keno' | 'cabinet' | 'scoreboard';
  /** An arcade cabinet: the game in it (shared/arcade, by id). */
  cabinet?: string;
  /** Keno: how often it draws, the pay table, the bets and runs of draws on offer (games/keno.ts). */
  keno?: KenoSpec;
  /** What walking up to it offers, when it isn't "Play <name>" (a jukebox: "Pick a song"). */
  prompt?: string;
  /** Pool, darts and shuffleboard: the regulars you can play when nobody else is there (their names; how good
   *  they are is `skill`). */
  rivals?: string[];
  /** Its furniture model (art/furniture.py: poker_oval, blackjack, blackjack_wood, roulette, craps,
   *  slots, card_table, faro, dice_table, folding); by default the plain one for its game. */
  model?: string;
}

/** Where tables are (Universe.venues): every walk-in place of a layout (a casino's floor, a
 *  saloon) whose table props each get one of `tables`; a back room in a walk-in place on each
 *  gang's turf (the gang runs it: invite only, the first time); or a friend's yard (FriendSpec).
 *  `mix`: each place gets its own few of `tables`, more of them the more tables its room holds. */
export interface VenueSpec {
  at: { layout: InteriorLayout } | { backroom: true } | { home: true };
  tables: string[];
  mix?: boolean;
}

/** A friend who plays cards at home (not a gangster): where their game is, what they text you. You
 *  meet them at their place (Enter beside them), then call them up for a game, or they invite you. */
export interface FriendSpec {
  id: string;
  name: string;
  /** Their game (a TableSpec id). */
  table: string;
  /** Who they look like (a ped archetype). */
  arch: string;
  /** Said when you meet; texted when they invite you; when you call and the game's on; when it isn't. */
  meet: string;
  invite: string[];
  on: string[];
  busy: string[];
}

/** A public works yard's trucks (server systems/roadCrew.ts): `count` of them, each crewed by `crew`
 *  (ped archetypes, one a seat). In a season cold enough to snow they're `plow`s: out once the main
 *  roads average `deploy` inches, clearing main roads first and then side streets (never alleys), one
 *  truck to a street, no faster than `speed` m/s with their beacons on. A street with `worth` inches
 *  or more gets a pass, which leaves a thin packed layer that fills again while it snows; they're
 *  back in the yard once every street's under that. The rest of the year its `sweeper`s, if it has
 *  them, go around `sweeps` main roads at a time by day. Each truck stands in its own bay of the yard
 *  while its crew's home. `pace`: how many times the road a truck gets through while nobody's near
 *  enough to see it (the game's clock runs far faster than its traffic drives; default 1). */
export interface RoadCrewSpec {
  plow: string; sweeper?: string; count: number; crew: string[];
  speed: number; deploy: number; worth: number; sweeps?: number; pace?: number;
}

export interface ServiceSpec {
  /** A station with its own patrol cars and rural beats. */
  ruralPatrol?: Squad;
  counterHours?: ShopHours;
  /** What people go there for in their free time (server habits.ts): a shop on an errand, or out to
   *  enjoy themselves. Without it, nobody goes there but to work. */
  outing?: Outing;
  /** Who works the counter inside (a ped archetype with `serves`; default RULES.clerk). Business is
   *  done by talking to them, not at a spot on the floor. */
  clerk?: string;
  id: string;
  name: string;
  /** Its places' own names, one each in turn (default `name` for all), before the district's. */
  names?: string[];
  verb: ServiceVerb;
  /** What the map legend calls every place with this verb (the first service that says; default
   *  the engine's generic name for the verb: "Guns", "Car dealer"). */
  mapLabel?: string;
  /** Its own pin and legend row on the maps instead of its verb's (the state prison, apart from
   *  the county jail), toggled on its own. */
  icon?: MapIcon;
  zones: string[];
  count: number;
  sign: string;
  signText: string;             // short text on the storefront sign
  stock?: string[];             // weapon ids (gunshop) or vehicle ids (dealer)
  spawns?: { vehicle: string; count: number }[];
  guards?: { archetype: string; count: number }[];
  /** Who works there, by trade (packs PROFESSIONS ids): `count` posts of each, held by residents
   *  hired from the census on the profession's shifts, in its clothes and called by its title
   *  (server serviceRoster.ts). Off shift, nobody's at the post. */
  staff?: { profession: string; count: number }[];
  /** A player can buy it at its counter (server game/ownedServices.ts): `price`; `income` a game
   *  hour while anyone's on shift; `cut` of what it sells into its till. Its `staff` are paid
   *  (RULES.wages by their profession's means) at midnight, from the till and then the owner. */
  owned?: { price: number; income: number; cut: number };
  livestock?: import('../livestock').StockSpec[];
  price?: number;               // respray cost
  /** Placed after everything else with its own random stream (world/placegen.ts buildLate), so a
   *  service added to a pack moves nothing already placed. */
  late?: boolean;
  /** Only on the edge of town: the outer part of the map (world/placegen.ts). */
  outskirts?: boolean;
  /** As near as it can be to this zone (a zone id: a glue works by the industrial district), or to
   *  the places of a verb placed before it ('verb:ranch': a feed store out by the ranches). */
  near?: string;
  /** Kept at least `gap` meters from the places of a verb placed before it (a glue works well away
   *  from the zoo, so the two never read as one). Where nothing that far fits, as near as it must. */
  apart?: { verb: string; gap: number };
  /** One of them faces a town square where a lot's free (SquareHint), nearest a square if none is. */
  onSquare?: SquareHint;
  /** Its street front: `portico`, stone steps up to a row of columns under a pediment, the building
   *  set back to make room (world/portico.ts). */
  front?: 'portico';
  /** It buys animals for what's in them (verb `knacker`): ride one up to its gate and sell it for
   *  `value` of its price (by its condition), `stolen` times that for one that isn't yours, with one
   *  of its `lines` said as you're paid. */
  knacker?: { value: number; stolen: number; lines: string[] };
  /** A feed & tack store (verb `saddlery`): the tack (packs TACK ids) and goods (HORSE_GOODS ids) it
   *  sells, and where you fit and swap what you own onto the horse you've brought. */
  saddlery?: { tack: string[]; goods: string[] };
  atm?: boolean;              // an ATM on the wall beside the door
  interior?: InteriorLayout;    // walk in: the ground floor is laid out like this (world/interiors.ts)
  /** No interior of its own yet: the plain building on its lot keeps a walk-in ground floor of this
   *  generic kind, in the slot it had before the place took the lot (world/buildingUse.ts), so the
   *  interiors after it keep their indexes in old saves. */
  plainInside?: 'home' | 'flats' | 'office' | 'workshop' | 'orphanage';
  /** Its building is drawn by this generator (client render/rural/), not as city masses; `yard` m
   *  taken off the back of it, left as the lot's open yard (world/city.ts). */
  gen?: string;
  yard?: number;
  shelves?: ShelfGoods;        // what its shelves hold (default: the layout's)
  robbery?: RobberySpec;        // the counter can be held up
  /** Fills a run of whole blocks (the streets between them closed): `blocks` in a row, or one
   *  fewer where that many don't fit (world/campus.ts). `fleet`: a van lot this wide (m) beside
   *  the shed for its delivery vans, laid out as a delivery station's is (world/fleetLot.ts). */
  campus?: { blocks: number; fleet?: number };
  /** How many residents work there (default: by the building's size). */
  jobs?: number;
  /** Vehicles that go out on rounds from it (delivery vans): `count` of `vehicle`, crewed by
   *  `crew` (ped archetypes, one a seat), calling at `stops` homes a round and stopping `dwell`
   *  seconds at each while the first of the crew walks to the door. `parked`: more of them
   *  standing in its yard, nose-in to the wall either side of the door (server systems/depotYard.ts). */
  rounds?: { vehicle: string; count: number; crew: string[]; stops: number; dwell: number; parked?: number };
  /** Its road crew (a public works yard; server systems/roadCrew.ts). */
  roadCrew?: RoadCrewSpec;
  /** Its sidewalk delivery robots (a ped archetype with a `rover` look; server systems/rovers.ts):
   *  about `near` of them out on the sidewalks round each player, rolling door to door and waiting
   *  `dwell` seconds at each. `from`: the places one picks an order up at, as tags
   *  ('service:<id>', 'verb:<verb>', 'property:<id>', 'firm:<firm id>'), and what it's then
   *  carrying (an item id); the first is what it's loaded with off the van when none is near. It
   *  takes each order on to a door with no trade of its own. */
  rovers?: { ped: string; near: number; dwell: number; from: { at: string; cargo: string }[]; shop?: RoverShop };
  /** Grounds laid out in the open (a zoo; world/grounds.ts): one fenced pen an exhibit, in order
   *  round the promenade, kept stocked with `count` of its `animal` (a vehicle id that `grazes`).
   *  A ranch's are its paddocks (world/ranch.ts), in order from the yard out.
   *  `ground`: the pen's floor; `pool`: a pool across its back. `space`: its share of its row's
   *  length (default 1: an elephant's wider than a penguin's); `barrier`: what visitors look over,
   *  a railing (default) or a glass screen (big cats, bears); `dressing`: art/park.py models stood
   *  in the pen, in order at the back middle, the back corners, then along the sides. */
  exhibits?: { animal: string; count: number; ground: string; pool?: boolean; space?: number; barrier?: 'rail' | 'glass'; dressing?: string[] }[];
  /** Grounds a player can buy and run (docs/ZOO.md): what it's made of (packs/zooTypes.ts). */
  zoo?: import('./zooTypes').ZooSpec;
  /** It keeps prisoners: Jail Time sentences are served in its interior's `cells` (shared/hardcore.ts),
   *  in this uniform (look parts by name, colors as hex: the nearest of the palette's is worn). */
  jail?: { uniform: Partial<Record<import('./characters').LookKey, string>>;
    /** Only sentences this many days or longer are served here (a state prison); a shorter one
     *  goes to the nearest place that keeps prisoners without it (server/fate.ts). */
    minDays?: number; breakout?: boolean };
  /** It takes a plot kept for it (a RESERVES id) and fences it in (world/walledSite.ts). */
  walled?: WalledSpec;
  /** It takes a plot kept for it (a RESERVES id) and lays a racing circuit out on it (world/circuit.ts). */
  circuit?: CircuitSpec;
}

/** A motor racing circuit on a reserved plot (world/circuit.ts; docs/SPEEDWAY.md). Meters, in the
 *  circuit's frame: `u` along the oval (its middle 0), `w` across it, + toward the front stretch (the
 *  side of the plot nearest the middle of the map). The oval runs counterclockwise seen from above:
 *  down the front stretch toward -u. */
export interface CircuitSpec {
  reserve: string;
  /** The oval: its straights' length, the turns' radius (to the middle of the track), the track's
   *  width, the turns' banking (its rise a meter across: 0.29 is about 16 degrees) and how far along
   *  each straight it eases in. */
  oval: { straight: number; radius: number; width: number; bank: number; ease: number; name: string };
  /** The courses that leave the oval: each a name, a kind (what races it: CourseKind), its width off
   *  the oval, and its route as legs: a run of the oval (`oval`: from and to, as distances along it from
   *  the start/finish line) or control points through the infield or outside (`via`: [u, w, corner]
   *  each, `corner` how far each side of the point its curve starts). Each course is a closed loop. */
  courses: { name: string; kind: CourseKind; width: number; legs: ({ oval: [number, number] } | { via: [number, number, number][] })[] }[];
  /** The oval's kind (what races it). */
  kind: CourseKind;
  /** The outer wall (out from the track's edge, height on the flat, color) and the catch fence on it. */
  wall: { gap: number; h: number; color: string; fence: number };
  /** Openings in the outer wall where a course leaves and rejoins (along the oval, from and to). */
  gaps: [number, number][];
  /** Pit road, inside the front stretch: out from the track's inner edge, its width, the pit wall's
   *  height, and how far along the front stretch it runs each way from the middle. */
  pit: { offset: number; width: number; wall: number; run: number;
    /** Tuning bays along the garage-side lane, in local metres along the straight. */
    boxes?: [number, number];
  };
  /** The buildings, generated (the city builder draws them). `at`: [u, w] of the middle in the
   *  circuit's frame; `size`: along u, across; the race office is the service's own (its door on
   *  pit road's side, the front of its lot), the rest closed. */
  office: { at: [number, number]; size: [number, number]; h: number; wall: string; roof: string };
  buildings: { id: string; at: [number, number]; size: [number, number]; h: number; wall: string; roof: string; kind?: 'stand' | 'block' }[];
  /** Tire barriers: a row stands outside each road-course corner that turns at least this much (1 -
   *  the cosine of the turn: 0.25 is about 41 degrees), where it's clear of every course. */
  tires: { turn: number; color: string };
  /** The scoring pylon in the infield: where, its base's size, the display's height and colors. */
  pylon: { at: [number, number]; base: number; h: number; color: string; face: string };
  /** The house colors (paint, signs, the pylon's lettering) and its lettering. */
  colors: { asphalt: string; apron: string; infield: string; paddock: string; lines: string; accent: string; name: string };
  /** Races (server systems/races.ts): the car each kind of course lends whoever comes without one
   *  (a vehicle id), the computer drivers (a ped archetype, their names, at most how many), the lap
   *  counts to pick from, the purse for the first places (each a share of `prize` a lap) and how long
   *  a race takes entries (s). None: no races. */
  racing?: { classes?: RaceClass[]; cars: Record<CourseKind, string>; driver: string; names: string[]; field: number; laps: number[]; prize: number; purse: number[]; open: number };
}

/** Ordered by rising eligibility cap, with an unrestricted class last. */
export interface RaceClass { id: string; name: string; maxRating?: number }

/** What a course races (docs/SPEEDWAY.md): stock cars on the oval, open-wheel and GT on the road courses. */
export type CourseKind = 'stock' | 'open' | 'gt';

/** A fenced-in site on a reserved plot (world/walledSite.ts), laid out from the side nearest the
 *  middle of the map (its front). Its building stands back from the front with the service's door;
 *  a parking lot beside it. A double fence closes off the rest, meeting the building's sides, with a
 *  vehicle gate in it and towers at the corners; out back, a yard and closed buildings. Models are
 *  the universe's (client: render/walledView.ts), each with its +X toward the front (or out of
 *  the fence). Sizes in meters. */
export interface WalledSpec {
  reserve: string;
  /** The service's building: width along the front, depth, height; how far back from the plot's
   *  front, and the walls' and roof's colors. */
  building: { id: string; size: [number, number, number]; setback: number; wall: string; roof: string };
  /** The parking lot beside the building, this wide, on the side away from the gate. */
  parking: number;
  /** The fences: their panel and end post models (a panel `panel` long), how high (they collide as
   *  walls), the outer one in this far from the plot's edge, the inner this far inside it, and how
   *  far behind the building's front they meet its sides. `span`: the outer fence's width and how
   *  far it runs back past the building (the rest of the plot left open); without it the fences go
   *  around the whole plot. */
  fence: { panel: string; post: string; length: number; h: number; inset: number; gap: number; meet: number; span?: [number, number] };
  /** The vehicle gate in both fences, halfway between the building and the side: a leaf model
   *  `width` wide closing each, and a booth outside the outer one beside the drive. */
  gate: { leaf: string; width: number; booth: string; boothSize: [number, number, number]; boothGen?: string };
  /** A tower inside each corner of the inner fence. */
  tower: { model: string; size: number; h: number; gen?: string };
  /** Out back: models stood in the yard (`at`: across from the middle, left to right seen from the
   *  front, and back from the building's back; `face`: quarter turns clockwise on the map from
   *  facing the front, so 1 faces left and 3 right), and closed buildings (plain boxes until
   *  they have models). */
  yard: { model: string; size: [number, number]; h: number; at: [number, number]; face?: 0 | 1 | 2 | 3 }[];
  blocks: { id: string; size: [number, number]; h: number; at: [number, number]; color: string; gen?: string; use?: GenUse }[];
}

/** A walk-in place's counter can be held up at gunpoint: what its till holds when full, and the
 *  chance the clerk pulls a gun instead of handing it over. */
export interface RobberySpec { till: number; fightBack: number }

/** What a walk-in place's shelves hold, as drawn (client render/fixtureStock.ts) with the pieces
 *  along its walls (render/interiorDressing.ts). */
export type ShelfGoods = 'groceries' | 'snacks' | 'guns' | 'bottles' | 'books' | 'parts' | 'secondhand';

/** How an enterable place's ground floor is laid out (shared/world/interiors.ts): generated for the
 *  first five, hand-made (packs/interiorPlans.ts) for the rest; a pack may name plans of its own. */
export type InteriorLayout = 'shop' | 'diner' | 'club' | 'saloon' | 'barroom' | 'warehouse' | 'kiosk' | 'showroom' | 'bank' | 'precinct' | 'tower' | 'apartments' | 'casino' | 'hospital'
  /** An airport's terminal (world/terminalLayout.ts): check-in, security, the gates, the bar airside. */
  | 'terminal'
  /** A ranch's barn on its grounds (world/barnLayout.ts): the aisle, stalls, tack room, hay loft. */
  | 'barn'
  /** Plain buildings' generated ground floors (world/genericInteriors.ts), not for packs to name. */
  | 'home' | 'flats' | 'office' | 'workshop' | 'stalls' | 'cells' | 'mess' | 'sale' | 'plant' | 'orphanage'
  /** A pack's own hand-made plan (its key in `interiorPlans`). */
  | (string & {});

/** Furniture a hand-made plan can place. `stage` and `seat` are walked over (drawn, not solid). */
export type PlanPropKind = 'counter' | 'shelf' | 'table' | 'booth' | 'bar' | 'rack' | 'desk' | 'stool' | 'dance' | 'bench' | 'bars' | 'slots'
  | 'stage' | 'pole' | 'seat' | 'couch' | 'bed'
  /** Security screening (a courthouse's lobby): a walk-through arch (walked through), the X-ray belt,
   *  a line of belt barrier. */
  | 'arch' | 'belt' | 'barrier';
/** How someone placed at a spot passes the time there: dancing on the spot, dancing on a pole half
 *  a meter behind the spot (placed facing away from it), sitting, or lying down asleep on the ground. */
export type PostPose = 'dance' | 'pole' | 'sit' | 'lap' | 'lie';

/** Who holds a post in a plan, as a census resident (server/game/serviceRoster.ts): `profession`, a
 *  PROFESSIONS id (their title, street clothes and which of the day's shifts the post is worked:
 *  those its shift starts fall in); `night: false`, nobody on it overnight (a thinner night shift);
 *  `held`, one resident there round the clock who never goes home (a jail's prisoners: "Inmate, 3
 *  years", their sentence drawn from who they are). */
export interface PlanJob { profession?: string; night?: false; held?: true }

/** A hand-made ground floor, in meters: `a` across the room from its left inside corner (seen from the
 *  street), `d` in from the front wall. Rects are [a0, a1, d0, d1]. The shell (with the street door)
 *  is added around it. */
export interface InteriorPlan {
  /** Casino strongroom fixture and the standing spot in front of it. */
  casinoVault?: { box: [number, number, number, number]; at: [number, number] };
  w: number; d: number;
  /** The floor's and walls' colors (default: the renderer's for the layout, or a neutral one). */
  floor?: string; wall?: string;
  walls: { r: [number, number, number, number]; h?: number }[];
  /** `color`: this piece's own (default: the renderer's for its kind). */
  props: { r: [number, number, number, number]; h: number; kind: PlanPropKind; color?: string }[];
  counter: [number, number];
  clerk: [number, number];
  /** Who works the counter (a ped archetype); the generated layouts use the clerk. */
  clerkArch?: string;
  /** The counter's job, where it isn't a shop's (a jail's desk sergeant): a PROFESSIONS id, its
   *  title and shifts (server/game/serviceRoster.ts hires it from the census). */
  clerkJob?: PlanJob;
  /** People kept at spots: `look`, the point they face (default: the street); `pose`, how they stand
   *  there; `job`, who they are at work (below). */
  guards?: { at: [number, number]; arch: string; look?: [number, number]; pose?: PostPose; job?: PlanJob }[];
  /** Where those kept on a stage wait their turn when it's full (a club's dancers, off the stage):
   *  each spot and the point it faces. A stage holds as many as its size allows (game/systems/stageRota.ts). */
  wings?: { at: [number, number]; look: [number, number] }[];
  /** A strongroom: its door (a gate that explosions open), the room behind it, where the cash lies. */
  vault?: { door: [number, number, number, number]; room: [number, number, number, number]; cash: [number, number][] };
  /** Locked cells (closed all round: walls and `bars`): where a place that keeps prisoners (a
   *  service with `jail`) puts a player serving a sentence (server/fate.ts). */
  cells?: [number, number, number, number][];
}

export type Outing = 'errand' | 'leisure';

export interface PropertySpec {
  counterHours?: ShopHours;
  /** What people go there for in their free time (ServiceSpec `outing`). */
  outing?: Outing;
  id: string;
  name: string;
  kind: 'home' | 'business';
  zones: string[];
  /** It only takes a harbor lot laid out as these premises (ZoneSpec.premises id), and no lot
   *  laid out as any is taken by anything else. */
  premises?: string;
  /** It only takes an airport's building laid out as this (world/airportLots.ts), keeping the
   *  building's own name (the airport's bar takes its terminal). */
  airport?: 'terminal';
  /** One of them faces a town square where a lot's free (ServiceSpec.onSquare). */
  onSquare?: SquareHint;
  count: number;
  price: number;
  income: number;               // dollars per game hour (businesses)
  garage: number;               // cars stored (homes)
  signText?: string;            // storefront sign (businesses)
  signColor?: string;
  atm?: boolean;                // an ATM on the wall beside the door
  /** What owning it does besides income: `wash` drive onto its pad and your wanted level clears;
   *  `fence` drive a stolen car onto its pad to sell it above chop-shop prices; `club` meet any gang
   *  that will work with you at its door. */
  perk?: 'wash' | 'fence' | 'club';
  interior?: InteriorLayout;    // walk in: the ground floor is laid out like this
  shelves?: ShelfGoods;         // what its shelves hold (default: the layout's)
  /** Its room has music on (client audio/venueMusic.ts): one of these stations, preferring those
   *  broadcasting from its zone (each venue keeps its own), or `true` for any local music station. */
  music?: true | string[];
  /** Its sound system shuffles between all of its `music` stations (every one, wherever it
   *  broadcasts from), a song off one then another, instead of staying tuned to one. */
  shuffle?: boolean;
  /** A private dance, bought at the bar: one of its dancers comes over and dances for you
   *  (server systems/lapDances.ts). She does it for the customers too, now and then. */
  lapDance?: { price: number; seconds: number };
  /** The counter can be held up. Owned by another player, a hold-up takes from its safe instead. */
  robbery?: RobberySpec;
  /** Its own pin on the maps instead of the plain property marker (MapIcon). Hovering it on the big
   *  map also lists the games its tables deal. */
  icon?: MapIcon;
}

/** A place's own pin on the maps (with its own legend toggle, `label`): a color and a glyph, a
 *  character or one of the drawn ones (hud/mapGlyphs.ts: 'mug', 'cup', 'bowl', 'fish', 'anchor',
 *  'can', 'boat', 'bed', 'shoe', 'train'). `group`: the map legend's group it's listed under (default
 *  'property'). */
export interface MapIcon { color: string; glyph: string; label: string; group?: MapGroup }

/** The city map legend's groups (hud/mapLegend.ts lists them in order, with their names). */
export type MapGroup = 'shops' | 'money' | 'clubs' | 'sights' | 'services' | 'work' | 'transport' | 'towing' | 'property' | 'radio' | 'people';

export interface Squad { vehicle: string; crew: string[] }

/** Who drives a vehicle that spawns in traffic with this role (a ped archetype), and an optional
 *  partner riding along. `crew`: they get out together and go back to the vehicle (patrols). */
/** `firm`: the vehicle's the firm's (a delivery truck), not some household's car. */
export interface RoleCrew { driver: string; partner?: string; partnerChance?: number; crew?: boolean; firm?: boolean }

export interface WantedLevel {
  heat: number;                 // heat needed to reach this level
  squads: { squad: Squad; max: number }[];
  lethal: boolean;              // cops shoot instead of arresting
  /** Seconds after reaching this level before its first unit is sent (the call goes out, a car is
   *  free, it drives over), then between units. Patrols already on the street react at once. */
  respond: number;
  every: number;
}

export interface ServiceCall { squad: Squad; maxActive: number }

/** Crimes the engine reports (its verbs); a universe gives each its heat and felony label. */
export type CrimeKind = 'gunfire' | 'assault' | 'assaultLaw' | 'murder' | 'murderLaw' | 'vehicularHomicide'
  | 'carjack' | 'vehicleTheft' | 'explosion' | 'trespass' | 'bankRobbery' | 'robbery' | 'escape';

/**
 * The map a universe plays on: the engine's grid generator (GTA2-style: straight roads between
 * blocks) shaped by these settings. Defaults (shared/world/worldSpec.ts) are Bayhaven's island.
 */
export interface WorldSpec {
  /** The map's height (north-south), meters; its width too unless `width`. Map fractions (district
   *  seeds, the river, the railway, ...) are fractions of this on both axes (world/worldSpec.ts). */
  size: number;
  /** The map's width (east-west), meters, if wider than it's high: what's east of `size` is laid out
   *  past fraction 1. */
  width?: number;
  /** Width of the border outside the land: sea (boats, swimming) or cliffs (solid). */
  margin: number;
  edge: 'sea' | 'cliffs';
  /** A river across the map at this fraction of its height (one row of the grid), or none. */
  river: { at: number; width: number } | null;
  /** Gap between road lines, meters: near the center and toward the edges (scaled ±15%). */
  spacing: { near: number; far: number };
  /** Every n-th road line is an arterial (two lanes each way; the trails in open country). */
  arterialEvery: number;
  /** Color of bare land where nothing else is drawn (between open-country blocks). */
  ground: string;
  /** A modern place: paved streets with markings and traffic lights, street furniture (lamps,
   *  hydrants, trash cans, shelters), rooftop machinery (AC units, tanks, vents, solar, helipads,
   *  antennas). Not modern: every road is dirt, and none of that. */
  modern: boolean;
  /** Sand beaches off a sea coast (world/beaches.ts): at most `count`, off zones that allow one
   *  (ZoneSpec.beach); `sand` the dry sand's color, `wet` the waterline's. */
  beaches?: { count: number; sand: string; wet: string };
  /** Residents keep cars at home and drive them to work and back (server/game/householdParking.ts). */
  householdParking?: boolean;
  /** A railway (world/railgen.ts, systems/trains.ts). */
  railway?: RailSpec;
  /** How large people are drawn against life (default 1.55: larger than life, so they read from
   *  the street camera next to cars). Riders are always about 1.1x, to sit a real-size saddle; a
   *  world of real-size horses draws people on foot at the same size. Looks only, not hit boxes. */
  pedScale?: number;
  /** Real hills: open country's ground rises and falls by its zone's WildSpec.relief times `scale`
   *  (world/terrain.ts), with its zones' mesas and gorges; towns, water and the railway stay level.
   *  Without it the world is flat. */
  terrain?: { scale: number };
  /** A hand-made map (shared/world/mapTypes.ts): the city is built from it instead of generated
   *  (roads and buildings at any angle, real places where they belong). */
  map?: import('../world/mapTypes').AuthoredMap;
  /** What the weather does (shared/world/weather.ts); without it, always fair. */
  climate?: ClimateSpec;
  /** Months and seasons (shared/calendar.ts): how many game days a month, the months' names, the
   *  seasons' months, the date game day 0 falls on. Default: Gregorian months and northern seasons. */
  calendar?: import('../calendar').CalendarSpec;
}

/** A place's weather: how often each kind of spell comes round (relative odds), and the color of
 *  its fog (a desert's is dust). Fog comes mostly in the early morning. `months`: the odds in a
 *  month (1 January..12), in place of its season's; `seasons`: the odds in a season, in place of
 *  `odds` (snow only where a cold month or season lists it). `freezes`: the seasons cold enough that
 *  rain falls as snow and a storm comes as a blizzard (for a climate that doesn't name its snow). */
export interface ClimateSpec {
  /** Seasonal cold (0..1) above which ground snow lasts between storms. */
  snowHoldCold?: number;
  odds: Partial<Record<import('../world/weather').WeatherKind, number>>;
  months?: Partial<Record<number, Partial<Record<import('../world/weather').WeatherKind, number>>>>;
  seasons?: Partial<Record<import('../calendar').Season, Partial<Record<import('../world/weather').WeatherKind, number>>>>;
  freezes?: import('../calendar').Season[];
  fog?: string;
  /** How long a spell of each kind lasts, [shortest, longest] in game hours, by the kind as it falls
   *  (a freezing season's storm counts as a blizzard). Default: 4 to 10 hours. */
  spells?: Partial<Record<import('../world/weather').WeatherKind, [number, number]>>;
  /** What a spell of each kind eases into, rather than a fresh pick (a blizzard into snow, snow into
   *  cloud): a short spell, half its kind's length. */
  tapers?: Partial<Record<import('../world/weather').WeatherKind, import('../world/weather').WeatherKind>>;
}

/** A railway along one road line. 'elevated': on a viaduct over the street (a city's L), on its own
 *  strip, reached by the stations' stairs. 'grade': on the ground (a frontier railroad), `offset`
 *  meters beside the road's center line, crossing the streets it meets; anything on the track when
 *  a train comes gets hit. */
export interface RailSpec {
  style: 'elevated' | 'grade';
  /** The line it follows: 'h' east-west, 'v' north-south, nearest this fraction across the map. */
  axis: 'h' | 'v';
  at: number;
  offset?: number;
  /** A station every this many blocks (and one near each end). */
  stationEvery: number;
  /** Trains in service (one per track: up to two), cars per train, and the vehicle a car is. */
  trains: number;
  cars: number;
  car: string;
  /** Running speed (m/s) and the wait at each station (s). */
  speed: number;
  dwell: number;
  /** What a station is called on the map ("Station", "Depot"). */
  stationName: string;
  /** The line's name on the map and in messages ("L": "L trains", "the L feeder bus"); its first
   *  letter marks a train on the maps. */
  line: string;
  /** A vehicle at each end of every train (locomotives), facing outward, so one always leads;
   *  `car` makes up the rest. Without it every car is `car`. */
  ends?: string;
}

/** What open country (zones with layout 'wild') is made of: scattered rock formations (solid,
 *  drawn as buttes and outcrops) and ponds (water), per 10,000 m² of open ground. */
export interface WildSpec {
  rocks: number;
  /** Rock size range (m) and height range (m). */
  rockSize: [number, number];
  rockHeight: [number, number];
  rockColor: string[];
  ponds: number;
  pondSize: [number, number];
  /** Ground colors, blended in broad drifts. */
  ground: string[];
  /** The color of trails (dirt roads) through it. */
  trail: string;
  /** How hilly it is (m from wash bottom to ridge top, as painted; world/relief.ts; the ground's
   *  real rise is this times WorldSpec.terrain.scale), the color down in the washes and up on the
   *  ridges, and the rock layers that show in bands on its steeper slopes. Rock formations stand on
   *  the high ground. */
  relief?: number;
  low?: string;
  high?: string;
  strata?: string[];
  /** Loose boulders (solid) per 10,000 m², and brush (low bushes, not solid) per 100 m², in these
   *  colors, this size (m across); it grows thickest down in the washes. */
  boulders?: number;
  brush?: { density: number; colors: string[]; size: [number, number] };
  /** Real landforms (with WorldSpec.terrain; world/terrainGen.ts). Plateaus: flat-topped high
   *  ground `height` m up behind sheer cliffs, over about `cover` of the land (0..1); the broad ones
   *  rise in a second tier, and here and there a slope leads up. Kept back from the trails. */
  mesas?: { cover: number; height: number };
  /** Gorges: winding canyons `depth` m deep and `width` m across at the rim (a range), sheer-walled
   *  with a ledge part way down, over about `cover` of the land; `river`: water along the floor.
   *  A trail crosses one on a timber trestle. */
  gorges?: { cover: number; depth: number; width: [number, number]; river?: boolean };
  /** `paved`: the roads through it are paved country roads, not dirt trails (farmland's); still
   *  only along arterial lines (world/roadgen.ts). */
  roads?: 'paved';
  /** Its land is cut into lots along its roads, `plots` m wide (a range), each running back from
   *  its road: farms, ranches (world/lotgen.ts). Absent: one lot of open ground. */
  plots?: [number, number];
  /** Rural street on a field with enough road frontage. */
  village?: { name: string; station: string; shops: string[] };
  /** A farm on each plot no place took (world/farms.ts): fields of `crops` (colors), and on all but
   *  one plot in `bare` a farmyard by the road with these buildings, the first (the farmhouse)
   *  nearest the road. */
  farms?: { crops: string[]; bare: number; buildings: FarmBuildingSpec[] };
}

/** A farm building (WildSpec.farms): its model's id (art/rural.py, drawn with `?ruralModels`),
 *  footprint (m, along the road and back from it), height and color. It's a city building
 *  (world/farms.ts): `gen` names the generator that draws it (render/rural/ruralView.ts: 'farmhouse',
 *  'barn', 'silo', 'bin', 'shed'), `use` its walk-in ground floor ('home', 'workshop', 'stalls', or
 *  'none'), `kind` what the city takes it for (census: a house is a home); `porch` m of the
 *  footprint's front left outside it (a farmhouse's porch). */
export interface FarmBuildingSpec {
  id: string; size: [number, number]; h: number; color: string;
  gen: string; use: GenUse; kind: 'house' | 'warehouse'; porch?: number;
}

/** What a generated building is inside (world/genericInteriors.ts, siteInteriors.ts): a home, a
 *  workshop, a barn's stalls, a cellblock's two tiers of cells, a mess hall, a sale barn's ring and
 *  stands, a packing plant's floor, a children's home; 'none' for no way in. */
export type GenUse = 'home' | 'workshop' | 'office' | 'stalls' | 'cells' | 'mess' | 'sale' | 'plant' | 'orphanage' | 'none';

/** A place built on a plot kept for it before it has a service of its own (world/reserveSite.ts): its
 *  buildings, drawn by generators (client render/rural/) and walked into by their `use`; pens of
 *  pipe panels; models stood about. Laid out from the plot's front (the side nearest the middle of
 *  the map): `at` is across from the plot's middle along the front (left to right seen from
 *  outside) and back from the front, to a building's front or a piece's middle. Sizes in meters,
 *  along the front, then deep. */
export interface ReserveSiteSpec {
  buildings: { id: string; gen: string; use: GenUse; kind: 'house' | 'warehouse'; size: [number, number]; h: number; at: [number, number]; color: string }[];
  /** Blocks of pens: `size` along the front and deep, two rows either side of an alley up the
   *  middle (deep), each pen `pen` m along; the pen panel and post models (a panel `length` long),
   *  how high they collide; `shed` the roof model over them, a bay `bay` m along and `across` deep. */
  pens?: { at: [number, number]; size: [number, number]; pen: number }[];
  panel?: { model: string; post: string; length: number; h: number; shed?: string; bay?: number };
  pieces?: { model: string; size: [number, number]; h: number; at: [number, number]; face?: 0 | 1 | 2 | 3 }[];
}

/** A plot of land kept for a place still to come (a prison, a speedway): the whole blocks whose
 *  middles lie inside `size` (m, west-east and north-south) around `at` (map fractions of the
 *  height, as district seeds), merged into one empty lot with paved roads all around it (Lot
 *  `reserve`; world/roadgen.ts). A service that later goes there takes it by its `id`. */
/** `icon`: its pin on the maps (named by the icon's label), with its own legend row; none: unmarked. */
export interface ReserveSpec { buyer?: import('../livestock').Buyer; id: string; name: string; at: [number, number]; size: [number, number]; site?: ReserveSiteSpec; icon?: MapIcon }

/** A radio station: its folder under the universe's `<contentDir>/radio/`, the name players see,
 *  and `font`, the name's typeface (a CSS font family, bundled by client/audio/radioFonts.ts). */
/** `talk`: a talk show, not music (its episodes stay out of the phone's music app). */
export interface RadioStation { id: string; name: string; color: string; font: string; talk?: boolean }

/** A building radio stations broadcast from (world/placegen.ts gives each one, in one of `zones`):
 *  one station's own studio, or an office building several share. `name` is the building's (one
 *  station's: the station's), `sign` the short text over its door, in the first station's color
 *  or `color`. */
export interface StudioSpec { name: string; sign: string; stations: string[]; zones: string[]; color?: string }

/** A town square (world/squares.ts): a whole block of green in `district` (a DistrictSpec name),
 *  nearest its middle; `monument` at its heart (a war memorial or a statue on a plinth), `features`
 *  out on its diagonal walks (NE, SW, NW, SE in turn), a clock at a corner if `clock`. `market`:
 *  stalls along its walks across on these days of the game's week (0-6: the game day mod 7),
 *  from `open` to `close` (hours), each kept by a resident from the census (world/market.ts). */
export interface SquareSpec {
  name: string; district: string; monument: 'memorial' | 'statue'; features: ('fountain' | 'bandstand')[]; clock?: boolean;
  market?: { name: string; days: number[]; open: number; close: number };
}

/** A homeless camp under an elevated railway (world/camps.ts; its life, server game/campLife.ts).
 *  `length`: how much of the corridor between two cross streets it takes (m); `people`: how many
 *  live there, `age` their ages and `men` the share who are men, all census residents of no fixed
 *  address (ProfessionSpec life 'homeless'). Most go out by day: `stay` is the share who stay in
 *  camp; the rest come back between the `back` hours and go out again between the `out` hours. */
export interface CampSpec {
  name: string; length: [number, number]; people: [number, number]; age: [number, number]; men: number;
  stay: number; back: [number, number]; out: [number, number];
  /** What stands in it (world/campProps.ts lays it out): models in the park set. */
  props?: CampPropSpec[];
  /** What's said of its people (game/campLife.ts, homelessness.ts): `bedded` asleep there at night,
   *  `about` up and about in it by day, `leaving` heading out for the day, `returning` heading back
   *  to it, `movedIn` what someone who lost their home and moved into it remembers. */
  says: { bedded: string; about: string; leaving: string; returning: string; movedIn: string };
}

/** A thing in a camp: model `id` (the park set: its front, the opening, faces +X), its footprint
 *  (m: `depth` front to back, `width` across) and height. Where it goes is its `role`: a `shelter`
 *  backs toward the alley's side behind someone's spot, facing in (one each, by `weight`); `gear`
 *  is piled between shelters and spills out between spots (`chance`: how often it's the piece
 *  picked); `litter` lies about the spots (`chance` per spot, more after that, never solid); a
 *  `fire` burns near the camp's far end (one), its flames `flame`
 *  m up. `solid`: people and cars bump into it. `bed`: a shelter that's slept on (a mattress): whoever's
 *  spot it's behind lies on it at night, along its length. */
export interface CampPropSpec {
  /** Winter replacement with the same collision footprint and entrance. */
  igloo?: string;
  id: string; role: 'shelter' | 'gear' | 'litter' | 'fire';
  depth: number; width: number; height: number; solid?: boolean;
  weight?: number; chance?: number; flame?: number; bed?: boolean;
}

/** Parts of a player character's look (the renderer draws each); a universe lists the choices. */
export type LookPart = 'skin' | 'hair' | 'hairStyle' | 'top' | 'bottom' | 'hat';

// Call scripts as written in a universe's content (see content/README.md).
/** `answer`: they pick up when you ring them; `refuse`: they pick up and won't deal with you (too
 *  many blown jobs); `nudge`: there's work if you want it (said after their job-result call, on
 *  its own when you've been idle); `tip`: after picking up, there's a payphone ringing for you;
 *  `hello`: how they open a call they make to you; `voicemail`: the message they leave when you
 *  miss it (falls back to a nudge).
 *  Face to face (systems/faceTalk.ts): `greet` what they say when you walk up and talk to them;
 *  `rumour` what they've heard (sometimes said after a greeting); `scared` when you're wanted or
 *  have a gun out. A gang's people brief their work with the job kinds, and use `busy`, `nothing`
 *  and `refuse` as on the phone. */
export type CallSituation = 'intro' | 'hit' | 'torch' | 'steal' | 'courier' | 'frenzy' | 'meet' | 'casino' | 'pass' | 'fail' | 'busy' | 'nothing'
  | 'answer' | 'refuse' | 'nudge' | 'tip' | 'hello' | 'voicemail' | 'greet' | 'rumour' | 'scared';
/** What you say on your own in a call the server puts together: `pickup` answering your cell,
 *  `payphone` picking up a ringing payphone, `ask` asking for work when you ring someone, `on_it`
 *  after being sent to a payphone. Face to face (systems/faceTalk.ts): `greet` walking up to
 *  someone, `work` asking one of a gang's people for work, `take` taking the job they brief,
 *  `leave` closing a conversation. A universe without them leaves you silent there. */
export type PlayerSituation = 'pickup' | 'payphone' | 'ask' | 'on_it' | 'greet' | 'work' | 'take' | 'leave';
/** A turn as written: the caller's lines (or a version for a male and a female character), or
 *  the key of your line in player.json. A line's breaks are how it's read and shown. */
export interface TurnFile { say?: string[]; male?: string[]; female?: string[]; you?: string; tone?: string; clip?: string }
export interface VoiceFile { model: string; exaggeration: number; cfg: number }
export interface CharacterFile {
  id: string; name: string; fullName: string; role: string; about: string;
  welcomeText?: string;
  crew?: string; boss?: boolean; welcome?: boolean; mentor?: boolean; contact?: boolean;
  /** A man (the default) or a woman: their face on the phone. */
  who?: 'man' | 'woman';
  /** Their reference voice; without one their lines are shown, not spoken. */
  voice?: VoiceFile;
  calls: Partial<Record<CallSituation, TurnFile[][]>>;
}
export interface PlayerFile {
  about: string; default: string;
  voices: ({ id: string; name: string; who: 'man' | 'woman'; about: string } & VoiceFile)[];
  says: Record<PlayerSituation, string[]>;
  lines: Record<string, { say: string[]; tone?: string }>;
}

/** Carolers (server kids/choir.ts): kids from the children's home out singing door to door in a
 *  neighborhood, a grown-up from its staff walking with them, while their songs are in season
 *  (Universe.radioMonths): only their own songs, a station's songs by `artist`, so a new one joins
 *  by itself once it's in the station's tracks.json. */
export interface ChoirSpec {
  /** The station whose folder holds their songs, and the artist they're filed under. */
  station: string;
  artist: string;
  /** The song (its title) they sing next when a player on foot comes up to them. */
  feature: string;
  /** Who walks with them (a PEDS id). */
  leader: string;
  /** How many kids go out; how many doors they sing at before going home. */
  kids: [number, number];
  doors: [number, number];
  /** Minutes of the day they may set out between; at most how many outings a day. */
  hours: [number, number];
  perDay: number;
  /** The zones (ZoneSpec ids) they go caroling in. */
  zones: string[];
}

/**
 * A universe: one whole setting the engine can run (Bayhaven, a western, ...). Every noun the game
 * uses comes from here; the engine installs one per process (packs/index.ts installUniverse) before
 * any game code runs. Lists are in wire order: their indices go over the network and into saves.
 */
export interface StreetNamePool {
  arterials: string[];
  avenues: string[];
  streets: string[];
}

export interface Universe {
  id: string;
  name: string;
  /** One line for the universe picker. */
  blurb: string;
  /** Folder (from the project root) holding its content: characters/, player/, radio/. */
  contentDir: string;
  /** Its map; anything left out keeps the engine default (shared/world/worldSpec.ts). */
  world?: Partial<WorldSpec>;
  vehicles: VehicleSpec[];
  weapons: WeaponSpec[];
  peds: PedArchetype[];
  factions: FactionSpec[];
  zones: ZoneSpec[];
  districts: DistrictSpec[];
  services: ServiceSpec[];
  properties: PropertySpec[];
  interiorPlans: Partial<Record<InteriorLayout, InteriorPlan>>;
  missions: MissionSpec[];
  modes: GameMode[];
  /** Names jobs give their marks. */
  markNames: string[];
  /** Optional street-name pools for municipal intersection and mast-arm blades. */
  streetNames?: StreetNamePool;
  wanted: WantedLevel[];
  crimes: Record<CrimeKind, CrimeSpec>;
  serviceCalls: { medic: ServiceCall; fire: ServiceCall };
  roleCrews: Record<string, RoleCrew>;
  /** Overrides of the engine's defaults (packs/defaults.ts). */
  rules: Partial<import('./defaults').Rules>;
  respect: Partial<import('./defaults').Respect>;
  radio: RadioStation[];
  grow?: import('../grow').GrowPack;
  salvageStory?: SalvageStory;
  /** Songs kept for some months (shared/radioSeason.ts): a song folder one down in a station's
   *  folder (holliday/Christmas/) → the months (1-12) its songs play in. A station left with
   *  nothing to play that month is off the dial. Folders not named play all year. */
  radioMonths?: Record<string, number[]>;
  /** Its carolers (ChoirSpec): none, and nobody comes caroling. */
  choir?: ChoirSpec;
  /** Background sound that follows what's round you (zones carry their own: ZoneSpec.ambience). */
  ambience?: AmbienceSpec;
  /** Its night sky (default 40 degrees north, stars to magnitude 4.5). */
  sky?: SkySpec;
  /** Where the stations broadcast from: buildings on the map (StudioSpec). */
  studios?: StudioSpec[];
  /** Its town squares (SquareSpec), whole blocks of green. */
  squares?: SquareSpec[];
  /** Plots of land kept for places still to come (ReserveSpec). */
  reserves?: ReserveSpec[];
  /** Its homeless camps' kinds (CampSpec): none, and nobody lives rough. */
  camps?: CampSpec[];
  /** Cheat codes, dialed on the phone (GTA IV style): a number ("486-555-0150") → the command it runs
   *  (server systems/cheats.ts: money, guns, gun, ammo, heal, god, wanted, car, fix, time, tp). */
  cheats?: Record<string, string>;
  /** Vehicle paint (index = color id on the wire), its names, and the groups VehicleSpec.colors names. */
  /** `shop`: the indices the paint shop offers (default all; the rest are, say, horses' coats). */
  palette: { colors: string[]; names: string[]; civil: number[]; bright: number[]; dull: number[]; shop?: number[] };
  /** Colors NPCs are dressed in beyond their archetype's look. */
  pedColors: { hair: string[]; shoes: string[] };
  /** Player characters: choices per look part (hat 0 = none, hairStyle names), the default look,
   *  and the parts random names are rolled from. */
  looks: Record<LookPart, string[]>;
  defaultLook: Record<LookPart, number>;
  nameParts: { male: string[]; female: string[]; first: string[]; last: string[] };
  /** Body armor's model in the gun shop. */
  armorModel: WeaponPart[];
  /** Street furniture vehicles can knock over (none: bare streets). */
  streetProps: StreetPropSpec[];
  /** Its yards' hedges (a modern town's): none, and they're only drawn, with nothing to push through. */
  hedge?: HedgeSpec;
  /** Its parks' skating rinks: none, and the parks have none. */
  rink?: RinkSpec;
  /** Built and growing things the world places (churches, windmills, corrals, cacti...); none: [] or left out. */
  fixtures?: FixtureSpec[];
  /** Card and casino games: the kinds of table, where they are, and friends with a game at home. */
  tables?: TableSpec[];
  venues?: VenueSpec[];
  friends?: FriendSpec[];
  /** What ordinary people say when you walk up and talk to them (packs/chatter.ts); none: just
   *  their card. */
  chatter?: import('./chatter').Chatter;
  /** Call scripts: each character's file with its folder under `<contentDir>/characters/`, and the
   *  player's file (`<contentDir>/player/player.json`). */
  cast: [string, CharacterFile][];
  player: PlayerFile;
  /** What residents do for a living (server census): none, and everyone is a plain civilian. */
  professions?: ProfessionSpec[];
  /** What a household drives by its means (index 0 hard up .. 3 wealthy; ProfessionSpec.means). */
  carsByMeans?: WeightedId[][];
  /** The businesses in the city's workplaces (server firms.ts): none, and nobody owns them. */
  firms?: FirmSpec[];
  /** Things you can carry in your bag (server game/items): none, and the bag stays empty. */
  items?: ItemSpec[];
  /** Horse tack and a feed & tack store's other goods (packs/tackTypes.ts): none, and horses are
   *  ridden as they are. */
  tack?: import('./tackTypes').TackSpec[];
  horseGoods?: import('./tackTypes').HorseGoodSpec[];
  /** How a horse rides with no saddle, or nothing on its head (packs/tackTypes.ts BareRides): absent,
   *  no different. */
  bareRides?: import('./tackTypes').BareRides;
  /** The tuning garage's parts and menu (packs/garageTypes.ts): none, and the body shop only paints. */
  garage?: import('./garageTypes').GarageCatalog;
  /** The story's missions (shared/story/types.ts, docs/MISSIONS.md): none, and there's no story. */
  story?: import('../story/types').StoryMission[];
}

/** Where things turn up: on a body, in a parked car's trunk, in a till or safe you empty, or lying
 *  in the street. */
export type LootSource = 'body' | 'trunk' | 'safe' | 'street';

/** What using an item does (the engine's verbs). `heal`: hit points back. `repair`: this share
 *  back on the engine (its health) and each mechanical part (radiator, brakes, steering: not the
 *  tires or the bodywork) of the vehicle you're in or standing by, but none of them past `upTo`
 *  (a patch-up: the rest is a mechanic's). `open`: gets a parked car's trunk open, picked quietly
 *  or forced (a crime if anyone sees), used up this often (`breaks`). */
export type ItemUse = { heal: number } | { repair: number; upTo: number } | { open: 'pick' | 'force'; breaks?: number };

/** Something you carry in your bag (server game/items): bought, found, looted, used, sold, traded. */
export interface ItemSpec {
  optic?: { aperture: number; powers: number[]; tracking: boolean };
  id: string;
  name: string;
  /** Kilograms: shown, it limits nothing (space does, docs/INVENTORY.md). */
  weight: number;
  /** The space it takes in the inventory grid, [wide, tall] in cells (default 1×1). */
  cells?: [number, number];
  /** Something you wear that holds things (a rig, a backpack): its grids, each [wide, tall]. */
  container?: { wear: 'rig' | 'backpack'; grids: [number, number][] };
  /** Its picture in the inventory: a model in WeaponPart terms, facing you (x across, y up). */
  model?: WeaponPart[];
  use?: ItemUse;
  /** A vehicle's key: the engine makes one for a particular car (its VIN). It opens that car's
   *  trunk, and taking that car isn't theft. */
  key?: boolean;
  /** Where it's sold, as workplace tags ('verb:<service verb>', 'property:<property id>', 'market:<stall look>'), and the price. */
  sold?: string[];
  price?: number;
  /** What a fence (RULES.fenceAt) pays for one; nothing: nobody buys it. */
  value?: number;
  /** Taken off you when you're busted. */
  contraband?: boolean;
  /** A cue or darts of your own: the best you carry plays at the bar tables (shared/games/barSkill.ts). */
  play?: TablePlay;
  /** How likely it is to turn up, by where things are found (relative weights). */
  found?: Partial<Record<LootSource, number>>;
  /** Something you put down in a room of yours (shared/placing.ts, docs/GROW.md Placement). */
  place?: PlaceSpec;
  /** A weapon part: fitted to a gun at a workbench (packs/partTypes.ts). */
  part?: PartSpec;
}

/** How a placeable item stands in a room: `cells` its footprint on the placing grid ([across, deep],
 *  in shared/placing.ts GRID cells), `h` how tall (m), `model` its furniture model. `tag`: what it
 *  counts as for something that goes on it; `on`: it goes on a placed thing with that tag (a clamp
 *  lamp on a pot), not the floor. `solid`: people walk round it and bullets stop at it. `light`: it
 *  throws light this far (m). */
export interface PlaceSpec {
  cells: [number, number];
  h: number;
  model: string;
  tag?: string;
  on?: string;
  solid?: boolean;
  light?: number;
}

/** What a cue, darts or shuffleboard weights of your own add at the table: `levels` counts as that
 *  many skill levels more; pool: `spin`, more english and draw (of the ball's face); darts and
 *  shuffleboard: `steady`, a steadier hand (a fraction). */
export interface TablePlay { game: 'pool' | 'darts' | 'shuffleboard'; levels: number; spin?: number; steady?: number }

/** A kind of business that takes a suite in a workplace (server firms.ts): its staff are the
 *  residents who work there; whoever owns it pays their wages and keeps the takings. */
export interface FirmSpec {
  id: string;
  /** What it does, as you'd put it ("Law office"). */
  trade: string;
  /** Where it sets up: workplace tags as ProfessionSpec.at (building, zone, 'any'). */
  at: string[];
  /** How common among those that fit (default 1). */
  weight?: number;
  /** Its name: '{surname}' and '{surname2}' are family names, '{place}' its district's. */
  names: string[];
  /** Dollars each of its people brings in an hour they work, before wages. */
  revenue: number;
}

/** A living (server census.ts). A working-age resident with a job gets a profession whose `at`
 *  names their workplace; one without gets the profession for their stage of `life`. */
export interface ProfessionSpec {
  id: string;
  /** What they're called at work ("Dock worker"), shown when you look at them. */
  title: string;
  /** Who they are in the street: a ped archetype (behaviour 'civilian'), so their clothes, the
   *  cash they carry and their nerve. */
  arch: string;
  /** A woman's archetype when `arch` is a man's (a ped with gender 'male'). */
  archFemale?: string;
  /** Means, 0 hard up .. 3 wealthy: what their household drives (Universe.carsByMeans). */
  means: number;
  /** Workplaces it's found at, as tags: 'verb:<service verb>', 'property:<property id>',
   *  'service:<service id>', 'premises:<a zone's premises id>', 'building:<kind>', 'zone:<zone id>', or 'any'. A workplace's own
   *  place (verb, service, property) outranks its building and zone: if any profession names the
   *  place, only those are drawn there. */
  at?: string[];
  /** No job: 'retired' (over working age), 'unemployed', 'child' (in the census, never out alone),
   *  'homeless' (no fixed address: living in a camp, CampSpec). */
  life?: 'retired' | 'unemployed' | 'child' | 'homeless';
  /** How common among those that fit (default 1). */
  weight?: number;
  /** When shifts start (hours of the day; default round the clock) and how long they last (default 8). */
  shifts?: number[];
  hours?: number;
  /** What they drive instead of their means' cars (a cabbie's cab, a tradesman's van). */
  cars?: WeightedId[];
  /** The trade that staffs its workplace's counter (shared/counterTrade.ts): the clerk hired for
   *  each of the counter's shifts is one of these, in its clothes, and an owner pays their wages. */
  counter?: boolean;
}
