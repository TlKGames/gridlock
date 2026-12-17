# Bayhaven startup re-audit · #738

December 17, 2026 · Branch 08 of the #730 audit · base `61f31ed`

## Server

Times are milliseconds. Each row uses separate fresh Node 24 processes for the standalone world check and a new room on seed 1337. The world check times the whole World constructor. Room creation includes population, services and other initialization beyond the three listed phases.

| Run | Standalone world | Room generation | Room static index | Room census | Whole room |
|---|---:|---:|---:|---:|---:|
| 1 | 2063 | 627 | 428 | 135 | 3183 |
| 2 | 1238 | 705 | 466 | 193 | 3268 |
| 3 | 1161 | 656 | 407 | 139 | 3181 |

All three room builds met the 5 s ceiling. The separate six-player performance guard passed with a 2,998 ms room build, including 611 ms of generation, 469 ms of static indexing and 141 ms of census creation. Its steady p99 was 32.4 ms, with 73 of 1,770 ticks over 33 ms after warm-up. Branch 07's late-tick target remains open.

One of the three isolated world builds exceeded 1,500 ms. Generation alone took 1,504 ms in that run. Before this branch the standalone check took 2,035 ms. The check still enforces 1,500 ms and the room guard still uses a 5,000 ms ceiling with a 3,000 ms target. During concurrent software rendering, three standalone runs measured 1,796, 1,666 and 1,298 ms. Two exceeded the ceiling.

The concurrent room test received the worker reply in 5,381 ms, including 4,030 ms constructing the room. Worker readiness took 5,327 ms, with 0.91 ms between the worker sending ready and the lobby receiving it. The roughly 10-second welcome check stayed in place. Admission, retry, capacity, snapshot delivery and persistence passed.

The full-scan roof comparison, 4,415 upper floors and 303,772 collision boxes matched. Seed 1337 matched the baseline hashes for 1,801 roof doors, 32,366 doors, 770 fire escapes, upper-floor layouts and 8,222 resident identities, households and job assignments.

## Browser

Chromium 158 reported SwiftShader. No hardware GPU was exposed. Low ran at 1280×720 and Medium and High at 1920×1080. Hardware acceptance remains open. The initial Low and Medium bundle preceded the final equivalent geometry optimizations. High and both retries used the updated bundle.

Welcome, overlay dismissal, first movement keydown and first outgoing movement packet are milliseconds from navigation. Upload and draw are elapsed milliseconds for the startup canvas texture pass and first playable draw submission. They include main-thread waits and do not measure GPU execution in isolation. Input delay starts at the browser keydown event. It excludes time waiting for that event to be delivered. Snapshots count the entire visit, including loading.

Each completed visit verified an input before overlay dismissal, a populated radar at dismissal, movement over 0.15 m and advancing snapshots in three successive five-second windows. The original second Low rejoin timed out after 20 seconds waiting for movement. That visit did not retain a key or packet timestamp. The first diagnostic retry logged position at keydown and used S on rejoin. A storage warning on the intermediate blank page led to limiting the preset initializer to the test server. The second retry uses W for both visits with the original 20-second timeout. Both retry pairs passed. The cause of the original timeout remains unconfirmed. In total, 17 of the first 18 visits passed, and no renderer crashed.

| Pair | Preset | Visit | Welcome | Upload | Draw | Overlay off | Key | Packet | Input delay | Snapshots |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | Low | cold | 5674.6 | 1998.1 | 2838.6 | 39305.3 | 42226.1 | 42228.1 | 2.0 | 789 |
| 1 | Low | returning | 627.5 | 1721.6 | 9176.6 | 35336.9 | 35465.9 | 35466.4 | 0.5 | 746 |
| 2 | Low | cold | 4386.4 | 1422.4 | 1696.7 | 32822.1 | 32972.0 | 32974.3 | 2.3 | 670 |
| 3 | Low | cold | 3968.0 | 1663.2 | 2174.0 | 33061.0 | 33246.9 | 33248.1 | 1.2 | 670 |
| 3 | Low | returning | 635.1 | 1582.4 | 7409.7 | 30944.2 | 31039.2 | 31039.9 | 0.7 | 672 |
| 4 | Medium | cold | 4736.9 | 2123.1 | 3016.7 | 44106.3 | 54389.7 | 54392.6 | 2.9 | 961 |
| 4 | Medium | returning | 836.2 | 2263.1 | 10201.4 | 39859.2 | 41594.9 | 41595.7 | 0.8 | 831 |
| 5 | Medium | cold | 4059.2 | 1979.3 | 3320.1 | 42412.9 | 49482.3 | 49485.0 | 2.7 | 913 |
| 5 | Medium | returning | 743.6 | 1845.7 | 10676.5 | 41291.2 | 42138.0 | 42140.3 | 2.3 | 836 |
| 6 | Medium | cold | 5801.1 | 2443.9 | 3020.2 | 54733.1 | 63601.3 | 63603.4 | 2.1 | 1037 |
| 6 | Medium | returning | 1600.1 | 1959.1 | 8842.6 | 37890.3 | 38200.3 | 38201.2 | 0.9 | 781 |
| 7 | High | cold | 7378.4 | 2166.7 | 2695.0 | 46327.8 | 49844.0 | 49845.9 | 1.9 | 899 |
| 7 | High | returning | 906.3 | 2289.9 | 9105.1 | 34254.6 | 34367.0 | 34368.0 | 1.0 | 724 |
| 8 | High | cold | 4852.1 | 1701.9 | 2151.0 | 38653.5 | 45520.9 | 45523.3 | 2.4 | 824 |
| 8 | High | returning | 1104.1 | 1821.6 | 8510.6 | 33104.7 | 33234.9 | 33236.0 | 1.1 | 711 |
| 9 | High | cold | 4685.0 | 2104.5 | 2658.3 | 37743.0 | 48297.3 | 48298.7 | 1.4 | 877 |
| 9 | High | returning | 1405.9 | 1761.2 | 9481.0 | 35701.2 | 35871.6 | 35874.0 | 2.4 | 744 |
| 2 retry S | Low | cold | 6508.5 | 1664.5 | 2444.6 | 39952.9 | 40168.8 | 40170.9 | 2.1 | 734 |
| 2 retry S | Low | returning | 643.6 | 1344.1 | 8079.9 | 29118.2 | 29221.2 | 29221.9 | 0.7 | 661 |
| 2 retry W | Low | cold | 4751.1 | 2089.2 | 2470.0 | 39965.9 | 40177.4 | 40179.2 | 1.8 | 777 |
| 2 retry W | Low | returning | 663.5 | 1715.0 | 8721.7 | 38473.4 | 38585.3 | 38586.1 | 0.8 | 791 |

## Reproduction

Run the timing checks separately from other CPU-heavy work. The browser check requires Python Playwright and Chromium. Set `CHROME` to the browser executable if needed. The hardware option checks the actual renderer and rejects software fallback.

```sh
GRIDLOCK_STARTUP_TRACE=1 node --import tsx scripts/plain-interiors.ts
GRIDLOCK_STARTUP_TRACE=1 node --expose-gc --import tsx scripts/perf-guard.ts 2
GRIDLOCK_STARTUP_TRACE=1 node --import tsx scripts/rooms.ts
npm run test:audit
npm run build
python scripts/join-browser.py --startup --hardware
```
