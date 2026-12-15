// What's new: the latest updates, newest first (pinned ones on top), each opening under itself to
// read; then every update there's been, and the game's source code.
import { CHANGELOG, type ChangeEntry, NEWS } from '../../changelog';
import { SOURCE_URL } from '../../config';
import { card, list } from '../context';
import { markSeen, seen } from '../news';
import type { Menu, Row, Screen } from '../menu';

/** How many of the latest updates What's new lists itself. */
const SHOWN = 24;

/** A list of updates: each a row, its lines in the panel beside the menu; chosen, they open under
 *  it as rows of their own (one update open at a time), so a phone (no panel) and a pad or keys
 *  (no wheel) read every line of a long one too. `before`: what had been seen. */
function updates(menu: Menu, entries: ChangeEntry[], before: number): Screen['rows'] {
  let open: ChangeEntry | null = null;
  return () => entries.flatMap((e) => {
    const detail = () => card(e.title, [e.date], list(e.items));
    const row: Row = {
      label: e.title, sub: `${e.pinned ? 'Pinned · ' : ''}${e.date}${before && e.id > before ? ' · new' : ''}`, detail,
      // The highlight stays on this update, wherever closing another moved it (with this one open or
      // none, it's at its place in the list).
      act: () => { open = open === e ? null : e; menu.refresh(); menu.select(entries.indexOf(e)); },
    };
    return open === e ? [row, ...e.items.map((t): Row => ({ label: t, text: true, detail }))] : [row];
  });
}

export function whatsNewScreen(menu: Menu): Screen {
  const before = seen();
  markSeen();
  const latest = updates(menu, NEWS.slice(0, SHOWN), before);
  const first = CHANGELOG[CHANGELOG.length - 1];
  return {
    title: 'What\'s new',
    rows: () => [
      ...latest(),
      {
        label: 'Every update', sub: `${CHANGELOG.length} since ${first?.date ?? 'the start'}`, group: 'More',
        act: () => menu.push({ title: 'Every update', rows: updates(menu, NEWS, before) }),
        detail: () => card('Every update', [`All ${CHANGELOG.length} updates to the game, newest first.`]),
      },
      {
        label: 'Source code', sub: SOURCE_URL.replace(/^https?:\/\//, ''),
        act: () => window.open(SOURCE_URL, '_blank', 'noopener'),
        detail: () => card('Source code', ['The game\'s code is on GitHub. It opens in a new tab.']),
      },
    ],
  };
}
