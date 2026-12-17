// The simulation holds references to individuals for their whole life. Install
// write barriers once, before any system gets those references. Reads go straight
// through to the records. An in-flight save only copies a row if it changes
// before the incremental encoder reaches it.
import { encodeResident } from './residentCodec';
import type { Census, Household, Resident } from './game/census';

type Frame = Map<object, string>;
interface Tracker {
  track: <T extends object>(row: T, encode: (o: object) => string, index?: number) => T;
  active: Set<Frame>;
  cached: WeakMap<object, string>;
  raw: WeakMap<object, object>;
  households: Map<number, number[]>;
  indexed: number;
  indexedHomes: number;
  housingRevision: number;
  playerHomes?: Household[];
}
const trackers = new WeakMap<Census, Tracker>();

export function trackCensus(census: Census): void {
  if (trackers.has(census)) return;
  const tracker: Tracker = { housingRevision: 0, track, active: new Set(), cached: new WeakMap(), raw: new WeakMap(), households: new Map(), indexed: census.residents.length, indexedHomes: census.households.length };
  trackers.set(census, tracker);
  function track<T extends object>(row: T, encode: (o: object) => string, index = -1): T {
    const seen = new WeakMap<object, object>();
    const before = (target: object, key: PropertyKey) => {
      if (target === row && (index < 0 ? key === 'owner' || key === 'tenant' || key === 'gone' ||
          key === 'lot' || key === 'sale' || key === 'let' : key === 'household' || key === 'deceased')) tracker.housingRevision++;
      if (index < 0 && target === row && (key === 'owner' || key === 'tenant')) tracker.playerHomes = undefined;
      for (const frame of tracker.active) {
        if (!frame.has(row)) frame.set(row, tracker.cached.get(row) ?? encode(row));
      }
      tracker.cached.delete(row);
    };
    // The resident codec omits both transient plans. Updating a waypoint
    // cannot change a save, so avoid tracking or invalidating it.
    const transient = (target: object, key: PropertyKey) =>
      index >= 0 && target === row && (key === 'walk' || key === 'outings');
    function wrap(value: unknown): unknown {
      if (!value || typeof value !== 'object') return value;
      const known = seen.get(value);
      if (known) return known;
      const proxy = new Proxy(value, handler);
      seen.set(value, proxy);
      seen.set(proxy, proxy);
      for (const key of Object.keys(value)) {
        if (transient(value, key)) continue;
        const child = Reflect.get(value, key);
        if (child && typeof child === 'object') Reflect.set(value, key, wrap(child));
      }
      return proxy;
    }
    const handler: ProxyHandler<object> = {
      set(target, key, next) {
        if (transient(target, key)) return Reflect.set(target, key, next);
        if (Reflect.get(target, key) === next && Object.hasOwn(target, key)) return true;
        before(target, key);
        const member = index >= 0 && key === 'household' && target === row;
        const old = member ? Reflect.get(target, key) : undefined;
        const changed = Reflect.set(target, key, wrap(next));
        if (changed && member) moveMember(tracker, index, old, next);
        return changed;
      },
      deleteProperty(target, key) {
        if (transient(target, key)) return Reflect.deleteProperty(target, key);
        if (Object.hasOwn(target, key)) before(target, key);
        const member = index >= 0 && key === 'household' && target === row;
        const old = member ? Reflect.get(target, key) : undefined;
        const removed = Reflect.deleteProperty(target, key);
        if (removed && member) moveMember(tracker, index, old, undefined);
        return removed;
      },
    };
    const proxy = wrap(row) as T;
    tracker.raw.set(proxy, row);
    return proxy;
  }
  // Keep the arrays themselves ordinary arrays for tight loops.
  census.residents = census.residents.map((r, i) => {
    moveMember(tracker, i, undefined, r.household);
    return track(r, encodeResident, i);
  });
  census.households = census.households.map(h => track(h, JSON.stringify));
}

/** Give newly created rows the same identity and write barrier as loaded rows.
 *  Callers must publish only the returned reference. If an external caller
 *  already appended an untracked row, keep the entire tail on the safe path. */
export function appendResident(census: Census, row: Resident): Resident {
  const t = trackers.get(census), i = census.residents.length;
  if (t && i === t.indexed) {
    row = t.track(row, encodeResident, i);
    moveMember(t, i, undefined, row.household);
    t.indexed++;
    t.housingRevision++;
  }
  census.residents.push(row);
  return row;
}

export function appendHousehold(census: Census, row: Household): Household {
  const t = trackers.get(census);
  if (t && census.households.length === t.indexedHomes) {
    row = t.track(row, JSON.stringify);
    t.indexedHomes++;
    t.housingRevision++;
    if (row.owner !== undefined || row.tenant) t.playerHomes?.push(row);
  }
  census.households.push(row);
  return row;
}

// Only reuse a partially scanned market if every row has a write barrier.
export function housingRevision(census: Census) {
  const t = trackers.get(census);
  return t && t.indexed === census.residents.length && t.indexedHomes === census.households.length
    ? t.housingRevision : undefined;
}

/** Read hot fields without re-entering the proxy. Writes still use the tracked row. */
export function householdView(census: Census, h: Household): Readonly<Household> {
  return (trackers.get(census)?.raw.get(h) as Household | undefined) ?? h;
}

/** Preserve census order for players with multiple homes. Only cache membership.
 *  Callers check the current owner, tenant and vacancy on the live rows. */
export function playerHomes(census: Census): readonly Household[] {
  const t = trackers.get(census);
  if (!t || t.indexedHomes !== census.households.length) return census.households;
  return t.playerHomes ??= census.households.filter(h => h.owner !== undefined || h.tenant);
}

// Births append to the census. Moves edit only the two affected families,
// keeping the original census order used when two drivers tie for a pickup.
function moveMember(tracker: Tracker, i: number, from: unknown, to: unknown): void {
  if (typeof from === 'number') {
    const family = tracker.households.get(from);
    const j = family?.indexOf(i) ?? -1;
    if (family && j >= 0) family.splice(j, 1);
  }
  if (typeof to !== 'number') return;
  let family = tracker.households.get(to);
  if (!family) tracker.households.set(to, family = []);
  let j = family.length;
  while (j && family[j - 1] > i) j--;
  family.splice(j, 0, i);
}

/** The tracked prefix stays in census order. New arrivals may have outside
 *  aliases, so check just that append-only tail live on every lookup. */
export function householdResidents(census: Census, id: number): Resident[] {
  const tracker = trackers.get(census);
  if (!tracker || census.residents.length < tracker.indexed) return census.residents.filter(r => r.household === id);
  const list = tracker.households.get(id)?.map(i => census.residents[i]) ?? [];
  for (let i = tracker.indexed; i < census.residents.length; i++) {
    const r = census.residents[i];
    if (r.household === id) list.push(r);
  }
  return list;
}

/** Read-only, live view for tight schedule tests. Never bind this view to
 *  an actor or change it. All writes still go through the tracked resident. */
export function residentView(census: Census, r: Resident): Readonly<Resident> {
  return (trackers.get(census)?.raw.get(r) as Resident | undefined) ?? r;
}

export function snapshotCensus(census: Census) {
  const tracker = trackers.get(census);
  if (!tracker) return;
  const frame: Frame = new Map();
  tracker.active.add(frame);
  return {
    rows<T extends object>(list: T[], copy: (row: T) => T): object[] {
      // The tracked prefix is append-only. Slice it now and resolve the
      // proxies during incremental encoding, off the capture tick.
      const rows = list.slice();
      const first = Object.is(list, census.residents) ? tracker.indexed : tracker.indexedHomes;
      for (let i = first; i < rows.length; i++) rows[i] = copy(rows[i]);
      return rows;
    },
    encode(row: object, resident: boolean): string {
      row = tracker.raw.get(row) ?? row;
      const known = frame.get(row) ?? tracker.cached.get(row);
      if (known !== undefined) return known;
      const text = resident ? encodeResident(row) : JSON.stringify(row);
      tracker.cached.set(row, text);
      return text;
    },
    close() { tracker.active.delete(frame); frame.clear(); },
  };
}
