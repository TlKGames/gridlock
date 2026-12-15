// Roadmap: what's coming to the game (src/client/roadmap.ts), beside What's new. Every item is a row,
// grouped by the part of the game it's in, what's being worked on first in each, with its state
// tagged on the right; the panel beside the menu shows what it is and, once a piece of it has gone
// out, its progress, each piece with the update it came in. Chosen, an item opens to read on its own
// (where there's no panel, a phone), and each shipped piece opens that update's lines.
import { CHANGELOG, type ChangeEntry } from '../../changelog';
import { ROADMAP, ROADMAP_GROUPS, type RoadmapItem } from '../../roadmap';
import { card, el, list } from '../context';
import type { Menu, Row, Screen } from '../menu';

const update = (id: number): ChangeEntry | undefined => CHANGELOG.find((e) => e.id === id);
const badge = (it: RoadmapItem) => ({ text: it.state, hot: it.state === 'In progress' });

/** The panel on an item: its state, what it is, and what of it has shipped so far (only once some has). */
function itemCard(it: RoadmapItem): HTMLElement {
  const tag = el('em', `fr-badge${badge(it).hot ? ' hot' : ''}`, it.state);
  const c = card(it.title, []);
  c.appendChild(tag);
  c.appendChild(el('p', '', it.details || it.summary));
  if (it.progress.length) {
    c.appendChild(el('h4', '', 'Progress'));
    const ol = c.appendChild(el('ol'));
    for (const p of it.progress) {
      const li = ol.appendChild(el('li'));
      const u = update(p.change);
      li.appendChild(el('b', '', u ? `Update ${u.id} · ${u.title}` : `Update ${p.change}`));
      li.appendChild(document.createTextNode(p.line));
    }
  }
  return c;
}

/** An update's own lines, as What's new shows them. */
function updateScreen(u: ChangeEntry): Screen {
  const detail = () => card(u.title, [`Update ${u.id} · ${u.date}`], list(u.items));
  return { title: u.title, rows: () => u.items.map((t): Row => ({ label: t, text: true, detail })) };
}

/** One item to read: what it is, then each shipped piece, opening the update it came in. */
function itemScreen(menu: Menu, it: RoadmapItem): Screen {
  const detail = () => itemCard(it);
  return {
    title: it.title,
    rows: () => [
      { label: it.details || it.summary, text: true, detail },
      ...it.progress.map((p, i): Row => {
        const u = update(p.change);
        return {
          // What it did for this item on the update's card beside it (a small screen hasn't the room
          // under the row).
          label: u?.id === 535 ? 'Bus shelters and street amenities' : u?.title ?? `Update ${p.change}`, sub: `Update ${p.change}`, ...(i === 0 ? { group: 'Progress' } : {}),
          detail: u ? () => card(u.title, [`Update ${u.id} · ${u.date}`, p.line], list(u.items)) : detail,
          ...(u ? { act: () => menu.push(updateScreen(u)) } : { off: true }),
        };
      }),
    ],
  };
}

export function roadmapScreen(menu: Menu): Screen {
  const items = ROADMAP_GROUPS.flatMap((g) => {
    const inGroup = ROADMAP.filter((it) => it.group === g);
    return [...inGroup.filter((it) => it.state === 'In progress'), ...inGroup.filter((it) => it.state !== 'In progress')];
  });
  return {
    title: 'Roadmap',
    rows: () => items.map((it, i): Row => ({
      label: it.title, sub: it.summary, badge: badge(it),
      ...(i === 0 || items[i - 1].group !== it.group ? { group: it.group } : {}),
      detail: () => itemCard(it),
      act: () => menu.push(itemScreen(menu, it)),
    })),
  };
}
