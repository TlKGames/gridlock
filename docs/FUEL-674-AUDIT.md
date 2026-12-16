# Branch 12 · Fuel and pumps · #674

December 16, 2026 · Bayhaven · Based on [main at ec7a72c](https://github.com/TlKGames/gridlock/commit/ec7a72c6646a50442df02b7540d40f2c9aeabd4f)

## Player behavior

- A player driving a powered road vehicle or motorcycle uses one percentage point per 200 metres, estimated from speed on each server tick. At 10% the gauge holds at reserve and the engine keeps running. A full tank reaches reserve after about 18 km. NPC trips, passengers, parked cars and towing add no consumption.
- Stop beside a dispenser or in the center lane under the canopy. Fuel is free. A refill adds 12 percentage points per second, so reserve to full takes about 7.5 seconds. Leaving stops the refill. The nearest dispenser serves one vehicle at a time.
- The instrument cluster shows a segmented E–F gauge. The HUD adds a percentage, low-fuel color at 20% and a label for reserve, filling, busy, full or offline. Passengers see the same vehicle reading.
- A hard collision or repeated impacts can put a dispenser out of service. Nearby players receive the shared blast and fire. The affected dispenser stops refilling and returns after 30 simulation seconds. Fire, temporary damage and pump occupancy reset on room restart. Kiosk checkout and bank balances are independent.
- Fuel follows the vehicle registration through parking, garage swaps, saves and rejoining. Missing fuel data means a full tank. The save version stays unchanged. Unregistered vehicles only retain fuel while present. Maps without gas stations omit the system.

## Re-audit

The local audit covered 25 targeted suites across runs, plus TypeScript, the production build and 10 core audit checks.

| Check | Result |
|---|---|
| [Fuel](../scripts/fuel.ts) | All six station pads refilled. A passenger and a replacement driver saw the same reading. Two vehicles at the same dispenser shared access in turn without a debit. |
| Pump reactions | A simulated vehicle drove into a solid island. Two local player snapshots agreed on the outage and fire. Repeated impact events produced one blast during cooldown. Refilling resumed after repair. |
| [Garage and old saves](../scripts/garage-parking.ts) | A registration without the new field defaulted to 100%. Separate 41.75% and 18.5% tanks survived a room save and reopen. The stored vehicle kept its reading on recall. |
| [Cabins](../scripts/vehicle-cabins.ts) and HUD | 42 driver sightlines passed. Chromium drew 18 dashboard styles and checked HUD states at four screen sizes in touch and desktop layouts. The front-end sweep passed at nine sizes. |
| Regressions | Driving, vehicle access, snapshot sharing, insurance, transfers, save recovery, garage upgrades and kiosk checkout passed. |

The first gauge position overlapped a three-dial cluster. Moving it beside the readout cleared the dial. A shorter busy label left room for the bar at 320 pixels. The longer damage-expiry test needed a lower starting fuel level so that it still checked an active refill after five seconds.

## Playtest

Start a Bayhaven room, drive a few blocks and compare the first-person gauge with the HUD percentage. Park beside a pump and have a second driver try the opposite side of that same dispenser. Pull away mid-fill, swap drivers and store the car. Rejoin and check the reading on recall.

This audit used local server simulations, simulated impact events and browser component checks. It did not include two human drivers over a deployed network. Paid fuel, an empty tank and roadside recovery are outside this branch.
