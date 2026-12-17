# Bayhaven playtest · Update 699

## Start with a rod

At Herring Quay, visit Bait & Tackle. A $73 setup includes a 6 ft 6 in medium spinning rod ($38), a 2500 reel ($24), 8 lb mono ($6), a slip float and size 6 hook ($4), and a nightcrawler ($1). Bring extra bait for more casts. The silver spoon uses a snap swivel and can be retrieved and reused.

1. Choose **Fish from shore** by the water. Check the local guide, set up your rig and select **Take rod**. Try it from third person to check the camera transition.
2. Aim with A/D. Hold left click or Space to charge and enter first person. Release to cast. Watch the line and float in the world.
3. Lift with right click or Shift on a bite. Wind with left click or Space. Set drag with the wheel or +/−. Give line on hard runs and take up slack when the fish turns. Lift near shore to land it.
4. Keep or release the catch. Check that ending a cast restores the earlier camera. Have a second player watch the cast, rod bend and retrieve.
5. Sell tagged catches at the Fish Market between 4 and 8 AM game time. Rare fish earn double. Beating an established personal best for that species in the world adds 50%. Both bonuses can apply. Commercial fishing keeps its existing system.

## Try a different region

Existing worlds default to Mid-Atlantic. Hosts can select one of ten US regions. Compare precipitation, winter conditions, grass, canopy color, gulls and the field guide. Inland presets treat coastal water as lake habitat for rod fishing. The geometry of Bayhaven stays the same.

The 23 species use gameplay approximations for regional range, habitat, temperature, feeding time, weather, bait, depth and fighting style. At either river mouth, compare the species mix upstream, in the mixing zone and offshore. The water color and fish distribution share the same transition. Nearby isolated ponds retain their own habitat.

Background reading includes [New York DEC on walleye](https://dec.ny.gov/things-to-do/freshwater-fishing/learn-to-fish/tips-skills/fishing-for-walleye), [Texas Parks and Wildlife on red drum](https://tpwd.texas.gov/publications/pwdpubs/media/pwd_br_v3400_045_red_drum.pdf) and [Oregon DFW on rainbow trout](https://myodfw.com/fishing/species/rainbow-trout).

## Test the water and inventory

- Walk down a beach or across a backyard pool. Water depth determines when you wade, tread and swim. Stop to tread and sprint to swim faster. Check strokes from first and third person. Swim back up the slope.
- Compare surf, breaking waves, shore foam, river current, creek riffles, lake chop, pond rings, pool caustics and fountain spray. Gameplay uses varying bed depths. Submerged beds are shaded from depth profiles. Diving is outside this pass. Fountain and zoo basins are decorative.
- Load a four-pocket save and check the new 5×4 grid. Pack a loaded bag into another pack, move it into a stash, reload and retrieve it. Weight includes contents. A path can contain three containers including a worn pack. Cycles are rejected.

## Sail past the chart

Use a boat on a sea-edged map. Sail straight out until the open ocean message shows the mainland bearing. Keep going for five minutes. Turn onto the indicated bearing and reach cruising speed. Expect the first signs of land on the horizon and radar roughly 15 seconds later in clear weather. The approach to the actual beach takes longer. The full map centers offshore and follows you until you pan. Its visible area depends on screen shape and zoom.

The server and prediction share a bounded offshore position. At the outer limit the water scrolls under the boat while the hull retains speed and steering. This avoids storing unlimited travel distance and keeps the eastern route clear of interior floor coordinates. Boats at the same projected location can still encounter each other. No destination is connected yet. Sea transfers and deep-sea rod fishing remain on the roadmap.

## Regression checks

Run `npm run typecheck`, `npm run build` and `node scripts/test-all.mjs boats map-navigation boat-bridge-view harbour commercial-fishing swimming shore-fishing inventory trade-parts garage-interiors apartment-stashes driving-visuals weather-months`.

The boat test measures time at cruising speed to the chart threshold. It also exercises the east and west bounds in a server room. Confirm actual horizon visibility, multiplayer poses and hardware frame rates in a live playtest.
