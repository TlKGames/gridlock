// Pictures of things in the inventory: each item's or gun's model (packs ITEMS / WEAPONS `model`), a
// gun with the parts fitted to it (render/gunBuild.ts), drawn once in the shape of the cells it takes
// and kept (render/weaponStage.ts).
import type { GearItem } from '../../../shared/gearView';

import { itemIndex, WEAPONS } from '../../../shared/packs';
import { gunWithParts } from '../../render/gunBuild';
import { weaponThumbs } from '../../render/weaponStage';
import { fishPicture } from '../fieldArt';
import { catchSpecies } from '../../render/fishModels';
import starter from './starterIcon.json';
import { specOf } from './view';

/** Pixels a cell in a picture (drawn sharper than shown). */
const PX = 72;

type Thing = Pick<GearItem, 'id' | 'gun' | 'parts'>;

const made = new Map<string, string>();
const keyOf = (t: Thing) => `inv:${t.gun ? 'g' : 'i'}:${t.id}${t.gun && t.parts?.length ? `:${t.parts.join(',')}` : ''}`;

/** The picture of each of these things, as an image URL ('' if it has no model). */
export function iconsFor(things: Thing[]): (t: Thing) => string {
  const list:Parameters<typeof weaponThumbs>[0]=[];
  for (const t of things) {
    const key = keyOf(t);
    if (made.has(key)) continue;
    const species=catchSpecies(t.id);
    if(species>=0){made.set(key,fishPicture(species));continue;}
    const s = specOf(t);
    if (!s.model?.length) { made.set(key, ''); continue; }
    // Reuse the original Bayhaven starter render without creating a second WebGL
    // context during join. Different models, dimensions and fitted gear render live.
    if (t.gun && !t.parts?.length && t.id === starter.id &&
        s.cells[0] * PX === starter.width && s.cells[1] * PX === starter.height &&
        JSON.stringify(s.model) === starter.model) {
      made.set(key, starter.url);
      continue;
    }
    const fitted = t.gun && t.parts?.length ? t.parts.map(itemIndex).filter((i) => i >= 0) : [];
    if (!list.some((x) => x.key === key)) list.push({ key, size:[s.cells[0]*PX,s.cells[1]*PX], parts: s.model, ...(fitted.length ? { make: () => gunWithParts(WEAPONS[s.i], fitted, true) } : {}) });
  }
  if(list.length){
    const urls=weaponThumbs(list);
    for(const {key} of list)made.set(key,urls.get(key)??'');
  }
  return (t) => made.get(keyOf(t)) ?? '';
}
