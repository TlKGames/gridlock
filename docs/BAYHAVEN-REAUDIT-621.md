# Bayhaven trade confirmations · Update 621

December 13, 2026 · Priority 1 from audit 620 · Based on TlKGames main at `b23a32b`

**Passed the original reproduction.** A buyer with $100 cash and $10,000 in the bank saw a $50 phone offer. Before their reply arrived, the seller replaced it with a $5,000 offer for the same phone. The room received the buyer's original acceptance last.

| Result | Update 620 | Update 621 |
| --- | ---: | ---: |
| Buyer paid | $5,000 | $0 |
| Seller received | $5,000 | $0 |
| Phones transferred | 1 | 0 |
| Replacement still available | No | Yes |

The previous request specified only the action. The server looked up the newest offer for the recipient. Each new offer now has a server-generated UUID, including repeated offers with identical terms. Accept and Decline carry the ID captured when the card was rendered. The server checks the recipient's offer ID before consuming anything and enforces the 30-second expiry even between cleanup passes. A stale reply leaves the replacement available for review. Clients without an ID must reload the updated game to answer. Deploy the server and client together. The protection requires the updated server.

## Verification

- The inventory regression uses local room messages to control delivery order. It checks both players' inventories and balances, a second seller, repeated terms, stale acceptance and decline, missing and empty IDs, a valid decline, expiry at exactly 30 seconds, double acceptance of a valid sale and a full inventory.
- A separate Chromium check rendered the original and replacement cards using InventoryScreen and triggered both pairs of buttons. The old callbacks sent the first ID and the new callbacks sent the second. This used a recording host. A live network was outside the test.
- Inventory, trade-parts and apartment-stashes passed. TypeScript, production build, all 10 focused audit checks and whitespace validation passed. This was a focused re-audit. The full 193-check suite was last run on update 620.
- No changes to rental agreements, outstanding credits, game saves or other audit priorities.

## Repeat the automated checks

```sh
node scripts/test-all.mjs --jobs 2 inventory trade-parts apartment-stashes
npm run typecheck
npm run build
npm run test:audit
```
