# Bayhaven desktop replay

Branch 00 adds measurement tools only. Nothing changes in the shipped client, server, saves or player-facing release notes.

Use a full Git clone with Update 633 in local history, Node 22+, installed dependencies (`npm ci`), and hardware-accelerated Chrome or Edge. Run from the project root. Set CHROME to an executable path if needed. Close other benchmarks and leave each browser in front. The temporary checkouts use the installed node_modules, so reinstall after dependency changes. The reference bundle must still match exactly.

## One paired run

Double-click `scripts/visual-replay/Run.cmd` on Windows or run

```sh
node scripts/visual-replay/pair.mjs
```

This builds f927592ae5ee9cbbdc2aae797d17e0a16383252c and then the HEAD pinned at launch in separate disposable checkouts. Local edits are flagged and excluded. Servers use loopback and in-memory rooms. Six fresh browser profiles per build cover 720p and 1080p at Low, Medium and High. Keep the sibling Gridlock-replay folder or Windows ZIP. Nothing is uploaded. Logs may contain paths and adapter details.

On the tooling branch expect identical game hashes. For a rendering change, investigate identicalBundle=true before claiming improvement. Verify the candidate SHA in candidate/index.json. The comparison deltas are candidate minus reference in milliseconds or counts. Negative times mean faster. First means round one in a fresh profile after city setup. Warm combines rounds two and three. Neither resets the driver cache. These are animation callback intervals, not screen presentation times. GPU and submission work overlap. Do not add them.

Each side requires 108 exact passes, 12,960 moving frames and 108 switches. Each pass uses a switch and 120 moving snapshots from seed 1337. The runner compares the downloaded game script with its build and checks the frozen route and replay entity counts at every step. Timings come from the game even if the standalone timer probe fails. Exit 0 means full measurements, 2 means missing GPU timings or a timing interruption, 1 means failure. Partial checkpoints and traces survive a failed session. Inspect raw JSON for null GPU readings. Completion says nothing about visual correctness.

## Separate runs

```sh
node --test scripts/visual-replay/check.test.mjs
node scripts/visual-replay/run.mjs baseline
node scripts/visual-replay/run.mjs candidate FULL_HEAD_SHA BASELINE_DIRECTORY
node scripts/visual-replay/run.mjs stress
```

Use the full SHA from `git rev-parse HEAD` and the folder containing the baseline index. A wrong checkout, changed route, mismatched browser response, different adapter or browser, or changed measurement code invalidates a pair. Keep both builds on the same PC. Retain the original control if a later protocol change requires a new recording.

## Branch 00 closeout

Accepted for desktop replay comparisons on December 15, 2026. The RTX 3080 retest of 633 against 0b53bbb completed 216 passes, 25,920 moving frames and 216 switches with matching game and traffic hashes, no missing GPU timings and no flagged interruptions. This validates the comparison workflow. The first-drive stalls remain open for Branch 02.

**Deferred to Branches 13–14** — investigate the Phase 11 concurrent browser crashes alongside nearby playback and remote-player visibility. The original stress run ended cleanly in all 17 browsers, but background throttling prevented proof of sustained simultaneous rendering. The revised overlap check passed automated tests and still needs a hardware run. This investigation does not block Branches 01–12.

When starting Branch 13, run the stress check below and retain both traces. Review any crashes or missing coverage again during Branch 14. The two replays use independent local rooms. Test live multiplayer separately for player visibility and movement.

## Crash investigation

On Windows run `scripts\visual-replay\Stress.cmd` from the repository root. It saves a sibling ZIP even on a failed test. Keep both windows visible. After one isolated 720p Low control, two browsers replay in separate windows for 16 minutes each. Browser flags reduce background throttling only for these disposable profiles. Stress timing is unsuitable for performance comparisons.

The index reports the number of one-second buckets with at least two visible moving frames in each browser, and the longest consecutive streak. Fewer than 900 shared seconds fails the test. Process uptime alone cannot pass. Each pair uses the same two pages throughout. Passing cannot rule out longer-term leaks.

Match the last .partial checkpoint to the session .log, .ndjson trace and index step. Check free system memory, runner RSS, page heap metrics, context loss, page crashes, socket codes and browser/server exits. A snapshot close after capture is intentional. A browser exit during cleanup is expected. A simultaneous failure alone does not establish a renderer defect. Reproduce separately before changing the game.

## Interrupted sessions

Check comparable before interpreting deltas. A complete capture can include a suspended tab. A hidden page during a sample or an interval at least 1,000 ms beyond the larger of submission and GPU time flags the pair for review. This threshold is a diagnostic heuristic. It cannot identify the cause. Each interruption records the session, pass and step (0 means camera switch). All samples remain in raw results and summaries. Look for visibility, focus and lifecycle events in the trace. Repeat with the browser in front before using flagged runs for performance claims.
