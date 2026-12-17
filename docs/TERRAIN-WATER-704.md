# Bayhaven terrain and water roadmap

Each branch starts from the last approved main. Re-audit, add What's New and stop for a playtest before promoting each branch. Keep existing world seeds, property IDs, saved positions and inventories compatible. The same geometry should eventually serve Build a City and connected world seeds.

| Branch | Work | Priority | Effort | Depends on | Playtest and acceptance |
|---|---|---|---|---|---|
| 704 | Terrain foundations and shared curves | Critical | High | 703 | Drive and walk graded approaches and level intersections. Verify graded plot edges, foundations, retaining walls, drainage, bridge clearance, camera and NPCs on old and new layouts. Test curve distances, offsets, grades and projection without moving existing roads or water. |
| 705 | Elevated neighborhoods, rolling hills and curved roads | Critical | High | 704 | Extend beyond pilot junctions to whole districts. Raise lots, buildings, interiors, utilities and driveways together. Build continuous curved lanes, markings, sidewalks, routes, intersections, bridges and underpasses. Check turns and sightlines with traffic. |
| 706 | Meandering rivers and curved coasts | High | Medium | 704–705 | Vary channel width, eroded banks, beaches, headlands and estuaries. Blend habitat and water at confluences. Check high and low tide against collision, maps, bridge spans, harbor entrances and swim access. |
| 707 | Underwater terrain and vegetation | High | Medium | 706 | Shape pools, shelves, drop-offs and channels. Place submerged plants by depth, current and region. Compare depth probes against rendered beds. |
| 708 | Working marinas | High | Medium | 706–707 | Add floating docks, gangways, boat ramps, slips and mooring points. Board, launch and fish at both tide extremes. |
| 709 | Draft, grounding and displacement | High | High | 707–708 | Sample depth around each hull. Test loaded and empty boats, grounding, refloating and displaced water in shallow channels and at ramps. |
| 710 | Diving and underwater visibility | Medium | High | 707, 709 | Add underwater views, visibility by water type and first- and third-person swimming and diving animations. Check surface transitions, clearance and recovery. |
| 711 | Storm surge and flooding | Medium | High | 706–710 | Combine weather, tides, drainage, levees and seawalls. Test inundation, safe routes, retreating water and save recovery. |
| 712 | Habitat-driven fishing | High | High | 707, 709–711 | Relate fish behavior to cover, temperature, current, depth and time. Check the fishing guide, in-world bites, lure action and regional records. |
| 713 | Deep-sea rod fishing | Later | High | 709, 712 | Test offshore species, heavy tackle, fights, sales and return navigation. Keep commercial nets, pots and trawls independent. |
| 714 | Integrated performance and visual audit | Critical | Medium | 704–713 | Replay day, night, storms and tides on multiple seeds. Check PC views at 1280×720 and above, camera switches, frame times, memory, save reloads and multiplayer prediction. Report outliers against the 33 ms server budget without reducing population. |

## Branch 704 playtest

On seed 1337, start near the residential intersection at map coordinates (210, 352). Drive east from (170, 352), over the crest and down the other side. Walk uphill from the south, cross the sidewalk and check the front yards. Compare chase, first person and overhead. Approach from far enough away for the ground tiles to reload.

Only selected residential junctions change in this pass. The land returns to the original flat foundation at each property line. Special sites, courts, rail corridors, bridge decks, the navigable channel below them and upper-floor coordinate bands stay independent. No save migration or new world-generation random draws are required. Curves are available to generation code in 704. Visible changes to horizontal street and water layouts belong to 705 and 706.

## 704 audit

Seed 1337 produced 10 graded junctions on layout 2 and 18 on layout 1. Seed 42 produced 20 on layout 2. The height check compares upward-facing triangle centers with the pavement and slope functions. On layout 2 of seed 1337 the largest difference across 39,758 sampled faces was 1.49 cm, below the 2 cm tolerance. Road approaches run 30 m to a level center. The largest programmed elevation change is 0.66 m in either direction.

NPC walking and driving both failed on the #703 baseline. The walking fix excludes garage court lanes from sidewalk detours and permits a tighter search near court entrances. The driving fix sizes upper-floor strips when the map is installed, including when a tool loads level helpers before Bayhaven. Production Bayhaven already used the wider strips. Both original checks passed unchanged.

The regression pass covered street grades and curves, driving and walking, vehicle launches, rail, boats, bridges, tides, swimming, cameras, garage saves, suburban layouts, rendering, snow and interiors. The browser checks covered the roadmap at nine sizes and an isolated street scene. A live multiplayer drive remains a playtest item.

## 705 playtest

Use Bayhaven seed 1337 and suburban layout 2. The survey grid, junctions, lot and property IDs stay fixed. The generator raises 54 eligible residential blocks and bends 11 road segments and five inner bridge spans. The exact selection depends on the seed and layout. Court garages, railway clearances and river landings stay clear of the new hills.

- Drive east along y = 581 from x = 1980 through Eastfield toward Pine Acres. Follow the yellow center lines and check the sidewalk edges, driveways, fences and house entrances on both sides. Look at the road again from above.
- Follow the north–south road at x = 2235 over the river around y = 1271. Try a GPS route in both directions and take a boat across under the bridge. The deck, rails, depth mask and traffic share the bend.
- Open the full map. Elevation shows feet relative to the city's original ground plane. The color raster samples every five meters and the cursor reads the ground at its exact position. Zoning shows the generated land use of each block.
- Population counts living local residents by home block. Jobs counts filled primary jobs by workplace. Neither is a live pedestrian count. Only block totals travel to the client, on demand and every 30 seconds while viewing a census layer. Standard restores the regular pins and filters.

The curves return to the existing grid before junctions. They keep the original intersection connections and fit inside the right of way. The river channel and coast outlines remain scheduled for 706.

## 705 audit

The district-relief check exercises both directions of GPS travel, curb offsets, deck contact, upper floors, census messages and NPC steering. On seed 1337 the fresh room reported 8,220 housed residents and 5,687 primary jobs. The test sedan stayed within 0.03 m of its lane center on the sampled avenue. The street-grades check measured less than 0.015 m of error across 117,927 sampled triangles. The snow-state check covers 324 bridge approach positions across three seeds before and after switching terrain detail.

The interiors check also failed on main at 81d144e. Two appended homes on seed 606 lacked a counter location on the room's place record. Appended rooms now retain that position locally without changing the original property list. Garage compatibility tests check counter positions as well as saved room IDs.

## 706 terrain and shore playtest

In Games → New game → Map terrain, choose Flat (0%), Plains (20%), Hilly (65%) or Mountainous (100%). Adjust elevation strength, coastal curves and river bends independently in 5% steps. These values stay with the world and can be reviewed in Online. Legacy saves default to Hilly with both curves at 100%. Zero curves retain Bayhaven's waterways, crossings and harbor connections. Flat preserves functional heights such as ramps, curbs and the tidal shore.

Compare the same seed across presets. On seed 1337 the district terrain sampled every four meters peaks at 0, 6.2, 32.1 and 76.0 feet respectively. The highest crests are on open farmland. The default raises 121 blocks, up from 54 on 705. Special facilities, railway corridors and village sites keep their protected elevations.

- Compare the Elevation map with street views near (1575, 867) and the field near (2552, 864). Check entrances, parking, roof access and uphill sightlines.
- Walk the north beach near (1160, 55) at high and low water. Compare wet sand, foam and wading with the map and radar.
- Follow the river near (400, 1270) out to either mouth. Check the change in water color and fishing habitat, then take a boat under the bridges and into port.

The shore-contours check compares water, depth and boat access at 14,914 sample points across seeds 1337, 42 and 99. It checks 296 moored boat positions, six harbor entrance sweeps and recovery from an old skiff position inside a new bend. The narrowest sampled channel was 37.33 m. The sampled tidal mesh on seed 1337 stayed within 0.018 m of the bank profile. Underwater planting and expanded bed profiles remain planned for 707.

The build, type check and 36 distinct regression checks passed after fixes to holiday light anchoring, braking on grades and repeated reversals during detours. The parking-bypass replay failed at the same assertion on 706 and untouched main (6b3a4b3). At 129 seconds the replay could not confirm minivan 1129 with driver 1130 on seed 1340. The test remains enabled. Browser previews covered the controls, terrain and shore. Live multiplayer playtesting is pending.

## 707 underwater terrain and vegetation

Bayhaven uses a fixed bed beneath moving tides. Fishing soundings and wading sample the same slopes as the nearby mesh. The renderer keeps a 32 m square around the camera with samples every half meter. It reuses overlapping rows and columns as the camera moves. The surface blends back to distant shading beyond the shallows. Regional grass clumps and stones use separate instanced draws, with placement based on world coordinates. The five plant styles vary with regional climate, water type, depth and flow. They are visual cover for now. See 710 for diving. Fish responses to cover remain in 712.

On seed 1337, compare a lake shelf around (368, 130), the creek around (741, 1131) and the pond around (368, 193). At the north beach near (1162, 42), look down through a break in the foam and compare both tides. Move out from the north riverbank near (400, 1254) toward the channel. Check for exposed plant tips, gaps along the shoreline, sudden changes in visibility and a consistent return to the same plants after leaving the area.

The submerged regression samples seeds 1337, 42 and 99 at both tide extremes. All 137,750 wet vertex probes matched gameplay heights within 0.1 mm. Of 264,979 sampled triangle centers, 182 differed by more than 10 cm. Maximum observed interpolation error was 15.6 cm on a steep bank. The test also checked 11,742 plant root and tip positions, region changes, window reuse and returning to the same patch. Browser previews used software WebGL. Live multiplayer and frame rates on player hardware remain unverified.

## 708 working marinas

Find the turquoise anchor pins under Transport → Public marina. On Bayhaven seed 1337, North Shore is at (245, 77), South Shore at (215, 1971), West Shore at (77, 215) and East Shore at (2995, 245). The river sites are North Bank near (465, 1243) and South Bank near (325, 1299). Each occupies a gap beside an existing landing. Commercial fishing berths stay separate.

- Walk from the quay onto the metal gangway. The outer end follows the floating deck, which rides 44 cm above the water. Try a cast from the end of the center finger at high and low tide.
- Use the normal action key near the painted arrow on the upper ramp to launch a public skiff. The server checks for swimmers and boats before seating the driver. Each ramp allows one active launch skiff, with a 150-second minimum between launches. A separate skiff can spawn in the first slip.
- Idle into a slip, slow below 3 m/s and get out. Look for the bow and stern lines. Taking the helm releases them. A tie holds the boat while it is present in the simulation. Public slips do not provide permanent vehicle storage.

The marinas regression covers 18 sites on seeds 1337, 42 and 99. At both tide extremes it checks 8,568 surface samples and 72 skiff departures, plus ramp obstructions, duplicate launch rejection, boarding, mooring snapshots, casting off and fishing. Browser checks cover overhead and gangway views at both tides. The collision replay now selects uninterrupted seawall away from the ramp. The shore fishing replay requires a usable cast at both tide extremes and reads the current room after reload. Live multiplayer playtesting remains open. See 709 for hull draft and grounding.

## 709 draft, grounding and displacement

Each Bayhaven hull samples 15 points from stern to bow, including both shoulders and the keel. The helm shows draft and minimum clearance in feet. Server and driver prediction use the same bed, including under bridges. Solid walls and piers still cause impacts. A shallow approach stops at the last clear position so the skipper can back out. If the tide falls or the load grows, the boat rests on the bed until it clears again. Only positions invalid even at high tide qualify for legacy bank recovery.

The five hulls use estimated block coefficients, a common water density of 1,025 kg/m³ and a waterplane area of 68% of length times beam. Each person adds 82 kg plus their inventory rounded to whole kilograms. A commercial unit including ice and packaging adds 25 kg. Boarding and hauling update the load, and relaunching restores it from the existing manifest. No new save fields are needed. Displacement affects immersion, acceleration and wake size. The hull stays level when resting on slopes. Wakes are visual and do not change local tides or move nearby boats.

Run `node scripts/test-all.mjs hull-draft boats marinas shore-contours submerged commercial-fishing` for focused checks. The 709 re-audit passed 21 targeted suites plus type checking, core, socket and lobby audits and a production build. Chromium checks used the North Shore ramp at both tide extremes. Live multiplayer playtesting remains open.

For playtesting, reverse slowly up the launch ramp at high tide. Back away after first contact, then wait through a falling tide in shallow water. Compare clearance with another person aboard, watch the boat settle from shore, and check that both clients see the same departure when the tide returns.

## 710 diving and underwater visibility

In swimming depth, hold the crouch binding to descend and jump to ascend. The HUD shows the browser-safe crouch alternative outside keyboard capture. On a default controller, use B to dive and A to rise. Release both once submerged to hold depth. Sprint still controls horizontal speed. First-person and chase views follow the swimmer. Top-down stays above water.

The server and predictor track vertical speed, drop from the surface, remaining breath and recovery independently of rooftop altitude. The initial tuning allows 25 seconds of breath with a reserve for ascent, caps vertical travel at 18 m (59 ft) and leaves 0.84 m above the bed. Low air forces a controlled ascent. Catch a full breath and release the dive control before diving again. Wading and boarding clear the dive state. It is transient and requires no save migration.

Camera clearance follows the bottom and shortens the chase boom near banks and pool walls. Water type, estuary mixing, weather, depth and daylight affect visibility. The local bed and tiled pools receive moving sunlight. No diving equipment, underwater combat or new fishing rules are included.

The re-audit covered 24 regression suites and a follow-up controller and camera pass. Run `node scripts/test-all.mjs diving swimming submerged ctrl-crouch pad-guard camera-switch` for focused checks. The diving replay compares prediction against 1,276 server inputs and checks camera clearance, air recovery, snapshot depth and restoration after an interrupted render. Chromium scene checks covered the ocean, river and backyard pool. Live multiplayer playtesting remains open.

For playtesting, swim out from a beach, dive over the shelf and turn toward shore in chase view. Compare the same depth in the river. Hold the dive control through automatic ascent, then release it and check that crouch works normally back on land. Have another player watch the ascent and the return to surface strokes.

## 711 · Storm surge

Generated Bayhaven coasts combine tide with up to 1.36 m of storm surge. Each bank has an 8 m spill grid. Terrain, defenses, bridge approaches and gaps set entry costs. Infiltration reduces the reach of each path inland. This approximates runoff without simulating individual drains or structural damage. The server sends surge and retained water in millimeters. Older saves start without surge.

A street with 25 cm of water at a sampled point closes to new routes. Players can still back out. Red map lines mark closed streets and blue shading estimates flood extent. Check a marina, an inland intersection and a bridge at both tides. Save at peak water, reload and clear the storm. Verify the sea falls before the streets drain and GPS routes reopen. Run `node scripts/test-all.mjs storm-surge ctrl-crouch keyboard-capture` for automated checks.

## 712 · Habitat-driven fishing

Rod fishing samples a half-meter grid around the hook for plants and stones, plus four soundings two meters away for drop-offs. Current varies with tide, vegetation and river mixing. Water temperature starts with the region, season and waterway, then changes with time of day and depth. The species profiles are gameplay tuning.

Each hand or holder line accumulates feeding opportunity. The server resolves the fish at the strike location. A float stops at its configured depth or the bottom, a Carolina rig follows bottom and a spoon sinks on pauses. Raise the rod or retrieve faster to lift a spoon. The visible spoon stays readable at the surface while the HUD reports simulated hook depth.

Reel Deal samples nearby water for the guide. The live HUD reads the cast itself. The log stores strike conditions and regional standings use the catch's original region. Older catches without a region still count in server standings. Commercial gear is independent.

Run `node scripts/test-all.mjs fish-habitat shore-fishing rod-holders commercial-fishing`. For a playtest, compare a river mouth and an upstream bank at different tides. Pause and retrieve a spoon, watch a float in a holder and compare a landed catch with its Reel Deal entry.

## 713 playtest

In Bayhaven, buy the heavy surf rod, 5000 saltwater reel and $46 offshore braid at Bait & Tackle. Save a 12 ft slip float with cut shad in Reel Deal. Leave a 5×2 space in one inventory grid. Sail until Open ocean appears at 200 m beyond the map edge. Stop the boat and cast from either seat. Aiming back at the mainland keeps the boat on the same grounds.

New England and the Pacific Northwest have albacore and bluefin. The Gulf and Southeast have yellowfin and mahi-mahi. Mid-Atlantic and Pacific Coast have all four. Freshwater regions have no pelagic grounds. Test a waiting rod in a holder, lift on the bite, ease the drag during runs and reel between them. Lift at the rail once the fish tires. A kept catch retains its weight, so plan for the trip to the buyer.

Follow the mainland bearing home. Check the tagged catch after a reload, sell it at an open fish market and verify the log. Run `node scripts/test-all.mjs shore-fishing boats commercial-fishing rod-holders fish-habitat item-models inventory` for regression coverage.

## 714 integrated audit

See the [Bayhaven results, captures and reproduction steps](TERRAIN-AUDIT-714.md). To check the camera fix, face the river from South Bank marina in chase view. Tap the camera key twice quickly to pass through overhead into first person. Mouse look should resume without the pause menu. Press Esc once while the game has the mouse and check that the menu opens.
