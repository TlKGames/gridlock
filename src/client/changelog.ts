// Newest updates first. Earlier entries are preserved byte-for-byte in changelogHistory.ts.
import { CHANGELOG as HISTORY, type ChangeEntry } from './changelogHistory';
export type { ChangeEntry } from './changelogHistory';

export const CHANGELOG: ChangeEntry[] = [
  { id: 770, date: '2026-12-18', title: 'Town travel and game settings', items: [
    'A new town inherits the rules of the town you left. Returning to a town keeps its saved rules.',
    'Copy the map settings from Online, including the generator version, terrain and excluded landmarks. River bends now shows 0% when generated rivers still curve gently.',
    'At least one camera stays available. Leaving a game closes the phone so it stops handling your keys.',
    'Residents near the back of a camp can walk straight home without circling the block.',
    'Worlds without a working dock skip ship creation.',
  ] },
  { id: 769, date: '2026-12-18', title: 'Curved streets and winter scenery', items: [
    'Road paint stays aligned on bends as detailed streets load and fade into the distance.',
    'Warm regions start winter with clear streets and bare ground. Snowflakes and rocky slopes use consistent fades across graphics drivers.',
    'Removed empty triangles from shared models, including vehicles, trees and waterfront scenery.',
  ] },
  { id: 768, date: '2026-12-18', title: 'Less work on busy streets', items: [
    'Drivers reuse road lookups at stops and junctions. Pedestrians skip empty door searches, and the server only checks open doors for automatic closing.',
    'Nearby traffic and pedestrian updates skip empty elevated areas while keeping the same population limits and physics rate.',
  ] },
  { id: 767, date: '2026-12-18', title: 'Fishing towns and open river mouths', items: [
    'Towns short on harbor space can use existing storefronts for Bait & Tackle and fish buyers. Trade offers flag tagged fish that only the original angler can sell at market.',
    'Boats can cross from generated rivers into the sea at low and high tide. Watch the fresh water mix with salt water as the tide turns.',
    'Rivers beyond town keep their freshwater fishing rules. Fish schools now follow the same routes regardless of the tide when you arrived.',
  ] },
  { id: 766, date: '2026-12-18', title: 'Traffic, towing and feeder buses', items: [
    'Drivers can back up to untangle a blocked merge and pass stopped traffic near the curb. Tow trucks follow angled streets and can back into tight pickups.',
    'Feeder buses can use a longer loop when a short circuit will not fit. If your bus stays stopped for 15 seconds between stops, use Action to step onto a clear curb.',
  ] },
  { id: 765, date: '2026-12-18', title: 'Hillside yards and trailer wheels', items: [
    'Shipping containers stand on level pads. Mission crates, pickups, streetlights and graffiti follow the ground and walls on hills.',
    'Trailers follow the slope under their own wheels. Army Truck and semi tires keep their shape as they turn.',
  ] },
  { id: 764, date: '2026-12-18', title: 'Safer inventory transfers', items: [
    'Gifts, trades and pickups check the three-bag limit before changing hands. Older overpacked saves keep their contents so you can unpack them.',
    'Dropping items over water leaves them in your inventory. Dropped guns keep their round count, and packed guns count toward ownership.',
  ] },
  { id: 763, date: '2026-12-18', title: 'Clear streets and interstate travel', items: [
    'Station stairs and passenger exits stay clear of traffic lanes. Elevated lines try additional stops when the usual sites are blocked.',
    'You can step out on the interstate and rejoin your vehicle after arriving in another town. Theft reports and resprays travel with the car.',
    'Routes to deleted towns can open a replacement town. Typing in chat no longer answers a travel prompt.',
  ] },
  { id: 762, date: '2026-12-18', title: 'Safe river crossings and speedway starts', items: [
    'New cities leave the northern river mouth clear. Existing cities keep their streets and gain a bridge where the road crossed open water.',
    'Speedway cities can now start even when there are too few spare apartments to relocate households from the track.',
  ] },
  { id: 761, date: '2026-12-18', title: 'Fish in the wild', items: [
    'All 27 species have their own 3D models, from the whiskers of a channel catfish to the swept fins of a yellowfin tuna. Look for the same markings in your fishing app and on your catch.',
    'Schools and solitary fish swim in local habitats. Watch the shallows from a dock, dive to find flounder on the bottom or sail offshore for pelagic fish.',
  ] },
  { id: 760, date: '2026-12-18', title: 'Mountain roads', items: [
    'Mountainous towns have higher ridges and longer climbs. Roads cut across hillsides with graded bends, rounded shoulders and exposed rock on steep slopes.',
    'Road markings follow the pavement over crests. Storefronts, fences and industrial fixtures rise with their lots.',
  ] },
  { id: 759, date: '2026-12-18', title: 'Windows along the street', items: [
    'Distant windows show shaded rooms instead of bright rectangles. As you walk past trailers and storefronts, the view blends into the furnished interior and the frames keep their color.',
  ] },
  { id: 758, date: '2026-12-17', title: 'From the street to the front door', items: [
    'Trailer skirting stays outside the living room. The floor, rugs and furniture stay in view as you walk through the door.',
    'Windows clear gradually as you approach. Upper windows follow tower setbacks, and the chase camera keeps the exterior in view until it crosses the threshold.',
  ] },
  { id: 757, date: '2026-12-17', title: 'From the trailer park to the runway', items: [
    'Trailer homes have a galley, a separate bedroom and windows onto the park. Farmhouses have stairs to upstairs rooms. Use the interact key to slide open the large barn doors.',
    'Look through the airport concourse and walk into the cargo sheds, hangars and control tower. Windows and doors follow the actual rooms across town, including workshops, homes and speedway buildings.',
    'Fieldhand drivers now sit inside their cabs, including when driving with farm tools attached.',
  ] },
  { id: 756, date: '2026-12-17', title: 'Inside Bayhaven', items: [
    'Upstairs cameras respect the walls and ceiling on your floor. Room lighting follows you upstairs and stays aligned on hills.',
    'Diner counters now fit around stairs. Look through bank teller glass, follow inlaid floors through public halls and see stocked racks in workshops and warehouses. Arcade machines and game tables stay visible through storefronts.',
  ] },
  { id: 755, date: '2026-12-17', title: 'A room with a view', items: [
    'See into upstairs rooms from the street. Windows and entrances stay in place as you approach, and doors swing in the direction you walk.',
    'Open stair rails, brighter landings and clearer thresholds make it easier to find your way. New regional towns have roomier floor plans and wider stairwells where space allows.',
    'Wall shelves stay clear of windows. Wild shrubs keep off sidewalks and out of buildings, and curb faces have a concrete finish.',
  ] },
  { id: 754, date: '2026-12-17', title: 'Through the windows', items: [
    'Look through street-level windows into furnished rooms as you walk or drive past. Shops have display windows, homes have smaller panes and workshops have high windows.',
    'New regional towns match more floor plans to their neighborhoods, with studios, furnished kitchens, office workstations and warehouse aisles. Rural buildings in older towns have their roofs back.',
    'Climb fire escapes and barn ladders rung by rung, with hand and foot movements and space to step onto the roof.',
  ] },
  { id: 753, date: '2026-12-17', title: 'Along the avenues', items: [
    'New regional towns place homes and businesses along curved streets and trim disconnected stubs. Existing towns keep their street layouts.',
    'Crosswalks and lane stripes follow the pavement more closely. Snow follows curb edges, and district maps show more of the land between roads.',
    'Trees lose leaves in patches across their branches and fill out again in spring. Border landscapes blend together at corners.',
    'Walkers follow avenues and cross in shorter stages. Drivers can recover from circling and steer around oncoming queues.',
  ] },
  { id: 752, date: '2026-12-17', title: 'Smoother streets', items: [
    'Regional roads now follow continuous curves, with tapered edges and smoother joins onto bridges and interstates.',
    'Stop lines, crosswalks and lane arrows leave room for turning traffic at diagonal intersections. Drivers and walkers follow the new bends.',
    'New towns avoid sharp switchbacks on connecting streets. Existing towns keep their street layouts.',
  ] },
  { id: 751, date: '2026-12-17', title: 'Follow the river', items: [
    'New regional towns grow around winding rivers that run between different map edges. Follow the sloping banks by boat or cross on a raised bridge.',
    'Curved parkways, diagonal routes and local streets follow a different course in each seed. Existing towns keep their layouts.',
    'The loading artwork and progress bar return between towns. New destinations inherit the weather, and the sky changes gradually when you arrive in an existing town.',
  ] },
  { id: 750, date: '2026-12-17', title: 'Crossing town lines', items: [
    'Travel without reloading the page. New towns inherit your date and time, your radio stays tuned and returning story markers wait for you.',
    'Watch the skyline fade on the interstate. Approaches have tapered barriers, wider shoulders and directional guidance.',
    'Regional streets have gentler grades and more varied bends. Prairie roads pass windbreaks and open grassland, with tires following the visible ground.',
  ] },
  { id: 749, date: '2026-12-17', title: 'Regional roads and skylines', items: [
    'New seeded cities move neighborhoods, airports and landmarks, with more bends in town and curved interstate approaches. Existing saves keep their layouts.',
    'Region and seed shape the horizon. Look for prairie, desert, forest, mountains or open coast. Inland towns can have no ocean at all.',
    'Confirm a crossing once to enter the next town. Helicopters hold altitude over uneven ground until you climb, descend or touch down.',
  ] },
  { id: 748, date: '2026-12-17', title: 'The next town over', items: [
    'Generated cities have mountain and forest borders with interstate exits. Classic Bayhaven keeps open water on all four sides.',
    'Keep driving, flying or sailing outward to get a travel offer. Choose Y to cross or N to keep going. Turn back to return to town.',
    'Travel independently in your vehicle. The map remembers the destination code and seed for each explored direction.',
  ] },
  { id: 747, date: '2026-12-17', title: 'A different city every game', items: [
    'Start a Random City, enter a Custom Seed, or pick Classic Bayhaven for the original streets. Existing saves keep their layout.',
    'Explore named districts, wider or tighter street grids, paired highways, river islands, lakes and changing stretches of beach.',
    'Open Map landmarks to choose which major sites appear. Leave them on Seed to let each city decide.',
    'Find the seed in Online. Copy it and match the landmark and terrain choices to recreate the city.',
  ] },
  { id: 746, date: '2026-12-17', title: 'Curbs, landings and street furniture', items: [
    'Curbs move the suspension without pitching the car skyward. Slower crests give less airtime, with gravity restored to its earlier setting.',
    'Land on the tires and the suspension compresses and rebounds. Catch a bumper or the frame first and the impact can damage that end.',
    'Benches, fountains and other park furniture now sit on the ground in raised neighborhoods, including the plaza near Herring Quay.',
    'Cars can clear low street props in a jump. Unconfirmed knockdowns now reset so street furniture and hedges match the server.',
  ] },
  { id: 745, date: '2026-12-17', title: 'First contact and flooded roads', items: [
    'See the dent and feel the jolt together when you hit another car. Its slide and spin now carry through incoming network updates.',
    'Vehicles fall faster after a jump and carry more speed through hedges.',
    'Deeper floodwater slows you more. Submerge the engine intake and the vehicle stalls until the water recedes or you get towed clear.',
  ] },
  { id: 744, date: '2026-12-17', title: 'Airborne rotation and collision response', items: [
    'Vehicles keep their pitch and rotation over a jump, even as they start to fall.',
    'Collisions transfer momentum at first contact. A corner hit spins a vehicle differently from a centered hit.',
    'Pedestrians start tumbling as the bumper reaches them, with smoother motion while waiting for network updates.',
  ] },
  { id: 743, date: '2026-12-17', title: 'Jumps, rollovers and smoother steering', items: [
    'Speed, slope and load determine when wheels leave the road. Even a loaded rig can catch air over a crest.',
    'Hard hits can lift or roll a car. Once stopped, hold gas and handbrake together to right it.',
    'Pedestrians struck by vehicles tumble, bounce and slide to a stop.',
    'Adjust Driving sensitivity in Controls for gentler or quicker steering with keys or a controller.',
  ] },
  { id: 742, date: '2026-12-17', title: 'Bayhaven replay checks', items: [
    'Camera tests now wait for a free draw slot and include that wait in frame times.',
    'New tests track six players across Bayhaven and check for duplicate refunds, vehicles and deposits after a failed save and restart.',
  ] },
  { id: 741, date: '2026-12-17', title: 'Bayhaven gang names', items: [
    'Kill and revive messages now keep the correct capitalization for all four Bayhaven gangs.',
  ] },
  { id: 740, date: '2026-12-17', title: 'Trailer lights and walking routes', items: [
    'New checks verify brake and reverse lights on sharply turned trailers and keep horse-drawn sleighs unlit.',
    'Bayhaven map tests now trace walking routes from home doorways to public streets and flag blocked entrances.',
  ] },
  { id: 739, date: '2026-12-17', title: 'Swiftbox doorstep checks', items: [
    'New delivery tests verify that a meal can join a partial stack even when every inventory cell is occupied.',
    'They also check that making room before the 90-second deadline lets you collect the order, and missing it refunds the full price and delivery fee once.',
  ] },
  { id: 738, date: '2026-12-17', title: 'Getting into Bayhaven', items: [
    'Room creation reuses rooftop access plans and speeds up resident naming.',
    'The loading screen waits for the first control update and radar. Movement can start while driving shaders finish preparing.',
  ] },
  { id: 737, date: '2026-12-17', title: 'Smoother busy streets', items: [
    'Drivers reuse planned turns, and parking searches and walking detours can continue over several simulation ticks.',
    'Multiplayer map updates share public vehicle positions. The housing market prepares its hourly checks between updates.',
  ] },
  { id: 736, date: '2026-12-17', title: 'Room for pushback', items: [
    'Airliners wait clear of the full pushback path until the tug releases, then resume taxiing.',
    'Departures hold farther back from the runway, and early arrivals follow the same taxi direction as late departures.',
  ] },
  { id: 735, date: '2026-12-17', title: 'Reunited semis clear the yard', items: [
    'Drivers collecting heavy vehicles take a shorter walk when the nearest corner leads away from the yard.',
    'Traffic gives a reversing semi room for its trailer. Once straight in the lane, the driver pulls forward instead of backing toward the intersection.',
  ] },
  { id: 734, date: '2026-12-17', title: 'Tow trucks finish the job', items: [
    'Loaded flatbeds can change lanes before a blocked intersection and keep the original impound bay through long waits.',
    'Heavy wreckers retry curb passes after oncoming traffic clears and can work around parked cars on the way home after a canceled call.',
  ] },
  { id: 733, date: '2026-12-17', title: 'Safer junctions', items: [
    'Drivers who dodge oncoming traffic while crossing an intersection now continue straight ahead once they are back in their lane, instead of turning back toward the queue.',
  ] },
  { id: 732, date: '2026-12-17', title: 'Fishing boat refunds', items: [
    'When a host deletes a game, the boatyard refunds your commercial hull at full price on your next join. A boat already going into storage stays yours instead.',
    'Check Games for your hull value. Haul in your gear and sell your catch before deletion. Unpaid crew shares are credited separately.',
  ] },
  { id: 731, date: '2026-12-17', title: 'Fishing pay follows your character', items: [
    'If your crew sells a catch while you are offline and the host deletes the game before you return, your share goes into your bank when you next join a game. A notice shows the amount and the game it came from.',
  ] },
  { id: 730, date: '2026-12-17', title: 'Telescopes over Bayhaven', items: [
    'Find binoculars and three telescopes at Second Chance Pawn. Right-click one in your bag and choose Set up tripod on clear ground or a rooftop.',
    'Press E nearby to look through it. Drag or use the arrows to aim and scroll to zoom. On the Meridian, press T to track the next sky target.',
    'Try darker skies for faint stars, or zoom in on the Moon and Saturn. Watching a neighbor for too long can bring the police.',
    'Press Esc to step away or P to pack up. You can also recover your tripod from inventory after moving house, then store or sell it.',
  ] },
  { id: 729, date: '2026-12-17', title: 'Moonlight over Bayhaven', items: [
    'Look up from street level to follow the Moon from a slim crescent to full and back. A high, bright Moon lights the ground a little on clear nights.',
    'Watch for Mercury, Venus, Mars, Jupiter and Saturn among the stars. The planets shine steadily while the stars twinkle.',
    'The sky follows the room clock and calendar. Friends see the same phase and positions when they join, and the sky picks up where you left off after a save.',
  ] },
  { id: 728, date: '2026-12-17', title: 'Three on three at the rink', items: [
    'Join hockey at a park skate hut from December through February. Stay nearby until six players sign up. Loaner skates are free for the match.',
    'Skate onto the puck to take it. Point and shoot with left click. Press R to pass toward a teammate or to steal from a nearby opponent.',
    'Defend the net that matches your color. The three-minute clock pauses after each goal. Skate out through the gate to end the match early.',
  ] },
  { id: 727, date: '2026-12-17', title: 'Paper Route and Mudline', items: [
    'Throw left with Z or right with X. Papers arc over low obstacles. Press C or both cabinet buttons to jump, then finish Sunday to see your whole week of deliveries.',
    'Mudline has eight circuits. The first player chooses the opening course with Left and Right. Each driver uses Up and Down to choose a vehicle, then presses Space to get ready.',
    'Hold Space for gas and tap X for nitro. Listen for the start lights, engine revs and cash pickups.',
  ] },
  { id: 726, date: '2026-12-17', title: 'Nicky Claus over Bayhaven', items: [
    'Follow the gold star at 8 PM on December nights. Nicky and his reindeer drop wrapped cash gifts along their route. Walk or drive over a parcel after it lands.',
    'One police helicopter goes after the sleigh. Two more can join the chase. Shoot down the pursuit to help Nicky escape, or bring the sleigh down yourself.',
    'Everyone in the room shares the same chase, even if they join late. Collect any remaining gifts before 11 PM.',
  ] },
  { id: 725, date: '2026-12-17', title: 'Horse-drawn sleigh rides', items: [
    'Look in Bayhaven ranch yards after three inches of snow. The red cutter seats two and the green bobsleigh seats six, including the driver.',
    'Press E or F from either side of the bench to board. Steer with the driving controls and hold Shift to gallop. Thin snow slows the runners and bare ground stops them.',
    'Stop and press G to park the runners and let passengers off. Back the matching team up to the pole and press G to hitch again. Getting out as driver lets everyone off together.',
  ] },
  { id: 724, date: '2026-12-17', title: 'Snowball fights', items: [
    'On foot, press G in loose snow to pack a snowball. Aim and press G again to throw it. Look beside the road if a plow has been through.',
    'Hits leave a puff of snow without hurting people or damaging traffic. Some passersby throw one back.',
    'Packed snowballs last up to 30 seconds. You can rebind G under On foot.',
  ] },
  { id: 723, date: '2026-12-17', title: 'Staying dry', items: [
    'Duck under the L, a bus shelter or a shop awning. Rain now hits the roof above you and keeps falling past its edges.',
    'Bridge decks, station canopies and gas station roofs also provide cover.',
  ] },
  { id: 722, date: '2026-12-17', title: 'Something in the corn', items: [
    'Take a walk east of Bayhaven while the corn is tall.',
  ] },
  { id: 721, date: '2026-12-17', title: 'Fireworks over Bayhaven', items: [
    'Look up to the north from the V pier in first person or chase view at midnight as January 1 begins, or at 10 PM on July 4. Shorter Julys use their last night.',
    'The room shares one 50-minute show in game time. Join midway to catch the remaining bursts and the five-shell finale.',
    'Under Accessibility, soften Lightning flashes to dim fireworks, or turn Damage flashes off to hide them.',
  ] },
  { id: 720, date: '2026-12-17', title: 'Work the Bayhaven Loop', items: [
    'Press E at V on the north shore. Board free before 15 past the hour. Take a shift from the ticket menu or stay aboard as a passenger.',
    'Even hours bring Breakwater Freight. Load a container, check its seal and unload it at the correct depot from the pier menu for $140.',
    'Odd hours bring the Bayhaven Star. Fill two cabin or café requests before docking at 55 past. Collect $90 or $105 at V, even if you reconnect later.',
  ] },
  { id: 719, date: '2026-12-17', title: 'The Bayhaven Loop', items: [
    'Find V on the north shore. Press E on the pier to board the free five-passenger cruiser. Boarding opens on the hour. Press E again before departure to cancel.',
    'Leave at 15 minutes past the hour and return at 55 past. Rejoin the same room to pick up your seat at sea or meet the boat back at the pier.',
  ] },
  { id: 718, date: '2026-12-17', title: 'Full shifts at Swiftbox', items: [
    'Load 8 parcels in one shift to unlock Rapid ($100), or 24 for Express ($200). Buy motors in order with your own money. Everyone uses the faster line.',
    'A fresh count starts at 6 AM, 2 PM and 10 PM. Your layout, parcels, jams and unlocked motors stay with the room, even after a restart.',
  ] },
  { id: 717, date: '2026-12-17', title: 'Inside Swiftbox', items: [
    'Walk into Swiftbox Fulfillment and press E beside the conveyor. Choose a direction or sorter, then select a square. Everyone in the room shares the same floor.',
    'Start the line to unload eight numbered parcels. A goes up at the sorter and B goes down. Repair a broken route and restart to clear a jam.',
    'Check the truck, belt and both vans before calling the next truck. The line lasts for the current room session.',
  ] },
  { id: 716, date: '2026-12-17', title: 'From tractor to grain truck', items: [
    'Walk into a W field and choose a tractor pass. Drive straight to work the strip. Stop to detach or refit the plow, seeder or sprayer. Return equipment at the end of each pass.',
    'Hire a hand for 45 game minutes or drive the combine yourself. Interrupted passes resume at the field without another charge.',
    'Load your harvest, compare daily bids and mark a grain buyer. Stop the truck near G to sell for an extra $2 per bushel. Unsold grain returns to the field if you leave the truck.',
  ] },
  { id: 715, date: '2026-12-17', title: 'Your first wheat harvest', items: [
    'Look for W on the map east of Bayhaven. Walk into the field to lease and plow it, then sow wheat. Treatment increases the harvest by about a quarter.',
    'Check the field for time until harvest. Wheat grows faster in summer and keeps growing while you are away as long as the room clock advances.',
    'Harvest once, then mark the matching grain buyer and walk to the bin marked G to sell your crop.',
  ] },
  { id: 714, date: '2026-12-17', title: 'Keep your view', items: [
    'Switch quickly through overhead view and back to first person or chase without opening the pause menu. Esc still opens the menu when the browser releases your mouse.',
  ] },
  { id: 713, date: '2026-12-17', title: 'Beyond the skyline', items: [
    'Stop a boat when Open ocean appears. Check Reel Deal for tuna and mahi-mahi in your region.',
    'Pair a heavy surf rod and 5000 reel with 50 lb offshore braid. Ease off during long runs and lift at the rail.',
    'Follow the mainland bearing home and sell each tagged fish at the market.',
  ] },
  { id: 712, date: '2026-12-17', title: 'Fishing the cover', items: [
    'Cast along grass beds, rocks, drop-offs and current seams. Fish respond to local water temperature, feeding time and the depth of your hook.',
    'Watch the hook and bottom readings as you reel. Pause to let a spoon sink or lift the rod to bring it up.',
    'Reel Deal shows nearby conditions, species tips and regional records. New catches remember where the fish struck.',
  ] },
  { id: 711, date: '2026-12-17', title: 'Storm surge and flooded streets', items: [
    'High tide and a heavy storm can push water past Bayhaven’s seawalls and levees. Watch for water at marina openings and low beaches.',
    'Floodwater slows vehicles. Check the map for red closures and follow GPS detours while streets drain. Water levels carry over when you reload.',
    'Play in a resizable desktop window with npm run window. Hold Ctrl and W together to move while crouched or diving, even outside fullscreen.',
  ] },
  { id: 710, date: '2026-12-16', title: 'Below the surface', items: [
    'Swim into deep water, hold crouch to dive and hold jump to swim up. Release both to hold depth underwater.',
    'Watch your depth in feet and your remaining air. You automatically swim up when you need a breath.',
    'Explore in first person or chase view. Clear pools, green rivers and coastal waters have different visibility. Storms, darkness and depth cut the light.',
  ] },
  { id: 709, date: '2026-12-16', title: 'Watch your draft', items: [
    'The helm shows your draft and the least water left under the hull in feet. Watch the bow and stern when turning near a bank.',
    'Passengers, gear and the catch in the hold set your boat lower in the water and slow acceleration. Look for the wake spreading off the bow.',
    'Back off when you touch bottom. If the tide strands you, lighten the load or wait for deeper water.',
  ] },
  { id: 708, date: '2026-12-16', title: 'Public marinas', items: [
    'Look for anchor pins on the map. Walk down the metal gangway to fish from the floating docks, or board a skiff in a slip.',
    'Stand on the yellow-striped ramp and use the action key to launch a public skiff. Leave the launch lane clear for other players.',
    'Slow down inside a slip and get out to tie up. The lines come off when you take the helm again.',
  ] },
  { id: 707, date: '2026-12-16', title: 'Below the surface', items: [
    'Look down through calm shallows for sandbars, stones and swaying grass. The plants vary with region, depth and current.',
    'Follow the deeper river channel or fish the edge of a lake shelf. Fishing depth and the transition from wading to swimming follow the same bottom you see nearby.',
  ] },
  { id: 706, date: '2026-12-16', title: 'Bayhaven heights and tides', items: [
    'Choose Flat, Plains, Hilly or Mountainous under Map terrain when creating a game. Fine-tune elevation, coastal curves and river bends separately. Existing worlds start on Hilly.',
    'Climb higher neighborhoods and rural ridges. Check the Elevation map for heights in feet.',
    'Follow winding banks and tidal coves on the map and radar. Look for a mix of freshwater and coastal fish near the river mouths.',
  ] },
  { id: 705, date: '2026-12-16', title: 'Bayhaven hills and city maps', items: [
    'Drive through rolling residential blocks and follow gentle bends on selected avenues and river bridges. GPS routes follow the new lanes.',
    'Open the full map and choose Elevation, Zoning, Population or Jobs. Point at a block for its land use, elevation in feet or census counts. Choose Standard to bring back place icons.',
  ] },
  { id: 704, date: '2026-12-16', title: 'Rolling streets', items: [
    'Drive up and down gentle grades at selected residential intersections. Sidewalks meet level home sites, and nearby streets rise and dip with the terrain.',
    'Pedestrians can take a tighter route past parked vans without cutting through garage courts.',
    'See Terrain and water on the roadmap for curved roads, river bends, marinas and diving.',
  ] },
  { id: 703, date: '2026-12-16', title: 'Bayhaven tides and shorelines', items: [
    'The sea and river now rise and fall together below town. Check Reel Deal for the tide. High tides arrive at noon and midnight, low tides at 6 AM and 6 PM.',
    'Walk over raised beach berms or take the lower path down to the surf. Low tide uncovers wet sand. The slope continues underwater as you wade out.',
    'Look for concrete seawalls, dock pilings, rocky groynes and grass-topped embankments along the river. Boats, wakes and fishing lines follow the water.',
  ] },
  { id: 702, date: '2026-12-16', title: 'Fishing, tackle and inventory', items: [
    'Watch the rod load and spring forward. Follow the line, spoon and surface ripples. Cast power, drag, line out and fight tension appear in first person.',
    'Open Reel Deal to see pictures of your gear, pick a rod and compare equipped tackle with what you own. The regional guide shows local fish, bait, feeding times and water depth.',
    'Look for swimming fish near the bank. Visit Bait & Tackle for a $76 starter setup including one nightcrawler.',
    'Dropped items now rest on the ground. Shops and bags show model previews and grid sizes. Press R over an item or during a drag to rotate it. Leave space for larger catches.',
  ] },
  { id: 701, date: '2026-12-16', title: 'Rod holders', items: [
    'Cast a float or bottom rig from shore, a pier or a stopped boat. Press J, K or L to set it in one of three holders. Each line uses its own gear.',
    'Watch for the rod tip to dip. Press its key again nearby and right click to set the hook. You can swap two waiting rods without reeling either one in.',
    'Reel Deal shows which holders have a bite. Its holder buttons work too. Rods stay in your inventory when you walk away, leave a boat or get underway.',
  ] },
  { id: 700, date: '2026-12-16', title: 'Reel Deal', items: [
    'Double-click a rod in your bag to equip it in Main hand. Press P and open Reel Deal to save a reel, line, rig and bait or lure for each rod model.',
    'Check Reel Deal for your catch history, missing species, personal bests and server standings. Released fish count toward records. Only kept fish can be sold.',
    'Face open water. Hold left click, then release to cast. Left click reels, right click lifts. Turn the wheel for drag or hold R and scroll for retrieve speed.',
    'Look for a dipping float, a tug on the rod tip or a pull on the line. Lift to set the hook and again to land a tired fish. Left click keeps it and right click releases it.',
    'Casting puts you in first person. Esc retrieves the line. You can walk around carrying a rod in any view.',
  ] },
  { id: 699, date: '2026-12-16', title: 'Fishing American waters', items: [
    'Choose a US region in world settings. Existing worlds start in the Mid-Atlantic. Each region affects weather, vegetation, gulls and local fish.',
    'Buy a rod, reel, line, rig and bait at Bait & Tackle on Herring Quay. From a bank or pier, open Fish from shore and check the Field guide.',
    'Take rod and aim with A/D. Hold left click or Space to enter first person and release to cast. Right click or Shift sets the hook. Reel with left click and use the wheel for drag. Lift near shore to land the fish.',
    'Sell your tagged fish at the Fish Market from 4 AM to 8 AM. Rare fish pay double and new personal records pay 50% more.',
    'Sail beyond the coastline. The open ocean shows your heading back to land. Turn back at cruising speed to spot the coast again in about 15 seconds in clear weather.',
    'Wade in from a beach or take a dip in a backyard pool. You swim automatically in deep water. Use sprint for a faster stroke and stop to tread water.',
    'Look for rolling breakers and foamy shallows on the coast, creek riffles, lake chop, still pond rings and splashing fountains. Fish change with the water at river mouths.',
    'Your starting inventory is now a 5×4 grid. Drag a bag into another bag and use the storage grids below your backpack.',
  ] },
  { id: 698, date: '2026-12-16', title: 'Commercial fishing', items: [
    'Visit the Boatyard at Herring Quay to buy a Gull Skiff, Lobster Boat or Trawler. Launch at the pier and bring your crew aboard.',
    'Slow down at least 60 meters offshore to set lobster pots, longlines and shrimp nets. Open Fishing boat to guide yourself back and haul after 30, 45 or 60 game minutes.',
    'Moor at the home slip. Get warden clearance at the Boatyard and sell the hold at the Fish Market from 4 AM to 8 AM. Each haul pays the crew aboard when you brought it in, even if they reconnect later.',
  ] },
  { id: 697, date: '2026-12-16', title: 'Shore fishing', items: [
    'Walk to a clear bank or pier and choose Fish from shore. Pick a free rod, line and bait. Leave one inventory cell open.',
    'Set the hook when the float dips. Reel when the line is slack, ease off when the fish runs, then net it. Check Catch log and Records for lengths and weights.',
    'Bring your own catch to the stalls at Herring Quay’s Fish Market from 4 AM to 8 AM in game. Sold fish stay in your log for that world.',
  ] },
  { id: 696, date: '2026-12-16', title: 'Charter and cargo flights', items: [
    'Planes and helicopters keep their chase distance above rooftops. The overhead view follows your altitude, and planes dip the inside wing when turning.',
    'At the gold airplane circle outside Bayhaven International, take a passenger on a $450 coastal charter or fly three crates on a $600 cargo circuit. Both include a company plane.',
    'Fly through the three gold map targets in order at 100 feet or higher. Follow the turn cues and return to the runway within five minutes.',
    'Land and brake to a stop on the clear runway to get paid. Use Flight options to cancel without pay.',
  ] },
  { id: 695, date: '2026-12-16', title: 'Fly your own plane', items: [
    'At the gold airplane circle outside Bayhaven International, buy a Skylark Trainer for $120,000 or try a free practice flight first.',
    'Your plane has its own registration and a reserved spot in a hangar in this world. Take it out from the same desk for a five-minute runway slot.',
    'Land, brake to a stop and use the action key to store it. After a crash or disconnect, recover the same plane at the desk for free.',
  ] },
  { id: 694, date: '2026-12-16', title: 'Flight school', items: [
    'Walk to the gold circle with a plane outside Bayhaven International for a free five-minute practice flight. Wait for the runway to clear.',
    'Use W and S for speed, A and D to turn. Hold Space at 52 mph to lift off. Release the controls to cruise.',
    'Line up with the runway at 40–65 mph and hold Shift to descend. Brake to a stop and use the action key to return. Crash and you’ll be back at flight school.',
  ] },
  { id: 693, date: '2026-12-16', title: 'Bigger jumps around Bayhaven', items: [
    'Try a street bike, car or box truck on the Saltmarsh ramp. For the biggest jump, take the Earthshaker.',
    'Get airborne over a river bridge at speed, hit a full curb at an angle or drive along the raised loading dock at Swiftbox and off the striped end.',
  ] },
  { id: 692, date: '2026-12-16', title: 'The Saltmarsh jump', items: [
    'Take a Regent Sedan to the striped ramp in the middle of Saltmarsh Motor Speedway. Line up east or west, get a running start and cross the crest above 32 mph.',
    'Once you leave the ramp, the sedan keeps its speed and spin until the tires touch down. Watch the shadow below you. A hard landing can damage the car.',
  ] },
  { id: 691, date: '2026-12-16', title: 'Neighborhood garages', items: [
    'New Bayhaven games have more homes with garages on quiet dead-end streets. Look for the striped bays behind houses in Eastfield and Willow Heights.',
    'Take the garden gate to the back door, hop the fence or break through the timber rails with a hard hit. Existing saves keep their original layout.',
  ] },
  { id: 690, date: '2026-12-16', title: 'Garages in Larchmont', items: [
    'In northwest Larchmont, turn south into the short lane behind the Bungalow #2 and Family Home #12. Both garages face the cul-de-sac.',
    'Park between the stripes, walk through the garden gate and enter through the kitchen. Couriers still use the front steps.',
  ] },
  { id: 689, date: '2026-12-16', title: 'Breakaway fences', items: [
    'Hit the chain-link at Dorsey Salvage squarely at just over 20 mph to knock a section down. Expect a dent and some lost speed.',
    'Anyone can drive or walk through the gap. Repairs wait until the area clears. The airport and Fort Calder keep their solid perimeters.',
  ] },
  { id: 688, date: '2026-12-16', title: 'House Money', items: [
    'Los Reyes can offer a casino job at the Golden Anchor. Take it solo or have your crew answer the call before you finish at the cashier cage.',
    'The first crewmate to answer takes the vault. Get everyone inside, then regroup at the marked payphone to split the payout.',
  ] },
  { id: 687, date: '2026-12-16', title: 'Igloos under the L', items: [
    'When a foot of snow settles in Bayhaven, dome and ridge tents give way to igloos. Tents return when the snow melts down to six inches.',
    'Residents keep their spots through the thaw. A camp cleared by police still rebuilds over three mornings, even in deep snow.',
  ] },
  { id: 686, date: '2026-12-16', title: 'Camp sweeps under the L', items: [
    'Once a week, Bayhaven police clear an occupied camp at 9 AM. Residents head out into the streets.',
    'Shelters return over the next three mornings. Anyone who finds a home stays there, and the camp remembers its progress when you reload.',
  ] },
  { id: 685, date: '2026-12-16', title: 'Night shifts in Bayhaven', items: [
    'Adult residents work certain corners from 9 PM to 5 AM. Some have ties to a local crew. Watch for vice stings.',
    'Pull up alone in a car and honk for a price. Honk again to accept, then park somewhere quiet. The encounter stays off-screen.',
  ] },
  { id: 684, date: '2026-12-16', title: 'New crews in Bayhaven', items: [
    'Look for Los Reyes in San Isidro, the Sixty Block Kings in the projects and the Vescari family downtown and at the docks. Your contacts and respect carry over.',
    'Watch for wheel, crown and diamond tags. All three crews are rivals of the Bayhaven Heritage Society, whose dented mailbox marks its turf.',
  ] },
  { id: 683, date: '2026-12-16', title: 'Getting to know the neighbors', items: [
    'Some residents walk with a limp, wear an eye patch or prefer shorter trips and quieter places. Their routines and health stay with them when you return.',
    'Talk to an adult resident again and choose Wellbeing. They can share how they’re doing or keep it private. Bystanders won’t hear the reply.',
  ] },
  { id: 682, date: '2026-12-16', title: 'Walk styles', items: [
    'Choose one of nine walk styles when creating or editing a character. Switch the preview between walking and sprinting, then drag to see it from another angle.',
    'Your style stays with your character and other players can see it. All styles travel at the same speed.',
  ] },
  { id: 681, date: '2026-12-16', title: 'Rush hour', items: [
    'Commuters drive, take the L or ride a feeder bus and transfer to the train. Inspect a worker to see their route.',
    'After a week on the job, a commuter can buy an affordable vacant home in Bayhaven and keep their job.',
  ] },
  { id: 680, date: '2026-12-16', title: 'Commuters from nearby towns', items: [
    'Workers from Cedar Vale and Port Alder take business openings left after local hiring.',
    'Look for them walking between the end stations and nearby workplaces. Ask about work to learn their hometown, route and hours.',
  ] },
  { id: 679, date: '2026-12-16', title: 'Meet the airport staff', items: [
    'Find screeners beside the security lanes and gate agents behind the desks at Bayhaven International.',
    'Controllers, aircraft mechanics and ramp agents work rotating shifts at the tower, hangars and stands. Inspect a worker to see their job and household.',
  ] },
  { id: 678, date: '2026-12-16', title: 'Work the airport ramp', items: [
    'Walk onto the apron at Bayhaven International when an airliner parks. Enter a marked baggage tractor or fuel truck within 30 seconds to claim a run.',
    'Stop at the marked hold for three seconds to earn $75 or at the wing for six seconds to earn $150. The crew takes the vehicle back after service.',
    'Get out early or run out of time and the ground crew finishes the job without a payout.',
  ] },
  { id: 677, date: '2026-12-16', title: 'Early release and parole', items: [
    'Check your charge sheet for good behavior credit. Stay connected in custody and avoid fights, contraband and breakout attempts. Repeat sentences make early release harder to earn.',
    'On parole, check your HUD for the date and visit the parole officer at the County Courthouse counter before 5 PM. Check again for your next appointment.',
    'An arrest or missed check-in returns you to custody for the time left on your original sentence.',
  ] },
  { id: 676, date: '2026-12-16', title: 'Your day in court', items: [
    'Jail Time arrests in Bayhaven now book a hearing the next game day from 9 AM to 5 PM. Check your HUD or character card.',
    'Use your charge sheet in custody or visit the County Courthouse clerk in Lantern Square on bail. Plead guilty for less time or risk trial based on your record and witnessed incidents. In custody, trial starts automatically at closing.',
    'Full bail returns to whoever paid when you appear. Miss court and you lose bail, face a warrant and serve extra time when caught. A new arrest also revokes bail.',
  ] },
  { id: 675, date: '2026-12-16', title: 'Settle fines at the courthouse', items: [
    'In Bayhaven, an ordinary bust costs 20% of your cash, with a $100 minimum. Police take only cash on hand. Your bank balance stays safe.',
    'Short on cash? Check the HUD for what you owe. Visit the County Courthouse in Lantern Square from 9 AM to 5 PM and choose a case to pay with cash and bank funds.',
    'Review recent receipts at the clerk’s window. Jail Time and bail still work as before.',
  ] },
  { id: 674, date: '2026-12-16', title: 'Fuel up at Gas & Go', items: [
    'Check the fuel gauge on your dash or the percentage under your vehicle name. Cars, trucks and motorcycles keep their fuel when you switch drivers or store them.',
    'Stop beside a pump to fill up for free. If it’s busy, try the next one. Your last 10% stays in reserve so you can always drive home.',
    'A hard crash or repeated hits can blow up a pump. Stay clear of the flames. The pump returns to service after 30 seconds.',
  ] },
  { id: 673, date: '2026-12-16', title: 'Every Gas & Go has a counter', items: [
    'Walk in from the pumps at any Bayhaven Gas & Go, including the small kiosk on Delancey. The counter stays open 24 hours.',
    'Buy coffee to carry or choose Deliver for Swiftbox. Use the ATM outside without opening the shop.',
  ] },
  { id: 672, date: '2026-12-16', title: 'Order Swiftbox at the counter', items: [
    'At a diner, corner store or Gas & Go kiosk, buy items to carry or choose Deliver for eligible stock. Select a home and check the fee and total before you pay.',
    'Track the same robot on your phone. You can have one order out at a time. A shop closing after checkout won’t cancel your delivery.',
    'Meet the robot outside within 90 seconds of arrival. If the handoff fails, the item price and delivery fee go back to your bank.',
  ] },
  { id: 671, date: '2026-12-16', title: 'Swiftbox at your doorstep', items: [
    'Pick an item in Swiftbox, then choose Find me or a home you own or rent. Check the destination and delivery fee before placing your order.',
    'A home delivery stays at the selected entrance. Meet the robot outside on foot within 90 seconds of its arrival text.',
    'Miss the pickup, sell your home or move out before delivery and the item price and fee go back to your bank.',
  ] },
  { id: 670, date: '2026-12-16', title: 'O-Me payments on your phone', items: [
    'Open O-Me to send bank money or request it from another player in your room. Review their name, character ID and amount before confirming.',
    'Open Requests to approve or decline. Add an optional note and browse private receipts in Payment history.',
  ] },
  { id: 669, date: '2026-12-16', title: 'Bank transfer receipts', items: [
    'The server now saves both bank balances and a receipt together. Retrying the same payment returns its original receipt.',
    'The O-Me phone app is still in development. There is no send button in this update.',
  ] },
  { id: 668, date: '2026-12-16', title: 'Locked cars and driving skills', items: [
    'Pricier cars are more likely to be locked. Inspect a vehicle to check access and both skill levels. Owners and matching keys skip the timers.',
    'Use the vehicle button beside a stopped car. Stay close through lockpicking and, for parked cars, hot-wiring. Press again to cancel.',
    'Every three completed stages raise that skill one level, up to level 5. Carry a $600 lock pick gun from the chop shop to halve lockpicking time.',
  ] },
  { id: 667, date: '2026-12-16', title: 'Who can drive this car?', items: [
    'Inspect a road vehicle to check driver access. A mission car or race loaner can be reserved for one driver.',
    'Wait for the tow truck to finish. Only the registered owner can collect a car from the impound yard, even if someone else has a key.',
  ] },
  { id: 666, date: '2026-12-16', title: 'Street races across Bayhaven', items: [
    'Open Races on your phone and choose Four Avenues, West End, North Loop, East Crossing or South Circuit. Each route shows its lap distance.',
    'Traffic approaching the grid slows for the countdown. If the grid gets blocked or a driver leaves before green, the race cancels and cars return where safe.',
  ] },
  { id: 665, date: '2026-12-16', title: 'Four Avenues street race', items: [
    'Open Races on your phone to invite the room or join a race. Stay alone in the same car for 30 seconds. Two to four drivers can enter at any rating.',
    'Follow the orange pins clockwise through traffic. Cross all nine gates in order and in the direction shown. First across the finish wins $400.',
  ] },
  { id: 664, date: '2026-12-16', title: 'Race classes at Saltmarsh', items: [
    'Choose Stock (up to 240), Sport (up to 265) or Open at the race office. The pits show how each part changes your rating and class.',
    'Get behind the wheel before the grid forms. If your car is over the limit or you arrive on foot, the speedway lends you a car for the race.',
  ] },
  { id: 663, date: '2026-12-16', title: 'Pit tuning at Saltmarsh Motor Speedway', items: [
    'Stop in an amber bay beside the pit garages to fit parts, even when the race office is closed. The other lane stays open for traffic.',
    'Highlight a part to preview your car’s rating before you pay. You can refit parts you own for free. Paint and bodywork stay at the body shop.',
  ] },
  { id: 662, date: '2026-12-15', title: 'Smoother updates and mouse control in Bayhaven', items: [
    'Closing the map or phone now restores mouse look only if it was active before you opened it. If the cursor was free, click the game to resume mouse look.',
    'Jukebox covers, ground textures and the starter inventory icon now require less graphics work while joining and exploring Bayhaven.',
  ] },
  { id: 661, date: '2026-12-15', title: 'Finding your way around Bayhaven', items: [
    'Brighter frames highlight glass entrances after dark. White edge lines mark rural roads, and blue shading helps outline snowbanks along the curb.',
    'Look for distinctive tower colors in Crown Center, Exchange Row, Midtown and Lantern Square.',
    'Dogs now have more expressive faces, lighter chests and raised tails with pale tips.',
  ] },
  { id: 660, date: '2026-12-15', title: 'Watch passengers board the feeder bus', items: [
    'At nearby stops, commuters walk to the nearest bus door and step aboard one at a time. Bus schedules and passenger counts stay the same.',
  ] },
  { id: 659, date: '2026-12-15', title: 'Better footing on the ground and in the saddle', items: [
    'Fixed shoes sinking through the ground while crouching, skating and dancing.',
    'Riders now rest their feet on the stirrups of Western, English and racing saddles across all six horse breeds. The fit adjusts to the rider’s height and build.',
  ] },
  { id: 658, date: '2026-12-15', title: 'Clearer driveway entrances in Bayhaven', items: [
    'Moved a traffic light pole and a fire hydrant out of two driveways so buses, fire trucks and heavy wreckers can get in and out. The signal still hangs over the same lane.',
  ] },
  { id: 657, date: '2026-12-15', title: 'A gentler lightning setting', items: [
    'Choose Softened under Accessibility → Lightning flashes for a single glow that rises and fades smoothly during storms. Full keeps the original double flash.',
  ] },
  { id: 656, date: '2026-12-15', title: 'Clear roads after the snow melts', items: [
    'Cleared lanes stay clear and keep their painted colors even when snow remains along the curb.',
    'The last bit of snow now melts away at the same rate on wet and dry roads.',
    'Fixed a dark stripe that could appear at the start of a bridge while the street loaded.',
  ] },
  { id: 655, date: '2026-12-15', title: 'Full rig previews and easier pickup at Prestige Motors', items: [
    'Prestige Motors now shows the Hauler Rig and both horse rigs with their trailers in the preview.',
    'If a new rig cannot fit at the usual pickup spot, the dealer checks for room a few meters along the same curb before turning down the purchase.',
    'Fixed the Earthshaker’s tire treads sinking into flat roads.',
  ] },
  { id: 654, date: '2026-12-15', title: 'Clearer property photos and prices in Sellow', items: [
    'Listing photos now look for a clear view of the property. Zoo and ranch photos show the entrance gates.',
    'Long property names now wrap so you can see the full price on each listing.',
  ] },
  { id: 653, date: '2026-12-15', title: 'Street doors open from both sides', items: [
    'Fixed a closed door that stayed visible from the sidewalk after someone opened it. You can now see other players walk through the doorway.',
    'Fixed entrances where part of a wall blocked the view through an open door.',
  ] },
  { id: 652, date: '2026-12-15', title: 'Finished ceilings and clearer rooftop views', items: [
    'Added ceilings and light fixtures to 25 rooms, including City Hall, the courthouse and the post office. Clubs keep their dim lighting.',
    'Fixed an indoor ceiling that could block the sky after climbing onto a roof in first person or chase view.',
    'Moved fire escape ladders that led into rooftop stairwells or too close to their walls.',
  ] },
  { id: 651, date: '2026-12-15', title: 'See other players farther down the street', items: [
    'On clear streets, players on foot now stay visible as far away as pedestrians and cars.',
    'Fixed a brief duplicate name label when another player comes back into view.',
  ] },
  { id: 650, date: '2026-12-15', title: 'Smoother traffic after a pause', items: [
    'Fixed a bug that made nearby vehicles jump ahead and briefly freeze when the game resumed after a rendering delay.',
  ] },
  { id: 649, date: '2026-12-15', title: 'Easier navigation on the city map', items: [
    'Panning stops at the edge of the map. Clicking outside it keeps your current route, and you can still set a waypoint on the water.',
    'Player names move apart in crowds and stay inside the map. Downed players and the player you follow get priority when space is tight.',
  ] },
  { id: 648, date: '2026-12-15', title: 'Clearer mission and round updates', items: [
    'Opening your inventory hides the station and song title while the music keeps playing.',
    'The failure notice clears as soon as your mission restarts at a checkpoint.',
    'Death, arrest and downed notices now appear above the round standings so you can read every score.',
  ] },
  { id: 647, date: '2026-12-15', title: 'Clearer round results', items: [
    'Tag, Frag race and Money race now show the correct upcoming round number and list the winner first.',
    'Tag ranks players by their exact time spent as “it.” Results show tenths of a second, or hundredths for especially close finishes.',
  ] },
  { id: 646, date: '2026-12-15', title: 'A clearer driving view', items: [
    'Mission markers and distances move around wanted stars and other HUD panels. Race standings leave room for the Tag clock and your role.',
    'The performance monitor shows FPS, ping, server tick time and memory while you play. Open Performance details in the pause menu for the full report.',
  ] },
  { id: 645, date: '2026-12-15', title: 'Brake and reverse lights in daylight', items: [
    'You can now see red brake lights and white reverse lights even when headlights are off. Both show when a driver brakes while backing up.',
    'On a turning semi, the lights and their reflections on wet roads follow the trailer.',
  ] },
  { id: 644, date: '2026-12-15', title: 'A clear view under bridges', items: [
    'In chase view, the bridge fades between the camera and your boat as you pass underneath, even when you swing the camera to the side.',
    'From the helm, you can see the river ahead through the far railing. Drivers on the bridge still see the full road and traffic.',
  ] },
  { id: 643, date: '2026-12-15', title: 'Inside the L train', items: [
    'Each car now has eight blue window seats, a center aisle, overhead rails and yellow grab poles.',
    'Watch Bayhaven go by through the glass in the side windows, doors and ends of each car.',
  ] },
  { id: 642, date: '2026-12-15', title: 'A better view from the L train', items: [
    'The chase camera looks over neighboring cars and turns smoothly when the train reverses at the end of the line.',
    'In first person, you start facing the nearest window so you can see the platform and the city passing by.',
  ] },
  { id: 641, date: '2026-12-15', title: 'A clearer view in large vehicles', items: [
    'The chase camera pulls back as soon as you board a bus or climb into a truck so you can see the road ahead.',
    'The camera adjusts when you hitch or unhitch a trailer and lifts over the roof when a wall pushes it closer.',
  ] },
  { id: 640, date: '2026-12-15', title: 'Smoother camera switches', items: [
    'The camera keeps following you as you switch between chase and overhead views, on foot or behind the wheel.',
    'Changing your mind halfway through a switch now brings the camera smoothly back to your previous view.',
  ] },
  { id: 639, date: '2026-12-15', title: 'Loading and phone menus', items: [
    'When you join a game, the loading bar follows your connection even if the title city finishes drawing in the background.',
    'Short phone screens have more room for both an invite and Continue on the main menu.',
    'Games hosted with npm run share now send compressed game files to browsers that support them.',
  ] },
  { id: 638, date: '2026-12-15', title: 'See nearby streets as soon as you join', items: [
    'The radar now shows the streets around you as soon as you enter Bayhaven or rejoin a game.',
    'If the city takes longer to load, seasonal artwork stays behind the menu so you can create a character or change settings while you wait.',
  ] },
  { id: 637, date: '2026-12-15', title: 'A smoother first drive in Bayhaven', items: [
    'The game prepares wheel shadows and seasonal foliage effects ahead of time to reduce stutters when you first start driving.',
    'Nearby cars and pedestrians now share more of their 3D models, so busy streets load faster while keeping the same crowds, outfits and paint colors.',
  ] },
  { id: 636, date: '2026-12-15', title: 'More reliable joins and smoother drives', items: [
    'The server gives you more time to connect while Bayhaven loads, so a slow first frame is less likely to disconnect you.',
    'The game prepares more graphics before you start driving and when you change quality settings, reducing pauses on your first trip.',
    'The city skips more work on streets outside your view and scenery hidden behind the dashboard.',
  ] },
  { id: 635, date: '2026-12-15', title: 'New menus on phones', items: [
    'Held upright, the menu sits low where your thumb is, with the city open above it.',
    'Sideways, every row of the title menu is in view, and the panel beside a list tells you about the row you picked.',
    'Bigger rows and arrows to tap, a title bar with a back arrow on every screen, and your character in a small card at the top.',
  ] },
  { id: 634, date: '2026-12-15', title: 'A faster start', items: [
    'The game downloads almost half as much before the menu appears, and the menu is ready about a second sooner.',
    'The title waits less for the city behind it. A slow phone gets the menu once the city has drawn, without the long hold.',
    'A bar along the bottom of the artwork shows how far loading has come, at the start and when you join a game.',
    'Held upright, the loading screen fills with the artwork\'s colors instead of black.',
    'The game\'s code and models download while you\'re in the menus, so joining a game is quicker.',
  ] },
  { id: 633, date: '2026-12-14', title: 'Clearer desktop HUD and winter streets', items: [
    'Incoming messages keep your chat draft intact. Mission details, inspections, music, quick slots and the compass give each other more room.',
    'Map labels stay on screen, chat clears the filters and the driving HUD stays out of the margins.',
    'Snow and tire tracks continue along straight streets beneath the elevated railway.',
  ] },
  { id: 632, date: '2026-12-14', title: 'Snowy bridges and small-screen fixes', items: [
    'Snow and tire tracks continue across Bayhaven’s river bridges.',
    'The phone and scoreboard fit smaller windows. Radio labels, mission alerts, radar and join notices leave more room for nearby controls.',
  ] },
  { id: 631, date: '2026-12-14', title: 'Clearer menus and driving HUD', items: [
    'The city map keeps its filters visible during missions. Join notices, quick slots and touch controls stay clear of the status bars.',
    'Smaller windows have more room for character previews, names, settings, inventory and the dashboard phone.',
  ] },
  { id: 630, date: '2026-12-14', title: 'Driving performance checks', items: [
    'The camera benchmark checks which graphics adapter is active and separates first drives from repeat trips for each quality setting.',
  ] },
  { id: 629, date: '2026-12-14', title: 'Less work syncing nearby traffic', items: [
    'The server reuses unchanged seating and visibility data when sending multiplayer updates. Seat changes and vehicles coming back into view still get fresh updates.',
  ] },
  { id: 628, date: '2026-12-14', title: 'Less work on busy streets', items: [
    'Drivers narrow their search for oncoming traffic based on how far vehicles can travel. Walkers find nearby doors faster, and the city reuses memory for parking and hourly housing updates.',
  ] },
  { id: 627, date: '2026-12-13', title: 'More room through turns', items: [
    'Buses check their sides and corners as they turn past waiting traffic. Drivers coming out of fast turns also brake earlier when they might clip a stopped vehicle.',
  ] },
  { id: 626, date: '2026-12-13', title: 'Safer turns around parked cars', items: [
    'Drivers who change destinations while parking now use the aisle to leave. Drivers also check their turning path before steering around an obstruction.',
  ] },
  { id: 625, date: '2026-12-13', title: 'Keep the street clear for sweepers', items: [
    'Drivers who dodge oncoming traffic through an intersection now continue toward the next stop instead of turning back into traffic and blocking the street sweeper.',
  ] },
  { id: 624, date: '2026-12-13', title: 'Keep moving after a tight turn', items: [
    'Drivers who finish a turn while avoiding oncoming traffic now continue down their planned lane instead of doubling back and blocking the intersection.',
  ] },
  { id: 623, date: '2026-12-13', title: 'Refunds arrive before rent is due', items: [
    'When you return to town, pending Sellow refunds, sale proceeds and rent payments reach your bank before the game collects rent or checks for eviction.',
  ] },
  { id: 622, date: '2026-12-13', title: 'Check the rent before signing', items: [
    'If a home’s rent changes or the landlord relists it, Sellow asks you to review the listing again. You only pay the daily rate you confirmed.',
  ] },
  { id: 621, date: '2026-12-13', title: 'Confirm the trade you saw', items: [
    'Accept and Decline now apply only to the offer shown in your inventory. If someone replaces it before your reply arrives, you can review the new offer before deciding.',
  ] },
  { id: 620, date: '2026-12-13', title: 'Compare camera performance while driving', items: [
    'The performance monitor shows the average time of your slowest 1% of moving frames after 100 samples per view. Stops and camera switches stay out of the driving numbers. Changing graphics quality resets the comparison.',
  ] },
  { id: 619, date: '2026-12-13', title: 'Smoother ice cream van music loading', items: [
    'When your browser can’t load music in the background, the game prepares each tune in smaller batches to reduce stutters as a van approaches.',
  ] },
  { id: 618, date: '2026-12-13', title: 'Safer evasive driving', items: [
    'Drivers finish passing a stopped oncoming car before steering back. Frightened drivers slow for tight turns and pedestrians, and drivers check for cars in the path of a U-turn.',
  ] },
  { id: 617, date: '2026-12-13', title: 'Choose your apartment stash', items: [
    'If you have several apartments at one entrance, pick a unit above the stash grid in your inventory. On a controller, press LB or L1 to cycle through them.',
  ] },
  { id: 616, date: '2026-12-13', title: 'Heavy towing around stalled cars', items: [
    'A heavy wrecker can finish planning a pass when a car gets stuck leaving the curb. It waits for oncoming traffic and checks that the whole load can get through.',
  ] },
  { id: 615, date: '2026-12-13', title: 'Room to finish a turn', items: [
    'When two drivers block each other at a junction, the one at the stop line can back up a little if the road behind is clear. Drivers following leave space.',
  ] },
  { id: 614, date: '2026-12-13', title: 'Know who can move in', items: [
    'SellOw now shows whether a home has a tenant, the daily rent and whether you can move in. If rental terms change, you get your offer money back.',
    'Existing tenants keep their lease when the landlord changes. Rental ads for empty homes end when the sale closes.',
  ] },
  { id: 613, date: '2026-12-13', title: 'Busy streets in Bayhaven', items: [
    'The server does less work to find nearby traffic, check clear walking paths and choose delivery stops. The city keeps the same population limits.',
  ] },
  { id: 612, date: '2026-12-13', title: 'Buying your rented home', items: [
    'Buying the home you rent now ends your lease and keeps your belongings in place. Existing saves also clear leases on homes you already own.',
  ] },
  { id: 611, date: '2026-12-13', title: 'Ice cream van music', items: [
    'Ice cream vans now prepare their tunes in the background to reduce stutters when you first hear them.',
  ] },
  { id: 610, date: '2026-12-13', title: 'Finding your farmhouse', items: [
    'SellOw listings and home pins now point to the farmhouse. You return by the house when you rejoin.',
    'Your home stash opens at the house and stays private from the workshop and other farm buildings.',
  ] },
  { id: 609, date: '2026-12-13', title: 'Clearing the road in Bayhaven', items: [
    'Drivers facing a sweeper can steer around it and let the queue move again.',
    'Flatbeds keep working on their turn into the impound yard when planning takes several updates.',
    'Swiftbox vans pull over for sirens and continue to the same delivery address after traffic clears.',
  ] },
  { id: 608, date: '2026-12-13', title: 'Bayhaven simulation performance', items: [
    'Crowded streets use less temporary memory as pedestrians check paths, doors and hedges and vehicles check for collisions.',
  ] },
  { id: 607, date: '2026-12-13', title: 'Bayhaven traffic and walking performance', items: [
    'Drivers can continue a busy curbside parking search on the next update and check the latest traffic before pulling in.',
    'Commuters reuse route calculations and skip repeated sidewalk checks while following a clear path.',
  ] },
  { id: 606, date: '2026-12-13', title: 'Help at the right door', items: [
    'Paramedics can reach patients inside farmhouses without interrupting other ambulance calls.',
    'Pedestrians now use the correct entrance on lots with several buildings, including the prison.',
  ] },
  { id: 605, date: '2026-12-13', title: 'Handbrake feedback and clearer paths', items: [
    'Pulling the handbrake at speed in a straight line now leaves skid marks and makes the tires squeal.',
    'Lamps and planters around the central plaza now leave room for diagonal paths in rectangular town squares.',
  ] },
  { id: 604, date: '2026-12-13', title: 'More room on the main menu', items: [
    'The main menu adjusts to your screen when you have an invite or a game to continue.',
    'Long control names and update titles wrap, and the new game name gets its own line.',
    'Nearby doors draw their frames and handles together to reduce rendering work downtown.',
    'The Performance monitor shows driving frame times by camera and the last and worst camera switches.',
  ] },
  { id: 603, date: '2026-12-13', title: 'Bayhaven harbor businesses', items: [
    'Bait & Tackle, the Chowder Hut and the missing Net Loft now have space on the waterfront. Bait & Tackle is available to buy for $22,000.',
    'Harbor workplaces have business interiors, and all four buyers’ vans fit on the wharf during the morning fish market.',
  ] },
  { id: 602, date: '2026-12-13', title: 'Swiftbox ranch and speedway deliveries', items: [
    'At Silver Spur and Cottonwood Creek, park by the ranch gate and carry the box through the tack-room door.',
    'At Saltmarsh Motor Speedway, pull up on pit road outside the race office to deliver your box.',
  ] },
  { id: 601, date: '2026-12-13', title: 'Traffic standstills and semi turns', items: [
    'Drivers facing each other can ask a queued car to back up when there is room, giving one driver space to pass.',
    'A semi with a trailer loses speed in a tight turn. Slow down before turning onto a narrow street.',
  ] },
  { id: 600, date: '2026-12-13', title: 'Bayhaven server performance', items: [
    'Walkers and drivers spend less time searching nearby streets. Multiplayer updates create fewer temporary lists.',
    'Checking home storage and moving families into town take less work as the city grows.',
  ] },
  { id: 599, date: "2026-12-13", title: "Homes and business payrolls", items: [
    "Closed speedway buildings no longer appear as housing or workplaces. Existing households and businesses move to accessible buildings with ownership, leases and staff intact.",
    "Checking a building or browsing businesses no longer changes who works where.",
    "Reopening a city keeps player employees on the payroll. Vacant shop shifts recruit during play.",
  ] },
  { id: 598, date: '2026-12-13', title: 'Long-running saves and city rendering', items: [
    'New arrivals, newborns and new homes now join the same household and save tracking as the starting population. Family searches no longer scan everyone who arrived since the last restart.',
    'Family history, former residents and their IDs stay in your save.',
    'Roof and canopy details now draw in larger groups. Individual buildings still open up when you go inside.',
  ] },
  { id: 597, date: '2026-12-13', title: 'Traffic and collision performance', items: [
    'Pileups reuse the vehicle grid while cars stay in the same map cells. Nearby traffic and pedestrians take fewer checks to find.',
    'Drivers plan junctions separately from steering. Buses share a boarding list at stops, and trains check the next station without rebuilding a list.',
  ] },
  { id: 596, date: '2026-12-13', title: 'Keeping up with Bayhaven residents', items: [
    'Retired workers and former employees leave their old commute routes. Giving up a Grow site also clears it from former staff schedules.',
    'The city keeps track of new babies and children who change homes. Residents who leave town no longer return to the commuter list after a reload.',
  ] },
  { id: 595, date: '2026-12-13', title: 'Smoother city simulation', items: [
    'Residents look up building entrances faster. Changes of address and workplace replace old commute routes.',
    'The city spreads yearly birthdays, retirements and family changes across several updates. A save finishes the year before recording it.',
    'Local rooms load choir music information in the background while the city keeps moving.',
  ] },
  { id: 594, date: '2026-12-13', title: 'Bayhaven homes and staff', items: [
    'Choose Can place gear in Sellow to find a walk-in room. Check Equipment on the listing before you pay.',
    'Giving up your last room on a lot now ends its Grow payroll even if you already took everything home. Older saves release stranded staff on load.',
    'New service workers join occupied households. Camp residents resume their walk home after a scare.',
  ] },
  { id: 593, date: '2026-12-13', title: 'Weed Grow in Bayhaven', items: [
    'Open Grow on your phone and start an operation for free. Use Sellow to rent or buy a place with a walk-in room. No story progress required.',
    'Supplies marks a corner store for equipment and the night market for seeds. The market moves each night and opens from 6 PM to 6 AM.',
    'Place gear from your bag, then open Workroom near a pot. Tend the crop, harvest, dry it on a rack and pack it at a trimming table. A mixing bench lets you name a batch.',
    'Give out samples through Customers. Regulars text orders with a deadline. Hire residents for shifts or share the work and sales with your crew.',
    'Keep an eye on Rivals. Competing players can steal stock, intercept deliveries or win over customers. A police raid takes batches but leaves your equipment.',
  ] },
  { id: 592, date: '2026-12-12', title: 'Storms over Bayhaven', items: [
    'Watch for lightning over the rooftops during a thunderstorm. The farther away it strikes, the longer you’ll wait for the thunder.',
    'Swiftbox has a new model on the sidewalk. If a courier goes offline, look for the orange star and approach on foot.',
    'Dorsey Salvage is open for drop-offs out in the country.',
  ] },
  { id: 591, date: '2026-12-12', title: 'Clover Bend and the county roads', items: [
    'Head east past the suburbs and look for the gold star on the map. Clover Bend has a sheriff’s office, a diner, a corner store and cottages.',
    'Take the dirt tracks around the fields. Watch for slow Fieldhand tractors, pickups and Swiftbox delivery trucks on the country roads.',
    'Sheriff’s deputies patrol the countryside and take local calls. Swiftbox robots stay on city rounds. Cross into the country with a delivery pending and you’ll get a refund.',
  ] },
  { id: 590, date: '2026-12-12', title: 'Act 1 checkpoints and replay', items: [
    'Look for Swifty or Benny on the map and radar. Enter the marker to start. Hold E or press and hold the skip button to skip a scene. Your crew can finish watching.',
    'If a run fails after a checkpoint, return to the marker and board a replacement ride. Completed drops still count. Answer the crew call before the driver boards.',
    'Open Story on your phone to pin a retry or replay a completed mission. Checkpoints last for this session. Completed missions stay with your character.',
    'If the leader disconnects, the next crew member takes over. Everyone who finishes gets paid.',
  ] },
  { id: 589, date: '2026-12-12', title: 'Raising livestock', items: [
    'Buy a ranch at the barn’s tack counter. Walk to the first round pen across from the barn to buy calves, lambs or chicks. Feed them and muck out each round to help them grow.',
    'Choose the livestock auction’s daily bid or the packing plant’s fixed price. A hauler charges $100 per batch and takes one game hour. Collect payment outside the main entrance at your chosen buyer.',
    'Ranch hands, stable hands and vets now keep the correct profession when hired and when reopening a city.',
  ] },
  { id: 588, date: '2026-12-12', title: 'Talking with people', items: [
    'Walk up and press Interact to ask about work, family, recent events, nearby places, neighbors, jobs or rumors. Players close by can hear the answers.',
    'Open Contacts on your phone and choose Conversation log to revisit what you learned. The log is private to your character in this city.',
    'Own a firm with an opening? Offer a job to an unemployed resident. If they accept, you can call or text them for their shift details.',
  ] },
  { id: 587, date: '2026-12-12', title: 'Moving to Bayhaven', items: [
    'New families need a job and a home they can afford. Local job seekers get first consideration each day. Inspect a workplace to see how many positions are open.',
    'Talk to newcomers or inspect them to find out when they arrived. Families may leave after a long stretch without income, missed rent or persistent crime in their district.',
  ] },
  { id: 586, date: '2026-12-12', title: 'Break out of Coldwater State Prison', items: [
    'Choose Attempt breakout on your charge sheet. Turn off all nine lights in five moves to leave through the gate without paying bail.',
    'Escape adds a felony and brings at least three wanted stars for a minute. If you fail, you can try again in 60 seconds. Rejoining keeps your progress.',
  ] },
  { id: 585, date: '2026-12-12', title: 'Ranch staffing on the roadmap', items: [
    'The Roadmap now tracks a planned fix for ranch workers whose recorded profession differs from their job at the ranch.',
  ] },
  { id: 584, date: '2026-12-12', title: 'Stable your horse at the ranch', items: [
    'Ride your horse into the barn aisle, dismount and choose Stable your horse at the tack counter. Your stall number is listed there when you return.',
    'Whistle on foot to call your horse back with its tack, or pick a horse in the Cars app. Ranch horses use spare stalls from 8 PM to 6 AM.',
  ] },
  { id: 583, date: '2026-12-12', title: 'Shop at the town markets', items: [
    'Walk up to a staffed table and use the interact button to buy fruit, flowers, plant pots, bread or cheese. Food restores health from your inventory.',
    'Founders Square trades Wednesdays and Saturdays from 7 AM to 2 PM. Lantern Square trades Sundays from 8 AM to 1 PM.',
  ] },
  { id: 582, date: '2026-12-12', title: 'Snow stays through the coldest weeks', items: [
    'In Bayhaven, snow stays on lawns and fields between midwinter storms. Plows and traffic still clear the streets. Rain and warmer spring days bring the thaw.',
    'Saved games now remember the depth of snow off the roads when you return.',
  ] },
  { id: 581, date: '2026-12-12', title: 'Park snowmen, cut corn and lights in the haze', items: [
    'Snowmen now appear on park lawns as well as in front yards. They disappear when the snow melts.',
    'Cornfields show rows of cut stalks after the fall harvest. Deep snow buries them until the thaw, and fresh corn grows in spring.',
    'At dusk, distant traffic lights stay visible beyond their poles in first person and chase view. Their colors follow the intersection all the way into the haze.',
  ] },
  { id: 580, date: '2026-12-12', title: 'Roadmap progress in Bayhaven', items: [
    'The Roadmap now shows what you can already do and what remains, with links to the updates that added each part.',
    'Look in What’s new for finished features like Saltmarsh racing, snow plows, character name changes and the loading screen.',
    'Saltmarsh still has pit tuning and race classes to come. Seasonal corn is in, with cut stalks after harvest still planned.',
  ] },
  { id: 579, date: '2026-12-11', title: 'Impacts follow the car instead of snapping', items: [
    'Collision momentum now transfers across a slightly gentler 90 ms crash pulse instead of one abrupt physics tick, including heavy semi-to-car impacts. First-contact visuals follow the resulting velocity rather than inventing a positional shove, for all ground vehicles. Contact islands handle overlap recovery; trailer mass is counted separately from tractor mass.',
  ] },
  { id: 578, date: '2026-12-11', title: 'Pileups move together instead of jumping', items: [
    'When several vehicles collide at once, the server now gathers their contacts and settles the whole group in small, shared steps. Each impact still transfers its momentum once, while large overlapping cars stop making sudden independent position jumps.',
  ] },
  { id: 577, date: '2026-12-11', title: 'Better collisions with moving traffic', items: [
    'Fast collisions now predict the other vehicle\'s movement too, so oncoming cars and passing traffic meet at the correct point. Sideways shoves follow the actual impact direction instead of occasionally throwing nearly parallel cars forward or backward.',
  ] },
  { id: 576, date: '2026-12-10', title: 'High-speed impacts stay on their collision path', items: [
    'Your vehicle now predicts the first contact along its actual movement rather than jumping sideways from a deep end-frame overlap. Speculative chain movement is limited so distant cars no longer make abrupt visual leaps before their authoritative collision arrives.',
  ] },
  { id: 575, date: '2026-12-10', title: 'Steadier semis with trailer clearance', items: [
    'The attached box trailer now hides its lowered landing supports while parked trailers keep them deployed. Semi articulation stops before the trailer corners overlap the cab, and small network-heading differences no longer reset the trailer\'s momentum as it follows the fifth wheel.',
  ] },
  { id: 574, date: '2026-12-10', title: 'Motorcycles and trailers take more natural hits', items: [
    'Motorcycles, snowmobiles and tracked vehicles now share the weight-based, off-center impact response used by cars. Articulated trailers use their full box shape rather than a few approximate probes, transferring pushes into nearby traffic in the same step.',
  ] },
  { id: 573, date: '2026-12-10', title: 'The roadmap, brought up to date', items: [
    'Snow plows, the loading screen, name changes and corn fields are done, so they\'ve left the Roadmap.',
    'Snowmen are in the yards; the parks are next. The speedway, the countryside and ranching show their latest progress.',
  ] },
  { id: 572, date: '2026-12-10', title: 'Smoother first impact in car crashes', items: [
    'The first struck car now eases into its immediate collision correction over a few frames instead of visibly jumping. Follow-on vehicle momentum and authoritative collision physics remain unchanged.',
  ] },
  { id: 571, date: '2026-12-10', title: 'Faster reactions in multi-car crashes', items: [
    'When your vehicle strikes traffic, nearby cars now receive a short predicted push before the next network snapshot. The impulse follows each contact through a chain, using vehicle weight, while untouched traffic remains unaffected. New hits are drawn in the same frame as the local input.',
  ] },
  { id: 570, date: '2026-12-10', title: 'Cars stop crossing through other cars', items: [
    'Fast moving vehicles now check their full path between simulation steps, catching impacts that an end-position check could miss. Collision chains reuse the first contact direction and keep secondary vehicles separated without changing ordinary driving physics.',
  ] },
  { id: 569, date: '2026-12-10', title: 'Chain crashes keep pushing through traffic', items: [
    'Follow-on collisions now keep their original contact direction through deeper side impacts, helping the second, third and later cars stay separated instead of briefly passing through each other. Longer chains also receive extra local physics settling when a crash occurs.',
  ] },
  { id: 568, date: '2026-12-10', title: 'Heavier hits and more natural crash spins', items: [
    'Side-impact chains follow the first contact across a moving car instead of letting a hard shove appear to pass through the next vehicle. Bigger vehicles resist collision pushes more, while off-center hits near the front or rear generate a spin based on the impact point and vehicle size.',
  ] },
  { id: 567, date: '2026-12-10', title: 'More reliable collisions from every direction', items: [
    'Side-on, angled and chain-reaction crashes now carry visible pushes through nearby vehicles. Pedestrians are checked after cars finish moving in a chain, with immediate visual clearance when a struck car moves into someone on foot.',
  ] },
  { id: 566, date: '2026-12-10', title: 'More solid chain collisions between cars', items: [
    'When one car is knocked into another, the collision carries through the line of traffic in the same simulation step. Nearby cars also show that follow-on push immediately rather than briefly overlapping while network updates catch up.',
  ] },
  { id: 565, date: '2026-12-10', title: 'A steadier compass and facing minimap', items: [
    'The compass reuses its fades and skips identical redraws. The minimap now follows the direction you or your vehicle faces rather than the direction you walk, with the same smooth turning and north-up options.',
  ] },
  { id: 564, date: '2026-12-10', title: 'Property photos show the right place', items: [
    'Sellow now uses a property’s actual plot to take its listing photo, including businesses whose map waypoint is down the street. Photos can finish loading without losing their detailed ground.',
  ] },
  { id: 563, date: '2026-12-10', title: 'Less work for off-screen people and traffic', items: [
    'In top-down view, the game skips updating the hidden parts of people, vehicles and delivery robots outside the camera. They come back normally when you move or switch views.',
  ] },
  { id: 562, date: '2026-12-10', title: 'Less work drawing street props', items: [
    'The game checks fewer empty map tiles when drawing street furniture and traffic lights. They still appear at the same distances, with their usual colors, shadows and knock-down behavior.',
  ] },
  { id: 561, date: '2026-12-10', title: 'Finding nearby rooms in Bayhaven', items: [
    'As you walk around Bayhaven, the game now checks nearby rooms instead of searching the whole city. The camera and roof cutaways still change at the same spots.',
  ] },
  { id: 560, date: '2026-12-10', title: 'Less work inside hidden rooms', items: [
    'The game now skips updating the positions of walls, furniture and fixtures in ground-floor rooms you can’t see. Rooms still come into view at the same distance.',
  ] },
  { id: 559, date: '2026-12-10', title: 'Less work for doors out of sight', items: [
    'As you explore Bayhaven, the game skips updating the hinges, panels and handles of doors too far away to see. Doors still open, close and rattle as before.',
  ] },
  { id: 558, date: '2026-12-10', title: 'Holiday lights in Bayhaven', items: [
    'As you drive through decorated streets or turn the camera, the game now updates groups of holiday lights together. This takes less work without changing how far you can see the lights or how they twinkle.',
  ] },
  { id: 557, date: '2026-12-10', title: 'Seasonal growing corn, wheat and sunflower fields', items: [
    'Bayhaven farmland fields now grow full 3D Corn, Wheat, and Sunflowers in parallel rows that ripple in the wind and storms across the seasons: tender green sprouts in spring, tall lush emerald corn, bristling green wheat, and radiant blooming sunflower fields in summer, golden-tan corn and honey-straw harvest wheat in autumn, and empty freshly plowed dark soil furrows ready for winter snow.',
    'Wild open-country hedgerow bushes are now smooth-shaded.',
  ] },
  { id: 556, date: '2026-12-10', title: 'Four-season yard hedges, coastal shrubs and country brush', items: [
    'Suburban yard hedges now have organically rounded, undulating boxwood foliage that shifts through spring shoots, summer dapple, autumn bronzing, and frosted snow-capped winter — while still rocking on foot and flattening into woody stubble with seasonally colored leaf bursts when cars smash through.',
    'Suburban house fronts, parks, and town squares now feature seasonal coastal landscaping: sculpted boxwoods, Cape Cod hydrangeas blooming in coastal blues, pinks, lavender and cream, spring-flushing azaleas, and arching ornamental grasses that turn golden-wheat in autumn and winter.',
    'Bayhaven farmland roadsides and field borders now feature layered four-season wild hedgerow brush.',
  ] },
  { id: 555, date: '2026-12-09', title: 'Four-season Temperate Atlantic trees', items: [
    'Bayhaven now features ten distinct Mid-Atlantic and New England tree species — sugar maples, London planes, arching American elms, gnarled coastal oaks, columnar hornbeams, clump paper birches, flowering cherries, coastal pines, blue spruces, and weeping willows in inland parks (never on saltwater waterfronts).',
    'Trees now transform across all four seasons: swelling March buds, full pink-and-blush April cherry blossoms with drifting petals, lush sunlit summer canopies that sway gently in wind and storms, fiery New England autumn colors with golden fallen leaf carpets and tumbling leaves, and bare winter trees with continuous trunks, curved branches, and silvery frosted twigs beside snow-capped evergreens.',
  ] },
  { id: 554, date: '2026-12-09', title: 'Coastal parks and waterfront fittings', items: [
    'Bayhaven parks and plazas now feature coastal-teal curved cast-iron benches with warm cedar slats, heritage lantern lamps with brass finials, minimalist limestone planters, and three styles of pet waste stations near park entrances.',
    'Park trails now carry flared coastal-teal trash baskets paired with blue recycling bins at junctions and entrances, while downtown plazas get matching square teal-and-wood trash and recycling pairs.',
    'Waterfront promenades and docks now have coastal-teal compass-medallion railings, horned mooring bollards wrapped in rope, and round banded harbor timber pilings.',
  ] },
  { id: 553, date: '2026-12-09', title: 'Bayhaven character saves and tow trucks', items: [
    'Bringing in a character from before accounts? Your host now needs to approve the import. This browser keeps a backup while you wait, so keep your site data until the character appears on your account.',
    'If the server stops during Start Over, your progress and property now reset together or both stay as they were.',
    'Heavy wreckers have more room to turn with a load and can steer around parked cars. Empty tow trucks can turn back when a blocked intersection cuts off the way home.',
    'Calling a horse from a stored trailer now tries more places to bring out the horse you picked.',
    'Bayhaven does less work when families move, change jobs or grow older. Saving a busy city also spreads more of the work across updates.',
  ] },
  { id: 552, date: '2026-12-09', title: 'Third-person phone steering is a stick again', items: [
    'The steering wheel is gone. Driving in third person, slide your right thumb left or right to steer, and pull it down for the handbrake.',
  ] },
  { id: 550, date: '2026-12-09', title: 'Two-thumb driving in third person on a phone', items: [
    'Driving in third person, your left thumb is gas and brake: push up to go, pull down to brake and then back up.',
    'Your right thumb steers: slide it left or right. Pull it down for the handbrake.',
    'First person and top-down driving are unchanged.',
  ] },
  { id: 549, date: '2026-12-09', title: 'Calmer phone driving in first person and third person', items: [
    'Behind the car, your left thumb works like a steering stick: push up for gas, pull down to brake and then back up.',
    'Small thumb slips barely turn the wheel now. Push all the way over for a hard turn.',
    'Steering eases off at speed. Top-down driving is unchanged.',
  ] },
  { id: 548, date: '2026-12-09', title: 'Playing on a phone in first person and third person', items: [
    'Drag your right thumb across the screen to look around, the way you would with a mouse. It no longer fires.',
    'A fire button shows on the right. Tap it for one shot, hold it to keep firing, and drag it to keep looking while you shoot.',
    'Driving in third person or first person, your left thumb works from the camera: push up to drive ahead, left or right to turn, and pull back to brake and then reverse.',
    'A camera button in the top row switches between top-down, first person and third person, like the \\ key.',
    'The crosshair shows on a phone in first person and third person.',
  ] },
  { id: 547, date: '2026-12-09', title: 'Lighter saves', items: [
    'Games save less often when little has changed, and each save is about a third smaller, so busy servers stay smoother.',
    'Buying, selling and goods from a deleted game are still saved right away.',
  ] },
  { id: 546, date: '2026-12-09', title: 'Steadier servers', items: [
    'Deleting a saved game no longer makes everyone else on the server stutter for a moment.',
    'Joining right after an update always picks up your character exactly as you left it on the server before.',
    'Money refunded from a deleted game is in your bank the moment you join, even if the server goes down before the next save.',
    'Starting over, renaming or deleting a character right after an update can no longer be undone by the server before it.',
    'Game codes from games that were never saved are freed for new games.',
  ] },
  { id: 545, date: '2026-12-09', title: 'Graphics quality stays put', items: [
    'Graphics quality is now High, Medium or Low, and it stays where you put it: the game no longer lowers it by itself.',
    'If you were on Auto, you start on High. Choose Medium or Low in Settings, Graphics if your computer runs slow.',
  ] },
  { id: 544, date: '2026-12-09', title: 'Multiplayer movement and vehicle contacts', items: [
    'Nearby cars use the same position on screen and in collision prediction. Steering corrections now remember where traffic was for each input.',
    'Players on foot and in vehicles catch up gradually after delayed updates. The room sends updates more often while recovering from a stall.',
    'Housing changes and population updates do less work at once, and busy rooms can reuse catalog information from the lobby.',
  ] },
  { id: 543, date: '2026-12-09', title: 'Joining a busy game', items: [
    'When someone joins, the server looks up the station list in the background so it can keep receiving steering inputs and sending updates.',
  ] },
  { id: 542, date: '2026-12-09', title: 'Driving through multiplayer stalls', items: [
    'The server keeps up to four seconds of steering during a slowdown so your car can stay on course as the room catches up.',
    'Rooms use less memory for buildings and collisions. The performance panel shows how far the room is behind and any discarded controls.',
  ] },
  { id: 541, date: '2026-12-09', title: 'Smoother multiplayer saves', items: [
    'Busy cities spread save work across ticks. When the server falls behind, it can skip sending outdated views of the street.',
    'When you leave a hosted game, your character and the world save together before you rejoin.',
    'The performance panel shows socket ping, queued data and how long the server spends sending updates.',
  ] },
  { id: 540, date: '2026-12-08', title: 'Less work on busy server ticks', items: [
    'Parking and tow trucks can plan difficult turns over several ticks. Multiplayer rooms also spread resident updates and character refreshes across ticks.',
    'Small messages such as ping replies skip compression. The performance panel shows how long messages waited for the room to process them.',
  ] },
  { id: 539, date: '2026-12-08', title: 'Driving through server hitches', items: [
    'When the server briefly falls behind, it keeps up to a second of steering and movement in order to reduce sudden jumps backward.',
    'Reduced temporary memory use in busy traffic. The performance panel now shows the longest server garbage collection and timer gap in the last minute.',
  ] },
  { id: 538, date: '2026-12-08', title: 'Smoother multiplayer traffic', items: [
    'Busy games can handle your inputs between catch-up ticks. Nearby traffic and pedestrians fill in over several ticks when players are spread across town.',
    'Reduced the work the server does at once when saving a city.',
  ] },
  { id: 537, date: '2026-12-08', title: 'Smoother games while they save', items: [
    'Fixed a stall every time a game saved (about every half minute): everyone\'s ping jumped and players were pulled back a few feet. Saving is spread out over many moments again.',
  ] },
  { id: 536, date: '2026-12-08', title: 'Accounts: your characters are kept on the server', items: [
    'Your characters, with their cash, cars, gear and record, are now kept on the server in an account. There is no sign-up: this browser makes one the first time you visit.',
    'Characters you already had in this browser come across as they are. If another player got to a name first, pick a new one for that character in Characters.',
    'Names are now one of a kind: no two characters can share one.',
    'Save your account: when it\'s made, you\'re shown a login and a recovery code once. Save them in your password manager. They get your characters back on another browser.',
    'Main menu → Account shows your login, makes a new recovery code (the old one stops working), and gets an account back. Nobody can reset a lost code, so keep it safe.',
    'Games are kept in a database now, so every world starts fresh with this update.',
    'Games shows what you own in each of your games (places, homes, businesses, cars and things you bought) under "Yours here" on its card.',
  ] },
  { id: 535, date: '2026-12-08', title: 'Bayhaven Transit bus shelters, payphones, ATMs & alley dumpsters', items: [
    'Replaced random street shelters with Bayhaven Transit coastal-teal steel-and-glass bus shelters at every busy feeder bus stop (complete with backlit route map & schedule cabinets, overhead lighting, cedar benches, and top-down roof branding) plus wooden transit benches at rural stops, and fixed bus stop sign mounting clamps.',
    'Upgraded curbside gang payphone kiosks with brushed-aluminum frames, tinted glazed privacy wings, backlit PHONE canopy signage, stainless keypad faceplates, yellow phone directories, and sculpted handsets.',
    'Rebuilt wall-mounted sidewalk ATMs as flush Bayhaven Trust 24HR enclosures with overhanging privacy hoods, glowing screens, angled PIN pads, green card-reader bezels, and illuminated ATM canopies.',
    'Replaced box alley dumpsters with wheeled commercial front-load steel dumpsters featuring split ribbed flip-lids, forklift pockets, Bayhaven Waste caution decals, and zone-weighted rusty overflowing variants.',
  ] },
  { id: 534, date: '2026-12-08', title: 'Dear Santa', items: [
    'Holiday FM: "Dear Santa" by The Moon Five, also on Funk in the Trunk. It plays only in December.',
  ] },
  { id: 533, date: '2026-12-08', title: 'Maritime mailboxes, city newsstands, hydrants & alley bins', items: [
    'Rebuilt street mailboxes in classic arched USPS blue with tall corner legs, recessed drop hoppers, and Bayhaven Maritime Clipper (1864 heritage seal) side and front decals.',
    'Replaced corner newspaper cubes with three floor-standing city kiosk silhouettes (coin-op turret, chunky FREE box, and pedestal stand) featuring six local Bayhaven publications.',
    'Upgraded fire hydrants with bolted flanges, pentagon nuts, and chained lugged nozzle caps.',
    'Reworked hooded sidewalk trash cans with visible interior trash and zone-weighted overflowing weathered variants, plus vertical-fluted galvanized alley cans (clean & overflowing askew-lid) and modern wheeled plastic alley roll-carts.',
  ] },
  { id: 532, date: '2026-12-08', title: 'Two more Christmas songs', items: [
    'Holiday FM: "Christmas With The Devil" by Black Sermon, also on 97.1 The Eagle, and "Credit Card Christmas" by Lil Leased, also on 101.5 Radio Bayhaven. Both play only in December.',
  ] },
  { id: 531, date: '2026-12-08', title: 'Grand downtown holiday light bridges & candy-cane poles', items: [
    'Upgraded December over-street holiday bridges to six full-span illuminated truss designs: warm-gold icicle curtains, ice-blue & violet starburst arches, Santa & golden jingle bells, emerald leaping reindeer & baubles, snowman & crimson velvet ribbon, and star-curtain cascades.',
    'Anchored every over-street light bridge cleanly into flanking building walls—or onto tall red-and-white striped candy-cane holiday support poles wherever a curb is open—eliminating floating light cables.',
    'Cantilevered all street-lamp and traffic-light holiday motifs cleanly to the side of each pole on twin steel mounting brackets so decorations never clip through the pole shaft.',
  ] },
  { id: 530, date: '2026-12-08', title: 'Combat, co-op and rescue fixes', items: [
    'Restocked throwables come straight to hand. Brief input stalls preserve crouch and held throws, and a lit grenade still runs down its fuse.',
    'Friendly fire protection now covers crash injuries, melee reactions and blast knockdown. Vehicle contacts, wreck blasts, flame and rescues respect height and cover.',
    'Rocket pods aim down toward open ground again. Top-down firing honors your Aim binding, burning damage keeps its source, and officers react to a visible weapon pointed their way.',
    'Dallas 1930 can start with its period vehicle roster.',
    'Fullscreen is under Settings → Graphics. Tap Esc to use the menu in supported browsers, or hold Esc to exit. Aim assist is under Controls and defaults to controller and touch.',
    'Chase aim now tilts freely indoors. Hand-thrown grenades, Molotovs, dynamite and lamp oil have 50% more maximum throwing range.',
  ] },
  { id: 529, date: '2026-12-08', title: 'Safer browser controls, working lab audio and bounded hit history', items: [
    'Crouch now toggles by default: tap and release Ctrl, then move. Hold crouch remains available in Accessibility. Outside keyboard capture, a free non-modifier fallback is shown so you need not hold browser shortcut keys.',
    'Protected fullscreen requests browser keyboard capture from a visible button or pause-menu action. Escape stays an exit; menus, typing and lost focus release capture. Unsupported or denied requests never claim protection.',
    'The combat lab returns valid empty music listings. Missing optional music can no longer repeatedly interrupt ordinary unmuted rendering.',
    'On-foot hitscan can test recently rendered target poses from server-issued snapshots, within a 250 ms bound. Invalid or stale stamps use current collision. Current cover, ammunition and damage rules still apply; vehicles, melee and projectiles are not rewound.',
    'New tests exercise browser keyboard capture, rendered lab play, historical pose isolation and delayed input. Update client and server together; no save wipe is needed.',
  ] },
  { id: 528, date: '2026-12-08', title: 'Deliberate shelter and smarter cover fighting', items: [
    'Hold C near a wall or vehicle to shelter; hold Aim to peek and release Aim to tuck back. Ctrl still crouches, and left click still attacks. There is no forced wall snap.',
    'Low cover lowers you while sheltered. Ctrl and low ceilings keep you crouched when needed. A cover cue distinguishes sheltering, peeking and a blocked aim; actual geometry still decides protection.',
    'Sheltering without Aim prevents blind firing, ammunition loss and predicted recoil. Sprint, jump, turning away or moving clear disengages the deliberate cover intent.',
    'NPC shooters choose reachable cover that screens their head and body, reserve separate firing spaces, crouch during reloads and retreat after recent hits. Flanking, moving cars and fire can invalidate their shelter.',
    'The isolated combat lab has an optional --tactics drill with two opponents using real attack, reload and movement code. No saved characters are loaded.',
    'Client and server must update together. No save wipe is required.',
  ] },
  { id: 527, date: '2026-12-08', title: 'Ctrl crouch and more dependable close combat', items: [
    'Left or Right Ctrl crouches; Ctrl no longer fires by default. Left click attacks. Old Ctrl-fire/C-crouch layouts migrate without resetting unrelated custom bindings.',
    'Thrown previews and the server share a crouch-aware release point and flight through walls, ceilings, roofs and cars. The fuse follows the accepted server cook.',
    'Launchers aim up and down in first-person and chase views. Fast straight projectiles sweep their full path, and their previews show the nominal impact. Rockets now expire at their configured range.',
    'Melee and stomps respect stance height, walls and vehicle bodywork. Replacing the held weapon or entering a vehicle cancels the swing.',
    'Projectile blasts and molotov fires respect elevation and cover. Elevated effects appear at their actual height. The local combat lab now supplies melee, throwables and launchers.',
    'Client and server must update together. No save wipe is required.',
  ] },
  { id: 526, date: '2026-12-08', title: 'Hit confirmation refresh', items: [
    'Headshot, armor and elimination labels now restart cleanly when the next hit arrives, including after a confirmed elimination.',
  ] },
  { id: 525, date: '2026-12-08', title: 'Deliberate weapon handling and confirmed combat feedback', items: [
    'Reloads belong to the gun being loaded. Rounds transfer once at the load point; switching or entering a vehicle cancels the action without moving ammunition into another gun.',
    'A fresh trigger press can cancel an early reload when rounds remain. After loading, finish chambering before firing. A shared action display shows readying, reloading and chambering.',
    'Hits, armor breaks, downs and eliminations now use server-confirmed events. Shotgun pellets produce one firing sound and one strongest confirmation per attack, not a burst of duplicate feedback.',
    'Pistols, rifles and pump shotguns have individual draw times, hit-region tuning and range falloff. The pump shotgun has a tighter close-range pattern. These are initial balance settings for playtesting.',
    'Accessibility offers reduced or disabled damage flashes. The combat lab now has resetting 100-health targets, an armored lane and live damage/timing counters.',
    'Client and server must update together. No save wipe is required.',
  ] },
  { id: 524, date: '2026-12-08', title: 'Shared cover, smoother crouch and top-view precision', items: [
    'Firearm bullets now use height-aware collision in every view, including NPC and vehicle guns. Crouching behind cover no longer depends on the attacker\'s camera.',
    'Top-down fire aims at center mass. Hold V for head height or B for legs; real impacts, recoil and cover still decide the hit. A labeled marker previews the nominal impact while aiming.',
    'Crouch and cover lean blend through a shared body pose. Peeking exposes the matching hit regions, and low ceilings prevent standing through them.',
    'Accessibility now offers toggle crouch. Crouch and precision actions are rebindable; existing controller buttons are preserved.',
    'A separate local combat lab provides repeatable targets, cover and hit-volume debugging without loading saved characters. Client and server must update together; no save wipe is required.',
  ] },
  { id: 523, date: '2026-12-08', title: 'Crouch, precision hits and more dependable cover', items: [
    'Hold C on foot to crouch. Your movement, camera, gun height and visible stance change together. Crouch can be rebound in Controls, including to a controller button.',
    'First-person and chase-view gunfire distinguishes head, torso and limb hits. Headshots deal more damage and have a distinct hit marker; limb hits deal less. Top-down shots retain normal body damage.',
    'Long gun barrels no longer start bullets on the far side of a wall or vehicle. Directed flame damage also respects walls and intervening vehicles.',
    'Gun hit feedback uses the actual victim and damage confirmed by the server, rather than guessing from the nearest person. Protected players do not produce a false hit marker.',
    'Clients and servers must update together. No world wipe or character reset is required.',
  ] },
  { id: 522, date: '2026-12-08', title: 'New Bayhaven signage, lighting & holiday streets', items: [
    'Rebuilt Gas & Go stations with dark basalt and crimson-amber canopies, illuminated corner price pylons, multi-grade fuel pumps, and a twin-spire storefront entrance.',
    'Upgraded For Sale signs to colonial wooden hanging-arm posts and added illuminated Bayhaven L elevated station entrance marquees.',
    'Named Bayhaven\'s streets with backlit mast-arm street-name lightboxes, stacked corner signposts, matched 25/35/45 MPH speed limits, crosswalk signs, and full school zones with live flashing amber beacons during weekday drop-off and pick-up hours.',
    'Upgraded traffic lights with tapered bolted mast poles, modular signal heads, readable pedestrian push-button plaques, and live Walk / flashing countdown crosswalk displays, alongside smoother cobra-head street lamps and gooseneck alley wall lamps.',
    'In December, downtown and busy shopping streets now light up with avenue-themed street-lamp holiday motifs, traffic-light mast garlands, and overhead street-bridging Christmas light canopies.',
  ] },
  { id: 521, date: '2026-12-08', title: 'A familiar world when you return', items: [
    'The splash artwork remembers the season of the last game you joined, instead of switching back to the real-world month.',
    'The title scene uses that world\'s universe, city seed, calendar and last observed time of day, including custom month lengths.',
    'Changes during play are remembered when you leave, refresh or disconnect. Failed joins and browsing New game do not replace the remembered world.',
    'This is a browser-side visual bookmark, not a world save. New games and server calendars keep their own settings.',
  ] },
  { id: 520, date: '2026-12-08', title: 'Your game keeps its calendar', items: [
    'World updates and city rebuilds keep the saved date, time of day and month length instead of jumping to the real-world month.',
    'A compatible backup can recover a game even when its primary save belongs to an older layout. Recovery tells you when an earlier checkpoint was used.',
    'Continue refuses to replace a missing or unreadable saved game. Check the original server and save folder, or restore a backup before trying again.',
    'Recovery preserves the original save files outside the rotating backup. New games still start in the month you choose.',
    'No world wipe is required. Dates already overwritten by an older build need a surviving backup to recover.',
  ] },
  { id: 519, date: '2026-12-07', title: 'Straighter, sharper street signs', items: [
    'NO PARKING / TOW-AWAY ZONE and STOP signs now mount straight on their posts instead of tilting backward, with solid aluminum backs and rear brackets so text never shows mirrored from behind.',
    'Upgraded road signs with galvanized U-channel posts, base sleeves, and higher-resolution Bayhaven DOT lettering.',
    'Bus stops now have matching double-sided Bayhaven Transit signs instead of plain colored boxes.',
  ] },
  { id: 518, date: '2026-12-07', title: 'Fairer multiplayer and safer purchases', items: [
    'Sending extra or repeated controls no longer speeds up movement or weapon timers. Short network delays still have time to catch up.',
    'Bought equipment inside found bags is kept when a game is deleted or its world resets.',
    'Outstanding full-bail refunds are returned when a game is deleted or reset, without paying the same refund twice.',
    'Trading a duplicate gun now checks space for every attachment before taking money or moving equipment. A full inventory leaves the trade unchanged.',
    'Insurance keeps every valid replacement claim, including more than 20 outstanding claims. Paid replacements wait safely when your garage is full.',
    'No world wipe or new character is required. These fixes prevent future losses; they cannot restore items or claims already discarded by an older version.',
  ] },
  { id: 517, date: '2026-12-07', title: 'Cleaner passing at the speedway', items: [
    'Computer racers choose passing lanes from their actual position on the course instead of repeatedly moving their target toward the wall.',
    'Drivers check for cars alongside and slow down behind blocked traffic until they have room to pass.',
    'Race damage, lap counting, prizes and best-lap records keep their existing rules.',
  ] },
  { id: 516, date: '2026-12-07', title: 'Stability patch: safer sessions and saves', items: [
    'Fixed network-message and radio-file errors that could shut down the server and interrupt everyone.',
    'Severely backed-up connections disconnect instead of silently missing updates and showing an out-of-sync world. Rejoin the game to continue.',
    'Busy hosts limit how many games can open at once. You may be asked to try again later; games already running still accept players when they have room.',
    'Older character imports can retry after a temporary browser storage failure instead of being marked complete too early.',
    'Horse equipment and grooming kits are now included in browser character saves and follow your character between games.',
    'Requests for game files are restricted to the game assets folder, protecting other files on the host.',
    'No world wipe or new character is needed. Combat, driving and progression rules are unchanged.',
    'The latest patch notes now appear in What\'s new and the title screen news, including updates added after the older changelog was archived.',
  ] },
  { id: 515, date: '2026-12-07', title: 'Safer connections and more reliable character saves', items: [
    'A broken connection no longer takes down other games. Severely backed-up connections disconnect instead of silently losing updates.',
    'Busy servers limit how many games can start at once, while players can still join games that are already running.',
    'Older character imports can retry after a storage failure. Horse equipment and grooming kits stay with your character between games.',
  ] },
  ...HISTORY,
];

/** Build the displayed news from every entry, not just the archived history. Keep pinned updates first. */
export const NEWS: ChangeEntry[] = [...CHANGELOG.filter((e) => e.pinned), ...CHANGELOG.filter((e) => !e.pinned)];
