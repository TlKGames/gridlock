// Characters: the roster (up to MAX_CHARACTERS, kept in this browser), the one you play as marked;
// the focused one stands beside the list (front/portrait.ts) and the panel has their cash, cars,
// games and record. New character opens the creator; deleting is held.
import { type CharacterSave, FELONIES, MAX_CHARACTERS } from '../../../shared/packs';
import { levelOf } from '../../../shared/levels';
import { diedLine, hasRules, inside, type Memorial, outLine, rulesLabel } from '../../../shared/hardcore';
import { gamesOf } from '../../lobby/characterStore';
import { figureCanvas } from '../../lobby/figure';
import { builderScreen } from '../builder/builder';
import { card, el, type Front, list } from '../context';
import type { Row, Screen } from '../menu';

const money = (n: number) => `$${n.toLocaleString('en-US')}`;

// The record is what they've been busted for; the stats, everything they've done.
const lines = (counts: Record<string, number> = {}) => FELONIES.filter((f) => counts[f.kind]).map((f) => `${f.label}: ${counts[f.kind]}`);

/** A One Life character's card once they're gone: how they died, how long they lived, what they had. */
function memorial(c: CharacterSave, m: Memorial): HTMLElement {
  const fig = el('div', 'fr-figure');
  fig.appendChild(figureCanvas(c.look, 60, 120));
  const felonies = lines(m.felonies);
  return card(`${c.name} †`, [
    diedLine(m),
    `Lived ${m.days} day${m.days === 1 ? '' : 's'} · left ${money(m.cash)} on them`,
    `Level ${levelOf(c.xp ?? 0)} · ${c.garage.length} car${c.garage.length === 1 ? '' : 's'}`,
    `Rules: ${rulesLabel(c.rules) || 'One Life'}`,
  ], fig, el('h4', '', 'Record'), felonies.length ? list(felonies) : el('p', '', 'Clean'));
}

/** "3 games": how many games they've played in (lobby/characterStore.ts gamesOf). */
const games = (c: CharacterSave) => { const n = gamesOf(c).length; return `${n} game${n === 1 ? '' : 's'}`; };

function profile(c: CharacterSave): HTMLElement {
  if (c.fate?.dead) return memorial(c, c.fate.dead);
  // (They stand beside the list themselves: front/portrait.ts.)
  const felonies = lines(c.felonies), stats = lines(c.crimes), jailed = inside(c.fate);
  return card(c.name, [
    ...(jailed ? [`Inside: ${c.fate!.jail!.days} day${c.fate!.jail!.days === 1 ? '' : 's'}. ${outLine(c.fate!.jail!.until)}. They play their time out in their cell.`] : []),
    `Level ${levelOf(c.xp ?? 0)} · ${(c.xp ?? 0).toLocaleString('en-US')} XP`,
    ...(c.courtNotice ? [c.courtNotice] : []),
    ...(c.fineNotice ? [`Fines due in ${c.fineNotice.room} · ${money(c.fineNotice.due)}`] : []),
    `${money(c.cash)} on hand · ${money(c.bank)} in the bank`,
    `${c.garage.length} car${c.garage.length === 1 ? '' : 's'} · ${c.deaths} death${c.deaths === 1 ? '' : 's'}`,
    `${games(c)} · last played ${new Date(c.lastPlayed).toLocaleDateString('en-US', { day: 'numeric', month: 'short' })}`,
    ...(hasRules(c.rules) ? [`Rules: ${rulesLabel(c.rules)}`] : []),
  ], el('h4', '', 'Record'), felonies.length ? list(felonies) : el('p', '', 'Clean'),
  ...(stats.length ? [el('h4', '', 'Stats'), list(stats)] : []));
}

/** A dead character chosen: only their memorial to look at, and deleting it. */
function lockedScreen(f: Front, c: CharacterSave): Screen {
  return {
    title: c.name,
    rows: () => [{
      label: `Delete ${c.name}`, sub: 'Hold to delete: the memorial goes', hold: true,
      act: () => { f.menu.pop(); f.remove(c.id); },
      detail: () => profile(c),
    }],
  };
}

export function charactersScreen(f: Front): Screen {
  return {
    title: 'Characters',
    cover: () => f.preview(null),
    leave: () => f.preview(null),
    rows() {
      const all = f.characters(), sel = f.character();
      const felonies = (c: CharacterSave) => Object.values(c.felonies).reduce((a, n) => a + n, 0);
      const rows: Row[] = all.map((c) => {
        // Dead for good: not to be played; choosing them offers to delete the memorial.
        if (c.fate?.dead) return { label: `${c.name} †`, sub: diedLine(c.fate.dead), onFocus: () => f.preview(null), act: () => f.menu.push(lockedScreen(f, c)), detail: () => profile(c) };
        // From before accounts, under a name another player has: renaming claims them (lobby/serverCharacters.ts).
        if (c.claim === 'name') return {
          label: c.name, sub: 'Pick a new name: another player has this one', onFocus: () => f.preview(c),
          act: () => { f.select(c.id); f.menu.push(builderScreen(f, c)); },
          detail: () => card(c.name, ['Another player already has this name, and names are one of a kind.', 'Pick a new name and they\'re yours again, with their cash, cars and record.']),
        };
        const time = inside(c.fate) ? ` · Inside, ${outLine(c.fate!.jail!.until).toLowerCase()}` : '';
        return {
          label: c.name,
          sub: `${c.id === sel?.id ? 'Playing now · ' : ''}${money(c.cash)} · ${felonies(c)} ${felonies(c) === 1 ? 'felony' : 'felonies'}${hasRules(c.rules) ? ` · ${rulesLabel(c.rules)}` : ''}${time}`,
          // The one with focus stands beside the list (front/portrait.ts).
          onFocus: () => f.preview(c),
          act: () => { f.select(c.id); f.menu.back(); },
          detail: () => profile(c),
        };
      });
      if (all.length < MAX_CHARACTERS) rows.push({
        label: 'New character', sub: `${all.length} of ${MAX_CHARACTERS}`, onFocus: () => f.preview(null), act: () => f.newCharacter(),
        detail: () => card('New character', ['Pick a name, a look and a voice, and whether they play by One Life or Jail Time. They start with a little cash and a clean record.']),
      });
      if (sel) rows.push({
        group: sel.name, label: 'Edit character', sub: 'Name, look and voice',
        onFocus: () => f.preview(null),
        act: () => f.menu.push(builderScreen(f, sel)),
        detail: () => card('Edit character', [`Change the name, look or voice of ${sel.name}. Their cash, cars and record stay as they are.`]),
      }, {
        // Everything earned and bought goes, in every game (server/startOver.ts); not while serving time.
        label: `Start ${sel.name} over`, sub: inside(sel.fate) ? `Once ${sel.name} is out` : "Hold to erase all progress and purchases in every game permanently.", hold: true, off: inside(sel.fate),
        onFocus: () => f.preview(null),
        act: () => { void f.startOver(sel.id); },
        detail: () => card(`Start ${sel.name} over`, [
          "Everything they've earned and bought goes, in every game: cash, bank, cars, record, level, gear, and every place they own, with what's kept there.",
          'Their name, look, voice and rules stay.', "This can't be undone."]),
      }, {
        label: `Delete ${sel.name}`, sub: 'Hold to delete: their cash, cars and record go too', hold: true,
        onFocus: () => f.preview(null),
        act: () => f.remove(sel.id),
        detail: () => card(`Delete ${sel.name}`, ['This can\'t be undone.', 'Hold to delete.']),
      });
      return rows;
    },
  };
}
