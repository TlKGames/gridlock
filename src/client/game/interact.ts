// Finds the shop/property the player is standing at and drives its menu (hud/menuModal.ts).
import { inPitBox, PIT_STOP_SPEED } from '../../shared/world/circuit';
import { tunable } from '../../shared/sim/kinds';
import { livestockMenu } from '../hud/livestock';
import { stockStops, type StockStop } from '../../shared/livestock';
import { rectContains } from '../../shared/math';
import { counterClosed, HOURS_LABEL } from '../../shared/shopHours';
import { PROPERTIES, RINK, SERVICES, SQUARES, VEHICLES } from '../../shared/packs';
import { rinks } from '../../shared/world/rinks';
import { type GearView, Mode, type Profile, type YouState } from '../../shared/protocol';
import { VERBS, verbOf } from '../../shared/verbs';
import { formatGameTime } from '../../shared/gameTime';
import { MARKET_REACH, marketCounters, marketOn } from '../../shared/world/market';
import { dealsIn, shopRows } from '../hud/itemRows';
import { atmsOf } from '../../shared/world/atms';
import { tablePrompt } from '../../shared/world/tables';
import type { City, Place } from '../../shared/world/cityTypes';
import type { MenuContent, MenuModal } from '../hud/menuModal';
import { fineClerk } from '../hud/fineClerk';
import { CounterOrders } from '../hud/counterOrders';
import type { OrdersApp } from '../hud/phoneOrders';
import { type Buy, propertyContent, serviceContent } from '../hud/places';

/** The garages whose menu opens as you stop your car on their pad (or at the door, without one). */
const PAD_GARAGES: string[] = ['respray', 'mechanic'];

/** `desk`: at a business's desk in the back room (the owner's books), not its counter. */
export interface Spot { place: Place; property: boolean; desk?: boolean }

export class Interact {
  current: Spot | null = null;
  private openSpot: Spot | null = null;

  /** ATMs as places to walk up to (verb 'atm'; id -1 - the ATM's id, which the server expects). */
  private atms: Place[];
  private stock: StockStop[];

  constructor(private city: City, private menu: MenuModal, private minutes: () => number, private day: () => number, private orders?: OrdersApp) {
    this.stock = stockStops(city);
    this.atms = atmsOf(city).map((a) => ({ id: -1 - a.id, lot: -1, verb: 'atm', spec: -1, x: a.x, y: a.y, name: 'ATM' }));
    // Every elevator stop (lobby and each floor, in world coords): id the interior, lot the floor, spec
    // the floors above. Stairwells are walked, not picked from a menu (world/stairs.ts).
    city.interiors.forEach((i, k) => {
      if (!i.lift || !i.elevator) return;
      const name = i.layout === 'tower' ? 'Elevator' : i.floorNames ? 'Ladder' : 'Stairs';
      [i.lift, ...i.floors.map((f) => f.lift)].forEach((s, f) =>
        this.lifts.push({ id: k, lot: f, verb: 'lift', spec: i.floors.length, x: s.x, y: s.y, name, ...(i.floorNames ? { floors: i.floorNames } : {}) }));
    });
    this.tables = city.tables.map((t) => ({ id: t.id, lot: -1, verb: 'table', spec: t.spec, x: t.at.x, y: t.at.y, name: tablePrompt(t) }));
    // A zoo's office at the keepers' hut (docs/ZOO.md; verb 'zooOffice', id the grounds).
    (city.grounds ?? []).forEach((g, k) => {
      const s = city.services[g.place];
      if (s && g.office && SERVICES[s.spec]?.zoo) this.offices.push({ id: k, lot: g.lot, verb: 'zooOffice', spec: -1, x: g.office.x, y: g.office.y, name: `${s.name} · office` });
    });
    // Gun shops' workbenches (verb 'bench', id the shop): where you work on your guns (hud/gunsmith.ts).
    for (const s of city.services) if (s.bench) this.benches.push({ id: s.id, lot: s.lot, verb: 'bench', spec: s.spec, x: s.bench.x, y: s.bench.y, name: `${s.name} · workbench` });
    // The parks' skate huts, at the window (verb 'skateHut', id the rink: hud/rinkHut.ts).
    this.huts = rinks(city).map((r) => ({ id: r.id, lot: r.lot, verb: 'skateHut', spec: -1, x: r.window.x, y: r.window.y, name: `${RINK.name} · skates` }));
  }

  private huts: Place[];
  private benches: Place[] = [];
  private offices: Place[] = [];

  private lifts: Place[] = [];
  /** Card and casino tables (world/tables.ts): where you stand to play each (verb 'table', id the table). */
  private tables: Place[] = [];

  /** Nearest usable place for the current position/mode, or null. */
  find(x: number, y: number, you: YouState, cell: Place | null = null): Spot | null {
    if (you.mode === Mode.Dead || you.mode === Mode.Busted || you.mode === Mode.Passenger) return null;
    // Doing time, in your cell: its charge sheet (hud/chargeSheet.ts).
    if (cell && you.mode === Mode.Foot) return { place: cell, property: false };
    const driving = you.mode === Mode.Driver;
    let best: Spot | null = null, bd = Infinity;
    const consider = (place: Place, property: boolean) => {
      const verb = property ? PROPERTIES[place.spec].kind : place.verb;
      // Walk-in places do business at the counter inside; walking through their door is just a door.
      const dDoor = place.counter ? Math.hypot(place.counter.x - x, place.counter.y - y) : Math.hypot(place.x - x, place.y - y);
      const dPad = place.pad ? Math.hypot(place.pad.x - x, place.pad.y - y) : Infinity;
      let d = Infinity;
      if (!driving && dDoor < 3.2) d = dDoor;
      const driveUp = !property && verbOf(verb)?.driveUp;
      if (driving && driveUp && dPad < 8) d = dPad;
      if (!driving && driveUp && dPad < 5) d = dPad;
      if (d < bd) { bd = d; best = { place, property }; }
    };
    // A drive-in place also has a counter on foot when it sells items or fences goods (hud/itemRows.ts).
    for (const s of this.city.services) {
      const verb = SERVICES[s.spec].verb;
      // Served by someone inside (a dealer's salesman): you talk to them (game/faceTalk.ts).
      if (SERVICES[s.spec].clerk) continue;
      if (verb === 'court') {
        if (s.counter && you.mode === Mode.Foot && !you.down) consider(s, false);
        continue;
      }
      if (verb === 'gas') {
        const kiosk = this.city.lots[s.lot]?.building;
        if (!s.counter || !kiosk || you.mode !== Mode.Foot || you.down || !rectContains(kiosk.rect, x, y)) continue;
      }
      if (!VERBS[verb].automatic || (!driving && dealsIn(`verb:${verb}`))) consider(s, false);
    }
    for (const p of this.city.properties) {
      consider(p, true);
      const d = p.desk && !driving ? Math.hypot(p.desk.x - x, p.desk.y - y) : Infinity;
      if (d < 2.4 && d < bd) { bd = d; best = { place: p, property: true, desk: true }; }
    }
    for (const a of this.atms) consider(a, false);
    for (const l of this.lifts) if (Math.hypot(l.x - x, l.y - y) < 2.3) consider(l, false);
    if (!driving) for (const o of this.offices) if (Math.hypot(o.x - x, o.y - y) < 3) consider(o, false);
    if (!driving) for (const b of this.benches) if (Math.hypot(b.x - x, b.y - y) < 2) consider(b, false);
    if (!driving) for (const h of this.huts) if (Math.hypot(h.x - x, h.y - y) < 2.5) consider(h, false);
    if (you.mode === Mode.Foot && !you.down) for (const c of marketCounters(this.city)) {
      if (Math.abs(c.x - x) <= MARKET_REACH && Math.hypot(c.x - x, c.y - y) <= MARKET_REACH
        && marketOn(c.square, this.day(), this.minutes())) consider(c, false);
    }
    if (you.mode === Mode.Foot && !you.down) for (const c of this.stock) consider(c, false);
    // Tables stand close together (a row of slot machines): only the one you're right at.
    if (!driving) for (const t of this.tables) if (Math.hypot(t.x - x, t.y - y) < 1.4) { const d = Math.hypot(t.x - x, t.y - y) - 1; if (d < bd) { bd = d; best = { place: t, property: false }; } }
    return best;
  }

  promptText(s: Spot | null, owners: Map<number, string>, profile: Profile): string | null {
    if (!s) return null;
    const service = SERVICES[s.place.spec], spec = PROPERTIES[s.place.spec];
    const hours = s.property ? spec.counterHours : service?.verb === s.place.verb ? service.counterHours : undefined;
    const status = hours ? ' · ' + (counterClosed(hours, this.minutes()) ?? HOURS_LABEL[hours]) : '';
    const name = s.place.name + (!s.property && s.place.verb === 'gas' ? ' · Kiosk' : '') + (s.desk ? ' · desk' : status);
    if (!s.property && s.place.verb === 'court') return 'Court clerk' + status;
    if (!s.property) return name;
    const owner = owners.get(s.place.id);
    if (!owner) return `${name} · for sale $${spec.price.toLocaleString('en-US')}`;
    return profile.owned.includes(s.place.id) ? `${name} · yours` : `${name} · owned by ${owner}`;
  }

  toggle(you: () => YouState, profile: () => Profile, owners: Map<number, string>, buy: Buy, bag: () => GearView | null): void {
    if (this.menu.isOpen && this.openSpot) { this.menu.close(); return; }
    const s = this.current;
    if (!s) return;
    if (s.place.verb === 'livestock') {
      this.toggleMenu(s.place, () => livestockMenu(this.city, s.place, this.day(), this.minutes(), buy));
      return;
    }
    if (s.place.verb === 'market') {
      const c = marketCounters(this.city)[s.place.id], m = SQUARES[c.square].market!;
      this.toggleMenu(c, () => ({
        title: c.name, subtitle: m.name + ' · Closes at ' + formatGameTime(m.close * 60),
        rows: shopRows(c.tag, you(), bag(), (kind, id) => buy(kind, id, c.id), 'market'),
      }));
      return;
    }
    this.openSpot = s;
    this.menu.onClose = () => { this.openSpot = null; };
    if (!s.property && s.place.verb === 'court') {
      this.menu.open(() => fineClerk(s.place, you(), profile(), this.minutes(), this.menu, buy));
      return;
    }
    const checkout = this.orders && !s.desk && s.place.counter
      ? new CounterOrders(this.orders, s.place, s.property, this.menu) : undefined;
    this.menu.open(() => {
      const minute = this.minutes();
      const content = s.property
        ? propertyContent(s.place, you(), profile(), owners.get(s.place.id) ?? null, buy, bag(), minute, !!s.desk)
        : serviceContent(s.place, you(), buy, minute, bag());
      return checkout?.render(content, you(), minute) ?? content;
    });
  }

  /** Opens (or, open, closes) a menu of its own for the place you're at (a rink's skate hut). */
  toggleMenu(place: Place, render: () => MenuContent): void {
    if (this.menu.isOpen && this.openSpot) { this.menu.close(); return; }
    this.openSpot = { place, property: false };
    this.menu.onClose = () => { this.openSpot = null; };
    this.menu.open(render);
  }

  /** Opens a service's menu where you are (a garage you've driven into). */
  openService(place: Place, you: () => YouState, buy: Buy, bag: () => GearView | null): void {
    this.openSpot = { place, property: false };
    this.menu.onClose = () => { this.openSpot = null; };
    this.menu.open(() => serviceContent(place, you(), buy, this.minutes(), bag()));
  }

  /** Garage pad the menu last opened for; it opens once per visit, not again until you leave. */
  private visited = -1;

  /** Open once per stop at a garage pad or marked pit lane. */
  garagePads(x: number, y: number, speed: number, you: YouState, open: (place: Place) => void): void {
    const near = (s: Place) => (s.pad ? Math.hypot(s.pad.x - x, s.pad.y - y) : Math.hypot(s.x - x, s.y - y));
    if (you.mode !== Mode.Driver) { this.visited = -1; return; }
    const site = this.city.circuits?.find((c) => inPitBox(c, x, y));
    if (site && !tunable(VEHICLES[you.vt])) { this.visited = -1; return; }
    const place = site
      ? this.city.services.find((s) => s.lot === site.lot && s.spec === site.service && verbOf(s.verb)?.tunes === 'pit')
      : this.city.services.find((s) => PAD_GARAGES.includes(SERVICES[s.spec].verb) && near(s) < 6);
    if (!place) { this.visited = -1; return; }
    if (this.menu.isOpen || speed > (site ? PIT_STOP_SPEED : 3) || this.visited === place.id) return;
    this.visited = place.id;
    this.openSpot = { place, property: false };
    open(place);
  }

  /** Closes the menu when the player is moved away (a menu takes the controls, so not by walking). */
  tick(x: number, y: number): void {
    if (!this.openSpot || !this.menu.isOpen) return;
    const p = this.openSpot.place;
    const d = Math.min(Math.hypot(p.x - x, p.y - y), p.pad ? Math.hypot(p.pad.x - x, p.pad.y - y) : Infinity,
      p.counter ? Math.hypot(p.counter.x - x, p.counter.y - y) : Infinity, p.desk ? Math.hypot(p.desk.x - x, p.desk.y - y) : Infinity);
    if (p.verb === 'market' ? this.current?.place !== p || d > MARKET_REACH : p.verb === 'livestock' ? d > 3.2 : d > 11) this.menu.close();
  }
}
