# Bayhaven home offers · Update 614

December 13, 2026 · Priority 3 from audit 611 · TlKGames main at `95e5210`

**Passed the three-profile re-audit.** On main, the buyer offered $10,000 on a vacant home and went offline. The seller listed it for $250 a day, a third player rented it and the room was saved. After reopening the room, the seller accepted the original offer. The buyer owned the home but could not live there. The new test failed on main at that ownership check.

## What changed

SellOw shows whether the buyer can move in, the daily rent for an active lease or rental ad, and what survives closing. Only the landlord sees the tenant's name. The tenant's arrears stay private. An automatic refresh that changes the terms returns the bidder to the list so the same button press cannot switch from making an offer to renting a home.

Each home bid carries the terms the buyer saw. The server checks them before taking funds, stores them with the offer and checks again at acceptance. Rental changes cancel affected offers. The seller can still accept a fresh offer. Older saves have no record of what the bidder agreed to, so outstanding home offers without terms are refunded. Clients running the prior version need to refresh before making a new home bid.

## Results

| Scenario | Result |
| --- | --- |
| Offline buyer, new tenancy, save and reload | Seller kept ownership. The buyer recovered exactly $10,000 after rejoining. Repeated acceptance and payment attempts issued no extra credit. |
| Stale phone screen or missing terms | Neither request created an offer or took money. The listing refresh removed the prior action. |
| Occupied purchase after reload | The buyer saw $250 per day and no move-in rights. The tenant retained access and the new landlord received the next $250. |
| Tenant purchases their own home | The lease ended. The buyer retained access, stored items and placed belongings. |
| Vacant home with a rental ad | Adding, changing or removing the ad cancelled the old offer. Closing on updated terms removed the ad, and the old rate was unavailable after reload. |
| Tenant moves in or out at unchanged rent | Each change refunded the outstanding bid. |
| Two buyers and a replacement offer | Reposting $400 kept both offers. Changing to $410 then restoring $400 refunded each buyer once. |
| Legacy or inconsistent offer | Acceptance before the first periodic check refunded the legacy bid. Repeated periodic checks refunded a mismatched bid once. |

## Verification

All eight targeted suites, three standalone SellOw checks, ten core audit checks, type checking and the production build passed. The full game suite was outside this focused re-audit.

The test exercises the phone's generated listing details and outgoing offer message, the room's message handler, and real save and reload cycles. The checks are headless. They do not measure visual layout on a physical display.

```sh
node scripts/test-all.mjs --jobs 2 sellow-occupancy sellow-rent housing farm-home persistence durable-transfers start-over front-budget
node --import tsx scripts/sellow-deals.ts
node --import tsx scripts/sellow.ts
node --import tsx scripts/sellow-photo-lots.ts
npm run typecheck
npm run test:audit
npm run build
```
