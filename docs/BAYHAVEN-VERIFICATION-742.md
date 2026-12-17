# Bayhaven verification · #742

December 17, 2026 · Branch 12 of the #730 audit · based on `a7da6a0`

## Decision

The PostgreSQL restart and settlement checks passed. The desktop GPU and public-server checks remain open. The local browser uses Chromium 158 with ANGLE Vulkan SwiftShader. The hardware probe correctly rejected this renderer before starting the timed matrix. No laptop FPS or public latency estimate follows from these runs.

## Camera route

The original Low run failed on a driver frame. The standalone guard consumed a recorded delta even when both graphics slots were occupied. It now waits before ingesting each delta and adds the wait to the frame interval, outside the GPU query. The comparison harness retains its existing wait for older builds and avoids double counting on this branch. No game rendering settings or frame limits changed.

The shortened diagnostic ran Crown Center to Market Street at noon and 10 PM with top-down, chase and first-person cameras. Each preset used a fresh 1024 × 768 headless profile, eight warm-up frames, one switch and four moving samples per combination. No crash or lost WebGL context occurred. All 90 measured frames were deferred and exceeded 100 ms. The software GPU supplied no usable timing samples. Runs overlapped other local checks and the maximum intervals include queue waits.

| Preset | Combinations | Moving frames | Switches | Longest queue wait | Longest interval |
|---|---:|---:|---:|---:|---:|
| Low | 6 | 24 | 6 | 5,200 ms | 5,331 ms |
| Medium | 6 | 24 | 6 | 5,002 ms | 5,072 ms |
| High | 6 | 24 | 6 | 4,813 ms | 4,871 ms |

## Cold starts compared with #730

The browser loaded each preset once, held W until the page observed over 15 cm of authoritative displacement, released W, then checked for updates for another 15 seconds. Welcome, ready and movement times are measured from navigation. The key-to-packet probe uses the browser clock. The ready and movement observations include browser scheduling and Playwright polling. They do not measure the exact frame when a user saw movement.

| Version and setting | Welcome | Ready | Key to first movement packet | Movement observed | Snapshots by end |
|---|---:|---:|---:|---:|---:|
| #730 · 720p Low | 6.53 s | 53.19 s | 20 ms | 53.29 s | 918 |
| #742 · 720p Low | 4.40 s | 33.52 s | 1 ms | 34.89 s | 681 |
| #730 · 1080p Medium | 10.65 s | 64.94 s | 2,691 ms | 68.31 s | 1,081 |
| #742 · 1080p Medium | 4.17 s | 42.75 s | 9 ms | 46.72 s | 857 |

Both runs kept receiving snapshots. The time from ready to observed movement increased from 0.10 to 1.37 seconds on Low and from 3.37 to 3.97 seconds on Medium. The earlier ready signal and prompt packet submission do not establish responsive rendering. Repeat on a physical GPU with the first presented movement frame instrumented. These single trials cannot isolate a version effect.

## Two rendering clients compared with #730

Two separate Chromium profiles used the same room, normal queue policy, 640 × 360 viewport and 40-second window as the original audit. Both received 598 samples and recorded 11 scene draws during the window, with zero reported context losses. These draw counts reflect severe software rendering limits. Each row pairs the worst listener interval with the same two WebSocket receives and server sends using simulation timestamps.

| Version and client | Listener gap | Receive gap | Send gap for pair | Longest send gap anywhere in window |
|---|---:|---:|---:|---:|
| #730 A | 217.8 ms | 218.0 ms | 62 ms | 151 ms |
| #742 A | 188.3 ms | 159.4 ms | 85 ms | 177 ms |
| #730 B | 282.3 ms | 279.3 ms | 73 ms | 152 ms |
| #742 B | 213.8 ms | 213.7 ms | 65 ms | 178 ms |

Neither client had a one-second gap inside the window. **During startup**, 11.19 seconds before the window, client B had a 1,444.6 ms listener gap between simulation timestamps 76933 and 77000. Server sends were 64 ms apart. The browser receive gap was 1,444.5 ms and a long frame overlapped 1,420.8 ms. Prioritize a hardware startup trace before drawing conclusions about public-server latency.

## Six local players

Six authenticated WebSocket clients joined the same seed-1337 server. They sent movement at 30 Hz for 20 seconds in each layout. Each client decoded deltas into its own EntityStore. The test matched each snapshot by connection and simulation timestamp. Application time ends after ingest and excludes rendering. The final run followed the camera tests with no other benchmark running.

| Layout | Matched snapshots | First acknowledgement | First movement over 10 cm | Applied gap p95 / p99 | Worst pair send / receive / apply |
|---|---:|---:|---:|---:|---:|
| Spread | 1,734 | 32–34 ms | 32–34 ms | 77 / 273 ms | 327 / 329 / 329 ms |
| Together | 1,800 | 22–23 ms | 22–91 ms | 73 / 109 ms | 130 / 131 / 132 ms |

The spread run had 30 client intervals of at least 200 ms across six streams. Several clients can observe the same interruption. The worst gap was already present at send time. Profile the server during spread play to localize it. No one-second update stall occurred. Player IDs stayed distinct, and all players acknowledged neutral input and stopped within the 10 cm tolerance over the final 750 ms.

During setup two named locations landed near the same point. The replay now verifies pairwise separation above 100 m when spread and below 10 m together. One early wide circle held a player against a solid corner at (891.22, 797.75) while inputs continued to be acknowledged. The final motion check uses tighter circles and fails on a second without progress.

## Persistence

PostgreSQL 16.16 ran on loopback with fresh schemas. A deleted world owed a character $1,500, one car and one deposited item. The starting bank balance was $100.

1. On the first join the store credited the refund. A database trigger raised an exception after the handover update, inside the transaction that rotated the world saves. The transaction rolled back. The original minute-720 save remained the only slot and the committed bank balance was $1,600.
2. After closing the store, a new connection and room received the outstanding goods with zero additional refund. The retry saved minute 730 with minute 720 in the previous slot.
3. Another new connection and room loaded minute 730, received no new handover, and saved minute 740 with 730 as previous. Each recovered save contained the same single VIN under the original owner and one deposited item. The bank balance remained $1,600.

The separate payment ledger replay verified rollback, queued writes, lost acknowledgement, disconnect and duplicate submission. A fresh connection found exactly three distinct receipts. The store contract and durable transfer suite also passed. These checks exercise application restarts against a running disposable database.

## Reproduction

Use a built checkout with Node 22 or later. The scripts below start local test servers. Use a new output filename for each trace.

```sh
npm run build
npm run audit:crowd -- six-player.json
python scripts/join-browser.py --baseline
python scripts/visual-replay/concurrent/run.py ../pair-742 --period 40 --modes normal
python scripts/visual-replay/concurrent/analyze.py ../pair-742
```

The Python checks use Playwright with Chromium. Set CHROME to the browser executable if needed. Run the performance probes one at a time. With DATABASE_URL pointing to a disposable PostgreSQL database that allows schema creation, run these checks separately.

```sh
npm run audit:restart
node --import tsx scripts/store.ts
node --import tsx scripts/payment-ledger.ts
node scripts/test-all.mjs durable-transfers
```

## Remaining acceptance checks

- On a desktop with hardware WebGL, run `npm run audit:camera -- --headed` and `python scripts/join-browser.py --hardware --matrix`. Keep the adapter name, timer coverage, slow frames, crash status and first input timings. The camera gate requires 54 passes, 6,480 moving GPU samples and 54 timed camera switches.
- Repeat the six-player layouts in a disposable hosted room with six rendering clients. Match server sends to client receive and application timestamps by connection and snapshot time. Check release, movement, ownership after reconnect and context loss. Keep send and receive intervals separate when clocks differ.
