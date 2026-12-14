# Bayhaven rental confirmations · Update 622

December 13, 2026 · Priority 2 from audit 620 · Based on TlKGames main at `19715c3`

**Passed the original reproduction.** A tenant with $10,000 in the bank viewed a home at $250 a day. The landlord raised it to $1,000. The tenant used the phone action from the $250 listing before receiving a refresh.

| Step | Tenant bank | Daily lease |
| --- | ---: | ---: |
| Update 621, stale request | $9,000 | $1,000 |
| Update 622, stale request | $10,000 | None |
| Update 622, fresh confirmation of $1,000 | $9,000 | $1,000 |
| Update 622, repeated confirmation | $9,000 | $1,000 |

On the fixed build the stale action credited the owner $0 and left their home access, stash and placed furniture intact. The owner received exactly $1,000 after the fresh confirmation and its replay.

## What changed

The phone previously sent only a home key. It now sends the displayed daily amount and a unique ID for that rental ad. The server checks both before any debit, credit or lease change. It warns the renter and refreshes the list on a mismatch. A changed ad closes the old details page so a pending input cannot sign at a new rate. A new ad gets a fresh ID even when the same owner relists at the same price in the same game minute.

The server keeps IDs in memory only. A room reload invalidates outstanding quotes without changing saved leases. Deploy the updated server and client together. Older clients must refresh before renting. This change does not revise existing leases or change eviction and refund ordering.

## Focused verification

All ten gameplay scripts below passed. TypeScript, the production build and all ten focused audit checks also passed.

- The permanent rental regression covers price increases and decreases, withdrawal, same-price relisting, missing or mismatched quote data, a quote from another home, insufficient funds, successful signing and repeated confirmation. It also checks a controller action after the list changes.
- A separate Chromium check captured the messages from the actual phone buttons. The original and refreshed buttons sent their respective rates and IDs. Clicking the detached original button after reopening the listing sent no request. The browser used a recording host. The payment replay used local room messages.
- This re-audit targets rental and related gameplay paths. It does not repeat the entire 193-check suite or exercise a live multiplayer server.

## Repeat the checks

```sh
node scripts/test-all.mjs --jobs 3 sellow-rent sellow-occupancy apartment-stashes economy-continuity inventory trade-parts
node --import tsx scripts/sellow.ts
node --import tsx scripts/sellow-deals.ts
node --import tsx scripts/evictions.ts
node --import tsx scripts/rejoin.ts
npm run typecheck
npm run build
npm run test:audit
```
