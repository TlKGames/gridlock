// Worlds in Postgres (pgStore.ts): their records, the two save slots, deleting a game (its save read
// off the main thread, then one short transaction), and the world leases that keep two servers (a
// deploy's overlap) off one world.
import { randomUUID } from 'node:crypto';
import { writeCharactersIn } from './pgCharacterWrites';
import type { Pool, Query } from './pool';
import { bodyOf, storedParts } from './saveBody';
import { StoreRefusal, type SaveSlot, type Settle, type WorldRecord, type WorldSave } from './types';

/** How long a lease lasts without a heartbeat (a server that died lets go this long after). */
export const LEASE_SECONDS = 45;
const HELD_ELSEWHERE = `held_by IS NOT NULL AND held_by <> $2 AND held_until > now()`;

const record = (r: Record<string, unknown>): WorldRecord => ({
  code: r.code as string, universe: r.universe as string, host: (r.host_character_id as string | null) ?? null,
  ...(r.name ? { name: r.name as string } : {}), ...(r.deleted_at ? { deleted: r.deleted_at as number } : {}),
  saved: r.saved_at !== null && !r.deleted_at, ...(r.save_version !== null ? { saveVersion: r.save_version as number } : {}),
});

export async function world(db: Pool, code: string): Promise<WorldRecord | null> {
  const r = (await db.query('SELECT * FROM worlds WHERE code = $1', [code])).rows[0];
  return r ? record(r) : null;
}

export async function codeTaken(db: Pool, code: string): Promise<boolean> {
  return (await db.query('SELECT 1 FROM worlds WHERE code = $1', [code])).rowCount! > 0;
}

export async function createWorld(db: Pool, code: string, universe: string, host: string | null): Promise<boolean> {
  const r = await db.query('INSERT INTO worlds (code, universe, host_character_id) VALUES ($1, $2, $3) ON CONFLICT (code) DO NOTHING', [code, universe, host]);
  return r.rowCount === 1;
}

export async function loadSaves(db: Pool, code: string): Promise<SaveSlot[]> {
  return slotsOf((await db.query('SELECT slot, part, body FROM world_saves WHERE world_code = $1', [code])).rows);
}

/** Each slot's save from its rows (a slot missing its world part is left out: unreadable). */
function slotsOf(rows: { slot: string; part: string; body: Buffer }[]): SaveSlot[] {
  const out: SaveSlot[] = [];
  for (const slot of ['current', 'previous'] as const) {
    // A fresh copy: the driver's buffer may share its memory, and the lobby transfers these to a thread.
    const body = bodyOf(rows.filter((r) => r.slot === slot).map((r) => ({ part: r.part, body: new Uint8Array(r.body) })));
    if (body) out.push({ slot, body });
  }
  return out;
}

/** The save and what it settles, at once; refused if another server holds the world or it's gone.
 *  Locks in one order, the world's row, then its characters' (by id), then handovers: a join locks
 *  its character, then handovers, so the two never wait on each other in a circle. */
export async function saveWorld(db: Pool, instance: string, s: WorldSave): Promise<void> {
  const parts = storedParts(s.body, s.raw);
  await db.tx(async (q) => {
    const w = (await q(`SELECT generation, deleted_at, held_by, held_until > now() AS live FROM worlds WHERE code = $1 FOR NO KEY UPDATE`, [s.code])).rows[0];
    if (!w) await q('INSERT INTO worlds (code, universe) VALUES ($1, $2)', [s.code, s.universe]);
    else if (w.deleted_at) throw new StoreRefusal(`${s.code} was deleted.`);
    else if (w.held_by && w.held_by !== instance && w.live) throw new StoreRefusal(`${s.code} is open on another server.`);
    const generation = (w?.generation ?? 0) + 1;
    if (s.rotate) {
      await q(`DELETE FROM world_saves WHERE world_code = $1 AND slot = 'previous'`, [s.code]);
      await q(`UPDATE world_saves SET slot = 'previous' WHERE world_code = $1 AND slot = 'current'`, [s.code]);
    } else await q(`DELETE FROM world_saves WHERE world_code = $1 AND slot = 'current'`, [s.code]);
    for (const p of parts) {
      await q(`INSERT INTO world_saves (world_code, slot, part, generation, save_version, body, raw_size) VALUES ($1, 'current', $2, $3, $4, $5, $6)`,
        [s.code, p.part, generation, s.version, Buffer.from(p.gz.buffer, p.gz.byteOffset, p.gz.byteLength), p.raw]);
    }
    await q(`UPDATE worlds SET generation = $2, saved_at = now(), save_version = $3, mode = COALESCE($4, mode), cheated = cheated OR $5 WHERE code = $1`,
      [s.code, generation, s.version, s.mode ?? null, !!s.cheated]);
    // The characters whose progress changed, with the world that holds the rest of what they did.
    await writeCharactersIn(q, instance, s.characters, s.payments, s.code);
    if (s.handovers.length) {
      await q(`UPDATE handovers SET applied_generation = $2 WHERE id = ANY($3) AND claimed_by_world = $1 AND applied_generation IS NULL`,
        [s.code, generation, s.handovers]);
    }
    // Commit the full (uncapped) ledger, balances and world as one generation.
    // Never apply an ownership row to a different or recovered previous save.
    if (s.ownership) {
      const entries = s.ownership;
      await q('DELETE FROM world_ownership WHERE world_code = $1', [s.code]);
      if (entries.length) {
        await q(`INSERT INTO world_ownership (world_code, kind, ref, character_id, name, settlement_value, generation)
          SELECT $1, e.*, $7 FROM unnest($2::text[], $3::text[], $4::text[], $5::text[], $6::bigint[]) AS e`,
          [s.code, entries.map(e => e.kind), entries.map(e => e.ref), entries.map(e => e.character),
            entries.map(e => e.name), entries.map(e => e.value), generation]);
      }
    }
    // What everyone holds here, as of this save (server/holdings.ts).
    if (s.holdings) {
      await q('DELETE FROM character_holdings WHERE world_code = $1', [s.code]);
      const h = s.holdings;
      if (h.length) {
        await q(`INSERT INTO character_holdings (world_code, character_id, kind, name, value)
          SELECT $1, * FROM unnest($2::text[], $3::text[], $4::text[], $5::bigint[])`,
        [s.code, h.map((x) => x.character), h.map((x) => x.kind), h.map((x) => x.name), h.map((x) => x.value)]);
      }
    }
  });
}

const OPEN_ELSEWHERE = 'That game is open on another server. Try again shortly.';

/** The latest save settled into handovers (`settle`: unpacked and read off this thread, outside any
 *  transaction), then one short transaction: the handovers staged, the world marked deleted, its
 *  saves dropped, and goods it claimed but never recorded freed for the next game. Refused if the
 *  world was saved meanwhile (what was settled is no longer its latest). */
export async function deleteWorld(db: Pool, instance: string, code: string, name: string, settle: Settle): Promise<string | null> {
  const before = (await db.query(`SELECT deleted_at, generation, (${HELD_ELSEWHERE}) AS elsewhere FROM worlds WHERE code = $1`, [code, instance])).rows[0];
  if (before?.deleted_at) { await db.query('DELETE FROM world_saves WHERE world_code = $1', [code]); return null; }
  if (before?.elsewhere) return OPEN_ELSEWHERE;
  const slots = before ? await loadSaves(db, code) : [];
  if (!before || !slots.length) return 'That game isn\'t saved on this server.';
  const settled = await settle(slots);
  if ('error' in settled) return settled.error as string;
  return db.tx(async (q) => {
    const w = (await q(`SELECT universe, deleted_at, generation, (${HELD_ELSEWHERE}) AS elsewhere FROM worlds WHERE code = $1 FOR NO KEY UPDATE`, [code, instance])).rows[0];
    if (w?.deleted_at) { await q('DELETE FROM world_saves WHERE world_code = $1', [code]); return null; }
    if (w?.elsewhere) return OPEN_ELSEWHERE;
    if (!w || w.generation !== before.generation) return 'That game was saved just now. Try again shortly.';
    const now = Date.now();
    for (const [id, h] of settled) {
      await ensureCharacter(q, id, w.universe);
      await q(`INSERT INTO handovers (id, character_id, from_world, refund, notes, stashes, vehicles, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [randomUUID(), id, code, h.refund, JSON.stringify(h.notes), JSON.stringify(h.stashes), JSON.stringify(h.vehicles), now]);
    }
    await q(`UPDATE worlds SET deleted_at = $2, name = $3, held_by = NULL, held_until = NULL WHERE code = $1`, [code, now, name]);
    await q('DELETE FROM world_saves WHERE world_code = $1', [code]);
    await q('DELETE FROM character_holdings WHERE world_code = $1', [code]);
    await q('DELETE FROM world_ownership WHERE world_code = $1', [code]);
    await q(`UPDATE handovers SET claimed_by_world = NULL, claimed_at = NULL WHERE claimed_by_world = $1 AND applied_generation IS NULL`, [code]);
    return null;
  });
}

export async function aboutGames(db: Pool, character: string, codes: string[]): Promise<{ hosted: string[]; gone: string[] }> {
  if (!codes.length) return { hosted: [], gone: [] };
  const rows = (await db.query('SELECT code, host_character_id, deleted_at FROM worlds WHERE code = ANY($1)', [codes])).rows;
  return {
    hosted: rows.filter((r) => !r.deleted_at && r.host_character_id === character).map((r) => r.code),
    gone: rows.filter((r) => r.deleted_at).map((r) => r.code),
  };
}

export async function startOversIn(db: Pool, code: string): Promise<Record<string, number>> {
  const rows = (await db.query(`SELECT c.id, c.start_over_at FROM character_games g JOIN characters c ON c.id = g.character_id
    WHERE g.world_code = $1 AND c.start_over_at > 0`, [code])).rows;
  return Object.fromEntries(rows.map((r) => [r.id, r.start_over_at]));
}

/** A character's row, made bare if it isn't there yet (a world keeping its fate or goods before the
 *  character's claimed into an account). */
export async function ensureCharacter(q: Query, id: string, universe: string): Promise<void> {
  await q('INSERT INTO characters (id, universe) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING', [id, universe]);
}

// ---- Leases ----

export async function leaseWorld(db: Pool, instance: string, code: string): Promise<boolean> {
  const r = await db.query(`UPDATE worlds SET held_by = $2, held_until = now() + make_interval(secs => $3)
    WHERE code = $1 AND NOT (${HELD_ELSEWHERE}) RETURNING code`, [code, instance, LEASE_SECONDS]);
  if (r.rowCount) return true;
  return !(await codeTaken(db, code)); // (no world yet: nothing to hold)
}

export async function releaseWorld(db: Pool, instance: string, code: string): Promise<void> {
  await db.query('UPDATE worlds SET held_by = NULL, held_until = NULL WHERE code = $1 AND held_by = $2', [code, instance]);
}

/** Keeps every lease this server holds alive (run every few seconds). */
export async function heartbeat(db: Pool, instance: string): Promise<void> {
  await db.query(`UPDATE worlds SET held_until = now() + make_interval(secs => $2) WHERE held_by = $1`, [instance, LEASE_SECONDS]);
  await db.query(`UPDATE characters SET held_until = now() + make_interval(secs => $2) WHERE held_by = $1`, [instance, LEASE_SECONDS]);
}

/** Games opened but never saved, `hours` old and held by no server: their codes go back to the pool
 *  (four letters don't go far). Their member lists go with them, and the handovers they took in are
 *  let go for the character's next game (refunds stay paid: a join pays them). How many freed. */
export async function freeUnsaved(db: Pool, hours = 24): Promise<number> {
  return db.tx(async (q) => {
    const codes = (await q(`DELETE FROM worlds w WHERE saved_at IS NULL AND deleted_at IS NULL
        AND created_at < now() - make_interval(hours => $1) AND (held_by IS NULL OR held_until < now())
        AND NOT EXISTS (SELECT 1 FROM world_saves s WHERE s.world_code = w.code) RETURNING code`, [hours])).rows.map((r) => r.code as string);
    if (codes.length) await q(`UPDATE handovers SET claimed_by_world = NULL, claimed_at = NULL WHERE claimed_by_world = ANY($1) AND applied_generation IS NULL`, [codes]);
    return codes.length;
  });
}
