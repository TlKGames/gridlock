// An arcade cabinet in the bar games' box (hud/tableRoom.ts): its screen big in the middle in a black
// bezel (client/arcade/screen.ts runs it), its marquee over it, and along the foot the coin slot. While
// a game's on the screen takes the keys and the pad; walking away ends it. The board by the arcade's
// door opens here too: every cabinet's best scores.
import type { Sound } from '../audio/sound';
import { arcadeGame } from '../../shared/arcade';
import { TABLES } from '../../shared/packs';
import type { YouState } from '../../shared/protocol';
import type { City } from '../../shared/world/cityTypes';
import type { TableSpot } from '../../shared/world/tables';
import { cabinet } from '../arcade/screen';
import { scoreText } from '../arcade/pixelFont';
import { arcadeBoard, arcadeOpen, bestOf, cabinetsIn } from '../game/arcadeState';
import { cashLine, type TableScreen } from './cardTable';
import { esc, money as $, type TableSend } from './tableFelt';
import './arcade.css';

export function arcadeScreen(city: City, spot: TableSpot, you: YouState, send: TableSend, changed: () => void, audio?: Sound['out']): TableScreen {
  const spec = TABLES[spot.spec], game = arcadeGame(spec.cabinet);
  if (!game) return boardScreen(city, spot, you);
  const [play, prize] = spec.stakes;
  const run = cabinet({
    table: spot.id, game, audio, price: $(play), rows: () => arcadeBoard(city, spot.id), changed,
    score: (p, s, n) => send({ op: 'arcScore', table: spot.id, n: p, m: s, s: n }),
    op: (m) => send({ ...m, table: spot.id }),
  });
  const playing = run.mode === 'play' || run.mode === 'initials';
  // Someone beside you has put a coin in a cabinet for several with a seat free: you can join their game.
  const joinable = (game.players ?? 1) > 1 && arcadeOpen(spot.id) && (run.mode === 'attract' || run.mode === 'over');
  const felt = `<div class="arc" style="--arc-main:${game.colors.main};--arc-accent:${game.colors.accent}">
    <div class="arc-marquee">${esc(game.name)}</div>
    <div class="arc-bezel"><canvas class="arc-cv" data-t="${spot.id}" width="${game.w}" height="${game.h}"></canvas></div></div>`;
  const short = you.cash + you.bank < play;
  return {
    title: game.name, sub: `${game.genre} · ${$(play)} a play · a new top score pays ${$(prize)}`,
    money: cashLine(you), cash: you.cash, log: [], groups: [], felt, leaveText: 'Step away', grab: playing || run.mode === 'wait',
    ...(playing ? { leaveWarn: 'Walking away ends your game' } : {}),
    primary: playing ? { text: 'Playing', off: true, act: () => {} }
      : run.mode === 'coin' ? { text: 'Coin in…', off: true, act: () => {} }
      : run.mode === 'wait' ? (run.host ? { text: 'Start now', key: 'Enter', act: () => run.go() } : { text: 'Waiting for the start', off: true, act: () => {} })
      : joinable ? { text: short ? 'Not enough cash' : 'Join in', price: $(play), off: short, key: 'Enter', act: () => { run.coin(); send({ op: 'arcJoin', table: spot.id }); } }
      : { text: short ? 'Not enough cash' : 'Insert coin', price: $(play), off: short, key: 'Enter', act: () => { run.coin(); send({ op: 'arcCoin', table: spot.id }); } },
  };
}

/** The board by the door: each cabinet's game in the room, its top five. */
function boardScreen(city: City, spot: TableSpot, you: YouState): TableScreen {
  const seen = new Set<string>();
  const cols = (spot.interior === undefined ? [] : cabinetsIn(city, spot.interior)).flatMap((t) => {
    const g = arcadeGame(TABLES[t.spec].cabinet);
    if (!g) return [];
    // One column a game; its best is the best of its cabinets.
    if (seen.has(g.id)) return [];
    seen.add(g.id);
    const rows = bestOf(city, cabinetsIn(city, spot.interior!).filter((o) => TABLES[o.spec].cabinet === g.id).map((o) => o.id), 5);
    return [`<section style="--arc-main:${g.colors.main};--arc-accent:${g.colors.accent}"><h3>${esc(g.name)}</h3><ol>${rows.map((r) =>
      `<li><b>${esc(r.n)}</b><span>${scoreText(r.s)}</span></li>`).join('')}</ol></section>`];
  });
  const place = spot.interior === undefined ? '' : city.interiors[spot.interior]?.place.name.split(',')[0] ?? '';
  return {
    title: 'High scores', sub: place, money: cashLine(you), cash: you.cash, log: [], groups: [], leaveText: 'Step away',
    felt: `<div class="arc-board">${cols.join('')}</div>`,
  };
}
