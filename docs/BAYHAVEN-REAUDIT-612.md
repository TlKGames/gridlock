# Bayhaven tenant purchase re-audit · Update 612

December 13, 2026 · Priority 1 from audit 611 · Base `TlKGames/gridlock` main at `6e9971a`

**Passed.** A tenant who buys the home keeps possession, furniture and stash. The housing market clears the matching tenancy, including outstanding rent, and any stale rental listing at transfer and when opening an older save. The seller still vacates normally. A lease held by someone else survives a change of landlord.

## Reproduction and results

On seed 1337 the seller let home 3853 for $250 per game day and accepted the tenant's $10,000 offer. The original build left the same profile as owner and tenant. With an empty bank account, the third daily rental update evicted the buyer for $750, moved their item to safe deposit and relisted the home. A new player could rent it. The new regression test also failed on the original code at the assertion that the lease had ended.

| Check | Observed on the branch |
| --- | --- |
| Purchase followed by four daily updates | The owner kept the home, one stashed item and one placed item. No arrears or eviction texts. A new renter was refused. |
| Save and rejoin with $0 or $5,000 | Both balances stayed unchanged across four days. The buyer retained the home and stash. SellOw removed the lease action. |
| Simulated 30-day absence | The returning owner retained access after the absence and four more daily updates. |
| Cross-version save | Exported the serialized room from 611, then imported it in a separate 612 process using the test store. The next save retained owner, lot, unit and $10,000 purchase price and omitted the self-lease. |
| Older lease with arrears, expired absence and stale listing | Repaired before the first rental update. The home remained available to its owner through a second save and reopen. |
| Third-party sale | The original tenant remained in place when a different player bought the home. |

This repair needs a matching owner and tenant in the save. If eviction already completed, the game cannot distinguish the resulting listing from one created intentionally. It leaves existing listings, other tenants and safe deposit items alone in that case. Disclosure of changed lease terms to outside bidders remains priority 3.

## Verification

Type checking, production build, all 16 affected checks, all 10 core audit checks and four additional scripts passed. The standard rental test includes the purchase, third-party sale, belongings and older-save cases. The balance, long absence and cross-version runs used separate probes with disposable room data. This was a focused re-audit.

```sh
npm run typecheck
npm run build
npm run test:audit
node scripts/test-all.mjs --changed 6e9971a --jobs 2
node --import tsx scripts/sellow-deals.ts
node --import tsx scripts/sellow.ts
node --import tsx scripts/evictions.ts
node --import tsx scripts/rejoin.ts
```
