# Same-room payment settlement · Branch 07 · #669

December 16, 2026 · [Base on TlKGames main](https://github.com/TlKGames/gridlock/commit/e68e9d8f6d7b68ac196ae44b41063925e9094142)

## Result

Two test accounts started with $100 and $0. An $80 transfer through the game socket left $20 and $80. After the first server process stopped, a second process reopened the saved game. Retrying with the recipient offline returned the original receipt. PostgreSQL held one payment row for the sender and the same $100 total.

The server can settle direct payments. Branch 08 provides the O-Me phone interface, confirmation, payment requests, notes and private history. There is no player-facing send button in #669.

## How money moves

1. The server identifies the sender from the connected character and checks the request ID against that sender’s receipts. A matching retry returns the saved result even after the recipient leaves. Reusing the ID with another amount or recipient fails.
2. A new payment requires two distinct online characters in the same room. The amount must be a positive whole number within the sender’s bank balance and the existing $1 billion account limit. Cash in hand stays untouched.
3. The room reserves the debit from available funds. It includes the credit in frozen save data and withholds it from the recipient’s spendable balance until commit. Each character can have one settlement in flight. An ordinary departure keeps the character’s write with the payment. Permanent checkout waits.
4. The existing save worker compresses the world. The main thread orders that save behind earlier writes for the world and its characters. PostgreSQL locks the character rows in ID order and commits the world, both character snapshots, their payment versions and a unique receipt in one transaction. A missing lease or stale participant aborts settlement. The memory store prepares both rows before applying either.
5. The room releases the credit and sends success only after storage confirms the transaction. A failed write stays pending for save retry. Before commit, a server crash leaves the prior durable balances. After commit, the original request ID recovers the receipt. Older character writes cannot overwrite either balance even when their timestamps are newer.

## Re-audit

| Check | Outcome |
|---|---|
| [Settlement tests](../scripts/payment-ledger.ts) | Passed in memory and isolated PostgreSQL. Covered an interrupted room, overlapping sends, duplicate captures, conflicting retries, lost acknowledgements, an older queued write, stale versions, disconnect, zero remaining balance and invalid amounts. |
| Transaction rollback | Withdrew the recipient lease and separately injected an error after database writes. Neither test left a partial balance or receipt. |
| [Server replacement](../scripts/pg-server.ts) | All 14 checks passed, including the two-process replay above. |
| Regression suites | All 15 targeted suites passed. Standalone bank checks and the PostgreSQL store contract also passed. |
| Build and server | TypeScript, the production build and all 10 server audit checks passed. |
| Browser layout | 87 screens at each of nine viewport sizes passed the layout checks. |

## Reproduction

```sh
node scripts/test-all.mjs payment-ledger economy-continuity persistence save-off-tick store accounts rooms durable-transfers save-backup character-import public-games check-out jail-restart delete-games start-over --jobs 3
node --import tsx scripts/bank.ts
npm run typecheck
npm run build
npm run test:audit
```

With `DATABASE_URL` set to a test PostgreSQL instance, run the following checks. Each creates a separate schema and drops it afterward. The settlement tests deliberately log simulated failures.

```sh
node --import tsx scripts/store.ts
node --import tsx scripts/payment-ledger.ts
node --import tsx scripts/pg-server.ts
```

## Release notes

[Migration 0006](../src/server/db/migrations/0006_payments.sql) adds the payments table and a character payment version that defaults to zero. The normal database startup runs it. The audit used a local test database. No hosted database was modified. Use the updated server on every writer before enabling transfers for players. Older binaries do not enforce the version check.

The new client should keep the same request ID through retries and treat a pending reply as unresolved. A prolonged storage outage can keep funds reserved until recovery. These tests covered correctness and restart behavior. They did not measure high-volume transfer throughput or live multiplayer latency.
