// Pictures of things in the inventory: each item's or gun's model (packs ITEMS / WEAPONS `model`), a
// gun with the parts fitted to it (render/gunBuild.ts), drawn once in the shape of the cells it takes
// and kept (render/weaponStage.ts).
import type { GearItem } from '../../../shared/gearView';
import { FISH } from '../../../shared/fishSpecies';
import { itemIndex, WEAPONS } from '../../../shared/packs';
import { gunWithParts } from '../../render/gunBuild';
import { weaponThumbs } from '../../render/weaponStage';
import starter from './starterIcon.json';
import { specOf } from './view';

/** Pixels a cell in a picture (drawn sharper than shown). */
const PX = 72;

type Thing = Pick<GearItem, 'id' | 'gun' | 'parts'>;

const made = new Map<string, string>();
const keyOf = (t: Thing) => `inv:${t.gun ? 'g' : 'i'}:${t.id}${t.gun && t.parts?.length ? `:${t.parts.join(',')}` : ''}`;

/** The picture of each of these things, as an image URL ('' if it has no model). */
export function iconsFor(things: Thing[]): (t: Thing) => string {
  const byCells = new Map<string, Parameters<typeof weaponThumbs>[0]>();
  for (const t of things) {
    const key = keyOf(t);
    if (made.has(key)) continue;
    const s = specOf(t);
    if(!t.gun && t.id.startsWith('rod_')){
      const color=t.id==='rod_surf'?'#eb805f':t.id==='rod_ul'?'#51d6be':'#80caff';
      const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 216 72">
        <path d="M9 48L208 16" stroke="${color}" stroke-width="5" stroke-linecap="round"/>
        <path d="M9 48L60 40" stroke="#d1a36e" stroke-width="11" stroke-linecap="round"/>
        <path d="M55 40L60 54L82 52M80 38L84 44M122 31L126 36M164 24L167 28M204 18L205 21" fill="none" stroke="#e4ebef" stroke-width="3"/>
        <path d="M60 52L205 21" stroke="#fdf6d4" stroke-width="1"/>
        <circle cx="63" cy="54" r="10" fill="#233447" stroke="#dae7ee" stroke-width="4"/>
        <path d="M63 54L49 62H41" fill="none" stroke="#edba5c" stroke-width="4"/></svg>`;
      made.set(key,'data:image/svg+xml,'+encodeURIComponent(svg));
      continue;
    }
    const fish = t.gun ? -1 : FISH.findIndex(f=>t.id==='catch_'+f.id);
    if (fish>=0) {
      const color=['#e2b645','#748b97','#8dc2b7','#ce8152'][fish%4];
      const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72">
        <g transform="rotate(-28 36 36)" fill="${color}" stroke="#263938" stroke-width="2" stroke-linejoin="round">
          <path d="M24 30L31 16L45 28M18 36L3 24L5 36L3 48Z"/>
          <path d="M14 36Q42 8 69 36Q43 64 14 36Z"/>
          <path fill="#fcf6db" stroke="none" d="M19 38Q43 49 65 37Q43 60 19 38"/>
          <path fill="none" d="M49 25Q42 35 49 47M28 28L31 36M35 25L38 33"/>
          <circle fill="white" cx="56" cy="33" r="3"/>
        </g></svg>`;
      made.set(key,'data:image/svg+xml,'+encodeURIComponent(svg));
      continue;
    }
    if (!s.model?.length) { made.set(key, ''); continue; }
    // Reuse the original Bayhaven starter render without creating a second WebGL
    // context during join. Different models, dimensions and fitted gear render live.
    if (t.gun && !t.parts?.length && t.id === starter.id &&
        s.cells[0] * PX === starter.width && s.cells[1] * PX === starter.height &&
        JSON.stringify(s.model) === starter.model) {
      made.set(key, starter.url);
      continue;
    }
    const c = `${s.cells[0]}x${s.cells[1]}`;
    const list = byCells.get(c) ?? [];
    const fitted = t.gun && t.parts?.length ? t.parts.map(itemIndex).filter((i) => i >= 0) : [];
    if (!list.some((x) => x.key === key)) list.push({ key, parts: s.model, ...(fitted.length ? { make: () => gunWithParts(WEAPONS[s.i], fitted, true) } : {}) });
    byCells.set(c, list);
  }
  for (const [c, list] of byCells) {
    const [w, h] = c.split('x').map(Number);
    const urls = weaponThumbs(list, [w * PX, h * PX]);
    for (const { key } of list) made.set(key, urls.get(key) ?? '');
  }
  return (t) => made.get(keyOf(t)) ?? '';
}
