# Bayhaven rent and pending credits · Update 623

December 13, 2026 · Priority 3 from audit 620 · Based on TlKGames main at `da1e774`

**The original case passed.** A tenant owed two days at $250 per day and had $0 in the bank. They offered $9,500 cash for the home. The owner declined while the tenant was away. The room advanced to the next day, saved and reopened. The tenant returned before the first tick with a $9,500 refund due.

| Result | Update 622 | Update 623 |
| --- | ---: | ---: |
| Bank on rejoin | $0 | $9,500 |
| Rent due including the new day | $750 | $750 |
| Rent paid | $0 | $750 |
| Bank after first tick | $9,500 | $8,750 |
| Lease | Evicted | Retained, $0 overdue |

## Why it happened

Rent collection ran before the property app paid deferred credits. The game now claims the returning player's settled credits during join, before the first character save and rent check. It removes that player's pending entry, posts the amount to their bank, sends the payment notice and requests a checkpoint. Active offers remain held until settled. Offer expiration, billing rules and the save format are unchanged.

## Verification

- The new automated test uses two homes and one landlord. The second tenant received only $100 against $750 due. That money was collected and the remaining $650 still triggered eviction under the three-day rule.
- The offline landlord accrued $850 across the two homes. Including $500 of first-day payments, the landlord had $1,350 on return. Two further save and reload cycles kept that balance and the first tenant's $8,750 unchanged, with no unclaimed payments.
- A character with $125 in the bank received $400 and $50 of pending credits. The first character save contained $575. The next tick left that balance unchanged.
- Ten targeted gameplay scripts, the TypeScript check, production build and ten focused audit checks passed. These were local room and save tests. The full game suite and live multiplayer deployment were outside this re-audit. The change prevents future incorrect evictions. It cannot reconstruct leases already lost.

## Reproduction commands

```sh
node scripts/test-all.mjs --jobs 3 sellow-credits sellow-rent sellow-occupancy apartment-stashes economy-continuity start-over inventory
node --import tsx scripts/sellow-deals.ts
node --import tsx scripts/evictions.ts
node --import tsx scripts/rejoin.ts
npm run typecheck
npm run build
npm run test:audit
```
