import {prepareFlood} from '../../shared/world/flood';
import type { Landscape } from '../../shared/landscape';
import {setTide} from '../../shared/world/coastHeight';
// World: all runtime state of one room's simulation, plus small shared helpers.
import { FuelStations } from './systems/fuel';
import { FX, HIT } from '../../shared/protocol';
import { Flyover } from './systems/flyover';
import { Snowballs } from './systems/snowballs';
import { CornEvent } from './systems/cornEvent';
import { calendarFor, type CalendarSpec } from '../../shared/calendar';
import { dist2 } from '../../shared/math';
import { Rng } from '../../shared/rng';
import { CityMap, generateCity } from '../../shared/world/city';
import type { City } from '../../shared/world/cityTypes';
import { curbZones } from '../../shared/world/driveway';
import { Fences } from './systems/fences';
import { StaticWorld } from '../../shared/world/collision';
import { floorOf, LEVEL_BAND, isWayStrip } from '../../shared/world/levels';
import { compactFloors } from './compactFloors';
import type { StairIndex } from '../../shared/world/stairs';
import type { Fire, Pickup, Ped, Player, Projectile, Squad, Vehicle } from './entities';
import { SpatialHash } from './spatial';
import { newSnow, type SnowState } from './systems/roadSnow';

import { Stables } from './systems/stables';
import { VehicleRegistry } from './vehicleRegistry';
import { defaultSettings, type RoomSettings } from '../../shared/roomSettings';

// Query the live body even when the spatial hash was built before movement.
const bodyOf = (actor: Ped | Vehicle) => actor.body;

export class World {
  /** Optional benchmark marker. Starts the next operation inside the current room phase. */
  /** Replay only. Omit units to start a named span, supply units to finish it. */
  traceWork?: (name: string, units?: number) => void;
  traceStep?: (subject: string | number, operation: string) => void;
  /** Optional replay observer, before each pair's collision impulse and damage. */
  traceContact?: (a: Vehicle, b: Vehicle) => void;
  nightWork?: import('./systems/nightWork').NightWork;
  services?: import('./serviceRoster').ServiceRoster;
  /** What places are worth (sellestimate.ts): crimes count against their districts. */
  estimates?: import('./sellestimate').Sellestimate;
  /** The children's home's choir out caroling (kids/choir.ts): what each player hears of them. */
  choir?: import('./kids/choir').Choir;
  readonly stables: Stables;
  readonly fuel: FuelStations;
  readonly registry: VehicleRegistry;
  readonly snowballs = new Snowballs();
  readonly flyover = new Flyover();
  readonly corn: CornEvent;
  readonly city: City;
  readonly map: CityMap;
  readonly statics: StaticWorld;
  readonly fences = new Fences(this);
  /** Rear of the eastbound starting grid, present only during a street countdown. */
  streetGrid?: { x: number; y: number };
  /** Which stairwell a point is in (world/stairs.ts). */
  readonly stairs: StairIndex;
  /** The shared stream; swapped for a moment for something drawing from its own (ownRng.ts). */
  rng: Rng;
  time = 0;                 // seconds since room start
  gameDay = 0;
  /** Days the calendar runs ahead of the game day (a new game's starting month, the `month` cheat: shared/calendar.ts); the date
   *  is `calendarDay`. */
  calendarShift = 0;
  get calendarDay(): number { return this.gameDay + this.calendarShift; }
  /** This game's calendar (shared/calendar.ts): pass it to every date. */
  get calendar(): CalendarSpec { return calendarFor(this.settings.daysPerMonth); }
  /** The game's server settings, the host's to change (shared/roomSettings.ts). */
  settings: RoomSettings = defaultSettings();
  /** A cheat has been used in this game (systems/cheats.ts): for the rest of its life, saved with it,
   *  and shown on the Multiplayer list and the menu's Online page. */
  cheated = false;
  private minutes=9*60;
  get gameMinutes(){return this.minutes;}
  set gameMinutes(value:number){this.minutes=value;setTide(this.city,value);}     // in-game clock (starts 09:00)
  /** The sky (systems/weather.ts): fair to begin with. */
  bolt?: [number, number, number, number];
  nextBolt = 0;
  salvage?: import('../../shared/protocol').SalvageSave;
  onSalvage = () => {};
  weather: import('./systems/weather').WeatherState = { from: 0, to: 0, t: 1, until: 300 };
  /** Snow lying on each street, and how wet they are (systems/roadSnow.ts). */
  readonly snow: SnowState;

  readonly peds = new Map<number, Ped>();
  readonly rampJobs = new Map<number, import('./systems/rampJobs').RampJob>();
  onRampPaid: (pl: Player) => void = () => {};
  readonly vehicles = new Map<number, Vehicle>();
  readonly projectiles = new Map<number, Projectile>();
  readonly pickups = new Map<number, Pickup>();
  readonly fires = new Map<number, Fire>();
  readonly players = new Map<number, Player>();
  readonly squads = new Map<number, Squad>();

  readonly pedHash = new SpatialHash<Ped>();
  readonly vehHash = new SpatialHash<Vehicle>();
  /** Previous vehicle poses for continuous car contacts. Objects are reused
   * by vehicle identity rather than allocated every tick, and removed vehicles
   * can be collected normally. */
  readonly vehicleStarts = new WeakMap<Vehicle, { x: number; y: number; angle: number; alt: number; time: number }>();

  captureVehicleStarts(): void {
    for (const v of this.vehicles.values()) {
      const b = v.body;
      const at = this.vehicleStarts.get(v);
      if (at) { at.x = b.x; at.y = b.y; at.angle = b.angle; at.alt = b.alt; at.time = this.time; }
      else this.vehicleStarts.set(v, { x: b.x, y: b.y, angle: b.angle, alt: b.alt, time: this.time });
    }
  }

  /** FX events since the last snapshot: [type, ...data]. */
  fx: number[][] = [];
  /** Event hooks wired by the room (missions, respect, frags). */
  onKill: (killer: Ped | null, victim: Ped) => void = () => {};
  onCrate: (pl: Player, pickup: Pickup) => void = () => {};
  /** A player landed a fresh hit on someone (residents remember: feelings.ts). */
  onHurt: (victim: Ped, attacker: Ped) => void = () => {};
  /** Someone (not a player) got up off the ground by `by`, a player or a medic (systems/revive.ts). */
  onRevived: (body: Ped, by: Ped) => void = () => {};
  /** A felony went on a player's record. */
  onFelony: (pl: Player) => void = () => {};
  /** A player's cars or their insurance changed (systems/insurance.ts): resend and save. */
  onCars: (pl: Player) => void = () => {};
  /** Something was put in a player's pockets from outside the inventory (an order handed over:
   *  systems/roverOrders.ts): resend it. */
  onGear: (pl: Player) => void = () => {};
  /** Someone died here: what they carried falls out (game/items). */
  onBody: (victim: Ped, x: number, y: number, dropped: number[]) => void = () => {};
  /** A player was busted (the police take what they shouldn't have: game/items). */
  onBusted: (pl: Player) => void = () => {};
  /** A dead player's time is up: true when they're out of the game (dead for good under One Life:
   *  server/fate.ts), and they don't come back. */
  outOfPlay: (pl: Player) => boolean = () => false;
  /** A downed player's time ran out (or they gave up): WASTED, and their job, if any, is over
   *  (systems/revive.ts). */
  onWasted: (pl: Player) => void = () => {};
  /** A busted player's back on their feet (at the precinct): Jail Time locks them up instead
   *  (server/fate.ts, systems/jail.ts). */
  afterBust: (pl: Player, p: Ped) => void = () => {};
  /** A till, safe or vault emptied at (x, y): what else was in it (game/items). */
  onLoot: (source: import('../../shared/packs/types').LootSource, x: number, y: number) => void = () => {};
  /** Something blew up (bank vault doors care). */
  onExplosion: (x: number, y: number, radius: number, attackerId: number) => void = () => {};
  /** The action key on foot at a door (systems/doorways.ts): whether there was one to work. */
  useDoor: (p: Ped) => boolean = () => false;
  /** Adds money to a player (counts toward money-race rounds). */
  earn: (pl: Player, amount: number) => void = (pl, amount) => { pl.cash += amount; };
  /** Adds money straight to a player's bank (business income); counts toward money races too. */
  earnToBank: (pl: Player, amount: number) => void = (pl, amount) => { pl.bank += amount; };
  private nextId = 1;

  constructor(readonly seed: number, suburbanLayout: 1 | 2 = 2, landscape?: Landscape) {
    const start = performance.now();
    this.city = generateCity(seed, { suburbanLayout, landscape });
    const generated = performance.now();
    this.corn = new CornEvent(this.city);
    if(this.city.landscape)this.settings.landscape=this.city.landscape;
    if(this.city.landscape?.generation?.region)this.settings.region=this.city.landscape.generation.region;
    this.fuel = new FuelStations(this.city);
    this.stables = new Stables(this);
    this.registry = new VehicleRegistry(this);
    this.map = new CityMap(this.city);
    this.snow = newSnow(this.city.segs.length);
    curbZones(this.map);
    const indexStart = performance.now();
    this.statics = new StaticWorld(this.city, true, this.map);
    const indexed = performance.now();
    this.stairs = this.statics.stairs;
    prepareFlood(this.map);
    compactFloors(this.city);
    if (process.env.GRIDLOCK_STARTUP_TRACE === '1') console.log('[startup] world ms', JSON.stringify({
      generation: generated - start, staticIndex: indexed - indexStart, total: performance.now() - start,
    }));
    this.rng = new Rng(seed ^ 0x5eed);
  }

  id(): number {
    return this.nextId++;
  }

  rebuildHashes(): void {
    this.traceWork?.('world-index');
    this.pedHash.clear();
    this.vehHash.clear();
    for (const p of this.peds.values()) if (!p.vehicle) this.pedHash.insert(p, p.body.x, p.body.y);
    for (const v of this.vehicles.values()) this.vehHash.insert(v, v.body.x, v.body.y);
    this.traceWork?.('world-index', this.peds.size + this.vehicles.size);
  }

  pedsNear(x: number, y: number, r: number, fn: (p: Ped) => void): void {
    this.pedHash.query(x, y, r, fn, bodyOf, r * r);
  }

  vehiclesNear(x: number, y: number, r: number, fn: (v: Vehicle) => void): void {
    this.vehHash.query(x, y, r + 8, fn, bodyOf, r * r);
  }

  /** Position of a ped, or of its vehicle when seated. */
  pedPos(p: Ped): { x: number; y: number } {
    if (p.vehicle) {
      const v = this.vehicles.get(p.vehicle);
      if (v) return v.body;
    }
    return p.body;
  }

  nearestPlayerDist2(x: number, y: number): number {
    let best = Infinity;
    // A point on a train's viaduct counts where it is over the map (world/ways.ts).
    const floor = floorOf(x);
    const qx = isWayStrip(floor) ? x - floor * LEVEL_BAND : x;
    for (const pl of this.players.values()) {
      const p = this.peds.get(pl.pid);
      if (!p) continue;
      const pos = this.pedPos(p);
      // Upstairs (or up on a train) counts as over the building too, so the street round it stays alive.
      best = Math.min(best, dist2(x, y, pos.x, pos.y));
      // Most resident and traffic queries compare two street-level points.
      // Only project when one position actually changes on the ground.
      if (qx !== x || pos.x >= LEVEL_BAND)
        best = Math.min(best, dist2(qx, y, pos.x - floorOf(pos.x) * LEVEL_BAND, pos.y));
    }
    return best;
  }

  emit(...e: number[]): void {
    if (e[0] === FX.Shot && e[6] === HIT.wall && e[8] >= 0 && e[8] <= 1.8)
      this.fuel.impact(this.time, e[3], e[4], e[7]);
    this.fx.push(e);
  }

  broadcast(msg: unknown): void {
    const s = JSON.stringify(msg);
    for (const p of this.players.values()) p.sendRaw(s);
  }

  notify(kind: 'info' | 'kill' | 'money' | 'warn', text: string, to?: Player): void {
    if (to) to.send({ t: 'msg', kind, text });
    else this.broadcast({ t: 'msg', kind, text });
  }

  playerOfPed(pedId: number): Player | null {
    return this.peds.get(pedId)?.player ?? null;
  }
}
