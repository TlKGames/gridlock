# Bayhaven apartment stashes · Update 617

December 13, 2026 · Priority 6 from audit 611 · TlKGames main at `602d81d`

**Both lease orders passed.** On seed 1337, apartments 5A (home 956) and 2C (home 949) share the entrance to lot 861. On main, storing a sandwich in 5A and renting 2C produced the home list [949, 956]. Inventory always opened the empty grid for 949. A quick transfer could no longer retrieve the sandwich.

## Fix

The server now lists all accessible locations at the entrance and sends the contents of only the selected grid. Choose a unit above the inventory grid or press LB or L1 to cycle. The labels use the same building and apartment numbers as SellOw. A single stash opens directly. An open trunk retains priority.

Selection belongs to the current player session. Each transfer checks current occupancy and location. A stale target triggers a fresh inventory view. Quick transfers and drags at a shared door require an explicit target. Existing owner and home save keys are unchanged. No save migration is needed.

## Re-audit

The automated regression uses room messages, saves to disk and opens a fresh room for each rental order.

| Check | 5A then 2C | 2C then 5A |
| --- | --- | --- |
| Select either unit and move separate items | Pass | Pass |
| Reopen both after disk reload | Pass | Pass |
| Block a second profile and an out-of-range request | Pass | Pass |
| Withdraw the first item and return it once | Pass | Pass |
| Leave the first unit and find one sandwich in the deposit box | Pass | Pass |
| Reject late drag and quick transfer requests to that unit | Pass | Pass |
| New tenant starts empty and keeps a separate stash | Pass | Pass |
| Retrieve the remaining unit's bandages | Pass | Pass |

All eight targeted scripts and ten core checks passed. Type checking and the production build passed. The expanded apartment test also passed separately. A simulated DOM check exercised the dropdown, pending selection, controller cycling and return to a single grid. Visual layout and physical controller input remain unverified.

```sh
node scripts/test-all.mjs --jobs 2 apartment-stashes inventory sellow-rent sellow-occupancy farm-home asset-settlement durable-transfers trade-parts
npm run typecheck
npm run test:audit
npm run build
```
