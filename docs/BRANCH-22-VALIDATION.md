# Branch 22 · Shoes and stirrups

15 December 2026 · Bayhaven · P6-01 and P6-03 · main 074040c (update 658)

## Ground contact

Worst penetration in centimeters across five builds, three heights and four shoe styles. The browser replay measured the lowest transformed shin or shoe vertex against the actor floor. Each action ran for 61 samples at 30 Hz except floor dancing, which ran for 1,471 samples to include all seven moves and their blends. The longer replay caught a deeper dip than the original two-second sample.

| Action | Before | After | Outfits over 5 cm after |
| --- | ---: | ---: | ---: |
| Idle | 1.07 | 1.07 | 0 |
| Walk at 2 m/s | 4.25 | 4.25 | 0 |
| Crouch at 2 m/s | 17.12 | <0.01 | 0 |
| Skate at 5 m/s | 13.25 | <0.01 | 0 |
| Floor dance | 51.57 | <0.01 | 0 |
| Walk into crouch | 5.15 | 4.48 | 0 |

Crouching raises the knee while preserving the replicated torso drop. Skating and dancing correct the final blended body translation only if a foot penetrates. The renderer keeps the normal merged shoe and shin on foot.

- The automated geometry check passed 110,220 poses, including crouch transitions and deep cover with lateral lean.
- A separate browser replay checked 12,627 poses using seed 42 road, curb ramp, flat floor and stair heights from −0.13 to 1.60 m. This checks the support height at the actor root. A foot spanning two different steps can still cross a riser. The rink suite passed separately.
- Inspected all seven creator camera framings and seven rotation angles in software WebGL. No climbing contact conclusions, swimming changes or hardware frame-rate claims.

## Mounted contact

On the front saddle, boots pivot independently while the two leg segments retain their lengths. Each equipped saddle supplies the top center of its tread from the shipped mesh. This depends on the fixed saddle part's outermost face being the tread. Unrecognized geometry falls back to the regular riding pose. Fitted riders use two additional shoe meshes. Bareback riding and dismount restore the merged geometry.

- Checked quarter horse, paint horse, thoroughbred, Arabian, Clydesdale and mustang with Western, English and racing saddles. All 10,800 sole-center measurements were within 1 mm across 60 outfits, both sides, idle, walk, trot, canter and gallop. Checked knee direction, bareback and dismount. This measures center contact, not clearance of every clothing edge against the iron.
- Two local WebSocket clients joined a Bayhaven Room. Passed observer snapshots through the browser's WorldView rider path for all three saddle changes and removal. The browser received these through a local test bridge. No public-server or physical-device playtest.
- Rider, horse tack, stable, snapshot sharing and vehicle cabin tests passed. Arm poses and bridle geometry are unchanged.

## Repeat the checks

Run from the repository root with dependencies installed.

```sh
npm run typecheck
npm run test:audit
npm run build
node --import tsx scripts/front-budget.ts
node scripts/test-all.mjs --jobs 2 foot-contact rinks stables combat-regions combat-pose wardrobe-fit vehicle-cabins snapshot-sharing
node --import tsx scripts/universe.ts bayhaven riders
node --import tsx scripts/universe.ts bayhaven horse-tack
```

For the shipped model check, start Vite with `npx vite --host 127.0.0.1 --port 5322`. In another terminal with Python Playwright and Chromium installed, run `python scripts/rider-poses.py http://127.0.0.1:5322`. Set CHROME to override the browser executable.
