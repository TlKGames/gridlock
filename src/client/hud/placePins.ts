import { plots } from '../../shared/cultivation';
import { port } from '../../shared/voyage';
import { marinaSites,at,LANE } from '../../shared/world/marinas';
// The fixed places both maps pin (hud/bigMap.ts, hud/minimap.ts), each under its legend toggle:
// every service by its verb's icon, ATMs, radio studios, a harbor's premises that no property has
// taken (the fish market: ZoneSpec.premises' icon), and the railway's stations. The names come
// from the packs (ServiceSpec.mapLabel, MapIcon, RailSpec); the engine owns only the generic icon
// per verb.
import { flightDesk } from '../../shared/sim/trainer';
import { RESERVES, RINK, SERVICES, STUDIOS, ZONES } from '../../shared/packs';
import { rinks } from '../../shared/world/rinks';
import type { MapGroup, MapIcon, ServiceVerb } from '../../shared/packs/types';
import type { Atm } from '../../shared/world/atms';
import type { City, Lot } from '../../shared/world/cityTypes';
import { studioColor, studioStations } from '../../shared/world/studios';
import type { CardVenue } from '../../shared/world/tables';
import { iconKey, STUDIO_GLYPH, studioKey } from './mapPlaces';
import { TRAIN_COLOR } from './transitMap';

/** Every service verb's map icon (typed by the verbs, so a new verb can't go without one), with
 *  the engine's generic name for it. */
export const PLACE_ICON: Record<ServiceVerb | 'atm', { color: string; label: string; glyph: string }> = {
  casino: { color: '#d9b53a', label: 'Casino', glyph: '♠' },
  depot: { color: '#f08a24', label: 'Delivery depot', glyph: 'W' },
  gunshop: { color: '#ff4a3d', label: 'Gun shop', glyph: 'G' },
  dealer: { color: '#4fa3ff', label: 'Car dealer', glyph: 'D' },
  respray: { color: '#ffd34f', label: 'Paint & body', glyph: 'P' },
  mechanic: { color: '#6fb6ff', label: 'Mechanic', glyph: 'R' },
  chopshop: { color: '#ff9a3c', label: 'Chop shop', glyph: 'C' },
  pawnshop: { color: '#d4a64a', label: 'Pawn shop', glyph: '◎' },
  hospital: { color: '#ffffff', label: 'Hospital', glyph: '+' },
  police: { color: '#5a7dff', label: 'Police', glyph: '★' },
  fire: { color: '#c0303a', label: 'Fire station', glyph: 'F' },
  helipad: { color: '#e8e8e8', label: 'Heliport', glyph: 'H' },
  military: { color: '#7fa05a', label: 'Military base', glyph: 'M' },
  bank: { color: '#3fbf7f', label: 'Bank', glyph: '$' },
  gas: { color: '#ff7a45', label: 'Gas station', glyph: '⛽' },
  atm: { color: '#8fe0b0', label: 'ATM', glyph: 'A' },
  zoo: { color: '#9ccf4a', label: 'Zoo', glyph: 'Z' },
  jail: { color: '#8a93a6', label: 'Jail', glyph: 'J' },
  ranch: { color: '#c98a4a', label: 'Ranch', glyph: 'shoe' },
  knacker: { color: '#9a6a4a', label: 'Glue works', glyph: 'K' },
  saddlery: { color: '#b0824a', label: 'Feed & tack', glyph: 'T' },
  court: { color: '#c8b88a', label: 'Courthouse', glyph: 'scales' },
  city_hall: { color: '#b8c4d8', label: 'City hall', glyph: '▲' },
  post_office: { color: '#d8453a', label: 'Post office', glyph: 'letter' },
  newspaper: { color: '#d8d8d0', label: 'Newspaper', glyph: 'N' },
  bail_bonds: { color: '#e0c050', label: 'Bail bonds', glyph: 'B' },
  lawyer: { color: '#a08ad0', label: 'Lawyer', glyph: 'L' },
  junkyard: { color: '#a8865a', label: 'Junkyard', glyph: 'Y' },
  school: { color: '#f2c14a', label: 'School', glyph: 'S' },
  childrens_home: { color: '#f29ac0', label: "Children's home", glyph: '♡' },
  yard: { color: '#e8731a', label: 'Works yard', glyph: 'W' },
  raceway: { color: '#e8742a', label: 'Speedway', glyph: '⚑' },
};

/** Each place verb's legend group (a new verb has to be given one). */
export const VERB_GROUP: Record<ServiceVerb | 'atm', MapGroup> = {
  gunshop: 'shops', dealer: 'shops', respray: 'shops', mechanic: 'shops', chopshop: 'shops', gas: 'shops', pawnshop: 'shops',
  bank: 'money', atm: 'money', casino: 'money',
  hospital: 'services', police: 'services', fire: 'services', military: 'services', jail: 'services',
  helipad: 'transport', depot: 'work', zoo: 'sights', ranch: 'shops', knacker: 'work', saddlery: 'shops',
  court: 'services', city_hall: 'services', post_office: 'services', newspaper: 'work', bail_bonds: 'services', lawyer: 'services',
  junkyard: 'sights', school: 'services', childrens_home: 'services', yard: 'services', raceway: 'sights',
};

/** What the legend calls every place with a verb: the universe's name for it (the first service
 *  that sets ServiceSpec.mapLabel: Redrock's "Gunsmith"), else the engine's generic one. */
export function verbLabel(verb: ServiceVerb | 'atm'): string {
  return SERVICES.find((s) => s.verb === verb && s.mapLabel)?.mapLabel ?? PLACE_ICON[verb].label;
}

/** A harbor lot's premises icon (the fish market's), unless a property has taken the lot (it
 *  shows its own pin). */
export function premisesIcon(lot: Lot): MapIcon | undefined {
  if (lot.premises === undefined || lot.property !== undefined) return undefined;
  return ZONES[lot.zone]?.premises?.[lot.premises]?.icon;
}

/** The first lot of each kept plot whose reserve has a map icon (ReserveSpec.icon). */
export function reservePins(city: City): Lot[] {
  const seen = new Set<number>();
  return city.lots.filter((l) => l.reserve !== undefined && RESERVES[l.reserve]?.icon && !seen.has(l.reserve) && !!seen.add(l.reserve));
}

/** The railway stations' legend toggle and pin; an airport's (at its terminal). */
export const FIELD_ICON = { color: '#ebc16a', glyph: 'W', label: 'Wheat field' };
export const GRAIN_ICON = { color: '#9bce87', glyph: 'G', label: 'Grain buyer' };
export const VOYAGE_ICON = { color: '#87e0ff', glyph: 'V', label: 'Bayhaven Loop · Tickets and shifts on the hour' };
export const MARINA_ICON={color:'#50d9cf',glyph:'anchor',label:'Public marina'};
export const STATIONS = 'stations';
export const STATION_ICON = { color: TRAIN_COLOR, glyph: 'train' };
export const AIRPORT_ICON = { color: '#9fc8ff', glyph: '✈' };

/** Story mission starts, your businesses in trouble, the homes and firms you bought on the phone
 *  (a firm's pin: FIRM_GLYPH): their legend toggles and pins. */
export const BLIP_KIND = {
  story: { label: 'Story mission start', glyph: '!', color: '#c9a0ff' },
  trouble: { label: 'Business in trouble', glyph: '✕', color: '#ff3b30' },
  yours: { label: 'Your homes & firms', glyph: '⌂', color: '#6fe08a' },
} as const;
export const FIRM_GLYPH = '◆';

export interface PlacePin { key: string; x: number; y: number; color: string; glyph: string; label: string; r?: number }

/** Every fixed pin in the city. `rooms`: card rooms with their own pin (a casino's floor), whose
 *  games go on its hover label. */
export function placePins(city: City, atms: Atm[], rooms: CardVenue[]): PlacePin[] {
  const out: PlacePin[] = [];
  for (const s of city.services) {
    // Its own icon (ServiceSpec.icon), else its verb's.
    const spec = SERVICES[s.spec], own = spec.icon, icon = own ?? PLACE_ICON[spec.verb];
    const floor = rooms.find((v) => Math.hypot(v.x - s.x, v.y - s.y) < 1);
    out.push({ key: own ? iconKey(own.label) : spec.verb, x: s.x, y: s.y, color: icon.color, glyph: icon.glyph, label: floor ? [s.name, ...floor.games].join('\n') : s.name });
  }
  // Sites on the plots kept for them (ReserveSpec.icon): one pin each, mid-plot.
  for (const lot of reservePins(city)) {
    const icon = RESERVES[lot.reserve!].icon!;
    out.push({ key: iconKey(icon.label), x: (lot.rect.x0 + lot.rect.x1) / 2, y: (lot.rect.y0 + lot.rect.y1) / 2, color: icon.color, glyph: icon.glyph, label: icon.label, r: 8.5 });
  }
  for (const a of atms) out.push({ key: 'atm', x: a.x, y: a.y, color: PLACE_ICON.atm.color, glyph: PLACE_ICON.atm.glyph, label: 'ATM', r: 6.5 });
  // Radio studios: in the station's color (or the shared building's); the label lists what's
  // broadcast there.
  for (const s of city.studios ?? []) {
    const spec = STUDIOS[s.spec], stations = studioStations(spec);
    out.push({ key: studioKey(s.spec), x: s.x, y: s.y, color: studioColor(spec), glyph: STUDIO_GLYPH,
      label: stations.length > 1 || stations[0] !== spec.name ? [spec.name, ...stations].join('\n') : spec.name });
  }
  for (const lot of city.lots) {
    const icon = premisesIcon(lot);
    if (!icon) continue;
    const at = lot.door ?? { x: (lot.rect.x0 + lot.rect.x1) / 2, y: (lot.rect.y0 + lot.rect.y1) / 2 };
    out.push({ key: iconKey(icon.label), x: at.x, y: at.y, color: icon.color, glyph: icon.glyph, label: lot.name ?? icon.label, r: 8.5 });
  }
  // The parks' skating rinks, at the skate hut (world/rinks.ts).
  for (const r of rinks(city)) out.push({ key: iconKey(RINK.icon.label), x: r.hut.x, y: r.hut.y, color: RINK.icon.color, glyph: RINK.icon.glyph, label: RINK.name, r: 8.5 });
  const pier = port(city);
  if (pier) out.push({ key: 'voyage', ...pier, ...VOYAGE_ICON });
  for (const plot of plots(city)) {
    out.push({ key: 'wheat', ...plot.center, ...FIELD_ICON });
    out.push({ key: 'grain', ...plot.buyer, ...GRAIN_ICON });
  }
  if(city.landscape)for(const m of marinaSites(city)){
    out.push({key:'marina',...at(m,LANE,2),...MARINA_ICON,label:m.name+' Marina · Skiff ramp and slips'});
  }
  for (const a of city.airports ?? []) {
    const t = city.lots.find((l) => l.airport === 'terminal' && l.block === a.block);
    const at = t ? t.door ?? { x: (t.rect.x0 + t.rect.x1) / 2, y: (t.rect.y0 + t.rect.y1) / 2 } : { x: (a.site.x0 + a.site.x1) / 2, y: (a.site.y0 + a.site.y1) / 2 };
    out.push({ key: 'airport', x: at.x, y: at.y, ...AIRPORT_ICON, label: a.name + (flightDesk(city,a) ? ' · Flight school' : '') });
  }
  const rail = city.railway;
  for (const st of rail?.stations ?? []) {
    out.push({ key: STATIONS, x: rail!.axis === 'h' ? st.a : rail!.pos, y: rail!.axis === 'h' ? rail!.pos : st.a, ...STATION_ICON, label: st.name });
  }
  return out;
}
