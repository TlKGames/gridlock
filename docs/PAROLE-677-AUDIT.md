# Branch 15 · Early release and parole · #677

December 16, 2026 · Bayhaven · Based on [main at 6258b6b](https://github.com/TlKGames/gridlock/commit/6258b6b56f2ffa9370339beba55634dfc6780fdf)

## Playtest

1. Use a saved Jail Time character with no previous sentences. After arrest, stay in custody and take a multiday sentence. The cell's charge sheet shows time to review. A clean first term reaches review halfway through, including connected time on uninterrupted remand.
2. On release, verify the clothes and stored items return once. Read the room and date on the HUD or character details. At the County Courthouse in Lantern Square choose **Check in** at the counter between 9 AM and 5 PM in game time. Rejoin and check the visit count and next appointment.
3. In a separate run miss the appointment or get arrested. Verify return to custody with the original release deadline, no second bail or early release, and a single return of belongings at the end.
4. Compare against a prisoner who attempts a breakout. They should lose eligibility, even after rejoining. Ordinary arrests still use the fine ledger.

## Rules to playtest

- The [review rules](../src/server/game/systems/parole.ts) use 50% of the sentence for a first term. Each prior sentenced term adds 10 percentage points up to 90%. Approval starts at 100% for clean first terms and drops by 15 points per prior term to a floor of 20%. One draw is stored as a decision at sentencing. Reconnecting never rerolls it.
- Starting a valid breakout, attacking another person, committing a felony or carrying contraband in custody disqualifies that term. Intake storage is excluded. Posting bail ends uninterrupted custody credit. Misconduct follows the case through bail.
- The original sentence clock still runs offline. Conduct credit uses connected simulation seconds. The server saves accumulated credit every 30 seconds, at review, at sentencing and on normal disconnect. A hard crash could lose unflushed credit. Rejoining starts a fresh timer from the saved amount. Existing sentences without conduct data keep their original release rules.
- Early release requires a reachable courthouse appointment. The first visit allows at least two in-game hours before closing. The next visit is on the following game day if at least an hour of the original term would remain after closing. Short terms without a viable visit run to completion.
- The existing courthouse counter handles parole officer visits. The server validates room, appointment ID, position, time and ability to interact. The character's server fate holds the original term, appointment and visit count. If the assigned counter disappears on reload, the server reschedules or waives remaining visits. Successful final check-in leaves supervision active until the original deadline.
- Arrest during supervision or a missed visit returns the character for the unexpired balance. The ordinary release path returns their current belongings. The room calendar determines appointments, while the original wall-clock deadline ends supervision even if the game was stopped.

## Re-audit

[Parole checks](../scripts/parole.ts) use controlled clocks, saved character records and reloaded rooms. The browser checks use local Chromium, the generated Bayhaven courthouse and simulated profile messages. No production database, live multiplayer deployment or human playtest was involved.

| Check | Result |
|---|---|
| Eligibility and restarts | Passed a reconnect with one second of credit still required. Five seconds offline earned no credit. The review decision and original deadline survived reload. |
| Check-in | Passed three visits, clean completion, wrong location, invalid place, stale ID, replay, early submission and reconnects before and after a visit. |
| Revocation | Passed a missed 5 PM check-in on reload, another arrest and disconnect during arrest. All preserved the original deadline. |
| Custody | Passed loss of eligibility after a fight, contraband or a breakout attempt. Both early and regular release restored the stored kit exactly once. |
| Regression | 20 checks passed including parole, court calendar, fines, bail, jail restart, calendar recovery, inventory persistence and payments. |
| Browser controls | Passed check-in, visit confirmation, review countdown, disqualification display, hearing and fine controls at 1280×800, 390×844, 844×390 and 320×568. |
| Build | TypeScript, production bundle, core, socket and lobby audits passed. |

The old front-menu audit required at least 79 screens regardless of roadmap size. Moving the completed court card to What’s New removed that card and its progress screens. The revised audit checks every current roadmap card, the number of linked updates per card and at least 28 other visits. All 76 screens passed at nine viewport sizes.

Run the focused checks with `node scripts/test-all.mjs parole court-calendar fines bail jail-restart hardcore breakout calendar-persistence`.
