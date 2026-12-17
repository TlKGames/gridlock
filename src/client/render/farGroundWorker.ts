import type { Landscape } from '../../shared/landscape';
// Install the room's pack before loading world code that derives constants from it.
import { installUniverse } from '../../shared/packs';
import { loadUniverse } from '../../universes';

async function makePainter(seed: number, universe: string, suburbanLayout?: 1 | 2, landscape?: Landscape) {
  installUniverse(await loadUniverse(universe));
  const [{ CityMap, generateCity }, { installTerrain }, { installWays }, { paintChunk }] = await Promise.all([
    import('../../shared/world/city'), import('../../shared/world/terrain'),
    import('../../shared/world/ways'), import('./groundPaint'),
  ]);
  const city = generateCity(seed, { suburbanLayout, landscape });
  installTerrain(city.terrain);
  installWays(city.ways);
  const map = new CityMap(city);
  const canvas = new OffscreenCanvas(1, 1);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  return (i: number, j: number) => {
    for (const _ of paintChunk(map, i, j, canvas, 1)) { /* finish the tile on this thread */ }
    return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  };
}

let painter: ReturnType<typeof makePainter> | undefined;
self.onmessage = async ({ data }: MessageEvent<{ seed: number; landscape?: Landscape; suburbanLayout?: 1 | 2; universe: string; i: number; j: number }>) => {
  try {
    painter ??= makePainter(data.seed, data.universe, data.suburbanLayout, data.landscape);
    const pixels = (await painter)(data.i, data.j);
    self.postMessage(pixels, { transfer: [pixels.buffer] });
  } catch {
    self.postMessage(null); // The game can still build terrain with the time-sliced painter.
  }
};
