import type { ItemSpec } from '../../shared/packs/types';

const stock = (id: string, name: string, price: number, weight: number, aperture: number, powers: number[], tracking = false): ItemSpec => ({
  id, name, price, weight, value: Math.floor(price * 0.55), sold: ['verb:pawnshop'],
  optic: { aperture, powers, tracking }, found: { trunk: tracking ? 0.015 : 0.1 },
});

export const OPTICS = [
  stock('optic_field', 'Kestrel field binoculars', 95, 0.8, 42, [3, 6, 8]),
  stock('optic_reef', 'Reef 80 refractor', 360, 3.4, 80, [4, 12, 24]),
  stock('optic_dob', 'Pelican 200 Dobsonian', 960, 12, 200, [8, 24, 48]),
  stock('optic_auto', 'Meridian GoTo 150', 1850, 7, 150, [5, 16, 40], true),
];
