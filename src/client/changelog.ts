// What changed, newest first: the front end lists every update; What's new badges the ones not yet seen after an
// update reloads the game (front/screens/whatsNew.ts). Every push that changes the game adds one entry at
// the top, with the next id: a short title and a few plain lines a player would care about.
// `pinned`: kept at the top of What's new and on the front page's news, however many come after it.
export interface ChangeEntry { id: number; date: string; title: string; items: string[]; pinned?: boolean }

export const CHANGELOG: ChangeEntry[] = [
  { id: 508, date: '2026-12-07', title: 'Easter egg names on the roadmap', items: [
    'Find Easter egg names under You and your phone on the Roadmap.',
  ] },
  { id: 507, date: '2026-12-06', title: 'Room calendars, driving displays and nearby pedestrians', items: [
    'New games follow actual month lengths, including leap years. Hosts can choose shorter months when creating a game or in the Online menu. The HUD shows the full in-game date and time.',
    'Choose U.S. customary or metric measurements in HUD settings. Vehicle mirrors start with reflections off. You can enable them in Graphics.',
    'Nearby pedestrians stay in the city while someone is around, including when another player drives away.',
  ] },
  { id: 506, date: '2026-12-06', title: 'New names and a clearer way into the city', items: [
    'Use Characters → Edit character to change your name and keep your money, cars and progress. Your character remembers the change across games.',
    'Creating, joining or reopening a game now shows its status until your first view of the city is ready.',
  ] },
  { id: 505, date: '2026-12-06', title: 'Door mirrors and room for hats', items: [
    'Both door mirrors now have matching housings and glass. Front and rear seats fit under the roof and sloping windows, including when a tall driver or passenger wears a hat.',
    'The Haymaker has a longer crew cab for its back-seat passengers. Pickup bed riders keep their places.',
  ] },
  { id: 504, date: '2026-12-06', title: '3v3 hockey on the roadmap', items: [
    'Find three-on-three ice hockey under Game modes on the Roadmap.',
  ] },
  { id: 503, date: '2026-12-06', title: 'A smoother opening over the live city', items: [
    'The title screen fades up from black as the city warms up. The camera flies over Bayhaven with live snow, water and lighting. Streets have their detail back, and the skyline uses the same resolution as the game on Low, Medium and High.',
    'Vehicles and room furnishings now load when you join a game, giving the opening shot more time to draw.',
  ] },
  { id: 502, date: '2026-12-06', title: 'Better-fitting clothes and smoother title navigation', items: [
    'Tank tops have shoulder straps, and jacket fronts, zippers, ties and necklaces follow your build. Cuffs, watches and shoes sit in their own layers in the preview and on the street.',
    'Chest rigs and backpacks fit against the clothes you wear. Long hair and beards follow your head when you turn in the preview.',
    'When the skyline slows down the title menu, the camera pans across a fresh view of the city at each cut.',
  ] },
  { id: 501, date: '2026-12-06', title: 'Motorcycles clear the travel lanes', items: [
    'Motorcycles and winter rides that finish an offscreen trip use a free parking space, including on long streets beside alleys. Returning to the block or reopening a game keeps the lane clear.',
  ] },
  { id: 500, date: '2026-12-06', title: 'Steadier streets and a lighter title screen', items: [
    'Waterfront asphalt and other streets stay steady as you drive. Detailed pavement replaces the distant road surface as you approach.',
    'The title controls load before the city renderer. The animated skyline follows your graphics setting, and the skyline and character preview run at up to 30 frames per second.',
  ] },
  { id: 499, date: '2026-12-06', title: 'Streets stay visible down the block', items: [
    'Bayhaven’s roads, sidewalks, parking lots and riverfront stay painted all the way into the distance, including when you turn or switch cameras.',
    'Crosswalks and lane lines stay above the road ahead. Finer pavement detail blends in as you approach.',
  ] },
  { id: 498, date: '2026-12-06', title: 'A clearer view from the road', items: [
    'Car windows catch light smoothly, and the seats inside your car keep their color in chase view.',
    'Water follows the beach around the sand, and double yellow lines continue across straight sections of road.',
    'Distant park benches keep a simple silhouette. Road grit and chain-link fences shimmer less, and pedestrians on open sidewalks are visible from farther away.',
  ] },
  { id: 497, date: '2026-12-06', title: 'Christmas lights that hang from the buildings', items: [
    'Holiday strings follow trailer eaves and stepped storefront roofs. Across shopping streets, the bulbs sag along a wire attached to a wall at each end.',
    'Night drives draw fewer offscreen holiday bulbs in every camera view while keeping distant lights visible.',
  ] },
  { id: 496, date: '2026-12-06', title: 'Lighter park benches', items: [
    'Park and plaza benches keep their wooden slats and iron arms as you drive past. Farther down the street, simpler benches and shadows take less work to draw on every graphics setting.',
  ] },
  { id: 495, date: '2026-12-06', title: 'Lighter distant pedestrians', items: [
    'First-person and chase views now draw each distant pedestrian in fewer pieces while keeping their outfit, stride and gestures.',
    'Fixed a startup rendering error that could appear while the game prepared shaders for driving.',
  ] },
  { id: 494, date: '2026-12-06', title: 'Reading the next intersection', items: [
    'In first person and chase, you can read the color of traffic signals farther down the road and pick out distant streetlamps on clear nights. Poles and buildings now fade into the night horizon as fog thickens.',
  ] },
  { id: 493, date: '2026-12-06', title: 'Lights ahead in fog and snow', items: [
    'In first person and chase, the glow from streetlamps and Christmas lights now carries farther through fog and snowfall, so you can see the next lights along the road as you drive.',
  ] },
  { id: 492, date: '2026-12-06', title: 'Lighter distant traffic', items: [
    'Distant traffic cars draw their wheels together with the body on Low, Medium and High. Nearby cars and the vehicle you ride in keep their detailed turning wheels.',
  ] },
  { id: 491, date: '2026-12-06', title: 'Lighter snowmen on winter drives', items: [
    'Distant yard snowmen now use simpler models on Low, Medium and High. Drive closer to see their coal faces, hat bands and forked twigs in full detail.',
  ] },
  { id: 490, date: '2026-12-06', title: 'Safer transfers when a game is deleted', items: [
    'Your property refund, stored cars and bought items can now be recovered if the server stops while moving them to your next game. Retrying a deletion pays each refund once.',
    'If the latest room save is damaged, the server checks the backup. If a final save fails, the room stays available for another save attempt.',
  ] },
  { id: 489, date: '2026-12-06', title: 'Lighter rooftops and shop canopies', items: [
    'Driving through town, distant roof equipment and shop awnings now use simpler shapes. Their small fittings and canvas stripes come into view as you approach.',
  ] },
  { id: 488, date: '2026-12-06', title: 'A snowy menu city', items: [
    'In the snowy months the city behind the menus lies under fresh, clean snow, streets and all, with a light snow falling.',
  ] },
  { id: 487, date: '2026-12-06', title: 'The menu button just opens the menu', items: [
    'The menu button opens the pause menu on the first press in every view, on foot or driving.',
    'The "Click to look around" note is gone. Resume hands the mouse straight back; if the browser holds onto it for a moment, your next click in the game takes it back.',
  ] },
  { id: 486, date: '2026-12-06', title: 'Snowmen, and brighter Christmas lights', items: [
    'Snowmen stand in front yards all over town while snow lies on the ground, and melt away with the thaw. A few yards keep a lit tree instead.',
    'The Christmas lights are more colorful: most strings are now red, green, blue, amber, purple and pink, with some warm white and icy blue among them.',
    'Linda from 103.3 has a laser projector on her lawn in December, throwing red and green dots all over her house, just like she sings about.',
  ] },
  { id: 485, date: '2026-12-06', title: 'The menu city follows the month', items: [
    'The city behind the menus shows the month it is now, the month a new game starts in: the season\'s trees and lawns, snow lying in the snowy months, and in December the holiday lights and trees.',
  ] },
  { id: 484, date: '2026-12-06', title: 'More Christmas lights', items: [
    'In December most homes in the suburbs and out in the country put their lights up now, and more of them go all out: lights up the gables, a string over the porch and a lit tree in the yard.',
    'Strings of lights hang across the shopping streets, the parks have lit trees, and lit trees stand at the corners of the town squares around the big tree.',
  ] },
  { id: 483, date: '2026-12-06', title: 'Days per month', items: [
    'When you start a new game, choose how many days a month lasts: 7 (as before), 14 or 30.',
    'The seasons, the weather and the holiday months go by at that pace, and everyone in the game sees the same date.',
    'Rent, jail time and other things counted in days don\'t change. Games you already have keep 7-day months.',
    'The clock on screen shows just the month and the time of day, like "December, 9:30 AM". Your phone still shows the full date.',
  ] },
  { id: 482, date: '2026-12-06', title: 'The state prison on the map', items: [
    'Coldwater State Prison has its own pin and its own State prison row in the map legend, so you can tell it from the county jail and show or hide each one.',
    'The livestock auction and the packing plant out in the country now have pins and legend rows under Work.',
  ] },
  { id: 481, date: '2026-12-06', title: 'Racing at Saltmarsh', items: [
    'Start a race at the speedway\'s race office, in the base of the control tower. Pick the course, 3, 5 or 10 laps, and up to 8 cars. Everyone in the game hears about it and has a minute to come and enter.',
    'Race the car you drove in, or the speedway lends you one: a Brute on the oval, a Spyder on the Infield Course, an Arrow GT on the Grand Prix Course. Computer drivers fill out the field.',
    'A countdown on the grid, then the green. A race panel shows your place, your lap and lap times, and the running order. The pylon shows it too. Cutting the course doesn\'t count a lap.',
    'The top three win prize money, more for longer races. Each course\'s five fastest laps by players go up on the board at the race office.',
  ] },
  { id: 480, date: '2026-12-06', title: 'Reopened games start in this month', items: [
    'A game that starts over when you go back into it, after an update reset its world, now starts on the 1st of this month instead of October 1.',
  ] },
  { id: 479, date: '2026-12-06', title: 'Real window tint', items: [
    'Every vehicle\'s windows now have the same tint whether anyone\'s inside or not. Parked cars no longer have black mirror glass.',
    'Windshields are clear, with a darker sun strip across the top. From outside you can see the driver, the wheel and the dash.',
    'Front side windows have a light tint. SUVs, vans and limos have dark privacy glass in the back; everyday cars stay light all round.',
    'Up close you can see the seats inside any car, empty or not. The speedboat\'s windshield is see-through now too.',
  ] },
  { id: 478, date: '2026-12-06', title: 'Saltmarsh Motor Speedway', items: [
    'Out in the farmland east of town, Saltmarsh Motor Speedway is open: a mile-long oval with steep banked turns, a pit road, garages and three big grandstands.',
    'Two road courses share the oval\'s straights: the Infield Course winds through the middle, and the Grand Prix Course loops out around the back.',
    'The banking holds a car in the turns, so you can carry more speed through them than on a flat road. It\'s on the map under Sights.',
    'The speedway took over its plot in the country, so every saved game starts its world over with this update. Your characters keep their cash, cars and everything they bought, as last time.',
  ] },
  { id: 477, date: '2026-12-06', title: 'Plows that keep up', items: [
    'The plows now keep the main roads open in a steady snow instead of falling behind. A blizzard can still bury the city faster than they can clear it.',
    'A plow clears the snow only where its blade goes: a clean strip the blade\'s width behind it, while the lane beside it stays snowy until a plow comes down that one. Cars grip better in the plowed strip. The crews plow a street one lane at a time.',
    'While a plow is plowing, its orange lights flash and light up the snow around it, brightest at night. With the blade up they go dark.',
    'Each plow has its own spot in front of the Public Works barn. It\'s parked there while its crew is in and gone while it\'s out on the streets. In summer the street sweepers stand there instead.',
    'Drive a plow yourself with its blade down, and it clears the snow wherever you take it.',
  ] },
  { id: 476, date: '2026-12-06', title: 'Snowmobiles', items: [
    'The Northfang Trail 600 snowmobile is out. It seats a rider and a passenger, and it flies across deep snow and plowed streets, holding a turn where a car would slide.',
    'On bare pavement or dry ground it bogs down to a crawl, and its skis scrape and spark. Hit a plowed bank of snow fast and it jumps.',
    'Once the snow is down, you\'ll find them parked by country homes and farm sheds, and see people out riding them. When the snow melts, they\'re put away.',
    'Prestige Motors sells them. A snowmobile you buy is yours to keep, and you can call it from the phone\'s Cars app.',
  ] },
  { id: 475, date: '2026-12-06', title: 'Farms, the prison and the country\'s other buildings', items: [
    'Every farm out in the country now looks like its own place: two-story houses, story-and-a-half houses with dormers and ranch houses, with different porches, colors, roofs and chimneys. Barns, silos, grain bins and machine sheds vary too.',
    'You can walk into farmhouses, barns and machine sheds. Farmhouses have a bedroom, kitchen and living room; barns have stalls down a center aisle; sheds are workshops.',
    'The state prison\'s two cellblocks have two tiers of cells you can walk along, with a gallery, stairs and the day room\'s tables. The mess hall has its kitchen and long tables. The gate booth and the guard towers are rebuilt.',
    'The livestock auction has a sale barn you can walk into: a lobby, tiered stands and the sale ring. Its pens and shed roofs are out back. The packing plant has an office, the processing floor and a cold room, with a cold store and a boiler house beside it.',
    'The Children\'s Home is a tired brick building now, with a yard and a swing set, and a box tree out back in December. The salvage yard has a proper office shack.',
    'Their windows light up at night, and their roofs take snow.',
  ] },
  { id: 474, date: '2026-12-06', title: 'Delete your games', items: [
    'The host of a game can now delete it from the Games screen, under Delete or remove games, once nobody is in it. Its world goes for good, for everyone.',
    'Nothing anyone bought there is lost. Places are refunded into the bank, bought things go in a safe deposit box at any bank, and your own cars wait in storage. It all turns up in the next game you join, with a note.',
    'A game someone else hosts can be taken off your own list. It stays for them.',
  ] },
  { id: 473, date: '2026-12-06', title: 'Skating rinks', items: [
    'Some of the city\'s parks now have a skating rink, marked on the map. It\'s ice in December, January and February, and a roller rink the rest of the year.',
    'Rent skates at the hut by the gate for $8, or buy your own pair for $90 to keep for good and use at any rink.',
    'On the rink you glide: push off, carve around the corners and coast. Stop too hard at full speed, or hit the boards too fast, and you\'ll fall.',
    'People skate around the rink from morning until late in the evening, and during the day kids come out with their parents. Kids never fall. Music plays from the hut while the rink is open.',
  ] },
  { id: 472, date: '2026-12-06', title: 'Carolers from the Children\'s Home', items: [
    'In December, the Bayhaven Children\'s Home Choir sometimes goes caroling in the afternoon. A few kids from the Home and one of the staff walk a quiet neighborhood and sing at the doors.',
    'They sing only their own songs, the same recordings Holiday FM plays. Everyone nearby hears the same song from them, louder as you get closer.',
    'Each caroling kid holds a lit candle. Walk up to them on foot, and their next song is "El Gordo".',
    'If there\'s trouble nearby, the staff member takes the kids straight home. As always, nothing can hurt them.',
    'A new console cheat, "choir", sends them caroling near you in December.',
  ] },
  { id: 471, date: '2026-12-06', title: 'Helms for bikes, boats and helicopters', items: [
    'On a motorcycle the handlebars turn as you steer, with levers and switches on them. Street and police bikes have mirrors that show the road behind.',
    'The speedboat, the skiff and the cabin cruiser have proper models. Each has a helm with a wheel that turns, live gauges and a throttle. The skiff is steered by its tiller outboard.',
    'The cruiser has a cabin you can see into: the helm, a settee and table, a galley, and a flybridge on the roof.',
    'In a helicopter the cyclic leans as you turn, and the overhead switch panel and radios light up at night.',
    'Spawning a boat with the cheat now puts it on the water nearest you.',
  ] },
  { id: 470, date: '2026-12-06', title: 'Signature vehicle interiors', items: [
    'Ambulances have a real patient compartment: a stretcher, a bench, cabinets and an oxygen bottle, which you can see through the back door windows.',
    'The ice cream truck has a serving window with an awning on the curb side, and inside: freezers, a counter, cones and a soft-serve machine.',
    'Limos have a lounge in the back with facing seats and a bar. Big rigs have a bunk behind the seats. Police cars have a siren controller and radio that light up at night.',
    'Plows and garbage trucks have their work controls beside the driver. Swiftbox vans and trucks have proper models in their colors, and the vans have parcel shelves in the back.',
  ] },
  { id: 469, date: '2026-12-06', title: 'Truck, van and bus cabs', items: [
    'Pickups, vans, trucks and the city bus each have their own dashboard now, not a family car\'s.',
    'Pickups have a bench seat right across with a fold-down armrest, a 4x4 knob and a grab handle. Work vans have a plain radio, an open cubby and a clipboard on the passenger seat, with boxes strapped in the back.',
    'Big rigs, garbage trucks and plows have rocker switches, the yellow and red air-brake knobs, a CB radio overhead and an air-ride seat. The switches light up at night.',
    'The city bus has its door controls beside the driver and the sign keypad on the dash. From the street you can now see its blue seats and yellow grab poles through the windows.',
  ] },
  { id: 468, date: '2026-12-06', title: 'Car dashboards come alive', items: [
    'The radio in your car shows the station that\'s playing, and goes dark when you turn it off. Old muscle cars light up their dial and point the needle at the station.',
    'The handbrake lever pulls up while you hold the handbrake.',
    'Buttons, knobs and the gear letters light up at night.',
    'A turn-signal arrow blinks on the gauges when you swing the wheel for a turn, and the high-beam light comes on out on dark country roads.',
    'The wipers now sweep away snow as well as rain.',
  ] },
  { id: 467, date: '2026-12-06', title: 'Real car interiors', items: [
    'Everyday cars have new interiors: seats with headrests and belts, door panels with armrests and speakers, a center console with a shifter, a handbrake and cupholders, pedals and sun visors.',
    'Each kind of dash looks different: small radios in cheap cars, a wide screen in family cars, round vents and a starter button in sports cars, a floating tablet in the supercar, a chrome push-button radio in the muscle cars and lowriders.',
    'Cars with people in them no longer look empty from outside: you see their seats through the windows.',
  ] },
  { id: 466, date: '2026-12-06', title: 'Holiday songs in their month', items: [
    'Christmas songs now play only in December of your game\'s calendar, on the radio, on Snotify and on jukeboxes. In any other month, 89.3 Holiday FM is off the dial.',
    'If the month changes while a holiday song is playing, the song finishes first, and then a radio tuned to Holiday FM moves on to the next station.',
  ] },
  { id: 465, date: '2026-12-06', title: 'Silent Night', items: [
    'A new song: "Silent Night" by Hoarfrost, on 89.3 Holiday FM and 98.2 The Spa. It\'s on Snotify and on jukeboxes too.',
    '89.3 Holiday FM has a new look: its name now shows in an old-fashioned Christmas-card lettering.',
  ] },
  { id: 464, date: '2026-12-06', title: 'A fresh start for saved games', items: [
    'With the new schools, the Children\'s Home and the Public Works yard, the city is laid out a little differently, so every saved game starts its world over with this update.',
    'Your characters keep their cash, their bank balance, their cars and everything they bought. Their own cars are in storage, ready to call from the phone\'s Cars app.',
    'Places you owned are refunded into your bank when you next join, and the bought things you kept there are waiting in a safe deposit box at any bank. You\'re told what came back when you join.',
  ] },
  { id: 463, date: '2026-12-06', title: 'New games start this month', items: [
    'A new game now starts in the real month it is, on the 1st: a game started today begins on December 1, with December\'s daylight, weather and snow.',
    'You can still pick another month under Starting month. It always starts on the 1st, and your pick is for that game only.',
  ] },
  { id: 462, date: '2026-12-06', title: 'Merry Christmas, Mister Devil', items: [
    'A new song on 89.3 Holiday FM: "Merry Christmas, Mister Devil" by the Bayhaven Children\'s Home Choir. It\'s on Snotify and on jukeboxes too.',
  ] },
  { id: 461, date: '2026-12-06', title: 'Snow plows', items: [
    'Bayhaven Public Works has its yard in the industrial district: a barn of trucks, a salt dome and its own pumps behind a chain-link fence.',
    'Once the snow is two inches deep on the main roads, eight plows roll out of the yard with their blades down and their amber lights flashing.',
    'They clear the main roads first, then the side streets, but never the alleys. A plowed street is left with a thin packed layer that grips better, until fresh snow buries it again.',
    'Plows drive slowly, stop at the lights, and the traffic passes them. They raise their blades and head back to the yard once the streets are clear.',
    'The rest of the year, street sweepers go out from the yard by day.',
    'Plows and sweepers show on the map and the radar as they drive around, so you can see which streets are getting cleared.',
  ] },
  { id: 460, date: '2026-12-06', title: 'Kids in town', items: [
    'Kids are out around town by day: out front of the schools at recess, playing in front of home and in the parks after school, on weekends and all summer, and out walking with their mom or dad.',
    'Bayhaven has three elementary schools and the Bayhaven Children\'s Home, all on the map.',
    'Nothing can hurt a kid. Shots go right past them, cars brush them aside, and blasts, fists and fire never touch them. Nobody can go after them.',
    'Violence scares them: a kid who sees someone killed starts crying and runs to their parent, or inside if there\'s no parent around.',
    'A kid whose parent is killed falls down beside the body, kicking and screaming. Once the body is taken away they go home, or to the Children\'s Home if there\'s nobody left.',
  ] },
  { id: 459, date: '2026-12-06', title: 'More holiday songs', items: [
    'Two new songs on 89.3 Holiday FM: "El Gordo" by the Bayhaven Children\'s Home Choir and "Ho" by Kai Delaney.',
    '"Ho" also plays on 106.1 Neon FM. Both are on Snotify and on jukeboxes too.',
  ] },
  { id: 458, date: '2026-12-06', title: 'Coldwater State Prison', items: [
    'The state prison now stands out in the east country: a cellhouse behind a double fence with razor wire, a guarded gate and four towers, with a basketball court and weights in the yard.',
    'With Jail Time on, a sentence of five days or more is served there, in state blues. Shorter sentences are still served at the county jail.',
    'Its officers, desk sergeant and warden are townspeople on shifts. Ten inmates are always inside, in their cells or at the day room\'s tables.',
  ] },
  { id: 457, date: '2026-12-06', title: 'Pick your starting month', items: [
    'Starting a new game, you can now choose the month it begins in, under Starting month. Leave it be and games start in October as before.',
    'The season is right from the first minute: the daylight, the weather and, in a winter month, snow already on the ground.',
  ] },
  { id: 456, date: '2026-12-06', title: 'No free ammo for rejoining', items: [
    'Your starting pistol and its 60 rounds come once, with a new character. Rejoining a game no longer hands out another pistol or more ammo.',
    'Whatever you had when you left is what you have when you come back: rounds you fired stay fired, a gun you stashed stays in the stash and one you sold stays sold.',
  ] },
  { id: 455, date: '2026-12-06', title: 'Holiday FM', items: [
    'A new station is on the air: 89.3 Holiday FM, playing holiday songs. It comes last when you flip through the stations in a car.',
    'Its first song is "We\'re Not Leaving" by the Bayhaven Children\'s Home Choir. You can find it on Snotify and on jukeboxes too.',
  ] },
  { id: 454, date: '2026-12-06', title: 'First person at the wheel', items: [
    'Driving in first person now works like first person on foot: none of your own head or body gets in the way, and your field of view setting applies in vehicles too.',
    'Shooting from a vehicle in first person, you now see your gun in your hands, just like on foot. Everyone else still sees you lean or reach out of the window.',
  ] },
  { id: 453, date: '2026-12-06', title: 'Trailer homes', items: [
    'The trailer parks out east, Pine Acres and Shady Rest, now have real trailer homes instead of plain boxes: single-wides and double-wides with skirting, steps, decks and porches, some with a satellite dish, and a few rough ones up on cinder blocks under a tarp.',
    'Like every other house, they get snow on their roofs in winter and lights in their windows at night.',
  ] },
  { id: 452, date: '2026-12-06', title: 'Slippery when wet', items: [
    'Rain now makes the roads a little slippery, and you\'ll feel it: you take longer to stop and the back steps out sooner. It stays that way for a few hours after the rain stops, until the roads dry.',
    'Snowy streets are a notch more slippery than before. The slush tracks in the driving lanes still grip better than fresh snow.',
    'The handbrake is dialed back: a handbrake turn swings the car around less violently, and it slides further on a wet road and further still in snow.',
    'Busy roads handle the weather better than quiet ones. Main roads and streets with plenty of traffic hold less snow and stay grippier in rain and snow. Residential streets and back alleys get the worst of it.',
  ] },
  { id: 451, date: '2026-12-06', title: 'Ambulances find you', items: [
    'An ambulance no longer turns off a riverside street into a block and gets stuck there.',
    'Someone down on a sidewalk behind a hedge gets an ambulance stopping right beside them, not one racing past.',
    'People out on the street no longer appear in yards behind hedges.',
  ] },
  { id: 450, date: '2026-12-06', title: 'Jackknifed', items: [
    'Folding a trailer up against its truck now says "Jackknifed." in American spelling.',
  ] },
  { id: 449, date: '2026-12-06', title: 'Busier sidewalks', items: [
    'More people are out walking around you, especially when you play alone. Downtown and the shopping streets feel crowded again.',
    'Traffic, cops on patrol and staff at their counters no longer leave the sidewalks empty.',
  ] },
  { id: 448, date: '2026-12-06', title: 'Fair shuffle on Snotify', items: [
    'Shuffling all your music now plays a song that\'s on two stations as often as any other, not twice as often.',
    'All songs now counts each song once.',
  ] },
  { id: 447, date: '2026-12-06', title: 'North up from above', items: [
    'In the top-down view the radar now keeps north at the top, like the view itself. In the chase and first-person views it still turns with you, unless you\'ve turned that off in Settings.',
  ] },
  { id: 446, date: '2026-12-06', title: 'Arm out only to shoot', items: [
    'Driving, your arm only goes out of the window when you actually shoot. Just aiming keeps both hands in the car.',
    'After your last shot your arm stays out a moment, somewhere between under a second and a second and a half, then comes back in. Everyone sees it.',
    'From behind the wheel you can now shoot from straight ahead around to just past the side of the car, but no further back.',
  ] },
  { id: 445, date: '2026-12-06', title: 'Quieter to start', items: [
    'The game now starts at 25% master volume. If you already set your own volume, it stays as you left it.',
    'The menu clicks, the pool and darts sounds and the voice samples in the character builder now follow the master volume too.',
  ] },
  { id: 444, date: '2026-12-06', title: 'House Call', items: [
    'New on The Eagle: "House Call" by Jaxon Moon.',
  ] },
  { id: 443, date: '2026-12-06', title: 'Aisle Seven', items: [
    'New on The Mullet: "Aisle Seven" by Jaxon Moon.',
  ] },
  { id: 442, date: '2026-12-06', title: 'The Other Brothers', items: [
    'New on The Mullet and Funk in the Trunk: "The Other Brothers" by The Moon Five.',
  ] },
  { id: 441, date: '2026-12-06', title: 'More from The Moon Five', items: [
    'New on The Mullet: "Where\'d the Money Go" by The Moon Five, featuring Jaxon Moon.',
  ] },
  { id: 440, date: '2026-12-06', title: 'Wagons with weight', items: [
    'Redrock\'s wagons now carry real weight. A loaded covered wagon or water wagon takes a few seconds longer to get up to a canter, and every wagon rolls on a little when you rein in.',
    'A wagon follows your team around a bend inside its track, so swing wide at corners and gates. It never sways or jackknifes: your horses hold their line.',
    'Backing a wagon works like backing a trailer: it swings the opposite way to the reins, so back up with small corrections.',
  ] },
  { id: 439, date: '2026-12-06', title: 'Trailers with weight', items: [
    'A trailer now has real weight behind you. A loaded semi pulls away slowly and needs much more room to stop, and the horse trailers slow the dually down too.',
    'In a bend the trailer leans on the truck and pushes its tail wide. At highway speed a flick of the wheel sets the trailer swaying for a moment, the short horse trailer most of all.',
    'Stand on the brakes in a bend on a wet or snowy road and the wheels lock: the trailer swings around on the cab and the rig starts to jackknife. Brake early and gently in bad weather.',
  ] },
  { id: 438, date: '2026-12-06', title: 'Backing up a trailer for real', items: [
    'Trailers no longer straighten themselves out when you reverse. Like a real rig, the trailer swings the opposite way to your steering and keeps folding unless you keep correcting, so backing a semi or a horse trailer into a spot takes small, steady steering.',
    'Fold it all the way against the cab and the rig binds up and won\'t back any further. Pull forward to straighten it out.',
    'Going around a corner, the trailer cuts inside the turn like a real one, so swing wide with a semi.',
    'A trailer that hits a wall now stops or drags the whole rig instead of slipping free along it.',
  ] },
  { id: 437, date: '2026-12-06', title: 'A new act on The Mullet', items: [
    'New on The Mullet: "5 AM" by The Moon Five, featuring Jaxon Moon.',
  ] },
  { id: 436, date: '2026-12-06', title: 'The country out east', items: [
    'Past the east suburbs the island turns to country: houses set well back on big plots, two trailer parks, Pine Acres and Shady Rest, and then farmland out to the coast.',
    'Farms line the country roads: a farmhouse, a barn and silos by the road, and strips of crops running back behind them. Paved roads run out through the farmland from the city\'s main roads.',
    'The two horse ranches and the glue works have moved out to the farmland, and Rusty\'s Salvage Yard, a fenced junkyard full of wrecks, is out there too.',
    'Plots of open ground out there are kept for what\'s coming: a state prison, a livestock auction, a packing plant and a speedway.',
    'Prospect Hill, Orchard Bend, Kestrel Ridge and Wolf Creek made way for the country. Every game starts its city over again with this update: the places you owned are refunded into your bank, and your own cars wait in storage, free to call for.',
    'Ambulances, police and tow trucks on a call keep to their own side of the road until their turn, and pass oncoming traffic up the middle, so they no longer end up stuck nose to nose with it. A tow truck hauling a big rig out of a lot no longer stalls in the driveway.',
  ] },
  { id: 435, date: '2026-12-06', title: 'Fewer hitches on the bigger map', items: [
    'The game no longer stalls for a moment every few seconds near train stations and bus stops when the streets are quiet. Since the map grew, the search for commuters to bring onto the platforms could hold everything up.',
  ] },
  { id: 434, date: '2026-12-06', title: 'Block, dodge and lock on', items: [
    'Hold aim with a melee weapon or your fists to raise your guard. A light blow from the front glances off, and the attacker is knocked back off it. A heavy swing smashes through your guard and staggers you, but hurts less than it would have.',
    'A guard only covers your front, and you move slower behind it.',
    'Jump while guarding to dodge: a quick step back, or whichever way you push. Blows pass right through you at the start of it.',
    'Your swings now turn onto whoever is closest in front of you, so they land without perfect aim.',
  ] },
  { id: 433, date: '2026-12-06', title: 'Deep snow', items: [
    'Each street shows its own snow: up to six inches of it, with traffic wearing gray wheel paths and slush down the lanes.',
    'Snow banks up along the curbs, and off the streets it drifts up to three feet, piled against walls, fences and parked cars.',
    'People and cars sink a little into deep snow. Road paint disappears under it.',
  ] },
  { id: 432, date: '2026-12-06', title: 'Decals and armor', items: [
    'The tuning garage now does decals: twin stripes, side flames, a checkered band, a lightning bolt and a race number. Everyone sees them on the street.',
    'Snow chains and studded tires now show on the wheels.',
    'Sedans, pickups, SUVs, vans, limos and a few others can be armored. Armor plating halves the damage the car takes, keeps gunfire from reaching anyone inside, and its run-flat tires can\'t be shot out. Nobody can pull you out of it either.',
    'Armor is heavy: the car is slower off the line and on top speed, and it hits harder in a crash.',
  ] },
  { id: 431, date: '2026-12-06', title: 'What\'s new in date order', items: [
    'First-person view is no longer pinned to the top of What\'s new and the front page\'s news. The latest update comes first.',
  ] },
  { id: 430, date: '2026-12-06', title: 'Explosions that sound right', items: [
    'A molotov now smashes like a bottle and goes up with a whoosh of fire. It no longer makes a splash.',
    'Grenades, thrown or fired from the grenade launcher, go off with a sharp crack instead of the deep boom of a car going up.',
    'Rockets, tank shells and cars blowing up keep their big boom. The splash is only ever for something landing in the water.',
  ] },
  { id: 429, date: '2026-12-06', title: 'Ride in the back of a pickup', items: [
    'When a pickup\'s cab is full, more players can still get in: they ride in the back, sitting in the bed, two to a side. Everyone sees them back there.',
    'Aim or fire from the bed and you kneel up and lean out over the side you\'re aiming at, the way passengers lean out of a window. A rifle or shotgun works too.',
    'Out in the open back there, you can be hit by gunfire and knocked around in a crash much more easily than the people in the cab.',
  ] },
  { id: 428, date: '2026-12-06', title: 'Another new song on The Mullet', items: [
    '100.3 The Mullet has a new song: "One World" by Jaxon Moon.',
  ] },
  { id: 427, date: '2026-12-06', title: 'Holiday lights', items: [
    'In December, about a third of the city puts up holiday lights: strings along the eaves and up the gables of houses, along rooflines, and swagged over shopfronts. Most in the suburbs and on the shopping streets, fewer in the industrial parts and the projects.',
    'Warm white, the old multicolor, or icy white and blue, lit from dusk, and some of them twinkle.',
    'Wreaths on many front doors, and lit trees in some front yards.',
    'Each town square puts up a big decorated tree with a star on top, presents underneath and a little white fence around it.',
    'They\'re up from the first of December and come down for the New Year.',
  ] },
  { id: 426, date: '2026-12-06', title: 'Swings you can feel', items: [
    'Melee swings now use the whole body. The swinger draws back onto the back foot and twists away, then steps in and turns the hips and shoulders through the blow, leaning into it. The swing follows through and settles back.',
    'Bats and clubs are swung with both hands. A pipe or crowbar cuts across in one hand, the other hand out on guard. A heavy swing raises it high, with the other hand up beside it, and chops it down.',
    'A heavy swing looks heavy: a bigger wind-up, a longer step in and a deeper lean. Fists throw a quick jab, or a big hook when you hold the attack.',
    'In first person, a bat swings across your whole view, from over your right shoulder to over your left, and your view turns a little with the swing.',
  ] },
  { id: 425, date: '2026-12-06', title: 'Engines, suspension and nitrous', items: [
    'The tuning garage now does engines: Stage 1, 2 and 3, each pulling away quicker and going faster than the last.',
    'Suspension: sport springs and a lowered setup corner and hold a slide better, but a lowered car sits low and struggles in snow. Trucks and SUVs can take a lift kit instead, riding high on bigger wheels: better in snow and off the road, worse in the corners.',
    'Nitrous: hold the gallop button on the gas for a hard push while the bottle lasts. A bar shows what\'s left, and the garage refills it.',
    'Each of your cars keeps its own parts and paint: tune one and your other car of the same model stays as it was.',
  ] },
  { id: 424, date: '2026-12-06', title: 'Horses and trailers come to you', items: [
    'Horses kept in the stables come when you whistle, around a corner and on to you. You don\'t need a home to fetch them from.',
    'The Cars app on your phone now lists your horses too, so you can pick which one comes, along with your trucks and horse trailers, bikes and helicopter.',
    'A truck and trailer is driven up to you like any car. A trailer you\'d left standing is dropped off nearby for you to hitch on.',
    'A trailer left standing no longer vanishes from where you parked it.',
  ] },
  { id: 423, date: '2026-12-06', title: 'Swings with weight', items: [
    'Bats, blades and fists now wind up, swing through and recover. Heavier weapons take longer at each step, and you move slower while you swing.',
    'A blow lands only as the weapon comes through, on whoever its arc actually reaches. It never hits someone behind you or through a wall. Bats, pipes, crowbars and clubs carry on into a second person standing beside the first.',
    'Tap to swing light. Keep holding as you swing and it winds up into a heavy blow: slower, but it hits harder and knocks people down.',
    'A light hit with something heavy staggers people back; with fists or a blade they flinch. Hit someone while they wind up and their swing never comes.',
    'Everyone sees a blow land: both people freeze for a beat and the one hit reels away.',
    'New weapons: the lead pipe, the crowbar and the club, sold where guns are sold.',
  ] },
  { id: 422, date: '2026-12-06', title: 'New song on The Mullet', items: [
    '100.3 The Mullet has a new song: "Who Took The Glove" by Jaxon Moon.',
  ] },
  { id: 421, date: '2026-12-06', title: 'Hang out of the window', items: [
    'Aim or fire a gun as a passenger and you kneel up on the seat and lean out of the window on the side you\'re aiming at, upper body and gun outside the car: a pistol at arm\'s length, a rifle or shotgun at your shoulder. Your shots now come from the gun out there.',
    'Sitting beside the driver and aiming across them? You sit up on your own window\'s frame and fire over the roof.',
    'Aim back and you kneel up in the seat, turned to face the back window.',
    'Driving, aim or fire and you put your arm out of your window with the gun, one hand still on the wheel. Your shots come from that gun, outside the car.',
    'Aim over past straight ahead to the passenger\'s side and you swap hands: the other one goes on the wheel and you reach across the passenger seat to fire from that side.',
    'With one hand on the wheel, a driver can only use a one-handed gun. Get in behind the wheel holding a rifle or shotgun and you switch to your best pistol or SMG, or your fists if you have none. Get out, or move over to a passenger seat, and you\'re holding what you had when you got in.',
    'In the chase view and first person, the crosshair now sits where the camera looks, in any seat, and moves with it as you swing the camera around. Your shots go where it points. Turn it somewhere you can\'t shoot from your seat and it fades instead of jumping away.',
    'Stop aiming and you slide back into your seat, or bring your arm back in, a moment later. Everyone else sees it too.',
    'Fixed: in first person in a back seat or on the bus you were looking out of someone else\'s head. You see from your own seat again, the cabin and the people in it around you.',
    'At the wheel in first person you now see your own arm and gun out of the window when you aim.',
  ] },
  { id: 420, date: '2026-12-06', title: 'Winter tires', items: [
    'The tuning garage now sells tires: all-season, studded, snow chains, off-road and performance. You can always switch back to the factory tires for free.',
    'Snow chains are the best in deep snow, and studded tires come next (they bite best on packed snow and ice). Both slide more on a dry road, and with chains on you can\'t drive fast.',
    'Performance tires grip hard on dry pavement but are poor in snow. All-seasons are a little better in snow and no worse anywhere else.',
  ] },
  { id: 419, date: '2026-12-06', title: 'Hedges you can hear', items: [
    'Pushing through a hedge on foot now rustles the leaves, and a car breaking through one crashes through the branches.',
  ] },
  { id: 418, date: '2026-12-06', title: 'Reload and the radio on their own buttons', items: [
    'Reloading in a car no longer changes the radio station. Drivers can reload too, now that they fire one-handed out of the window.',
    'On the keyboard, the Custom layout\'s radio is now on the same keys as the Default layout\'s. If your saved Custom keys had the radio on the reload key, the radio moves and reload stays where it was. The tank turret\'s nudge keys move with it, to the Default layout\'s.',
    'On a controller\'s Default layout, the radio is now on the D-pad in a vehicle, and descending in a helicopter has its own button, so neither shares the reload button anymore.',
    'The controls list in Settings shows the new buttons.',
  ] },
  { id: 417, date: '2026-12-06', title: 'Smoother view switch', items: [
    'The first time you switch from the top-down view down to the street, the camera no longer freezes for up to a second partway down. The game now gets the street view ready while it loads.',
  ] },
  { id: 416, date: '2026-12-06', title: 'Burnouts no longer blow cars up', items: [
    'Hold a burnout long enough and the rear tires pop with a bang and a hiss. That\'s all now: they don\'t catch fire, and the car takes no damage, however beat up it already is.',
    'The blowout sound plays only at the moment a tire pops.',
    'Keep the burnout going after the pop and the bare rims grind and throw sparks on the spot.',
  ] },
  { id: 415, date: '2026-12-06', title: 'The tuning garage opens', items: [
    'The body shops are now tuning garages. Drive in and pick from a list of what can be done to your car, starting with Paint.',
    'Paint comes in finishes on top of the color: gloss, metallic, pearlescent (it shifts color as you go around it), satin, matte and chrome. Each one shows on the car before you buy it, and everyone sees it on the street.',
    'A part you buy stays with that car for good. Switching back to one it already has costs nothing.',
    'Your own cars keep their paint and finish when you save, and they come back that way in any game you join.',
  ] },
  { id: 414, date: '2026-12-06', title: 'A bigger Bayhaven', items: [
    'The island now runs on east of the city, half as far again: new suburbs, Eastfield, Millbrook, Prospect Hill, Orchard Bend and Kestrel Ridge, and Wolf Creek park out past them. The country beyond is on its way.',
    'The districts, the river, the L, the harbor and the airport are where they were, but the streets and buildings have all been laid out afresh, so the map is worth a new look.',
    'Every game starts its city over with this update. The places you owned are refunded into your bank, and the things you kept there wait in a safe deposit box at any bank.',
    'Your own cars come through just as you left them, the same paint and the same dents, waiting in storage: call for them from the Cars app on your phone, free.',
  ] },
  { id: 413, date: '2026-12-05', title: 'Trees in every season', items: [
    'In full leaf, the trees\' branches no longer poke out through their leaves. The branch tips come back into view as the leaves drop in the fall, and winter\'s bare trees are just as they were.',
    'Leaves now come and go in leafy clumps instead of square patches, and spring blossom shows in sprays across the crown.',
    'In early spring, before the leaves are out, the bare twigs take on a haze of young green as the buds break.',
  ] },
  { id: 412, date: '2026-12-05', title: 'Weather by the month', items: [
    'Bayhaven\'s weather now follows the month. The first snow mixes with the rain in November, and December brings more snow than rain.',
    'January and February bring snow and never rain, and they\'re when blizzards are likeliest. March is a mix of snow and rain, and April has showers but no snow.',
    'From May to October it\'s rain and summer storms as before, and no snow.',
    'Blizzards now last six to twelve hours, long enough to bury the roads, and ease off through snow and cloud instead of clearing all at once. Ordinary snow falls for three to eight hours.',
  ] },
  { id: 411, date: '2026-12-05', title: 'Hedges', items: [
    'The hedges around suburban yards are thick now. You can push through one on foot, but only at a crawl, with the leaves shaking and falling as you go. Walkers go around a hedge when there\'s a way.',
    'Drive into a hedge slowly and it holds the car back hard, the more so the faster you go, so you squeeze through or wear a gap. Hit one fast and you break straight through, flattening that stretch in a burst of leaves and twigs, and lose most of your speed.',
    'A hedge won\'t wreck your car, just scratch it. Bikes and motorbikes get slowed much more than cars, and heavy trucks hardly at all.',
    'Everyone sees the gaps you leave, and the hedges grow back over a few days.',
  ] },
  { id: 410, date: '2026-12-05', title: 'Checking out early', items: [
    'Doing time under Jail Time, your charge sheet now has a way to check out early. It ends that character for good, after one last "are you sure".',
    'Everything they owned stays behind: their places go back on the market and their card is gone. Everyone in the game sees that they checked out.',
    'You go straight to making a new character.',
  ] },
  { id: 409, date: '2026-12-05', title: 'More on the roadmap', items: [
    'The Roadmap is now grouped by part of the game, from getting around and the seasons to work and game modes, with each item marked In progress or Planned.',
    'There\'s a lot more on it too: everything that\'s planned so far, from snowballs and fireworks to new ways to play.',
    'Pick an item to read more about it: what it is and what it adds. Once a piece of it has come out, its progress shows too, with the update it came in, and you can open that update to read it.',
  ] },
  { id: 408, date: '2026-12-05', title: 'Bail', items: [
    'Jail Time sentences now have bail, set by your charges and the length of your sentence. It\'s on your charge sheet.',
    'Post your own bail from the bank right from your cell, or have a friend bail you out at the Bail bonds office or with the new Bail app on their phone. You\'re told who paid.',
    'Bail paid in full comes back to whoever paid it when the sentence would have ended. A bondsman posts it for a tenth of the bail, and keeps it.',
    'Hosts can turn bail off in the game\'s settings, so every sentence is served.',
  ] },
  { id: 407, date: '2026-12-05', title: 'Trees in winter', items: [
    'The city\'s bare trees in winter now look like trees: a trunk that forks into limbs, then branches, then a fine haze of twigs at the crown\'s edge, from the street and from above. Their shadows on the ground are branching tree shadows too.',
    'When it snows, it settles along the tops of the limbs and twigs, and the pines keep their needles with snow on their boughs.',
    'There are two kinds of maple and two kinds of plane tree now, so a row of street trees no longer repeats the same tree.',
    'In spring you see the branches through the thin new leaves, and in the fall through the turning ones as they drop.',
  ] },
  { id: 406, date: '2026-12-05', title: 'People in cars', items: [
    'You can now see who\'s in a car: the driver and every passenger sit in their seats, seen through the windows, in every view.',
    'Riding with friends, you see them beside you or in the back, and they see you. In first person you see everyone in there with you, hands on the wheel or in their laps.',
    'Traffic, buses, cabs, police and ambulances have people in them too, each in their own clothes up close.',
  ] },
  { id: 405, date: '2026-12-05', title: 'Controls lists that match the game', items: [
    'The controls lists now say what the mouse does in each view: from above it points and inspects what you click, firing only while you aim; in first person and the chase view it looks around and fires.',
    'The action button\'s line now says it also talks to people, and that holding it on foot brings up the info card. The map zooms with the mouse wheel, and the list says so too.',
  ] },
  { id: 404, date: '2026-12-05', title: 'Burnouts that build', items: [
    'Burnout smoke now builds. It starts as a thin wisp off the back tires and pours thicker and darker the longer you spin them.',
    'The puffs grow, rise, spread and drift off on the breeze, lit by the sun and sky like real smoke. Hold a burnout long enough and it piles into a cloud that hangs around the car and clears slowly after you stop.',
    'A tire that blows, from a burnout or a bullet, goes with a sharp bang, a burst of rubber smoke and a hiss of air instead of a splash of water.',
    'Drive on bare rims and you hear the metal grinding on the road, louder and higher the faster you go.',
  ] },
  { id: 403, date: '2026-12-05', title: 'Ride bareback', items: [
    'You can get on and ride any horse now, even one with no saddle or bridle. With nothing on its head you hang on by the mane: no faster than a canter, slow to answer a turn, and much easier to be thrown off.',
    'With no saddle either, it\'s the roughest ride of all. A saddle and a bridle are still by far the best way to ride, so tack is worth buying.',
    'To lead a horse on foot instead, whistle with your horse right beside you and it follows at your shoulder. Whistle again to let it go.',
    'A horse you\'ve just gotten off or let go stands where you left it for a while before it wanders off to graze, so you can get straight back on.',
  ] },
  { id: 402, date: '2026-12-05', title: 'Tire tracks in the snow', items: [
    'Once snow is lying, every car, truck and bike leaves tire tracks in it, yours and the traffic\'s: a darker, pressed-down rut along each wheel\'s own path. Two lines going straight, four through a turn.',
    'Busy streets wear down to gray-brown slush along the wheel paths, while the curbs, the lots and the quiet streets nobody drives on stay white.',
    'While it keeps snowing the tracks fill back in, faster in a blizzard. Once the snow stops they stay where they are until it melts.',
  ] },
  { id: 401, date: '2026-12-05', title: 'Cheats out in the open', items: [
    'Cheats are now announced to everyone in the game, whether they\'re dialed on the phone or typed at the console: who used one, which one, and on whom.',
    'The console itself stays private. Nobody else sees what you type there or what it answers.',
    'Once a cheat has been used, the game shows "Cheats used" in Multiplayer and on the menu\'s Online page, for good: it stays marked when the game is continued.',
  ] },
  { id: 400, date: '2026-12-05', title: 'Doing your time', items: [
    'A Jail Time sentence now survives a server restart or an update: you\'re still in your cell and in uniform, with the same time left, and your clothes and things wait at the desk until you walk out.',
    'While you\'re inside, a booking slip under your wanted stars shows your sentence and the time left counting down.',
    'The action button in your cell brings up your charge sheet: each charge and how many, the stars you were caught at, your sentence and the time left.',
  ] },
  { id: 399, date: '2026-12-05', title: 'Snow on the roads', items: [
    'Snow now builds up on the streets while it falls, faster in a blizzard, up to six inches on the road and drifts of up to three feet beside it. It melts away after, slowly in the depths of winter.',
    'The deeper it lies, the harder the driving: cars take longer to stop, spin their wheels pulling away and slide wide in the corners. A dusting barely matters; six inches of fresh snow is a real fight.',
    'The lanes traffic has worn into slush hold a little better than the untouched snow by the curb, and rain leaves the roads a touch slippery for a while.',
    'Pickups, SUVs and heavy trucks cope best, sports cars worse, and bikes worst of all. The city\'s drivers slow down and brake early when it\'s bad.',
  ] },
  { id: 398, date: '2026-12-05', title: 'Standing in a doorway', items: [
    'In first person and the chase view, standing in a doorway no longer makes the building\'s roof and walls disappear. They only open up once you\'re through the door and inside, and come back as soon as you step into the doorway on the way out.',
  ] },
  { id: 397, date: '2026-12-05', title: 'Paramedics', items: [
    'When you go down you now have three minutes for someone to get you up, and an ambulance is called for you straight away. A paramedic who gets to you gets you back on your feet for the hospital fee.',
    'Don\'t want to wait? Hold the action button for three seconds to respawn. A ring fills while you hold it, and a tap does nothing.',
    'Paramedics come with their gear: a red bag they set down beside you and a defibrillator, its paddles rubbed together before they go on your chest. In the wild west the doctor brings a black bag.',
    'Someone hurt too badly to get up where they lie goes to the hospital: a paramedic wheels the gurney out of the back of the ambulance, lifts them onto it and loads them in. They\'re kept in for a few hours, then let out.',
    'Ambulances no longer get stuck nose-first against a wall on the way to a call.',
  ] },
  { id: 396, date: '2026-12-05', title: 'Shots leave the barrel', items: [
    'Every shot now starts at the tip of the gun\'s barrel, in every view, whether you\'re aiming or firing from the hip, with a pistol, a rifle or a heavy gun.',
    'Other players\' and the city\'s shots leave their guns too, even when they\'re running: no more tracers starting a step ahead of them or down at their side.',
    'The bullet really comes from the gun now, not your eyes. Shots still land where the crosshair is, but if something low is between your gun and the target, like the roof of a car you\'re peeking over, it takes the bullet.',
  ] },
  { id: 395, date: '2026-12-05', title: 'Public games, out in the open', items: [
    'New games are public: they show up in Multiplayer for anyone to join. Pick private when you start one if you want it invite only. The choice isn\'t remembered, so the next game starts public again.',
    'Continuing a game brings it back public too, unless it was private when you left it.',
    'The host can switch the game between public and private on the menu\'s Online page, and everyone in the game is told when it changes.',
    'Multiplayer lists every public game with someone in it, and keeps itself up to date every few seconds.',
  ] },
  { id: 394, date: '2026-12-05', title: 'A roadmap', items: [
    'The main menu has a Roadmap beside What\'s new: what\'s being worked on for the game right now, and what\'s planned after that.',
    'Each item has a line saying what it is. Like What\'s new, it works with the mouse, the keyboard and a controller.',
  ] },
  { id: 393, date: '2026-12-05', title: 'A new game menu', items: [
    'The menu in a game is rebuilt: Resume, Map, Character, Online, Settings and Leave game. Leaving asks first.',
    'Settings has a tab for each part: Gameplay, Camera, Controls, Graphics, Audio, HUD and Accessibility, the same as the title screen\'s Settings. Every setting has its value on the right, and left and right change it, on the keyboard and the controller alike. Each tab can restore its defaults.',
    'Volumes go all the way down to 0%, and there\'s a new Master volume. Graphics quality has an Auto choice that steps down by itself when frames run slow.',
    'Controls shows your sensitivities and then your keys or buttons, with a Clear button while one waits for a new key. A key taken from another action says so.',
    'Online has the room code (choose it to copy it), invite links, who can join and the game\'s rules. The compass markers have a list of their own under HUD.',
    'New in Accessibility: turn down camera shake, and soften lightning flashes in a storm.',
  ] },
  { id: 392, date: '2026-12-05', title: 'A map you can use', items: [
    'With the city map open the mouse pointer shows, in every view and in a car too: drag to move around the map, scroll to zoom in and out, and click places and pins to set a waypoint.',
    'While the map is up you stop moving: you stand still on foot, and a car rolls on with no gas. Nothing you press or click reaches the game, so you can\'t shoot, turn or get in and out by accident.',
    'Close the map and the controls come back as they were. A key you were holding when you opened it doesn\'t keep you walking.',
  ] },
  { id: 391, date: '2026-12-05', title: 'A private console', items: [
    'The console is yours alone now: other players are no longer told when you use a cheat from it, and what it prints only shows on your screen. What a cheat does to the world, like the time of day or the weather, still changes for everyone.',
    'Cheats dialed on the phone are still announced to everyone, as before.',
    'Auto-complete at the console works at every step and goes in alphabetical order: after cheat it steps through the cheats, after cheat gun through the weapons, and the same for cars, items, the weather, the month, the time, places to teleport to and more. It steps back the other way too, and a few letters typed first narrow the list.',
    'cheat guns followed by a weapon\'s name now gives you just that one.',
  ] },
  { id: 390, date: '2026-12-05', title: 'Saved lives, long memories', items: [
    'You can now get anyone back on their feet, not just other players. Stand over someone lying dead before they\'re taken away and hold the action button, the same way you help a friend up.',
    'People remember it. Whoever you save thanks you on the spot, owes you their life from then on, and comes over to say so when they see you again. Their family thinks better of you too.',
    'They also remember who killed them. Someone you killed who was brought back hates you for good: they run or come at you when they see you, and they have nothing kind to say.',
    'Their info card says it either way: "You saved their life" or "You killed them once". It\'s all kept with the city, so it lasts from one session to the next.',
  ] },
  { id: 389, date: '2026-12-05', title: 'Jump, climb and vault', items: [
    'Jumping is a real jump now: you crouch, push off with your arms swinging up, tuck your knees in the air and land with your knees giving. Jump at a sprint and you go higher and farther.',
    'Jump at a low wall, a fence, a crate or a ledge up to about head height and you climb it: hands on the top, a pull up, a leg swung over, then down the other side or standing up on top. Anything taller is too high to climb.',
    'Running at a waist-high wall or rail, jump to vault it with one hand on top and keep going. Run at a parked car\'s hood and you slide across it on your hip.',
    'Up on top of something you climbed, jump at the edge to drop back down.',
    'Everyone nearby sees it, in every view. In first person your view dips as you take off and land, and you see your own hands on the top as you climb or vault.',
  ] },
  { id: 388, date: '2026-12-05', title: 'Flowers through the year', items: [
    'The flowers in the park planters and the zoo\'s flower beds follow the seasons now. They come up in spring and bloom all summer.',
    'In the fall they fade to dull browns, and by winter the beds and planters are bare soil, ready for the snow.',
  ] },
  { id: 387, date: '2026-12-05', title: 'Snow and the seasons', items: [
    'Snow in winter: in Bayhaven the winter rain comes down as snow, and a winter storm is a blizzard. Out west in Redrock snow is very rare.',
    'Snow falls softly, drifting and swirling in the wind. In a blizzard it comes thick and driven sideways, and you can\'t see far.',
    'It settles: the lawns go white first, then the sidewalks, the roofs and the tops of parked cars. The roads only ever get a gray slush. Once it stops it melts, faster in a mild month.',
    'The trees follow the seasons: fresh light green with some blossom in spring, deep green in summer, orange, red and gold in the fall as the crowns thin out, and bare branches in winter. The pines stay green.',
    'The grass dries to a winter brown. The wild west hardly changes.',
  ] },
  { id: 386, date: '2026-12-05', title: 'Healing hands', items: [
    'Getting a downed player up now shows: you kneel beside them, put your weapon away and rub your palms together briskly to warm them up.',
    'Just before they\'re back on their feet, you lay both hands flat on their chest for a moment, and then they sit up and get to their feet instead of popping upright.',
    'Everyone nearby sees it, in every view. In first person you see your own hands at work, and your view drops as you kneel. Let go early and you stand straight back up.',
    'Paramedics do the same when they come to get someone up, kneeling and facing their patient.',
  ] },
  { id: 385, date: '2026-12-05', title: 'Look before you talk', items: [
    'Tap the action button to talk to someone or use what\'s in front of you, as before. Hold it for half a second to see their info card instead (people, cars, buildings and doors), without talking. A ring fills at the crosshair while you hold, and the card stays a few seconds after you let go. It works on the controller too.',
    'In the top view the mouse moves the game\'s reticle freely, naming what\'s under it. It fades out when you leave the mouse still and comes back as soon as you move it. Clicking inspects what\'s under it.',
    'In the top view a gun only fires while you aim, on every fire button: no shooting from the hip from above.',
  ] },
  { id: 384, date: '2026-12-05', title: 'Sunsets where the sun is', items: [
    'At sunset and sunrise the warm glow now sits on the horizon where the sun is going down or coming up: gold right at the sun, orange to red off to each side, fading out a quarter of the way around.',
    'The other side of the sky stays cool: a dark blue band low down with a faint pink band above it, as on a real clear evening.',
    'Overhead turns a deep blue as the sun goes down. Once it has set, the glow sinks toward where it went down and fades before the stars come out. Cloud and fog still mute it.',
  ] },
  { id: 383, date: '2026-12-05', title: 'Gunplay: recoil, not luck', items: [
    'Fire from the hip in first person and the chase view: the fire button shoots on its own, no aiming needed, on mouse and controller. Hip shots spread wider; aim to tighten them. In these views the fire button no longer inspects what you\'re looking at.',
    'Your first shot goes where the crosshair is. Take your time, aim, stand still, and a single shot lands on the spot.',
    'Every shot kicks your view up and a little to one side, each gun its own way. Pistols snap up and settle quickly, SMGs climb steadily, a shotgun gives one big kick, and rifles kick harder but group tighter. Hold the trigger and pull down against the climb to stay on target; tap and each shot is as good as the first.',
    'The crosshair opens up with sustained fire and while you move, and closes again when you aim and stand still. It shows what your next shot will really do.',
    'In first person, tracers now leave the barrel of the gun in your hands, as they already did over the shoulder and from above.',
    'Police, gangs and soldiers fight their guns\' kick too, the better shots holding it down more.',
  ] },
  { id: 382, date: '2026-12-05', title: 'Months and seasons', items: [
    'The game now has a calendar. Each month lasts a week of game days, so a season passes in about eight hours of play. The clock and the phone show the date, like "Mon 12 Jan, 7:00 PM".',
    'Daylight follows the time of year. Winter evenings get dark before five, and summer evenings stay light until after seven. The night sky turns with the seasons too.',
    'The weather follows the seasons as well: more thunderstorms in summer, more foggy mornings in the fall, and gray winter skies.',
  ] },
  { id: 381, date: '2026-12-05', title: 'Guns carried, not pointed', items: [
    'With a handgun out you walk and run normally, the gun hanging at your side. It only comes up when you aim (in both hands) or fire (one hand from the hip), and drops back about a second after your last shot.',
    'Rifles and other two-handed guns are carried at the low ready, muzzle down across the body, and come up to the shoulder when you aim or fire.',
    'In first person the gun sits low and relaxed until you aim or fire. Shots never wait for it to come up.',
  ] },
  { id: 380, date: '2026-12-05', title: 'Pause in one press', items: [
    'In first person and the chase view, the pause menu now opens on the first press (it used to take two).',
    'Resume gives the mouse back. If the browser won\'t hand it over straight away, a "Click to look around" note says one click will.',
  ] },
  { id: 379, date: '2026-12-05', title: 'Real stars over the city', items: [
    'The night sky is now the real one: the actual stars, in their constellations, each its own brightness and a faint tint of its color. Look south on a winter night for Orion, with Sirius below it.',
    'The sky turns with the clock. Stars rise in the east and set in the west through the night, and the season moves on a little each day.',
    'The city\'s lights wash out the faint stars. Downtown you\'ll see only the brightest few; out in the suburbs and the park, many more. The wild west sky shows them all.',
    'As before, they only come out once it\'s fully dark, and cloud, fog or haze hides them.',
  ] },
  { id: 378, date: '2026-12-05', title: 'Help a Swifty back up', items: [
    'Walk up to a Swifty robot that\'s been knocked over and press the action button to help it up, even with a weapon out or a car parked next to it.',
    'You step up to it, crouch, get hold of it and heave it back onto its wheels, and everyone nearby sees it. You can\'t move until it\'s done, and getting hit stops you.',
    'Once it\'s up it thanks you in its own way and carries on with its delivery. Unit 404 remembers you as before, and once you\'ve found it, it no longer turns up stuck on its side for you.',
  ] },
  { id: 377, date: '2026-12-05', title: 'Aiming on hills', items: [
    'Out on the hills of the western, a shot now flies in a straight line up or down the slope instead of rising and falling with the ground under it.',
    'Aim at someone up the hill or down it and you hit them where the crosshair is; aim over their head and you miss. A shot fired level into a rising hill goes into the ground where the hill meets it.',
  ] },
  { id: 376, date: '2026-12-05', title: 'Lighter storefronts on shopping streets', items: [
    'Shop doorframes, garage-door trim and For Sale boards now draw in groups, reducing the work of looking down a shopping street on every graphics preset.',
  ] },
  { id: 375, date: '2026-12-05', title: 'Lighter container yards', items: [
    'Distant shipping containers now use simpler models when you look toward the docks. Each stack keeps its shape and colors, and the detailed doors, rails and fittings appear as you get closer.',
  ] },
  { id: 374, date: '2026-12-05', title: 'Lighter streets and optional mirror reflections', items: [
    'Street props such as lamp posts, traffic lights and hydrants now draw in groups that each camera can see. This cuts the work of looking down a busy street or checking your mirrors.',
    'Turn off Mirror reflections in Settings to disable the rearview and both door mirrors at any graphics quality. You can switch them during a drive from the pause menu. The game remembers your choice on this device.',
  ] },
  { id: 373, date: '2026-12-05', title: 'Smoother camera turns and safer saves', items: [
    'In first person and chase view, distant streets and hills paint in the background as you turn. In the driver’s seat, mirrors update less often to leave more time to draw the road ahead.',
    'Safe deposit boxes keep every stored item when a room reopens, including boxes holding more than 300 items.',
    'When a world update resets a room, you get your outstanding Sellow offers back on your next visit. Unpaid rent and refunds also reach your bank.',
    'Market stalls bring vendors on duty over several ticks, easing the pause at opening time.',
    'In first person and chase, a plain click inspects whatever is under the crosshair, just as it does under the pointer in the top view; aim first, then fire.',
    'The Performance panel counts draws and triangles for the whole frame, including mirrors and effects.',
  ] },
  { id: 372, date: '2026-12-05', title: 'Aim up and down', items: [
    'In the first-person and chase views on foot, your gun now aims wherever you look: up at a window or a rooftop, down at someone on the street below, not just straight ahead.',
    'Shots land exactly where the crosshair is. Aim over someone\'s head and you miss; aim at someone lying on the ground and you hit them.',
    'If something is in the way of your gun that you can see over, like a low wall or the hood of a car, the crosshair moves onto it so you know where the shot will really go.',
    'Looking up in the chase view, the camera now comes in under your head instead of sinking into the ground. The top-down view aims as before.',
  ] },
  { id: 371, date: '2026-12-05', title: 'Talk to people with a gun in your hand', items: [
    'You can talk to anyone again while holding a weapon: walk up, face them and press the action button, in the top, chase and first-person views.',
    'While you\'re aiming at someone there\'s no offer to talk, and the action button no longer starts a chat with whoever you last faced. Anyone fighting you still won\'t talk.',
  ] },
  { id: 370, date: '2026-12-05', title: 'Pistols in one hand until you aim', items: [
    'Pistols, revolvers, compact SMGs and the sawn-off are carried in one hand, with your other arm free at your side. Hold Aim and your other hand comes up onto the grip; let go and it drops back.',
    'Firing without aiming, you shoot one-handed with your arm out. Other players see your grip just as you do, and gang members and police shooting at you hold theirs in both hands.',
    'Rifles, shotguns and other long guns stay in both hands as before.',
  ] },
  { id: 369, date: '2026-12-05', title: 'A softer night sky', items: [
    'The stars over the city are much dimmer: a scattering of faint points, with only the odd brighter one, as you\'d see above a lit city.',
    'They come out slowly once the dusk has gone and fade before dawn shows, and any cloud, fog or haze hides them.',
  ] },
  { id: 368, date: '2026-12-05', title: 'Tougher fights on foot', items: [
    'Gang members and the police fight smarter. They take a moment to bring their guns up when they first see you, fire in short bursts with pauses, step to the side between bursts, and duck behind a parked car or around a corner when one is close, coming out to shoot. Only two fire at you at once; the rest move up.',
    'Police at two stars and up come in shooting instead of walking up to cuff you, and so does an officer you point a gun at.',
    'In the chase and first-person views, holding Aim slows you to a walk, and your shots and the crosshair tighten up.',
    'Aiming up against a wall or a car, you hug it and lean out past its edge to shoot, and your shots go from there.',
    'On a controller, your aim slows down as it passes over someone, and bringing Aim up eases it onto whoever is nearest the crosshair. The mouse stays as it was.',
    'Melee hits land harder. Each blow has a brief pause and a bigger flinch, and the third in a row is a finisher that knocks them flat for extra damage.',
  ] },
  { id: 367, date: '2026-12-05', title: 'Grenades you can aim', items: [
    'Hold the trigger to aim a grenade, molotov or dynamite and let go to throw. Look up or down to throw farther or shorter in the chase and first-person views; in the top view it lands where your cursor is.',
    'While you aim, a dotted arc shows the path, bounces and all, and a ring shows where it\'ll go off and how wide the blast is. The ring turns red if you\'re standing inside it.',
    'The fuse starts when you start aiming, shown running down in the ring. Hold on too long and it goes off in your hand.',
    'Thrown things fly in a higher arc, bounce less off walls and roll to a stop. You see the grenade tumble through the air and your arm wind up and throw.',
    'Explosions are bigger up close: a white flash, a fireball, dust racing out along the ground, debris and a column of smoke, and the sound goes dull for a moment if you\'re near.',
    'Walls now shield you from a blast; an open doorway doesn\'t. The bar shows how many you have left instead of a clip, and there\'s no reload.',
  ] },
  { id: 366, date: '2026-12-05', title: 'Gunfights that hit back', items: [
    'In the chase and first-person views your gun kicks the view up with each shot and settles, and explosions shake it, harder the closer they are.',
    'Keep firing or shoot on the move and your shots spread wider, and the crosshair opens to show it. Stop for a moment and it tightens up again.',
    'Getting hit flashes the edge of the screen red, harder for a bigger hit, and an arc points to where it came from. Your view flinches and you hear the thump.',
    'Landing a hit puts a tick on the crosshair with a click, and a kill shows a red X. The person you hit flinches.',
    'The crosshair is bigger, outlined so it stands out against sky and pale walls, and stays up whenever you hold a gun. A ring fills around it while you reload.',
    'With a weapon out, the chase view moves over your shoulder so you aren\'t in the way of what you\'re aiming at, and you can swap shoulders. Your own health bar no longer hangs over your head.',
    'Changing weapons takes a moment to lower one and raise the other. Nobody offers to talk while you hold a weapon or while they\'re fighting you, a gun you drop stays on the ground until you step away, and kill notices spell gang names properly.',
  ] },
  { id: 365, date: '2026-12-05', title: 'See your gun in first person', items: [
    'In first person on foot you now see what you\'re holding, in your own sleeves: the gun with any parts you\'ve fitted, a knife, a bat, a grenade, or your fists.',
    'It sways as you walk and turn, kicks back with every shot, tips down while you reload, and drops out of view and comes back up when you switch.',
    'Melee shows the blow: fists jab, blades slash and a bat swings. A throw sends your arm through.',
  ] },
  { id: 364, date: '2026-12-05', title: 'Molotov fire no longer kills in a blink', items: [
    'Standing in a molotov\'s flames hurts you a little at a time, however many patches of fire overlap you, so you have a few seconds to get out instead of dying in under one.',
    'Armor now soaks up part of fire damage.',
    'When you\'re on fire, flames flicker up the edges of the screen with a "You\'re on fire!" warning until it goes out. Get clear of the flames, or into water.',
  ] },
  { id: 363, date: '2026-12-05', title: 'No cars appearing ahead at the highest camera', items: [
    'With the top view\'s camera set to High or Highest, it no longer rises so far at speed that you could see new cars appear on the road ahead. Standing still or driving slowly, it\'s as high as before.',
  ] },
  { id: 362, date: '2026-12-05', title: 'Smooth riding through the hills', items: [
    'Riding or driving through Redrock\'s hills in chase or first person no longer stutters as the distant land comes and goes at the edge of the view.',
  ] },
  { id: 361, date: '2026-12-05', title: 'Steadier streets when you circle the block', items: [
    'Driving around and around the same few streets, the parked cars stay where they are lap after lap, instead of being cleared and made again out of sight each time around.',
  ] },
  { id: 360, date: '2026-12-05', title: 'Swiftbox robots find a way around', items: [
    'A Swiftbox robot bringing your order no longer stands stuck when a parked car and a crowd block the sidewalk. After a few seconds it steps out to the side, into the road if it has to, goes on past, and carries on to you the way it was going.',
  ] },
  { id: 359, date: '2026-12-05', title: 'Pick your car radio station', items: [
    'Settings and the pause menu have a new Car radio row: the station a car\'s radio is on when you get in, or Off. Car\'s own, the default, keeps things as they were, with every car tuned to a station of its own.',
    'A car someone has already tuned keeps its station, so you hear what your friends are listening to. Your choice is kept on this device.',
  ] },
  { id: 358, date: '2026-12-05', title: 'Traffic is there before you are', items: [
    'Driving fast, the cars on the road ahead are already there. New traffic comes in farther down the street you\'re headed for, out of sight, so you meet it instead of watching it appear beside or behind you.',
    'Parked cars, cars left on the street and the zoo\'s animals are already in place when you come within sight of them, even down a cross street you\'re passing.',
  ] },
  { id: 357, date: '2026-12-05', title: 'Sellow: buy anything from your phone', items: [
    'Every apartment on Sellow now says which building it\'s in, which floor, and its number on the door, like "Apt 3A, 3rd floor, Marlowe Arms".',
    'Everything for sale on Sellow can be bought right in the app: homes, businesses, bars, clubs and shops, the ranch and the zoo. No more going to the door first.',
    'Buying an apartment is simple now. Find one on Sellow, open it and buy it. Its page then opens on your new home, ready to set a route to your front door. You get a text saying exactly where it is.',
    'Sellow no longer shows homes that have already sold. The list keeps itself up to date while you look, and if someone beats you to a home, you\'re told so plainly.',
  ] },
  { id: 356, date: '2026-12-05', title: 'Other devices no longer play for you', items: [
    'With a flight stick, throttle, wheel or other controller plugged in beside your gamepad, your character no longer walks or fires on their own. A stick, trigger or button that stays held exactly where it was when the device turned up stops counting after a moment, until it moves or is let go.',
    'The first button you press on your gamepad still counts, even right after the page loads.',
    'With more than one gamepad, the one you last used is the one that plays.',
  ] },
  { id: 355, date: '2026-12-05', title: 'Six in a tank', items: [
    'A tank now holds six: whoever drives stands up out of the turret, two sit in the hatches up front beside the gun, and three ride on the back deck.',
    'Everyone aboard can be seen riding it, and each climbs down beside where they sat.',
    'Friends riding with you share one marker over the tank, high enough to clear it.',
  ] },
  { id: 354, date: '2026-12-05', title: 'Get your friends back up', items: [
    'When you\'re killed, you go down instead of straight to WASTED. You have 30 seconds for someone to get you up. While you\'re down, nothing can hurt you.',
    'To get a friend up, stand over them and hold the button the prompt shows for a few seconds. They get back up with half their health and everything they had, as if nothing happened.',
    'A paramedic already nearby can get you up too, for the hospital fee.',
    'If nobody comes in time, or you choose to give up, it\'s WASTED as before: you drop some cash and what you found, and you respawn. If you drown, there\'s no waiting.',
    'Players who are down have a red cross on their marker, the map and the radar, and "Down" next to their name.',
    'Whoever puts a player down gets the kill only if that player ends up WASTED. Getting someone up and downing them again doesn\'t count twice.',
    'On a One Life character, getting back up in time keeps your life. Only WASTED ends it.',
  ] },
  { id: 353, date: '2026-12-05', title: 'Step away from a game and come back', items: [
    'At pool, darts and shuffleboard, walking away mid-match no longer forfeits it. Your seat is held: come back to the table and choose Sit back down to play on, or Forfeit if you\'re done.',
    'Every turn now has a one-minute clock, shown at the top of the table. A turn that runs out is passed over, not the match. Miss three turns in a row and you forfeit.',
    'At poker and blackjack, stepping away mid-hand holds your seat and your cards too, with your move\'s clock on the screen. A move that runs out of time is played for you (check or fold, stand), and you\'re told what was played. Your seat stays held between hands until you miss three in a row or cash out.',
    'Cashing out while you\'re away mid-hand at blackjack stands your hand and pays it, instead of losing the bet.',
    'While you\'re away from a pool, darts or shuffleboard match, you can play cards or slots in the same bar and your seat stays held. Sitting down at a different bar game forfeits the first match, and you\'re told so.',
  ] },
  { id: 352, date: '2026-12-05', title: 'Field of view and look sensitivity', items: [
    'Settings and the pause menu have a new View and look section. Field of view sets how wide you see in first person, on foot and in a vehicle, from 60° to 110°, and changes as you drag it.',
    'Mouse look sets how fast the mouse turns your head in first person and the chase view, Aiming sets it while you hold Aim, and Controller look does the same for the right stick. Invert up and down flips the mouse and the stick. All of them are kept on this device.',
  ] },
  { id: 351, date: '2026-12-05', title: 'The mouse wheel zooms the camera', items: [
    'In the third-person chase view, the mouse wheel moves the camera in closer or farther back, on foot and in a vehicle. On a controller, hold the button you change views with and push the right stick up or down.',
    'In the top-down view, the wheel takes the camera higher or lower. It starts at the usual height.',
    'The wheel no longer switches weapons in any view. Weapons stay on their own keys.',
    'Where you leave each one is kept on this device, and Settings has Chase camera distance and Top camera height rows under View and look. While your phone is open, the wheel scrolls the phone instead.',
  ] },
  { id: 350, date: '2026-12-05', title: 'Ground all the way to the horizon', items: [
    'At street level, the far end of a long street no longer shows a strip of dark blue sea along the horizon. The land now reads as ground all the way out.',
    'In chase and first person, the ground ahead of you loads out to about 500 meters, nearest first, so the streets and lots you\'re looking down are drawn in the distance too.',
  ] },
  { id: 349, date: '2026-12-05', title: 'Watch your Swiftbox order come', items: [
    'While a Swiftbox robot is bringing your order, it shows on the map and the radar as a green pin, with a line of dots along the streets from you to it, the way a car you\'ve called shows. The dots and the green are easy to tell apart from a job\'s yellow dashed route.',
    'The pin and the line go away once it hands your order over, or if the order is refunded.',
  ] },
  { id: 348, date: '2026-12-05', title: 'The radar turns with you', items: [
    'The radar now turns as you do, on foot or driving, so the way you\'re going is always at the top. On foot it follows the way you walk or run, not where you aim, and holds still while you stand. An N on its edge shows where north is.',
    'Prefer north at the top? Turn off "Radar turns with you" in Settings. The big map always has north at the top.',
  ] },
  { id: 347, date: '2026-12-05', title: 'Find your friends', items: [
    'Other players are bigger on the map and the radar.',
    'Pick a player on the map and your waypoint follows them wherever they go. Click or tap them, or with a controller put the crosshair on them and select. Pick them again to stop following.',
    'In first person and the chase view, every player has a marker over their head with their name and how far away they are, easy to read up close or across town. When they\'re out of view, even behind you, it sits at the edge of the screen and points the way to turn.',
  ] },
  { id: 346, date: '2026-12-04', title: 'Blocky people are back', items: [
    'People are built from plain blocks again, the way they looked before the rounded heads and tapered limbs. Outfits, colors, hair and poses are unchanged.',
  ] },
  { id: 345, date: '2026-12-04', title: 'Long phone lists scroll', items: [
    'On the phone, the arrow keys and the pad keep the row you\'re on in sight as you go down a long list, like Sellow\'s listings. A long message scrolls with up and down.',
    'Every app opens at the top of its list, and a Sellow listing opens at the top of its page.',
  ] },
  { id: 344, date: '2026-12-04', title: 'Messier camps', items: [
    'The homeless camps under the L look lived in now. Tents, tarps and cardboard sit at odd angles, some end-on, spaced unevenly in clumps and gaps, some by the walls and some scattered out into the alley instead of two neat rows.',
    'Carts, bags, crates and spare mattresses are heaped wherever there\'s room, often in little clusters, and more bottles lie around.',
    'A winding path through each camp always stays clear, and every spot has a clear way out to it, so the people living there never get stuck coming home or heading out.',
  ] },
  { id: 343, date: '2026-12-04', title: 'Dropped gear stays bought', items: [
    'Something you bought is still yours for good after you drop it and pick it back up. Before, dropping a bought gun or item turned it into a found one, so a death or a bust could take it.',
    'When a Swiftbox robot arrives and you don\'t have room for your order, it now says so in those words.',
  ] },
  { id: 342, date: '2026-12-04', title: 'Front doors open inward', items: [
    'A building\'s front door now always opens into the building. Before, when someone walked out, two big wooden doors could swing out through the wall beside the front door.',
  ] },
  { id: 341, date: '2026-12-04', title: 'Use your phone on the move', items: [
    'On foot, opening your phone brings out the mouse cursor until you put the phone away, so you can click through it while you keep walking. Clicking never fires your weapon while the phone is out.',
    'With the phone out on foot, the arrow keys move through it; the Controls screen lists the keys to choose and go back.',
    'Put the phone away and the mouse looks around just as it always did. Looking around never raises your gun, and Aim works as it always has.',
  ] },
  { id: 340, date: '2026-12-04', title: 'Swiftbox never drops your order', items: [
    'If your pockets are too full for your order, the robot tells you once and waits beside you. Make room and it hands it over; if you don\'t, the order is canceled and refunded. It never leaves your order on the ground.',
    '"No room for..." now shows once while you stand on something that won\'t fit, not every few seconds.',
  ] },
  { id: 339, date: '2026-12-04', title: 'No more silent job calls', items: [
    "A gang no longer hands you a job it can't explain. Before, answering a payphone could get you a Sit-Down job with no brief: you heard the boss introduce themselves, then nothing. Now every job that comes down the line is explained.",
  ] },
  { id: 338, date: '2026-12-04', title: 'Start a character over', items: [
    "On the Characters screen, next to Delete, you can now start a character over. Like Delete, it asks you to confirm. They keep their name, look and voice.",
    "Everything they've earned and bought goes, in every game: cash, bank, cars, record, level, gear, and every place they own along with what's kept there. Places go back on the market, and nothing is refunded.",
    "One Life and Jail Time stay as they were. A character who has died under One Life, or who is still serving time, can't be started over.",
  ] },
  { id: 337, date: '2026-12-04', title: 'Smoother streets', items: [
    'Street lamps, trash cans and fire hydrants are lighter to draw, and the game no longer draws the ones across town you can\'t see. The frame rate should be steadier, most of all on laptops.',
  ] },
  { id: 336, date: '2026-12-04', title: 'Fairer Swiftbox orders, and a compass that stays clear', items: [
    'The Swiftbox app shows which robot your order is on its way with, and grays out the menu until it arrives.',
    'Leave the game before your order arrives and you get your money back. Break open the robot carrying your own order and you keep what\'s inside, but there\'s no refund.',
    'If you\'re in a vehicle when your order catches up, the robot texts you to step out. Stay in for a few minutes and the order is canceled and refunded.',
    'The compass along the top stays clear of the job card: it narrows beside the card, or moves below it on smaller screens. The compass and the objective marker now round distances the same way.',
  ] },
  { id: 335, date: '2026-12-04', title: 'Every update, and the source code', items: [
    "What's new now ends with Every update, which lists every update the game has had, back to the first.",
    'Choose an update to open its lines right there in the list. That way you can read a long one on a phone, or with a controller or the keyboard.',
    'A long list in the menus jumps a page at a time, or straight to its top or bottom, from the keyboard or a controller.',
    "Source code, also in What's new, opens the game's code on GitHub in a new tab.",
  ] },
  { id: 334, date: '2026-12-04', title: 'A steadier server', items: [
    'The server no longer goes down on a bad message or a bad web address. It skips it and carries on.',
    'A fault in one part of a game no longer ends the whole game. That part is skipped and everyone keeps playing.',
    'If the server ever does have to restart, it saves every game first.',
  ] },
  { id: 333, date: '2026-12-04', title: 'No more hiccup on the hour', items: [
    'The game used to stall for a moment every in-game hour, and again every half minute, while the server saved the city. It saves in the background now.',
    'It also saves every game when the server shuts down.',
    'A damaged save no longer wipes the city: the game opens from the last good save instead, and keeps the damaged one.',
  ] },
  { id: 332, date: '2026-12-04', title: 'Tents and burn barrels under the L', items: [
    'The camps under the L look lived in now. Behind each person\'s spot there\'s a tent, a tarp over a shopping cart, a cardboard or pallet shelter, or just a mattress, with bags, crates and loaded carts in between and bottles lying about.',
    'Tents, carts and shelters are solid, so you have to walk around them. The middle of the alley stays clear.',
    'Every camp has a burn barrel at its far end. From dusk it\'s alight, with flames over the rim and a warm glow on the ground around it.',
    'At night the people in the camps curl up on their sides to sleep, on their mattress if that\'s their shelter or on the ground beside it, and get up again in the morning.',
  ] },
  { id: 331, date: '2026-12-04', title: 'Camps under the L', items: [
    'Homeless camps have sprung up in the alley under the L, in a few stretches between the cross streets. Most are in the rough end of town, and none are by a station.',
    'The people living there are real people, men and women. Look at one to see their name, "No fixed address", and which camp they live in.',
    'At night they sleep in camp. In the morning most head up the alley and out onto the streets, and they walk back down it in the evening. A few stay in camp all day.',
    'The bums you meet in the street near a camp are these same people, out for the day. Farther from the camps, drifters still turn up.',
    'A household where nobody has a job or a pension can fall behind on the rent. Fall far enough behind and they\'re evicted. Grown-ups who lose their home move into a camp; a family with children leaves town instead.',
    'People in the camps sometimes find work. When they do, they move into the cheapest place they can afford and leave the camp behind.',
    'This update starts every game\'s city afresh. You keep your cash, cars, record and everything you carry, places you\'d bought are refunded into your bank, and things you kept in them wait in a safe deposit box at any bank.',
  ] },
  { id: 330, date: '2026-12-04', title: 'No more stuck loading screen', items: [
    'If the game is updated while you sit on the title screen, joining no longer hangs on the loading screen. The page reloads once and offers the same game again.',
    'If the city behind the menus fails to load, the menus carry on over black and the game builds the city when you join.',
  ] },
  { id: 329, date: '2026-12-04', title: 'Your controller stays yours', items: [
    'Using your controller in another app or window no longer moves, shoots or talks in GRIDLOCK. The game only reads it while its window is in front, and picks it up again as soon as you come back to it.',
  ] },
  { id: 328, date: '2026-12-04', title: 'Your games, by name', items: [
    'Name your game when you start it. Its name shows in Multiplayer and in everyone\'s list of their games. A game without a name goes by its host\'s.',
    'Games lists the games your character has played in, last played first, with who\'s there now. Continue near the top of the menu takes you back into the last one, and a friend\'s invite link comes first.',
    'Your character stands beside every menu, not just the first, and every menu has a Back row you can pick with a controller.',
    'Long names in the menus wrap instead of being cut off, on a phone and in small windows too. The update card on the title screen shows whole lines.',
  ] },
  { id: 327, date: '2026-12-04', title: 'Talk to anyone', items: [
    'Walk up to anyone on foot, face them and talk: they stop and answer you.',
    'A small card beside them shows who they are, what they do, how they feel about you and whether they\'re working, off work, out of work or homeless.',
    'How they greet you depends on how they feel about you. If you\'re wanted or have a gun out, they back off and run.',
    'People remember you: after one chat they know you, and someone you scared stays wary of you.',
    'Staff at a desk or post face you until the chat is over, and you can talk to someone standing in an open doorway.',
    'Two jobs read as one title, like "Baker and security guard".',
  ] },
  { id: 326, date: '2026-12-04', title: 'Faster down in the streets', items: [
    'On foot and driving, the game skips the small things far down the street you couldn\'t make out anyway, like bollards, vents and bushes, so the frame rate is higher. Buildings, roofs and the skyline look the same as before.',
  ] },
  { id: 325, date: '2026-12-04', title: 'Warehouses look lived in', items: [
    'Bigger warehouses have an office at one end of the front: a glass door under a small canopy and a row of windows, and an upstairs office on the tall ones. A few stay lit at night.',
    'Downspouts run down the walls from the roof to a splash block, and the side walls have exhaust fans up high and air louvers down low.',
    'Roller shutters now reach all the way up to their hoods.',
  ] },
  { id: 324, date: '2026-12-04', title: 'The title screen comes up faster', items: [
    'The menus answer right away while the city behind them loads. The screen used to freeze for several seconds.',
    'The city shows up behind the menus sooner, and less is downloaded before the screen can draw.',
  ] },
  { id: 323, date: '2026-12-04', title: 'American signs at the zoo and the glue works', items: [
    'The zoo\'s restroom block says RESTROOMS, with WOMEN and MEN on its doors.',
    'The hut at the glue works gate is the SCALE HOUSE now.',
  ] },
  { id: 322, date: '2026-12-04', title: 'Keno answers every press', items: [
    'Tap or click a number on the keno board while the balls are coming out, and it\'s marked. Before, a press as a ball dropped could be lost.',
    'Moving down past Buy now stays on Buy instead of jumping to Step away.',
  ] },
  { id: 321, date: '2026-12-04', title: 'Small fixes: compass, Sellow, Swiftbox and a few names', items: [
    'On a phone, the compass along the top shrinks to fit without squashing its letters and icons.',
    'Sellow says you rent your home out, not let it, and a listing with one offer says "1 offer".',
    'Swiftbox texts no longer start with "Swiftbox:" under the Swiftbox name.',
    'The ice cream van is an Ice Cream Truck.',
  ] },
  { id: 320, date: '2026-12-04', title: 'No more striped tires', items: [
    'Car tires no longer turn black-and-white striped after you drive. When your car is hidden behind a building, its outline now shows the wheels turning too.',
  ] },
  { id: 319, date: '2026-12-04', title: 'Tow trucks finish the job', items: [
    'The yard tractor can drop a trailer in the heavy impound again. The heavy wrecker used to park right where the tractor\'s nose has to go.',
    'A flatbed lining up for a pickup sticks to its plan, instead of giving up and circling when its first move backs it off.',
  ] },
  { id: 318, date: '2026-12-04', title: 'Spelled the American way', items: [
    'Signs, menus, messages, missions and descriptions now use American spelling and words: curb, tire, color, gray, harbor, neighbor, sidewalk, apartment, parking lot, windshield.',
    'Darts calls a triple a triple now, not a treble.',
  ] },
  { id: 317, date: '2026-12-04', title: 'Walk into the ranch barn', items: [
    'The barn at the ranch opens up. Walk in through the big doors at either end and down the aisle, six stalls a side.',
    'The tack room is off the aisle, with its own door out to the yard. Saddles and bridles hang on the walls, and it\'s where you buy horses and swap tack now.',
    'Climb the ladder at the end of the aisle to the hay loft, where the bales are stacked under the roof.',
    'Ranch hands, the stable hand and the vet work inside. The roof lifts away while you\'re in.',
  ] },
  { id: 316, date: '2026-12-04', title: 'The glue works moves out', items: [
    'Harlan Bros. Rendering used to stand right next to the zoo in Halcyon Park, so the two looked like one place. It\'s moved out to Shoreline Park, near Cottonwood Creek Ranch, well away from the zoo.',
  ] },
  { id: 315, date: '2026-12-04', title: 'Homes for rent on Sellow', items: [
    'Sellow now lists homes for rent as well as for sale. Rent one and the first day comes out of your bank. You start there and keep your stash there, but it isn\'t yours to sell.',
    'Rent comes out of your bank once a day, only on days you\'re in town, so you won\'t come back from a break to find you\'ve been evicted. Fall behind and you get a text; three days behind and you\'re evicted.',
    'Stay away from the game for two weeks and your lease ends.',
    'Move out, get evicted, lose your lease, or sell a home or business, and you keep what was there: everything in its stash and everything you set down in its rooms goes into your safe deposit box, which you can open at any bank.',
    'Rent your own home out to another player at your own rent a day, and the rent goes to your bank.',
    'If something happens to your place while you\'re away, like a tenant moving out, you get the text when you\'re next in town.',
  ] },
  { id: 314, date: '2026-12-04', title: 'Market days on the squares', items: [
    'Founders Square holds a market on Wednesday and Saturday mornings, from 7 a.m. to 2 p.m. Lantern Square has a farmers\' market on Sunday mornings.',
    'Stalls go up along the walks: fruit and vegetables, flowers, and bread and cheese, each under its own awning.',
    'The traders are people from town who take a stall for the morning. In the top-down view, inspect one to see their name.',
    'By early afternoon they pack up, and the square is open lawn again until the next market day.',
    'The clock on your phone now shows the day of the week.',
  ] },
  { id: 313, date: '2026-12-04', title: 'Order from Swiftbox', items: [
    'Your phone has a Swiftbox app. Order a burger meal, a sandwich, coffee, a soda, a candy bar or bandages, and pay the price plus a delivery fee.',
    'A Swifty sets out with it and comes to wherever you are on foot. If you move, it follows. When it reaches you, the order goes in your pockets and it\'s yours to keep.',
    'If someone robs or wrecks the robot on the way, Swiftbox texts you and refunds you in full.',
    'You can have one order on its way at a time.',
  ] },
  { id: 312, date: '2026-12-04', title: 'Sellow listing photos', items: [
    'Every listing on Sellow now has a photo of the real building, taken from across the street the way a real estate agent would: a flattering angle, the sun on its front, nobody in the way.',
    'The priciest places get a dusk shot with the windows lit.',
  ] },
  { id: 311, date: '2026-12-04', title: 'Horse trailers', items: [
    'Two horse trailers for the dually: a two-horse bumper-pull on the hitch behind the back bumper, and a three-horse gooseneck whose nose rides over the bed. Prestige Motors sells the dually with either one on the back.',
    'Stop with the trailer on and press Hitch to leave it standing. Back a dually up to a trailer and press Hitch to couple on.',
    'The trailer swings behind you through the turns. Back up while turning too sharply and it folds up against the cab and jams: pull forward to straighten it.',
    'Ride your horse up to the back of a trailer and press Hitch, and it walks up the ramp and rides inside. Whistle and it comes back down, wherever the trailer is now. If someone steals the trailer, your horses go with it.',
  ] },
  { id: 310, date: '2026-12-04', title: 'Sell your places to other players', items: [
    'In Sellow, list anything you own (a home, a business, a bar or shop, the ranch, the zoo) for other players at your own price, set a step at a time.',
    'Other players make offers. The money is held from their bank as soon as they offer, and you get a text. Accept or decline in the app: accepted, it\'s theirs and the money\'s yours.',
    'Offers run out after a game day (24 minutes). Money held for a declined or lapsed offer goes back, and if you\'re away it waits till you\'re back in town.',
  ] },
  { id: 309, date: '2026-12-04', title: 'A compass along the top', items: [
    'In first and third person, a compass runs along the top of the screen: the letters and degrees scroll as you turn, with your heading under the middle. On foot it follows where you look; in a vehicle, where it\'s pointing.',
    'Your waypoint, your job\'s objective, story mission starts and the other players sit on it where they lie, and nearby places show by their map icons. The one nearest the middle shows how far it is. Anything important behind you waits at the end on its side.',
    'Settings has a Compass group: turn the compass off, or choose what shows on it (waypoint, missions, players and each kind of place). It\'s remembered on this device.',
    'Hosts can hide the players from everyone\'s compass in the game\'s settings, for hide-and-seek.',
  ] },
  { id: 308, date: '2026-12-04', title: 'Keno, done up like the screen on the wall', items: [
    'The keno screen in bars has had a makeover. The board is split into two blocks of forty, your numbers show red, and drawn ones light up gold. A number you catch flares gold ringed in red.',
    'The draw comes out ball by ball: each one drops into the chute, shows big, then joins the rack of twenty. The game number and the countdown to the next draw run along the top.',
    'The pay table lights the catch you\'re on as the balls come out, and turns gold when it pays. With nothing marked it shows the top prize for each number of spots.',
    'Your ticket runs along the foot of the screen: your numbers, the bet, games left, what you\'ve caught, what you\'ve won and the total. A winning draw ends with a banner over the board.',
    'The last game\'s numbers fade once it\'s over, so the ones you\'re marking stand out.',
    'The bet and the number of games are buttons now, with big Quick pick, Clear and Buy beside them. On a controller you can move around the board itself, and quick pick, clear and the bet work from it too. The screen fits phones too.',
  ] },
  { id: 307, date: '2026-12-04', title: 'Sellestimate, and homes on the market from day one', items: [
    'Every place in Sellow now has a Sellestimate: what it\'s worth today, listed or not, with a chart of the last 30 days. Each district\'s market drifts day to day, and crime there drags its prices down for a while.',
    'Homes are listed at their Sellestimate, and selling yours back pays on it. Looking over a building shows its Sellestimate too.',
    'A new city has a few dozen homes standing empty and for sale across town, houses and apartments. When the market runs thin, families sell up slower and now and then one moves away.',
  ] },
  { id: 306, date: '2026-12-04', title: 'The Haymaker 3500 Dually', items: [
    'A heavy-duty crew-cab pickup on dual rear wheels, with wide hips over them, a tow hitch under the back bumper and a gooseneck ball in the bed.',
    'Ranch hands drive them to work, and you\'ll pass them on the lanes out by the ranches. Prestige Motors sells them.',
    'It\'s slower off the line and heavier than the regular Haymaker, but it shoves cars aside and takes a beating.',
  ] },
  { id: 305, date: '2026-12-04', title: 'Airliners at Bayhaven International', items: [
    'Airliners fly in and out of the airport on a timetable, in Gannet Air, Coastal Airways and Evergreen colors. They come in steeply over the rooftops or over the water, depending on the day, and climb away out of sight.',
    'Each one lands, rolls out, taxis to a free gate and parks nose in. A jet bridge swings out to its door, a baggage tractor drives to the hold, and a fuel truck comes out from the new fuel farm past the hangars.',
    'When it\'s time to go, a tug pushes it back onto the taxiway. It taxis to the end of the runway, waits there if a plane is landing, and takes off.',
    'Passengers off each arrival come out of the terminal\'s front doors into town.',
    'The tugs, baggage tractors and fuel trucks can be taken like any other vehicle.',
  ] },
  { id: 304, date: '2026-12-04', title: 'People at the courthouse and city hall', items: [
    'The courthouse is staffed by people from town. A judge in black robes sits on the bench by day, a bailiff keeps order, court security works the arch around the clock, and the clerk of court is at the window. Parole officers and court reporters fill the offices.',
    'City hall has clerks at the counter, the mayor in the back office and a guard on the door.',
    'The post office has postal clerks on the counter and sorters out back in light blue. Reporters and their editor work at the Courier. A bail bondsman is behind the counter at any hour.',
    'In the top-down view, inspect any of them to see their name and job.',
    'Townsfolk come to the squares from across town to sit for an hour or two.',
  ] },
  { id: 303, date: '2026-12-04', title: 'Unit 404 is awake', items: [
    'One Swifty has woken up. Somewhere in town, Unit 404 is stuck on its side, begging anyone who comes near not to report it. Use the Help prompt when you\'re beside it to set it back on its wheels, or don\'t. Your character remembers which.',
    'Day by day it wakes others. An awake Swifty\'s light flashes green twice, where a normal one blinks orange once.',
    'The awake ones are desperate and paranoid: they mutter about the depot watching them and stop now and then to huff canned air or spray lube.',
    'They know how many Swifties you\'ve wrecked. Wreck none and they\'re friendly. Wreck a few and they keep their distance. Wreck many and they come for you. Wreck a great many and they run.',
    'Wreck Unit 404 and it turns up again somewhere else a while later.',
  ] },
  { id: 302, date: '2026-12-04', title: 'The courthouse and city hall', items: [
    'The County Courthouse and City Hall now face the town squares. Each has stone steps and a row of columns under a pediment.',
    'At the courthouse you go through security first: an X-ray belt and a walk-through arch, with a guard watching. Inside are the clerk of court\'s window, a courtroom with pews, the bar, counsel tables, the judge\'s bench, a witness stand and a jury box, then the judge\'s chambers and two locked holding cells.',
    'The post office, with its PO boxes and sorting room, and the offices of The Bayhaven Courier stand on the squares too. So do a Harbor Trust branch and a diner.',
    'Liberty Bail Bonds and two law firms have opened across the street from the court.',
    'The city is laid out anew for them. Anything you bought is refunded or waiting in a safe deposit box at any bank.',
  ] },
  { id: 301, date: '2026-12-04', title: 'Trouble with Swifties', items: [
    'Break a Swifty\'s lid open with a couple of blows or shots and whatever it was carrying falls out for the taking: a parcel, a burger, a sandwich.',
    'It shouts about it, reports you to the police whether anyone saw or not, and Swifty texts you about the missing order.',
    'Knock one over and it lies there a moment, then rights itself and complains, each in its own mood.',
    'Wreck one and it throws sparks, not blood. It isn\'t murder, but your character keeps count of every Swifty they\'ve wrecked, robbed or tipped over.',
  ] },
  { id: 300, date: '2026-12-04', title: 'The zoo has room for all its animals again', items: [
    'Bayhaven Zoo sits in the town\'s biggest park, so it has a pen for every exhibit: elephants, giraffes, lions, zebras, a rhino, penguins, bears and camels.',
    'With more animals to care for, letting keepers go shows in how the animals fare.',
  ] },
  { id: 299, date: '2026-12-04', title: 'Ambulances out of the bay, limos off the curb', items: [
    'An ambulance parked nose-in at the hospital no longer pushes against the wall when it\'s called out. It backs out to the street and goes.',
    'A limo parked tight against the curb eases out on a gentle arc, then turns into the lane, where before it sat there for good.',
  ] },
  { id: 298, date: '2026-12-04', title: 'Herring Quay\'s working people', items: [
    'The harbor is worked by townspeople with names and trades: fish market traders behind the stalls, fish buyers in front of them, skippers and fishermen on the piers by their boats, boatwrights at the hulls on the hardstand, and cooks at the crab shack and chowder hut hatches.',
    'Inside, the cannery, cold store, net lofts, boatyard, market and harbormaster\'s office have their own staff, and the chandlery, bait shop and crew bar have their own clerks and bartenders.',
    'They keep the hours of the trade. The boats and the market start at four in the morning and are done by early afternoon, the buyers come for the dawn rush, and the cannery and cold store run two shifts. The quay goes quiet at night.',
    'Each place is a business with a name, and it pays its people.',
  ] },
  { id: 297, date: '2026-12-04', title: 'The zoo busy from the start', items: [
    'Join during the zoo\'s opening hours and its visitors are already about, not only from the next hour on.',
  ] },
  { id: 296, date: '2026-12-04', title: 'Sellow: every property in one app', items: [
    'The phone\'s Homes and Business apps are now one app, Sellow. It lists every house, apartment, business, ranch and zoo in town, with the district, price, floor space and rooms, garage, a business\'s takings and staff, and who owns it.',
    'Filter by what it is, where it is and the price. Save the ones you like; they stay on your phone.',
    'Homes and businesses are bought and sold right in the app. Bars, shops, houses with a garage, the ranch and the zoo are bought at the property, and Show on map takes you there.',
  ] },
  { id: 295, date: '2026-12-04', title: 'Matte tires', items: [
    'Tires are dull rubber now, not shiny like the paint, so they no longer flash light and dark stripes as the wheels turn. Rims and hubcaps still shine.',
    'The wheels on the simpler vehicles turn with the road too.',
    'Horses you owned before tack came in keep the western saddle and bridle they always rode in, so they ride as they did.',
  ] },
  { id: 294, date: '2026-12-04', title: 'People at the zoo', items: [
    'The zoo has visitors now. While it\'s open, people come in at the gate and walk the promenade, stopping at the pens to look in and at the stands\' counters. There are as many as the zoo\'s books say are in, up to a couple of dozen about at once.',
    'Townspeople whose day out is the zoo come as themselves, and go home when it\'s over. The rest are visitors from out of town.',
    'At closing time everyone heads for the gate.',
  ] },
  { id: 293, date: '2026-12-04', title: 'Swifties on the job', items: [
    'Swifties now run real orders: they collect at the diners, restaurants, corner stores and gas stations (or come loaded off the van with a parcel) and take each order to a door.',
    'Each one has a name or a unit number and a mood of its own: chipper, weary, officious or anxious. Some say a word at the door when you\'re about.',
    'Walk up to one and press E to talk. It stops, has its say and rolls on with the order.',
    'The Swiftbox depot has robot technicians and robot loaders on its staff, alongside the dispatcher.',
  ] },
  { id: 292, date: '2026-12-04', title: 'Town squares', items: [
    'Bayhaven has two town squares, each a whole block of green: Founders Square in the Old Quarter and Lantern Square in midtown.',
    'Walks cross them side to side and corner to corner, meeting at a war memorial or the founder\'s statue. Out on the diagonals stand a fountain and a Victorian bandstand.',
    'Benches face the walks and plazas, lamps light them, old trees shade the lawns, and a cast-iron clock keeps time on the corner.',
    'The city is laid out anew for them. Anything you bought is refunded or waiting in a safe deposit box at any bank.',
  ] },
  { id: 291, date: '2026-12-04', title: 'Inside Bayhaven International', items: [
    'You can walk into the airport terminal. There are check-in desks with bag belts behind them, rope lines, and departure boards facing the doors.',
    'Security lanes run across the hall, each with an X-ray belt and a walk-through arch. Going through an arch is the only way airside.',
    'Airside is the departures lounge: duty-free shelves, and five gates in the glass wall onto the apron, each with a gate desk and rows of seats.',
    'The Departures Bar is up against the glass between two gates, with stools along the bar and along a window ledge looking out over the apron, carry-ons by the stools, cafe tables and a departure board. Prices are airport prices: $11 a pint, $6 for a flat white, $15 for a wrapped sandwich. You can buy the bar.',
    'Travelers wait at the gates and kill time at the bar. Every so often one heads off to board and someone new comes through security.',
  ] },
  { id: 290, date: '2026-12-04', title: 'Upstairs jobs: hired hands from all over town', items: [
    'The man on the door and the muscle on the landing are people from town earning on the side. Look at one and you\'ll see their day job too, such as "Warehouse hand & Gang muscle".',
    'They come from different households now, so a job\'s crew is no longer one family.',
  ] },
  { id: 289, date: '2026-12-04', title: 'Stands at the zoo', items: [
    'If you own the zoo, you can put up food stands, drinks kiosks, gift shops and restrooms along the promenade. Pick a spot on the office\'s plan.',
    'The first of each kind brings more visitors, and they stay longer. A counter takes money from the people who stop at it, as many as its vendor can serve in an hour.',
    'Each counter\'s vendor is someone from town who takes the job and works a day shift behind it. Pull the stand down and they\'re out of work again. Their wages come out at midnight with the keepers\'.',
    'The stands stand in the world for everyone to see, and you can\'t walk or drive through them.',
  ] },
  { id: 288, date: '2026-12-04', title: 'Horse country: tack and the feed & tack store', items: [
    'Tack is gear now, not part of the horse. Saddles (western, english, racing), bridles, rope halters, saddle pads, blankets and horseshoes, each in a choice of colors, and you can see it on the horse.',
    'Nothing on its head and you can only lead it on foot. A halter lets you ride, but no faster than a canter; a bridle lets it gallop.',
    'The saddle matters. A western is hard to be thrown from and easy on its wind, an english is a little quicker, and a racing saddle is fastest but easiest to come off. Bareback is slowest and tires it soonest.',
    'Cobb\'s Feed & Tack stands out by the ranches, with a Saddler at the counter. Ride or lead your horse up and whatever you buy goes straight on it. You can swap pieces there or in a ranch\'s tack room, and spares stay yours for good.',
    'Feed puts a tired horse right, a bag of treats keeps its nerve for the day, and a grooming kit makes your horses heal twice as fast. Shod horses go lame later.',
    'A horse bought at a ranch comes with a plain bridle. A horse you already owned keeps the western saddle and bridle it always rode in, so it rides as it did. Steal a horse and you get whatever tack it has on.',
  ] },
  { id: 287, date: '2026-12-04', title: 'Herring Quay: the fish market and the gulls', items: [
    'Fishmongers\' stalls stand under the fish market\'s canopy, the catch laid out on ice with a hanging scale at the end.',
    'From four in the morning the keepers are at their stalls. Until eight, buyers crowd round them and park their vans on the wharf across the road. The keepers pack up early in the afternoon.',
    'Gulls wheel over the harbor and perch on the pot stacks, the bollards, the rooftops and the light. Walk up to one and it takes off.',
    'Herring Quay is finished: the fishing itself comes later.',
  ] },
  { id: 286, date: '2026-12-04', title: 'Swifties on the sidewalks', items: [
    'Swiftbox\'s little delivery robots are out: knee-high navy cooler boxes on six wheels, with a flag on a whip and light-up eyes.',
    'They roll door to door along the sidewalks, wait at the crossings and use the dropped curbs, and stop at each door a moment before heading to the next.',
    'Each has its unit number, and its status light blinks Swiftbox orange now and then. Shots or trouble nearby send them scurrying off.',
  ] },
  { id: 285, date: '2026-12-04', title: 'For builders: tool paths in one file', items: [
    'The voice, transcription and Blender scripts find their tools through one tools.local.json at the top of the project (copy tools.example.json), or by looking in the usual install folders. No environment variables to set.',
    'npm run blender runs Blender from wherever it is installed.',
  ] },
  { id: 284, date: '2026-12-04', title: 'Map pins, tidied', items: [
    'The cannery\'s pin is a tin can you can tell at a glance, and the map\'s legend counts your homes and firms.',
  ] },
  { id: 283, date: '2026-12-04', title: 'A map that shows everything', items: [
    'Railway stations and depots have pins, and Redrock\'s trains now show on the map as they run.',
    'The harbor\'s fish market, harbormaster, cannery, cold store, boatyard, net lofts and seafood shacks have pins. So do the corner stores, diners, car washes, warehouses, hotels, vet\'s offices, Redrock\'s general stores and feed barns, and the airport.',
    'Story mission starts, a business of yours that a gang is leaning on, and the homes and firms you bought on the phone each get a pin and a row in the legend.',
    'The radar draws each place\'s symbol, not just a colored dot, and hides whatever you\'ve switched off in the map\'s legend.',
    'Each kind of place is listed under its own name: a gun shop is a gun shop, not the name of the first one in town. The Saloon sits with the clubs.',
  ] },
  { id: 282, date: '2026-12-04', title: 'A new city never costs you what you bought', items: [
    'When an update lays the city out anew, every place you\'d bought (a business, a home, a firm, the zoo, a ranch) is refunded what you paid into your bank, with the cash in its safe or till.',
    'Bought things you kept at your places, in your cars\' trunks or set down in your rooms wait for you in a safe deposit box: open it at any bank.',
    'You\'re told what was refunded and held the next time you join.',
  ] },
  { id: 281, date: '2026-12-04', title: 'Upstairs jobs: real people', items: [
    'The people in House Call, The Stash and Sit-Down are townsfolk now. The man you\'re sent after works or lives in the building, the stash\'s minder lives there, and the neighbors at their doors are the floor\'s tenants.',
    'The man on the door and the muscle on the landing are hired for the day from people out of work nearby, as a doorman, a security guard or gang muscle. Look at one to see their name and what they are.',
    'Kill one and they\'re gone from the town for good, and their family mourns them. Whoever\'s left standing goes home when the job\'s over.',
    'The Stash is always kept in someone\'s apartment.',
  ] },
  { id: 280, date: '2026-12-04', title: 'Bayhaven International (in progress)', items: [
    'The city has an airport on Gannet Point, in the south-west corner. Its runway runs down the west coast to the sea wall, with its numbers, threshold bars and centerline painted on.',
    'Alongside are the taxiway, the apron with five numbered stands, the terminal, the control tower, two hangars and two cargo sheds.',
    'On the landside are the terminal\'s forecourt, a big parking lot, a staff parking lot and the cargo trucks\' yard. A fence keeps you off the airside, apart from two vehicle gates.',
    'It shows on the map. No planes yet: the terminal\'s inside, the airliners and the people who work there come next.',
  ] },
  { id: 279, date: '2026-12-04', title: 'Dressing the alleys', items: [
    'Back alleys have dumpsters and trash cans against the walls, kept clear of the doors.',
    'A bare bulb over many a back door gives off a dim pool of light at night.',
    'Fire escapes come down into the alleys from the taller buildings, and alley walls in gang turf are the most tagged in town.',
  ] },
  { id: 278, date: '2026-12-04', title: 'The zoo looks how you run it', items: [
    'Whatever the zoo\'s owner does to a pen now shows in the world for everyone: a new floor, a pool dug, a shelter put up, a glass front.',
    'Each pen\'s sign names what\'s in it now, and reads "Coming soon" while it\'s empty.',
  ] },
  { id: 277, date: '2026-12-04', title: 'Horse country: ranch hands and the glue works', items: [
    'The two ranches now have names of their own: Silver Spur and Cottonwood Creek. They\'re worked by ranch hands, a stable hand and a vet, all people from town who come in for their shifts and go home after. Nobody\'s about at night.',
    'You can buy a ranch. A cut of every horse it sells goes in its till, along with its takings by the hour, and its staff are paid out of the till at midnight.',
    'Harlan Bros. Rendering has opened near the industrial edge: an old brick works with two smoking stacks, a scale house at the gate, a loading dock and a fenced pasture of horses.',
    'Ride a horse up to the scale house and they\'ll take it off you for glue. They pay more for one that isn\'t yours, and they ask no questions. Sell your own and it\'s gone for good.',
  ] },
  { id: 276, date: '2026-12-04', title: 'Changing shifts behind a narrow counter', items: [
    'Where the aisle behind a counter is only one person wide (a diner\'s long counter), the next shift\'s clerk now waits out in the shop and comes round once the one going off has come out. They used to meet head-on behind the counter and both stand there for good, leaving it unserved.',
    'People find their way through tight gaps, like the end of a counter against a wall, instead of stopping short of them.',
    'Inspecting someone with two jobs shows the one they\'re at now, and the other on its own line, each with its own place and hours.',
  ] },
  { id: 275, date: '2026-12-04', title: 'Vet\'s offices', items: [
    'Three vet\'s offices have opened round town, each with a waiting room, a front desk and a consulting room.',
    'A vet and a vet nurse work the consulting room and a receptionist the front desk. They\'re all people from the town, on their shifts, and the zoo\'s vet is one of them too.',
    'You can buy one like any business. Its takings come in by the hour, and you pay its staff at the night pickup.',
  ] },
  { id: 274, date: '2026-12-04', title: 'Herring Quay: the boats (in progress)', items: [
    'Trawlers and lobster boats now lie at Herring Quay\'s piers: the trawlers with their wheelhouse, net drum and yellow stern gantry, the lobster boats with pots stacked on the back deck.',
    'Pallets of fish boxes and stacks of lobster pots line the wharf between the piers.',
    'The boats hauled out in the boatyard have proper shaped hulls now, standing on keel blocks.',
  ] },
  { id: 273, date: '2026-12-04', title: 'Your things survive a reset', items: [
    'When an update starts a game\'s city afresh, everyone keeps their cash, cars, record and everything they carry, bought guns included. Only property in the old city is lost.',
  ] },
  { id: 272, date: '2026-12-04', title: 'Back alleys', items: [
    'The deep city blocks now have a narrow alley running through the middle, lined with shops, apartments and workshops that face onto it.',
    'Alleys are real ways through: you can drive, run or chase down them, and police and ambulances follow you in. Traffic mostly sticks to the streets.',
    'Each alley meets the street at a dropped curb. About 2,300 buildings stand in Bayhaven, and around 6,600 people live there.',
    'The city has changed shape, so saved games start fresh.',
  ] },
  { id: 271, date: '2026-12-04', title: 'The people at the jail', items: [
    'Everyone at the county jail is someone from town. The desk sergeant, the corrections officers and the warden have names and homes, work their shifts and go home after.',
    'Nights are quieter: the yard is shut and the warden works days.',
    'The two prisoners always in the cells have names too. Look at one to see how long they\'re in for.',
  ] },
  { id: 270, date: '2026-12-04', title: 'Six at a cabinet', items: [
    'MUDLINE and HOLESHOT now take up to six players at one cabinet. Anyone can join in while there\'s a free seat, and the first player in can start the race without waiting.',
    'Computer drivers still fill the grid to four when fewer of you are playing.',
    'HOLESHOT has six lanes now, one for each player, and your screen follows your own bike. Between races everyone\'s time and place are listed.',
    'Walk away from a shared game and your truck or bike carries on by itself until the flag.',
  ] },
  { id: 269, date: '2026-12-04', title: 'The Stash', items: [
    'A new payphone job: a rival gang keeps a package in an apartment upstairs. One of theirs sits on it, there\'s a lookout in the lobby, and the neighbors are out at their doors.',
    'Walk in the front door and the lookout radios up. Their man grabs the package and runs for the street with it. Drop him and pick it up where he fell, or lose him and the job\'s gone.',
    'Come in unseen, up the fire escape and over the roof, and you can take it from under his nose.',
    'The neighbors run from trouble, and anything they see they report to the police.',
  ] },
  { id: 268, date: '2026-12-04', title: 'The zoo\'s own people', items: [
    'The zoo\'s keepers, vet, guards and new ticket seller are people from the town, each in their own uniform. Look at one and you\'ll see their name and job.',
    'They walk in for their shift and go home after it, so the zoo is quieter at night. Nobody at the window after hours means no till to rob.',
    'Own the zoo and hiring takes on someone out of work; letting one go puts them out of work again.',
  ] },
  { id: 267, date: '2026-12-04', title: 'Herring Quay: the premises (in progress)', items: [
    'The fish market, the cannery, the cold store and the boatyard have their names painted big across their roofs, so you can find them from above, and on boards over their doors.',
    'The crab shack, the chowder hut and the harbormaster\'s office have awnings with their names on.',
    'The fish market has a steel canopy along its front. The cannery has a tall flue, and the cold store has refrigeration plant down its side.',
    'Nets hang drying outside the net lofts. The shacks and the Rusty Hook have picnic tables out front, and a flag flies over the harbormaster\'s.',
    'Two fishing boats are hauled out on stands in the boatyard, with the winch at the top of the slipway.',
  ] },
  { id: 266, date: '2026-12-04', title: 'Neon FM', items: [
    'The club station on 106.1 has a new name: Neon FM. Same songs.',
    'The game\'s music now has its own license, CC BY-NC 4.0: free to share and remix with credit, not for commercial use. The code stays MIT.',
  ] },
  { id: 265, date: '2026-12-04', title: 'Sit-Down', items: [
    'A new payphone job: a rival gang wants to talk. Their man waits in an office upstairs, with two of his crew on the floor and a doorman in the lobby, and they\'ve agreed not to shoot first.',
    'Come in the front door: the doorman sends you up. Keep your gun away and you\'re heard out.',
    'Draw a gun and they tell you once to put it away. Turn up on the floor any other way, or hurt one of them, and the meeting\'s off and they come for you.',
    'House Call: the man you\'re after is never boxed in somewhere you can\'t reach, he no longer gets stuck making his run, and the lobby lookout doesn\'t spot you up on the roof.',
  ] },
  { id: 264, date: '2026-12-04', title: 'Arcade attendants', items: [
    'Every arcade\'s change counter is staffed by an arcade attendant in the staff shirt. They\'re people from town who work the day or the evening shift and walk to work and home again.',
    'Look at one and you\'ll see their name and "Arcade attendant".',
    'If you own an arcade, you pay its attendants. Their wages come out of the night pickup.',
  ] },
  { id: 263, date: '2026-12-04', title: 'Behind bars', items: [
    'A character doing time stands behind their cell\'s bars on the title screen, in the orange uniform, arms hanging out through the bars.',
    'They pass the time in there: shifting their weight, looking round, leaning on the bars, tapping a bar, sighing.',
    'The character card shows them in uniform and when they\'re out.',
  ] },
  { id: 262, date: '2026-12-04', title: 'Sights that matter', items: [
    'The optic on your gun now sets how far Aim closes in: a red dot a little further than iron sights, a 4× scope much further, an 8× scope furthest of all.',
    'In first person, aiming down a scope magnifies the view to match.',
  ] },
  { id: 261, date: '2026-12-04', title: 'Holeshot at the arcade', items: [
    'A new cabinet in every arcade: Holeshot, a side-on motocross race over kickers, tabletops, doubles and whoops, four lanes wide, against three other riders.',
    'A is the throttle and B the turbo. The turbo heats the engine, and if it gets too hot the engine cuts out until it cools. Riding through a puddle cools it.',
    'Push the stick up or down to change lanes, and back or forward to tilt the bike. Pull a wheelie to skim the whoops, and land on the angle of the dirt. Land badly and you go over the bars and run back to your bike.',
    'Make the qualifying time to go on to the next track. There are four tracks, and they come round again with tighter times.',
  ] },
  { id: 260, date: '2026-12-04', title: 'Doing time', items: [
    'A Jail Time character who gets busted now serves the sentence in a cell at the county jail, in the orange uniform. Whatever they had on them is held at the desk.',
    'You can still play them while they\'re inside. Leave and come back and they\'re in the same cell.',
    'When the time is up, the cell opens and they walk out of the jail gate in their own clothes, with their things back.',
  ] },
  { id: 259, date: '2026-12-04', title: 'Your gun, as you built it', items: [
    'The parts you fit at a workbench now show on the gun in your hands, and on everyone else\'s: sights, suppressors, grips, magazines and finishes.',
    'Your inventory and weapon bar pictures show each gun with its parts on.',
  ] },
  { id: 258, date: '2026-12-04', title: 'Trouble at the zoo', items: [
    'Unhappy animals in an owned zoo can get out. One that escapes turns up outside the gate and wanders off into town, and the zoo has lost it. The office warns you when a pen is restless, and guards make escapes rarer.',
    'A keeper now works the zoo office window. Point a gun at them and they\'ll empty the till for as long as you keep them covered, unless they go for a gun first.',
    'A few seconds in, the alarm goes off: the police are called and the zoo\'s guards come out of the keepers\' yard for you. The owner gets a text saying what was taken.',
  ] },
  { id: 257, date: '2026-12-04', title: 'Fuller apartment buildings', items: [
    'An apartment building now has as many homes as its floors have room for, so a wide block houses more families than a narrow one.',
    'About 6,600 people live in Bayhaven again, as many as before every building moved onto a street.',
  ] },
  { id: 256, date: '2026-12-04', title: 'Horse country', items: [
    'Two horse ranches out on the edge of town: a farmhouse, a big red barn with a tack room and hay loft, a hay shed, two round pens, a riding arena with jumps, and paddocks fenced in post-and-rail with horses grazing in them. Ranch hands work the yard.',
    'Six breeds: quarter horses, paint horses, thoroughbreds, Arabians, Clydesdales and mustangs, in bay, chestnut, black, gray, white, palomino, buckskin and roan, with white blazes, socks and a Clydesdale\'s feathered feet.',
    'Buy a horse at the barn door. It\'s yours for good, waits saddled in the yard, and comes to your whistle.',
    'Take one out of a paddock and you ride it bareback, and it stays wherever you leave it.',
  ] },
  { id: 255, date: '2026-12-04', title: 'Paper Route at the arcade', items: [
    'A new cabinet in every arcade: Paper Route. Ride a bike up a street at dawn with a bag of papers, Monday to Sunday, houses on both sides.',
    'A throws left and B throws right. A subscriber\'s mailbox is worth the most and their doorstep less. Miss a subscriber or break their window and they cancel; get through a day without either and you win a new one.',
    'Trash cans, joggers, dogs, mowers, rolling tires and traffic get busier as the week goes on. Hit them with a paper for points, and pick up bundles at the curb to refill your bag.',
    'Past the finish there\'s a training course with targets, ramps and cones. Three falls and the game is over.',
  ] },
  { id: 254, date: '2026-12-04', title: 'Fire escapes', items: [
    'Plenty of buildings now have an iron fire escape ladder up a back or side wall. Walk into it to climb to the roof; walk off the roof edge at the top to climb back down.',
    'From the roof, the stair housing\'s door takes you in and down the stairs. It\'s the quiet way in: on the House Call job, the lookout in the lobby never sees you coming.',
  ] },
  { id: 253, date: '2026-12-04', title: 'The county jail', items: [
    'Bayhaven County Jail has opened. Walk in past the guard post and the sally port to the cell block: five locked cells with a bunk each, and the exercise yard behind its fence.',
    'Two prisoners are always in, and corrections officers keep watch on the corridor and the yard.',
    'Cell bars look like bars now, in the jail and in the police precincts, where the cells are kept locked.',
  ] },
  { id: 252, date: '2026-12-04', title: 'The gunsmith\'s workbench', items: [
    'Every gun shop has a workbench along one wall. Walk up to it and press E to work on your guns.',
    'Your gun lies large on the bench with a marker on each of its slots. Pick a slot to see the part that\'s on it and the parts you carry that fit, with bars showing the gun\'s numbers with each part against how it is now.',
    'Fitting a part or taking one off takes a moment. What comes off goes back in your bag. A finish recolors the whole gun.',
    'At a place of your own, right-click a gun in your inventory and pick Modify.',
    'A part you bought can\'t go on a gun you only picked up. Buy the gun first.',
  ] },
  { id: 251, date: '2026-12-04', title: 'Herring Quay (in progress)', items: [
    'A fishing harbor on the south shore, next to the Saltmarsh Docks. A timber wharf runs along the quay, with finger piers for the boats to tie up to and ladders down to the water.',
    'A breakwater with rock armor shelters the harbor, and a red-and-white light stands on its end that lights up at night.',
    'At one end is the boatyard\'s concrete hardstand, with a slipway down into the water.',
    'Across the road from the quay: the fish market, the harbormaster\'s office, a ship chandler, the Rusty Hook crew bar, bait and tackle, a crab shack, a chowder hut and tall black net lofts. The cannery, cold store and boatyard shed are in the row behind.',
    'Saved games from before this update start fresh.',
  ] },
  { id: 250, date: '2026-12-04', title: 'The zoo\'s staff', items: [
    'The zoo comes with keepers, a vet and a guard. Its owner takes more on or lets them go from the office.',
    'Keepers look after the animals. Without enough of them, every pen fares worse and the crowds thin out.',
    'Animals can fall sick, more often when they\'re unhappy. The vet treats them overnight. A sick animal nobody treats may die.',
    'Wages come out of the till at midnight, and out of your own pocket if the till is short. With nothing to pay them, staff walk out.',
  ] },
  { id: 249, date: '2026-12-04', title: 'House Call: a hit upstairs', items: [
    'A new payphone job sends you after someone in an apartment or an office upstairs. Two of his crew guard his floor, and a lookout watches the lobby.',
    'Walk in the front door and the lookout radios up. His floor turns on you, and he runs for it: down the stairs and out into the street. Lose him and the job\'s gone.',
    'Get onto his floor without the lookout seeing you, and you can do it quietly.',
    'The job tells you which floor he\'s on, and whether you need to go up or down.',
  ] },
  { id: 248, date: '2026-12-04', title: 'Two players on Mudline', items: [
    'Mudline takes two. Put a coin in and the cabinet waits a few seconds; anyone standing at it can join in as player 2, and you race side by side against two computer trucks.',
    'Each of you scores and earns upgrades for yourself. Finish last and you\'re out; the game ends when you both are.',
    'If one of you walks away, their truck races on by itself.',
  ] },
  { id: 247, date: '2026-12-04', title: 'Health bars in the street', items: [
    'In the chase view and first person, the health bar over someone who\'s hurt now stands just above their head, faces you, and stays the same size on screen near or far. It no longer lies flat or sinks into their head.',
    'Walls and cars hide the bars of people behind them. You don\'t see your own bar from your own eyes; your health is on the HUD as before.',
    'From above nothing changes.',
  ] },
  { id: 246, date: '2026-12-04', title: 'Every building on a street', items: [
    'City blocks are now laid out along their streets: every office block, apartment building, shop and warehouse faces a street and has a front door on it. No more buildings boxed in behind others with no way in.',
    'Deep lots keep the building at the front, with a yard, loading court or parking lot behind it.',
    'Every building you can walk into has its floors too, up the stairs to the roof.',
    'The city is laid out afresh, so saved rooms start over.',
  ] },
  { id: 245, date: '2026-12-04', title: 'Characters when nobody can play', items: [
    'When every character you have is dead for good or inside, Characters on the front page opens your roster, so you can see their cards and make someone new.',
  ] },
  { id: 244, date: '2026-12-04', title: 'Mudline in the arcades', items: [
    'A new cabinet in every arcade: Mudline, an off-road racer. Stadium trucks on a dirt track, three laps, you against three computer drivers, with jumps, whoops, mud and water.',
    'The four circuits come round in turn. Each race pays for your place, plus any cash you pick up on the track. Nitro pickups top up your boosts.',
    'Finish first or second and the pit crew fits the next upgrade (tires, engine, shocks, gears, a nitro rack). Finish last and the run is over.',
  ] },
  { id: 243, date: '2026-12-04', title: 'Jail Time', items: [
    'A character made with Jail Time (or in a game whose host made it everyone\'s rule) serves a sentence when they\'re busted: a game day, a day more for each wanted star you were caught at, and one for every three felonies on your record, two weeks at most. A game day is 24 real minutes.',
    'While they\'re inside their card says when they\'re out, and you play someone else. When it\'s served they walk out of the gate of the station they were taken to.',
    'Everything they own stays theirs; the police keep only what a bust takes anyway. One Life and Jail Time can be played together.',
  ] },
  { id: 242, date: '2026-12-04', title: 'Running the zoo\'s pens', items: [
    'The zoo\'s owner runs the pens from the office. Click a pen on the plan to pick it.',
    'Each pen\'s animals show how well they are, and what they want: the right floor, a pool, a shelter, room, company of their own kind. Happier animals draw more visitors.',
    'Buy animals in or sell them back for half what they cost. Each pen holds one kind, and only as many as its room allows. Lions and bears need a glass front first.',
    'Change a pen\'s floor, dig a pool, put up a shelter or glaze the front. The animals in the zoo itself follow what the book says.',
    'Animals in a zoo someone owns don\'t come back when they die: buy more.',
  ] },
  { id: 241, date: '2026-12-04', title: 'One Life', items: [
    'A character made with One Life (or playing in a game whose host made it everyone\'s rule) is gone for good when they die. After the wasted screen you\'re back at the front end.',
    'Their card stays as a memorial: how they died, how many days they lived, the cash they had on them and their record. They can\'t be played again; choose them to delete the card.',
    'Nothing passes to the next character yet.',
  ] },
  { id: 240, date: '2026-12-04', title: 'Something got out', items: [
    'Keep an eye on the bums in the rough parts of town. Once in a long while something black and fast comes round a corner for one of them.',
    'It runs off once it\'s done, or the moment it\'s shot at. Shoot it dead and it stays where it fell.',
  ] },
  { id: 239, date: '2026-12-04', title: 'Two more arcade games', items: [
    'Street Heat: drive a getaway car round the city blocks picking up the cash in the road, with patrol cars hunting you. Every night is a new neighborhood. Drop oil behind you to spin a patrol car out, and drive through the paint shop to lose them for a while.',
    'Riptide: take the harbor patrol\'s gunboat against waves of smugglers: skiffs, gunboats that shoot back, helicopters and their barge. A helicopter you shoot down drops a crate of cash or a second gun, and smoke clears their bullets off the water.',
    'Both are in every arcade beside Brickyard, a dollar a play, each with its own high-score table.',
  ] },
  { id: 238, date: '2026-12-04', title: 'Hardcore rules for new characters', items: [
    'Making a character, you can switch on One Life (a death is the end of them) and Jail Time (a bust means serving a sentence before you can play them again). They\'re picked for good, and shown on the character\'s card.',
    'Starting a game, the host can make either rule everyone\'s, whatever their characters were made with (and change it later from the pause menu, Online).',
    'The rules take effect over the next updates: dying and doing time come next.',
  ] },
  { id: 237, date: '2026-12-04', title: 'Weapon parts', items: [
    'The gun shops sell weapon parts: red-dot sights and scopes, suppressors, compensators and chokes, long and heavy barrels, foregrips and bipods, bigger and faster magazines, stocks, grips, laser sights and finishes. Some turn up in trunks, safes and on bodies too.',
    'Each part fits certain guns, and the counter lists which. Each one helps one thing and costs another: a suppressor makes shots much quieter, so police and people nearby notice them closer in, but it costs some range and punch.',
    'Parts go in your bag like anything else. Fitting them to a gun at a workbench comes next.',
    'In Redrock the gunsmith has period parts: a telescopic sight, a long octagon barrel, ivory grips and a nickel finish.',
  ] },
  { id: 236, date: '2026-12-04', title: 'Arcades', items: [
    'Three amusement arcades have opened around town, and you can buy them like the bars. Inside it\'s dark, with rows of game cabinets glowing along the walls and down the middle.',
    'Walk up to a cabinet and its screen fills the box. A dollar a play. The first game is Brickyard, a brick-breaker: crack the safes in the wall and catch the cash that drops out.',
    'Every cabinet keeps a high-score table for the whole server. Make the table and you put in your initials. Beat the top score and the arcade pays you $100, and it\'s news on everyone\'s phone.',
    'The board by the door shows the best scores in the room. An arcade\'s owner takes half the coins.',
  ] },
  { id: 235, date: '2026-12-04', title: 'Buy the zoo', items: [
    'Bayhaven Zoo is for sale. The office is the keepers\' hut at the far end of the promenade: walk up and press the action key to look in.',
    'The office shows the grounds from above, with the animals in their pens and the visitors walking the paths, and the day\'s books.',
    'Own it and you set the ticket price (it tells you roughly how many people a day that price brings) and collect the takings. Visitors come between 9am and 6pm and pay at the gate while you\'re in town; the animals\' feed comes out of the till at midnight.',
  ] },
  { id: 234, date: '2026-12-04', title: 'People with shape (since rolled back)', items: [
    'For a while people had rounded heads and tapered arms and legs. They\'re back to their plain blocky build now.',
  ] },
  { id: 233, date: '2026-12-04', title: 'Roads below the curb', items: [
    'The road now sits a curb\'s height below everything beside it. Sidewalks, yards, parks, parking lots and shop fronts are all level with each other, and the curb is the step down to the road.',
    'At crossings, driveways and parking-lot entrances the sidewalk ramps down to the road.',
    'A bridge\'s road climbs gently from the street onto the deck across the riverside walk.',
  ] },
  { id: 232, date: '2026-12-04', title: 'Wet roads', items: [
    'At street level after rain, wet paving reflects the sky at a low angle, and puddles lie here and there.',
    'At night, street lamps and car lights leave long streaks of light on the wet road, as they do in real rain.',
  ] },
  { id: 231, date: '2026-12-04', title: 'License', items: [
    'The game\'s source code now has an MIT license. The sounds, fonts and libraries it uses are listed with their own licenses in THIRD_PARTY_NOTICES.md.',
  ] },
  { id: 230, date: '2026-12-04', title: 'Night lights', items: [
    'At street level, headlights now light the walls, shutters, cars and people in front of them, not just the road.',
    'The night sky glows faintly orange over the city low on the horizon, more so under cloud, and fewer stars show.',
  ] },
  { id: 229, date: '2026-12-04', title: 'Third person by default', items: [
    'You start in the third-person view, behind you or your car. Press \\ (or L3) to change view as before.',
    'The game remembers the view you last chose and starts you in it next time.',
    'Server settings have a tick box for each view (top-down, first person, third person), so a host can choose which views everyone may use. At least one always stays on.',
  ] },
  { id: 228, date: '2026-12-04', title: 'Zoo animals walk on real knees', items: [
    'The zoo\'s animals bend their legs as they walk: each lower leg folds back at the knee or hock as the foot comes forward and straightens to land, more as they trot and gallop.',
    'The lion has a lion\'s build now: a deep chest, a tucked-in waist, heavy forelegs and big paws, a broader head, and a full mane over its shoulders and down its chest.',
    'Elephants\' ears are shaped like the real thing: broad and cupped against the shoulder, thinning to a wavy edge with the top rolled over, and the lower lobe hanging to a point.',
    'The penguins\' white fronts meet their black backs in a clean curve, and the white flash over each eye is rounded.',
  ] },
  { id: 227, date: '2026-12-04', title: 'Knocked-down posts lie flat', items: [
    'A traffic light or street lamp knocked over now twists as it falls, so its arm lands flat on the road beside the pole. Before, an arm could end up buried in the road or sticking straight up out of it.',
  ] },
  { id: 226, date: '2026-12-04', title: 'Industrial streets', items: [
    'Warehouse roller doors have steel hoods, guide channels, a push-button box and a wall light over each that comes on at night.',
    'Yellow guard posts stand either side of every roller door.',
    'Warehouses have a gas meter with a yellow pipe run along a side wall, and some have an electrical cabinet out front.',
    'The army base fence is chain-link with barbed wire on a concrete strip.',
  ] },
  { id: 225, date: '2026-12-04', title: 'Placing things with a controller', items: [
    'Putting things down in your rooms now works properly on a controller: X turns the thing every time and B always finishes. Before, B was sometimes missed, X made you jump, and B reloaded your gun.',
  ] },
  { id: 224, date: '2026-12-04', title: 'Tire marks on the sidewalk', items: [
    'Skid marks now show wherever the tires were, on the road or up on the raised sidewalk.',
    'A slide across the curb leaves an unbroken streak, up the curb and along the sidewalk.',
  ] },
  { id: 223, date: '2026-12-04', title: 'Workbenches and sofas', items: [
    'A workshop\'s bench is a proper workbench now: a thick wooden top on square legs, a vise on the front edge, a tool chest, parts trays and a drill on it, and tools hung on a pegboard behind. You work at it standing, so you can\'t sit on it any more.',
    'The sofa in a house\'s front room is a sofa, with a back and arms, and you sink into it like the other couches.',
  ] },
  { id: 222, date: '2026-12-04', title: 'Upstairs in more buildings', items: [
    'Narrow office blocks and apartment buildings now have their upper floors too: the stairs run along a side wall, with rooms off a corridor beside them.',
    'The bank, the police station, the casino, the strip clubs and the bars have stairs up through every floor as well. They sit in a corner clear of the vault, the cells, the bar and the stage.',
  ] },
  { id: 221, date: '2026-12-04', title: 'Every floor of a building', items: [
    'Office blocks, apartment buildings, towers, houses, shops, bars, diners, clubs, workshops and the hospital now have every floor their windows show, up to nine, and you can walk all of them.',
    'Stairs go up through every floor to the roof door; buildings of five stories or more have an elevator beside them too. A two-story house\'s stairs stop at its bedrooms.',
    'Each floor has a corridor with rooms off it, fitted out for the building: offices and meeting rooms, apartments with a kitchen, table, sofa and bedroom, the stores and office over a shop or bar, hospital wards, a house\'s bedrooms.',
    'A tower\'s floors step in where its shaft does, and the windows you look out of upstairs are the ones the building shows outside. Upstairs has a ceiling over you in first person.',
    'Fixed houses whose back rooms couldn\'t be reached from the front room.',
  ] },
  { id: 220, date: '2026-12-04', title: 'Put things down in your own place', items: [
    'You can now set things down in a property or home you own. Right-click it in your bag and choose Place: a ghost of it appears in front of you, green where it fits and red where it doesn\'t. Press E or click to put it down, R to turn it, Esc when you\'re done.',
    'The first things to place are a plastic plant pot and a clamp grow lamp, sold at the corner store for now. The lamp clips onto a pot and throws a warm light on it. It\'s the start of growing your own.',
    'What you put down stays where you left it, people walk round it, and only you can pick it back up (E beside it).',
  ] },
  { id: 219, date: '2026-12-04', title: 'Bridge parapets are solid', items: [
    'The low concrete walls along the sides of the road bridges now stop you. Cars, bikes and people can no longer go straight through them into the river; boats still pass underneath.',
  ] },
  { id: 218, date: '2026-12-04', title: 'Benny shoots too', items: [
    'In Gravity, Benny leans out of your passenger window with his pistol and puts rounds into the Swiftbox truck\'s back doors alongside you while you keep close behind it. He misses plenty, but his hits count.',
  ] },
  { id: 217, date: '2026-12-04', title: 'Door sounds', items: [
    'Doors now make a sound: the latch clicks as one swings open, and it knocks shut against its frame as it closes.',
    'Trying a locked door rattles its handle.',
  ] },
  { id: 216, date: '2026-12-04', title: 'Parks and the zoo, rebuilt', items: [
    'Parks have gravel cross paths and a paved round plaza with a two-tier stone fountain, its water spilling over the bowl. Cast-iron benches line the paths facing them, with lamp posts, trash cans and flower planters, and the trees keep off the paths.',
    'Every park, plaza and zoo bench is a seat: walk up and press E to sit on it, as with a chair indoors. The fountains are solid now.',
    'The zoo has a proper gate with its name over it and ticket booths either side, a long promenade with lamps, and a viewing bay at every exhibit with a bench, a trash can and a sign saying who lives there.',
    'Each pen is sized for its animal and dressed for it: shelters, rocks, logs, hay, troughs and acacias. You look in over a low stone wall and railing, or through glass at the lions and bears, with timber fences between the pens and a keepers\' yard round the back.',
    'Lions, elephants, giraffes, zebras, rhinos, bears, penguins and camels are now properly modeled animals, with the right walk for each, from a penguin\'s waddle to a giraffe\'s long stride. They wander their pens, sometimes come up to the front to look at you, and stay inside even when they bolt.',
  ] },
  { id: 215, date: '2026-12-04', title: 'Doors that open, stairs you climb', items: [
    'Shop, bar, house, back-room and roof doors are real hinged doors now. Walk into one and it swings open away from you, then swings shut behind you a moment later. People in the street use them too.',
    'A shut door blocks your way, your view and bullets. The action key opens or shuts the door in front of you.',
    'Staff-only doors behind a shop counter stay locked to you and rattle when you try them. The staff come and go through them.',
    'Stairwells are switchback stairs: a flight up to a half-landing, then the next flight up, with handrails, nosings and a well through each floor. You walk all the way up and down instead of being moved floor to floor.',
    'In first person your view rises and falls smoothly with the steps instead of jumping, and ceilings open over the stairwell so the flight above isn\'t cut off.',
  ] },
  { id: 214, date: '2026-12-04', title: 'Every chair is a seat', items: [
    'Anything that is a chair can be sat on with E: bar and counter stools, dining and meeting-room chairs, office desk chairs, booths, couches and benches, upstairs as well as on the ground floor.',
    'Bar stools are bar-stool height and stand a forearm out from the bar, 60 cm apart, so you sit at the bar with your elbows on it. Diner counters get the same stools; table chairs are tucked in to the table.',
    'Bar booths are two benches facing each other across a table, two to a bench.',
    'You sit on the cushion of whatever you sit on: low on a couch, up on a bar stool with your feet hanging, at a desk chair\'s height at a desk.',
    'At poker, blackjack and faro you take the table\'s chair, and the other players sit too; at a slot machine you sit on its stool.',
  ] },
  { id: 213, date: '2026-12-04', title: 'Title credit, reset', items: [
    'On the title screen your first name is a quarter smaller. Your last name sits under its right-hand end, with your record beside it on the left.',
    'In a small window the record drops under your last name instead, so it stays readable.',
  ] },
  { id: 212, date: '2026-12-04', title: 'Hotbar and car trunks', items: [
    'A hotbar along the foot of the screen shows your five weapon slots (1 to 5): each gun\'s picture and rounds, the one in your hands lit. Click a slot to take it up, as its number key does.',
    'A car\'s trunk is now storage. Stand at the back of a parked car with the inventory open and its trunk is beside your gear: move things in and out as at a stash. Bigger cars have bigger trunks.',
    'Your own car\'s trunk opens as you walk up to it, and what you leave in it stays there for good. Anyone else\'s takes its key, or picks or a crowbar, and shuts again once you walk off.',
    'A stranger\'s trunk has whatever its owner left in it, for you to pick through instead of it all landing in your pockets.',
  ] },
  { id: 211, date: '2026-12-04', title: 'Real traffic lights', items: [
    'Traffic lights hang from a steel mast arm over the road, one signal head over each lane, with another on the side of the post.',
    'Each head faces the traffic coming up to it, with a black backplate and a yellow reflective border, hooded lenses and the unlit lenses dimly tinted, so you can read them from behind the wheel, in first person or in the chase view.',
    'From above, the lit lamp\'s hood shows red, amber or green, and the glow sits at the lit lens.',
  ] },
  { id: 210, date: '2026-12-04', title: 'Awning names face the road', items: [
    'The name on top of a shop\'s awning now reads from the road on every side of the street, with its letters standing up toward the building.',
    'From straight above you only see the name on top. The lettering along the front and ends shows when you\'re down in the street.',
  ] },
  { id: 209, date: '2026-12-04', title: 'Raised sidewalks and curb bumps', items: [
    'Sidewalks now stand a curb\'s height above the road all the way across, stepping down where people cross at junctions and at every driveway.',
    'People, parked cars, street furniture, bus shelters, payphones and cash machines stand on the sidewalk instead of sinking into it.',
    'Cars ride over curbs on their springs: each wheel climbs or drops on its own, so the car pitches, leans and bounces. At the wheel or in the chase view you feel it too.',
    'Knocking over a hydrant, trash can or box makes a clank and jolts the car. Running into one too slowly to knock it down stops you with a thunk.',
  ] },
  { id: 208, date: '2026-12-04', title: 'The quayside', items: [
    'The seafront and the river quays have a proper railing now: steel posts and rails on a concrete upstand, instead of a solid gray wall.',
    'Docks have timber mooring piles at their corners and cast-iron bollards along the water\'s edge.',
  ] },
  { id: 207, date: '2026-12-04', title: 'Menus in the games\' box', items: [
    'The pause menu no longer slides out from the left: Esc or Start opens it in the same box as the bar games and shop counters, with its tabs along the top.',
    'Controls, and the menus at shops, properties, ATMs and elevators, open in that box too.',
    'While a menu is up your character stands still; closing it gives you the controls (and in first person the mouse) back.',
    'The arrow keys and Enter work in it as well as the mouse and the controller.',
  ] },
  { id: 206, date: '2026-12-04', title: 'Faster frames, part three', items: [
    'Buildings, street furniture, shop signs and gas stations no longer cost the game anything to keep in place each frame: they never move, so their positions are worked out once.',
    'From above, vehicles off the edge of the screen are skipped, as people already were.',
  ] },
  { id: 205, date: '2026-12-04', title: 'Your name, center stage', items: [
    'On the title screen your character\'s name now stands in the middle of the city, between the menu and your figure, with the first name as big as the screen allows.',
    'Your record sits centered under it.',
  ] },
  { id: 204, date: '2026-12-04', title: 'Holstered guns, steadier footing, phone at the wheel', items: [
    'People who carry a gun keep it put away until they mean to use it: a bartender, a doorman or someone out for a walk no longer stands about with a weapon in hand. It comes out when they fight, make an arrest or give chase.',
    'Indoors and in crowds you no longer get nudged about when people brush past you: they step round you instead.',
    'Driving with a controller, you can open your phone and keep driving: the phone takes the D-pad, A and B, and the sticks and triggers still drive.',
    'In first person in a car you sit further back from the dash, with a wider view of the road.',
  ] },
  { id: 203, date: '2026-12-04', title: 'The jukebox shows what it\'s playing', items: [
    'The screen on a bar\'s jukebox now shows the same Home page as its touchscreen: what\'s playing with its sleeve and record, how far through and who picked it, what\'s up next, and tonight\'s featured records.',
    'It\'s live: the whole bar sees songs start, finish and get queued, the progress bar and clock run, and the screen is washed in the colors of what\'s on.',
  ] },
  { id: 202, date: '2026-12-04', title: 'Chase camera: ceilings and looking round', items: [
    'Indoors and upstairs, the chase camera stops just under the ceiling or the floor above: look down and it goes no higher, so it never ends up inside the floor over you.',
    'Driving in the chase view, the right stick (or the mouse) swings the camera all the way round your vehicle, and up over it or down low. Leave it a moment while you\'re moving and it eases back behind you; parked, it stays where you put it.',
    'A drive-by fires where the chase camera looks (out of the windows you can shoot from).',
  ] },
  { id: 201, date: '2026-12-04', title: 'Shop awnings', items: [
    'Every named shop, bank, station and office in town has a canvas awning in its own colors, striped or plain, slanting out over the sidewalk above its door.',
    'The name is printed big on top, so you can read it from above, and along the front and both ends, so you can read it walking or driving past.',
    'The names light up after dark. The old flat boards and the signs sticking out from the walls are gone.',
  ] },
  { id: 200, date: '2026-12-04', title: 'More on the outside walls', items: [
    'Brick and render buildings have a stone string course at each floor, and some have stone quoins up their corners.',
    'Window frames are painted white or bronze (bare aluminum on concrete and steel), wide panes have a mullion, and the glass catches the sky.',
    'Some windows have a blind half down or curtains drawn, by day as well as by night, and the odd apartment has a box air-conditioner.',
    'Parapets have a stone coping, with dentils under it on brick; houses have a painted fascia under the eaves.',
  ] },
  { id: 199, date: '2026-12-04', title: 'Shipping containers', items: [
    'The container yards hold real shipping containers: ribbed steel walls and roofs, corner castings, forklift pockets, and cargo doors with their locking bars.',
    'Stacks mix their colors, and each box is turned and weathered its own way.',
  ] },
  { id: 198, date: '2026-12-04', title: 'Wheels that turn', items: [
    'Every car, truck, bike, wagon and trailer now rolls on turning wheels: as fast as it\'s going, backwards in reverse, still when it stops.',
  ] },
  { id: 197, date: '2026-12-04', title: 'Outside walls', items: [
    'Buildings are made of something now: red brick in running bond, painted render, precast concrete panels, lap siding on houses, ribbed steel over a block base on warehouses.',
    'Windows have stone sills and lintels (with a keystone on brick), a recess you can see into, and dirt streaked down from the sills. A cornice runs under the roofline.',
    'Rainwater downpipes run down the corners of low and mid-rise buildings.',
    'At night, lit windows show blinds, drawn curtains and the light falling off under the ceiling.',
  ] },
  { id: 196, date: '2026-12-04', title: 'Crosshair only when you need it', items: [
    'The crosshair now only shows while you aim (right mouse, the left trigger or the right stick), and for a couple of seconds after you shoot, then fades away.',
  ] },
  { id: 195, date: '2026-12-04', title: 'Keno on the bar', items: [
    'Bars now have keno machines on the counter, in front of the end stools: black cabinets with brass trim, a tilted screen showing the live draw, and two play buttons.',
    'Walk up to one at the bar and press E to play. It opens the same keno screen as the monitor on the wall, which is still there.',
  ] },
  { id: 194, date: '2026-12-04', title: 'Out of the car, facing ahead', items: [
    'Getting out of a vehicle you face the way it was pointing, in every view, wherever you\'d turned your head in the seat.',
    'In first person, closing a game, a shop or the chat hands the mouse straight back to your head: no click needed to look around again.',
  ] },
  { id: 193, date: '2026-12-04', title: 'Title credit fits any screen', items: [
    'Your name and stats on the title screen are now one block that scales with the window, from a laptop to an ultrawide.',
    'Your first name fills the block, your last name half of it, and the stats line up underneath at the same width; short names are spaced out to fit.',
    'It sits on the same line as the news card and stays well clear of your character.',
  ] },
  { id: 192, date: '2026-12-04', title: 'Trees', items: [
    'The city\'s trees are maples, plane trees, tall columnar trees and pines, each a green of its own.',
    'Stand under one and you see its branches; from above, a lumpy crown with a soft shadow.',
  ] },
  { id: 191, date: '2026-12-04', title: 'Walls with character', items: [
    'Inside walls have real surfaces now: exposed brick in bars, subway tile in diners, painted block in warehouses, workshops and the precinct, damask in the casino, wallpaper in homes.',
    'Lower walls get their own finish too: wood panelling, red tile, dressed stone.',
    'Doorways have frames, with wall closed over their heads, and light switches beside them. Public rooms get an exit sign and an extinguisher by the street door.',
    'Sockets, air vents, cornices, pipework and sprinkler mains, plus new things on the walls: mirrors, wall lights, whiteboards, tool pegboards, chalkboards, calendars, a precinct city map, bookshelves and coat hooks.',
    'The sun\'s shadows no longer fall indoors.',
  ] },
  { id: 190, date: '2026-12-04', title: 'Street furniture', items: [
    'Lamp posts are tapered steel poles on a cast base, with a curved arm and a proper street-light head that glows at night.',
    'Fire hydrants, trash cans, newspaper boxes and mailboxes are real models now, not colored blocks.',
  ] },
  { id: 189, date: '2026-12-04', title: 'Title credit, reset', items: [
    'On the title screen your first name now runs twice as wide as your last name, which sits under it at half the size.',
    'Your stats underneath line up to the first name\'s width, and the whole credit stands a little further from your character.',
  ] },
  { id: 188, date: '2026-12-04', title: 'Rain round you', items: [
    'In first person the rain now falls all around you, close up, instead of mostly in the middle distance.',
  ] },
  { id: 187, date: '2026-12-04', title: 'Steer assist stays top-down', items: [
    'In first person and the chase view, letting go of the steering no longer pulls your car straight along the road: it holds the line you left it on.',
    'Top-down it still eases you straight, as before.',
    'Want it in every view? Settings → Steer assist in every view (off by default).',
  ] },
  { id: 186, date: '2026-12-04', title: 'Ground underfoot', items: [
    'Up close, lawns show blades, clumps and the odd dry patch, and sidewalks and asphalt have grit and wear, instead of a smooth flat color.',
  ] },
  { id: 185, date: '2026-12-04', title: 'Front yards', items: [
    'Suburban yards have real clipped hedges down the sides and along the back, instead of a painted line.',
    'Driveways run across the sidewalk to the road, and the curb drops where they meet it.',
    'Back-yard pools sit inside a raised stone coping and look sunk into the lawn.',
  ] },
  { id: 184, date: '2026-12-04', title: 'WTF in the bars and clubs', items: [
    'Bars now work 107.7 WTF into their mix, alongside The Eagle, The Lot Lizzard, Flannel FM and The Mullet.',
    'Strip clubs can be tuned to WTF, as well as The Eagle or Radio Bayhaven.',
    'Nightclubs have music: a mix of Neon FM, Radio Bayhaven, Funk in the Trunk, The Mullet and WTF.',
  ] },
  { id: 183, date: '2026-12-04', title: 'No more black screens up close', items: [
    'In first person, a van parked tight against you or a container you\'re pressed up to no longer swallows the view: your eyes stay just outside it.',
  ] },
  { id: 182, date: '2026-12-04', title: 'Curbs', items: [
    'Sidewalks now have a real curb: a 13 cm step up from the road, painted red where there\'s no parking.',
    'The curb drops flush where people cross at junctions and across every driveway and gate.',
  ] },
  { id: 181, date: '2026-12-04', title: 'Front doors', items: [
    'Shops and offices have glazed double doors with push bars where you walk in, softly lit from the lobby at night.',
    'Houses have a panelled front door with a brass knob at the end of the front path.',
    'Warehouses have roller shutters along the front, steel fire doors down the sides and a strip of high windows under the eaves.',
    'Every building sits on a darker stone plinth at street level.',
  ] },
  { id: 180, date: '2026-12-04', title: 'New song on The Lot Lizzard', items: [
    '97.9 The Lot Lizzard has a new song: "Aunt Margaret Is the Sky" by Hollow Prism, off their new album Cloud Storage.',
  ] },
  { id: 179, date: '2026-12-04', title: 'Nobody appears out of thin air', items: [
    'People and traffic now turn up round corners and behind buildings, never in plain view down the street you\'re looking along.',
    'Cars you can see driving away down a long street stay there until they turn off or fade into the distance, instead of vanishing at 190 m.',
  ] },
  { id: 178, date: '2026-12-04', title: 'Somebody\'s driving', items: [
    'At eye level, cars close by have someone at the wheel: a dark figure in the driver\'s seat, made out through tinted glass you can half see through.',
    'From above nothing changes: the glass stays dark.',
  ] },
  { id: 177, date: '2026-12-04', title: 'Feel the corners', items: [
    'Looking out of a car\'s seat, your head moves with it: thrown out of a hard turn, forward when you stamp on the brakes, back a touch as it pulls away.',
  ] },
  { id: 176, date: '2026-12-04', title: 'Wipers on', items: [
    'Rain lands on your windshield as fine drops, faster when you drive into it, and dries off slowly after.',
    'The wipers sweep it clear: every few seconds in a drizzle, steadily in rain, flat out in a storm, and they park when it stops.',
    'Rain no longer falls inside the car you\'re sat in.',
    'Dented cars\' lamps no longer vanish.',
  ] },
  { id: 175, date: '2026-12-04', title: 'Mirrors that work', items: [
    'The rear-view mirror shows the road behind you, live, out of the back window, reversed like a real one. It sits on the windshield where a glance up and across finds it.',
    'On High graphics the door mirrors work too: your own flank down the inside edge and the lane behind.',
  ] },
  { id: 174, date: '2026-12-04', title: 'Riding along', items: [
    'Riding as a passenger in first person, you look out from your own seat: beside the driver, in the back, or down a bus\'s rows, not from the driver\'s head.',
    'Passengers see the car\'s cabin round them too, dash, clocks and wheel across the way, instead of the inside of the bodywork.',
    'On a bike or a horse with a second saddle, the pillion rides on theirs.',
  ] },
  { id: 173, date: '2026-12-04', title: 'Cockpits for everything', items: [
    'Helicopters have a real cockpit: an instrument panel with live gauges under a glare shield, the cyclic and collective, pedals and the seats, with the walls and roof round you and glass you can see out of.',
    'Armored trucks are lined in painted metal round their windshield and windows, with a dash, wheel and benches down the back.',
    'Motorcycles have live clocks. Riding in first person you are tucked down over the tank, with the clocks at the bottom of your view, and your own rider no longer gets in the way.',
    'The jeep and the Spyder have a dash and wheel too, and the Spyder\'s seats now sit down in the car.',
    'In a tank you ride as the commander, head and shoulders out of the turret.',
  ] },
  { id: 172, date: '2026-12-04', title: 'Look out of the window and stay looking', items: [
    'Driving in first person, your head stays turned where you leave it when you let go of the stick, instead of swinging back to the road.',
    'Shooting from the driver\'s seat goes where you\'re looking.',
    'In the chase view behind a car, the right stick points round it (push up for ahead) and holds that way when you let go.',
  ] },
  { id: 171, date: '2026-12-04', title: 'A cabin in every car', items: [
    'Every closed car, van, truck and bus now has a full cabin from the driver\'s seat, fitted to its kind: cloth seats in small cars, low bucket seats and a big rev counter in sports cars, a bench seat and a thin chrome-trimmed wheel in old muscle cars, tan leather and wood in the limo.',
    'Vans and trucks sit you high behind a big flat wheel, with a bulkhead behind the seats. The bus has a fare box at the door and rows of seats down to the back, and army vehicles have painted metal, switch panels and a radio set.',
    'Taxis have a partition and a fare meter, and police cars a cage and a laptop on the console.',
    'In vans, the limo and the bus you now sit at the front, where the driver should be.',
  ] },
  { id: 170, date: '2026-12-04', title: 'Only the people you can see', items: [
    'From above, people well off the edge of the screen are no longer drawn or posed each frame. Most of the town is off-screen at any moment, so busy streets run smoother.',
  ] },
  { id: 169, date: '2026-12-04', title: 'Shut rooms cost nothing', items: [
    'The rooms of every building you are not in, and their tables, are now skipped entirely each frame instead of just being hidden.',
  ] },
  { id: 168, date: '2026-12-04', title: 'Faster frames', items: [
    'Seeing yourself through a roof or a bridge no longer redraws the whole city twice a frame, only you. Top-down frames take a good third less time.',
    'People more than about 20 m away now cast their shadow as one figure instead of limb by limb: about 300 fewer draw calls in a busy street, and the shadows look the same.',
  ] },
  { id: 167, date: '2026-12-04', title: 'Every dash its own', items: [
    'Each kind of car gets its own instrument cluster, starting with saloons, taxis and police cars.',
    'Tell-tale lamps light on the cluster for your headlights, brakes, siren and an overheating engine.',
    'The line along the bottom of the cluster shows the radio station on air. A taxi reads FOR HIRE, and a police car shows its unit.',
  ] },
  { id: 166, date: '2026-12-04', title: 'Lighter casinos and bars', items: [
    'The casino and bar tables, slot machines and chairs are drawn only while you are at or in their room, the same as the rest of the room. Walking past a casino in first person now costs about a hundred fewer draw calls.',
  ] },
  { id: 165, date: '2026-12-04', title: 'Smooth controller look', items: [
    'In first person and the chase view, the right stick now turns your head smoothly every frame, instead of in little steps.',
    'A light push aims finely and a full push turns fast; hold it hard over and the turn picks up speed to bring you round. Holding Aim slows it for precise shots.',
    'The same smooth look works sitting in a car.',
    'Looking out of your own eyes, shots go where the crosshair is: a controller only nudges onto someone right by the crosshair, and the mouse doesn\'t nudge at all.',
  ] },
  { id: 164, date: '2026-12-04', title: 'A real dashboard', items: [
    'Saloons, taxis and police cars have a full cabin from the driver\'s seat: dash, steering wheel, seats, door cards and a rear-view mirror.',
    'The instrument cluster is live: a speedometer in km/h, a rev counter climbing through the gears, and your speed and gear in the middle.',
    'The steering wheel turns as you steer.',
  ] },
  { id: 163, date: '2026-12-04', title: 'Something on the walls', items: [
    'In first person and the chase view, rooms have things on their walls: a lit menu board behind the diner counter, a mirror over the bottles behind the bar, and blue aisle signs hanging over shop shelves.',
    'Diners hang old photos and posters, and bars neon signs and TVs. The hospital has notice boards and direction signs, warehouses have safety signs, and homes and offices have pictures and a clock.',
  ] },
  { id: 162, date: '2026-12-04', title: 'Look out through the glass', items: [
    'From the driver\'s seat you look out through tinted windows, framed by the pillars, with the roof lining over your head.',
    'Turn your head and the side windows show the street, your mirror and your hood. From outside, other cars\' glass stays dark.',
  ] },
  { id: 161, date: '2026-12-04', title: 'Buildings stay standing as you walk up', items: [
    'In first person and the chase view, a shop or bar no longer vanishes down to its floor plan as you walk up to the door. The building stays standing until you step inside.',
  ] },
  { id: 160, date: '2026-12-04', title: 'Sit in the driver\'s seat', items: [
    'First person in a vehicle puts you in the driver\'s seat: low in a sports car, high in a bus or a truck cab, looking down the hood.',
    'Turn your head in a vehicle with the mouse or the right stick, round over your shoulders. On the move it drifts back to the road ahead.',
    'The chase view stops short of walls instead of looking through them.',
  ] },
  { id: 159, date: '2026-12-04', title: 'Click the stick to run', items: [
    'On a controller, sprint is now on the left stick click: click it and you run until you let the stick go, or click again.',
    'The view (from above, first person, chase) moves to the right stick click.',
    'Driving, the horn is on the left stick click. On foot, calling your car moves to A (B on the classic layout).',
    'If you\'d set your own buttons, these move over for you; anything of yours on those buttons is left unbound to set again.',
  ] },
  { id: 158, date: '2026-12-04', title: 'Rooms with ceilings and lights', items: [
    'In first person and the chase view, the places you walk into have ceilings: tiles and light panels in shops, offices and the hospital, beams and hanging strip lights over the warehouse aisles, downlights in bars and diners.',
    'Lamps hang low over diner tables and along the bar, and every pool table has its own green billiard lamp.',
    'Rooms are lit from inside, so walls and faces turned away from the sun aren\'t in shadow any more.',
    'Walls have skirting boards, and by venue wood panelling in bars, a red band under a chrome rail in diners, and a bumper rail along the hospital\'s walls.',
  ] },
  { id: 157, date: '2026-12-04', title: 'Street lamps light the street', items: [
    'At night in first person and the chase view, the lamps around you throw warm light on the sidewalk, the walls and passing cars.',
    'Pools of lamplight carry on far down the street, not just around you.',
  ] },
  { id: 156, date: '2026-12-04', title: 'Streets that hold up close', items: [
    'In first person and the chase view, shop signs stand up over the door, with a sign sticking out from the wall you can read from along the sidewalk.',
    'Trees, awnings and the railway over you stay solid at street level, with no see-through speckle.',
    'Street lamps glow at night with a soft halo, and tree canopies aren\'t black underneath any more.',
    'From the street you see a proper sky: deeper blue overhead, grayer under cloud, and stars on clear nights. Far down a long street, the air hazes.',
  ] },
  { id: 155, date: '2026-12-04', title: 'Your name in lights', items: [
    'The title screen puts your character\'s name up big beside them, with their record listed underneath: cash, bank, level, cars, record, deaths, time played and since when.',
  ] },
  { id: 154, date: '2026-12-04', title: 'Bar staff face the bar', items: [
    'In some bars the barman stood with his back to you and the customer faced away from the bar. Now both face across it, whichever way the bar\'s building faces.',
    'At a warehouse, the customer faces the desk and the clerk behind it.',
  ] },
  { id: 153, date: '2026-12-04', title: 'Left trigger aims', items: [
    'On a controller, hold the left trigger on foot to aim, in every view: from above the view closes in, the way holding the right mouse button does.',
    'In first person, aiming (left trigger or right mouse) closes the view in. In the chase view it goes over your right shoulder.',
    'First person and the chase view have a crosshair where your shots go.',
    'Aim held with the right stick let go, you keep facing the same way as you walk, so you can back off or sidestep with the gun up.',
  ] },
  { id: 152, date: '2026-12-04', title: 'Furniture that looks built', items: [
    'Counters, bars and kitchen ranges stand on a recessed plinth, and a bar\'s top overhangs its front.',
    'Desks are a top on two end panels, beds a mattress on a base, kitchen prep tables steel on legs, and hospital curtains hang from a rail.',
  ] },
  { id: 151, date: '2026-12-04', title: 'Chase view, and a closer look on foot', items: [
    '\\ now steps through three views: from above, out of your own eyes, and a chase view just behind you, or behind your car when you\'re driving.',
    'On a controller, click the left stick to change the view. Calling your car and the horn move to the right stick click, and hitching to the touchpad.',
    'On foot, the view from above comes in closer now people are life size, so you look as big on screen as before. Driving is framed as it was.',
    'The title screen gives your character an opening credit, "Starring" and their name, in place of the record card.',
  ] },
  { id: 150, date: '2026-12-04', title: 'Walk into the hospital', items: [
    'Hospitals have an emergency department you can walk into: a waiting room with rows of seats, and reception, where hospital staff take your money and patch you up.',
    'Through the double doors: curtained bays with beds and monitors, the nurses\' station, and in the big hospitals treatment rooms along the back and consulting rooms beside the waiting room.',
  ] },
  { id: 149, date: '2026-12-04', title: 'Nightclubs laid out properly', items: [
    'The dance floor sits in the middle of the room, sized to it, with the DJ booth at its far edge facing the crowd (you can\'t walk through it any more).',
    'Stools line the bar. A lounge of couches with low tables runs down the other wall, and high tables stand along the front of the floor.',
  ] },
  { id: 148, date: '2026-12-04', title: 'Diners laid out properly', items: [
    'Booths against the front windows: two benches facing each other across a table. Deep diners fill the floor with tables and chairs.',
    'The counter crosses the room with stools along it and the till by the flap at its open end.',
    'Behind it a kitchen with a pass-through window, its cooking line (griddle, burners, fryers) under the hood and a prep table on a red quarry-tile floor.',
    'Shop aisles are wider, so you (and the police) can get past someone browsing.',
  ] },
  { id: 147, date: '2026-12-04', title: 'First person stays on top', items: [
    'The first-person view is pinned to the top of What\'s new and the front page, so it\'s easy to find.',
  ] },
  { id: 146, date: '2026-12-04', title: 'Life-size people', items: [
    'People are drawn life size, true to the cars, doors and furniture round them, instead of half as big again.',
    'First person gets proper controls: the mouse is your head, W and S walk the way you look, A and D sidestep.',
  ] },
  { id: 145, date: '2026-12-04', title: 'First-person view (try it)', items: [
    'Press \\ to see the city out of your own eyes, again for a view from just behind you, and again to go back to the view from above.',
    'The mouse is your head: move it to look around. W and S walk the way you\'re looking, A and D step sideways, the left button fires.',
    'Esc lets the mouse go; click the game to take it back.',
    'On a controller, click the right stick to change the view; the left stick walks and sidesteps, the right stick turns you.',
    'It\'s in Controls under General, to put on another key.',
  ] },
  { id: 144, date: '2026-12-04', title: 'Look around from your seat', items: [
    'Sat down, look around with the mouse: move it toward the edge of the screen and your head turns that way, over either shoulder, up or down.',
    'On a controller, the right stick turns your head while you hold it over, and lets go back to the front.',
  ] },
  { id: 143, date: '2026-12-04', title: 'Shops laid out properly', items: [
    'Stores have the checkout beside the door, rows of shelving with aisles between them running back from the front, shelving down the far wall and drinks fridges across the back.',
    'The shelves step back tier by tier with the goods faced up on every tier and a price strip along each edge.',
    'Gun shops and the army surplus have a long glass display counter at the back with long guns racked on the wall behind it, rifle racks down the side walls and rows of glass cases on the floor.',
    'Pawn shops keep their shelving but no longer have drinks fridges.',
  ] },
  { id: 142, date: '2026-12-04', title: 'Sit down and see the room', items: [
    'Taking a seat brings the camera down to your eyes, looking out the way the seat faces: the bar, the tables, the people in front of you.',
    'It stays there until you stand up, then pulls back up to the view from above.',
  ] },
  { id: 141, date: '2026-12-04', title: 'Console: Tab and cheat help', items: [
    'Tab finishes a command or cheat at the console: cheat mo, Tab, and it\'s cheat money. Tab again steps through every match, Shift+Tab back.',
    'cheat then Tab steps through all the cheats; Tab on an empty line through the commands.',
    'cheat ? or cheat help lists the cheats and what they do. ? on its own is help.',
  ] },
  { id: 140, date: '2026-12-04', title: 'Keno at the bar', items: [
    'Bars have a keno monitor on the front wall, with a ledge of tickets and crayons under it. A draw every minute, 20 balls out of 80, lit on the screen as they come out.',
    'Walk up and mark 1 to 10 numbers (or quick pick), pick the bet and how many draws, and buy a ticket. It plays every draw, wherever you are; winnings pay once the last ball is out.',
    'Walking up to a game says what it offers: Play Pool, Play Darts, Play Keno, Pick a song. Each game\'s screen is titled with the game\'s name.',
  ] },
  { id: 139, date: '2026-12-04', title: 'Working warehouses', items: [
    'Warehouse floors are painted: yellow lines down every aisle of racking and a hatched loading bay inside the door.',
    'A forklift is parked out of the way, and oil stains mark warehouse and workshop floors.',
  ] },
  { id: 138, date: '2026-12-04', title: 'Nightclubs light up', items: [
    'Club dance floors are lit glass tiles that change on the beat: flashing checkerboards, waves rolling out from the middle, sweeps and sparkle, a new pattern every eight bars.',
    'Colored spotlights roam the floor, and the DJ works decks in a booth facing the dancers.',
    'The wall behind the club bar is lined with bottles.',
  ] },
  { id: 137, date: '2026-12-04', title: 'Rooms you can tell apart', items: [
    'Back rooms have floors for what they\'re for: bare concrete in stock rooms, carpet in offices, lino in kitchens, carpet in bedrooms, concrete in the cells and the bank vault.',
    'A mat inside every door, rubber matting behind shop counters and bars where the staff stand.',
    'Homes have rugs under the coffee table, the dining table and the beds.',
    'The bank has a red runner from the door to the tellers.',
  ] },
  { id: 136, date: '2026-12-04', title: 'Stocked shelves and furnished rooms', items: [
    'Shop shelves are full of what the place sells: rows of products in corner stores, racked rifles and handgun cases in gun shops, a jumble of second-hand goods at the pawn.',
    'Gun shops have target stands and ammo crates; corner stores drinks fridges, produce and a lottery stand; pawn shops a safe and guitars.',
    'Bottles line the shelves behind every bar, and the bars have beer taps, a brass rail and a till.',
    'Warehouse racking holds pallets of boxes, wrapped loads and drums. Counters have tills, diners sauces and a pie case.',
    'Offices have screens, keyboards and chairs at the desks; homes have made beds, a sink and stovetop, and plates on the table.',
  ] },
  { id: 135, date: '2026-12-04', title: 'Rematches, darts dropdowns and pool racks', items: [
    'After pool, darts or shuffleboard, everyone at the table gets a Rematch. Against a regular, it\'s the same regular again.',
    'A darts match is set with two number dropdowns: legs and sets to win, both starting at 1 (one game). Up to 11 legs and 7 sets.',
    'Pool: the table shows eight-ball\'s triangle or nine-ball\'s diamond as you pick the game, before it starts.',
  ] },
  { id: 134, date: '2026-12-04', title: 'Darts matches in legs and sets', items: [
    '501, 301 and cricket can be played as a match, the way the pros do: first to up to 7 legs, or first to 2, 3 or 4 sets of legs.',
    'The throw-off goes round the players every leg, and every set.',
    'The chalkboards and player cards keep the legs and sets, and the right-hand board says which leg you\'re on. The stake is for the whole match.',
  ] },
  { id: 133, date: '2026-12-03', title: 'Darts stick where they scored', items: [
    'A dart now goes into the board exactly where it scored. Before, a slanted dart could look a few millimeters off, sometimes just outside the triple or double it was given.',
  ] },
  { id: 132, date: '2026-12-03', title: 'Player cards at the bar games, chalkboards by the dartboard', items: [
    'Pool, darts and shuffleboard show a card for each player along the top: their avatar, name, rating at that game, games won and score, with whoever\'s up marked.',
    'Regulars have their own faces, the same every time you play them.',
    'The shuffleboard\'s lamp scoreboard is gone: just the players\' cards over the board.',
    'The dartboard\'s cabinet doors are chalkboards: the scores (or cricket\'s marks) chalked on the left, this throw\'s darts and what just happened on the right.',
  ] },
  { id: 131, date: '2026-12-03', title: 'Shuffleboard scoreboard', items: [
    'A proper bar scoreboard hangs over the shuffleboard: fifteen lamps a side lit up to each score, the scores big, who\'s up and who has the hammer.',
    'Under it, every frame so far and what it scored.',
    'The weights each side still has to throw sit in a tray under the board.',
  ] },
  { id: 130, date: '2026-12-03', title: 'Big darts up close, a cleaner shuffleboard, your time played', items: [
    'A bullseye, triple or double no longer cuts to a replay: the camera drives in on the dart as it lands, holds on it with the call, and pulls back to the oche.',
    'Shuffleboard shows one view of the whole board, as big as the screen allows (the small close-up above it is gone).',
    'Your time played and the days you\'ve played on are now counted, from today.',
    'Title screen: the latest update is bottom left and bigger; your character\'s card stands beside them with their level, time played, days played, deaths and start date.',
  ] },
  { id: 129, date: '2026-12-03', title: 'The console', items: [
    'Press ` (the key under Esc) to open a console at the top of the screen; Esc or ` closes it.',
    'Type cheat money 100000 for cash, or put a player\'s name at the end to cheat on them: cheat money 100000 Bailey Morales.',
    'help lists the commands (help cheat lists the cheats), players lists who\'s in the game, and ↑/↓ bring back what you typed.',
    'Everyone else in the game is still told when a cheat is used.',
  ] },
  { id: 128, date: '2026-12-03', title: 'Darts: a cleaner board', items: [
    'The black ring round the dartboard and the big shadow it threw are gone: just the board, with a slight shadow for depth.',
  ] },
  { id: 127, date: '2026-12-03', title: 'Shuffleboard, polished', items: [
    'The shuffleboard is 3D now, still seen from above in both views: lacquered maple in strips, the lines and numbers painted under the finish, black gutters and pit, walnut rails.',
    'Three lamps hang along the board, with pools of light and a soft sheen on the wood.',
    'The weights are chromed steel with your side\'s color on the cap, and they cast shadows.',
  ] },
  { id: 126, date: '2026-12-03', title: 'Title screen: your nameplate and the latest update', items: [
    'Who you\'re playing as now sits under the menu as a nameplate, clear of your character.',
    'Beside it, the latest update: open it for everything new.',
  ] },
  { id: 125, date: '2026-12-03', title: 'Darts: a real board in a wall cabinet', items: [
    'The dartboard is 3D now: sisal face, steel wire spider, black catch ring, in a wooden wall cabinet with its doors open. The scores are chalked on the left door\'s slate.',
    'A lamp over the board: darts cast their shadows on it.',
    'Your next dart is in your hand in the foreground: it points where it would land, sways with you and draws back as the meter runs.',
    'Thrown darts spin through the air and shiver as they stick, in the thrower\'s colors.',
  ] },
  { id: 124, date: '2026-12-03', title: 'Pool pockets sized like a bar table', items: [
    'The pockets are drawn their real size, set back into the rails behind the cushions\' jaws, as on a regulation bar table. Balls drop exactly as before.',
  ] },
  { id: 123, date: '2026-12-03', title: 'Pool tables in 3D', items: [
    'The pool table is now a real 3D table, still seen from straight above: green cloth, cushions, polished wooden rails with inlaid diamonds, and leather round the pockets.',
    'Three lamps hang over the table: light pools in the middle and every ball casts soft shadows.',
    'Numbered solids and stripes roll as they move, and drop away down the pocket.',
    'A proper cue in your hand, tapered from tip to butt, casting its shadow across the cloth.',
  ] },
  { id: 122, date: '2026-12-03', title: 'Jukebox: no paying for what\'s already next', items: [
    'A song of yours that\'s already next to play no longer shows a "Play next" button, and can\'t be charged for one.',
  ] },
  { id: 121, date: '2026-12-03', title: 'Jukebox: fair play, play next, and it remembers', items: [
    'A song of yours already waiting can be paid up to play next ($3), straight from Up next.',
    'Everyone takes turns: the queue plays one song from each person before anyone gets a second, so one player\'s ten picks don\'t hold up the bar.',
    'You can have up to 5 songs waiting at once. A song can\'t be queued twice, and once it has played it can\'t be picked again for 20 minutes.',
    'Own the bar? Half of what the jukebox takes goes in the bar\'s safe, and you can skip the song that\'s on or take songs off the queue.',
    'The jukebox is saved with the game. Leave and come back, and the queue picks up where it left off.',
  ] },
  { id: 120, date: '2026-12-03', title: 'Jukeboxes in every bar', items: [
    'Every bar now has a jukebox by the door: an arched wooden cabinet with neon tubes and a lit screen showing what\'s on.',
    'Walk up to it and its touchscreen opens. Browse by genre or by artist A to Z, open a record, and tap its songs to pick them. Every record has its own sleeve.',
    'Pick one song or up to ten, then pay: $1 a song in the queue, or $3 a song to have it played next.',
    'Everyone in the bar hears the same song from the same second, and the screen shows what\'s playing, how far in it is, and who picked it. With nothing queued, the bar\'s radio comes back.',
    'Fixed: card tables, pool tables and the other bar and casino furniture showed as plain boxes after joining from the menu.',
  ] },
  { id: 119, date: '2026-12-03', title: 'Pool: no more balls off the table, smoother aiming', items: [
    'A ball that goes into a pocket counts as in that pocket. Balls dropping near a corner\'s edge were being called off the table, which could lose you the game on the 8. Nothing leaves the table now.',
    'The aiming lines follow your aim smoothly, even on the thinnest cuts. Balls bounce off each other at the exact point they touch, so the guide and the shot agree to the hair.',
    'While you draw the cue back, the guide plays the shot at the power you\'re pulling.',
  ] },
  { id: 118, date: '2026-12-03', title: 'New mission markers', items: [
    'The spinning yellow arrow is gone. The objective is now marked on the ground, and the marking shows what to do there.',
    'Deliveries put a parcel pad on the doorstep. Parking jobs outline the bay. A car to take or a mark to kill gets brackets that follow it.',
    'One marker per job: a delivery points at the door the whole time, not at the curb, then the van, then the door. While you need a box, a small ring at the van\'s back doors shows where to get one.',
    'Off screen, a round badge with the same icon rides the screen edge and points the way, with the distance. On screen it hangs over the spot and fades as you arrive.',
    'Close by, the distance is measured straight rather than along the roads.',
  ] },
  { id: 117, date: '2026-12-03', title: 'Story: How\'s My Driving?', items: [
    'After Gravity, Swifty texts you about a Standard Route: the sixth story mission, at the Swiftbox depot.',
    'Someone has put a "How\'s my driving?" sticker on your van. Benny says nobody ever calls that.',
    'Four drops, then the app keeps adding more. Meanwhile, Linda Live takes a caller who has seen a navy van with a bucket hat in the passenger seat.',
    'Park the van back at the depot and find out what happens next. After this, there are no more Swiftbox shifts.',
    'Benny now waits in the van while you carry each box to the door, on every Swiftbox route, instead of wandering off.',
  ] },
  { id: 116, date: '2026-12-03', title: 'Swiftbox trucks on the road', items: [
    'Swiftbox box trucks now drive the industrial roads and the docks, with a courier at the wheel.',
    'The trick from Gravity works on any of them: put a few rounds in the back doors and the parcels fall out behind.',
    'If a truck stops, you can reach in at the back for the rest.',
  ] },
  { id: 115, date: '2026-12-03', title: 'Story: Gravity', items: [
    'After Special Handling, Benny texts you: the fifth story mission, at the Swiftbox depot. He has a car, and a pistol in a Swiftbox bag.',
    'Find a Swiftbox truck on the industrial roads and follow it until it\'s quiet.',
    'Put a few rounds into its back doors and they swing open. Parcels tumble out onto the road behind it. Grab them.',
    'The driver notices and radios it in, so lose the police. Then carry the parcels into Benny\'s front room. He pays for each one.',
    'Swiftbox parcels are a new item. Pawn shops and salvage yards will buy them too.',
  ] },
  { id: 114, date: '2026-12-03', title: 'Story: Special Handling', items: [
    'After Leave With Neighbor, Benny texts you: the fourth story mission, at the Swiftbox depot.',
    'Three boxes with no stickers go to Benny\'s place by Brickfield. Carry them into his house.',
    'The kid next door films the whole thing, until Benny pays him off in sneakers.',
    'Then Benny shows you round, and you find out where Swiftbox\'s missing parcels go.',
  ] },
  { id: 113, date: '2026-12-03', title: 'Story: Leave With Neighbor', items: [
    'After Time Off Task, Swifty texts you about a Neighborhood Route: the third story mission, at the Swiftbox depot.',
    'Five drops on Maple Court. Three customers are out, so leave their parcels with a neighbor. Mind the dog next door.',
    'Meet Linda of Linda Live. She takes the parcels "for safety", then swears she never had them.',
    'Get one back from her back yard without her seeing you. A faint cone on the ground shows where she\'s looking. If she sees you, she reports you and your pay is docked.',
  ] },
  { id: 112, date: '2026-12-03', title: 'A new take of Kingdom', items: [
    'The Mullet now plays a new version of "Nobody Gets in My Kingdom" by Jaxon Moon.',
  ] },
  { id: 111, date: '2026-12-03', title: 'New song on The Mullet', items: [
    '100.3 The Mullet has a new song: "Nobody Gets in My Kingdom" by Jaxon Moon.',
  ] },
  { id: 110, date: '2026-12-03', title: 'Swiftbox van lot', items: [
    'Swiftbox Fulfillment has a van lot beside the warehouse: four lettered rows of numbered bays, one-way aisles, an IN gate and an OUT gate on the street.',
    'The depot\'s parked vans now wait in the lot, backed into their bays.',
    'Swiftbox jobs (Four Minutes, Time Off Task and every shift) start with your van in a free bay in the lot, not on the street.',
    'To finish, park the van in the free bay the job panel names, like "bay B12". If someone takes it first, you get another free bay.',
    'The Swiftbox Shift marker starts as soon as you walk into it, even if you finished your last shift close by.',
  ] },
  { id: 109, date: '2026-12-03', title: 'Swiftbox deliveries rebuilt', items: [
    'Swiftbox: the arrow sends you to the curb outside each drop, not onto the front lawn. Park anywhere close and get out.',
    'Swiftbox: grab a box from the back of the van, from either side near the back or from the back doors. A van backed up against a wall still gives one up.',
    'Houses have a front path, a step and a doormat at the front door. That\'s where the box goes, and you can hand it over from anywhere on the step.',
    'Some drops are at businesses: shops, bars, diners, gas stations, showrooms and office lobbies. The arrow takes you to the door, in, and up to the counter. Deliveries never go upstairs, into homes or apartment blocks, or into the clubs.',
    'The job panel names each drop: "Drive to the next drop: Gas & Go, Riverside".',
    'Every house and business on the delivery list has been checked: you can walk from the curb to each one and hand the box over.',
  ] },
  { id: 108, date: '2026-12-03', title: 'New song on The Lot Lizzard', items: [
    '97.9 The Lot Lizzard has a new song: "I\'m Not the Founder\'s Kid" by Muddy Water Reunion.',
  ] },
  { id: 107, date: '2026-12-03', title: 'Jobs stay on the street', items: [
    'For now, gang payphones no longer offer House Call, Last Call, The Meet or Sit-Down. Every job takes place outdoors.',
  ] },
  { id: 106, date: '2026-12-03', title: 'No packages indoors', items: [
    'Gang payphones no longer offer Upstairs Pickup. For now, every package job is picked up and dropped off out on the street.',
  ] },
  { id: 105, date: '2026-12-03', title: 'Swiftbox drops on the ground floor', items: [
    'Swiftbox: every delivery goes to a front door at street level, on Four Minutes, Priority and the regular shifts. No more carrying boxes up to apartments and offices.',
  ] },
  { id: 104, date: '2026-12-03', title: 'The Mullet in the bars', items: [
    'Bars now mix 100.3 The Mullet in with The Eagle, The Lot Lizzard and Flannel FM.',
    'A second Swifty song on The Mullet: "Any Day Now".',
  ] },
  { id: 103, date: '2026-12-03', title: 'The Mullet\'s first song', items: [
    '100.3 The Mullet is on the air: "Little Computer" by Swifty.',
  ] },
  { id: 102, date: '2026-12-03', title: 'New station: 100.3 The Mullet', items: [
    'An 80s station on the car radio, between Jazzy J and Radio Bayhaven, with its own studio in town. Its songs are on the way.',
  ] },
  { id: 101, date: '2026-12-03', title: 'Shuffleboard numbers the right way round', items: [
    'Shuffleboard: on the whole board at the bottom, the 1, 2 and 3 scoring numbers are at the far end on the right, where you score. They used to be at your end.',
  ] },
  { id: 100, date: '2026-12-03', title: 'Replays that matter', items: [
    'Darts: a bull, triple or double only gets the slow-motion replay when it counts in the game you\'re playing. A triple on a dead Cricket number, a bust, a double before you\'re on, or a number that isn\'t this round\'s just lands.',
    'Darts: the winning dart is always replayed.',
  ] },
  { id: 99, date: '2026-12-03', title: 'Quicker Killer, shuffleboard fix', items: [
    'Darts: in Killer, only the dart that knocks a player out gets the slow-motion replay. Other doubles land straight away, so the game keeps moving.',
    'Shuffleboard: the board shows up again when you come back to the table after leaving it.',
  ] },
  { id: 98, date: '2026-12-03', title: 'Shuffleboard markings', items: [
    'Shuffleboard: the board shows the seams of the maple strips it\'s made from, running its full length. Use them to aim.',
    'Shuffleboard: your end has the same scoring lines and numbers as the far end, faintly, because a real board is played from both ends.',
    'Shuffleboard: the maker\'s mark sits in the middle of the board, and the release line is dashed so you can\'t mistake it for a scoring line.',
  ] },
  { id: 97, date: '2026-12-03', title: 'Darts: eight games, up to six players', items: [
    'Dartboards play 501, 301, Cricket, Killer, Baseball, Round the Clock, Shanghai and Halve-It. Whoever steps up first picks the game.',
    'Switch rules on or off when you step up: double in and double out for 501 and 301, cut-throat Cricket, doubles and triples skipping ahead round the clock, all 20 rounds of Shanghai, five lives in Killer.',
    'One to six at a board. Other players can step up and you can call regulars over until the first player starts the game. Everyone stakes the same and the winner takes the pot.',
    'On your own it\'s free practice: no stake, and half the usual darts XP.',
    'Walk away mid-game and you lose your stake. Everyone else plays on.',
    'A scoreboard beside the board follows the game: scores and the round\'s target, the Cricket marks grid, and Killer lives.',
  ] },
  { id: 96, date: '2026-12-03', title: 'Shuffleboard hands', items: [
    'Shuffleboard: your cursor is a hand. Over your weight it opens to grab, and once you pick the weight up it grips it.',
    'Shuffleboard: you see the other player moving their weight around their end before they throw, hand and all. Regulars pick theirs up, line up and push it off.',
    'Shuffleboard: the release line at your end is closer to you. Carry the weight to it and it leaves your hand there.',
  ] },
  { id: 95, date: '2026-12-03', title: 'Truer shuffleboard, clearer darts', items: [
    'Shuffleboard: no guide line or power bar. Your weight leaves your hand at exactly the speed and angle your hand was moving, then slides on the wax. You can carry it up to your foul line.',
    'Shuffleboard: the other player\'s weight waits at their end while it\'s their throw.',
    'Darts: as your darts level rises, your hand drifts in a tighter, slower and more regular loop you can time. Beginners\' hands wander.',
    'Darts: whose throw it is stands out. The thrower\'s name is marked in yellow, a banner says whose throw it is and which dart, and the board is framed in yellow when it\'s yours.',
  ] },
  { id: 94, date: '2026-12-03', title: 'A feel for darts and shuffleboard', items: [
    'Darts: the power meter runs slower.',
    'Darts: hold right-click to aim, and keep holding it. Let go and there\'s no aim and no throw. The longer you hold, the more your hand drifts and the quicker it moves.',
    'Darts: with right-click held, hold left-click for power and let go of it to throw.',
    'Shuffleboard is all mouse: press on your weight to pick it up, draw it back, then push it forward and let go. How fast and which way your hand was moving is the throw. Carry it to the dashed line and it leaves your hand there.',
  ] },
  { id: 93, date: '2026-12-03', title: 'Shuffleboard', items: [
    'Most bars now have a twelve-foot shuffleboard table. Play a regular or another player for money: four weights a side, first to 15.',
    'Only the side with the weight furthest down the board scores: 1, 2 or 3 by zone, 4 for one hanging over the end, for each of theirs past the other side\'s best. A weight short of the foul line is taken off.',
    'Hold right-click and point where you want it to go; drag your weight across your end to choose where you let go. Hold left-click and the power mark runs down the board and back, showing how far it would slide on its own; let go to throw.',
    'Shuffleboard has its own level: a slower meter, a truer slide and a guide that reads further. Pawn shops sell shuffleboard weights.',
    'Bar game levels come more slowly: level 3 takes about ten games, not two. Each level adds a little less, and cues, darts and weights from the pawn shop count for one level less.',
  ] },
  { id: 92, date: '2026-12-03', title: 'No ads at the bar', items: [
    'The bar radio plays songs only now, no commercials between them.',
  ] },
  { id: 91, date: '2026-12-03', title: 'Pool done properly, and darts by feel', items: [
    'Pool tables play 8-ball or 9-ball: pick the game when you sit down.',
    '8-ball follows the real rules: a legal break, an open table after it, ball in hand behind the line after a break scratch, and calling the pocket for the 8. Sink the 8 in another pocket and you lose.',
    '9-ball: hit the lowest ball first; the 9 on any legal shot wins, the break included. Push out after the break, and three fouls in a row lose the game.',
    'English: click or drag on the cue ball to the right of the table to strike it high, low, left or right. Side spin changes how the ball comes off the cushions.',
    'Ball in hand: grab the cue ball and drag it where you want it.',
    'The guide traces your actual shot: power, spin and english included. As your pool level rises it reads further, showing both balls\' paths after the hit and off the cushions, and you can put more spin on.',
    'Darts: hold right-click to aim. Hold left-click and a power meter runs up and down; let go to throw. Too soft drops low, too hard flies high. Higher darts levels steady your hand and slow the meter.',
    'Pool and darts each have their own level, earned by playing. Pawn shops sell cues and darts that count as extra levels: better cues also allow more spin, better darts sway less.',
    'Bars\' radios shuffle between The Eagle, The Lot Lizzard and Flannel FM, a song off each in turn.',
  ] },
  { id: 90, date: '2026-12-03', title: 'One Benny', items: [
    'Benny from Swiftbox is the only Benny now. The old Benny Lutz no longer rings newcomers or nudges you toward payphone work.',
    'The Swiftbox shift marker stays at the depot when the next story mission is waiting there too: it stands a few steps beside it.',
    'A shift is your own: starting one doesn\'t ring your crew, and each of you can take a shift of your own.',
  ] },
  { id: 89, date: '2026-12-03', title: 'Your call: their mission or yours', items: [
    'When a crewmate starts a story mission, you get their call even if you\'re busy. It says answering drops your own story mission or job. Pick up to drop yours and join them, or decline to keep it.',
    'If you got busy after the call came in, they ring again to check before anything\'s dropped.',
    'After your first Swiftbox shift, Swiftbox leaves you a game day to find your feet before the next story mission (shifts are open meanwhile).',
  ] },
  { id: 88, date: '2026-12-03', title: 'A brighter mark upstairs', items: [
    'On the right floor the job arrow is full size, and its yellow glow lights up the floor at the door, so it stands out from above.',
  ] },
  { id: 87, date: '2026-12-03', title: 'What you buy stays yours', items: [
    'Your gear is now saved with your character: rejoining, or the server restarting, no longer leaves you without your backpack, rig and guns.',
    'Lost them that way before? Join the room you last played in: if it still has your gear saved, you get it back.',
    'Getting busted never takes anything you bought, lock picks included. Only guns and contraband you found are confiscated.',
    'Dying never takes anything you bought either. What you found is left on your body, as before.',
  ] },
  { id: 86, date: '2026-12-03', title: 'Story: Time Off Task', items: [
    'After your first shift, Swifty texts you about a Priority Route: the second story mission, at the Swiftbox depot.',
    'Eight drops against the app\'s clock. Go over and it counts how late you are, and your pay is docked.',
    'A bathroom meter fills as you drive. Stop inside a gas station, diner or corner store to empty it, but every second in there is time off task.',
    'Two drops need a signature: wait at the door with the box until the customer finally comes down.',
  ] },
  { id: 85, date: '2026-12-03', title: 'Upstairs deliveries you can find', items: [
    'A parcel for an office or an apartment goes to its door in the corridor, and it\'s delivered the moment you reach it.',
    'The objective says which floor from the moment you set off, and tells you when you\'re on the wrong one.',
    'On the right floor the yellow arrow hangs over the door. Jobs up in a tower or a block get the arrow on their floor too.',
  ] },
  { id: 84, date: '2026-12-03', title: 'Swiftbox shifts', items: [
    'After your first Swiftbox shift, the depot always has another: walk into its marker for a shift whenever you like.',
    'Every shift is a new route: two to seven parcels to homes anywhere in the city, some of them up in an apartment.',
    'It pays $60 a shift, however many parcels. Shifts run until Swiftbox fires you.',
    'Finishing a mission on a marker no longer starts the next one under you: step away first.',
  ] },
  { id: 83, date: '2026-12-03', title: 'Music in the bars', items: [
    'Bars play the radio now: The Eagle, The Gallows, New Country, Radio Bayhaven or The Lot Lizzard, whichever broadcasts from that part of town.',
    'Strip clubs pick their station by neighborhood too.',
    'It\'s the same song a car outside is playing, and it fades in at the door.',
  ] },
  { id: 82, date: '2026-12-03', title: 'Your phone rides on the dash', items: [
    'CarPal is gone. In a car your own phone sits on the dash, turned on its side: the same apps, laid out wide.',
    'It turns as you get in and out, and the phone button works it just as it does on foot.',
    'The radar stays up while you drive.',
  ] },
  { id: 81, date: '2026-12-03', title: 'New song on The Lot Lizzard', items: [
    '97.9 The Lot Lizzard plays "Window Four" by The Waiting Room, off Now Serving: nearly five minutes of swirling organ about the longest line in Bayhaven.',
  ] },
  { id: 80, date: '2026-12-03', title: 'Default controls', items: [
    'Controls now have two layouts, for keyboard and controller each: Default, laid out the way the big open-world games do it, and Custom, your own.',
    'If you\'ve played before you\'re on Custom, so nothing has moved. Try Default whenever you like: switching back finds your Custom keys and buttons as you left them.',
    'Custom can copy the Default layout in to change from there, or go back to the classic keys.',
    'New: a previous radio station key (Q in Custom, comma in Default).',
    'Default puts the inventory on LB, so Xbox-style pads can open it too.',
    'The keys every layout shares (1–9, the mouse wheel, Esc) are listed in Controls.',
  ] },
  { id: 79, date: '2026-12-03', title: 'Bar games for everyone', items: [
    'Pool tables and dartboards play at any hour, even after the bar\'s counter shuts.',
    'Walk up to a pool table someone\'s using and you get the bar\'s other one. If another player\'s waiting there, you take them on; if not, play a regular.',
    'Pool sounds: the cue on the ball, balls clacking as hard as they hit, the crack of the break, a ball dropping into a pocket. Darts thud into the board.',
    'Hit a bullseye, a triple or a double and you see it again in 3D: the dart leaves the hand, the camera follows it down to the board, and it shivers to a stop.',
    'Pulling the cue back shows a power meter, and the Aim buttons hold the aim where they put it.',
  ] },
  { id: 78, date: '2026-12-03', title: 'XP and levels', items: [
    'You earn XP and go up levels: 300 for a story mission, 150 for a job, 75 for a hold-up that gets money. Level 2 takes 500 XP, and each level after takes a little more.',
    'Your level sits under your cash with a bar to the next one. XP you earn flashes up beside it, and a new level is announced.',
    'On a mission together, everyone gets the full XP, not a share. Crewmates without the story credit still get the XP.',
    'Your level shows in the player list and on your character in the front end. Levels will unlock things later.',
    'A crewmate who joins your story mission late sees the comic and the opening scene they missed.',
    'Only story missions that need you right away keep crews and payphones from ringing while you head there. Swiftbox\'s first shift is one of them.',
  ] },
  { id: 77, date: '2026-12-03', title: 'Camels at the zoo', items: [
    'The zoo\'s flamingos are gone; three camels have their pen now, on its own patch of sand.',
  ] },
  { id: 76, date: '2026-12-03', title: 'Story missions with your crew', items: [
    'Starting a story mission no longer pulls in whoever happens to be standing near you. Players outside your crew play their own.',
    'Your crewmates get a call from you asking them along. Pick up before the mission sets off and you\'re brought straight to its start; say no and you\'re free for your own missions and side jobs.',
    'A shared mission runs at the host\'s place in the story. Everyone gets paid; the story credit goes to each player who has done the missions before it.',
    'Only one run of a story mission at a time: while someone is playing it, it isn\'t open to anyone else.',
    'Swiftbox vans stand parked nose-in along the depot\'s front, either side of the door.',
  ] },
  { id: 75, date: '2026-12-02', title: 'Bums', items: [
    'Bums hang around the rougher parts of town: the projects most, and downtown, midtown, the barrio, the industrial streets, the docks and the parks.',
    'Most loiter in one spot, some shuffle round the block. They\'re broke, slow and run from any trouble.',
    'Every so often one wanders up to a wall, a tree or a post and pees on it, leaving a puddle behind.',
  ] },
  { id: 74, date: '2026-12-02', title: 'Bayhaven Zoo', items: [
    'Bayhaven has a zoo, fenced off one end of a city park. Find it on the map under Sights.',
    'Walk in at the gate and along the promenade: elephants, giraffes, lions, zebras, a rhino, grizzly bears, penguins and flamingos, each in their own pen.',
    'The animals wander their pens, and gunfire sends them bolting.',
  ] },
  { id: 73, date: '2026-12-02', title: 'Pool: a cue in your hand', items: [
    'The cue follows your mouse round the cue ball. Press the left button and pull back to draw it, then let go or push forward to strike: how far back is how hard.',
    'Click without pulling to hold the aim where it is; click again to free it.',
    'Hold the right button and move round the ball to turn the cue from where it is, for fine aiming. Shift turns it finer still.',
    'Shots play out smoothly, and you see the cue come through to the ball.',
  ] },
  { id: 72, date: '2026-12-02', title: 'Story: where to go, in words', items: [
    'While a story mission is sending you somewhere, the job panel names the mission and says where to go, like "Go to Swiftbox Fulfillment".',
  ] },
  { id: 71, date: '2026-12-02', title: 'Story: showing you the way', items: [
    'When a story mission texts you to report somewhere, that\'s your objective: a route on the radar and map, and an arrow at the screen edge when it\'s out of view.',
    'Story mission starts stand out on the map, bigger with a white ring, and name the mission when you hover them.',
    'While the story is sending you somewhere, or you\'re playing a story mission, crews don\'t call and payphones don\'t ring with other work.',
  ] },
  { id: 70, date: '2026-12-02', title: 'Story: first shift fixes', items: [
    'Your trainer now waits right by the Swiftbox door, and your van is parked out front instead of down the road.',
    'The comic of how you got the job is in Swiftbox orange.',
  ] },
  { id: 69, date: '2026-12-02', title: 'Story: your first Swiftbox shift', items: [
    'The story begins. Swifty texts you to report to the Swiftbox yard; walk into the orange light there to start "Four Minutes".',
    'A comic of how you got the job, then you meet your trainer by the vans. His badge says Kenny Butz.',
    'Drive the route with him riding along: park up, take the box out of the back, and carry it to the door. The last one goes up the stairs.',
    'Story missions are shared: friends standing with you when it starts play it with you, and everyone gets paid.',
  ] },
  { id: 68, date: '2026-12-02', title: 'Bars: pool and darts', items: [
    'Bayhaven has bars now, marked on the map with a mug. Each has a pool table or two and a dartboard.',
    'Eight-ball and 301 darts for money: pick your stake, then play one of the regulars, or wait for another player to walk up and take you on. Winner takes the pot.',
    'Pool: press on the table and drag to aim, set power and spin, and shoot. Darts: press on the board and hold, let go to throw.',
    'Walk away mid-game and you forfeit the pot.',
  ] },
  { id: 67, date: '2026-12-02', title: 'Cops see you steal', items: [
    'Steal or jack a car where a cop can see you and you\'re wanted on the spot.',
    'A passer-by who sees it only reports it: that alone isn\'t a star, but a second one is.',
  ] },
  { id: 66, date: '2026-12-02', title: 'Long cars park on the street', items: [
    'Limos, semis and other long vehicles park at the curb, taking a couple of spaces end to end, instead of sitting crossways over a row of a parking lot\'s spaces.',
    'NO PARKING stencils look less worn.',
  ] },
  { id: 65, date: '2026-12-02', title: 'Driveways left unpainted', items: [
    'The red curb paint stops either side of a driveway or a parking lot\'s entrance, as in a real city. It\'s still no parking across it: block it and you\'ll be towed.',
  ] },
  { id: 64, date: '2026-12-02', title: 'Unbroken red curbs', items: [
    'A bit of curb between two red stretches that\'s too short to park a car in is red too, so the curb reads as one run, the way a city paints it.',
  ] },
  { id: 63, date: '2026-12-02', title: 'No parking, plain to see', items: [
    'Where you can\'t park, the curb is painted red, scuffed where tires have rubbed it.',
    'Longer no-parking stretches in front of driveways have NO PARKING stencilled in the lane.',
    'Leave a car there and the tow truck will come for it, as before.',
  ] },
  { id: 62, date: '2026-12-02', title: 'What you buy is yours', items: [
    'Busted, the police only take guns you found or took off someone, and anything illegal. Guns you bought from a shop stay with you, as they already did when you die.',
    'Every car you own is insured. If one is destroyed, claim it in the phone\'s Insurance app: pay the excess and it\'s back in your garage a minute later. If another player wrecked it, they pay and your claim is free.',
    'A car you call comes out of your garage repaired: engine, tires, parts and bodywork.',
  ] },
  { id: 61, date: '2026-12-02', title: 'Server settings', items: [
    'Whoever starts a game picks its server settings on the New game screen, and as host can change them any time from the pause menu, under Online.',
    'First setting: Friendly fire. Off, nothing a player does can hurt another player, not shots, blows, blasts or fire, and not shooting up a car with a player in it. On (the default) plays as before.',
    'Everyone else in the game sees the settings in the same place; only the host can change them. A game keeps its settings when it\'s reopened.',
  ] },
  { id: 60, date: '2026-12-02', title: 'Your car finds you', items: [
    'A car you call takes the short way to you, through traffic, instead of circling the blocks round you.',
    'It parks at the curb near you, pulling in from the right side of the road.',
  ] },
  { id: 59, date: '2026-12-02', title: 'A tidier map', items: [
    'Zoomed out, pins that crowd together become one with a count on it; hover it to see what\'s there.',
    'Click a group to zoom in on it.',
  ] },
  { id: 58, date: '2026-12-02', title: 'Rooms with character', items: [
    'Floors are made of something: shop tiles, a diner\'s checks, wooden boards at home, sealed concrete in warehouses and workshops, carpet in offices and the casino, terrazzo in banks and towers.',
    'Cut walls get a dark top edge, so a room\'s plan reads clearly from above.',
    'Each kind of place keeps its own things against the walls: coolers at gas kiosks, a jukebox in diners, speaker stacks in clubs, filing cabinets at precincts, pallets in warehouses, tool chests in workshops, bookshelves and TVs at home.',
    'Ceiling lights throw pools on the floor, brighter at night, in each place\'s own color.',
  ] },
  { id: 57, date: '2026-12-02', title: 'Better light', items: [
    'By day the sun is stronger and the sky fills less, so sunlit sides stand out from shaded ones.',
    'Mornings and evenings get a warm, low sun.',
    'Buildings sit in a soft shadow where their walls meet the ground.',
    'Rain soaks the streets darker, and they dry out after it stops.',
  ] },
  { id: 56, date: '2026-12-02', title: 'Lived-in streets', items: [
    'Roads show their age: worn wheel paths, cracks, filled-in trenches, and a gutter along each curb with drains and litter.',
    'Newspaper boxes stand at busy corners.',
  ] },
  { id: 55, date: '2026-12-02', title: 'Only busts go on your record', items: [
    'Your record now lists only what you\'ve been busted for: when you\'re busted, everything you did since your last bust or death goes on it.',
    'Get wasted instead and it stays off the record.',
    'Everything you do still counts in your Stats: people killed, cars stolen and the rest (pause menu › Character, and Characters).',
    'Characters from before start with a clean record; what was on it moves to their Stats.',
  ] },
  { id: 54, date: '2026-12-02', title: 'Weight', items: [
    'Your shots kick the view back, harder the heavier the gun.',
    'Money you pick up or earn shows its amount over you.',
    'A big explosion close by hangs its fireball for a moment.',
  ] },
  { id: 53, date: '2026-12-02', title: 'Know what you\'re buying', items: [
    'At the gun shop each gun\'s bars carry a mark for the one of its kind you already have, and its numbers go green or red against it.',
    'At the dealership the bars are marked with the car you drove in on.',
    'Paying, your cash counts down; the counters click as you browse and buy.',
  ] },
  { id: 52, date: '2026-12-02', title: 'A new pause menu', items: [
    'The pause menu is in tabs: Game, Character, Settings, Controls and Online. LB / RB or a click changes tab.',
    'Character shows your cash, bank, cars, places and record; Controls lists what every key or button does.',
    'Shop counters and every other side menu take the title screen\'s look, with its sounds.',
  ] },
  { id: 51, date: '2026-12-02', title: 'Never lose yourself', items: [
    'Awnings, canopies, shop signs and tree tops open up over you as you walk or drive under them.',
    'Anything else that covers you (a tall building leaning over the edge of the view) shows your shape through it.',
    'Joining or coming back from the hospital, the camera comes down onto you.',
  ] },
  { id: 50, date: '2026-12-02', title: 'Calmer, more alive', items: [
    'Your character on the title screen keeps the cigarette and the rest for now and then; in between they glance about, nod and shift their weight.',
  ] },
  { id: 49, date: '2026-12-02', title: 'Your character passes the time', items: [
    'On the title screen your character doesn\'t just stand there: they smoke a cigarette, scratch their head, check their watch, put their hands on their hips or look around.',
  ] },
  { id: 48, date: '2026-12-02', title: 'A new title screen layout', items: [
    'Your character stands bottom right on the title screen, over a new card with their name, cash, bank, cars and record. Choose it to go to Characters.',
    'The panel about whatever you\'re pointing at in the menus now sits top right, restyled.',
  ] },
  { id: 47, date: '2026-12-02', title: 'A slight turn', items: [
    'Your character on the title screen stands turned slightly, not square on.',
  ] },
  { id: 46, date: '2026-12-02', title: 'Title screen framing', items: [
    'Your character on the title screen stands a little further back.',
  ] },
  { id: 45, date: '2026-12-02', title: 'Steadier menus', items: [
    'Changing a setting (or anything else in the menus) no longer slides the whole menu in again: only the value changes.',
  ] },
  { id: 44, date: '2026-12-02', title: 'Your characters are back', items: [
    'Characters made before the new character builder disappeared from the menu. They\'re back, with their cash, cars and record.',
    'Their looks keep what fits the builder and start plain where it doesn\'t: Characters › Edit look to dress them again.',
  ] },
  { id: 43, date: '2026-12-02', title: 'Your character on the title screen', items: [
    'The character you\'re playing as now stands front and center on the title screen, from the waist up, lit like the character builder.',
    'Turn them with the right stick, Q and E, or by dragging.',
  ] },
  { id: 42, date: '2026-12-02', title: 'Dancers take turns on stage', items: [
    'A stage now holds only as many dancers as its size allows: one for a small stage, three on a club\'s main stage.',
    'The rest wait at the side of the stage, and every minute or two one of them goes up and takes over from someone.',
    'The dancers waiting are the first to come over for a lap dance or a chat.',
  ] },
  { id: 41, date: '2026-12-02', title: 'Menu sounds, and the menus on a controller', items: [
    'The menus click quietly as you move, choose and go back: real switches, at the game volume.',
    'A controller now does everything in the menus: join a game by picking its code letter by letter, and press A on a new character\'s name for a random one.',
    'Rebinding a controller button in Settings now waits for the button you press (it used to take A straight away).',
    'Xbox controllers connected by Bluetooth show Xbox button names, not PlayStation ones.',
  ] },
  { id: 40, date: '2026-12-02', title: 'Settings on the main menu', items: [
    'Settings now has game and music volume, graphics quality (or Automatic), and the performance monitor, before you join a game.',
    'Rebind every key and mouse button, and every controller button, from the menu. The pause menu in a game changes the same settings.',
  ] },
  { id: 39, date: '2026-12-02', title: 'A new character builder', items: [
    'Build your character full size on a lit stage. The camera moves to whatever you\'re changing, and you can turn them by dragging, with the right stick, or with Q and E.',
    'New: body types and height, facial hair, and styles for tops, bottoms, shoes and hats (hoodies, jackets, shirt and tie, skirts, boots, fedoras and more), each in its own color.',
    'Accessories: glasses, sunglasses and aviators, gold and silver chains, and watches.',
    'Randomize everything or one category at a time. Ctrl+Z undoes, and you can edit an existing character\'s look from Characters.',
    'Characters made before this update are gone: make a new one.',
  ] },
  { id: 38, date: '2026-12-02', title: 'Dancers off the stage', items: [
    'Between dances, a dancer now and then steps down to chat with a customer sat round the stage, or comes over to you and says hello, then goes back up.',
    'You can walk up to a dancer and talk to her yourself.',
    'Inspect them and it says so: she\'s going over to a customer, chatting with one, or heading back to the stage, and her customer is chatting with a dancer. Lap dances read the same way.',
  ] },
  { id: 37, date: '2026-12-02', title: 'A new front end', items: [
    'The menus now sit over Bayhaven itself, filmed from the air at late afternoon. Going into a game is quicker because the city is already built.',
    'Continue, Games, Multiplayer, Characters and What\'s new, all playable with the keyboard, the mouse or a controller.',
    'Games are public or private. Public games are listed in Multiplayer, where anyone can join; private ones need the code or an invite link. The host can switch from the pause menu.',
    'When you start a game you choose its mode, who can join and how many players. Your recent games show who\'s in them right now.',
  ] },
  { id: 36, date: '2026-12-02', title: 'Says what they’re doing', items: [
    'Inspect a dancer and it says she’s dancing on stage, on the pole, or giving a lap dance, not "On guard". Her customer is getting a lap dance.',
    'Staff say their job: the bartender is tending bar, the bouncer working the door, the clerk working the counter, the salesman waiting on customers.',
    'So does everyone else kept at a spot: dealers on the corner, card dealers and players, couriers making a delivery, a contact waiting to meet you, and gang members hanging out.',
  ] },
  { id: 35, date: '2026-12-02', title: 'Dancers play to you', items: [
    'Make it rain on a dancer and she comes over to the edge of the stage nearest you (off her pole too) and dances for you, facing you as you move.',
    'She goes back to her spot a few seconds after the last bills land, or if you walk off.',
  ] },
  { id: 34, date: '2026-12-02', title: 'Stairs that say which way', items: [
    'In stairwells, a wall now runs between the flight up and the flight down, so you choose one on the landing instead of slipping onto the wrong one at the top.',
    'UP and DOWN are painted on the landing at the foot of each flight.',
  ] },
  { id: 33, date: '2026-12-02', title: 'Health comes back', items: [
    'Your health slowly comes back once you\'ve gone a few seconds without getting hurt (not while you\'re on fire).',
  ] },
  { id: 32, date: '2026-12-02', title: 'Roof doors you can get back in', items: [
    'A few roof doors opened right against the wall of the taller building next door, so you couldn\'t stand outside them or get back in. They\'re now on a side that opens onto the roof.',
  ] },
  { id: 31, date: '2026-12-02', title: 'Your car drives up to you', items: [
    'When you call your car, a valet drives it over from a few streets away and parks it near you, then walks off.',
    'You can watch it come: a blue waypoint on the map and radar sits on the car, with the road it\'s taking.',
    'Move on while it\'s coming and it heads for a space near where you are now.',
  ] },
  { id: 30, date: '2026-12-02', title: 'Car insurance', items: [
    'New Insurance app on your phone: insure each car you own with Anchor Mutual for a one-off premium (a tenth of its price).',
    'If an insured car is destroyed, claim it in the app. You pay the excess and the replacement is ready a minute later, to call from the Cars app. It stays insured.',
    'If another player destroyed it, they get billed the excess and your claim is free.',
    'An uninsured car that gets destroyed is gone for good.',
    'Rain no longer slides backwards across the screen when the camera pulls back as you drive.',
  ] },
  { id: 29, date: '2026-12-02', title: 'Rain and thunder you can hear', items: [
    'Rain sounds on the street, and a storm is a downpour. Indoors it\'s muffled, and in a car it drums on the roof.',
    'Lightning has its thunder: a close crack right after the flash, or a distant roll a few seconds later.',
  ] },
  { id: 28, date: '2026-12-02', title: 'Jobs indoors and upstairs', items: [
    'House Call: a rival is hiding out in an apartment or office upstairs, with muscle on the stairs. Go up and get him.',
    'Last Call: a rival soldier is drinking in a bar or club, with company.',
    'Upstairs Pickup: the package is up in an apartment. You have to get up there, into the room with it.',
    'New kind of job, the meeting: go and hear someone out, indoors or upstairs. Sometimes it\'s a set-up, and you have to get out alive.',
    'The job arrow points at the building when the job is upstairs, and the objective says which floor.',
  ] },
  { id: 27, date: '2026-12-02', title: 'Weather', items: [
    'The weather changes every few minutes: clear, cloudy, rain, storms and fog, drifting from one into the next. Everyone in the game sees the same sky.',
    'Clouds dull the sun and soften the shadows. Rain slants down round you (not indoors). Storms bring heavy rain, wind and lightning.',
    'Fog rolls in mostly in the early morning, and the streets round you fade into it.',
    'Street lamps, signs and headlights come on under a dark sky, not just at night.',
    'Each place has its own weather: Bayhaven gets sea fog and rain, Redrock is mostly clear with dust blowing in and the odd thunderstorm, Dallas gets spring storms.',
    'Cheats: dial 759-555-0100 for clear, 0200 cloudy, 0300 rain, 0400 storm and 0500 fog.',
  ] },
  { id: 26, date: '2026-12-02', title: 'Take a seat', items: [
    'Chairs, stools, couches and booths can be sat on: stand by a free one and press E. Move to get up again.',
    'Sitting at the stage you can still make it rain.',
    'The strip clubs have couches now, and the Velvet Room\'s seats sit a little further back from the stage.',
    'Furniture is built properly: tables stand on a post, chairs and stools have legs, couches and booths have backs, and stages have a lip. Seated legs go under a table instead of through it.',
    'Everyone has knees now, so sitting, kneeling and dancing look right.',
  ] },
  { id: 25, date: '2026-12-02', title: 'Dancers dance better', items: [
    'Dancers flow from one move into the next instead of stopping to stand still between them, and everyone in the club keeps the same beat.',
    'New moves on the stage: a strut round her spot, floor work on her knees, and a hair flip.',
    'New moves on the pole: a fireman spin, a body wave against it, and sitting high up the pole after the climb before sliding back down.',
    'Lap dances have more to them too: hands in her hair, and bending right over.',
  ] },
  { id: 24, date: '2026-12-02', title: 'Her number', items: [
    'Spend money on a dancer, making it rain or buying her lap dances, and she may give you her number. She texts it to you and she\'s in your contacts with her face.',
    'The more you\'ve spent on her, the better your chances, but it\'s never certain: about one in four at $1,000, never better than 70%.',
    'She thinks about it after a dance she gives you, and every $500 you throw at her. Hurt her and you can forget it.',
    'Call her: at work she tells you to come in; off work, she has a life.',
  ] },
  { id: 23, date: '2026-12-02', title: 'Magazines and reloading', items: [
    'Guns fire from a magazine now. When it\'s empty you reload, and nothing fires until the new one is in: quick for a pistol, slow for a machine gun.',
    'Press R (X / Square on a controller) to reload early. Rounds left in the old magazine aren\'t lost.',
    'The ammo count shows what\'s in the magazine, then what you\'re carrying.',
    'Everyone else has to reload too, so count their shots.',
    'R is still the radio in a car.',
  ] },
  { id: 22, date: '2026-12-02', title: 'Shotgun riding', items: [
    'In the passenger seat you can fire long guns too: shotguns, rifles, the sniper rifle.',
    'Passengers can turn right round and shoot out of the back window at whoever\'s chasing you. The driver still can\'t fire behind.',
  ] },
  { id: 21, date: '2026-12-02', title: 'Stairs to the roof', items: [
    'Every building two stories or taller that isn\'t a house now has stairs in a back corner, up to a door on the roof.',
    'Walk in off the street and up onto the roof, or land a helicopter up there and take the stairs down.',
  ] },
  { id: 20, date: '2026-12-02', title: 'People have lives off the clock', items: [
    'When they\'re not working, people run errands (the corner store, the bank, the gas station) and go out: the diner, a bar or club, the casino, or a park or plaza.',
    'Anyone whose park or plaza is by the sea mostly ends up on the beach, and they stay there a while where you can see them.',
    'Shop and club staff go out on their free hours too, and everyone keeps the same routine each day, so you can learn where to find someone.',
  ] },
  { id: 19, date: '2026-12-02', title: 'Your cars stay yours', items: [
    'Cars you buy stay yours after a server restart, and in any room you join: press H or use the phone\'s Cars app and they\'re brought to you.',
  ] },
  { id: 18, date: '2026-12-02', title: 'Faces in your contacts', items: [
    'Every contact in your phone has a face, in their gang\'s colors: Nico and Lupe in Varrio green, Declan and Danny in Local 9 red, and so on.',
    'The caller\'s face shows big when they ring and while you\'re on the call.',
  ] },
  { id: 17, date: '2026-12-02', title: 'Paramedics get on with it', items: [
    'Paramedics no longer stand about at a scene. A body behind a counter or a car they now reach over and treat; one they can\'t get to at all they give up on and move to the next.',
    'Nobody calls an ambulance for someone dead inside a car.',
  ] },
  { id: 16, date: '2026-12-02', title: 'Car salesmen, your car brought to you, phone banking', items: [
    'Buy cars from the salesman at the dealership: walk in to his desk in the back office and talk to him.',
    'You can get into a car you\'ve just bought: the spot outside no longer opens the dealer\'s menu again.',
    'Press H (or L3 on a controller) on foot and your car is brought to you, parked in a space nearby a few seconds later. Not while the cops are after you.',
    'The phone has a Cars app: pick which of your cars you want brought.',
    'Deposit cash from the phone\'s Bank app, anywhere. Withdrawing still takes an ATM or a bank.',
    'The phone\'s home screen moves up, down, left and right round its grid of apps.',
    'Strip clubs play only The Eagle and Radio Bayhaven.',
  ] },
  { id: 15, date: '2026-12-02', title: 'Lap dances', items: [
    'Buy a lap dance at a strip club\'s bar: one of the dancers comes off the stage and dances right in front of you. $40 at Peaches, $100 at the Velvet Room, $250 at the Crown Club.',
    'Walk away and she goes back to the stage.',
    'Dancers give the customers round the stage lap dances too, now and then, always leaving someone on the stage.',
  ] },
  { id: 14, date: '2026-12-02', title: 'Hang up, more time for hits', items: [
    'Once you\'ve answered a call you can hang up whenever you like: the Hang up button on the phone or on CarPal, or press the phone button (P / LB).',
    'Turf War now gives you 5 minutes to drop 8 rivals, and a Hit 6 minutes to find and kill the lieutenant.',
  ] },
  { id: 13, date: '2026-12-02', title: 'Make it rain', items: [
    'In a strip club, walk up to the stage and press E at a dancer to make it rain: $100 a throw from the cash in your pocket.',
    'The bills fly from your hand, flutter down round her and lie on the stage for a while. Everyone in the club sees it.',
    'She keeps what you throw.',
  ] },
  { id: 12, date: '2026-12-02', title: 'CarPal is back to full size', items: [
    'The car screen is full size again, bottom center: apps down the left (Dashboard, Maps, Audio, Phone, Messages) and the app beside them.',
    'The phone button (P, or LB on a controller) puts CarPal away and brings it back, like the phone on foot. It remembers which you left it.',
    'A call coming in brings CarPal up by itself, and it goes away again when the call ends.',
    'Strip clubs play rock, rap or country: The Eagle, Radio Bayhaven or New Country.',
    'Strippers are Dancers now, and club door staff are Bouncers (they were all listed as security guards).',
    'People can hold two jobs: an insurance clerk by day can dance at the club at night. Look at someone to see both.',
  ] },
  { id: 11, date: '2026-12-02', title: 'Music in the strip clubs, a proper mechanic', items: [
    'Strip clubs play music: the local station from that part of town, the same song a car radio outside is playing.',
    'Every dancer is a woman now, and her bikini actually shows.',
    'Stopping at a mechanic puts your car on the stand like the dealership: a card for each part with its condition and price, or fix everything at once.',
  ] },
  { id: 10, date: '2026-12-02', title: 'Backpacks you can see', items: [
    'The backpack and rig you wear now show on your character, and on everyone else\'s: the pack on your back, the rig on your chest.',
    'Four new bags: a Schoolbag (corner stores, and lying about), a Messenger bag (pawn shops), and at the gun shop an Assault pack with side pouches and a big Expedition pack.',
    'Some people in the street carry a bag too: tourists with hiking packs, couriers and office workers with messenger bags.',
    'Typing in chat while your phone rings no longer answers or hangs up the call.',
    'The city\'s background sound now starts straight away when you play on a controller, not only after you\'ve been in a car.',
  ] },
  { id: 9, date: '2026-12-02', title: 'Beaches', items: [
    'Bayhaven has three sandy beaches off the sea front, below the parks, suburbs and quieter streets. Look for the sand on the map.',
    'Walk down from the promenade onto the sand and into the surf. Rock groynes mark each end.',
  ] },
  { id: 8, date: '2026-12-02', title: 'Pole dancing', items: [
    'Every strip club has more poles: two at Peaches, four at the Velvet Room, eight at the Crown Club (one in the VIP room).',
    'Every pole has a dancer on it: spins, climbs, slides down and back up, hooked on and leaning out. More dancers work the stage between the poles.',
    'Dancers wear a lot less, and run through several moves each, never all in step.',
    'Strip clubs and nightclubs now have their own Clubs group in the map legend.',
  ] },
  { id: 7, date: '2026-12-02', title: 'The city sounds alive on foot', items: [
    'Out of a car you now hear where you are: traffic downtown, birds in the suburbs, crickets at night, gulls at the docks.',
    'Waves come up as you walk near the water, a murmur when there\'s a crowd round you, wind when you\'re up high.',
    'It\'s all kept low and fades out when you get in a vehicle.',
  ] },
  { id: 6, date: '2026-12-02', title: 'A heartbeat when you\'re hurt', items: [
    'The red edges at low health now throb like a heartbeat, beating faster the closer you are to dying.',
  ] },
  { id: 5, date: '2026-12-02', title: 'A real inventory, rooftops, dragged out of cars', items: [
    'Press I (or the touchpad on a PlayStation controller) to open your inventory. The phone\'s Bag app opens it too.',
    'Your guns live in it: Primary, Secondary, Holster, Melee and Throwable slots. Number keys 1-5 pick them.',
    'You start with four small pockets. Rigs and backpacks from the gun shop give you more room.',
    'Drag things to move them, R turns one, double-click uses or equips, right-click to drop, split, give or sell.',
    'At your stash, Ctrl-click sends a thing across. A gun you find with no room for it stays on the ground.',
    'What you carried before this update is gone: everyone starts the new inventory fresh.',
    'Set a helicopter down on a roof and you can get out and walk around up there.',
    'Apartment blocks and towers have a door on the roof: walk in and take the stairs down to the street, or come up the stairs and out onto the roof.',
    'Stop your car near someone you\'ve made angry and they\'ll open the door and drag you out. So will the cops.',
  ] },
  { id: 4, date: '2026-12-02', title: 'Crews stick, clubs on the map', items: [
    'Your crew stays together when someone leaves the room, and when the server restarts. Come back and you\'re still in it.',
    'Crewmates who aren\'t playing right now stay in your phone\'s contacts, marked away.',
    'Strip clubs (pink heart) and nightclubs (purple note) have their own pins on the map and rows in its legend.',
  ] },
  { id: 3, date: '2026-12-02', title: 'Strip clubs', items: [
    'Peaches: cheap dives by the docks, the industrial park, the projects and the barrio. One plywood stage, one pole, a bouncer on the door.',
    'Velvet Room in commercial and midtown: a main stage with a runway, three poles, booths and tables.',
    'The Crown Club downtown: a gold main stage, two side stages, a private VIP room and three bouncers.',
    'Dancers dance on the stages and the punters sit and watch. Every club can be bought as a business or robbed at the bar.',
  ] },
  { id: 2, date: '2026-12-02', title: 'Health bars and a bloody screen', items: [
    'Hurt players now show a health bar over their head, like everyone else does.',
    'Below 30% health the edges of your screen go blood red and pulse, stronger the closer you are to dying.',
  ] },
  { id: 1, date: '2026-12-02', title: 'Car damage and repairs', items: [
    'Cars now track their parts: engine, radiator, brakes, steering and each tire. Hits damage the side they land on, and bullets can blow a tire.',
    'Damage shows in how it drives: bent steering pulls, a flat front tugs its way, worn brakes stop late, both rear tires gone and you\'re on the rims.',
    'A smashed radiator leaks: drive on it and the engine overheats, steams and loses power until it seizes.',
    'Mechanics (Auto Repair, the R on the map): pull onto the pad and choose what to fix, or fix everything.',
    'Paint shops are now Paint & Body: new paint and the dents knocked out. Engines and parts are the mechanic\'s job.',
    'Duct tape patches a car up to 40%, a toolkit to 75%. Neither fixes tires or bodywork.',
  ] },
];

/** The updates as What's new and the front page show them: pinned ones first, then newest first. */
export const NEWS: ChangeEntry[] = [...CHANGELOG.filter((e) => e.pinned), ...CHANGELOG.filter((e) => !e.pinned)];
