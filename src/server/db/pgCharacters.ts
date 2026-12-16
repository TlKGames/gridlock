// Characters' fate, start-over and joins in Postgres (pgStore.ts). A join reads the character's fate
// and start-over time and claims the deleted games' goods for the world it's joining, in one
// transaction; each refund is paid once, whichever world claims it.
import type { Pool } from './pool';
import { ensureCharacter, LEASE_SECONDS } from './pgWorlds';
import type { CharacterFate, GameHoldings, JoinPass, Parcel } from './types';

export async function joinPass(db: Pool, character: string, universe: string, code: string): Promise<JoinPass> {
  return db.tx(async (q) => {
    await ensureCharacter(q, character, universe);
    const c = (await q('SELECT fate, start_over_at, payment_version FROM characters WHERE id = $1 FOR NO KEY UPDATE', [character])).rows[0];
    await q(`INSERT INTO character_games (character_id, world_code) SELECT $1, $2 WHERE EXISTS (SELECT 1 FROM worlds WHERE code = $2)
      ON CONFLICT (character_id, world_code) DO UPDATE SET last_at = now()`, [character, code]);
    // New goods, and goods this world claimed before and never recorded (it crashed first).
    const rows = (await q(`UPDATE handovers SET claimed_by_world = $2, claimed_at = COALESCE(claimed_at, now())
      WHERE character_id = $1 AND applied_generation IS NULL AND created_at > $3 AND (claimed_by_world IS NULL OR claimed_by_world = $2)
      RETURNING id, from_world, refund, notes, stashes, vehicles, created_at, refund_paid_at`, [character, code, c.start_over_at])).rows;
    rows.sort((a, b) => a.created_at - b.created_at);
    const unpaid = rows.filter((r) => !r.refund_paid_at);
    const refund = unpaid.reduce((sum, r) => sum + r.refund, 0);
    if (unpaid.length) {
      // Paid into the character's bank here, as it's marked paid: kept even if the world crashes
      // before its next save, or the room turns the join away. (The room adds `refund` to the bank
      // it read just before, so its copy agrees.)
      await q('UPDATE handovers SET refund_paid_at = now() WHERE id = ANY($1)', [unpaid.map((r) => r.id)]);
      if (refund > 0) await q('UPDATE characters SET bank = bank + $2, row_version = row_version + 1, updated_at = now() WHERE id = $1', [character, refund]);
    }
    const handovers: Parcel[] = rows.map((r) => ({ id: r.id, from: r.from_world, created: r.created_at, refund: r.refund, notes: r.notes, stashes: r.stashes, vehicles: r.vehicles }));
    return { paymentVersion: Number(c.payment_version), fate: c.fate as CharacterFate, startOverAt: c.start_over_at, handovers, refund };
  });
}

export async function fate(db: Pool, character: string): Promise<CharacterFate> {
  return ((await db.query('SELECT fate FROM characters WHERE id = $1', [character])).rows[0]?.fate ?? {}) as CharacterFate;
}

/** A character checked out (`gone`) is done for good: deleted from its account, its name freed. */
export async function setFate(db: Pool, character: string, universe: string, f: CharacterFate): Promise<void> {
  await db.query(`INSERT INTO characters (id, universe, fate) VALUES ($1, $2, $3)
    ON CONFLICT (id) DO UPDATE SET fate = EXCLUDED.fate, updated_at = now(), row_version = characters.row_version + 1,
      deleted_at = CASE WHEN $4 THEN COALESCE(characters.deleted_at, now()) ELSE characters.deleted_at END`, [character, universe, JSON.stringify(f), !!f.gone]);
}

export async function markStartedOver(db: Pool, character: string, universe: string, at: number): Promise<void> {
  await db.query(`INSERT INTO characters (id, universe, start_over_at) VALUES ($1, $2, $3)
    ON CONFLICT (id) DO UPDATE SET start_over_at = GREATEST(characters.start_over_at, EXCLUDED.start_over_at), updated_at = now()`, [character, universe, at]);
}

/** What the character holds in each game (server/holdings.ts), by game, as of each one's last save. */
export async function holdings(db: Pool, id: string): Promise<GameHoldings> {
  const rows = (await db.query(`SELECT h.world_code, h.kind, h.name, h.value FROM character_holdings h JOIN worlds w ON w.code = h.world_code
    WHERE h.character_id = $1 AND w.deleted_at IS NULL ORDER BY h.world_code, h.value DESC`, [id])).rows;
  const out: GameHoldings = {};
  for (const r of rows) (out[r.world_code] ??= []).push({ kind: r.kind, name: r.name, value: Number(r.value) });
  return out;
}

// ---- Character leases: one server at a time has a character in a game (a deploy's overlap) ----

/** Takes the character for `instance` (free, already its own, or lapsed: a server that died). */
export async function holdCharacter(db: Pool, instance: string, id: string): Promise<boolean> {
  const r = await db.query(`UPDATE characters SET held_by = $2, held_until = now() + make_interval(secs => $3)
    WHERE id = $1 AND deleted_at IS NULL AND (held_by IS NULL OR held_by = $2 OR held_until < now())`, [id, instance, LEASE_SECONDS]);
  return r.rowCount === 1;
}

export async function releaseCharacter(db: Pool, instance: string, id: string): Promise<void> {
  await db.query('UPDATE characters SET held_by = NULL, held_until = NULL WHERE id = $1 AND held_by = $2', [id, instance]);
}
