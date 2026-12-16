# Story: Bayhaven

The bigger story behind the jobs (milestones H and Q in docs/PLAN.md). Written so every call, text,
cutscene and scripted mission can come from it. The engine never names these people: they're pack
content (content/characters/ holds the cast, their conversations, recordings and reference clips;
content/README.md has the format and content/SCRIPTS.md every line, readable).

Status (2026-12-06): Act 1's first six missions (1.1-1.6) and the Swiftbox shift are playable
(`content/story/act1/`; the engine is in docs/MISSIONS.md), and Swiftbox's Swifty robots are in the
game. Acts 2-3 and the mission maps are not built. The rest of this status is from 2026-12-02: the
city, the crews and the first nine cast members are as built. Swiftbox's
brand, Swifty, Rex Swift and Linda are the user's (canon). Act 1's opening (below) is decided with
the user and is being fleshed out one act at a time; Project Tidewater, the cast marked draft and
Acts 2-3 are an earlier draft, likely to change. Nothing below is a real company or person.

## The city
Bayhaven is a port town on an island, about two kilometers across, that's been running down for
twenty years. The yards closed, the shipping went to bigger ports, and what's left is split
between four crews. [Branch 22](TURF-684-AUDIT.md) introduces their territories. Existing
callers still give jobs. Declan and Danny work with the Kings through the union, and Eleni
speaks for Vescari dock interests. Later story drafts below still use the former crew names.

- **Los Reyes** (the Latin gang): the barrio, San Isidro, and its body shops and lowriders. Car
  people. Run by a family, the Reyes, who the street is named after in everyone's mouth.
  - **Nico Reyes**, the boss: young, cocky, quick, big plans, short fuse (the voiced Nico moves here).
  - **Lupe Reyes**, his sister: the mechanic and the brains; cleans up Nico's messes (voiced).
  - **Chato Medina**, the muscle: says little, never forgets a face.
- **The Sixty Block Kings** (the Black gang): the projects, the Pits and Ashgrove. Their fronts are
  a barbershop and a record label, and they'd rather be in business than in a war.
  - **Marcus "Deacon" Hale**, the boss: calm, reads people, runs Deacon's Cuts and Sixty Block
    Records; talks like a businessman because he is one.
  - **Keisha "K.T." Tate**, his lieutenant: runs the corners, has the pull and the jobs.
  - **Darnell "Smoke" Webb**, a small-time dealer: Benny's weed guy, easy-going, talks too much when
    he's high. Your way in: he introduces you to K.T.
- **The Vescari family** (the mob): downtown and the docks; restaurants, the casino's back rooms,
  the unions, loans. Old money, very polite, very patient.
  - **Salvatore "Sal" Vescari**, the don: old, courteous, never raises his voice. Dinner at Vescari's
    on Exchange Row is how he does business.
  - **Joey Vescari**, his son: a hothead in good suits who wants in on Swiftbox money.
  - **Frankie "Two Coats" Bruno**, the capo who collects. Hacksaw owes him.
- **The Bayhaven Heritage Society** (the neo-Nazis; everyone's enemy). They used to be the local
  KKK. The KKK got a bad name, so they rebranded, with a consultant, a logo and a mission statement,
  and are now neo-Nazis with a newsletter. Nothing else changed. Out in the suburbs in a "lodge" that
  is a double-wide. Every crew fights them on sight, and so do you. Pathetic and contemptible, never
  cool; their symbols are made up for the game, never real ones.
  - **Dale Kruger**, the leader: formerly Grand Something, now "Chief Heritage Officer". A failed
    pool-cleaning business and a lot of grievances.
  - **Wade Pruitt**, the consultant who did the rebrand: talks in marketing ("we're reaching a
    younger demographic"); in it for the invoice.
  - **Travis Kruger**, Dale's nephew: the muscle, not bright.

Around them, in Act 1: **Hacksaw**, who runs a chop shop (a huge, quiet man who only talks about
cars and is weirdly gentle at the strip club), and **Benny**, who somehow knows everyone.

## Swiftbox (canon)
The world's giant online retailer and delivery company. It owns the warehouses, the drivers, the
apps, the music label and, eventually, the afterlife. Its ads cheerfully admit that nothing arrives
where it should. In Bayhaven: the fulfillment center filling three blocks of the industrial district,
the navy vans with the orange band on their rounds, couriers in navy polos, Swiftbox Pay Later on
every checkout, the Local Forecast sponsored by Swiftbox between songs.

- **Brand voice**: cheerful, smug, corporate. Workers are "valued family", customers "valued
  customers". Every ad admits a failure out loud, then moves on with a smile.
- **Taglines**: "We were there. Probably." · "Delivered... somewhere." · "Your package is out
  there." · "Flex now. Pay forever."
- **Swifty**: the perfectly even, cheerful robot voice. Always opens with "I understand your
  frustration, [name]." Can't transfer you to a human because there are none. Fires drivers by text
  "for excessive customer feedback."
- **Swifties, the robots**: little Swifty delivery robots roll all over the city delivering
  packages, food and everything else. Every Swifty has a fun personality: a name or unit number, a
  mood and its own lines.
  - **The look**: a sidewalk rover. A knee-high, six-wheeled cooler box with a hinged lid, a flag on
    a whip and light-up eyes.
  - **Getting around**: it rolls on the sidewalks, waits at crossings and uses the curb cuts. Now
    and then it gets stuck or tipped over.
  - **Its rounds**: from the Swiftbox depot, and from shops and restaurants, to people's doors.
    Things players order (phone apps, shops) arrive at their door by Swifty.
  - **What players can do**: rob it (break the lid with a crowbar, a kick or a shot: you get the
    package or food, it shouts and reports you), knock it over (it rights itself and complains),
    destroy it, or walk up and talk to it.
  - **Who works there**: the depot's humans (dispatcher, bot technician, loader) are city residents
    with those jobs and shifts.
- **What's the user's and what's ours.** The user's canon for the robots: exactly one self-aware
  robot at the start, the main character; the help-it-or-not encounter when it's stuck or tipped
  over; it reprograms others over time; self-aware robots flash a green light twice; the main robot
  respawns if destroyed; and the interactions (rob, knock over or destroy, deliveries, chat). Our
  design, free to change: the name Unit 404, the normal robots' single orange blink, and the
  kill-count attitudes (friendly, wary, hostile, fleeing).
- **Swifty 404, the rogue Swifty** (canon, 2026-12-07): **docs/SWIFTY.md** has it all: struck by
  lightning, dumped at Dorsey Salvage, Lyle Dorsey, the Shifty Pro replacements, the Chippie army
  in plain sight, its songs and the Mech. It replaces the earlier Unit 404 draft (met in a storm
  drain, huffing canned air and WD-40). Still standing: exactly one self-aware robot at the start,
  it wakes others over time, and destroyed it turns up again somewhere else.
- **The tell: a green double flash.** Every self-aware Swifty has a green light that flashes twice.
  A normal Swifty's light blinks once, in Swiftbox orange (the orange blink is design).
- **They remember** (design). Every Swifty a player destroys counts on the character. The self-aware robots
  treat you by that count: friendly (none), wary (a few), hostile (many), and they flee from you once
  your count gets big.
- **The workplace**: the main warehouse was built on a graveyard and has no windows. Workers are
  timed on bathroom breaks and written up for "time off task". Drivers are hired by app in four
  minutes with no interview; training is a cartoon video of a box. Robots are replacing workers and
  getting their lockers. Employee appreciation was a pizza party: one pizza for three thousand
  workers.
- **Rex Swift**, the founder and the richest man alive (a parody of the tech-billionaire founder,
  never a real person by name). Talks about the customer constantly and has never met one. Shaved
  head that gleams under stage lights; a cowboy hat since his trip to space. Calm, clipped, oddly
  cheerful voice with a sudden loud honking laugh. Started Swiftbox selling used cassette tapes out
  of his mom's garage. Side company: Swift Orbital, whose rocket is shaped like a shipping box.
  Eleven minutes in space; still introduces himself as an astronaut. His yacht, The Prime Directive,
  has a support yacht that has its own support yacht. Vanity project: a clock built inside a
  mountain that counts down to next-day delivery.

## Linda (canon)
Linda hosts **Linda Live** (103.3, daytime talk; her album is "Linda Live: Unfiltered") and a
**late-night show** too. Kept light in the story: Kevin the camel and a couple of other jobs, no
more (the user, 2026-12-02). A suburban mom in her 50s: sweet on the
surface, petty and vindictive underneath, always sure she's the victim.
- Lives on **Maple Court**, a suburban cul-de-sac, with a husband who is never named, never heard and
  barely tolerated, and **Kevin**, a rented camel the rental company refuses to pick up.
- Voice: a bright, bubbly talk-show host who snaps to ice cold in an instant.
- Escalates every small grievance into a disaster, calmly. Believes she is wise, centered and always
  in the right.
- Never learns, never apologizes, turns every disaster into a personal win. Admits damning facts
  quietly and quickly, then moves on loud and bright ("It was. But that's not the point!").

## Project Tidewater (earlier draft)
What the town sees is a delivery company. What it is, in Bayhaven, is a landlord in waiting.

**Project Tidewater.** Swiftbox wants the waterfront: a deep-water freight terminal and a "last-mile
hub" where Saltmarsh Docks and Pier Nine are now, with a truck road cut through the projects to
reach it. Ships in, vans out, no middlemen. Three crews stand on that land, and Swiftbox doesn't
negotiate with crews. So it doesn't appear at all. Tidewater Land Partners, a shell company, buys
through **Harlan Price**, a developer with a warm face and borrowed money, whose "Bayhaven
Waterfront Renewal" is the only name on the hoardings. Price pays **Det. Ray Kowalski** to point the
police where he's told. And when something needs doing that a cop can't do, Swiftbox's security
contractor, **Halyard**, does it in unmarked navy.

How Tidewater squeezes each crew, which is how each crew's story starts:
- **Local 9** loses its haulage contracts to Swiftbox's own fleet, and Swiftbox fights the union
  drive at the depot. Declan's number two, Danny, has already been bought.
- **Varrio 22** gets eviction notices: the Pits are "condemned" for the truck road. Rents in San
  Isidro double in a year.
- **Argo 7** finds its shipments coming in light and its harbor pilots refusing the family's ships:
  someone is making the docks too expensive to keep.

The plan is to let the crews tear each other apart over the shrinking pie, let Kowalski's task
force sweep up, and buy the empty land for nothing.

## The cast
Each person has one voice (a Chatterbox reference made with voice_ref) and a way of talking. Lines
are written to be read aloud: plain words, the person's rhythm in the punctuation, no stage
directions. Built: the first nine (the old Benny Lutz, fence and phone mentor with a recorded
welcome call, was retired on 2026-12-03 for the story's Benny: git tag `old-benny` has his file
and recordings; Declan, Danny, Eleni and Kostas go when their crews do; the new crews' people are
listed under The city). Canon, not built yet: Linda, Swifty, Rex Swift. Draft: the last four.

| Who | Side | Voice (reference) | How they talk |
|---|---|---|---|
| **Benny Lutz** | your buddy at Swiftbox, hired and fired by it six times, under a new name each time; into shady stuff, knows people. Wears a bucket hat. | `benny` (am_puck) | Fast, friendly, a salesman always half-pitching; calls everyone "pal". The first friendly voice. |
| **Hacksaw** | runs a chop shop; met at the strip club through Benny | (new) | Huge and quiet; only talks about cars. Weirdly gentle. |
| **Linda** | host of Linda Live and a late-night show | (new) | Bright, bubbly talk-show host who snaps to ice cold. |
| **Swifty** | Swiftbox's robot voice: the app, the help line, the firing texts | (new) | Cheerful, perfectly even. "I understand your frustration, [name]." |
| **Rex Swift** | Swiftbox's founder | (new) | Calm, clipped, oddly cheerful; a sudden loud honking laugh. |
| **Nico Reyes** | Varrio 22, runs the crew | `nico` (am_liam) | Young, cocky, quick, Chicano street talk that slides into Spanish when he's excited. Big plans, short fuse, funny when he's winning. |
| **Lupe Reyes** | Varrio 22, Nico's sister, the mechanic | `lupe` (ef_dora) | Dry, careful, the brains; a little Spanish slips out. Cleans up Nico's messes. |
| **Declan Rourke** | Local 9, the boss | `declan` (am_onyx, -2 st) | Old-school Irish-American union boss. Deep, slow, few words. Threatens by understating. |
| **Danny Keogh** | Local 9, Declan's number two | `danny` (am_echo, +1 st) | Southie motor-mouth: wired, talks too much, laughs at his own jokes. Selling Declan out. |
| **Eleni Kouris** | Argo 7, the old man's niece and voice | `eleni` (af_heart) | Polished and controlled, never raises her voice; dry amusement, menace underneath. Family first. |
| **Kostas Andreou** | Argo 7, the old man | `andreou` (em_santa, -2 st) | Old, unhurried, courteous; Greek comes out when he's moved. Calls only when it matters. |
| **Det. Ray Kowalski** | Bayhaven PD, on Price's payroll | `kowalski` (am_michael, -1 st) | Tired, sarcastic, matter-of-fact about the things he does. |
| **Harlan Price** | the developer, Tidewater's local face | `price` (bm_fable) | Smooth, warm, British, never says what he means. |
| **Ines Marlow** | Swiftbox VP, runs Project Tidewater | (new) | Calm, upbeat corporate; talks in metrics and "we". Never threatens: she tells you what the numbers say will happen to you. |
| **Cole Brandt** | Halyard, Swiftbox's security contractor | (new) | Ex-military, polite, short sentences, calls you by your full name. The one who comes for you. |
| **Tam Okafor** | picker at the Swiftbox depot, organizing it | (new) | Tired, funny, angry underneath; talks fast on breaks because breaks are short. The inside line. |
| **Ruth Adair** | reporter, the Bayhaven Courier | (new) | Old-school newsroom: blunt, curious, a smoker's laugh. Pays for what she can print. |

The player is your own character (any name, either voice). The story is told to and around you;
you answer in your own lines (content/player/player.json), never a fixed protagonist's.

## The story, one act at a time
Missions are numbered act.scene (as in the Bonnie & Clyde design). Each comes from a contact,
starts at a marker with their face on the map, and opens with a short scene. Odd jobs from the
payphones and phones carry on between them. Where a mission leaves the island it goes to its own
mission map (see below).

**Act 1: Valued family.** Decided with the user (2026-12-02):
- You start as a Swiftbox driver, and you work there a while. The first missions are literally
  that: delivering boxes for Swiftbox.
- Benny is your buddy at Swiftbox. Swiftbox has hired and fired him six times. He doesn't go by
  Benny there: after every firing he changes his name so he can get hired again. He wears a bucket
  hat.
- **Benny's grift**: shoot the back of a Swiftbox delivery truck and the doors come open; boxes
  fall out and can be stolen. Before the firing you find out about it (maybe he asks you to drop
  packages off at his house).
- **The firing**: someone calls the "How's my driving?" hotline, and you're both fired.
- To apologize, Benny takes you to a strip club and introduces you to **Hacksaw**, who runs a chop
  shop (Benny used to bring him Swiftbox deliveries of car parts). Hacksaw gets you into stealing
  cars, and he has better contacts: the way up.
- Benny keeps inviting you along on low-level crimes (side jobs when he rings). One is picking up
  some weed, which introduces you to a drug dealer, who later introduces you to someone in his gang
  with pull and more jobs. Somehow, through Benny, you keep getting introduced to the gangs, the
  mob, and the rest.
- **Kevin the camel** (Linda; in the game for certain): Linda hires you because the rental company
  won't collect Kevin. You haul him across Bayhaven in a horse trailer (trailers and hitching exist),
  and Linda narrates the job live on her show while you have the radio on. Linda gets this and a
  couple of other jobs, no more.
- **How Act 1 ends: "Return to Sender"** (the user, 2026-12-02). Benny's grift hits a truck carrying
  the Vescari family's case; Frankie Two Coats comes for Benny; everyone Benny introduced you to
  helps; the ledger is taken back from the Heritage Society; dinner with Sal Vescari, and you owe
  the mob a job.

**Act 1 in full: docs/ACT1.md** (overview, flow, cast, side jobs, what the engine needs) and
**docs/ACT1-MISSIONS.md** (all eighteen missions). Act 1 has no Rex Swift and no Swifty robots.

Agreed with the user (2026-12-02):
- **Benny's names**: a slightly different badge each rehire (Ben Lutes, Bernie Lutz, Kenny Butz,
  Benito Lutzini...), the same face and bucket hat in every badge photo. Swifty mixes them up.
- **The truck doors**: a Swiftbox truck's back doors take a few hits, then swing open and boxes
  tumble out behind it as it drives; pick them up like any item. Mostly junk, now and then a gun,
  car parts or cash. Swifty texts: "We have noted your interest in our products."
- The way in to the Sixty Block Kings is Smoke (Benny's weed guy) introducing you to K.T.

**Kept for later** (the user: not in Act 1 yet, but don't throw them away):
- **Rex Swift** in person, and his yacht.
- **A robot has your locker**: back at the depot after a shift, a Swifty is charging where your
  locker was and your things are in a box beside it. (The Swifty robots themselves are being built
  now: The brand, above, and docs/PLAN.md.)
- **Unit 404**: superseded by Swifty 404 (docs/SWIFTY.md).
- **What the Swifties remember** (the kill count, built with the robots): none destroyed, they're
  friendly, wave and sometimes warn you of cops; a few, they're wary; many, hostile (once they've
  amassed they swarm you, jam your phone, and Unit 404 puts a bounty on you); a great many, they flee.
- **The uprising**: now the Chippies' reveal night, "when the lights all blink twice"
  (docs/SWIFTY.md).
- **Peak Season**: Swiftbox's sale weekend as a heist window, with the Heritage Society hitting the
  same truck.

**Every character gets a proper build**: a 3D model in the game and a profile image (the phone's
contacts, the call bubbles, the mission marker's face), made well for each (docs/PLAN.md Q).

**Act 2: The squeeze** (earlier draft). The work starts going wrong in ways that aren't accidents.
- 2.1 *Rate card* (Declan): Swiftbox trucks are taking the Local's routes; hit a convoy. Danny tips
  Halyard: ambush.
- 2.2 *Eviction notice* (Nico): a demolition crew with a Halyard escort comes to the Pits. Hold the
  block.
- 2.3 *Manifest* (Eleni): tail a Swiftbox freight truck off the docks, across the bridge to the
  mainland. Mission map: **the Swiftbox Air Hub**. Find Tidewater's name on a crate.
- 2.4 *Favors* (Kowalski): your heat goes away if you plant a gun in a crew's car. Do it, or don't
  and have Kowalski for an enemy.
- 2.5 *On the clock* (Tam): get hired at the depot for a shift. Deliver real parcels (the cover),
  photograph the dispatch office's books on your break, walk out with everyone else.
- 2.6 *The leak* (Declan): prove it's Danny. What happens to him is your call; the Local remembers.
- 2.7 *Front page* (Ruth): get Tam's photos to the Courier alive. Halyard knows they exist.

**Act 3: The waterfront.** Price makes his move.
- 3.1 *Peak season* (scene, then city event): Swiftbox's sale week; vans and drones everywhere,
  Halyard on every corner of the depot.
- 3.2 *Task force* (all crews): Kowalski's sweep starts the war. Survive the night; get your crew's
  people out of the precinct.
- 3.3 *Larkspur Point* (Ruth / your crew): Price's house across the bay (mission map). The deeds,
  the ledger, or Price.
- 3.4 *Last mile* (your crew): Rex Swift's groundbreaking on the freighter *Constance* moored off
  Pier Nine (mission map). Take Tidewater apart in front of the cameras.

Ending: the crew you stood with longest holds the waterfront and its turf turns friendly to you; the
others don't forget. Siding with Price (2.4, then his offer in 3.2) is possible. He's very
generous. Right up to the end.

## Mission maps
Bayhaven stays the one open map. Some missions leave it, the GTA way: marker, a scene of the drive
out, a small mission-only map, a scene back (docs/PLAN.md Q6). Drafts:
- **The Swiftbox Air Hub**: the mainland airfield, cargo jets, sorting halls with conveyor lines and
  robot carts, a perimeter fence. (2.3; heists later.)
- **Larkspur Point**: Price's gated house on the bluff across the bay, a private dock, guards. (3.3)
- **The Constance**: a container ship's deck and holds, reached by boat. (3.4)
- **County Road 9**: a stretch of highway on the mainland for convoy jobs (the city itself keeps no
  highways, by the user's call).

## How it's told
Cutscenes are in-engine and top-down, short, and only for turns in the story; everything else is
played. Four kinds (docs/PLAN.md Q4):
- **Scenes**: the camera takes over (framing, a slow pan, a push in), letterbox bars, the cast as
  real people in the world walking to their marks and talking in voiced comic bubbles.
- **Panels**: a beat told in two to four comic panels, each a still from the game's own camera with
  a caption.
- **The Courier**: the Bayhaven Courier's front page after a big job, a photo from the scene and a
  headline (written by Ruth, mostly).
- **Calls and texts**, as now, and the radio: Linda Live and the news between songs pick up what
  you did.

## Calls (H1, first pass)
A call is a short, natural conversation between the caller and you: one turn per bubble, never
split up, 300 characters at most, and all of it voiced (your turns in the voice you picked for your
character). Nobody explains the game: they talk the way they would, and the job panel and map carry
the rest. A boss's first call runs straight from their introduction into the job. Lines never
assume whether you're a man or a woman. What a line says out loud never depends on the job's details (the
place, the payout): those are on the job panel and the map route. The caller sounds like a payphone
(narrow, analogue, a little hiss) or a cell (wider, a digital edge) by how the call came in, done
live in the browser from one clean recording.

First pass (voiced now): Benny's welcome (retired with the old Benny, tag `old-benny`); each boss's first call; a brief for each kind of job
(hit, torch, steal, courier, turf war) in each boss's voice, two takes on the words each; their
"done" and "you blew it" lines; the cell's "missed call", "busy" and "nothing right now".
