# Branch 10 · Bayhaven round results

December 15, 2026 · P10-02 / P10-03 · Base `a665dea` (Update 646)

## Reproduction

In six-player Frag race, Money race and Tag rooms, finish round 3.
The server sends the results followed by the mode state for round 4.
Previously the footer kept saying “Round 3 starting…” after that update.
In Tag, a player with 10.3 seconds listed before a player with 10.1
seconds stayed first in the table even though the heading correctly
named the second player. Both rows had been rounded to 10 seconds.

## Changes

The footer waits for the server's next round number. A new result restarts
the eight-second timer. Switching game modes clears the old result.

Tag standings use the original elapsed times. The first row supplies the
winner's name. Exact ties retain player order. The results show tenths,
using hundredths if distinct times would look tied at one decimal.
The live Tag clock still uses whole seconds.

Frag and Money races retain the first qualifying player from the server's
check, including when a second player exceeds the target by more in the
same check. The winner is listed first and remaining scores descend.
Targets, payouts, score resets and message structure are unchanged.

## Re-audit

- Six players received matching results in each mode. All three advanced
  from round 3 to round 4. A replacement joining after one player left
  received the current mode without a stale result.
- Tag checks covered 10.1 and 10.3 in both orders, equal times, 10.03
  versus 10.04 and a 59.96-second carry to 1:00.0.
- Chromium replayed captured room messages through Jobs and MissionHud
  at 640 × 480, 1280 × 720 and 1920 × 1080. The headings, first rows
  and footers agreed. Replaying with no local player, restoring the
  player and changing modes also passed. There is no dedicated spectator
  mode in this build. These were controlled replays, not live remote clients.
- Five suites passed with
  `node scripts/test-all.mjs --jobs 2 round-results coop hud-layout snapshot-sharing display-units`.
  Type checking, production build, front-end budget and
  `npm run test:audit` passed.
