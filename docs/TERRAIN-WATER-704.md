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
