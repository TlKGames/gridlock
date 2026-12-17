// What's coming to the game, for the front end's Roadmap (front/screens/roadmap.ts), grouped by the
// part of the game it's in. Each item: a short title, one plain line (the list), a paragraph on what
// it is and what it adds (the panel), and its progress: the updates that have already shipped a piece
// of it (a changelog id, src/client/changelog.ts, and a line on what that piece was).
// Use In progress for a shipped part of the feature itself. A related place or tool alone can
// have progress links and still be Planned. Leave `progress`
// empty until something has gone out. No dates and no promises, nothing that's already finished
// (that's What's new), and nothing that gives a story away. Keep a summary to about 75 characters
// (two lines at most on a small screen; the front-labels check flags longer ones).
export type RoadmapState = 'In progress' | 'Planned';
/** A piece of an item that has shipped: the update it came in, and what it was. */
export interface RoadmapProgress { change: number; line: string }
export interface RoadmapItem {
  /** Stable, for links and saves: kebab-case. */
  id: string;
  /** The part of the game it's in: the list's group heading (groups show in the order they first appear). */
  group: string;
  title: string;
  state: RoadmapState;
  /** One line, under the title in the list. */
  summary: string;
  /** What it is and what it adds, in the panel. */
  details: string;
  progress: RoadmapProgress[];
}

export const ROADMAP: RoadmapItem[] = [
  // Getting around
  // Seasons and holidays
  { id: 'nicky-claus', group: 'Seasons and holidays', title: 'Nicky Claus over the city', state: 'Planned',
    summary: 'Nicky Claus over the city in December.',
    details: 'Look up on a December night and you might catch Nicky Claus and his reindeer crossing the sky over Bayhaven, with the police giving chase. Help him on his way, or bring him down.',
    progress: [] },
  { id: 'fireworks', group: 'Seasons and holidays', title: 'Fireworks', state: 'Planned',
    summary: 'Fireworks over the city on New Year\'s Eve and the Fourth of July.',
    details: 'At midnight on New Year\'s Eve, and after dark on the Fourth of July, fireworks go up over Bayhaven, bursting and crackling across the sky for everyone to watch.',
    progress: [] },
  { id: 'snowballs', group: 'Seasons and holidays', title: 'Snowballs', state: 'Planned',
    summary: 'Scoop up snow, pack a snowball and throw it.',
    details: 'Where snow is lying you can make a snowball and throw it at a friend, a passerby or a passing car. Expect some to throw one back.',
    progress: [] },
  { id: 'horse-drawn-sleighs', group: 'Seasons and holidays', title: 'Horse-drawn sleighs', state: 'Planned',
    summary: 'Sleighs pulled by horses, for a ride across the snow.',
    details: 'Hitch a horse to a sleigh and glide across the snow, with room for friends on the bench behind you.',
    progress: [] },
  // The city
  { id: 'staying-dry', group: 'The city', title: 'Staying dry', state: 'Planned',
    summary: 'Rain that stops under the L, bridges, awnings and other cover.',
    details: 'Stand under the elevated tracks, a bus shelter or an awning and the rain stops around you, landing on top of the cover instead of falling through it.',
    progress: [
      { change: 535, line: 'Busy feeder stops have Bayhaven Transit shelters.' },
    ] },
  { id: 'something-in-the-corn', group: 'The city', title: 'Something in the corn', state: 'Planned',
    summary: 'Something in the corn.',
    details: 'Something in the corn.',
    progress: [
      { change: 557, line: 'Rows of corn now grow on farms east of town.' },
    ] },
  { id: 'arcade-cabinets', group: 'The city', title: 'Arcade cabinets, upgraded', state: 'Planned',
    summary: 'More tracks and cars in the arcade racer, and a better paper route.',
    details: 'The off-road racer cabinet gets more of its tracks, a pick of vehicles and proper sound. The paper route gets arcing papers, a real jump and the week ending on Sunday with a results card.',
    progress: [
      { change: 244, line: 'Mudline opened with four dirt tracks.' },
      { change: 255, line: 'Paper Route joined the arcade with deliveries on both sides of the street.' },
    ] },
  { id: 'moon-and-planets', group: 'The city', title: 'The Moon and planets', state: 'Planned',
    summary: 'The Moon in its phases, the bright planets, and the Milky Way in Redrock.',
    details: 'The Moon rises and sets with its real phases, and lights the night a little when it\'s up. The bright planets join the stars, and out in Redrock\'s dark sky the Milky Way shows.',
    progress: [
      { change: 369, line: 'Stars fade with daylight, clouds and haze.' },
    ] },
  { id: 'telescopes', group: 'The city', title: 'Telescopes', state: 'Planned',
    summary: 'Buy a telescope and look out over the city, or up at the night sky.',
    details: 'Set one up in your yard, on a roof or in a park and look at the Moon\'s craters, the planets and the brighter stars, seeing more with a bigger telescope and a darker sky. Point it down a street instead and it\'s a spyglass for windows and rooftops, but neighbors who catch you at it may call the police. Keep it at your place, or sell it on.',
    progress: [] },
  // Crime and the law
  // Terrain and water, branches 704–712. Deep-sea fishing already has a card.
  { id: 'graded-streets', group: 'Terrain and water', title: 'Hills and curved roads', state: 'In progress',
    summary: 'Drive across rolling neighborhoods, bends and elevated crossings.',
    details: 'Follow rolling streets through neighborhoods and across river bridges. Expand the gentle bends to more routes as new layouts are built.',
    progress: [{ change: 706, line: 'Choose terrain strength at world creation for higher neighborhoods and rural ridges.' },
      { change: 705, line: 'Raised residential blocks, curved roads and bridges, plus elevation, zoning, population and jobs on the full map.' },
      { change: 704, line: 'First graded residential junctions and level home sites.' }] },
  { id: 'natural-banks', group: 'Terrain and water', title: 'Rivers and coastlines', state: 'In progress',
    summary: 'Follow bends in rivers and irregular shores shaped by the water.',
    details: 'Look for sheltered coves, eroded banks and river mouths where currents and habitats blend. Tides expose different parts of the shore.',
    progress: [{ change: 706, line: 'Independent river bends and coastal curves, tidal map outlines and mixed habitats at river mouths.' },
      { change: 703, line: 'Tidal beaches, seawalls, pilings and armored riverbanks.' }] },
  { id: 'underwater-land', group: 'Terrain and water', title: 'Underwater terrain', state: 'In progress',
    summary: 'Explore shelves, deep channels and submerged vegetation.',
    details: 'Find rock ledges, weeds and deep pools that change where boats can go and where fish shelter.',
    progress: [{ change: 707, line: 'Modeled shallows, channels, shelves and drop-offs with regional underwater plants and tide-aware fishing depths.' },
      { change: 699, line: 'Water depth already affects wading and swimming.' }] },
  { id: 'working-marinas', group: 'Terrain and water', title: 'Working marinas', state: 'In progress',
    summary: 'Launch at ramps and tie up alongside floating docks.',
    details: 'Walk down gangways that rise with the tide. Use ramps, slips and mooring points to launch, board and fish.',
    progress: [{ change: 708, line: 'Public skiff ramps, floating docks, gangways and tie-up slips on the coast and river.' }] },
  { id: 'boat-draft', group: 'Terrain and water', title: 'Draft and grounding', state: 'In progress',
    summary: 'Watch your draft as the water falls.',
    details: 'Cargo changes how deeply a hull sits. Displace water, run aground in the shallows and refloat with the tide.',
    progress: [{ change: 709, line: 'Loaded draft, helm soundings, tidal grounding and bow wakes across five boat types.' }] },
  { id: 'diving', group: 'Terrain and water', title: 'Diving', state: 'In progress',
    summary: 'Dive in clear or murky water and swim back to the surface.',
    details: 'See how light and visibility change below the surface. Swim and dive in first or third person.',
    progress: [{ change: 710, line: 'Dive controls, air recovery, underwater lighting and first-person and chase swimming animations.' }] },
  { id: 'storm-surge', group: 'Terrain and water', title: 'Storm surge', state: 'In progress',
    summary: 'Watch storms push water over low ground.',
    details: 'Check the map for flooded streets. Low ground drains gradually after a storm.',
    progress: [{ change: 711, line: 'Bayhaven surge, coastal defenses, road closures, detours and flood recovery across saves.' }] },
  { id: 'fish-habitat', group: 'Terrain and water', title: 'Fish habitats', state: 'In progress',
    summary: 'Read the current and fish near cover at the right depth.',
    details: 'Work a lure past submerged plants, ledges and current seams. Learn where local fish feed as weather and water conditions change.',
    progress: [{ change: 712, line: 'Local cover, current, hook depth, lure action and regional records.' },
      { change: 702, line: 'Reel Deal shows regional species, depth and feeding times.' }] },
  // Work and money
  { id: 'sea-travel', group: 'Work and money', title: 'Travel by sea', state: 'In progress',
    summary: 'Sail between connected coastal maps.',
    details: 'Choose an available sea route offshore and arrive with your passengers and cargo in the neighboring region. Route rules and map transfers are still planned.',
    progress: [{ change: 699, line: 'Cruise past the island and follow a bearing back to shore.' }] },
  { id: 'deep-sea-fishing', group: 'Work and money', title: 'Deep-sea fishing', state: 'Planned',
    summary: 'Take a rod and reel offshore for big game fish.',
    details: 'Find offshore grounds by region, rig heavier tackle and fight pelagic fish from a boat. Sell individually tagged catches at the fish market. Commercial trawls, nets and pots keep their own rules.',
    progress: [] },
  { id: 'farm', group: 'Work and money', title: 'A farm', state: 'Planned',
    summary: 'Buy or rent a farm out in the country and work the fields with machines.',
    details: 'Plow, sow, spray and harvest with tractors and the machines that hitch to them, from a seeder to a combine. Each field shows what you\'ve done to it, and crops grow through the seasons. Haul the harvest to the grain elevator or the feed store at prices that move, and hire hands to help.',
    progress: [
      { change: 557, line: 'Corn, wheat and sunflowers change with the seasons.' },
    ] },
  { id: 'swiftbox-warehouse', group: 'Work and money', title: 'The Swiftbox warehouse', state: 'Planned',
    summary: 'Run the Swiftbox warehouse floor: belts, sorters and a target each shift.',
    details: 'Lay belts and place machines across the depot floor to unload the trucks, sort the parcels and load the vans. Parcels really move along the belts, and a jam stops the line until someone clears it. Hit each shift\'s target to unlock faster gear, and anyone who walks in sees what you built.',
    progress: [
      { change: 116, line: 'Swiftbox trucks travel the city.' },
    ] },
  { id: 'ships', group: 'Work and money', title: 'Ships', state: 'Planned',
    summary: 'Cruise ships and cargo ships, with work aboard and voyages out to sea.',
    details: 'Container ships and a cruise liner come and go on a schedule. Load a cargo ship in port and crew it at sea, take a job aboard the cruise ship, or sail as a passenger. While you\'re at sea the ship is a small world of its own, and you\'re back in the city when it docks.',
    progress: [] },
  // Game modes
  { id: 'dallas-1930', group: 'Game modes', title: 'Dallas, 1930', state: 'Planned',
    summary: 'A new world: Depression-era Dallas, with period cars and its own story.',
    details: 'Play in 1930s Dallas: West Dallas, the Trinity River and downtown, hand-made street by street with roads at every angle, period cars and the city police on your tail. It comes with a story of its own.',
    progress: [] },
  { id: 'build-a-city', group: 'Game modes', title: 'Build a city', state: 'Planned',
    summary: 'Lay out a city of your own, joined to other players\' by a shared highway.',
    details: 'A mode where you plan a city from above, with zoning, roads, utilities and a budget, then walk its streets as your character. People move in, and it plays as a full city, with traffic, police, gangs, shops and jobs. Your neighbors\' cities sit beside yours, and cities kept online link up along one long shared highway with stops along the way. Your city keeps running while you\'re away, but never goes downhill while you\'re gone.',
    progress: [] },
  { id: 'life', group: 'Game modes', title: 'Life', state: 'Planned',
    summary: 'A server mode made for role-playing an everyday life in the city.',
    details: 'A whole server runs as a slower, lasting city where players take the jobs: police, paramedics, mechanics, drivers, shop owners and the criminal side. Get hurt and you go down and wait for a medic. Licenses, fines, a court and an economy run by players fill in the rest, and the host sets the server\'s rules.',
    progress: [] },
  { id: '3v3-hockey', group: 'Game modes', title: '3v3 hockey', state: 'Planned',
    summary: 'Play three-on-three ice hockey at a Bayhaven rink.',
    details: 'Take the ice with two teammates. Pass the puck, shoot on goal and defend your net against the other team of three.',
    progress: [
      { change: 473, line: 'Rent or buy skates and take the ice at a park rink in winter.' },
    ] },
];

/** The groups, in the order they first appear. */
export const ROADMAP_GROUPS: string[] = [...new Set(ROADMAP.map((it) => it.group))];

/** The Roadmap row's subtitle on the main menu (front/screens/main.ts). */
export function roadmapSub(): string {
  const n = (s: string) => ROADMAP.filter((it) => it.state === s).length;
  return `${n('In progress')} in progress, ${n('Planned')} planned`;
}
