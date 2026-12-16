# Branch 26 · House Money

Bayhaven · December 16, 2026 · Update #688 · Based on TlKGames/gridlock main at `7d6c0bf`

## How to play

Los Reyes can offer House Money through gang calls and payphones. In a development room, use `/job casino_crew` to start it directly. A suitable local casino and a nearby rendezvous are required. One crew at a time can take the job.

1. The leader starts an eight-minute job. Available crewmates can answer the invitation until the cage stage ends. The first to accept is the runner. The leader fills both roles when playing solo.
2. The leader stays at the cashier marker for three seconds. Leaving early resets the timer.
3. Everyone enters the casino on foot. The runner stays at the vault marker for five seconds. The alarm raises the crew’s wanted level.
4. Regroup within eight meters of the marked payphone. Only accepted participants share the payout. The base reward is $6,000–$8,500 before existing phone bonuses. The leader receives any remainder after splitting whole dollars.

No cash drops or bank gates are created. The mission tracks the take until the group escapes. Other visitors retain access to the gaming floor and tables. Disconnecting a participant cancels the run. A timeout or arrest fails it. Remaining players get priority for another attempt through Los Reyes for three minutes, subject to the usual availability, cooldown and respect checks. A new run starts at the cage. In-progress jobs do not resume after a room restart.

## Re-audit

The [mission test](../scripts/casino-crew.ts) drives room players, crew invitations, phone answers, elapsed time and objective positions. The [mission logic](../src/server/game/missions/casino.ts) uses the casino's local interior plan and the city's generated payphones.

- Verified entrance, counter, vault and exit paths in seeds 1337, 1338, 7, 4242 and 42. Removing the casino vault suppressed the offer. A second crew could not start an overlapping job.
- Verified leader and runner disconnects, a late arrival, a timeout, interrupted holds, wrong-role attempts, an arrest, declined and unanswered calls, and retries through both the payphone and gang offer paths.
- Repeated completion ticks produced one payout. A bystander at the rendezvous received nothing. Three participants split $8,000 into $2,668, $2,666 and $2,666. A solo run paid the full reward.
- A phone regression showed that cancelling the job could lower respect and remove a contact. Cancellation now clears the group without the failure penalty. The ordinary passenger payout test now selects a courier job explicitly, so it checks the original proximity rule independently of the casino roster.
- Eight registered suites passed. The separate bank and vault scripts, production build, TypeScript and core, socket and lobby audits passed. Front-end labels fit on 71 screens across nine viewport sizes.

```sh
node scripts/test-all.mjs casino-crew coop cell story-checkpoints economy-continuity interiors tables gang-territories
node --import tsx scripts/bank.ts
node --import tsx scripts/vault.ts
npm run typecheck
npm run test:audit
npm run build
```

The tests used simulated clients. A live multiplayer playtest is still needed to assess timing and navigation under latency. Nico's new briefing uses the dialogue text fallback without a new recorded voice clip.
