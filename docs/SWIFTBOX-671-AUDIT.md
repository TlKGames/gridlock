# Swiftbox doorstep delivery · Branch 09 · #671

Reviewed December 16, 2026 against TlKGames main at `8e3279d`.

## What changed

Swiftbox now asks for an item and destination, then shows the total and included fee before taking payment. **Find me** keeps the original moving delivery. Home orders use an owned or rented residence selected at checkout. Apartment residents meet the rover outside the building.

The room resolves the selected ID against the buyer’s current homes. It checks the outdoor step and sweeps the path from the sidewalk for water, walls, closed barriers and interiors. A failed check rejects the order without charging. The rover keeps the exact lot and step even if the buyer moves. Transient obstacles elsewhere along the route can still prevent arrival.

The buyer gets a text on arrival and has **90 simulation seconds** to meet the rover outside on foot with inventory space. The timer starts at arrival even after a slow trip. An expired pickup, failed delivery, lost residence or disconnect returns the item price and fee to the buyer’s bank. A sale cannot redirect an existing parcel to a new owner. The normal rule for a buyer who breaks open their own parcel still applies.

## Re-audit findings

- [Home delivery checks](../scripts/home-delivery.ts) ran in a local Bayhaven room. Nine of ten sampled addresses passed the approach check. With the buyer about 1.47 km away, the rover traveled to the second eligible address in 10 simulation seconds. Returning the buyer to the step produced one purchased item.
- The tests also cover stale selections, competing orders, a simulated collision gate closed before dispatch or after payment, the 89/90-second boundary, full inventory after a late arrival, sale, rental move-out, loss of a deed and repeated disconnect cleanup. Timing and obstruction cases use controlled clock and position changes.
- All 17 distinct targeted suites passed, including deliveries, housing, rentals, doorway geometry, walking and persistence. Type checking, the production build and 10 core, socket and lobby checks passed.
- Chromium tested checkout with simulated responses at four sizes. It covered choosing a rental, going back, checking the fee, confirming, waiting, clearing the order and choosing Find me without a home. The separate layout sweep passed across 86 screens at each of nine viewport sizes.
- **Open observation.** The separate [legacy rover test](../scripts/rover-orders.ts) initially failed to pass a parked car and crowd in Find me mode, then refunded. Unchanged main and a traced branch rerun both passed. The runs took different routes. The traced rover cleared the obstacle in seven seconds and delivered after 94 seconds. This leaves an intermittent routing risk.

## Playtest

1. Open **Phone → Swiftbox**, choose an item and a residence, then check the fee and confirm.
2. Leave the neighborhood and watch the rover on the map. Return after the arrival text and meet it outside. Verify one item and one charge.
3. Repeat with a sale or move-out before pickup. Check the buyer’s bank for one full refund and confirm the new owner receives nothing.

Live multiplayer testing remains open. Shop-counter checkout belongs to Branch 10.
