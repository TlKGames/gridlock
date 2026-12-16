# Swiftbox counter orders · Branch 10 · #672

Reviewed December 16, 2026 against TlKGames main at `26ccaed`. This completes the original Swiftbox to your door card after [Branch 09](SWIFTBOX-671-AUDIT.md).

## Playtest

1. Walk to a diner counter. Select **Deliver Burger meal** and choose a home you own or rent. Check the $12 price, $5 fee and $17 total. Cancel to change the destination, or confirm to pay.
2. Open **Phone → Swiftbox**. Check that the same robot and destination appear. The order stays active if the shop closes. Meet the rover outside on foot within 90 simulation seconds of arrival.
3. Try again with full pockets or move out before arrival. Check the bank for the full item price and fee. Rejoin and confirm the refund appears once.

## Scope

- Counters offer the intersection of shop stock and the Swiftbox catalog. Direct purchases still put goods in the bag. Customers without a residence can buy to carry or use **Find me** on the phone.
- The server checks the actual counter, physical room, distance, hours and item before dispatch. Both interfaces use the same price, fee, balance check, address validation, single active order and refund path. A closed shop rejects new orders.
- The default Bayhaven seed has 19 eligible counters across diners, corner stores and Gas & Go kiosks. The bare Delancey forecourt has no physical counter. Its kiosk is part of Branch 11.

## Re-audit

- [Counter tests](../scripts/counter-orders.ts) exercised all 19 counter positions. Both submission orders, phone first and counter first, produced one charge and one active rover. The tests covered invalid locations and stock, insufficient funds, no residence, a blocked door before and after payment, a home changing hands, full inventory, closing time, disconnect and reload. Controlled arrival cases moved the rover to the step and advanced the simulation clock.
- All 20 targeted suites passed, including shop staffing, deliveries, inventory and [home delivery](../scripts/home-delivery.ts). Type checking, production build and 10 core, socket and lobby checks passed.
- Chromium exercised normal takeaway, no-home guidance, cancel, review, confirmation and shared order status at four viewport sizes. A narrow-screen overflow in confirmation buttons was corrected and retested.
- In a separate local WebSocket harness, Chromium sent a real diner checkout to a Bayhaven room. Closing the diner after payment left the rover running. It reached Larchmont house #110 in 10 simulation seconds. The phone showed the robot en route, waiting and then cleared. Moving the buyer to the step gave them one burger for one $17 charge. Two runs passed.
- The layout sweep passed on 82 screens at each of nine viewport sizes. The separate [rover suite](../scripts/rover-orders.ts) passed, including the parked car and crowd case. One successful route does not rule out the intermittent navigation issue recorded in Branch 09.
- All tests were local. Hosted multiplayer and production load remain untested.
