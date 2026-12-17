# Bayhaven playtest · Updates 699–703

## Start with a rod

At Herring Quay, visit Bait & Tackle. A $76 setup includes a 6 ft 6 in medium spinning rod ($35), a 2500 reel ($30), 8 lb mono ($6), a slip float and size 6 hook ($4), and a nightcrawler ($1). Bring extra bait for more casts. The silver spoon uses a snap swivel and can be retrieved and reused.

1. Double-click the rod in your bag or drag it into **Main hand**. Walk around in third person to check the carry pose.
2. Open **P → Reel Deal → Rod setup**. Tap the rows to pick a reel, line, rig, bait or lure, and float depth. Save the setup for that rod model and close the phone. Equipped shows what you are using. Selected marks an unsaved change. The gear list shows owned counts, items in holders and shop prices. A silver spoon uses the snap swivel.

   Open **Regional guide** to see the species in your region, with nearby species first when standing at a casting spot. Select a fish to see preferred water, bait, depth, feeding time, temperature and your records. Swimming silhouettes are visual cues. The server still rolls each strike from the local fish population.
3. Face water from the shore or a pier. In the overhead view, point the mouse toward the water. Hold left click to draw back in first person and release to cast. Esc cancels the cast. There is no shoreline action prompt.
4. Watch for the bobber dipping or the tip jerking down. A bottom rig holds in place without a float. Reel a spoon past fish to provoke a strike. Right click lifts the rod and sets the hook. Hold left click to reel, scroll to adjust drag and use R + wheel to change retrieve speed. Ease off when the rod bends hard. Lift near shore to land a tired fish.
5. Leave room for the fish in your bag. Larger species need more cells. Left click to keep or right click to release. Check the previous camera returns. Have a second player watch the rod, bite and retrieve. Leave any other lines in their holders.
6. Sell tagged catches at the Fish Market between 4 and 8 AM game time. Rare fish earn double. Beating an established personal best for that species in the world adds 50%. Both bonuses can apply. Commercial fishing keeps its existing system.

## Set multiple rods

Cast a float or bottom rig, then use **J**, **K** or **L** to put that rod in holder 1, 2 or 3. Each line needs its own rod, reel, line and rig. Equip the next rod and repeat. A spoon needs an active retrieve. You can also use **Reel Deal → Rod holders** to see and switch lines. Empty holders double as rod storage. The numbered slots in your bag contain the actual rods.

Watch the tips and floats. A bite lasts ten seconds in a holder. Stand within 1.8 meters of the cast position and press the same key to take it, then lift to set the hook. A waiting rod in your hand swaps places with the rod in the holder. Finish a fight before switching. The other lines keep fishing.

On shore stay within 18 meters of the rods. Drivers and passengers can fish on a stopped coastal boat. Getting underway, disembarking, leaving the area or disconnecting retrieves the lines. Rods stay in their numbered slots. Recast after rejoining. For deep-sea tackle and navigation see [713](TERRAIN-WATER-704.md#713-playtest).

## Check your log and server standings

Open **Reel Deal** with or without a rod equipped. The catch log shows the newest fish first. Select a catch to see length, weight, day, time, region, water type, conditions at hook-up, gear and sale or release status. Older catches retain their original data. Earlier releases were never recorded.

Filter the checklist by caught or uncaught, then select a species to see feeding preferences and server records. Personal statistics include weight, rare catches, releases and actual market earnings. Landing a fish counts once. Losing it before landing does not count. Releasing a fish earns no money.

Server standings include offline players in the same saved world. Each category shows the top ten anglers plus your rank if you place lower. Equal scores share rank. Open a category or refresh to get current scores. No other player's catch history or private account identifier is shared.

## Try a different region

Existing worlds default to Mid-Atlantic. Hosts can select one of ten US regions. Compare precipitation, winter conditions, grass, canopy color, gulls and the field guide. Inland presets treat coastal water as lake habitat for rod fishing. The geometry of Bayhaven stays the same.

The 23 coastal and freshwater species use gameplay approximations for regional range, habitat, temperature, feeding time, weather, bait, depth and fighting style. At either river mouth, compare the species mix upstream, in the mixing zone and offshore. The water color and fish distribution share the same transition. Nearby isolated ponds retain their own habitat.

Background reading includes [New York DEC on walleye](https://dec.ny.gov/things-to-do/freshwater-fishing/learn-to-fish/tips-skills/fishing-for-walleye), [Texas Parks and Wildlife on red drum](https://tpwd.texas.gov/publications/pwdpubs/media/pwd_br_v3400_045_red_drum.pdf) and [Oregon DFW on rainbow trout](https://myodfw.com/fishing/species/rainbow-trout).

## Test the water and inventory

- Walk down a beach or across a backyard pool. Water depth determines when you wade, tread and swim. Stop to tread and sprint to swim faster. Check strokes from first and third person. Swim back up the slope.
- Compare surf, breaking waves, shore foam, river current, creek riffles, lake chop, pond rings, pool caustics and fountain spray. Gameplay uses varying bed depths. Submerged beds are shaded from depth profiles. Diving is outside this pass. Fountain and zoo basins are decorative.
- Load a four-pocket save and check the new 5×4 grid. Pack a loaded bag into another pack, move it into a stash, reload and retrieve it. Weight includes contents. A path can contain three containers including a worn pack. Cycles are rejected.

## Sail past the chart

Use a boat on a sea-edged map. Sail straight out until the open ocean message shows the mainland bearing. Keep going for five minutes. Turn onto the indicated bearing and reach cruising speed. Expect the first signs of land on the horizon and radar roughly 15 seconds later in clear weather. The approach to the actual beach takes longer. The full map centers offshore and follows you until you pan. Its visible area depends on screen shape and zoom.

The server and prediction share a bounded offshore position. At the outer limit the water scrolls under the boat while the hull retains speed and steering. This avoids storing unlimited travel distance and keeps the eastern route clear of interior floor coordinates. Boats at the same projected location can still encounter each other. No destination is connected yet. Sea transfers remain on the roadmap.

## Regression checks

Run `npm run typecheck`, `npm run build` and `node scripts/test-all.mjs rod-holders boats map-navigation boat-bridge-view harbour commercial-fishing swimming shore-fishing inventory trade-parts garage-interiors apartment-stashes driving-visuals weather-months`.

The boat test measures time at cruising speed to the chart threshold. It also exercises the east and west bounds in a server room. Confirm actual horizon visibility, multiplayer poses and hardware frame rates in a live playtest.

## Bayhaven coast · 703

Compare the same beach at noon and 6 PM. The sea is about 2.2 feet below the promenade at high tide and 4.3 feet below it at low tide. The waterline moves about 23 feet across the sand between extremes. Cross a berm near the rocks, then try the flatter central approach. Walk into the water until you swim and return the same way.

Check the tide in Reel Deal. Cast from a fixed pier, then a stopped boat. Watch the float, line, hull and exposed pilings as the tide changes. Follow the rock banks under a road bridge and out through either river mouth. The decks stay fixed. Inland waters and backyard pools keep their own levels.

The 12-hour cycle uses the room clock, including in existing saves. This is a simplified tide with no storm surge or inland flooding.
