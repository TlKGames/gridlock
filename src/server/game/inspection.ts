import { impoundAt } from '../../shared/world/impound';
import { formatGameTimeRange } from '../../shared/gameTime';
import { activity } from './activity';
import { counterClosed, HOURS_LABEL } from '../../shared/shopHours';
import { groundOf } from '../../shared/world/levels';
import type { Building } from '../../shared/world/cityTypes';
import { carLevel } from './vehicleLocks';
import { vehicleAccess } from './vehicleAccess';
import { DISTRICTS, FIXTURES, PROPERTIES, RULES, SERVICES, VEHICLES, vehicleIndex } from '../../shared/packs';
import { PF, type Inspection } from '../../shared/protocol';
import { activeJob, type Census, type Household, type Job, type Resident } from './census';
import { feelingWords } from './feelings';
import { firmOf, firmRows } from './firms';
import { homePrice } from './housing';
import { relation, relatives } from './kinship';
import { professionOf, residentTitle } from './professions';
import type { Ped } from './entities';
import type { World } from './world';


function address(w: World, id: number): string {
  const lot = w.city.lots[id];
  if (!lot) return 'Unknown';
  const district = (w.city.geography?.districts ?? DISTRICTS)[w.city.blocks[lot.block].district]?.name;
  const site = w.city.services.find(s => s.lot === id);
  const yard = impoundAt(w.city,id);
  const place = site?.name ?? (yard ? (yard.tractorStand ? 'Heavy recovery yard' : 'Vehicle impound') : undefined) ?? lot.name ?? (lot.service === undefined ? undefined : SERVICES[lot.service]?.name);
  // A camp under the L has no lot number anyone would know it by.
  return [place, district, lot.use === 'camp' ? '' : 'Lot ' + id].filter(Boolean).join(', ');
}

function householdVehicles(w: World, house: Household): string[] {
  return Array.from(w.registry.owned('house:' + house.id) ?? [], car =>
    VEHICLES.find(model => model.id === car.model)?.name ?? car.model);
}

/** Someone as listed among a person's family: name, what they are to them, age, and if they've died. */
const kinLabel = (r: Resident, as?: string) => (r.identity?.name ?? 'Unknown') +
  (as || r.age !== undefined ? ' (' + [as, r.age !== undefined && !r.deceased ? String(r.age) : undefined, r.deceased ? (r.moved ? 'moved away' : 'deceased') : undefined].filter(Boolean).join(', ') + ')' : '');

function householdRows(w: World, census: Census, house: Household, person?: Resident): Inspection['rows'] {
  const home = census.residents.filter(r => r.household === house.id && r !== person);
  const kin = person ? relatives(census, person) : [];
  const family = home.map(r => kinLabel(r, person && relation(census, person, r)));
  const away = kin.filter(k => k.r.household !== house.id).map(k => kinLabel(k.r, k.as));
  const vehicles = householdVehicles(w, house);
  return [
    ['Family', family.join(', ') || 'No other household members'],
    ...(away.length ? [['Relatives', away.join(', ')]] as Inspection['rows'] : []),
    // A spot in a camp under the L (world/camps.ts) is no address: just the camp.
    ['Home', address(w, house.lot) + (w.city.lots[house.lot]?.use === 'camp' ? '' : ', unit ' + house.unit)],
    ['Household vehicles', vehicles.join(', ') || 'None'],
  ];
}

/** One of someone's jobs: what they are there, where (their firm, for their first), and the hours. */
function jobLine(w: World, census: Census, r: Resident, job: Job): string {
  const first = job === r.job;
  const title = job.title ?? (job.role === 'clerk' ? 'Clerk' : first ? professionOf(r)?.title : undefined);
  return (title ? title + ' · ' : '') + ((first && firmOf(census, r)?.name) || address(w, job.lot)) + ' · ' +
    formatGameTimeRange(job.start, job.start + job.duration);
}

function personRows(w: World, census: Census, p: Ped, viewer?: string): Inspection['rows'] {
  const visitor = p.outside;
  if (visitor?.job) {
    const r = visitor, job = visitor.job;
    return [['Activity', (p.commute?.lot ?? 0) < 0 ? 'Returning home' : p.arrivedAt === job.lot ? 'At work' : r.mode ? 'Heading to work' : 'Walking to work'],
      ['Job', jobLine(w, census, r, job)], ['Home', r.origin], ['Entry', r.gateway ?? r.entry], ...(r.mode ? [['Travel', r.mode === 'bus' ? 'Bus and train' : r.mode] as [string, string]] : []),
      ['Age', String(r.age)], ['Gender', r.identity?.gender === 'female' ? 'Female' : 'Male']];
  }
  const r = p.resident, house = r && census.households[r.household - 1];
  const gender = r?.identity?.gender ?? p.npcGender;
  // Two jobs: the one they're at (or on their way to) now, then the other.
  const job = r && (activeJob(r, w.gameMinutes) ?? r.job), other = r && job && (job === r.job ? r.side : r.job);
  const towOperator = w.vehicles.get(p.vehicle)?.recoveryDriver === p.id;
  const title = residentTitle(r);
  const rows: Inspection['rows'] = [
    ['Activity', activity(w, p)],
    ['Gender', gender === 'male' ? 'Male' : gender === 'female' ? 'Female' : 'Unknown'],
    ...(r?.age !== undefined ? [['Age', String(r.age)]] as Inspection['rows'] : []),
    ['Job', r && job ? jobLine(w, census, r, job)
      : towOperator ? 'Tow operator' : r ? title ?? 'No assigned job' : p.spec.name],
    ...(r && other ? [['Second job', jobLine(w, census, r, other)]] as Inspection['rows'] : []),
  ];
  const visible = p.residentFlags ?? 0;
  if (visible & PF.limp) rows.push(['Walk', 'Limp']);
  if (visible & PF.patch) rows.push(['Appearance', 'Eye patch']);
  if (visible & PF.leftHandAbsent) rows.push(['Appearance', 'Missing left hand']);
  if (r?.arrived) rows.push(['Moved here', r.arrived]);
  const feeling = r && feelingWords(r, viewer);
  if (feeling) rows.push(['About you', feeling]);
  if (r?.history?.length) rows.push(['Lately', r.history.slice(-3).join('; ')]);
  if (!house) return [...rows, ['Family', 'Unknown'], ['Home', 'Unknown'], ['Household vehicles', 'Unknown']];
  return [...rows, ...householdRows(w, census, house, r)];
}

export function inspectEntity(w: World, census: Census, id: number, viewer?: string): Inspection | null {
  const p = w.peds.get(id);
  if (p) return p.player ? null : { title: p.outside ? [p.npcName, p.outside.job?.title, 'from ' + p.outside.origin].join(' · ') : p.npcName ?? p.spec.name, rows: personRows(w, census, p, viewer) };
  const v = w.vehicles.get(id);
  if (!v) return null;
  const reg = w.registry.get(v), driver = w.peds.get(v.seats[0]);
  const house = reg?.owner.startsWith('house:') ? census.households[Number(reg.owner.slice(6)) - 1] : undefined;
  const owner = v.stationLot !== undefined ? address(w,v.stationLot) : v.recoveryDriver ? (v.spec.id !== 'towtruck' ? 'Heavy recovery yard' : 'Vehicle impound') : house ? (house.surname ?? 'Resident') + ' household' :
    reg?.owner.startsWith('player:') ? 'Player-owned' : 'No recorded owner';
  const rows: Inspection['rows'] = [['Owner', owner], ['Driver', driver?.player?.name ?? driver?.npcName ?? (driver ? driver.spec.name : 'Unoccupied')]];
  if (viewer && v.spec.movement === 'wheels' && v.spec.seats && !v.feeder) {
    const me = [...w.players.values()].find(pl => pl.ownerKey === viewer);
    const ped = me && w.peds.get(me.pid);
    if (ped) {
      const access = vehicleAccess(w, ped, v);
      if (me && v.spec.price > 0) {
        rows.push(['Your skills', 'Lockpicking ' + carLevel(me.skills.lockpicking) + ' · Hot-wiring ' + carLevel(me.skills.hotwiring)]);
      }
      rows.push(['Driver access', access.reason ?? (access.role === 'owner' ? 'Registered owner' :
        access.role === 'key' ? 'Matching key' : access.role === 'stranger' ? 'Unauthorized' : 'Assigned driver')]);
    }
  }
  if (driver && !driver.player) rows.push(...personRows(w, census, driver, viewer));
  else {
    rows.push(['Activity', v.wrecked ? 'Wrecked' : v.towedBy ? 'Being towed' : driver ? 'Player driving' :
      reg?.impoundBay !== undefined ? 'Impounded' : v.spot >= 0 || reg?.slot ? 'Parked' : 'Unoccupied']);
    if (house) rows.push(...householdRows(w, census, house));
  }
  return { title: v.spec.name, rows };
}

const buildingNames: Record<Building['kind'], string> = {
  house: 'House', block: 'Building', tower: 'Tower', warehouse: 'Warehouse', hangar: 'Hangar',
};

export function inspectBuilding(w: World, census: Census, id: number, observer: Ped,
    propertyOwner: (propertyId: number) => string | undefined, ownerName?: (key: string) => string): Inspection | null {
  if (!w.map.hasLot(id)) return null;
  const lot = w.city.lots[id], building = lot.building;
  const pos = w.pedPos(observer), at = groundOf(pos.x, pos.y), r = lot.rect;
  const dx = Math.max(r.x0 - at.x, 0, at.x - r.x1), dy = Math.max(r.y0 - at.y, 0, at.y - r.y1);
  if (dx * dx + dy * dy > RULES.interestRadius ** 2) return null;

  const structures = w.city.fixtures.flatMap(f => f.lot === id && FIXTURES[f.spec].buildingName ? [FIXTURES[f.spec].buildingName!] : []);
  if (!building && !structures.length) return null;
  const service = lot.service === undefined ? undefined : SERVICES[lot.service];
  const property = lot.property === undefined ? undefined : PROPERTIES[lot.property];
  const homes = census.households.filter(h => h.lot === id && !h.gone);
  const title = service?.name ?? property?.name ?? (!building ? (structures.length === 1 ? structures[0] : 'Outbuildings') :
    building.kind === 'block' && homes.length ? 'Apartment building' : buildingNames[building.kind]);
  const rows: Inspection['rows'] = [['Address', (w.city.geography?.districts ?? DISTRICTS)[w.city.blocks[lot.block].district].name + ' · Lot ' + id]];
  const outbuildings = structures.filter(name => name !== title);
  if (outbuildings.length) rows.push(['On this lot', outbuildings.join(', ')]);
  if (property && lot.propertyId !== undefined) {
    const owner = propertyOwner(lot.propertyId);
    if (owner) rows.push(['Owner', owner]);
    else rows.push(['For sale', '$' + property.price.toLocaleString('en-US')]);
    if (property.garage) rows.push(['Garage', property.garage + (property.garage === 1 ? ' space' : ' spaces')]);
  }
  // What it's worth (Sellestimate): the property, the house, or an apartment in the building on average.
  const est = w.estimates, di = est?.districtOf(id) ?? 0;
  if (est && property) rows.push([RULES.listings.estimateName, '$' + est.value(property.price, di, est.extra(0, property.kind === 'business' ? property.income * 24 : 0)).toLocaleString('en-US')]);
  else if (est && homes.length) {
    const each = homes.reduce((sum, h) => sum + est.value(homePrice(w.city, census, h), di), 0) / homes.length;
    rows.push([RULES.listings.estimateName, '$' + (Math.round(each / 500) * 500).toLocaleString('en-US') + (homes.length > 1 ? ' an apartment' : '')]);
  }
  const hours = service?.counterHours ?? property?.counterHours;
  if (hours) rows.push(['Counter hours', (counterClosed(hours, w.gameMinutes) ? 'Closed' : 'Open') + ' · ' + HOURS_LABEL[hours]]);

  const fleet = new Map<string, number>();
  for (const unit of w.services?.units ?? []) if (unit.lot === id) {
    const model = VEHICLES[vehicleIndex(unit.model)].name;
    fleet.set(model, (fleet.get(model) ?? 0) + 1);
  }
  if (fleet.size) rows.push(['Service hours', HOURS_LABEL.continuous], ['Assigned vehicles', [...fleet].map(([name, count]) => count + ' × ' + name).join(', ')]);

  const residents = new Map(homes.map(h => [h.id, [] as string[]]));
  const shifts = new Map<string, { start: number; current: boolean; people: string[] }>();
  let employees = 0, filled = 0;
  for (const person of census.residents) {
    if (person.deceased) continue;
    // Their job here: their first, or their second.
    const household = residents.get(person.household), job = person.job?.lot === id ? person.job : person.side?.lot === id ? person.side : undefined;
    if (!household && !job) continue;
    const name = person.identity?.name ?? 'Resident #' + person.id;
    household?.push(name);
    if (!job) continue;
    employees++;
    filled += Number(person.job?.lot === id) + Number(person.side?.lot === id);
    const hours = formatGameTimeRange(job.start, job.start + job.duration);
    let shift = shifts.get(hours);
    if (!shift) {
      shift = { start: job.start, current: (w.gameMinutes - job.start + 1440) % 1440 < job.duration, people: [] };
      shifts.set(hours, shift);
    }
    const role = job.title ?? (job.role === 'clerk' ? 'Clerk' : undefined);
    shift.people.push(role ? name + ' (' + role + ')' : name);
  }
  for (const visitor of census.outside ?? []) {
    const job = visitor.job;
    if (!job || job.lot !== id || visitor.deceased) continue;
    employees++; filled++;
    const hours = formatGameTimeRange(job.start, job.start + job.duration);
    const shift = shifts.get(hours) ?? { start: job.start, current: (w.gameMinutes - job.start + 1440) % 1440 < job.duration, people: [] as string[] };
    shift.people.push(visitor.identity!.name + ' (' + job.title + ', from ' + visitor.origin + ')');
    shifts.set(hours, shift);
  }
  for (const home of homes) {
    const label = homes.length === 1 ? 'Residents' : 'Unit ' + home.unit;
    const people = residents.get(home.id)!.join(', ');
    rows.push([label, home.owner ? 'Home of ' + (ownerName?.(home.owner) ?? 'a player') :
      home.sale ? 'For sale · $' + home.sale.price.toLocaleString('en-US') : people || 'No current residents']);
    const vehicles = householdVehicles(w, home);
    if (vehicles.length) rows.push([homes.length === 1 ? 'Household vehicles' : 'Unit ' + home.unit + ' vehicles', vehicles.join(', ')]);
  }
  rows.push(...firmRows(census, id, key => ownerName?.(key) ?? 'a player'));
  if (lot.airport && w.services) {
    let assigned = 0, total = 0;
    for (const c of w.services.airport) if (c.lot === id) {
      const post = w.services.posts.get(id + '/' + c.duty)!;
      total += post.starts.length;
      assigned += post.staff.filter(r => r && !r.deceased).length;
    }
    if (total) rows.push(['Airport shifts', assigned + ' of ' + total + ' filled']);
  }
  const positions = census.addresses.find(a => a.lot === id)?.jobs ?? 0;
  if (employees || positions) {
    if (positions > filled) rows.push(['Staffing', `Short-staffed · ${positions - filled} open of ${positions} positions`]);
    rows.push(['Employees', String(employees)]);
    const ordered = [...shifts].sort(([,a], [,b]) => Number(b.current) - Number(a.current) || a.start - b.start);
    for (const [hours, shift] of ordered) rows.push([hours + (shift.current ? ' (now)' : ''), shift.people.join(', ')]);
  }
  return { title, rows };
}
