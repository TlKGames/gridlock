// The game's local solar clock, with the same seasonal rotation as the star catalog.
// Directions are unit vectors: east +x, up +y, north -z. No renderer or wall clock.
import { calendarSpec, dateOf, type CalendarSpec } from './calendar';
import { SOLSTICE } from './daylight';

const TAU = 2 * Math.PI, DEG = Math.PI / 180;
export const LUNATION = 29.530588;
export interface Direction { x: number; y: number; z: number }
export const sidereal = (yearT: number, hour: number) => TAU * (0.75 + yearT + SOLSTICE + (hour - 12) / 24);
export const PLANETS = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'] as const;
type Planet = typeof PLANETS[number];
type Orbit = [number, number, number, number, number, number, number];
// Simplified J2000 elements from https://ssd.jpl.nasa.gov/planets/approx_pos.html
// a, e, inclination, mean longitude, longitude per century, perihelion, ascending node.
// Only longitude advances. These are game approximations, not navigation data.
const orbits: Record<Planet | 'Earth', Orbit> = {
  Mercury: [0.3871, 0.20564, 7.005, 252.2503, 149472.6741, 77.458, 48.331],
  Venus: [0.72334, 0.00678, 3.395, 181.9791, 58517.8154, 131.602, 76.68],
  Earth: [1, 0.01671, 0, 100.4646, 35999.37245, 102.938, 0],
  Mars: [1.52371, 0.09339, 1.85, -4.5534, 19140.3027, -23.944, 49.56],
  Jupiter: [5.20289, 0.04839, 1.304, 34.3964, 3034.7461, 14.728, 100.474],
  Saturn: [9.53668, 0.05386, 2.486, 49.9542, 1222.4936, 92.599, 113.662],
};

function orbit([a, e, inc, base, rate, peri, node]: Orbit, centuries: number): Direction {
  const mean = ((base + rate * centuries - peri) % 360) * DEG;
  let E = mean;
  for (let i = 0; i < 4; i++) E -= (E - e * Math.sin(E) - mean) / (1 - e * Math.cos(E));
  const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const w = (peri - node) * DEG, n = node * DEG;
  const u = x * Math.cos(w) - y * Math.sin(w), v = x * Math.sin(w) + y * Math.cos(w);
  const b = v * Math.cos(inc * DEG);
  return { x: u * Math.cos(n) - b * Math.sin(n), y: u * Math.sin(n) + b * Math.cos(n), z: v * Math.sin(inc * DEG) };
}

export function nightSky(day: number, minutes: number, latitude: number, calendar: CalendarSpec = calendarSpec()) {
  const { year, yearT } = dateOf(day, minutes, calendar);
  const lst = sidereal(yearT, minutes / 60), phi = latitude * DEG, tilt = 23.44 * DEG;
  // Rotate ecliptic coordinates to the same local frame as the stars.
  function local(x: number, y: number, z: number): Direction {
    const eq = y * Math.cos(tilt) - z * Math.sin(tilt), pole = y * Math.sin(tilt) + z * Math.cos(tilt);
    const south = x * Math.cos(lst) + eq * Math.sin(lst);
    return { x: eq * Math.cos(lst) - x * Math.sin(lst), y: south * Math.cos(phi) + pole * Math.sin(phi),
      z: south * Math.sin(phi) - pole * Math.cos(phi) };
  }
  // The planets follow the world's year, even on compressed calendars.
  const time = (year - 2000 + yearT - 0.5 / 365.25) / 100;
  const earth = orbit(orbits.Earth, time);
  const planets = PLANETS.map(name => {
    const p = orbit(orbits[name], time);
    const x = p.x - earth.x, y = p.y - earth.y, z = p.z - earth.z, au = Math.hypot(x, y, z);
    return { name, au, direction: local(x / au, y / au, z / au) };
  });
  // Keep a lunation in elapsed game days. Mean new moon near 6 January 2000.
  const days = (Date.UTC(calendar.start.year, calendar.start.month - 1, 1) - Date.UTC(2000, 0, 1)) / 86400000 + day + minutes / 1440;
  const cycles = (days - 5.76) / LUNATION, phase = cycles - Math.floor(cycles);
  const angle = TAU * phase, longitude = Math.atan2(-earth.y, -earth.x);
  const sun = local(Math.cos(longitude), Math.sin(longitude), 0);
  const lon = longitude + angle, lat = 5.145 * DEG * Math.sin(lon - (125.04 - 0.052954 * days) * DEG);
  const direction = local(Math.cos(lon) * Math.cos(lat), Math.sin(lon) * Math.cos(lat), Math.sin(lat));
  const moon = { direction, phase, illuminated: (1 - Math.cos(angle) * Math.cos(lat)) / 2 };
  return { moon, sun, planets };
}
export type NightSky = ReturnType<typeof nightSky>;

const fade = (v: number) => {
  const t = Math.min(1, Math.max(0, v));
  return t * t * (3 - 2 * t);
};
export function moonVisibility(s: NightSky, grey: number): number {
  return fade(s.moon.direction.y / 0.12) * (1 - fade(grey / 0.84));
}

/** A small fill for unlit ground. Never change the clock used by street lights. */
export function moonFill(s: NightSky, night: number, grey: number): number {
  return 0.12 * fade(night) * moonVisibility(s, grey) * s.moon.illuminated ** 2 * fade(s.moon.direction.y / 0.75);
}
