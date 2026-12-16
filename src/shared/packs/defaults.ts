// The engine's default rules and gang-respect tuning. A universe overrides what it wants
// (Universe.rules / .respect); anything naming a pack id (a weapon, an archetype) has no default
// here and comes only from the universe.

export const DEFAULT_RULES = {
  /** Players carry a cell phone (hud/phone.ts, server/game/missions/cell.ts): gangs ring with work,
   *  texts arrive in its inbox. Without one, texts show as notices and work comes from payphones
   *  only. (Radio is on when the universe lists stations; ATMs where specs say `atm`; payphones
   *  per respect.phonesPerGang.) */
  cellPhone: true,
  /** Car insurance, GTA Online style (server systems/insurance.ts, the phone's Insurance app): every
   *  car a player owns is insured. One that's destroyed is claimed back for an excess (`excess` of
   *  its price, at least `minExcess`; nothing when another player wrecked it, who's billed it
   *  instead) and is ready to call `wait` seconds later. (`premium` is no longer charged.) Null: no
   *  insurance, and a wrecked car is back next time. */
  insurer: null as { name: string; premium: number; excess: number; minExcess: number; wait: number } | null,
  /** Cheating at poker (systems/cardCheats.ts): slip in an ace, stack the deck on your deal, peek at
   *  your neighbors' cards; card sharps at the tables sometimes cheat too, and you can call them
   *  out. Off: nobody cheats and there's no calling out. */
  cardCheats: true,
  /** Respect a gang needs for you before it invites you to its back-room game. */
  cardInviteRespect: 40,
  /** A friend's game runs this many game minutes after they invite you or you call. */
  friendGameMinutes: 180,
  /** What gangs' job points look like: a payphone at the curb, or a timber post with a notice
   *  board and a bell (no phone ring; render/booths.ts). */
  jobPost: 'payphone' as 'payphone' | 'post',
  /** Gangs spray their tags (FactionSpec.brand / tags) on walls in their turf. */
  graffiti: true,
  /** Who works a walk-in counter when the layout doesn't name someone (a ped archetype id). */
  clerk: '',
  /** What a clerk who fights back pulls from under the counter if they carry no gun (weapon id). */
  counterGun: null as { weapon: string; ammo: number } | null,
  maxPlayers: 6,
  /** Every room is the same city, so a character's last spot means the same place in any room. */
  citySeed: 1337,
  /** Soldiers leave players alone unless they're inside a fenced compound (a base), wanted at
   *  least this badly (the level the army is called in at), or attacked a soldier lately. */
  militaryWanted: 5,
  militaryGrudgeS: 30,
  startCash: 2500,
  /** Weapons a new or respawned player carries (weapon ids). */
  startWeapons: [] as { weapon: string; ammo: number }[],
  deathCashLoss: 0.15,       // fraction of carried cash dropped on death
  /** A player's health creeps back: `perSec` hit points a second, once `delay` seconds have passed
   *  without being hurt. */
  healthRegen: { delay: 8, perSec: 1 },
  hospitalFee: 300,
  /** Down, not out (server systems/revive.ts): a player killed (not drowned) lies down `window`
   *  seconds before WASTED, untouchable, and an ambulance is called for them; another player within
   *  `reach` m holding the action key `hold` seconds gets them up with `hp` of their health (a
   *  paramedic too, for the fee, `medic` seconds at them: ai/tasks.ts). The downed player holding
   *  the action key `giveUp` seconds is WASTED at once (a tap does nothing). */
  revive: { window: 180, hold: 4, hp: 0.5, reach: 1.8, medic: 3, giveUp: 3 },
  /** Paramedics (server ai/gurney.ts): a resident down is too badly hurt to get up where they lie
   *  (hit by a vehicle, burning, or by this chance otherwise), so goes on the gurney to the hospital,
   *  kept in for `ward` game hours (from, to) before they're let out. Players are always got up where
   *  they lie. */
  medics: { gurney: 0.3, ward: [4, 12] as [number, number] },
  minimumFine: 100,         // ordinary bust in a town with a court clerk
  bustedFine: 0.2,          // fraction of cash paid when arrested
  /** Bail on a Jail Time sentence (shared/hardcore.ts bailFor, server systems/bail.ts): `base`, plus
   *  `perDay` a day of the sentence, plus each charge's (CrimeSpec.bail, else its heat times
   *  `perHeat`). Paid in full, it comes back to whoever paid it when the sentence would have ended;
   *  a bondsman takes `bond` of it instead, kept. Null: no bail here. */
  bail: { base: 250, perDay: 250, perHeat: 50, bond: 0.1 } as { base: number; perDay: number; perHeat: number; bond: number } | null,
  loseWeaponsOnDeath: true,  // a dead player leaves the guns they picked up (what they bought, they keep)
  heatDecayPerSec: 2.2,      // when no lawful unit can see you
  heatSightRange: 70,
  witnessRange: 40,
  gameMinutesPerSecond: 1,   // a day lasts 24 real minutes
  armorPrice: 600,
  healPrice: 200,
  // Businesses (server/game/systems/business.ts). Income piles up in each business's safe, up to
  // this many game hours of it; whatever's left at midnight goes to the bank, less the fee.
  safeHours: 8,
  safeSweepFee: 0.1,
  // Once a game day, a gang that respects you less than this may lean on a business on its turf.
  troubleBelow: 15,
  troubleChance: 0.5,
  troubleCrew: 3,
  troubleSeconds: 150,       // deal with them by then or they empty the safe
  payoffHours: 4,            // paying them off costs this many hours of the place's income...
  payoffRespect: 6,          // ...and they think better of you for it
  fenceMul: 1.6,             // your warehouse pays this much over the chop shop for a stolen car
  // The housing market (server/game/housing.ts). A home with nobody left living in it goes up for
  // sale after this many game hours; after it's been listed this long, each game hour a family may
  // buy it (this chance). A player selling a home gets this share of its price, at once.
  homeVacantHours: 6,
  homeListedHours: 12,
  homeSalePerHour: 0.06,
  homeSellBack: 0.9,
  /** The share of homes on the market a city keeps: this many stand empty and listed when it's
   *  made. While fewer are, families sell up slower (`homeSaleQuietPerHour` a listing an hour, not
   *  `homeSalePerHour`), and every game hour this many households (on average) move out of town. */
  homeVacancy: 0.04,
  homeSaleQuietPerHour: 0.004,
  homeMoveOutPerHour: 1,
  winterCamps: null as { buildIn: number; thawIn: number } | null,
  campSweeps: null as { intervalDays: number; hour: number; rebuildDays: number } | null,
  nightWork: null as { zones: string[]; perDistrict: number; start: number; end: number;
    price: number; recovery: number; sting: number; affiliated: number; arch: string } | null,
  residentHealth: null as import('./health').HealthRules | null,
  regionalCommute: null as null | { car: string; settleDays: number },
  /** Towns beyond the map, their entry end of the line and worker limit. */
  outsideTowns: [] as { name: string; entry: 'first' | 'last'; workers: number }[],
  /** Local job search, rent budget and household departure pressures per game day. */
  migration: null as null | { turnover: number; search: number; jobPull: number; rentShare: number; joblessDays: number; leaveJobless: number;
    crimeHeat: number; roughDays: number; leaveRough: number },
  /** The most a household at each means (0 hard up .. 3 wealthy) pays for a home. */
  homeMeansCeiling: [45000, 110000, 260000] as number[],
  /** Losing a home and finding one (server game/homelessness.ts): each day a household with nobody
   *  earning (no job, no pension) has this chance of falling a day behind with the rent, and at
   *  `listings.rent.evictDays` behind it's evicted (to a homeless camp, if it has room); each day
   *  someone of working age in a camp has this chance of finding work and a home. */
  homeless: { behindPerDay: 0.1, hiredPerDay: 0.03 },
  /** The phone's property app (server/game/sellow.ts, client hud/phoneSellow.ts): what it's
   *  called, what each kind of listing is called (its filters), a home's floor per room (m²: its
   *  room count), how many businesses for sale it lists, nearest you first, and where its price
   *  filter splits ($). `buildings`: the apartment buildings' names, each with one of
   *  its forms ("Marlowe" "Arms"; server/game/flats.ts; none: "Building" and a number). */
  listings: {
    name: 'Listings', estimateName: 'Estimate', buildings: { names: [] as string[], forms: [] as string[] },
    kinds: { house: 'Houses', flat: 'Apartments', business: 'Businesses', grounds: 'Ranches & zoos' } as Record<'house' | 'flat' | 'business' | 'grounds', string>,
    roomArea: 22, nearby: 40, bands: [50000, 150000, 500000] as number[],
    /** Game hours a player's offer on another player's listing stands (server game/sellowDeals.ts). */
    offerHours: 24,
    /** Renting homes (server game/rentals.ts): a day's rent on the market, as a share of the home's
     *  Sellestimate; the share of the market's empty homes put up for rent, not sale; a tenant this
     *  many days behind with the rent is evicted; a tenant away this many real days loses the lease. */
    rent: { rate: 0.004, share: 0.35, evictDays: 3, awayRealDays: 14 },
    /** Sellestimate (server game/sellestimate.ts): what a place is worth, listed or not. Its
     *  price × its district's market (a daily drift, pulled back toward 1) × a crime discount
     *  (each district's crime heat a day, kept this share overnight, this much off a heat point, no
     *  lower than the floor) + what's been done to it (each thing put down in a home, up to a cap;
     *  a business's days of takings). The app charts this many days of it. */
    estimate: { drift: 0.012, revert: 0.08, crimeKeep: 0.85, crimePer: 0.0005, crimeFloor: 0.75, item: 1500, items: 30000, takingsDays: 10, days: 30 },
  },
  /** The census (server/game/census.ts): an apartment building has a home for every this many m² of its
   *  floor space (footprint times stories), stairs and corridors included. */
  flatArea: 240,
  // Firms (server/game/firms.ts). What a worker's paid an hour, by their profession's means (0 hard
  // up .. 3 wealthy). A firm sells for this many days of what it clears at full staff (at least the
  // minimum); a player selling one gets this share at once. Staff not paid at midnight: this share quit.
  wages: [9, 15, 24, 40] as number[],
  // Family life (server/game/lifeEvents.ts): a year passes every this many game days. Each year a
  // couple young enough may have a child (this chance), and past this age each year's a little
  // likelier to be someone's last (this much more a year).
  yearDays: 7,
  birthChance: 0.12,
  oldAge: 68,
  oldAgeRisk: 0.012,
  firmPriceDays: 20,
  firmMinPrice: 15000,
  firmSellBack: 0.8,
  firmUnpaidQuit: 0.34,
  // The inventory (server game/items, docs/INVENTORY.md): your pockets' grids and a property's
  // stash grid ([wide, tall] cells; rigs and backpacks add their own); how long a dropped item lies
  // there (s); where goods are fenced (workplace tags); what turns up where (the chance there's
  // anything at all, and the most items); how many items lie about near each player; how often a
  // resident who drives has the car's key on them. What falls off a dead player (found things, cash,
  // found guns) lies there for `graveLife` s, marked on their map.
  pockets: [[1, 1], [1, 1], [1, 1], [1, 1]] as [number, number][],
  stashGrid: [10, 12] as [number, number],
  itemPickupLife: 180,
  graveLife: 600,
  fenceAt: ['verb:chopshop', 'verb:pawnshop'] as string[],
  loot: { body: [0.45, 2], trunk: [0.85, 3], safe: [1, 2], street: [1, 1] } as Record<'body' | 'trunk' | 'safe' | 'street', [number, number]>,
  streetItems: 1,
  carKeyChance: 0.6,
  // The bank job: blow the vault door; it pays out in cash piles, the alarm brings the law.
  vaultCash: [2500, 4000] as [number, number], // per pile (six piles)
  vaultWanted: 4,            // the alarm puts the robber on at least this many stars
  vaultReset: 600,           // seconds before the vault is closed and restocked (once empty of people)
  // Hold-ups (server/game/systems/robbery.ts): point a gun at a clerk from inside the shop.
  robRange: 7,               // meters from the clerk
  robStart: 0.6,             // seconds of covering them before they put their hands up
  robSeconds: 10,            // to empty a full till while you keep them covered
  robGrace: 1.5,             // seconds you can look away before they stop handing it over
  robAlarm: 4,               // seconds in, the silent alarm goes off...
  robWanted: 2,              // ...putting you on at least this many stars
  tillRefill: 900,           // seconds for an emptied till to fill up again
  // Bailing out of a moving vehicle (m/s): up to `bailFall` (about 32 km/h) you step out; above it
  // you're thrown down and hurt (more the faster); at `bailDie` (about 95 km/h) it kills you.
  bailFall: 9,
  bailDie: 26,
  // Vehicle damage. Dents show every hit in full, but a vehicle only loses `vehicleHpTake` of it in
  // health, so it takes a beating before it catches fire. Crashes start to hurt above `crashSafe`
  // (closing speed, m/s; walls `wallSafe`) and do `crashDamage` / `wallDamage` per m/s over that.
  vehicleHpTake: 0.5,
  crashSafe: 5, crashDamage: 9,
  wallSafe: 8, wallDamage: 8,
  // Below `wearFrom` of its health (its engine) a vehicle drives worse, worst when wrecked: down to
  // `wearPower` of its pull and `wearSpeed` of its top speed. Its parts (shared/sim/parts.ts, wear.ts):
  // bent steering pulls it to one side by up to `wearPull` of full lock; flat tires (all four) leave
  // it `flatGrip` of its grip and `flatSpeed` of its top speed, and a flat front pulls `flatPull` of
  // full lock its way; worn-out brakes bite with `brakeLeft` of their force.
  wearFrom: 0.7, wearPower: 0.5, wearSpeed: 0.6, wearPull: 0.12,
  flatGrip: 0.55, flatSpeed: 0.8, flatPull: 0.1, brakeLeft: 0.3,
  // A hit wears the parts on the side it lands by its damage as a share of the vehicle's health
  // times `partWear` (and each part's share there: server combat/parts.ts); a bullet that hits has
  // `puncture` chance of flattening a tire on that side. A radiator below `leakFrom` leaks: driving,
  // the engine heats up (`heatRate` a second with no radiator left) and cools at `coolRate`;
  // overheated it loses `cookHp` of its health a second, down to `cookFloor` (it seizes, it
  // doesn't blow).
  partWear: 1.2, puncture: 0.12,
  leakFrom: 0.6, heatRate: 0.03, coolRate: 0.05, cookHp: 0.02, cookFloor: 0.15,
  // Mechanics (server systems/mechanic.ts) charge `repairRate` of the vehicle's price per whole part
  // fixed (between `repairMin` and `repairMax` a part); body shops (respray) do paint and bodywork.
  // Duct tape and a toolkit patch a part up only so far (items' `upTo`).
  repairRate: 0.03, repairMin: 40, repairMax: 2500,
  // Shooting a hand weapon from a vehicle (radians either side of straight ahead): out of a car's
  // window the driver fires from ahead around to just past square to the car (`windowArc`, ~95°);
  // riding open (a bike, an open-top, a horse, a wagon bench) you can twist around further
  // (`openArc`, ~150°), just not straight back.
  windowArc: 1.66, openArc: 2.62,
  // Jobs done with company: other players riding with you, or this close when it's done, split the
  // pay evenly with you.
  shareRange: 30,
  pedCap: 260,
  carCap: 140,
  vehicleCap: 300,           // all vehicles incl. parked
  pedCapPerPlayer: 55,
  carCapPerPlayer: 32,
  spawnRadius: [85, 165] as [number, number],
  despawnRadius: 210,
  interestRadius: 190,
  chopValue: 0.25,           // chop shop pays this fraction of a vehicle's price
  revivePayout: 0,
  killBounty: 0,
  /** Experience (shared/levels.ts, server game/xp.ts): level 2 takes `xpCurve[0]`, and each level
   *  after that `xpCurve[1]` more than the one before; levels stop at `maxLevel`. */
  xpCurve: [500, 250] as [number, number],
  maxLevel: 100,
  /** XP for: a story mission passed (unless it gives its own `xp`), a job passed, a hold-up that
   *  got money. Everyone on a mission gets the lot, not a share. */
  xp: { story: 300, job: 150, robbery: 75 },
  /** What levels open up: at `level`, the thing `id` (whatever names it: a vehicle, a weapon, a
   *  shop's stock), `label` as the level-up notice says it. None yet. */
  levelUnlocks: [] as { level: number; id: string; label: string }[],
};
export type Rules = typeof DEFAULT_RULES;

export const DEFAULT_RESPECT = {
  min: -100,
  max: 100,
  hostileBelow: -40,         // the gang attacks you on sight
  noWorkBelow: -20,          // their phones stop ringing for you
  killMember: -3,            // killing one of theirs
  killRival: 1,              // ...and their rivals like it
  phoneCooldown: 45,         // seconds before the same booth rings again for you
  frenzyRespawn: 240,        // seconds before a used crate comes back
  phonesPerGang: 5,
  frenzyCrates: 8,
  // Cell phone: a gang that respects you this much texts you its number and calls with work.
  cellAt: 25,
  cellCallEvery: [120, 240] as [number, number], // seconds between calls while you're free
  cellRing: 20,              // seconds a call rings before it's missed
  cellPay: 1.25,             // jobs by phone pay this much more than payphone work
  cellDialCooldown: 90,      // seconds before the same contact has work for you again
  // The mentor (the cast member marked "mentor"): rings with a nudge after this long free while no
  // crew has your number, and stops dealing with you after this many blown jobs in a row.
  mentorNudgeAfter: 240,
  mentorFedUpAfter: 3,
};
export type Respect = typeof DEFAULT_RESPECT;
