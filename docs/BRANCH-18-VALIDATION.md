# Branch 18 · Vehicle presentation

15 December 2026 · Bayhaven · P7-02 and P7-03 · based on main 7123557 (update 654)

## Re-audit

| Check | Result |
| --- | --- |
| Prestige Motors | Reviewed 24 rendered cards at 240 × 120. None touched an edge. The Hauler Rig and both horse rigs show the whole combination. The garage paint preview is unchanged. |
| Delivery and hitching | On seed 1337, each of the three rigs passed purchase, delivery, detachment and reattachment at both shops. The VIN and driver survived. A fully blocked delivery left the buyer's cash and previous vehicle intact. |
| Towing | Heavy and NPC towing, semi recovery and tow yard tests passed. The flatbed, heavy wrecker and tractor icons drew in all three tested states (responding, hauling and returning). |
| Wheel motion | Screened 58 spinning-wheel models at 0, 2, 24 and −4 m/s for 75 ms each. All accumulated the expected travel. Only Earthshaker measurements changed. |
| Earthshaker | On a flat plane the lowest vertex moved from 60 mm below grade to 2.92 mm above at rest. The maximum swept tread radius is 840.045 mm around a hub 840 mm above grade. No suspension, handling or collision settings changed. |
| Terrain | Tested compact, sedan, pickup, Earthshaker and all three rigs on ±10% grades with 4% crossfall. All settled within 1 mm of the expected height after a 15 cm step at 4 and 18 m/s. |
| Cabins | Checked 42 sightlines and clusters, 44 door mirror pairs and 184 covered seats. Rendered two occupants in the compact, Earthshaker and all three rigs. Glass was present. Mirrors skipped disabled passes and rendered both sides when enabled, plus the rear mirror where fitted. |

The purchase test exposed a separate clearance problem at both dealers. When the default position is blocked, a new articulated purchase now tries up to three metres along the same curb in either direction. Every candidate must clear the existing checks for the complete rig. Garage recalls are unchanged.

The source art and shipped model both include the tread fix. Only the Earthshaker tire buffer changed among 1,965 model buffer views. The regression test decodes the shipped geometry and checks all four wheels.

## Repeatable checks

All 13 targeted suites, type checking, production build, front-end budget and core audit passed.

```sh
npm run typecheck
npm run build
node --import tsx scripts/front-budget.ts
npm run test:audit
node scripts/test-all.mjs --jobs 2 semi-recovery dealer-rigs heavy-tow npc-tow horse-trailers vehicle-cabins driving-visuals vehicle-chase trailer-backing trailer-weight vehicle-streaming garage-parking tow-yards
```

Card, wheel, icon and occupied-view observations used a separate scripted Chromium session with SwiftShader. Terrain checks used synthetic ground profiles with the client ride function. A live multiplayer drive and physical GPU playtest remain unverified.
