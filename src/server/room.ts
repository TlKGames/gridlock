import {saveStorm,restoreStorm} from './game/systems/stormSurge';
import { mapStats } from './game/mapStats';
// A room: one shared city, up to RULES.maxPlayers players, its own fixed-rate simulation.
import { PROPERTIES, RADIO, RULES, UNIVERSE, VEHICLES, ZONES } from '../shared/packs';
import { type C2S, Mode, type NetReport, MAX_RECOVERY_TICKS, PLAYER_COLORS, type Profile, type S2C, SNAP_EVERY, TICK_BUDGET_MS, TICK_HZ } from '../shared/protocol';
import { DT } from '../shared/sim/physics';
import { PerformanceObserver } from 'node:perf_hooks';
import { enqueueInputs } from './game/systems/inputBudget';
import { MAP_H, onMap } from '../shared/world/cityTypes';
import { sightGrid } from './game/systems/sightLines';
import { parkingIndex } from './game/ai/parking';
import { updateAi, type TraceWalk } from './game/ai/brain';
import type { Player } from './game/entities';
import { Payments } from './payments';
import { depositHandover } from './handovers';
import { removeVehicle, unseatPed } from './game/factory';
import { Missions } from './game/missions/engine';
import { Story } from './game/story/story';
import { Conversations } from './game/systems/conversations';
import { faceTalk } from './game/systems/faceTalk';
import { makeItRain } from './game/systems/makeItRain';
import { updateRainPlay } from './game/systems/rainPlay';
import { updateStageRota } from './game/systems/stageRota';
import { toggleSit } from './game/systems/seating';
import { dial } from './game/systems/cheats';
import { consoleWords, runConsole } from './game/systems/console';
import { Cell, newCell } from './game/missions/cell';
import { Business } from './game/systems/business';
import { Robberies } from './game/systems/robbery';
import { LapDances } from './game/systems/lapDances';
import { Crossing, type Request as CrossingRequest } from './crossing';
import { Voyage } from './game/systems/voyage';
import { Warehouse } from './game/systems/warehouse';
import { Cultivation } from './game/systems/cultivation';
import { ShoreFishing } from './game/systems/shoreFishing';
import { Rinks } from './game/systems/rinks';
import { Races } from './game/systems/races';
import { AirportTravellers } from './game/systems/airportTravellers';
import { DancerChats } from './game/systems/dancerChats';
import { dialDancer } from './game/systems/dancerNumbers';
import { Vaults } from './game/systems/vaults';
import { Doorways } from './game/systems/doorways';
import { Rounds } from './rounds';
import { resolveContacts } from './game/systems/contacts';
import { StreetFurniture } from './game/systems/breakables';
import { HedgeGrowth } from './game/systems/hedges';
import { Dispatch } from './game/systems/dispatch';
import { Economy } from './game/systems/economy';
import { updateNpcPeds, updateVehicles } from './game/systems/movement';
import { updateBurnouts } from './game/systems/burnout';
import { updateOverheat } from './game/systems/overheat';
import { updateCargoDoors } from './game/systems/cargoDoors';
import { devTeleport } from './game/systems/ways';
import { towStatus, updateTowing } from './game/systems/towing';
import { tickWeather } from './game/systems/weather';
import { startCalendarWeather, startInMonth } from './game/systems/startingMonth';
import { calendarDayOf, cleanDays, dateOf } from '../shared/calendar';
import { restoreGroundSnow, tickRoadSnow } from './game/systems/roadSnow';
import { tickSledYards } from './game/systems/sledYards';
import { playerPlows } from './game/systems/plowBlade';
import { coverOp, devWreck, loadCover, tickInsurance } from './game/systems/insurance';
import { devDown } from './game/ai/gurney';
import { orderHomes } from './game/systems/roverHomes';
import { cancelOrder, orderRover, vacateOrders } from './game/systems/roverOrders';
import { callCar, ensureOwned, updateDeliveries } from './game/systems/carDelivery';
import { updateBuses } from './game/systems/buses';
import { updateTrains } from './game/systems/trains';
import { endLesson, handleFlight, handleHangar, updateAirliners } from './game/systems/airliners';
import { CardTables } from './game/systems/cardTables';
import { BarGames } from './game/systems/barGames';
import { Jukeboxes } from './game/systems/jukebox';
import { KenoScreens } from './game/systems/keno';
import { Arcades } from './game/systems/arcade';
import { Commercial } from './game/systems/commercial';
import { Crews } from './game/systems/crews';
import { dialFriend, meetFriend, sendFriends, updateInvites } from './game/systems/cardInvites';
import { equipStart, makeAvatar, processPlayers } from './game/systems/players';
import { giveUp, wasted } from './game/systems/revive';
import { admit, endLife, sendDown, strikeOff } from './fate';
import { clearHoldings } from './startOver';
import { localEnv, type RoomEnv, type RoomStorage, type SaveExtras } from './db/roomStorage';
import type { CharacterFate, CharacterWrite, JoinPass } from './db/types';
import { checkOut } from './checkOut';
import { gateOf, jailsIn, letOut, lockUp, nearestJail, pickCell, served } from './game/systems/jail';
import { finesDue } from '../shared/fines';
import { type Conduct, paroleNotice } from '../shared/parole';
import { appointment, contraband, review, supervisionView } from './game/systems/parole';
import { courtNotice, pendingHearing, pleaDays } from '../shared/hearing';
import { book, convicted, type CourtCase, hearingDate, publicCase, windowAt } from './game/systems/hearings';
import { clerkError, courthouse, payFine, restoreFines } from './game/systems/fines';
import { bailFor, GAME_DAY_MS, MAX_SENTENCE, outLine } from '../shared/hardcore';
import { bailLines, dueRefunds, inmates, loadRefunds, postBail, type Refund } from './game/systems/bail';
import { updateFires, updateProjectiles } from './game/systems/projectiles';
import { updateTrailers } from './game/systems/trailers';
import { updateMounts } from './game/systems/mounts';
import { updateStalkers } from './game/systems/stalker';
import { buildSnapshot, playerList, SnapshotRows } from './game/systems/snapshot';
import { OutsideWorkers } from './game/outsideWorkers';
import { Population } from './game/systems/population';
import { breakout } from './game/systems/breakout';
import { pursuit, updateWanted } from './game/systems/wanted';
import { TickGuard } from './game/systems/tickGuard';
import { seedHealth } from './game/residentHealth';
import { createCensus, restoreHarbourWorkplaces, type Census } from './game/census';
import { HousingMarket, homeDoor } from './game/housing';
import { FirmBook } from './game/firmBook';
import { boughtKey, type Market, sellowAct, sellowList } from './game/sellow';
import { Sellestimate } from './game/sellestimate';
import { DEAL_OPS, type DealOp, SellowDeals } from './game/sellowDeals';
import { homeArea, RENT_OPS, type RentOp, Rentals } from './game/rentals';
import { Homelessness } from './game/homelessness';
import { counterWages } from './game/shopStaff';
import { Feelings } from './game/feelings';
import { bondLine } from './game/systems/meet';
import { LifeEvents } from './game/lifeEvents';
import { Inventory } from './game/items/inventory';
import { Optics } from './game/items/optics';
import { Placements } from './game/items/placements';
import { Grow } from './game/grow';
import { MovingOut } from './game/movingOut';
import { ZooBook } from './game/zoo/zooBook';
import { Market as SquareMarkets } from './game/systems/market';
import { OwnedServices } from './game/ownedServices';
import { loadGear, saveGear } from './game/items/gearSave';
import { arm } from './game/items/gearGuns';
import { inspectBuilding, inspectEntity } from './game/inspection';
import { World } from './game/world';
import type { CharacterSave } from '../shared/packs';
import { progressOf } from './characters';
import { lastOf, resumeSpot, resumeVehicle } from './resume';
import { Watchers } from './watchers';
import { type RoomSave, SAVE_VERSION, type SavedProfile } from './persist';
import { recoverRoomSave } from './roomRecovery';
import { RoomSaver } from './roomSaver';
import { settle } from './reset';
import { relocateCircuitAddresses } from './game/circuitAddresses';
import { trackCensus } from './censusSnapshot';
import { holdingsOf, type Ownership } from './holdings';
import { cleanSettings } from '../shared/roomSettings';

export interface Conn {
  cross?(request:CrossingRequest):Promise<string|undefined>;
  send(data: string, workerMs?: number): void;
  close(): void;
}

/** A headless monitor watching the room (scripts/monitor.ts): no place in the world, just the
 *  room's performance, roster and snapshot beats. */
export interface Watcher { watcher: true; conn: Conn }

const TICK_MS = 1000 / TICK_HZ;
/** Milliseconds a tick spends encoding a save under way (roomSaver.ts). */
const SAVE_SLICE_MS = 2;
/** How often a save keeps the one before it as the backup (each time, a whole save rewritten). */
const BACKUP_EVERY_MS = 3_600_000;
/** Seconds after the last save that a change asking for one (saveSoon) is saved. */
const SOON_S = 20;

export class Room {
  private payments = new Payments();
  readonly world: World;
  readonly crossing:Crossing;
  readonly census: Census;
  private outside?: OutsideWorkers;
  private pop: Population;
  private conversations: Conversations;
  private dispatch: Dispatch;
  readonly econ: Economy;
  /** Where this room keeps things (db/roomStorage.ts), and whether its first save keeps the current
   *  one as the previous (it was read back whole). */
  private readonly storage: RoomStorage;
  private rotate: boolean;
  /** When a save last kept the one before it as the backup: hourly, not every save. 0: not yet (the
   *  first good save keeps the one the room opened from). */
  private rotatedAt = 0;
  /** Whether the store has a save of this room to keep as the backup. */
  private stored: boolean;
  /** When characters who've played here last started over (the store's, as the room opened, and as
   *  each joins). */
  private startOvers: Record<string, number>;
  /** Deleted games' goods taken in here and not yet in a kept save (the store marks them recorded
   *  with the save that holds them). */
  private recorded = new Set<string>();
  /** Characters whose progress changed since the last kept save: written in that save's transaction
   *  (the server's copy of the character), dropped from here once it's kept. */
  private dirty = new Map<string, CharacterWrite>();
  /** When each player joined (their play time: sendSave). */
  private mapRequest = new WeakMap<Player, number>();
  private since = new WeakMap<Player, number>();
  private profiles: Record<string, SavedProfile>;
  /** Bail paid in full, owed back when the sentence would have ended (systems/bail.ts). */
  private bails: Refund[] = [];
  /** The inmates list everyone was last sent (systems/bail.ts), to send it again when it changes. */
  private insideSig = '[]';
  private loop: ReturnType<typeof setTimeout> | null = null;
  private tickCount = 0;
  private populationElapsed = 0;
  private acc = 0;
  private lastT = 0;
  private saveT = 0;
  /** A change asked for a save (saveSoon). */
  private saveDue = false;
  private urgentSave = false;
  private departures = new Map<CharacterWrite, () => void>();
  private readonly saver: RoomSaver<SaveExtras>;
  private readonly recoveryNotice?: string;
  /** When players were last told saving is down (Room.warnUnsaved). */
  private unsavedWarned = 0;
  /** Runs each system of the tick, so one that throws doesn't take the room down. */
  private guard?: TickGuard;
  private sampleStart = 0;
  private sampleTicks = 0;
  private overBudget = 0;
  private lateByPhase: Record<string, [number, number, number, number]> = {};
  private lastSnapshotAt = -Infinity;
  private lastSnapshotTick = -SNAP_EVERY;
  private extraSnapshots = 0;
  private sampleMs = 0;
  private sampleWorst = 0;
  private cpuClock: typeof process.threadCpuUsage | undefined = process.threadCpuUsage;
  private worstCpu?: number;
  private peakGc = 0;
  private peakGap = 0;
  private peakQueue = 0;
  noteQueueDelay(ms: number): void {
    if (ms > this.peakQueue) this.peakQueue = ms;
  }
  private gcObserver?: PerformanceObserver;
  private samplePhase = '';
  private samplePhaseMs = 0;
  private phaseStart = 0;
  private readonly phaseTimes: Record<string, number> = {};
  private readonly logLateTicks = process.env.GRIDLOCK_LOG_LATE_TICKS === '1';
  private readonly lateTicks: { tick: number; ms: number; phases: Record<string, number> }[] = [];
  // Track intervals only inside Population. Installing the step hook for
  // the whole tick would also time every AI task for every NPC.
  private latePopulation: Record<string, [number, number]> = {};
  private populationStep = '';
  private populationStarted = 0;
  private heaviestStep = '';
  private heaviestStepMs = 0;
  private readonly tracePopulation = (_subject: string | number, next: string): void => {
    const now = performance.now();
    const dt = now - this.populationStarted;
    if (this.populationStep && dt > this.heaviestStepMs) {
      this.heaviestStepMs = dt;
      this.heaviestStep = this.populationStep;
    }
    this.populationStep = next;
    this.populationStarted = now;
  };
  private largestPhase = '';
  private largestMs = 0;
  private markPhase = (name: string): void => {
    const now = performance.now();
    const elapsed = now - this.phaseStart;
    if (this.logLateTicks) this.phaseTimes[name] = elapsed;
    if (elapsed > this.largestMs) { this.largestMs = elapsed; this.largestPhase = name; }
    this.phaseStart = now;
  };
  tickMs = 0;
  emptySince = Date.now();

  /** `month`: a new game's starting month (1-12) and `days` how long its months are, its host's
   *  choices. `requireSave`: Continue/join may never silently create a replacement world. `env`: its
   *  saves and books as the lobby read them from the store, and where it keeps things (made without
   *  one, by a check: the process's memory store, read now). */
  constructor(readonly code: string, seed: number, mode?: string, month?: number, days?: number, requireSave = false, env: RoomEnv = localEnv(code)) {
    const roomStart = performance.now();
    this.storage = env.storage;
    this.startOvers = { ...env.startOvers };
    this.saver = new RoomSaver(code, () => this.storage.saveSink(), (extras) => {
      // (A first save had nothing to keep as the backup: the next one does.)
      if (extras.rotate && this.stored) this.rotatedAt = Date.now();
      this.stored = true;
      this.rotate = true;
      this.payments.committed(this.world, extras.payments ?? []);
      for (const id of extras.handovers) this.recorded.delete(id);
      for (const c of extras.characters) {
        if (this.dirty.get(c.id) === c) this.dirty.delete(c.id);
        this.departures.get(c)?.();
        this.departures.delete(c);
      }
    });
    this.stored = env.saves.some((s) => s.slot === 'current');
    const recovered = recoverRoomSave(code, seed, env.saves, requireSave);
    const { save, stale } = recovered;
    this.rotate = recovered.rotate;
    this.recoveryNotice = recovered.notice;
    const saved = save ?? stale;
    const landscape = saved ? cleanSettings(saved.settings).landscape : env.landscape;
    if (UNIVERSE.id === 'bayhaven' && landscape?.generation) seed = landscape.generation.seed;
    const w = (this.world = new World(seed, save && save.suburbanLayout !== 2 ? 1 : 2, landscape));
    // Only a new town inherits the departing world’s rules. Existing saves own their settings.
    if (!saved && env.initialSettings) w.settings = cleanSettings({ ...env.initialSettings, landscape: w.settings.landscape });
    // Classic maps have no generation region. Apply the host climate before the first weather spell.
    if (!saved && env.region) w.settings.region = env.region;
    this.crossing=new Crossing(this,save?.atlas);
    w.fences.restore(save?.fences);
    // Build the city-wide parking lookup before the first live tow / traffic tick.
    parkingIndex(w);
    sightGrid(w);
    const censusStart = performance.now();
    this.census = save?.census ?? createCensus(w.city, seed);
    const censusEnd = performance.now();
    if (save?.census) {
      relocateCircuitAddresses(w.city, this.census);
      restoreHarbourWorkplaces(w.city, this.census);
      seedHealth(this.census, seed);
    }
    trackCensus(this.census);
    if (save) {
      w.gameMinutes = save.gameMinutes; w.gameDay = save.gameDay ?? 0; w.calendarShift = save.calendarShift ?? 0;
      w.settings = cleanSettings(save.settings); w.cheated = !!save.cheated;
      if (UNIVERSE.salvageStory && save.salvage && ['pickup', 'awake'].includes(save.salvage.phase) &&
          Number.isFinite(save.salvage.x) && Number.isFinite(save.salvage.y)) w.salvage = { ...save.salvage };
      restoreGroundSnow(w.snow, save.groundSnow);
      restoreStorm(w,save.storm);
      // Early rooms used seven-day months, even when the save omitted the length.
      w.settings.daysPerMonth = cleanDays(save.settings?.daysPerMonth) ?? cleanDays(save.daysPerMonth) ?? 7;
    } else if (recovered.calendar) {
      // The city's schedules start anew, but the displayed date/clock do not. Keep its calendar
      // day in the shift instead of carrying old economy timestamps into the rebuilt world.
      const c = recovered.calendar;
      w.settings.daysPerMonth = c.daysPerMonth;
      w.calendarShift = c.gameDay + c.calendarShift - w.gameDay;
      w.gameMinutes = c.gameMinutes;
      startCalendarWeather(w);
    } else {
      w.settings.daysPerMonth = cleanDays(days) ?? w.settings.daysPerMonth;
      if (month) startInMonth(w, month);
    }
    // An incompatible layout resets the city, not its calendar or purchased belongings.
    const settled = stale ? settle(stale) : null;
    w.city.region=w.settings.region;
    this.profiles = Object.assign(Object.create(null), save ? save.profiles : settled?.profiles);
    this.bails = loadRefunds(save?.bails);
    w.registry.load(save?.vehicles ?? settled?.vehicles ?? []);
    w.flyover.restore(w, save?.flyover);
    // What places are worth: before the housing market, which asks it.
    w.estimates = this.estimates = new Sellestimate(w, save?.estimates);
    this.deals = new SellowDeals(w, () => this.market, save?.deals);
    this.deals.onChange = (keys) => {
      for (const p of w.players.values()) if (keys.includes(p.ownerKey)) { this.sendSellow(p); this.sendProfile(p); this.sendSave(p); }
      this.checkpoint();
    };
    this.pop = new Population(w, this.census, true, !!save?.census);
    this.conversations = new Conversations(w, this.census, this.pop.residents);
    if (this.pop.residents) {
      this.housing = new HousingMarket(w, this.census, this.pop.residents);
      if (RULES.outsideTowns.length) {
        const outside = this.outside = new OutsideWorkers(w, this.census);
        this.housing.afterLocalHiring = vacancies => outside.hire(vacancies);
        this.housing.regionalBuyer = listing => outside.buyer(listing);
      }
      this.housing.onChange = ownership => ownership ? this.checkpoint() : this.saveSoon();
      this.rentals = new Rentals(w, this.census, this.housing, (key, amount) => this.deals.credit(key, amount),
        (key, body) => this.movingOut.text(key, RULES.listings.name, body));
      this.rentals.onChange = (keys) => this.deals.rentalChange(keys);
      this.life = new LifeEvents(w, this.census, this.pop.residents);
      if (this.pop.camps) this.homelessness = new Homelessness(w, this.census, this.housing, this.pop.camps);
    }
    this.items = new Inventory(w, save?.stashes ?? settled?.stashes);
    this.items.stashes.housing = this.housing;
    this.items.onChange = (pl) => {
      if (pl.jailed && contraband(pl)) this.disqualify(pl, 'Contraband');
      this.sendSave(pl);
    };
    this.optics = new Optics(w, save?.optics);
    this.placements = new Placements(w, save?.placed);
    this.placements.housing = this.housing;
    this.placements.onChange = (pl) => { this.items.send(pl); this.sendSave(pl); this.saveSoon(); };
    this.movingOut = new MovingOut(w, this.items.stashes, this.placements, this.housing, () => this.profiles);
    this.movingOut.onChange = (key) => {
      for (const p of w.players.values()) if (p.ownerKey === key) { this.items.send(p); this.sendSave(p); }
      this.saveSoon();
    };
    if (this.housing) this.housing.onVacate = (key, h) => {
      vacateOrders(w, key, 'h' + h.id);
      this.movingOut.vacate(key, `${key}|h${h.id}`, h.lot, `your home ${homeArea(w.city, h.lot)}`);
    };
    this.zoos = new ZooBook(w, save?.zoos, (key) => this.ownerName(key));
    this.zoos.onChange = (pl) => { if (pl) { this.sendSave(pl); this.checkpoint(); } };
    this.squareMarkets = new SquareMarkets(w);
    this.feelings = new Feelings(w, this.census);
    w.onHurt = (victim, attacker) => {
      if (attacker.player?.jailed) this.disqualify(attacker.player, 'Misconduct');
      this.feelings.hurt(victim, attacker);
    };
    w.onRevived = (body, by) => this.feelings.revived(body, by);
    this.feelings.speak = (pl, o, why) => bondLine(w, pl, o, why);
    this.firms = new FirmBook(w, this.census, key => this.ownerName(key));
    this.firms.onChange = (pl, ownership) => {
      this.sendProfile(pl); this.sendSave(pl);
      if (ownership) this.checkpoint(); else this.saveSoon();
    };
    this.dispatch = new Dispatch(w);
    this.econ = new Economy(w);
    this.missions = new Missions(w);
    this.story = new Story(w);
    this.cell = new Cell(w, this.missions);
    this.business = new Business(w, this.econ.owners, this.missions);
    this.econ.business = this.business;
    this.business.onChange = (pl) => this.sendProfile(pl);
    this.business.wagesAt = (lot, minute) => counterWages(this.census, lot, minute);
    // Services players can own (a ranch): bought at the counter, a till, staff paid at midnight.
    this.owned = new OwnedServices(w, save?.owned, (key) => this.ownerName(key));
    this.owned.onChange = (pl) => { if (pl) this.sendSave(pl); this.owned.sendAll(); if (pl) this.checkpoint(); else this.saveSoon(); };
    this.econ.owned = this.owned;
    this.vaults = new Vaults(w);
    this.vaults.onChange = () => w.broadcast({ t: 'gates', open: this.vaults.open() } satisfies S2C);
    w.onExplosion = (x, y, r, by) => this.vaults.explosion(x, y, r, by);
    this.doorways = new Doorways(w);
    this.doorways.onChange = (open) => w.broadcast({ t: 'doors', open } satisfies S2C);
    w.useDoor = (p) => this.doorways.use(p);
    this.robberies = new Robberies(w, this.econ.owners, this.business);
    this.lapDances = new LapDances(w);
    this.voyage = new Voyage(w, save?.voyage, pl => { if (pl) this.sendSave(pl); this.checkpoint(); });
    this.warehouse = new Warehouse(w, save?.warehouse, pl => { this.sendSave(pl); this.checkpoint(); });
    this.cultivation = new Cultivation(w, save?.cultivation, pl => { if (pl) this.sendSave(pl); this.checkpoint(); });
    this.fishing = new ShoreFishing(w,()=>this.checkpoint(),()=>this.profiles);
    this.rinks = new Rinks(w);
    this.races = new Races(w);
    this.races.load(save?.races);
    this.dancerChats = new DancerChats(w, this.lapDances);
    this.travellers = new AirportTravellers(w);
    this.furniture = new StreetFurniture(w);
    this.hedges = new HedgeGrowth(w);
    this.tables = new CardTables(w, (pl) => this.sendSave(pl));
    this.barGames = new BarGames(w, (pl) => this.sendSave(pl));
    // The bar's owner's share of the jukebox goes in the bar's safe, collected like its takings.
    const till = (propId: number, dollars: number) => this.business.safes.set(propId, (this.business.safes.get(propId) ?? 0) + dollars);
    this.jukeboxes = new Jukeboxes(w, (pl) => this.sendSave(pl), this.econ.owners, till, save?.jukeboxes);
    this.keno = new KenoScreens(w, (pl) => this.sendSave(pl));
    this.arcade = new Arcades(w, (pl) => this.sendSave(pl), this.econ.owners, till, save?.arcade);
    this.crews = new Crews(w, save?.crews);
    this.commercial = new Commercial(w,this.crews,pl=>{this.sendSave(pl);this.checkpoint();},(key,amount)=>{
      const profile=this.profiles[key];
      if (profile) profile.fishingDue=(profile.fishingDue??0)+amount;
    },pl=>this.payments.busy(pl));
    this.crews.onChange = () => this.saveSoon();
    this.grow = new Grow(w, this.placements, this.census, this.crews, save?.grow);
    this.grow.staffChanged = (r) => this.pop.residents?.refresh(r);
    this.grow.changed = (pl) => { this.items.send(pl); this.sendSave(pl); this.checkpoint(); };
    // Story missions ask crewmates along by phone (game/story/join.ts).
    this.story.mates = (pl) => this.crews.mates(pl);
    this.story.ring = (pl, id, name, sub, answered) => this.cell.ringFrom(pl, id, name, sub, answered);
    this.missions.mates = this.story.mates;
    this.missions.ring = this.story.ring;
    this.missions.cancelRing = (pl, id) => { if (pl.cell.ringing === id) this.cell.answer(pl, false); };
    this.story.job = { what: (pl) => this.missions.title(pl), drop: (pl, why) => this.missions.abandon(pl, why) };
    for (const [id, amount] of save?.safes ?? []) this.business.safes.set(id, amount);
    this.rounds = new Rounds(save?.mode ?? mode);
    for (const [id, name] of save?.owners ?? []) this.econ.owners.set(id, name);
    this.grow.reconcile(this.econ.owners);
    this.econ.onChange = () => { this.sendOwners(); this.checkpoint(); for (const pl of w.players.values()) this.sendProfile(pl); };
    this.clearStartedOver(new Set([...Object.keys(this.profiles), ...this.econ.owners.values()]));
    w.onKill = (killer, victim) => {
      this.missions.onKill(killer, victim);
      this.feelings.killed(victim, killer);
      if (killer?.player && victim.player && killer !== victim) killer.player.frags++;
      this.rounds.onKill(w, killer?.player ?? undefined, victim.player ?? undefined);
    };
    w.onCrate = (pl, pk) => this.missions.onCrate(pl, pk);
    w.onWasted = (pl) => this.missions.onWasted(pl); // down too long: the job's over (systems/revive.ts)
    w.onFelony = (pl) => {
      if (pl.jailed) this.disqualify(pl, 'Misconduct');
      const kept = pl.hard?.kept;
      if (pl.mode === Mode.Busted && kept?.parole && kept.parole.until > Date.now())
        this.keepFate(pl, { ...kept, parole: { ...kept.parole, arrested: true } });
      this.sendProfile(pl);
      if (pl.mode === Mode.Busted) { this.sendSave(pl); this.checkpoint(); }
    };
    // One Life (server/fate.ts): the memorial to their browser, and they're out of the game.
    // Jail Time: the sentence to their browser, and they're out of the game until it's served.
    w.outOfPlay = (pl) => {
      const end = pl.mode === Mode.Dead ? endLife(w, pl) : null;
      if (!end) return false;
      this.keepFate(pl, end.keep);
      this.storeProfile(pl);
      pl.send({ t: 'fate', id: pl.character!.id, rules: pl.hard?.rules, fate: { dead: end.memorial } } satisfies S2C);
      w.notify('kill', `${pl.name} is gone for good`);
      pl.close?.();
      return true;
    };
    // Jail Time: the sentence on their card, and they're walked into a cell (systems/jail.ts).
    w.afterBust = (pl, p) => {
      if (pl.hard?.kept?.parole) {
        this.advanceParole(pl);
        if (pl.jailed) return;
      }
      if (pl.hearing?.status === 'released') this.advanceCourt(pl);
      const down = sendDown(w, pl);
      if (!down) return;
      const { jail } = down;
      const prior = pl.hearing;
      if (prior && (prior.status === 'warrant' || prior.status === 'released')) {
        const missed = prior.status === 'warrant';
        pl.hearing = { ...prior, status: missed ? 'missed' : 'revoked', payer: undefined, open: false };
        jail.days = Math.min(MAX_SENTENCE, Math.max(prior.days, jail.days) + (missed ? 2 : 1));
        jail.until = Date.now() + jail.days * GAME_DAY_MS;
        jail.final = true;
        const k = nearestJail(w, p.body.x, p.body.y, jail.days);
        if (k >= 0) Object.assign(jail, { jail: k, cell: pickCell(w, k, pl), at: gateOf(w.city.interiors[k]) });
        for (const [charge, count] of Object.entries(prior.charges))
          jail.charges![charge] = (jail.charges![charge] ?? 0) + count;
        w.notify('warn', missed ? 'Bench warrant served.' : 'Bail revoked on arrest.', pl);
      } else {
        pl.hearing = book(w, pl, jail);
        if (pl.hearing) {
          jail.remand = pl.hearing.id;
          jail.conduct = { served: 0, required: jail.days * GAME_DAY_MS / 1000 };
        }
      }
      if (jail.final) {
        jail.conduct = review(jail.days, down.keep.terms ?? 0);
        down.keep.terms = (down.keep.terms ?? 0) + 1;
      }
      this.keepFate(pl, down.keep);
      lockUp(w, pl, p, jail.jail!, jail.cell!, jail.until);
      pl.jailed!.bail = bailFor(jail) ?? undefined;
      this.items.send(pl, true);
      this.sendSave(pl);
      pl.send({ t: 'fate', id: pl.character!.id, rules: pl.hard?.rules, fate: { jail } } satisfies S2C);
      this.sendProfile(pl);
      this.checkpoint();
      if (jail.remand) {
        w.notify('warn', courtNotice(pl.hearing) + '. Use your charge sheet in custody or visit ' + pl.hearing!.court + ' if released.', pl);
        return;
      }
      w.notify('kill', `${pl.name} got ${jail.days} day${jail.days === 1 ? '' : 's'}`);
      w.notify('warn', `${jail.days} day${jail.days === 1 ? '' : 's'} inside. ${outLine(jail.until)}. Your things are held at the desk.`, pl);
    };
    w.onRampPaid = pl => { this.sendSave(pl); this.checkpoint(); };
    w.onCars = (pl) => { this.sendProfile(pl); this.sendSave(pl); this.checkpoint(); };
    w.onSalvage = () => this.checkpoint();
    w.onGear = (pl) => this.items.gave(pl);
    w.earn = (pl, amount) => { pl.cash += amount; pl.earned += amount; };
    w.earnToBank = (pl, amount) => { pl.bank += amount; pl.earned += amount; };
    if (process.env.GRIDLOCK_STARTUP_TRACE === '1') console.log('[startup] room ms', JSON.stringify({
      census: censusEnd - censusStart, restored: !!save?.census, total: performance.now() - roomStart,
    }));
  }

  /** Homes for sale and players' homes (game/housing.ts). */
  readonly housing?: HousingMarket;
  /** Homes let and rented (game/rentals.ts). */
  readonly rentals?: Rentals;
  /** Firms in the workplaces, and players' payrolls (game/firmBook.ts). */
  readonly firms: FirmBook;
  /** Years passing and deaths rippling through families (game/lifeEvents.ts). */
  readonly life?: LifeEvents;
  /** Families evicted to the homeless camps, and camp people finding work and a home (game/homelessness.ts). */
  readonly homelessness?: Homelessness;
  /** Residents' grudges and how they react to you (game/feelings.ts). */
  readonly feelings: Feelings;
  /** Players' bags and stashes (game/items). */
  readonly items: Inventory;
  readonly optics: Optics;
  /** What players have put down in their rooms (game/items/placements.ts). */
  readonly placements: Placements;
  readonly grow: Grow;
  /** Moving out of a home or selling a place: what was kept there to the deposit box; word for players away. */
  readonly movingOut: MovingOut;
  /** The zoos a player can own and run (game/zoo/zooBook.ts, docs/ZOO.md). */
  readonly zoos: ZooBook;
  /** Market days on the town squares (game/systems/market.ts). */
  readonly squareMarkets: SquareMarkets;
  /** What places are worth (game/sellestimate.ts). */
  readonly estimates: Sellestimate;
  /** Players selling to players in the property app (game/sellowDeals.ts). */
  readonly deals: SellowDeals;
  /** Other services a player can own (ServiceSpec.owned: a ranch; game/ownedServices.ts). */
  readonly owned: OwnedServices;
  /** Players' crews (game/systems/crews.ts). */
  readonly crews: Crews;
  readonly commercial: Commercial;
  readonly missions: Missions;
  /** Story missions (game/story). */
  readonly story: Story;
  readonly cell: Cell;
  readonly business: Business;
  readonly vaults: Vaults;
  readonly doorways: Doorways;
  readonly robberies: Robberies;
  readonly lapDances: LapDances;
  /** The parks' skating rinks: the huts, who's skating, the rinks' own skaters (game/systems/rinks.ts). */
  readonly rinks: Rinks;
  readonly voyage: Voyage;
  readonly warehouse: Warehouse;
  readonly cultivation: Cultivation;
  readonly fishing: ShoreFishing;
  readonly races: Races;
  /** Dancers stepping off the stage to talk (game/systems/dancerChats.ts). */
  readonly dancerChats: DancerChats;
  /** Travelers sitting airside at an airport's gates and bar (game/systems/airportTravellers.ts). */
  readonly travellers: AirportTravellers;
  readonly furniture: StreetFurniture;
  /** Yard hedges flattened and growing back (game/systems/hedges.ts). */
  readonly hedges: HedgeGrowth;
  readonly rounds: Rounds;
  /** Card and casino tables (systems/cardTables.ts); pool and darts (systems/barGames.ts). */
  readonly tables: CardTables;
  readonly barGames: BarGames;
  /** The bars' jukeboxes (systems/jukebox.ts). */
  readonly jukeboxes: Jukeboxes;
  /** The bars' keno screens (systems/keno.ts). */
  readonly keno: KenoScreens;
  /** The arcades' cabinets and their high-score tables (systems/arcade.ts). */
  readonly arcade: Arcades;

  /** Headless monitors watching (watchers.ts). */
  readonly watchers = new Watchers();

  get size(): number {
    return this.world.players.size;
  }

  names(): string[] {
    return [...this.world.players.values()].map((p) => p.name);
  }

  /** Seats a character, whose progress follows them between rooms, from what the lobby read for them
   *  (`pass`: their fate, start-over time and deleted games' goods; none, a check's: nothing on
   *  record). No I/O here. A name alone seats an unsaved player: the checks' (the lobby never does). */
  join(name: string, conn: Conn, character?: CharacterSave, pass: JoinPass = { fate: {}, startOverAt: 0, handovers: [], refund: 0 }): Player | string {
    const w = this.world;
    if (character) {
      if ([...w.players.values()].some(p => p.character?.id === character.id)) return 'That character is already playing in this room.';
      name = character.name;
    }
    if (w.players.size >= RULES.maxPlayers) return 'Room is full.';
    if ([...w.players.values()].some((p) => p.name.toLowerCase() === name.toLowerCase())) return 'That name is already playing in this room.';
    // Dead (One Life) or inside (Jail Time): not playable (server/fate.ts).
    const fate = character ? admit(character, pass.fate) : null;
    if (fate?.refuse) return fate.refuse;
    const key = character ? `character:${character.id}` : `guest:${name.toLowerCase()}`;
    if (character && pass.startOverAt) this.startOvers[character.id] = pass.startOverAt;
    this.clearStartedOver([key]);
    const roomProf = this.profiles[key];
    const c = character;
    const prof: SavedProfile = c
      ? { cash: c.cash, bank: c.bank, garage: c.garage, owned: roomProf?.owned ?? [], felonies: c.felonies, crimes: c.crimes, deaths: c.deaths, xp: c.xp, skills: c.skills, respect: c.respect, met: c.met, gear: c.gear ?? roomProf?.gear, cover: c.cover, tack: c.tack ?? roomProf?.tack, groom: c.groom ?? roomProf?.groom, robots: c.robots ?? roomProf?.robots, mods: c.mods ?? roomProf?.mods }
      : roomProf ?? { cash: RULES.startCash, garage: [], owned: [], felonies: {}, deaths: 0 };
    const used = new Set([...w.players.values()].map((p) => p.color));
    const color = PLAYER_COLORS.find((c) => !used.has(c)) ?? PLAYER_COLORS[0];
    const pl: Player = {
      id: w.id(), name, ownerKey: key, color, pid: 0, mode: Mode.Foot, queue: [], last: [0, 0, 0, 0, 0, 0, 0, -1], ack: 0,
      hearing: roomProf?.hearing,
      fines: restoreFines(w, roomProf?.fines),
      cash: prof.cash, bank: prof.bank ?? 0, felonies: { ...(prof.felonies ?? {}) }, crimes: { ...(prof.crimes ?? {}) }, pending: {}, felonyCd: {}, deaths: prof.deaths, xp: prof.xp ?? 0, heat: 0, wanted: 0, seenT: 0, lethal: false,
      respawnT: 0, garage: [...prof.garage].filter((v) => v < VEHICLES.length), cover: loadCover(prof.cover, prof.garage), owned: [...this.econ.owners].filter(([, owner]) => owner === key).map(([id]) => id),
      garageCar: 0, ping: 0, send: (m) => conn.send(JSON.stringify(m)), sendRaw: (s) => conn.send(s),
      spawnCdT: 0, bustT: 0, lastPlace: -1, gunCrimeT: -9, seenCheckT: 0, sent: new Map(), snapCount: 0,
      skills: { ...(prof.skills ?? {}) }, respect: { ...(prof.respect ?? {}) }, met: new Set(prof.met ?? []), journal: roomProf?.journal, fishing: roomProf?.fishing, fleet: roomProf?.fleet, gear: loadGear(prof.gear), mission: null, boothCd: new Map(), blownRun: 0, cell: newCell(w, prof.respect ?? {}), frags: 0, earned: 0, itTime: 0,
      tackRoom: [...(prof.tack ?? [])], ...(prof.groom ? { groomKit: true } : {}), ...(prof.robots ? { robots: { ...prof.robots } } : {}), ...(prof.mods ? { mods: prof.mods.map((e) => ({ ...e })) } : {}),
      ...(character ? { character: { id: character.id, identity: character.identity, played: character.played ?? 0 }, look: character.look, hard: { rules: fate!.rules, played: character.played ?? 0, joined: Date.now(), kept: fate!.kept } } : {}),
      close: () => conn.close(),
    };
    this.payments.joined(pl, pass.paymentVersion);
    if (fate?.keep) this.storage.fate(character!.id, fate.keep);
    // Deleted games' goods (server/handovers.ts): into this world, recorded with its next save (the
    // store hands them in again if it never lands); the refunds into the bank.
    const transferNotes: string[] = [];
    for (const parcel of character ? pass.handovers : []) {
      if (this.recorded.has(parcel.id)) continue;
      depositHandover(w, this.items.stashes, key, parcel);
      this.recorded.add(parcel.id);
      transferNotes.push(...parcel.notes);
    }
    pl.bank += character ? pass.refund : 0;
    if (pass.handovers.length) this.checkpoint(); // (recorded at once: the store hands them in again till then)
    // Characters pick up where they left off (any room: it's the same city); others at the hospital.
    // Jail Time: still inside, back in their cell; out while away, at the gate of the jail they were held at.
    const resume = fate?.release || fate?.jail || this.voyage.booked(key) ? null : resumeSpot(w, character?.last, this.code);
    const spawn = fate?.release ?? resume ?? this.spawnPoint(pl);
    const ped = makeAvatar(w, pl, spawn.x, spawn.y);
    // The starter kit is for a new arrival only: anyone with gear saved has had it, and what they did
    // with it since (stashed, sold, shot off) stands. Their guns come from that gear (items/gearGuns.ts arm).
    if (prof.gear === undefined) equipStart(ped);
    else arm(pl.gear, ped);
    if (resume) { ped.body.angle = resume.angle; resumeVehicle(w, pl, ped, resume, this.code); }
    w.players.set(pl.id, pl);
    if (fate?.jail) {
      const j = fate.jail, k = j.jail !== undefined && jailsIn(w).includes(j.jail) ? j.jail : nearestJail(w, j.at?.[0] ?? spawn.x, j.at?.[1] ?? spawn.y, j.days);
      if (k >= 0) {
        lockUp(w, pl, ped, k, pickCell(w, k, pl, j.cell), j.until);
        // Remand belongs to one room's calendar. Another room must not sell a second release.
        if (!j.remand) pl.jailed!.bail = bailFor(j) ?? undefined;
        else if (pl.hearing?.status === 'remand' && pl.hearing.id === j.remand) pl.jailed!.bail = pl.hearing.bail || undefined;
        // Where they're held now, on their card (the charge sheet names the jail; out of its gate).
        fate.fate = { jail: { ...j, jail: k, cell: pl.jailed!.cell, at: j.at ?? gateOf(w.city.interiors[k]) } };
      }
      else { this.strikeOff(pl); fate.fate = {}; } // nowhere in this town to keep them
    }
    if (fate?.jail || fate?.release) this.voyage.drop(key);
    else this.voyage.resume(pl);
    if (fate?.kept.escapes) {
      pl.felonies.escape = Math.max(pl.felonies.escape ?? 0, fate.kept.escapes);
      pl.crimes.escape = Math.max(pl.crimes.escape ?? 0, pl.felonies.escape);
      pursuit(pl, Date.now());
    }
    ensureOwned(w, pl);
    // Build the first district while joining, before the client starts sending
    // inputs and before the simulation clock runs. No elapsed game time, no
    // extra population pass for a second player or a room that resumes.
    if (!this.loop && !this.tickCount && w.players.size === 1) {
      const guard = (this.guard ??= new TickGuard(this.code, w));
      guard.run('Initial spatial index', () => w.rebuildHashes());
      guard.run('Initial dispatch', () => this.dispatch.update(0));
      guard.run('Initial population', () => {
        this.pop.update(0);
        w.rebuildHashes();
      });
    }
    const arrival=this.crossing.join(pl,conn);
    pl.send({ t: 'welcome', landscape: w.city.landscape, suburbanLayout: w.city.suburbanLayout ?? 2, id: pl.id, room: this.code, seed: w.seed, maxPlayers: RULES.maxPlayers, dpm: w.calendar.daysPerMonth, cd: w.calendarDay } satisfies S2C);
    pl.send({ t: 'settings', settings: w.settings } satisfies S2C);
    if(w.city.exits)pl.send({t:'routes',links:this.crossing.data.links} satisfies S2C);
    if(arrival){
      this.story.arriving(pl);
      if(arrival.radio!==undefined)pl.send({t:'radio',vid:arrival.id,station:arrival.radio} satisfies S2C);
    }
    this.voyage.sync(pl);
    this.warehouse.sync(pl);
    this.cultivation.sync(pl);
    if (this.recoveryNotice) w.notify('warn', this.recoveryNotice, pl);
    if (w.cheated) pl.send({ t: 'cheats' } satisfies S2C); // a game where cheats were used (systems/cheats.ts)
    // Owed from a reset (server/reset.ts): into the bank, and told why (saved to their browser below);
    // what happened while they were away (game/movingOut.ts).
    this.movingOut.deliver(pl, roomProf);
    if (roomProf?.refund || roomProf?.notes) {
      pl.bank += roomProf.refund ?? 0;
      for (const note of roomProf.notes ?? []) w.notify('money', note, pl);
      delete roomProf.refund; delete roomProf.notes;
    }
    for (const note of transferNotes) w.notify('money', note, pl);
    if (roomProf?.fishingDue) {
      w.earn(pl,roomProf.fishingDue);
      w.notify('money','Fishing share +$'+roomProf.fishingDue,pl);
      delete roomProf.fishingDue;
      this.checkpoint();
    }
    if (this.deals.claimDue(pl)) this.checkpoint();
    this.sendSave(pl);
    // Their rules as the server keeps them (the browser's copy may have lost them), and a served
    // sentence off their card.
    if (character) pl.send({ t: 'fate', id: character.id, rules: fate!.rules, fate: fate!.fate } satisfies S2C);
    this.advanceParole(pl, true);
    this.advanceCourt(pl);
    if (pl.hearing?.status === 'warrant') pursuit(pl, Date.now());
    if (fate?.release) w.notify('info', 'Time served. You\'re out.', pl);
    this.sendProfile(pl);
    this.sendOwners();
    this.items.send(pl, true);
    pl.send(this.rounds.modeMsg());
    if (this.pop.camps) pl.send(this.pop.camps.recovery.message());
    pl.send({ t: 'gates', open: this.vaults.open() } satisfies S2C);
    pl.send({ t: 'inside', list: JSON.parse(this.insideSig) } satisfies S2C); // who's doing time (systems/bail.ts)
    pl.send({ t: 'doors', open: this.doorways.open() } satisfies S2C);
    pl.send(w.fences.message());
    this.furniture.sendTo(pl);
    this.hedges.sendTo(pl);
    this.optics.sendTo(pl);
    this.placements.sendTo(pl);
    this.zoos.sendTo(pl);
    this.owned.sendTo(pl);
    this.jukeboxes.sendTo(pl);
    this.keno.sendTo(pl);
    this.arcade.sendTo(pl);
    this.races.sendTo(pl);
    sendFriends(pl);
    this.crews.joined(pl);
    if(!arrival)w.notify('info', `${name} joined`);
    this.start();
    return pl;
  }

  /** New players meet at the hospital nearest the city center; owners start at home. */
  private spawnPoint(pl: Player): { x: number; y: number } {
    const w = this.world;
    const home = pl.owned.map((id) => w.city.properties[id]).find((p) => p.verb === 'home');
    if (home) return home;
    const bought = this.housing?.homesOf(pl.ownerKey)[0];
    if (bought) return homeDoor(w, bought);
    const hospitals = w.city.services.filter((s) => s.verb === 'hospital');
    // The middle of the city: of the map's square part (a wider map's east is country: worldSpec.ts).
    const c = MAP_H / 2;
    hospitals.sort((a, b) => Math.hypot(a.x - c, a.y - c) - Math.hypot(b.x - c, b.y - c));
    return hospitals[0] ?? this.anyRoad(c);
  }

  /** A universe with no hospital: the road junction nearest the middle of the map. */
  private anyRoad(c: number): { x: number; y: number } {
    const n = this.world.map.nearestNode(c, c);
    return { x: n.x, y: n.y };
  }

  leave(pl: Player): void | Promise<void> {
    const w = this.world;
    this.optics.leave(pl);
    this.rinks.hockey.leave(pl);
    this.cultivation.leave(pl);
    this.fishing.leave(pl);
    this.commercial.leave(pl);
    endLesson(w, pl, true);
    this.tables.leave(pl); // cashed out first, so it's saved
    this.barGames.leave(pl);
    this.arcade.leave(pl);
    cancelOrder(w, pl); // a phone order still on its way: refunded, so it's saved
    // Leaving while down is WASTED, so leaving never saves what a death costs (systems/revive.ts);
    // dead under One Life, they're gone for good, as if they'd waited for the respawn (server/fate.ts).
    const body = w.peds.get(pl.pid);
    if (pl.down && body) wasted(w, pl, body);
    if (pl.mode === Mode.Dead) this.endLife(pl);
    if (pl.gone || pl.jailed || body?.dead || !w.vehicles.get(body?.vehicle ?? 0)?.voyageDock) this.voyage.drop(pl.ownerKey);
    this.creditConduct(pl, true);
    this.storeProfile(pl);
    // In a hosted room keep the character leased until their balance and the world
    // it bought things in have committed together. Retain the write on failure.
    const left = pl.character && this.dirty.get(pl.character.id);
    let committed: Promise<void> | undefined;
    if (left && (this.payments.busy(pl) || (this.storage.indexesSave && !pl.gone))) {
      committed = new Promise(resolve => this.departures.set(left, resolve));
      this.checkpoint();
    } else if (left) { this.dirty.delete(left.id); this.storage.character(left); }
    this.saveSoon();
    this.items.forget(pl);
    this.missions.drop(pl);
    this.story.drop(pl);
    this.crews.gone(pl);
    const p = w.peds.get(pl.pid);
    if (p) {
      if (p.vehicle) unseatPed(w, p, false);
      w.peds.delete(p.id);
    }
    const car = pl.garageCar ? w.vehicles.get(pl.garageCar) : undefined;
    if (car && !car.seats.some((s) => s)) removeVehicle(w, car, true);
    w.players.delete(pl.id);
    // Checked out: everything they held here goes now (server/checkOut.ts), the profile just saved too.
    if (pl.gone) this.clearStartedOver([pl.ownerKey]);
    this.crews.sendAll();
    if (!pl.gone) w.notify('info', `${pl.name} left`);
    // The last one out: saved now, as the room stops ticking (no autosave to come).
    if (!w.players.size) {
      this.emptySince = Date.now();
      void this.persist().catch((err) => console.error(`[room ${this.code}] final save failed:`, err));
      this.stop(); // the lobby keeps this room and retries persistence before closing it
    }
    else this.saveSoon();
    return committed;
  }

  onMessage(pl: Player, msg: C2S): void {
    if(msg.t==='cross'){void this.crossing.accept(pl,msg.side);return;}
    const ride=this.world.vehicles.get(this.world.peds.get(pl.pid)?.vehicle??0);
    if(ride?.crossing)return;
    switch (msg.t) {
      case 'ome':
        void this.payments.app(this.world, this.code, this.storage, pl, msg, () => this.checkpoint())
          .catch(err => console.warn('[O-Me] response failed', err));
        break;
      case 'pay':
        void this.payments.send(this.world, this.storage, pl, msg, () => this.checkpoint())
          .catch(err => console.error('[payment] delivery failed', err));
        break;
      case 'in':
        if(ride?.awaitingDriver && ride.seats[0]===pl.pid)ride.awaitingDriver=false;
        enqueueInputs(pl, msg.i);
        break;
      case 'optic':
        if (this.optics.handle(pl, msg)) { this.items.send(pl); this.sendSave(pl); this.checkpoint(); }
        break;
      case 'item': this.items.handle(pl, msg); break;
      case 'grow': this.grow.handle(pl, msg); break;
      case 'place': {
        const err = this.placements.handle(pl, msg);
        if (err) pl.send({ t: 'msg', kind: 'warn', text: err } satisfies S2C);
        break;
      }
      case 'zoo': {
        const err = this.zoos.handle(pl, msg);
        if (err) pl.send({ t: 'msg', kind: 'warn', text: err } satisfies S2C);
        else this.saveSoon();
        break;
      }
      case 'buy': {
        if (msg.kind === 'parole') {
          this.checkIn(pl, msg.id, msg.place);
          break;
        }
        if (msg.kind === 'trial' || msg.kind === 'plead') {
          this.appear(pl, msg.kind, msg.id, msg.place);
          break;
        }
        if (msg.kind === 'fine') {
          const result = payFine(this.world, pl, msg.id, msg.place);
          if ('error' in result) this.world.notify('warn', result.error, pl);
          else {
            if (result.changed) this.checkpoint();
            this.sendSave(pl);
            this.sendProfile(pl);
            this.world.notify(result.changed ? 'money' : 'info', result.receipt, pl);
          }
          break;
        }
        if (msg.kind === 'market') {
          const error = this.squareMarkets.buy(pl, msg.place, msg.id);
          if (error) pl.send({ t: 'msg', kind: 'warn', text: error } satisfies S2C);
          else { this.items.gave(pl); this.sendProfile(pl); }
          break;
        }
        const items = msg.kind === 'item' || msg.kind === 'goods' || msg.kind === 'fence';
        const err = msg.kind === 'lapdance' ? this.lapDances.buy(pl, Number(msg.place))
          : msg.kind === 'race' ? this.races.buy(pl, String(msg.id), Number(msg.place))
          : (items ? this.items : this.econ).buy(pl, msg.kind, String(msg.id), Number(msg.place));
        if (err) pl.send({ t: 'msg', kind: 'warn', text: err } satisfies S2C);
        else this.sendProfile(pl);
        break;
      }
      case 'chat': {
        const text = String(msg.text ?? '').replace(/[\u0000-\u001f]/g, '').slice(0, 160).trim();
        if (text === '/tow') {
          for (const text of [towStatus(this.world),towStatus(this.world,true),towStatus(this.world,true,true)]) pl.send({ t: 'msg', kind: 'chat', text } satisfies S2C);
          break;
        }
        const traffic = process.env.GRIDLOCK_DEV && /^\/traffic(?:\s+(\d+))?$/.exec(text);
        if (traffic) {
          const w = this.world, observer = w.peds.get(pl.pid);
          let id = Number(traffic[1]);
          if (!id && observer) {
            const pos = w.pedPos(observer);
            let nearest = 45;
            w.vehiclesNear(pos.x, pos.y, nearest, v => {
              const distance = Math.hypot(pos.x - v.body.x, pos.y - v.body.y);
              if (distance < nearest && w.peds.get(v.seats[0])?.ai) { nearest = distance; id = v.id; }
            });
          }
          const vehicle = w.vehicles.get(id);
          const ai = vehicle && w.peds.get(vehicle.seats[0])?.ai, d = ai?.drive;
          let status = vehicle ? `#${id} ${vehicle.spec.name}: ${ai?.task ?? 'no NPC driver'}` : 'No matching NPC vehicle.';
          if (d?.sampledAt !== undefined && w.time - d.sampledAt < 0.2) {
            const seconds = d.stoppedSince === undefined ? 0 : Math.floor(w.time - d.stoppedSince);
            status += ` · ${d.why}, stopped ${seconds}s, blocker ${d.blocker ? '#' + d.blocker : 'none'}`;
            if (d.lastPass) status += ` · last junction pass rejected ${Math.floor(w.time - d.lastPass.at)}s ago: ${d.lastPass.reason}`;
          }
          const last = d?.lastTrafficStop;
          if (last && (d?.stoppedSince === undefined || w.time-(d.sampledAt ?? 0) >= 0.2)) {
            status += ` · last stop: ${last.reason}, ${Math.floor(last.duration)}s, blocker ${last.blocker ? '#' + last.blocker : 'none'}`;
          }
          // Inspect the head of a stopped line of traffic from any of its followers.
          const seen = new Set([id]);
          let lead = d;
          while (lead?.sampledAt !== undefined && w.time-lead.sampledAt < 0.2 &&
                 lead.blocker && !seen.has(lead.blocker) && seen.size < 12) {
            const car = w.vehicles.get(lead.blocker);
            if (!car) break;
            seen.add(car.id);
            const driver = w.peds.get(car.seats[0]);
            lead = driver?.ai?.drive;
            const reason = lead?.sampledAt !== undefined && w.time-lead.sampledAt < 0.2 ? lead.why :
              driver?.ai?.task ?? (driver ? 'player driving' : 'unoccupied');
            status += ` → #${car.id} ${car.spec.name}: ${reason}`;
          }
          for (const line of [status, towStatus(w), towStatus(w,true), towStatus(w,true,true)]) pl.send({ t: 'msg', kind: 'chat', text: line } satisfies S2C);
          break;
        }
        // Dev only (npm run dev sets GRIDLOCK_DEV): "/tp x y" puts you (and your vehicle) there.
        const tp = process.env.GRIDLOCK_DEV ? /^\/tp\s+(-?[\d.]+)\s+(-?[\d.]+)$/.exec(text) : null;
        if (tp) { devTeleport(this.world, pl, Number(tp[1]), Number(tp[2])); break; }
        // Dev only: "/cash n" sets your cash (testing the tables and shops).
        const cash = process.env.GRIDLOCK_DEV ? /^\/cash\s+(\d+)$/.exec(text) : null;
        if (cash) { pl.cash = Math.min(10_000_000, Number(cash[1])); break; }
        // Dev only: "/skill pool 500" sets your XP at pool or darts (trying the levels).
        const skill = process.env.GRIDLOCK_DEV ? /^\/skill\s+(pool|darts)\s+(\d+)$/.exec(text) : null;
        if (skill) { pl.skills[skill[1]] = Math.min(100_000, Number(skill[2])); break; }
        // Dev only: "/job id" starts that job (packs' missions) from where you are.
        const job = process.env.GRIDLOCK_DEV ? /^\/job\s+(\w+)$/.exec(text) : null;
        if (job) { const err = this.missions.devJob(pl, job[1]); if (err) pl.send({ t: 'msg', kind: 'info', text: err } satisfies S2C); break; }
        // Dev only: "/story id [step]" starts that story mission from where you are (at that step).
        const story = process.env.GRIDLOCK_DEV ? /^\/story\s+([\w.]+)(?:\s+(\d+))?$/.exec(text) : null;
        if (story) { const err = this.story.devStart(pl, story[1], Number(story[2] ?? 0)); if (err) pl.send({ t: 'msg', kind: 'info', text: err } satisfies S2C); break; }
        // Dev only: "/wreck" destroys the vehicle nearest you (trying insurance claims).
        if (process.env.GRIDLOCK_DEV && text === '/wreck') { devWreck(this.world, pl); break; }
        // Dev only: "/down" puts you down, "/down npc" the nearest resident beside you, badly hurt
        // (watching the paramedics and their gurney: game/ai/gurney.ts).
        if (process.env.GRIDLOCK_DEV && (text === '/down' || text === '/down npc')) { devDown(this.world, pl, text !== '/down'); break; }
        // Dev only: "/evict lot" turns out who lives there (to a camp, or out of town); "/layoff lot"
        // lays off who works there (game/homelessness.ts), so losing a home can be seen in play.
        const evict = process.env.GRIDLOCK_DEV ? /^\/(evict|layoff)\s+(\d+)$/.exec(text) : null;
        if (evict) {
          const h = this.homelessness, lot = Number(evict[2]);
          pl.send({ t: 'msg', kind: 'info', text: !h ? 'No camps here.' : evict[1] === 'evict' ? h.devEvict(lot) : h.devLayoff(lot) } satisfies S2C);
          break;
        }
        if (text) this.world.broadcast({ t: 'msg', kind: 'chat', text: `${pl.name}: ${text}` } satisfies S2C);
        break;
      }
      case 'chapters': this.story.chapters(pl, msg.op, msg.id); break;
      case 'storyAck': this.story.ack(pl, Number(msg.id)); break;
      case 'job': {
        const err = this.missions.answer(pl, Number(msg.booth));
        if (err) pl.send({ t: 'msg', kind: 'warn', text: err } satisfies S2C);
        break;
      }
      case 'call':
        if (RULES.cellPhone && pl.cell.ringing) {
          this.cell.answer(pl, !!msg.accept);
          this.sendSave(pl);
        }
        break;
      case 'mapStats': {
        const now = Date.now();
        if (now - (this.mapRequest.get(pl) ?? 0) < 500) break;
        this.mapRequest.set(pl, now);
        pl.send(mapStats(this.world.city, this.census, now) satisfies S2C);
        break;
      }
      case 'inspect': {
        const kind = msg.kind ?? 'entity';
        const observer = this.world.peds.get(pl.pid);
        const info = kind === 'building' && observer
          ? inspectBuilding(this.world, this.census, msg.id, observer, property => {
              const key = this.econ.owners.get(property);
              return key ? this.ownerName(key) : undefined;
            }, key => this.ownerName(key))
          : kind === 'entity' && pl.sent.has(msg.id) ? inspectEntity(this.world, this.census, msg.id, pl.ownerKey) : null;
        pl.send({ t: 'inspect', kind, id: msg.id, info } satisfies S2C);
        break;
      }
      case 'cheat': {
        // Dialed on the keypad (systems/cheats.ts): the handset shows the number and what came of it.
        const number = String(msg.number ?? '').replace(/[^\d-]/g, '').slice(0, 20);
        if (number && RULES.cellPhone) pl.send({ t: 'call', gang: number, state: 'end', text: dial(this.world, pl, number) } satisfies S2C);
        break;
      }
      case 'console': { // The ` console (systems/console.ts): what it prints back (and what Tab completes).
        const c = { w: this.world, pl, host: msg.host === true };
        pl.send({ t: 'console', lines: runConsole(c, String(msg.line ?? '').slice(0, 200)), ...(msg.words ? { words: consoleWords(c) } : {}) } satisfies S2C);
        break;
      }
      case 'ask': case 'reach': case 'journal':
        if (this.conversations.handle(pl, msg)) {
          if (msg.t === 'ask' && msg.topic === 'Offer') this.checkpoint();
          else this.saveSoon();
        }
        break;
      case 'talk': {
        const err = faceTalk(this.world, this.missions, pl, Number(msg.ped), (o, says, available) => {
          this.conversations.begin(pl, o, says, available);
          this.saveSoon();
        });
        if (err) pl.send({ t: 'msg', kind: 'info', text: err } satisfies S2C);
        break;
      }
      case 'callcar': {
        const model = Number(msg.model);
        callCar(this.world, pl, Number.isInteger(model) && model >= 0 ? model : undefined);
        break;
      }
      case 'cover': {
        // The phone's Insurance app (systems/insurance.ts): buy cover for a car, or make a claim.
        const op = msg.op === 'buy' || msg.op === 'claim' ? msg.op : null;
        if (op && RULES.cellPhone) pl.send({ t: 'msg', kind: 'info', text: coverOp(this.world, pl, op, Number(msg.n) | 0) } satisfies S2C);
        break;
      }
      case 'orderHomes':
        if (RULES.cellPhone) pl.send({ t: 'orderHomes', homes: orderHomes(this.world, pl, this.housing) } satisfies S2C);
        break;
      case 'order': {
        const err = RULES.cellPhone && typeof msg.item === 'string'
          ? orderRover(this.world, pl, msg.item, msg.home, this.housing, msg.counter) : 'Delivery unavailable.';
        if (err) {
          pl.send({ t: 'orderError', reason: err } satisfies S2C);
          pl.send({ t: 'msg', kind: 'info', text: err } satisfies S2C);
        }
        break;
      }
      case 'giveUp': giveUp(this.world, pl); break; // down: WASTED now (systems/revive.ts)
      case 'bail': this.bail(pl, Number(msg.who), msg.bond === true, typeof msg.place === 'number' ? msg.place : undefined); break;
      case 'breakout': {
        if (pl.hearing?.status === 'remand') this.advanceCourt(pl);
        const now = Date.now(), result = breakout(this.world, pl, msg, now);
        if (result) this.disqualify(pl, 'Breakout attempt');
        const kept = pl.hard?.kept;
        if (!result || !kept?.jail || !pl.character || !pl.jailed) break;
        if (result === 'escaped') {
          if (pl.hearing?.status === 'remand') pl.hearing = { ...pl.hearing, status: 'escaped', open: false };
          const escapes = (pl.felonies.escape ?? 0) + 1;
          pl.felonies.escape = escapes;
          pl.crimes.escape = (pl.crimes.escape ?? 0) + 1;
          this.keepFate(pl, { ...kept, jail: undefined, escapes, pursuitUntil: now + 60000 });
          this.release(pl, 'You broke out. Prison escape added to your record. Three stars for at least one minute.');
          pursuit(pl, now);
          this.sendProfile(pl);
          this.checkpoint();
        } else {
          const jail = { ...kept.jail, jail: pl.jailed.jail, cell: pl.jailed.cell, breakout: result };
          this.keepFate(pl, { ...kept, jail });
          pl.send({ t: 'fate', id: pl.character.id, rules: pl.hard?.rules, fate: { jail } } satisfies S2C);
        }
        break;
      }
      case 'checkOut': {
        // Done for good (server/checkOut.ts): their browser deletes the card, and they're out.
        if (this.payments.busy(pl)) { this.world.notify('warn', 'Wait for your payment to finish saving.', pl); break; }
        const out = checkOut(pl);
        if (typeof out === 'string') { this.world.notify('warn', out, pl); break; }
        this.keepFate(pl, out.keep);
        this.storage.startedOver(pl.character!.id, pl.gone!);
        this.startOvers[pl.character!.id] = pl.gone!;
        pl.send({ t: 'fate', id: pl.character!.id, rules: pl.hard?.rules, fate: { gone: { at: pl.gone! } } } satisfies S2C);
        this.world.notify('info', `${pl.name} checked out.`);
        pl.close?.();
        break;
      }
      case 'sit': {
        const err = toggleSit(this.world, pl);
        if (err) pl.send({ t: 'msg', kind: 'info', text: err } satisfies S2C);
        break;
      }
      case 'rain': {
        const err = makeItRain(this.world, pl, Number(msg.ped));
        if (err) pl.send({ t: 'msg', kind: 'info', text: err } satisfies S2C);
        break;
      }
      case 'flight': handleFlight(this.world,pl,msg); break;
      case 'hangar':
        if (!this.payments.busy(pl)) handleHangar(this.world,pl,msg);
        else this.world.notify('warn','Wait for your payment to finish saving.',pl);
        break;
      case 'fleet': this.commercial.handle(pl,msg); break;
      case 'ship': this.voyage.crew(pl, msg); break;
      case 'voyage': this.voyage.handle(pl, msg); break;
      case 'warehouse': this.warehouse.handle(pl, msg); break;
      case 'field': this.cultivation.handle(pl, msg); break;
      case 'fish': this.fishing.handle(pl,msg); break;
      case 'rink': this.rinks.handle(pl, msg); break;
      case 'table': {
        if (msg.op === 'meet') meetFriend(this.world, pl, Number(msg.table));
        else if (this.jukeboxes.wants(msg)) this.jukeboxes.handle(pl, msg);
        else if (this.keno.wants(msg)) this.keno.handle(pl, msg);
        else if (this.arcade.wants(msg)) this.arcade.handle(pl, msg);
        else if (this.barGames.wants(pl, msg)) this.barGames.handle(pl, msg);
        else this.tables.handle(pl, msg);
        break;
      }
      case 'dial': {
        if (!RULES.cellPhone) break;
        // A friend with a card game (systems/cardInvites.ts).
        if (String(msg.gang).startsWith('friend:')) { dialFriend(this.world, pl, String(msg.gang).slice(7)); break; }
        // A dancer who gave you her number (systems/dancerNumbers.ts).
        if (String(msg.gang).startsWith('dancer:')) { dialDancer(this.world, this.census, pl, String(msg.gang)); break; }
        const err = this.cell.dial(pl, String(msg.gang));
        if (err) pl.send({ t: 'msg', kind: 'warn', text: err } satisfies S2C);
        break;
      }
      case 'crew':
        if (['invite', 'accept', 'decline', 'leave'].includes(msg.op)) this.crews.handle(pl, msg.op, Number(msg.id));
        break;
      case 'ping':
        pl.send({ t: 'pong', ts: msg.ts, st: Math.round(this.world.time * 1000) } satisfies S2C);
        if (msg.net) this.noteNet(pl, msg.net);
        break;
      case 'radio': {
        // Driver or passenger: it's the car's radio, so everybody riding in it hears the change.
        const w = this.world, vid = w.peds.get(pl.pid)?.vehicle ?? 0, v = w.vehicles.get(vid);
        const station = Number(msg.station);
        // -1 off, a station, or RADIO.length: the phone's music (each rider's own; client/audio/radio.ts).
        if (!v || !Number.isInteger(station) || station < -1 || station > RADIO.length) break;
        // A player's station for getting in (their setting) only tunes a car nobody's tuned yet;
        // otherwise they're put back on the car's.
        if (msg.unlessTuned && v.radio !== undefined) { pl.send({ t: 'radio', vid, station: v.radio } satisfies S2C); break; }
        v.radio = station;
        for (const o of w.players.values()) {
          if (o !== pl && w.peds.get(o.pid)?.vehicle === vid) o.send({ t: 'radio', vid, station } satisfies S2C);
        }
        break;
      }
      case 'sellow': {
        // The property app (game/sellow.ts): the list, or buying/selling a listing in the app.
        // Between players (game/sellowDeals.ts): listing yours, offers. Renting homes (game/rentals.ts).
        const market = this.market, key = String(msg.key ?? '');
        const err = msg.op === 'buy' || msg.op === 'sell' ? sellowAct(market, pl, msg.op, key)
          : DEAL_OPS.includes(msg.op) ? this.deals.act(pl, msg.op as DealOp, key, msg.amount, msg.id, msg.terms)
          : RENT_OPS.includes(msg.op) ? (key.startsWith('home:') && this.rentals ? this.rentals.act(pl, msg.op as RentOp, Number(key.slice(5)), msg.amount, msg.rentQuote) : 'Only homes are rented.') : null;
        // Failed, the list is fresh again (someone may have bought it first); bought, it opens on yours.
        if (err) { pl.send({ t: 'msg', kind: 'warn', text: err } satisfies S2C); this.sendSellow(pl); break; }
        if (msg.op === 'buy' || msg.op === 'sell') { this.sendProfile(pl); this.sendSave(pl); this.checkpoint(); }
        this.sendSellow(pl, msg.op === 'buy' ? boughtKey(market, pl, key) : undefined);
        break;
      }
      case 'waypoint': {
        // Your map waypoint, shared with whoever rides with you (sent in the player list).
        const at = msg.at;
        // Only an explicit clear should remove a rider's last valid destination.
        if (at === null) pl.waypoint = null;
        else if (Array.isArray(at) && at.length === 2 && Number.isFinite(at[0]) && Number.isFinite(at[1]) && onMap(at[0], at[1])) {
          pl.waypoint = [Math.round(at[0]), Math.round(at[1])];
        }
        break;
      }
      case 'settings': {
        // Only the host's reach here (server lobby.ts); everyone is told, and it's kept with the save.
        const w = this.world, next = cleanSettings(msg.settings, w.settings);
        // The map is built before admission. Never change its geometry mid-session.
        next.landscape = w.settings.landscape;
        const date = next.daysPerMonth !== w.settings.daysPerMonth ? dateOf(w.calendarDay, 0, w.calendar) : null;
        w.settings = next;
        w.city.region = next.region;
        if (date) w.calendarShift = calendarDayOf(date.year, date.month, date.day, w.calendar) - w.gameDay;
        w.broadcast({ t: 'settings', settings: next, cd: w.calendarDay } satisfies S2C);
        this.saveSoon();
        break;
      }
    }
  }

  private sendProfile(pl: Player): void {
    pl.send({ t: 'profile', p: { parole: supervisionView(pl.hard?.kept?.parole, this.code), conduct: pl.hard?.kept?.jail?.conduct,
      hearing: publicCase(pl.hearing), fines: pl.fines, garage: pl.garage, tack: pl.tackRoom ?? [], groom: !!pl.groomKit, owned: pl.owned, build: this.placements.rooms(pl), felonies: pl.felonies, crimes: pl.crimes, cover: pl.cover, ...this.business.profileOf(pl), places: this.placesOf(pl) } } satisfies S2C);
  }

  /** A player's phone-bought homes and firms, pinned on their maps (Profile.places). */
  private placesOf(pl: Player): NonNullable<Profile['places']> {
    const homes = (this.housing?.homesOf(pl.ownerKey) ?? []).map((h): [number, number, 'home', string] => {
      const d = homeDoor(this.world, h);
      return [Math.round(d.x), Math.round(d.y), 'home', `${h.tenant ? 'Your rented home' : 'Your home'} · ${ZONES[this.world.city.lots[h.lot].zone]?.name ?? ''}`];
    });
    return [...homes, ...this.firms.doors(pl).map(([x, y, name]): [number, number, 'firm', string] => [x, y, 'firm', name])];
  }

  private ownerName(key: string): string {
    return [...this.world.players.values()].find(p => p.ownerKey === key)?.name ?? this.profiles[key]?.name ??
      (key.startsWith('character:') ? 'Player-owned' : key.replace(/^guest:/, ''));
  }

  /** Where the property app's listings come from (game/sellow.ts). */
  private get market(): Market {
    return { housing: this.housing, firms: this.firms, owners: this.econ.owners, owned: this.owned, zoos: this.zoos, ownerName: (k) => this.ownerName(k),
      estimates: this.estimates, items: (lot) => this.placements.countOn(lot), deals: this.deals,
      buyProperty: (pl, id) => this.econ.buyProperty(pl, id),
      moveProperty: (id, to) => {
        const from = this.econ.owners.get(id);
        this.econ.owners.set(id, to);
        for (const p of this.world.players.values()) {
          if (p.ownerKey === from) p.owned = p.owned.filter((x) => x !== id);
          if (p.ownerKey === to && !p.owned.includes(id)) p.owned.push(id);
        }
        const pr = this.world.city.properties[id];
        if (from && from !== to) {
          vacateOrders(this.world, from, 'p' + id);
          this.movingOut.vacate(from, `${from}|p${id}`, pr.lot, pr.name);
        }
        this.econ.onChange();
      } };
  }

  private sendSellow(pl: Player, open?: string): void {
    pl.send({ t: 'sellow', list: sellowList(this.world, this.market, pl), trends: this.estimates.trends(), ...(open ? { open } : {}) } satisfies S2C);
  }

  private sendOwners(): void {
    this.world.broadcast({ t: 'owners', list: this.econ.ownerList(key => this.ownerName(key)) } satisfies S2C);
  }

  /** Characters started over since this game last cleared up after them (server/startOver.ts): what
   *  they held here goes. */
  private clearStartedOver(keys: Iterable<string>): void {
    let any = false;
    for (const key of keys) {
      const at = key.startsWith('character:') ? this.startOvers[key.slice('character:'.length)] ?? 0 : 0;
      if (at <= (this.profiles[key]?.reset ?? 0)) continue;
      this.optics.reset(key);
      this.voyage.reset(key);
      this.cultivation.reset(key);
      this.grow.reset(key);
      clearHoldings({ world: this.world, census: this.census, profiles: this.profiles, econ: this.econ, business: this.business, housing: this.housing,
        rentals: this.rentals, firms: this.firms, zoos: this.zoos, owned: this.owned, deals: this.deals, crews: this.crews, placements: this.placements,
        items: this.items, movingOut: this.movingOut }, key, at);
      any = true;
    }
    if (any) { this.sendOwners(); this.saveSoon(); }
  }

  private storeProfile(pl: Player, notify = true): void {
    const reset = this.profiles[pl.ownerKey]?.reset;
    this.profiles[pl.ownerKey] = { ...(reset ? { reset } : {}), name: pl.name, hearing: pl.hearing, fines: pl.fines, cash: this.savedCash(pl), bank: this.payments.savedBank(pl), garage: pl.garage, owned: pl.owned, felonies: pl.felonies, crimes: pl.crimes, deaths: pl.deaths, xp: pl.xp, skills: pl.skills, respect: pl.respect, met: [...pl.met], journal: pl.journal, fishing: pl.fishing, fleet: pl.fleet, gear: saveGear(pl.jailed?.custody ?? pl.gear), cover: pl.cover,
      tack: [...(pl.tackRoom ?? [])], ...(pl.groomKit ? { groom: true } : {}), ...(pl.robots ? { robots: { ...pl.robots } } : {}), ...(pl.mods ? { mods: pl.mods.map((e) => ({ ...e })) } : {}) };
    this.sendSave(pl, notify);
  }

  /** Include money temporarily held at a table. */
  private savedCash(pl: Player): number {
    return pl.cash + this.tables.refund(pl);
  }

  private disqualify(pl: Player, reason: NonNullable<Conduct['denied']>): void {
    const kept = pl.hard?.kept, jail = kept?.jail;
    if (!pl.jailed || !jail?.conduct || jail.conduct.denied) return;
    this.keepFate(pl, { ...kept, jail: { ...jail, conduct: { ...jail.conduct, denied: reason } } });
    this.world.notify('warn', reason + '. Early release unavailable for this term.', pl);
    this.sendProfile(pl);
  }

  // The anchor belongs only to this connection. Persist the accumulated seconds,
  // never a room uptime that might be replayed after a restart.
  private creditConduct(pl: Player, flush = false): void {
    const kept = pl.hard?.kept, jail = kept?.jail, c = jail?.conduct;
    if (!pl.jailed || !jail || !c || c.denied || pl.conductAt === undefined) return;
    const elapsed = this.world.time - pl.conductAt;
    if (elapsed <= 0 || (!flush && elapsed < 30 && c.served + elapsed < c.required)) return;
    pl.conductAt = this.world.time;
    const served = c.served + elapsed;
    if (c.served >= c.required) return;
    this.keepFate(pl, { ...kept, jail: { ...jail, conduct: { ...c, served } } });
    if (!flush) this.sendProfile(pl);
  }

  private considerRelease(pl: Player): void {
    const w = this.world, kept = pl.hard?.kept, jail = kept?.jail, c = jail?.conduct;
    if (!pl.jailed || !jail?.final || !c || c.denied || c.served < c.required || pl.mode !== Mode.Foot ||
        pl.down || pl.gone || kept?.parole || jail.until <= Date.now()) return;
    if (contraband(pl)) return this.disqualify(pl, 'Contraband');
    const next = appointment(w, jail.until);
    if (!next) return;
    const parole = { room: this.code, until: jail.until, sentence: jail, visits: 0, next };
    // Swap the sentence for supervision in one fate write. release() hands back the desk gear.
    this.keepFate(pl, { ...kept, jail: undefined, parole });
    this.release(pl, 'Good behavior earned early release. ' + paroleNotice(parole) + ' at ' + next.court + '.');
    this.sendProfile(pl);
    this.checkpoint();
  }

  private returnToCustody(pl: Player, reason: string): boolean {
    const w = this.world, kept = pl.hard?.kept, parole = kept?.parole, p = w.peds.get(pl.pid);
    if (!parole || !pl.character || !p || p.dead || pl.down || pl.mode >= Mode.Dead || pl.jailed) return false;
    const old = parole.sentence;
    const k = nearestJail(w, p.body.x, p.body.y, old.days);
    if (k < 0) return false;
    const jail = { ...old, jail: k, cell: pickCell(w, k, pl), at: gateOf(w.city.interiors[k]),
      conduct: { served: old.conduct?.served ?? 0, required: old.conduct?.required ?? 0, denied: 'Parole revoked' as const } };
    this.keepFate(pl, { ...kept, jail, parole: undefined });
    this.tables.leave(pl);
    this.barGames.leave(pl);
    this.arcade.leave(pl);
    lockUp(w, pl, p, k, jail.cell, jail.until);
    pl.mode = Mode.Foot;
    this.items.send(pl, true);
    pl.send({ t: 'fate', id: pl.character.id, rules: pl.hard?.rules, fate: { jail } } satisfies S2C);
    w.notify('warn', reason + ' Parole revoked. ' + outLine(jail.until), pl);
    this.courtChanged(pl);
    return true;
  }

  private advanceParole(pl: Player, joining = false): void {
    const kept = pl.hard?.kept, parole = kept?.parole, w = this.world;
    if (!parole) return;
    if (parole.until <= Date.now()) {
      this.keepFate(pl, { ...kept, parole: undefined });
      w.notify('info', 'Sentence complete. You are off parole.', pl);
      this.courtChanged(pl);
      return;
    }
    if (parole.arrested) {
      this.returnToCustody(pl, 'Arrested on parole.');
      return;
    }
    const a = parole.next;
    if (!a || parole.room !== this.code) return;
    // A restored map may no longer have the assigned counter. Never issue a
    // violation for a visit that is impossible in this version of the town.
    if (joining) {
      const court = courthouse(w);
      if (!court || court.id !== a.place || court.name !== a.court) {
        const next = appointment(w, parole.until);
        this.keepFate(pl, { ...kept, parole: { ...parole, next } });
        w.notify('info', next ? 'Check-in moved to ' + next.court + '.' : 'No further check-ins required.', pl);
        this.courtChanged(pl);
        return;
      }
    }
    const phase = windowAt(w, a);
    if (phase === 'late') {
      this.returnToCustody(pl, 'Missed check-in.');
      return;
    }
    const open = phase === 'open', date = hearingDate(w, a.day);
    if (open !== a.open || date !== a.date) {
      this.keepFate(pl, { ...kept, parole: { ...parole, next: { ...a, open, date } } });
      if (open) w.notify('warn', 'Check in at ' + a.court + ' before 5 PM today.', pl);
      this.courtChanged(pl);
    }
  }

  private checkIn(pl: Player, id: string, place: number): void {
    this.advanceParole(pl);
    const w = this.world, kept = pl.hard?.kept, parole = kept?.parole, a = parole?.next;
    if (!parole || parole.room !== this.code || !a?.open || a.id !== id || a.place !== place)
      return w.notify('warn', 'No matching parole appointment is open.', pl);
    const error = clerkError(w, pl, place);
    if (error) return w.notify('warn', error, pl);
    const next = appointment(w, parole.until, true);
    const updated = { ...parole, next, visits: parole.visits + 1 };
    this.keepFate(pl, { ...kept, parole: updated });
    w.notify('info', 'Checked in. ' + paroleNotice(updated), pl);
    this.courtChanged(pl);
  }

  private courtChanged(pl: Player): void {
    this.sendProfile(pl);
    this.sendSave(pl);
    this.checkpoint();
  }

  private advanceCourt(pl: Player): void {
    const c = pl.hearing, w = this.world;
    if (!c || !pendingHearing(c)) return;
    if (c.status === 'remand' && (!pl.jailed || pl.hard?.kept?.jail?.remand !== c.id || pl.jailed.until <= Date.now())) {
      pl.hearing = { ...c, open: false, status: 'served' };
      this.courtChanged(pl);
      return;
    }
    const phase = windowAt(w, c);
    if (phase === 'late') {
      if (c.status === 'remand') {
        this.decide(pl, c, 'trial');
        return;
      }
      pl.hearing = { ...c, open: false, status: 'warrant', payer: undefined };
      pursuit(pl, Date.now());
      w.notify('warn', 'Court missed. Bail forfeited. Bench warrant until arrest.', pl);
      this.courtChanged(pl);
      return;
    }
    const open = phase === 'open', date = hearingDate(w, c.day);
    if (open !== c.open || date !== c.date) {
      pl.hearing = { ...c, open, date };
      if (open) w.notify('warn', 'Court today before 5 PM. ' + (c.status === 'remand' ? 'Use your charge sheet.' : 'Visit ' + c.court + '.'), pl);
      this.courtChanged(pl);
    }
  }

  private appear(pl: Player, kind: 'plead' | 'trial', id: string, place: number): void {
    this.advanceCourt(pl);
    const c = pl.hearing, w = this.world;
    if (!c || c.id !== id || !pendingHearing(c) || !c.open || (pl.jailed && c.status !== 'remand'))
      return w.notify('warn', 'No matching hearing in session.', pl);
    if (c.status === 'released') {
      const error = clerkError(w, pl, place);
      if (error || place !== c.place) return w.notify('warn', error ?? 'Visit ' + c.court, pl);
    } else if (place !== -1 || !pl.jailed || pl.mode !== Mode.Foot) return;
    this.decide(pl, c, kind);
  }

  private decide(pl: Player, c: CourtCase, kind: 'plead' | 'trial'): void {
    const w = this.world, p = w.peds.get(pl.pid);
    if (!p || !pl.hard || !pl.character || c !== pl.hearing || !pendingHearing(c)) return;
    const status = kind === 'plead' ? 'pleaded' : convicted(c) ? 'convicted' : 'acquitted';
    const days = status === 'pleaded' ? pleaDays(c.days) : status === 'convicted' ? c.days : 0;
    const until = pl.jailed ? pl.jailed.until - (c.days - days) * GAME_DAY_MS : Date.now() + days * GAME_DAY_MS;
    const k = nearestJail(w, p.body.x, p.body.y, days);
    const line = status === 'acquitted' ? 'Acquitted.' : (status === 'pleaded' ? 'Guilty plea.' : 'Convicted.') +
      ' Sentence ' + days + (days === 1 ? ' day.' : ' days.');
    // Consume the case before any side effects. A second request cannot refund or sentence twice.
    pl.hearing = { ...c, status, open: false, payer: undefined };
    if (c.full && c.payer && c.paid) this.refundBail(c.payer, c.paid, pl.name);
    if (!days || until <= Date.now() || k < 0) {
      if (pl.jailed) this.release(pl, line + ' Released.');
      else w.notify('info', line, pl);
    } else {
      this.creditConduct(pl, true);
      const prior = pl.hard.kept?.terms ?? 0;
      const held = pl.hard.kept?.jail?.conduct ?? c.remandConduct;
      const jail = { conduct: review(days, prior, held), final: true, days, until, jail: k, cell: pickCell(w, k, pl), charges: c.charges, at: gateOf(w.city.interiors[k]) };
      this.keepFate(pl, { ...pl.hard.kept, jail, terms: prior + 1 });
      lockUp(w, pl, p, k, jail.cell, until);
      pl.jailed!.bail = undefined;
      this.items.send(pl, true);
      pl.send({ t: 'fate', id: pl.character.id, rules: pl.hard.rules, fate: { jail } } satisfies S2C);
      w.notify('warn', line + ' ' + outLine(until), pl);
    }
    this.courtChanged(pl);
  }

  private refundBail(key: string, amount: number, name: string): void {
    const note = 'Bail for ' + name + ' came back. $' + amount.toLocaleString('en-US') + ' into your bank.';
    const pl = [...this.world.players.values()].find(p => p.ownerKey === key);
    if (pl) { pl.bank += amount; this.world.notify('money', note, pl); this.sendSave(pl); return; }
    const prof = this.profiles[key];
    if (prof) { prof.refund = (prof.refund ?? 0) + amount; prof.notes = [...(prof.notes ?? []), note]; }
  }

  /** Prisoners whose time is up (systems/jail.ts): their things and clothes back, out of the gate. */
  private serveTime(): void {
    for (const pl of this.world.players.values()) {
      if (pl.hard?.kept?.parole) this.advanceParole(pl);
      if (pl.hearing) this.advanceCourt(pl);
      if (pl.jailed && pl.hard?.kept?.jail?.conduct) {
        this.creditConduct(pl);
        this.considerRelease(pl);
      }
    }
    for (const pl of served(this.world)) this.release(pl, 'Time served. You\'re out: your things are back with you.');
    // Bail paid in full comes back when the sentence would have ended (systems/bail.ts): into the
    // payer's bank, or kept for them till they're next in this game.
    for (const [key, amount, , name] of dueRefunds(this.bails)) this.refundBail(key, amount, name);
    // Who's doing time with bail on it, to everyone when it changes (the bail bonds counter, the phone).
    const list = inmates(this.world), sig = JSON.stringify(list);
    if (sig !== this.insideSig) { this.insideSig = sig; this.world.broadcast({ t: 'inside', list } satisfies S2C); }
  }

  /** Out of jail (time served, or bail: systems/bail.ts): their things and clothes back, out of the
   *  gate, the sentence off their card. */
  private release(pl: Player, line: string): void {
    if (!pl.jailed) return;
    letOut(this.world, pl);
    this.strikeOff(pl);
    this.items.send(pl, true);
    this.sendSave(pl);
    pl.send({ t: 'fate', id: pl.character!.id, rules: pl.hard?.rules, fate: {} } satisfies S2C);
    this.world.notify('info', line, pl);
  }

  /** Hold full bail until appearance. Older sentences still use timed refunds. */
  private bail(payer: Player, who: number, bond: boolean, place?: number): void {
    const target = this.world.players.get(who);
    if (target) this.advanceCourt(target);
    if (target?.jailed && target.hard?.kept?.jail?.remand && target.hearing?.status !== 'remand') return;
    if (target?.jailed && target.jailed.until <= Date.now()) return;
    const r = postBail(this.world, payer, who, bond, place);
    if (typeof r === 'string') { this.world.notify('warn', r, payer); return; }
    const c = r.who.hearing;
    if (c?.status === 'remand') {
      const conduct = r.who.hard?.kept?.jail?.conduct;
      r.who.hearing = { ...c, remandConduct: conduct?.denied ? { ...conduct, served: 0 } : undefined, status: 'released', full: r.full, paid: r.paid, payer: payer.ownerKey };
    } else if (r.full) this.bails.push([payer.ownerKey, r.paid, r.who.jailed!.until, r.who.name]);
    const say = bailLines(payer, r.who, r.paid, r.full);
    this.release(r.who, say.them);
    if (r.who !== payer) this.sendProfile(r.who);
    this.checkpoint();
    if (say.payer) { this.world.notify('money', say.payer, payer); this.sendSave(payer); }
    this.sendProfile(payer);
  }

  /** Their progress to their browser's copy, and marked for the store's (the next save writes it). */
  private sendSave(pl: Player, notify = true): void {
    if (!pl.character) return;
    const due = finesDue(pl.fines);
    const parole = pl.hard?.kept?.parole;
    const notice = paroleNotice(parole) || courtNotice(pl.hearing);
    const p = { ...progressOf(pl), courtNotice: notice ? notice + (parole?.next ? '' : ' · ' + (parole?.room ?? this.code)) : null, fineNotice: due ? { room: this.code, due } : null, crapsReceipt: this.tables.checkpoint(pl), cash: this.savedCash(pl), last: lastOf(this.world, pl, this.code) };
    // Play time: theirs as they joined (the first save is sent as they join) and their time here since.
    const since = this.since.get(pl) ?? this.since.set(pl, Date.now()).get(pl)!;
    const played = (pl.character.played ?? 0) + (Date.now() - since) / 1000;
    this.dirty.set(pl.character.id, { id: pl.character.id, universe: UNIVERSE.id, paymentVersion: this.payments.version(pl),
      progress: { ...p, bank: this.payments.savedBank(pl) }, played, at: Date.now() });
    if (notify) pl.send({ t: 'save', id: pl.character.id, p } satisfies S2C);
  }

  /** A player's connection report (with their ping, every couple of seconds): kept with the ticks the
   *  room held them or ran them on a stale input since the last one, for the performance panel; a
   *  bad one is logged too (NET lines in the server log), to look into rubber-banding afterwards. */
  private noteNet(pl: Player, r: NetReport): void {
    const n = (v: unknown, max: number) => Math.min(max, Math.max(0, Number(v) || 0));
    pl.net = {
      name: pl.name, rtt: n(r.rtt, 1e5), delay: n(r.delay, 1e5), snap: n(r.snap, 1e4), snaps: n(r.snaps, 1e4),
      stall: n(r.stall, 1e6), gap: n(r.gap, 1e6), held: pl.held ?? 0, stale: pl.stale ?? 0, dropped: pl.dropped ?? 0,
    };
    pl.ping = pl.net.rtt;
    pl.held = pl.stale = pl.dropped = 0;
    const net = pl.net;
    if (net.dropped || net.snap > 1 || net.stale > 0 || net.rtt > 300 || net.gap > 400) console.log('NET ' + JSON.stringify({ room: this.code, ...net }));
  }

  /** Saves the room now, on this tick (a room closing, the last player leaving, a script). In play,
   *  a change asks for one with `saveSoon`. */
  persist(mark?: (phase: string) => void): Promise<void> {
    // Closing (a redeploy, the room shutting) with someone down or WASTED: settled as if they'd left
    // (leave()), so nobody's kept with all they had, or alive under One Life, by a save mid-window.
    // (The every-30-s saves leave them be: they're still in play.)
    const w = this.world;
    for (const pl of w.players.values()) {
      const body = w.peds.get(pl.pid);
      if (pl.down && body) wasted(w, pl, body);
      if (pl.mode === Mode.Dead) this.endLife(pl);
    }
    return this.saveCrossing(mark);
  }

  // A border transfer checkpoints the town while others continue playing.
  // Only an actual shutdown should finalize another player's downed state.
  saveCrossing(mark?: (phase:string)=>void):Promise<void>{
    this.urgentSave = this.saveDue = false;
    const save = this.capture();
    return this.saver.now(save, this.extras(save), mark);
  }

  /** What a save settles besides the world, as of now (db/roomStorage.ts), and what everyone holds
   *  in it (server/holdings.ts: a few ms, once a save). */
  private extras(save: RoomSave): SaveExtras {
    const ownership: Ownership[] = [];
    const index = this.storage.indexesSave ? {} : { holdings: holdingsOf(save, ownership), ownership };
    const rotate = this.rotate && Date.now() - this.rotatedAt >= BACKUP_EVERY_MS;
    return { version: SAVE_VERSION, rotate, payments: this.payments.snapshot(), characters: [...this.dirty.values()], handovers: [...this.recorded], mode: this.rounds.mode.id, cheated: this.world.cheated, ...index };
  }

  /** A character's fate changed (server/fate.ts): held on them, and handed to the store. */
  private keepFate(pl: Player, f: CharacterFate): void {
    if (!pl.character || !pl.hard) return;
    pl.hard.kept = f;
    this.storage.fate(pl.character.id, f);
  }

  private strikeOff(pl: Player): void {
    const f = strikeOff(pl.hard?.kept ?? {});
    if (f) this.keepFate(pl, f);
  }

  /** Dead under One Life: made final, if it isn't already. */
  private endLife(pl: Player): void {
    const end = endLife(this.world, pl);
    if (end) this.keepFate(pl, end.keep);
  }

  /** Saving has failed for a few minutes (the database is down): the players here are told, every
   *  few minutes while it lasts. */
  private warnUnsaved(): void {
    const since = this.saver.failingSince, now = Date.now();
    if (!since || now - since < 180_000 || now - this.unsavedWarned < 180_000) return;
    this.unsavedWarned = now;
    this.world.notify('warn', 'Saving is down for now. The game keeps going; your progress is saved once it\'s back.');
  }

  /** Something worth keeping changed: saved within a few seconds, off the tick (roomSaver.ts), with
   *  any other changes by then in the same save. */
  private checkpoint(): void { this.urgentSave = this.saveDue = true; }
  saveSoon(): void { this.saveDue = true; }

  /** All the room keeps, as it is now. */
  private capture(): RoomSave {
    this.life?.finishYear();
    this.pop.checkpoint();
    // Always capture fresh progress for the database. Browser copies already
    // have their own cadence and immediate event notifications.
    for (const pl of this.world.players.values()) this.storeProfile(pl, false);
    return { atlas: this.crossing.data, suburbanLayout: this.world.city.suburbanLayout, fences: this.world.fences.save(), vehicles:this.world.registry.save(), census: this.census, version: SAVE_VERSION, universe: UNIVERSE.id, seed: this.world.seed, mode: this.rounds.mode.id, settings: this.world.settings, ...(this.world.cheated ? { cheated: true } : {}), gameMinutes: this.world.gameMinutes, gameDay: this.world.gameDay, calendarShift: this.world.calendarShift, salvage: this.world.salvage && { ...this.world.salvage }, voyage: this.voyage.save(), warehouse: this.warehouse.save(), cultivation: this.cultivation.save(), storm: saveStorm(this.world), flyover: this.world.flyover.save(), groundSnow: this.world.snow.ground || undefined, owners: [...this.econ.owners.entries()].map(([id, key]) => { const p = this.world.city.properties[id]; return [id, key, PROPERTIES[p.spec]?.price ?? 0, p.name] as [number, string, number, string]; }), safes: [...this.business.safes.entries()], stashes: this.items.stashes.save(), placed: this.placements.save(), optics: this.optics.save(), grow: this.grow.save(), zoos: this.zoos.save(), estimates: this.estimates.save(), deals: this.deals.save(), owned: this.owned.save(), crews: this.crews.save(), jukeboxes: this.jukeboxes.saved(), arcade: this.arcade.saved(), profiles: this.profiles, bails: this.bails, races: this.races.saved() };
  }

  start(): void {
    if (this.loop) return;
    this.lastT = performance.now();
    this.sampleStart = this.lastT;
    this.lastSnapshotAt = -Infinity;
    this.lastSnapshotTick = this.tickCount - SNAP_EVERY;
    this.overBudget = this.extraSnapshots = 0;
    this.lateByPhase = {};
    this.latePopulation = {};
    this.peakGc = this.peakGap = this.peakQueue = 0;
    try { this.cpuClock?.(); } catch { this.cpuClock = undefined; }
    this.worstCpu = undefined;
    this.gcObserver = new PerformanceObserver(list => {
      for (const entry of list.getEntries()) this.peakGc = Math.max(this.peakGc, entry.duration);
    });
    this.gcObserver.observe({ entryTypes: ['gc'] });
    this.sampleTicks = this.sampleMs = this.sampleWorst = 0;
    this.acc = 0;
    this.loop = setTimeout(this.runFrame, TICK_MS);
  }

  stop(): void {
    this.gcObserver?.disconnect();
    this.gcObserver = undefined;
    if (this.loop) clearTimeout(this.loop);
    this.loop = null;
  }

  // One fixed step per event-loop turn. Let inputs, pings and completed writes through
  // between overdue ticks. Schedule against the original clock, including time spent in tick().
  private readonly runFrame = (): void => {
    const timer = this.loop;
    try { this.frame(); } finally {
      if (timer && this.loop === timer) {
        const remaining = TICK_MS - this.acc - (performance.now() - this.lastT);
        this.loop = setTimeout(this.runFrame, Math.max(0, Math.ceil(remaining)));
      }
    }
  };

  private frame(): void {
    const now = performance.now();
    // Keep real elapsed ticks through multi-second stalls. Inputs never grant
    // time, and an actual suspension still has a bounded recovery cost.
    this.peakGap = Math.max(this.peakGap, now - this.lastT);
    this.acc = Math.min(MAX_RECOVERY_TICKS * TICK_MS, this.acc + now - this.lastT);
    this.lastT = now;
    const step = TICK_MS;
    if (this.acc >= step) {
      this.acc -= step;
      const t0 = performance.now();
      const cpuStart = this.cpuClock?.();
      this.phaseStart = t0;
      this.largestMs = this.heaviestStepMs = 0;
      this.tick(this.markPhase);
      const elapsed = performance.now() - t0;
      if (elapsed > TICK_BUDGET_MS) {
        this.overBudget++;
        if (this.largestPhase === 'Population' && this.heaviestStepMs > 0) {
          const step = this.latePopulation[this.heaviestStep] ??= [0, 0];
          step[0]++;
          step[1] = Math.max(step[1], Math.round(this.heaviestStepMs * 10) / 10);
        }
        const row = this.lateByPhase[this.largestPhase] ??= [0, 0, 0, 0];
        row[0]++;
        if (this.largestMs > TICK_BUDGET_MS) row[1]++;
        row[2] = Math.max(row[2], Math.round(this.largestMs * 10) / 10);
        row[3] = Math.max(row[3], Math.round(elapsed * 10) / 10);
      }
      if (this.logLateTicks && elapsed > TICK_BUDGET_MS) {
        this.lateTicks.push({ tick: this.tickCount, ms: elapsed, phases: { ...this.phaseTimes, Tail: t0 + elapsed - this.phaseStart } });
      }
      // (Every phase cleared: one a tick didn't run, like a save's, mustn't show in the next late one.)
      for (const k in this.phaseTimes) delete this.phaseTimes[k];
      this.tickMs = this.tickMs * 0.95 + elapsed * 0.05;
      this.sampleTicks++;
      this.sampleMs += elapsed;
      if (elapsed > this.sampleWorst) {
        this.sampleWorst = elapsed;
        const cpu = cpuStart && this.cpuClock?.(cpuStart);
        this.worstCpu = cpu && Math.round((cpu.user + cpu.system) / 1000);
        this.samplePhase = this.largestPhase;
        this.samplePhaseMs = this.largestMs;
      }
    }
    const end = performance.now();
    if (end - this.sampleStart >= 1000) {
      for (const record of this.lateTicks) console.log('LATE ' + JSON.stringify({ room: this.code, ...record }));
      this.lateTicks.length = 0;
      const perf = { t: 'perf', room: {
        budget: { ticks: this.sampleTicks, late: this.overBudget, byPhase: this.lateByPhase, population: this.latePopulation, extraSnapshots: this.extraSnapshots },
        tickHz: Math.round(this.sampleTicks * 1000 / (end - this.sampleStart)),
        meanMs: Math.round(10 * this.sampleMs / Math.max(1, this.sampleTicks)) / 10,
        cpuMs: this.sampleTicks ? this.worstCpu : undefined,
        backlogMs: Math.round(this.acc), gcMs: Math.round(this.peakGc), gapMs: Math.round(this.peakGap), queueMs: Math.round(this.peakQueue),
        worstMs: Math.round(this.sampleWorst * 10) / 10, heapMiB: Math.round(process.memoryUsage().heapUsed / 1048576),
        worstPhase: this.sampleTicks ? { name: this.samplePhase, ms: Math.round(this.samplePhaseMs * 10) / 10 } : undefined,
        peds: this.world.peds.size, vehicles: this.world.vehicles.size,
        net: [...this.world.players.values()].flatMap((pl) => pl.net ? [pl.net] : []),
      } } satisfies S2C;
      this.world.broadcast(perf);
      this.watchers.send(perf);
      this.peakGc = this.peakGap = this.peakQueue = 0;
      this.overBudget = this.extraSnapshots = 0;
      this.lateByPhase = {};
      this.latePopulation = {};
      this.sampleStart = end;
      this.sampleTicks = this.sampleMs = this.sampleWorst = 0;
    }
  }

  tick(mark?: (phase: string) => void, traceWalk?: TraceWalk): void {
    const tickStart = performance.now();
    const w = this.world;
    // Each system on its own: one that throws is logged and the tick goes on (systems/tickGuard.ts).
    const g = (this.guard ??= new TickGuard(this.code, w));
    w.time += DT;
    w.gameMinutes += RULES.gameMinutesPerSecond * DT;
    if (w.gameMinutes >= 1440) { w.gameMinutes -= 1440; w.gameDay++; }
    if(w.city.exits)g.run('Town borders',()=>this.crossing.tick());
    g.run('December flyover', () => w.flyover.update(w));
    g.run('Spatial index', () => w.rebuildHashes());
    mark?.('Spatial index');
    // Record starting poses before player and NPC movement for swept car contacts.
    g.run('Vehicle collision starts', () => w.captureVehicleStarts());
    g.run('Doorways', () => this.doorways.update());
    g.run('Grow', () => this.grow.tick());
    // Who's on skates on a rink, before anyone moves (game/systems/rinks.ts).
    g.run('Rinks', () => this.rinks.update());
    g.run('Bayhaven Loop', () => this.voyage.update());
    if (this.warehouse.needsUpdate) g.run('Swiftbox', () => this.warehouse.update());
    g.run('Field work', () => this.cultivation.update());
    this.fishing.update();
    g.run('Players', () => processPlayers(w, DT, Math.floor(this.acc / TICK_MS + 1e-7)));
    w.corn.update(w);
    mark?.('Player inputs and doorways');
    g.run('NPC AI', () => updateAi(w, DT, traceWalk));
    mark?.('NPC AI');
    g.run('Towing', () => updateTowing(w, DT));
    mark?.('Towing');
    g.run('Weather', () => tickWeather(w, DT));
    g.run('Road snow', () => { tickRoadSnow(w); playerPlows(w); });
    g.run('Snowmobiles', () => tickSledYards(w, this.census));
    if (Math.floor(w.time) !== Math.floor(w.time - DT)) { g.run('Insurance', () => tickInsurance(w)); g.run('Jail time', () => this.serveTime()); }
    mark?.('Weather and timers');
    w.traceStep?.('room', 'Pedestrian movement');
    g.run('Pedestrian movement', () => updateNpcPeds(w, DT));
    w.traceStep?.('room', 'Mount movement');
    g.run('Mounts', () => updateMounts(w, DT));
    g.run('Stalkers', () => updateStalkers(w, DT));
    w.traceStep?.('room', 'Vehicle movement');
    g.run('Vehicle movement', () => updateVehicles(w, DT));
    g.run('Fuel', () => w.fuel.tick(w, DT));
    g.run('Burnouts', () => updateBurnouts(w, DT));
    g.run('Overheating', () => updateOverheat(w, DT));
    g.run('Cargo doors', () => updateCargoDoors(w));
    w.traceStep?.('room', 'Trains');
    g.run('Trains', () => updateTrains(w, DT));
    g.run('Airliners', () => updateAirliners(w, DT));
    w.traceStep?.('room', 'Buses');
    g.run('Buses', () => updateBuses(w, DT));
    mark?.('Movement and transit');
    w.traceStep?.('room', 'Rebuild spatial index');
    g.run('Spatial index', () => w.rebuildHashes());
    mark?.('Spatial index');
    w.traceStep?.('room', 'Entity collisions');
    g.run('Collisions', () => resolveContacts(w));
    mark?.('Collisions');
    w.traceStep?.('room', 'Furniture');
    w.fences.update();
    g.run('Furniture', () => this.furniture.update(DT));
    mark?.('Furniture');
    g.run('Hedges', () => this.hedges.update(DT));
    mark?.('Hedges');
    w.traceStep?.('room', 'Trailer movement');
    g.run('Trailers', () => updateTrailers(w, DT));
    mark?.('Trailers');
    w.snowballs.update(w, DT);
    g.run('Projectiles', () => updateProjectiles(w, DT));
    g.run('Fires', () => updateFires(w, DT));
    g.run('Wanted', () => updateWanted(w, DT));
    g.run('Dispatch', () => this.dispatch.update(DT));
    mark?.('Emergencies');
    // During recovery, coalesce background spawn checks. Physics, steering
    // and contact resolution still run on every single fixed timestep.
    this.populationElapsed += DT;
    // Leave space for activities and outbound player state. Even during
    // sustained overload a population pass gets a turn within three ticks.
    const populationFits = mark !== this.markPhase || performance.now() - tickStart < TICK_BUDGET_MS * 0.55;
    if ((populationFits && this.acc < 3 * TICK_MS) || this.populationElapsed >= 3 * DT) {
      const elapsed = this.populationElapsed;
      this.populationElapsed = 0;
      const trace = mark === this.markPhase && !w.traceStep;
      if (trace) {
        w.traceStep = this.tracePopulation;
        this.tracePopulation('room', 'Population setup');
      }
      try { g.run('Population', () => this.pop.update(elapsed)); }
      finally {
        if (trace) {
          this.tracePopulation('room', '');
          w.traceStep = undefined;
        }
      }
    }
    mark?.('Population');
    g.run('Economy', () => this.econ.update());
    g.run('Items', () => this.items.update());
    // Hourly listings and daily employment can both scan the census. Use
    // separate non-snapshot ticks, with an initial call to seed both clocks.
    const slot = this.tickCount % (2 * SNAP_EVERY);
    if (slot === 0) g.run('Housing', () => this.housing?.update());
    g.run('Rentals', () => this.rentals?.update());
    g.run('Firms', () => this.firms.update());
    if (this.outside && slot === 1) g.run('Outside workers', () => this.outside!.update());
    g.run('Estimates', () => this.estimates.update());
    g.run('Deals', () => this.deals.update());
    mark?.('Economy and housing');
    g.run('Life events', () => this.life?.update(2));
    mark?.('Life events');
    if (!this.tickCount || slot === SNAP_EVERY) g.run('Homelessness', () => this.homelessness?.update());
    g.run('Feelings', () => this.feelings.update());
    g.run('Missions', () => this.missions.update());
    g.run('Story', () => this.story.update());
    if (RULES.cellPhone) g.run('Phones', () => this.cell.update());
    g.run('Business', () => this.business.update());
    g.run('Vaults', () => this.vaults.update());
    g.run('Robberies', () => this.robberies.update());
    g.run('Stage rota', () => updateStageRota(w, DT));
    g.run('Lap dances', () => this.lapDances.update(DT));
    g.run('Races', () => this.races.update(DT));
    g.run('Dancer chats', () => this.dancerChats.update(DT));
    g.run('Travelers', () => this.travellers.update(DT));
    g.run('Rain play', () => updateRainPlay(w));
    g.run('Deliveries', () => updateDeliveries(w));
    g.run('Tables', () => this.tables.update(DT));
    g.run('Bar games', () => this.barGames.update());
    g.run('Jukeboxes', () => this.jukeboxes.update());
    g.run('Keno', () => this.keno.update());
    g.run('Zoos', () => this.zoos.update());
    g.run('Square markets', () => this.squareMarkets.update());
    g.run('Owned services', () => this.owned.update());
    g.run('Invites', () => updateInvites(w, DT, (t) => this.tables.inUse(t)));
    this.tickCount++;
    if (this.tickCount % TICK_HZ === 0) g.run('Rounds check', () => this.rounds.check(w));
    g.run('Rounds', () => this.rounds.tick(w, DT));
    mark?.('Activities');
    // When catching up, build only the newest snapshot. Keep events and delta
    // baselines intact until then, and guarantee progress under sustained load.
    // Two adjacent ticks can each take hundreds of ms. An overdue update
    // must also be able to leave on the first, odd-numbered tick. Suppress
    // a redundant follow-up if the next tick completes immediately.
    const now = performance.now();
    const since = now - this.lastSnapshotAt;
    const scheduled = this.tickCount % SNAP_EVERY === 0 &&
      (this.tickCount - this.lastSnapshotTick >= SNAP_EVERY || since >= TICK_MS);
    const overdue = mark === this.markPhase && Number.isFinite(since) && since >= (SNAP_EVERY + 1) * TICK_MS;
    const sendSnapshot = overdue || (scheduled && (this.acc < SNAP_EVERY * TICK_MS ||
      this.tickCount % (3 * SNAP_EVERY) === 0 || since >= SNAP_EVERY * TICK_MS));
    if (sendSnapshot) {
      if (this.tickCount % SNAP_EVERY !== 0) this.extraSnapshots++;
      this.lastSnapshotAt = now;
      this.lastSnapshotTick = this.tickCount;
      let bytes = 0;
      const shared = w.players.size > 1 ? new SnapshotRows() : undefined;
      // One player's snapshot that throws doesn't hold back everyone else's.
      for (const pl of w.players.values()) g.run('Snapshot', () => {
        const snapshot = buildSnapshot(w, pl, shared);
        w.traceStep?.(pl.pid, 'JSON encoding');
        const packet = JSON.stringify(snapshot);
        bytes += packet.length;
        w.traceStep?.(pl.pid, 'Transport');
        pl.sendRaw(packet);
      });
      g.run('Watchers', () => this.watchers.send({ t: 'beat', st: Math.round(w.time * 1000), bytes, players: w.players.size, wt: Date.now() }));
      w.traceStep?.('room', 'Snapshot cleanup and roster');
      w.fx = [];
    }
    if (this.tickCount % TICK_HZ === 0) g.run('Roster', () => {
      const roster = { t: 'players', list: playerList(w) } satisfies S2C;
      w.broadcast(roster);
      this.watchers.send(roster);
    });
    mark?.('Snapshots');
    // Saved every 30 s, or a few seconds after a change asked (saveSoon): captured on one tick and
    // encoded a few ms a tick over the next ones, then written without waiting on the disk.
    this.saveT += DT;
    // Inside the guard, so a throw while capturing or encoding skips this save, not the room.
    g.run('Save', () => {
      // Prefer a light tick between snapshots. Bound the delay even under sustained load.
      // A change that asked (saveSoon) waits till 20 s after the last save: one save for a burst of
      // changes, not one every few seconds (each writes the whole world). Urgent ones (checkpoint)
      // go at once.
      const due = this.saver.failingSince ? 5 : this.urgentSave ? 0 : this.saveDue ? SOON_S : 30;
      const spent = performance.now() - tickStart;
      // Avoid starting a routine checkpoint in the middle of recovery.
      const recovering = this.acc >= 3 * TICK_MS && !this.urgentSave && this.saveT < due + 2;
      if (!recovering && (!this.life?.aging || this.urgentSave) && !this.saver.busy && this.saveT > due && (this.saveT >= due + 0.3 ||
          (!sendSnapshot && spent < TICK_MS * 0.5))) {
        this.saveT = 0; this.urgentSave = this.saveDue = false;
        const save = this.capture();
        this.saver.begin(save, this.extras(save), mark);
      } else this.saver.step(spent > TICK_MS * 0.8 ? 0.5 : SAVE_SLICE_MS, mark); // (not on the tick it was captured on)
      this.warnUnsaved();
    });
    // Characters' browsers get their progress every few seconds (a closed tab loses at most that).
    // Phase periodic progress across non-snapshot ticks. The join, change and
    // leave paths remain immediate and independent of this browser refresh.
    const period = TICK_HZ * 4;
    for (const pl of w.players.values()) {
      if (this.tickCount % period === (pl.id * 17 % (period / 2)) * 2 + 1) g.run('Character save', () => this.sendSave(pl));
    }
    mark?.('Persistence');
  }
}
