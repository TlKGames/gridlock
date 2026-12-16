# Branch 14 · Court hearings · #676

December 16, 2026 · Bayhaven · Based on [main at db70309](https://github.com/TlKGames/gridlock/commit/db70309d4fdf34c9d5798c669bc91bee8ec57757)

## Playtest

1. Arrest a saved character with Jail Time enabled on the character or by the host. Check the charge sheet, HUD and character details for the next in-game date. Ordinary players still use the [fine ledger](FINES-675-AUDIT.md).
2. Have another player post full bail. As the defendant, visit the County Courthouse clerk in Lantern Square from 9 AM until just before 5 PM the next game day. Take a plea. Check the payer's bank even if they left before the hearing.
3. Turn bail off before a new arrest. Use the cell's charge sheet during court hours to choose trial, or wait in custody for automatic trial at closing. Check that the court credits time served.
4. In a separate case post bail and let the room reach 5 PM. Rejoin. Look for a bench warrant, persistent wanted stars, lost bail and an increased sentence on arrest.

## Rules chosen for this branch

- The room owns the clock. The [case](../src/server/game/systems/hearings.ts) saves an absolute game day, charges, prior record, witnessed incidents, bail, payment and outcome under the player's room profile. The server's custody record links to the case by ID. The character card summarizes the last played room. Switching rooms does not move the hearing or transfer its warrant. Absent players catch up on rejoining.
- A plea halves the original term, rounded down with a one-day minimum. A trial conviction carries the original term. Two witnessed felony incidents convict a first offender, one convicts a repeat offender. These are incident reports, not unique witnesses. The evidence is fixed at arrest. An acquittal clears custody but keeps the game's existing arrest record.
- Custody retains the existing real-time limit and offline credit. Serving the full term before court ends the case. Prisoners can never miss court solely because bail was disabled. A released defendant's deadline advances only with the game clock.
- Full bail returns on appearance, including after conviction. Bond fees stay spent. A new arrest revokes release and combines charges, adding one day to the longer term. A missed hearing adds two instead. The existing 14-day cap applies. Court sentences cannot be bailed again. Older sentences and towns without a working clerk retain timed refunds.
- Parole, good behavior and warrants for overdue ordinary fines remain separate work.

## Re-audit

| Check | Result |
|---|---|
| [Court calendar](../scripts/court-calendar.ts) | Passed saved remand, payment, restart before opening, 9 AM and 4:59 PM appearances, 5 PM cutoff on reload and automatic trial. |
| Settlement | Passed stale ID and remote submissions, repeated requests, offline third-party refund, self-refund, retained bond fee, late bail, disabled bail, merged charges, forfeiture and warrant enforcement across reconnects. Payer keys stay private. |
| Regression | 19 checks passed including fines, calendar persistence and recovery, jail restart, legacy bail, breakout, check-out, payments and room persistence. The legacy bail fixture disables the clerk to exercise the original timed refund. |
| Browser | Local Chromium with generated Bayhaven, real menus and simulated profile messages passed clerk and in-cell controls at 1280×800, 390×844, 844×390 and 320×568. Checked confirmation, cancellation, action payloads and row fit. |
| Build and audit | TypeScript, production build and core, socket and lobby audits passed. |

Repeat the focused checks with `node scripts/test-all.mjs court-calendar fines bail calendar-persistence jail-restart hardcore breakout`. The restart checks reload saved rooms and character records in the memory store. They do not simulate a production database failure between writes. No live multiplayer deployment or human playtest was performed.
