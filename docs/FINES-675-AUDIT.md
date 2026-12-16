# Branch 13 · Ordinary fines · #675

December 16, 2026 · Bayhaven · Based on [main at d559435](https://github.com/TlKGames/gridlock/commit/d55943507ab6697ada7432411dcfbd948a8aa0be)

## What players see

An ordinary arrest costs 20% of cash on hand, rounded down, with a new $100 minimum. The old percentage alone could never exceed the player's cash. The minimum is a tuning choice in `RULES.minimumFine`. Police take available cash and leave bank funds alone. A player with $25 pays $25 immediately and owes $75.

The HUD and character details show the balance. Visit the County Courthouse in Lantern Square from 9 AM until 5 PM in game time. Select an outstanding case at the clerk's window and confirm the cash and bank split. The clerk takes cash first. If the player cannot cover the entire balance, no money changes hands. Paying a case leaves the criminal record intact.

## Case handling

- [Server ledger](../src/server/game/systems/fines.ts) records a unique case ID, issuing jurisdiction, total assessment, cash collected at arrest and status. The room stores the cases by player identity. The character card carries a summary for the most recently played room. Switching rooms does not transfer debt.
- The clerk accepts a case ID and place ID. The server checks the player's own cases, location inside the courthouse, proximity, ability to interact, opening hours and funds. Payment replaces one record and requests a room checkpoint. Replaying a paid case refreshes the receipt and balance without another debit. The ledger retains all open cases and the 16 most recent resolved cases by issue order.
- With no usable courthouse, new arrests keep the old cash-only calculation. A previously outstanding balance is marked waived when reloaded without a clerk. Saves without cases require no migration.
- Jail Time characters and host-enforced Jail Time retain the existing arrest deduction, sentencing and bail rules. Court scheduling, overdue warrants and parole remain follow-up work.

## Re-audit

| Check | Result |
|---|---|
| [Fine cases](../scripts/fines.ts) | Arrest, duplicate bust, insufficient funds, two equal cases, ownership, invalid IDs, office hours and missing courthouse passed. |
| Interrupted payment | Dropped the browser save and receipt. Retrying the same $75 case restored the balance after a single $20 cash and $55 bank debit. Retrying after another restart left $35 in the bank. |
| Persistence | Reopened the room with an unpaid case and again after settlement. The saved account, browser summary and room ledger agreed. Older paid receipts could age out without dropping open cases. |
| Regression coverage | 24 targeted suites passed across runs, including hardcore, jail restart, bail, account storage, economy continuity, interiors and asynchronous saves. TypeScript, production build and 10 core checks passed. |
| Browser | Tested the clerk prompt, closed window, insufficient funds, cancellation, confirmation, paid receipt and HUD clearing at 1280×800, 390×844, 844×390 and 320×568. The front-end sweep passed at nine sizes. All roadmap progress links resolved. |

Local room tests used the memory store and real account row mapping. Browser checks used simulated updates. Live multiplayer and production database failover were not tested.
