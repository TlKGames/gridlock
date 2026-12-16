# O-Me phone payments · Branch 08 · #670

Reviewed on December 16, 2026, from TlKGames main at `b125856`. This branch adds the phone interface to the [payment ledger](PAYMENT-669-AUDIT.md).

## Playtest

1. Join one game as three characters. Open **Phone → O-Me**. Choose **Request money**, pick a payer and enter $40 with a distinctive note. Verify the name, last six ID characters and amount before confirming.
2. Rename the requester and rejoin. Open **Requests** as the payer. Confirm that the same ID appears with the new name. Approve twice. Each side should see one receipt and a $40 change in its bank balance.
3. Check the third character's requests and payment history. Neither should show the note. Decline a second request and verify that it cannot be paid.
4. Send enough payments to fill a page. Check **Older** and **Newer**. For a delayed payment use **Check again** to reuse the original transaction ID.

## Re-audit

Type checking and the production build passed. All 18 targeted suites and 10 core, socket and lobby checks passed. The separate front-end layout sweep visited 84 screens at each of nine viewport sizes.

- [Payment app tests](../scripts/payment-app.ts) passed in memory and isolated PostgreSQL. The server ignored substituted amounts, notes and recipients on approval, rejected other characters' decisions and kept private entries out of unrelated histories.
- A forced PostgreSQL rollback left the request pending and created no receipt. Retrying settled it once. After that $40 transfer and seven $1 payments, balances were $53, $47 and $0. Six receipts appeared on the first page and two on the second, with no duplicates.
- [Server restart test](../scripts/pg-server.ts) checked a real WebSocket history response through the room worker and replayed the original payment after process replacement. The bank was debited once.
- Chromium exercised the phone with simulated replies at four viewport sizes. Checks included editing, escaping note text, confirmation, retry after closing and reopening the phone, request review and pagination. During review, the Back button was changed to keep an outstanding payment available for retry.

## Scope and deployment

The server applies [migration 0007](../src/server/db/migrations/0007_ome.sql) on startup. Existing receipts receive an empty note. Requests belong to a game and receipts follow the character. Sending or approving requires both characters online in the same game. A payer can decline while the requester is offline. Notes allow 80 UTF-16 code units and pages contain up to six entries.

Testing used local servers and a temporary database. No hosted database, public multiplayer session or production load test was involved.
