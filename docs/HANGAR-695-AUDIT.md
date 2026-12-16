# Branch 33 · Fly your own plane · #695

December 16, 2026 · Bayhaven · based on TlKGames main at 23007b6

## Playtest

1. Walk to the gold airplane circle outside Bayhaven International. Open **Flight school & hangars**. Practice remains free.
2. Choose **Buy Skylark Trainer** and confirm the $120,000 purchase. The airport takes cash first and the balance from the bank. The price and one-purchase limit per player in this world are initial tuning choices.
3. Reopen the desk and note the hangar number and first eight characters of the registration. Choose **Fly your Skylark** when the runway clears. Use the [flight school controls](TRAINER-694-AUDIT.md).
4. Have a second player try to take off while you are flying. Land and brake to a stop, then use the action key to store the plane. The other player should now be able to depart when scheduled traffic allows.
5. Leave during a second flight. Rejoin and choose **Recover Skylark** at the desk. Check that recovery is free and the same registration is available again.

## Ownership and storage

The room stores each aircraft under a single VIN. Hangars are shared buildings with reserved storage for each registration. The desk assigns the least occupied suitable building at the local airport. Storage is managed from the desk. Stored aircraft do not occupy runway space or spawn inside the building.

| State | How the plane gets there | Next action |
| --- | --- | --- |
| Stored | Purchase, recovery, stopped return or expiry of a five-minute slot | Fly when the runway clears |
| Deployed | Server checks the owner, registration, hangar and runway before seating the pilot | Land and store |
| Recoverable | Crash, pilot loss, interrupted save or missing hangar | Recover for free at the assigned airport |

The five-minute reservation preserves space for scheduled traffic. A missing building triggers reassignment on load. If there is no eligible hangar, the registration stays in storage until a reload finds one. Recovery restores the aircraft under the original VIN. The normal car garage, delivery, insurance and character resume paths cannot issue a replacement plane.

## Re-audit

The [ownership check](../scripts/hangar-ownership.ts) uses room messages, two simulated clients, real vehicle movement and serialized room saves on seed 1337. It exercises insufficient funds, a remote purchase, split payment, duplicate requests, another player's VIN, a blocked runway, assigned storage, a restart on the ground and in flight, a disconnect, crash damage, a missing hangar and a duplicate saved record. Two owners received different hangars and shared one runway after automatic storage.

The first reload exposed an omitted hangar field in the save writer. The missing-building test then exposed a second registration pass that could overwrite the repaired record. The writer now copies the nested assignment and road parking skips restored aircraft. Both tests passed on rerun.

Chromium exercised the flight desk menu with simulated balances and registration states, including cancellation, confirmation and disabled actions. A live two-player playtest is still needed for price balance, runway wait times and the feel of the five-minute limit.
