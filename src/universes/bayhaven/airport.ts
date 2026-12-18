// Bayhaven's airport: a zone of its own (layout 'airport'; the engine's world/airportSite.ts and
// airportLots.ts lay it out), in the south-west corner on Gannet Point. One runway down the west
// coast, its south end at the sea wall, so airliners come in over the water.
import type { ZoneSpec } from '../../shared/packs/types';

export const AIRPORT_ZONE: ZoneSpec = {
  id: 'airport', name: 'Airport', mapColor: '#55606a', ground: '#6f8a58', sidewalk: '#a8a69e',
  lot: { min: 30, max: 60, setback: [2, 4], height: [8, 14], coverage: 0.5 }, layout: 'airport',
  airport: {
    name: 'Bayhaven International',
    axis: 'ns',
    // (South of the river there's about 650 m of coast.)
    runway: { length: 580, width: 40 },
    taxiway: { width: 20, offset: 70 },
    apron: { depth: 78, stands: 5, stand: 46 },
    terminal: { depth: 42, h: [6.1, 6.45], wall: ['#9aa6ae', '#8d9aa3'], roof: ['#5a6066', '#4f555b'] },
    tower: { size: 10, h: 38 },
    hangars: { count: 2, w: 48, d: 38, h: 14 },
    cargo: { count: 2, w: 44, d: 34, h: 11 },
    landside: { forecourt: 16, parking: 50 },
    fence: { color: '#8a8f86', h: 3 },
    fuel: { tanks: 3, d: 13, h: 11, color: '#d8d8d0' },
    // One in every two and a half hours or so (a couple of minutes' play), turned round in three or
    // four; down at 7° and up at 11°, so from the street they're coming down over the rooftops and
    // gone climbing.
    traffic: {
      fleet: [{ id: 'airliner_gannet', weight: 5 }, { id: 'airliner_coastal', weight: 3 }, { id: 'airliner_evergreen', weight: 2 }],
      every: 150, hours: [5.5, 23.5], turnaround: [150, 240], glide: 7, climb: 11,
      tug: 'pushback_tug', baggage: 'baggage_tractor', bowser: 'fuel_bowser',
      rampPay: { bags: 75, fuel: 150 },
      visitors: [3, 6],
    },
  },
  wall: ['#9aa6ae', '#a8aeb2', '#7e868c'], roof: ['#5a6066', '#4f555b'],
  trees: 0, parkingChance: 0, plazaChance: 0, pedDensity: 3,
  peds: [{ id: 'civilian', weight: 6 }, { id: 'business', weight: 5 }, { id: 'tourist', weight: 4 }, { id: 'cop', weight: 0.6 }],
  trafficDensity: 0.8,
  traffic: [{ id: 'taxi', weight: 8 }, { id: 'sedan', weight: 6 }, { id: 'suv', weight: 4 }, { id: 'minivan', weight: 3 }, { id: 'bus', weight: 2 }, { id: 'limo', weight: 1 }, { id: 'police', weight: 1 }],
  parked: [{ id: 'sedan', weight: 8 }, { id: 'compact', weight: 5 }, { id: 'suv', weight: 5 }, { id: 'hatchback', weight: 4 }, { id: 'minivan', weight: 3 }, { id: 'wagon', weight: 2 }],
  parkedDensity: 0.5, roadDrop: 0, windows: 0.6,
};
