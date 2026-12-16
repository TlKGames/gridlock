// Accounts and the characters they own, in Postgres (pgStore.ts). A character's row: identity and
// money in columns, the rest in jsonb documents (characterRows.ts). Names are unique per universe,
// ignoring case (the database's index decides, so two claims at once can't both have one).
import type { CharacterSave } from '../../shared/packs';
import type { Fate } from '../../shared/hardcore';
import { NAME_TAKEN, RECOVERY_LOCK_MS, RECOVERY_TRIES, type Account, type CharacterEdit, type Claim, type RecoveryRecord } from './accountTypes';
import { fromRow, toRow, type CharacterRow } from './characterRows';
import { hashOf, newAccountId, newKey, newLogin } from './keys';
import { MAX_CHARACTERS } from '../../shared/packs';
import type { Query, Pool } from './pool';

const nameClash = (err: unknown) => (err as { code?: string; constraint?: string })?.code === '23505' && (err as { constraint?: string }).constraint === 'characters_name';
const ms = (v: unknown) => (v instanceof Date ? v.getTime() : Number(v) || 0);

export const SELECT = `SELECT id, universe, account_id, name, look, voice, created_at, last_played_at, played_seconds, days_played, cash, bank, xp, deaths,
  rules, fate, progress, garage, gear, deleted_at, held_by, payment_version FROM characters`;

export function rowOf(r: Record<string, unknown>): CharacterRow {
  return {
    id: r.id as string, universe: r.universe as string, name: (r.name as string) ?? '', look: (r.look ?? {}) as CharacterRow['look'],
    ...(r.voice ? { voice: r.voice as string } : {}), created: ms(r.created_at), lastPlayed: ms(r.last_played_at ?? r.created_at),
    played: Number(r.played_seconds) || 0, days: Number(r.days_played) || 0, cash: Number(r.cash) || 0, bank: Number(r.bank) || 0,
    xp: Number(r.xp) || 0, deaths: Number(r.deaths) || 0, ...(r.rules ? { rules: r.rules as CharacterRow['rules'] } : {}),
    progress: (r.progress ?? {}) as Record<string, unknown>, garage: (r.garage ?? {}) as CharacterRow['garage'], gear: (r.gear ?? {}) as CharacterRow['gear'],
  };
}
const gameOf = (r: Record<string, unknown>): CharacterSave => fromRow(rowOf(r), (r.fate ?? {}) as Fate);

/** The row's columns in the order SET and VALUES use them ($2 on: $1 is the id). */
const values = (row: CharacterRow) => [row.name, JSON.stringify(row.look), row.voice ?? null, row.created, row.lastPlayed, row.played, row.days,
  row.cash, row.bank, row.xp, row.deaths, row.rules ? JSON.stringify(row.rules) : null, JSON.stringify(row.progress), JSON.stringify(row.garage), JSON.stringify(row.gear)];
const SET = `name = $2, look = $3, voice = $4, created_at = to_timestamp($5 / 1000.0), last_played_at = to_timestamp($6 / 1000.0), played_seconds = $7,
  days_played = $8, cash = $9, bank = $10, xp = $11, deaths = $12, rules = COALESCE($13, characters.rules), progress = $14, garage = $15, gear = $16,
  row_version = characters.row_version + 1, updated_at = now()`;

export async function createAccount(db: Pool): Promise<{ id: string; key: string; login: string }> {
  const id = newAccountId(), key = newKey();
  for (let tries = 0; ; tries++) {
    const login = newLogin();
    try {
      await db.tx(async (q) => {
        await q('INSERT INTO accounts (id, login) VALUES ($1, $2)', [id, login]);
        await q('INSERT INTO account_keys (key_hash, account_id) VALUES ($1, $2)', [hashOf(key), id]);
      });
      return { id, key, login };
    } catch (err) {
      // Two accounts drawing the same login (about one in a trillion): draw again.
      if ((err as { constraint?: string }).constraint !== 'accounts_login_key' || tries > 3) throw err;
    }
  }
}

/** The account a key opens. When it was last used is kept to the hour: written only once it's an
 *  hour old, not on every request and join (the update runs with the read, in one statement). */
export async function accountFor(db: Pool, key: string): Promise<Account | null> {
  const r = (await db.query(`WITH k AS (SELECT account_id FROM account_keys WHERE key_hash = $1 AND revoked_at IS NULL),
      used AS (UPDATE account_keys SET last_used_at = now() WHERE key_hash = $1 AND revoked_at IS NULL AND last_used_at < now() - interval '1 hour')
    SELECT a.id, a.login, a.recovery_hash IS NOT NULL AS recovery FROM accounts a JOIN k ON a.id = k.account_id`, [hashOf(key)])).rows[0];
  return r ? { id: r.id, login: r.login, recovery: !!r.recovery } : null;
}

export async function setRecovery(db: Pool, account: string, hash: string): Promise<void> {
  await db.query(`UPDATE accounts SET recovery_hash = $2, recovery_set_at = now(), recovery_failures = 0, recovery_locked_until = NULL WHERE id = $1`, [account, hash]);
}

export async function recoveryOf(db: Pool, login: string): Promise<RecoveryRecord | null> {
  const r = (await db.query('SELECT id, recovery_hash, recovery_locked_until FROM accounts WHERE login = $1', [login])).rows[0];
  return r ? { account: r.id, hash: r.recovery_hash ?? null, lockedUntil: ms(r.recovery_locked_until) } : null;
}

export async function recoveryTried(db: Pool, account: string, right: boolean, expected: string | null): Promise<string | null> {
  if (!right) {
    await db.query(`UPDATE accounts SET
        recovery_locked_until = CASE WHEN recovery_failures + 1 >= $2 THEN now() + make_interval(secs => $3) ELSE recovery_locked_until END,
        recovery_failures = CASE WHEN recovery_failures + 1 >= $2 THEN 0 ELSE recovery_failures + 1 END
      WHERE id = $1 AND recovery_hash IS NOT DISTINCT FROM $4 AND (recovery_locked_until IS NULL OR recovery_locked_until <= now())`, [account, RECOVERY_TRIES, RECOVERY_LOCK_MS / 1000, expected]);
    return null;
  }
  const key = newKey();
  return db.tx(async (q) => {
    const valid = await q(`UPDATE accounts SET recovery_failures = 0, last_seen_at = now()
      WHERE id = $1 AND recovery_hash = $2 AND (recovery_locked_until IS NULL OR recovery_locked_until <= now())`, [account, expected]);
    if (!valid.rowCount) return null;
    await q('INSERT INTO account_keys (key_hash, account_id) VALUES ($1, $2)', [hashOf(key), account]);
    return key;
  });
}

export async function characters(db: Pool, account: string, universe: string): Promise<CharacterSave[]> {
  const rows = (await db.query(`${SELECT} WHERE account_id = $1 AND universe = $2 AND deleted_at IS NULL ORDER BY last_played_at DESC NULLS LAST`, [account, universe])).rows;
  return rows.map(gameOf);
}

export async function ownedCharacter(db: Pool, account: string, id: string): Promise<CharacterSave | null> {
  const r = (await db.query(`${SELECT} WHERE id = $1 AND account_id = $2 AND deleted_at IS NULL`, [id, account])).rows[0];
  return r ? gameOf(r) : null;
}

// Serialize both entry points on the same account before counting its active roster.
async function full(q: Query, account: string, universe: string): Promise<boolean> {
  await q('SELECT id FROM accounts WHERE id = $1 FOR NO KEY UPDATE', [account]);
  const r = await q('SELECT count(*) AS n FROM characters WHERE account_id = $1 AND universe = $2 AND deleted_at IS NULL', [account, universe]);
  return Number(r.rows[0].n) >= MAX_CHARACTERS;
}

export async function createCharacter(db: Pool, account: string, c: CharacterSave): Promise<CharacterSave | string> {
  const row = toRow(c);
  try {
    const made = await db.tx(async (q) => {
      if (await full(q, account, c.universe)) return 'full';
      const r = await q('INSERT INTO characters (id, universe, account_id) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING', [c.id, c.universe, account]);
      if (!r.rowCount) return false;
      await q(`UPDATE characters SET ${SET} WHERE id = $1`, [c.id, ...values(row)]);
      return true;
    });
    if (made === 'full') return 'Character limit reached.';
    if (!made) return 'That character already exists.';
  } catch (err) {
    if (nameClash(err)) return NAME_TAKEN;
    throw err;
  }
  return fromRow(row);
}

export async function claimCharacter(db: Pool, account: string, c: CharacterSave): Promise<Claim> {
  const row = toRow(c);
  try {
    return await db.tx(async (q) => {
      const atLimit = await full(q, account, c.universe);
      const have = (await q('SELECT account_id, deleted_at FROM characters WHERE id = $1 FOR NO KEY UPDATE', [c.id])).rows[0];
      if (have?.account_id) return have.account_id === account && !have.deleted_at ? 'mine' : 'taken';
      if (have?.deleted_at) return 'taken';
      if (atLimit) return 'full';
      // New, or a bare row a world made first (its fate, its goods): theirs now, as their browser had it.
      if (!have) await q('INSERT INTO characters (id, universe) VALUES ($1, $2)', [c.id, c.universe]);
      await q(`UPDATE characters SET ${SET}, account_id = $17 WHERE id = $1`, [c.id, ...values(row), account]);
      return 'claimed' as const;
    });
  } catch (err) {
    if (nameClash(err)) return 'name';
    throw err;
  }
}

export async function editCharacter(db: Pool, account: string, id: string, edit: CharacterEdit): Promise<string | null> {
  try {
    return await db.tx(async (q) => {
      const r = (await q(`${SELECT} WHERE id = $1 AND account_id = $2 AND deleted_at IS NULL FOR NO KEY UPDATE`, [id, account])).rows[0];
      if (!r) return 'That character is no longer available.';
      const prev = rowOf(r);
      const row = toRow({ ...fromRow(prev), ...edit }, prev);
      await q(`UPDATE characters SET ${SET} WHERE id = $1`, [id, ...values(row)]);
      return null;
    });
  } catch (err) {
    if (nameClash(err)) return NAME_TAKEN;
    throw err;
  }
}

export async function deleteCharacter(db: Pool, account: string, id: string): Promise<boolean> {
  const r = await db.query('UPDATE characters SET deleted_at = now(), held_by = NULL WHERE id = $1 AND account_id = $2 AND deleted_at IS NULL', [id, account]);
  if (r.rowCount === 1) await db.query('WITH cleared AS (DELETE FROM world_ownership WHERE character_id = $1) DELETE FROM character_holdings WHERE character_id = $1', [id]);
  return r.rowCount === 1;
}

/** Started over: everything earned and bought goes, the summary of what they held in each game too
 *  (each world clears up after them as it next opens: server/startOver.ts). */
export async function resetCharacter(db: Pool, id: string, fresh: CharacterSave, at: number): Promise<void> {
  await db.tx(async (q) => {
    const updated = await q(`UPDATE characters SET ${SET}, start_over_at = GREATEST(start_over_at, $17)
      WHERE id = $1 AND deleted_at IS NULL`, [id, ...values(toRow(fresh)), at]);
    if (!updated.rowCount) throw new Error('Character disappeared during reset');
    await q('DELETE FROM character_holdings WHERE character_id = $1', [id]);
    await q('DELETE FROM world_ownership WHERE character_id = $1', [id]);
  });
}

// (Rooms' progress onto characters: pgCharacterWrites.ts. Row locks are `FOR NO KEY UPDATE` here and
// everywhere, as no key ever changes: they keep writers of one row apart without blocking the
// foreign-key checks of rows that point at it, handovers or a join's character_games, which would
// otherwise wait on them and could deadlock.)
