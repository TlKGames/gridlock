// Deleting a saved game (the Games screen, front/screens/gameList.ts): its host's choice, only while
// nobody's in it. Its world goes for good; what anyone bought there doesn't. As when a world starts
// over (server/reset.ts settle), their places are refunded, their bought things put in a safe
// deposit box and their own cars in storage, but with the world gone they're handed over to the
// character (server/handovers.ts), taken into the next game they join, with the usual notes. The
// store does it all at once (db/store.ts deleteWorld): the handovers staged, the world marked
// deleted (its code never opened again, everyone's lists drop it) and its saves dropped.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { UNIVERSE } from '../shared/packs';
import { cleanGameName } from '../shared/roomSettings';
import type { Handover } from './handovers';
import type { RoomSave } from './persist';
import { settle } from './reset';
import type { Store } from './db/store';
import type { Settle, Settled } from './db/types';
import { accountOf, guarded, readJson } from './http';
import { settleOffThread } from './settleSaves';

const CHARACTER = 'character:';

/** A deleted game's saves, settled into handovers for its players' characters (store.deleteWorld),
 *  in a worker of its own (settleSaves.ts): the save is never unpacked on the main thread. */
export const settleForDelete = (name: string): Settle => (slots) => settleOffThread(UNIVERSE.id, name, slots);

/** A deleted game's latest readable save (null: none), settled into handovers (the settle worker). */
export function settleSave(name: string, raw: Record<string, unknown> | null): Settled {
  const save = raw as Partial<RoomSave> | null;
  if (!save) return { error: 'That game isn\'t saved on this server.' };
  if ((save.universe ?? UNIVERSE.id) !== UNIVERSE.id) return { error: 'Only Bayhaven games can be deleted here.' };
  const s = settle(save, `${name} was deleted`, undefined, 'delete');
  const per = new Map<string, Handover>();
  const of = (key: string): Handover | null => {
    if (!key.startsWith(CHARACTER)) return null; // an unsaved player has no character to carry it
    const id = key.slice(CHARACTER.length);
    return per.get(id) ?? per.set(id, { refund: 0, notes: [], stashes: [], vehicles: [] }).get(id)!;
  };
  for (const [key, p] of Object.entries(s.profiles)) {
    // A surviving room pays the crew in cash on rejoin. On deletion only,
    // include unpaid shares in the store's once-only handover credit.
    const due = p.fishingDue ?? 0;
    const share = Number.isSafeInteger(due) && due > 0 ? due : 0;
    if (!p.refund && !share && !p.notes?.length) continue;
    const h = of(key);
    if (!h) continue;
    h.refund += (p.refund ?? 0) + share;
    h.notes.push(...p.notes ?? []);
    if (share) h.notes.push(`${name} was deleted. Your fishing share of $${share.toLocaleString('en-US')} went into your bank.`);
  }
  for (const [key, rows] of s.stashes) of(key.split('|')[0])?.stashes.push([key, rows]);
  for (const r of s.vehicles) of(r.owner.slice('player:'.length))?.vehicles.push(r);
  return per;
}

/** The lobby's side: deleting a game (null: done; or why not). */
export interface GameBooks {
  deleteGame(code: string, id: string, name: string): Promise<string | null>;
}

const cleanCode = (c: unknown) => String(c ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
const cleanId = (c: unknown) => String(c ?? '').replace(/[^\w-]/g, '').slice(0, 40);

/** POST /api/games/delete `{ code, id, name }`: 200 `{ ok }`, or `{ error }` saying why not.
 *  GET /api/games/about?id=&codes=: `{ hosted, gone }`, those of the codes the character hosts, and
 *  those deleted. */
export function gamesRoute(req: IncomingMessage, res: ServerResponse, url: URL, books: GameBooks, store: Store): boolean {
  const answer = (code: number, body: object) => {
    res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  if (url.pathname === '/api/games/about') {
    const id = cleanId(url.searchParams.get('id'));
    const codes = (url.searchParams.get('codes') ?? '').split(',').map(cleanCode).filter((c) => c.length === 4).slice(0, 50);
    void (id ? store.aboutGames(id, codes) : Promise.resolve({ hosted: [], gone: [] })).then(
      (about) => answer(200, about), () => answer(503, { hosted: [], gone: [] }));
    return true;
  }
  if (url.pathname !== '/api/games/delete') return false;
  if (req.method !== 'POST') { answer(405, { error: 'POST only.' }); return true; }
  guarded(res, 'deleting a game', async () => {
    // Only as one of the account's own characters (the host's, books.deleteGame checks).
    const account = await accountOf(req, res, store);
    if (!account) return;
    const m = (await readJson(req, 1024)) as { code?: unknown; id?: unknown; name?: unknown } | null;
    const code = cleanCode(m?.code), id = cleanId(m?.id);
    if (code.length !== 4 || !id || !await store.ownedCharacter(account.id, id)) { answer(400, { error: 'No such game.' }); return; }
    const name = cleanGameName(m?.name) || `Game ${code}`;
    const why = await books.deleteGame(code, id, name).catch((e) => {
      console.error(`[lobby] deleting ${code} failed:`, e);
      return 'That game couldn\'t be deleted just now.';
    });
    answer(why ? 409 : 200, why ? { error: why } : { ok: true });
  });
  return true;
}
