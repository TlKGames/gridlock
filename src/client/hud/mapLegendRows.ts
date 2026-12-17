// The map legend's rows (hud/mapLegend.ts draws and switches them): one per kind of marker, with
// how many there are. Every name comes from the packs: a verb's from ServiceSpec.mapLabel (else the
// engine's generic name), a place's own icon from its MapIcon, the railway's from RailSpec.line.
import { tractorIcon, yardIcon } from './impoundIcon';
import { heavyImpound, impound } from '../../shared/world/impound';
import { PROPERTIES, RESERVES, RINK, RULES, SERVICES, STORY, STUDIOS } from '../../shared/packs';
import { rinks } from '../../shared/world/rinks';
import { worksIcon } from './worksMarks';
import { studioColor, studioStations } from '../../shared/world/studios';
import type { MapGroup, MapIcon, ServiceVerb } from '../../shared/packs/types';
import type { CityMap } from '../../shared/world/city';
import { BUS_COLOR, lineName, TRAIN_COLOR, trainGlyph } from './transitMap';
import { feederRoute } from '../../shared/world/busRoute';
import { CARD_ICON } from './cardMarks';
import { glyphCanvas } from './mapGlyphs';
import { iconKey, STUDIO_GLYPH, studioKey } from './mapPlaces';
import { FIELD_ICON, GRAIN_ICON, VOYAGE_ICON, MARINA_ICON, AIRPORT_ICON, BLIP_KIND, PLACE_ICON, type PlacePin, premisesIcon, reservePins, STATION_ICON, STATIONS, VERB_GROUP, verbLabel } from './placePins';
import { dot, house, phone } from './legendIcons';

const FONT = 'Bahnschrift, "Segoe UI", sans-serif';

export const GROUPS: [MapGroup, string][] = [
  ['shops', 'Shops and garages'], ['money', 'Money'], ['clubs', 'Clubs'], ['sights', 'Sights'], ['services', 'City services'], ['work', 'Work'],
  ['transport', 'Transport'], ['towing', 'Towing and recovery'], ['property', 'Property'], ['radio', 'Radio stations'], ['people', 'People'],
];

/** `kind`: what the search also matches (a place verb's generic name: Prestige Motors is a car dealer). */
export interface Row { key: string; label: string; icon: HTMLElement; group: MapGroup; kind?: string }

/** Every row the city has markers for, and the count beside each (`places`: hud/placePins.ts). */
export function legendRows(map: CityMap, places: PlacePin[], cards: boolean): { rows: Row[]; count: Map<string, number> } {
  const city = map.city;
  const count = new Map<string, number>();
  const add = (key: string) => count.set(key, (count.get(key) ?? 0) + 1);
  for (const p of places) add(p.key);
  // Places with their own icon (a saloon, the fish market) get their own row; other properties
  // are plain 'Property'.
  const icons = new Map<string, MapIcon>();
  let plain = 0;
  for (const p of city.properties) {
    const icon = PROPERTIES[p.spec].icon;
    if (!icon) { plain++; continue; }
    icons.set(icon.label, icon);
    add(iconKey(icon.label));
  }
  for (const lot of city.lots) { const icon = premisesIcon(lot); if (icon) icons.set(icon.label, icon); }
  if (rinks(city).length) icons.set(RINK.icon.label, RINK.icon); // the parks' skating rinks (placePins.ts)
  // Places with an icon of their own rather than their verb's (the state prison), and the kept
  // plots' sites (the livestock auction, the packing plant): each its own row.
  for (const s of city.services) { const icon = SERVICES[s.spec].icon; if (icon) icons.set(icon.label, icon); }
  for (const lot of reservePins(city)) { const icon = RESERVES[lot.reserve!].icon!; icons.set(icon.label, icon); }
  count.set('property', plain);
  count.set('yours', 0); // the big map counts them as they come (BigMap.draw)
  const line = lineName(city), rail = city.railway;
  const canvas = (i: { color: string; glyph: string }) => glyphCanvas(i.color, i.glyph, FONT) as HTMLElement;
  const rows: Row[] = [
    ...(Object.entries(PLACE_ICON) as [ServiceVerb | 'atm', typeof PLACE_ICON.atm][]).filter(([k]) => count.has(k))
      .map(([key, v]) => ({ key, label: verbLabel(key), icon: canvas(v), group: VERB_GROUP[key], kind: v.label })),
    ...(cards ? [{ key: 'cards', label: CARD_ICON.label, icon: dot(CARD_ICON.color, CARD_ICON.glyph), group: 'money' as const }] : []),
    { key: 'phones', label: RULES.jobPost === 'post' ? 'Job post with work' : 'Ringing payphone', icon: phone(), group: 'work' },
    ...(STORY.length ? [{ key: 'story', label: BLIP_KIND.story.label, icon: canvas(BLIP_KIND.story), group: 'work' as const }] : []),
    ...(PROPERTIES.some((p) => p.kind === 'business') ? [{ key: 'trouble', label: BLIP_KIND.trouble.label, icon: canvas(BLIP_KIND.trouble), group: 'property' as const }] : []),
    ...(feederRoute(city) ? [
      { key: 'busRoute', label: `${line} feeder route`, icon: dot(BUS_COLOR, '━'), group: 'transport' as const },
      { key: 'busStops', label: 'Bus stops', icon: dot(BUS_COLOR, '•'), group: 'transport' as const },
      { key: 'buses', label: 'In-service buses', icon: dot(BUS_COLOR, 'B'), group: 'transport' as const },
    ] : []),
    ...(count.has('wheat') ? [{ key: 'wheat', label: FIELD_ICON.label, icon: canvas(FIELD_ICON), group: 'work' as const },
      { key: 'grain', label: GRAIN_ICON.label, icon: canvas(GRAIN_ICON), group: 'work' as const }] : []),
    ...(count.has('voyage') ? [{ key: 'voyage', label: 'Bayhaven Loop', icon: canvas(VOYAGE_ICON), group: 'transport' as const }] : []),
    ...(count.has('marina') ? [{ key:'marina',label:MARINA_ICON.label,icon:canvas(MARINA_ICON),group:'transport' as const }] : []),
    ...(count.has('airport') ? [{ key: 'airport', label: 'Airport', icon: canvas(AIRPORT_ICON), group: 'transport' as const }] : []),
    ...(rail ? [
      { key: STATIONS, label: `${line} ${rail.spec.stationName.toLowerCase()}s`, icon: canvas(STATION_ICON), group: 'transport' as const },
      { key: 'trains', label: `${line} trains`, icon: dot(TRAIN_COLOR, trainGlyph(city)), group: 'transport' as const },
    ] : []),
    ...(impound(city) ? [
      { key: 'impound', label: 'Vehicle impound', icon: yardIcon(), group: 'towing' as const },
      { key: 'towTruck', label: 'Municipal flatbed', icon: yardIcon(true), group: 'towing' as const },
    ] : []),
    // The road crews' plows and sweepers as they drive (hud/worksMarks.ts).
    ...(city.services.some((p) => SERVICES[p.spec].roadCrew) ? [{ key: 'works', label: 'Plows and sweepers', icon: worksIcon(), group: 'services' as const }] : []),
    ...(heavyImpound(city) ? [
      { key: 'heavyYard', label: 'Heavy recovery yard', icon: yardIcon(false, true), group: 'towing' as const },
      { key: 'heavyTruck', label: 'Heavy wrecker', icon: yardIcon(true, true), group: 'towing' as const },
      { key: 'yardTractor', label: 'Yard tractor', icon: tractorIcon(), group: 'towing' as const },
    ] : []),
    ...[...icons.values()].map((i) => ({ key: iconKey(i.label), label: i.label, icon: canvas(i), group: i.group ?? 'property' })),
    { key: 'property', label: 'Property', icon: house(), group: 'property' },
    { key: 'yours', label: BLIP_KIND.yours.label, icon: canvas(BLIP_KIND.yours), group: 'property' },
    // Each studio its own row; a search finds it by any station broadcast there.
    ...(city.studios ?? []).map((s) => {
      const spec = STUDIOS[s.spec];
      return { key: studioKey(s.spec), label: spec.name, icon: dot(studioColor(spec), STUDIO_GLYPH), group: 'radio' as const, kind: `radio studio ${studioStations(spec).join(' ')}` };
    }),
    { key: 'players', label: 'Players', icon: dot('#ffffff', ''), group: 'people' },
  ];
  return { rows, count };
}
