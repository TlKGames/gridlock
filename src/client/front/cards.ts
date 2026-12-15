// The front end's two cards (front.css): who you're playing as, and the latest update.
// Who: on most screens a small card bottom right, under the figure; on the title screen no card at
// all but an opening-titles credit beside the figure: their name, big, their record under it. The update: on
// the title screen, bottom left under the menu.
import '@fontsource/bebas-neue/latin-400.css';
import type { CharacterSave } from '../../shared/packs';
import { levelProgress } from '../../shared/levels';
import { hasRules, inside, jailUniform, outLine, rulesLabel, uniformLook } from '../../shared/hardcore';
import { figureCanvas } from '../lobby/figure';
import { gamesOf, playTime } from '../lobby/characterStore';
import { el } from './context';
import { fitCredit } from './creditFit';
import { news as latestNews, unseen } from './news';

const money = (n: number) => `$${n.toLocaleString('en-US')}`;

let thumbnail: IntersectionObserver | undefined;

export function drawWho(who: HTMLElement, c: CharacterSave | null): void {
  thumbnail?.disconnect();
  who.replaceChildren();
  who.hidden = !c;
  if (!c) return;
  const jailed = inside(c.fate);
  // The opening credit hides the card's thumbnail. Create its separate WebGL renderer
  // only when the player actually opens a screen where the thumbnail is visible.
  const slot = who.appendChild(el('span', 'figure'));
  slot.style.width = '22px';
  slot.style.height = '44px';
  thumbnail = new IntersectionObserver(([entry], observer) => {
    if (!entry.isIntersecting || !slot.isConnected) return;
    observer.disconnect();
    slot.replaceWith(figureCanvas(jailed ? uniformLook(c.look, jailUniform()) : c.look, 22, 44));
  });
  thumbnail.observe(slot);
  const t = who.appendChild(el('span', 'fr-who-text'));
  const felonies = Object.values(c.felonies ?? {}).reduce((a, n) => a + n, 0);
  const stat = (label: string, value: string, cls = '') => { const s = el('span', cls); s.append(el('em', '', label), value); return s; };
  const stats = el('span', 'fr-who-stats');
  stats.append(
    stat('Cash', money(c.cash), 'cash'), stat('Bank', money(c.bank ?? 0)),
    stat('Cars', String(c.garage?.length ?? 0)), stat('Record', felonies ? String(felonies) : 'Clean', felonies ? 'hot' : ''),
    ...(hasRules(c.rules) ? [stat('Rules', rulesLabel(c.rules), 'hot')] : []),
    ...(jailed ? [stat('Inside', outLine(c.fate!.jail!.until).replace(/^Out /, 'out '), 'hot')] : []),
  );
  t.append(el('b', '', c.name), stats);
  // The title screen's credit: the first name; under it the record, then the last name flush right
  // (creditFit.ts sizes them to each other).
  const credit = who.appendChild(el('span', 'fr-credit'));
  const words = c.name.trim().split(/\s+/), lastWord = words.length > 1 ? words.pop()! : null;
  const first = credit.appendChild(el('b', 'first', words.join(' ')));
  const row = credit.appendChild(el('span', 'fr-credit-row'));
  const since = new Date(c.created).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
  const rec = row.appendChild(el('span', 'fr-credit-stats'));
  const last = lastWord ? row.appendChild(el('b', 'last', lastWord)) : null;
  rec.append(
    stat('Cash', money(c.cash), 'cash'), stat('Bank', money(c.bank ?? 0)),
    stat('Level', String(levelProgress(c.xp ?? 0).level)), stat('Cars', String(c.garage?.length ?? 0)),
    stat('Record', felonies ? `${felonies} ${felonies === 1 ? 'felony' : 'felonies'}` : 'Clean', felonies ? 'hot' : ''),
    stat('Deaths', String(c.deaths ?? 0)), stat('Games', String(gamesOf(c).length)),
    stat('Played', playTime(c.played)), stat('Since', since),
    ...(hasRules(c.rules) ? [stat('Rules', rulesLabel(c.rules), 'hot')] : []),
  );
  fitCredit(credit, first, last);
}

export function drawNews(news: HTMLElement): void {
  // A pinned update stays here, ahead of the latest.
  const e = latestNews()[0];
  news.hidden = !e;
  if (!e) return;
  const tag = el('small', 'fr-news-tag', `${e.pinned ? 'Pinned' : 'Latest update'} · ${new Date(`${e.date}T12:00`).toLocaleDateString('en-US', { day: 'numeric', month: 'short' })}`);
  if (unseen()) tag.append(el('i', '', 'New'));
  // Its first lines, whole (a shorter window shows one: front.css); the rest are in What's new.
  const items = el('ul');
  for (const line of e.items.slice(0, NEWS_LINES)) items.append(el('li', '', line));
  news.replaceChildren(tag, el('b', '', e.title), items);
  // The menu above ends over the card, however tall its lines make it (front.css --news-h): measured
  // now, and again whenever it changes (a font arriving, the window's size).
  const fit = () => document.body.style.setProperty('--news-h', `${news.offsetHeight}px`);
  fit();
  newsWatch ??= new ResizeObserver(fit);
  newsWatch.observe(news);
}

/** How many of the update's lines the card shows. */
const NEWS_LINES = 2;
let newsWatch: ResizeObserver | null = null;
