// The check scripts CI runs, and the files each one covers (docs/PLAN.md O, "Smarter tests").
// A push runs only the checks whose covered files changed (scripts/tests/select.mjs); the nightly run
// and every rc-* tag run them all. A check covers:
//   - its own script, every file it imports directly (read from the script) and `scripts/universe.ts`
//     when it runs through it;
//   - its `covers` globs: the feature it checks, reached through Room rather than imported;
//   - for engine checks (all but `engine: false`), the ENGINE files every room runs on, and the content
//     of the universe it runs in (UNIVERSE_CONTENT), less the browser-only files (CLIENT_ONLY);
//   - for engine checks too, any file a room or the city generator reaches by imports (from
//     ENGINE_ROOTS) that no list here names: a change to it runs every engine check, never none.
// Any change to ALWAYS runs every check. When unsure, cover more: a missed check waits for the nightly.
// (The nightly run starts only once checks.yml is on main: GitHub runs schedules from the default branch.)
// `skip` parks a check (named in PLAN O "Failing checks"): no run picks it until it's fixed and the
// skip is removed. `weight` is a rough run time (1 = a typical check), used to balance CI's jobs.
// `serial` runs a check alone, after the rest, when test-all runs several at once (`--jobs`): one that
// listens on a port, launches a browser, busies every core or asserts on wall-clock time.

/** Changes that run every check: the runner, this list, the build and CI itself. */
export const ALWAYS = [
  'package.json', 'package-lock.json', 'tsconfig.json', '.github/workflows/checks.yml',
  'scripts/test-all.mjs', 'scripts/tests/**',
];

/** What every room runs on: the room, the world and its city, the packs registry, physics, the
 *  tick's core systems and the AI's spine. */
export const ENGINE = [
  'src/server/room.ts', 'src/server/persist.ts', 'src/server/characters.ts',
  'src/server/game/{world,factory,entities,spatial,census,residentPool,families,professions,determinism}.ts',
  'src/server/game/systems/{movement,contacts,players,population,snapshot,tickGuard,spawnPoints}.ts',
  'src/server/game/ai/{brain,tasks,behaviours,route,driving,junctions}.ts',
  'src/server/game/combat/damage.ts',
  'src/shared/packs/**', 'src/shared/sim/**',
  'src/shared/{protocol,rng,math,gameTime,materials,verbs,levels,placing}.ts',
  'src/shared/world/{city,cityTypes,mapTypes,worldSpec,layoutCtx,roadgen,lotgen,placegen,railgen,collision,shapes,levels,traffic}.ts',
  'src/universes/index.ts',
];

/** Where a room's code starts: whatever these reach by imports and no list names counts as ENGINE. */
export const ENGINE_ROOTS = ['src/server/room.ts', 'src/shared/world/city.ts', 'src/universes/index.ts'];

/** Each universe's own content (its index, rules, places, peds, vehicles and the content folder). */
export const UNIVERSE_CONTENT = {
  bayhaven: ['src/universes/bayhaven/**', 'content/characters/**/*.json', 'content/player/*.json'],
  redrock: ['src/universes/redrock/**', 'content/redrock/**/*.json'],
};

/** Files inside the folders above that run only the checks naming them: the browser's own (models,
 *  the client entry, sound and look) and content a single feature reads (card tables, camps, jobs). */
export const CLIENT_ONLY = [
  'src/universes/*/client.ts', 'src/universes/*/*Models.ts', 'src/universes/*/models/**',
  'src/universes/*/{modelParts,dashes,dashFaces,palette,ambience,radio,vendorSongs,chatter}.ts',
  'src/universes/*/{tables,camps,missions,story,cheats,zooAnimals,airportFood}.ts', 'content/story/**',
];

const SERVER_TOP = ['src/server/*.ts', 'src/server/roomWorker.mjs', 'src/server/db/**', 'scripts/saveStore.ts'];
const PARKING = ['src/server/game/ai/{parking,parkingFootprint,manoeuvres,roadObstruction}.ts', 'src/shared/world/{driveway,parkingLayout,impound}.ts', 'src/server/game/householdParking.ts'];
const TOWING = ['src/server/game/systems/{towing,heavyRecovery,depotYard,trailers,hitching}.ts', 'src/server/game/ai/{wheelLift,wreckerManoeuvre,towPass,freightClearance,freightExit,freightPickup}.ts', ...PARKING];
const CAMPS = ['src/server/game/{campLife,campCensus,homelessness}.ts', 'src/server/game/ai/relief.ts', 'src/server/game/systems/drifters.ts', 'src/shared/world/{camps,campProps}.ts', 'src/universes/*/camps.ts'];
const LIFE = ['src/server/game/{lifeEvents,habits,outings,kinship,housing,movingOut,activity,feelings,familyNames}.ts', 'src/server/game/ai/commute.ts'];
const INDOORS = ['src/server/game/ai/doors.ts', 'src/server/game/systems/{lifts,doorways}.ts', 'src/shared/world/{interiors,genericInteriors,doors,doorState,floors,storeys,storeyRooms,stairs,frontDoor,roofDoors,roofStairs}.ts'];
const POLICE = ['src/server/game/systems/{wanted,dispatch,stationFleet,jail,sightLines}.ts', 'src/server/game/ai/{reactions,dragOut}.ts', 'src/server/game/serviceRoster.ts'];

const CITY_ECONOMY = [...LIFE, 'scripts/tests/economy-city.ts', 'src/server/game/{circuitAddresses,census,firms,firmBook,shopStaff,serviceRoster,rentals,inspection,homelessness,systems/population}.ts',
  'src/server/{persist,roomSaver}.ts', 'src/shared/world/{interiors,circuit}.ts', 'src/universes/bayhaven/speedway.ts'];

/** @typedef {{ script: string, via?: string, universe?: string, engine?: boolean, covers?: string[], skip?: string, weight?: number, timeout?: number, serial?: boolean }} Check */

/** @type {Check[]} */
export const CHECKS = [
  { script: 'combat-audit', covers: ['scripts/combat/attackFixture.ts', 'src/server/game/combat/**', 'src/server/game/ai/arrest.ts', 'src/server/game/items/gearGuns.ts', 'src/server/game/systems/{contacts,players,projectiles,revive}.ts'] },
  { script: 'keyboard-capture', engine: false, covers: ['src/client/game/{keyboardCapture,browserKeys,accessSettings,input}.ts', 'src/client/hud/{keyboardMode,menu}.ts'] },
  { script: 'hit-history', covers: ['src/server/game/combat/{hitHistory,shotTargets,ranged,fire}.ts', 'src/server/game/systems/{inputBudget,players,snapshot}.ts', 'src/client/game/game.ts', 'src/shared/protocol.ts'] },
  { script: 'cover-control', covers: ['src/shared/sim/{coverIntent,combatLean}.ts', 'src/client/{game/predict,game/ownRecoil,game/input,game/game,hud/coverHint}.ts', 'src/server/game/combat/{lean,fire}.ts', 'src/server/game/systems/{players,snapshot}.ts'] },
  { script: 'cover-tactics', covers: ['src/server/game/ai/{combat,cover,coverGeometry,tasks}.ts', 'src/server/game/systems/movement.ts', 'scripts/combat/labTactics.ts'] },
  { script: 'ctrl-crouch', engine: false, covers: ['src/client/game/{controls,combatBindings,input,layouts,accessSettings,crouchInput}.ts'] },
  { script: 'attack-flight', covers: ['scripts/combat/attackFixture.ts', 'src/shared/sim/{flightTrace,projectileFlight,throwRelease,lob}.ts', 'src/shared/world/collision.ts', 'src/client/{game/freeAim,game/throwAim,render/throwPreview}.ts', 'src/server/game/combat/{fire,throwing,shotTargets}.ts', 'src/server/game/systems/projectiles.ts'] },
  { script: 'attack-parity', covers: ['scripts/combat/attackFixture.ts', 'src/server/game/combat/{melee,meleeContact,meleeGuard,damage,blastExposure,throwing}.ts', 'src/server/game/systems/{projectiles,snapshot}.ts', 'src/client/render/effects.ts', 'src/shared/protocol.ts'] },
  { script: 'weapon-actions', covers: ['src/shared/sim/weaponAction.ts', 'src/server/game/combat/{fire,weaponActions,driverGun}.ts', 'src/server/game/systems/{players,snapshot}.ts', 'src/shared/weaponParts.ts', 'src/client/game/ownRecoil.ts'] },
  { script: 'combat-presentation', covers: ['src/client/game/{fxRouter,shotFeedback,accessSettings,combatFeel}.ts', 'src/client/render/{fpWeapon,eyeKick,camera}.ts', 'src/client/hud/{crosshair,hurtEdge}.ts', 'src/shared/sim/weaponAction.ts'] },
  { script: 'combat-reports', covers: ['src/server/game/combat/{reports,damage,ranged,fire}.ts', 'src/server/game/systems/{revive,snapshot}.ts', 'src/shared/combatEvents.ts', 'src/client/game/{combatFeedback,combatTelemetry,combatFeel,fxRouter}.ts', 'src/shared/protocol.ts'] },
  { script: 'weapon-balance', covers: ['scripts/combat/balance.ts', 'src/shared/sim/{weaponDamage,recoil,hitRegions}.ts', 'src/shared/weaponParts.ts', 'src/universes/bayhaven/weapons.ts', 'src/server/game/combat/gunAim.ts'] },
  { script: 'combat-pose', covers: ['src/shared/sim/{combatPose,combatStance,combatLean,combatTrace,hitRegions}.ts', 'src/shared/world/headClearance.ts', 'src/client/{net/entities,game/crouchInput,render/crouchPose}.ts', 'src/shared/protocol.ts'] },
  { script: 'combat-parity', covers: ['src/server/game/combat/**', 'src/shared/sim/**', 'src/shared/world/{collision,headClearance}.ts', 'src/server/game/systems/{players,snapshot}.ts', 'src/client/game/{freeAim,shotTargets,predict}.ts', 'src/shared/protocol.ts'] },
  { script: 'combat-regions', covers: ['src/shared/sim/{hitRegions,combatStance,muzzleClear,aimRay,physics}.ts', 'src/client/game/{combatFeel,fxRouter}.ts', 'src/client/{hud/crosshair,render/crouchPose}.ts', 'src/shared/protocol.ts'] },
  { script: 'combat-foundation', covers: ['src/server/game/combat/**', 'src/shared/sim/{hitRegions,combatStance,muzzleClear,aimRay,physics}.ts', 'src/server/game/systems/{players,snapshot,righting}.ts', 'src/client/game/{freeAim,predict,coverView,viewMode,input,controls,gamepad,layouts}.ts', 'src/shared/protocol.ts'] },
  { script: 'last-world', engine: false, covers: ['src/client/{main,lobby}.ts', 'src/client/index.html', 'src/client/front/{lastWorld,backdrop,launch}.ts', 'src/client/net/connection.ts', 'src/shared/calendar.ts', 'src/universes/index.ts'] },
  { script: 'calendar-recovery', covers: [...SERVER_TOP, 'src/shared/calendar.ts', 'scripts/calendar-fixtures.ts'] },
  { script: 'calendar-persistence', covers: [...SERVER_TOP, 'src/shared/calendar.ts', 'src/server/game/systems/startingMonth.ts', 'scripts/calendar-fixtures.ts'], weight: 3 },
  { script: 'calendar-workers', covers: [...SERVER_TOP, 'src/shared/calendar.ts', 'scripts/calendar-fixtures.ts'], weight: 3 },
  { script: 'input-budget', covers: ['src/server/room.ts', 'src/server/game/systems/{players,inputBudget}.ts', 'src/shared/protocol.ts'] },
  { script: 'netcode', weight: 4, covers: ['src/server/game/systems/{players,inputBudget,snapshot}.ts', 'src/client/game/game.ts'] },
  { script: 'snapshot-sharing', covers: ['src/server/game/systems/{movement,pedestrianSweep}.ts'] },
  { script: 'multiplayer-motion', engine: false, covers: ['src/client/game/{game,predict,obstacles}.ts', 'src/client/net/entities.ts'] },
  { script: 'nearby-playback', engine: false, covers: ['src/client/net/entities.ts', 'src/client/game/obstacles.ts'] },
  { script: 'collision-chain', engine: false, covers: ['src/server/game/systems/contacts.ts', 'src/shared/sim/dynamic.ts', 'src/client/game/{game,obstacles}.ts', 'src/server/game/spatial.ts'] },
  { script: 'room-geometry', covers: INDOORS },
  { script: 'asset-settlement', covers: ['src/server/{reset,deleteGame,handovers,persist}.ts', 'src/server/game/items/{gear,gearSave,stashes,trunks}.ts'] },
  { script: 'trade-parts', covers: ['src/server/game/items/{inventory,trade,gear,gearGuns,gearSave}.ts'] },
  { script: 'insurance-claims', covers: ['src/server/characters.ts', 'src/server/game/systems/{insurance,carDelivery}.ts', 'src/shared/cover.ts', 'src/client/hud/phoneCover.ts', 'src/client/lobby/{characterStore,characterPersistence}.ts'] },
  { script: 'character-alias', engine: false, covers: ['src/client/front/builder/builder.ts', 'src/server/game/story/story.ts', 'content/story/act1/1.6.json'] },
  { script: 'vehicle-cabins', engine: false, covers: ['art/{car,cabin,cabin_seats,parts,monster,build}.py', 'art/specs/{cabins,vehicles}.json', 'src/client/{models/vehicles.glb,game/carEye.ts,render/seated.ts}'] },
  { script: 'gaits', covers: ['src/shared/packs/{gaits,characters}.ts', 'src/client/front/builder/{builder,stage}.ts', 'src/client/render/{pedMesh,gaitPose,worldView}.ts', 'src/server/game/systems/snapshot.ts'] },
  { script: 'foot-contact', engine: false, covers: ['src/client/render/{pedDress,pedMesh,gaitPose,footContact,crouchPose,skatePose,pedPoses,danceMoves}.ts', 'src/shared/packs/{gaits,wardrobe}.ts'] },
  { script: 'wardrobe-fit', engine: false, covers: ['src/client/render/{pedDress,pedMesh,pedGear}.ts', 'src/shared/packs/{wardrobe,hairstyles}.ts'] },
  { script: 'driving-visuals', engine: false, covers: ['src/client/render/{glassTint,roadMarkings,coastalWater,beaches,water,parkBenches,instancedLevels}.ts', 'art/park.py', 'src/client/models/park.glb'] },
  { script: 'hud-layout', engine: false, covers: ['src/client/hud/{hudLayout,objectiveBadge,missionHud,performancePanel,raceHud,menu,compass}.ts', 'src/client/hud/{raceHud,hotbar}.css', 'src/client/style.css'] },
  { script: 'map-navigation', covers: ['src/client/hud/{bigMap,mapPlayers,mapTouch}.ts', 'src/client/game/{waypoint,route}.ts', 'src/server/room.ts'] },
  { script: 'display-units', engine: false, covers: ['src/client/game/{units,settingsRegistry,mirrorSettings}.ts', 'src/client/hud/**', 'src/client/render/dashFace.ts'] },
  { script: 'seasonal-scenery', engine: false, covers: ['src/client/render/{farmCrops,farmCropArt,seasonLook,holidayLights,holidayView}.ts', 'src/shared/world/{rinks,parkLayout}.ts'] },
  { script: 'camera-switch', engine: false, covers: ['src/client/game/{game,viewMode,cameraZoom,viewSettings}.ts', 'src/client/render/{seatView,camera}.ts'] },
  { script: 'bayhaven-readability', engine: false, covers: ['src/client/models/*.glb', 'src/universes/bayhaven/{pets,zones}.ts', 'src/client/render/{buildingStreetFloor,cityMeshes,roadMarkings,roadSnowLook}.ts'] },
  { script: 'exterior-doorways', covers: [...INDOORS, 'src/client/render/{buildingMaterial,cityMeshes,doorLeaves,hideable,interiors}.ts', 'src/client/game/game.ts'] },
  { script: 'interior-ceilings', covers: [...INDOORS, 'src/client/render/{roomCeiling,interiors,seatView,stairFlights}.ts', 'src/client/game/{game,viewMode,headroom}.ts', 'src/shared/world/fireEscapes.ts'] },
  { script: 'vehicle-chase', engine: false, covers: ['src/client/game/{viewMode,vehicleChase,chaseOrbit}.ts', 'src/client/render/seatView.ts', 'src/universes/bayhaven/vehicles.ts'] },
  { script: 'render-streaming', engine: false, covers: ['src/client/render/**', 'src/client/game/{game,input,mirrorSettings}.ts', 'src/client/hud/performancePanel.ts', 'src/client/hud/drivingFrames.ts', 'vite.config.ts'] },
  { script: 'starter-kit', covers: ['src/server/room.ts', 'src/server/characters.ts', 'src/server/game/systems/players.ts', 'src/server/game/items/{gearGuns,gearSave,gear}.ts'] },
  { script: 'inventory', covers: [...SERVER_TOP, 'src/server/game/items/**', 'src/server/game/sellowDeals.ts'] },
  { script: 'bail', covers: ['src/server/game/systems/{bail,jail}.ts', 'src/server/fate.ts', 'src/shared/{hardcore,verbs,roomSettings}.ts'] },
  { script: 'harbour', weight: 8, covers: ['src/shared/world/{buildingUse,city,harbour*,fishMarket,genericInteriors,placegen}.ts', 'src/server/game/{census,firms,shopStaff,serviceRoster,systems/fishMarket}.ts', 'src/universes/bayhaven/{harbourWork,places,zones}.ts'] },
  { script: 'speedway', covers: ['src/shared/world/{circuit,circuitTrack,lotgen,placegen,interiors}.ts', 'src/universes/bayhaven/{speedway,country}.ts'] },
  { script: 'race-traffic', engine: false, covers: ['src/server/game/systems/{races,raceDriver,raceTraffic}.ts'] },
  { script: 'race-field', covers: ['src/server/game/systems/{races,raceGrid,raceDriver,raceTraffic,contacts,movement}.ts', 'src/server/game/combat/{damage,parts}.ts'] },
  { script: 'street-queue', covers: ['src/server/game/ai/driving.ts', 'src/server/game/systems/streetRace.ts', 'src/shared/world/streetLoop.ts'] },
  { script: 'street-loop', covers: ['src/server/game/systems/{races,streetRace}.ts', 'src/shared/{race,world/streetLoop}.ts', 'src/client/hud/{phoneStreet,phone,raceRows,raceHud}.ts'] },
  { script: 'race-classes', covers: ['src/server/game/systems/{races,raceGrid,carMods,carDelivery,towing,economy}.ts', 'src/client/hud/{raceRows,raceHud,paintGarage}.ts', 'src/shared/race.ts', 'src/universes/bayhaven/speedway.ts'] },
  { script: 'races', covers: ['src/server/game/systems/{races,raceGrid,raceDriver,raceTraffic}.ts', 'src/shared/{race,verbs}.ts', 'src/shared/world/{circuit,circuitTrack}.ts', 'src/shared/sim/physics.ts', 'src/universes/bayhaven/speedway.ts'] },
  { script: 'breakout', covers: ['src/server/{room,fate}.ts', 'src/server/game/systems/{jail,breakout,wanted}.ts', 'src/shared/{protocol,hardcore}.ts', 'src/client/hud/chargeSheet.ts', 'src/universes/bayhaven/prison.ts'] },
  { script: 'prison', covers: ['src/shared/world/{walledSite,lotgen,placegen,interiors}.ts', 'src/server/game/systems/jail.ts', 'src/server/fate.ts', 'src/universes/bayhaven/{prison,prisonPlan}.ts'] },
  { script: 'check-out', covers: ['src/server/{checkOut,startOver,fate}.ts', 'src/server/game/systems/jail.ts', 'src/shared/hardcore.ts'] },
  { script: 'jail-restart', covers: ['src/server/fate.ts', 'src/server/characters.ts', 'src/server/game/systems/{jail,players}.ts', 'src/shared/hardcore.ts', 'src/server/game/items/gearSave.ts'] },
  { script: 'market', covers: ['src/client/game/interact.ts', 'src/server/game/items/shop.ts', 'src/universes/bayhaven/{items,squares}.ts', 'src/server/game/systems/market.ts', 'src/server/game/serviceRoster.ts', 'src/shared/world/{market,stalls,squareLayout}.ts'] },
  { script: 'invites', engine: false },
  { script: 'snotify-shuffle', engine: false, covers: ['src/client/hud/snotify.ts', 'content/radio/*/tracks.json'] },
  { script: 'vendor-playback', covers: ['src/client/audio/{vendorMusic,vendorSynth,vendorWorker}.ts', 'src/client/game/ambient.ts', 'src/universes/bayhaven/vendorSongs.ts'] },
  { script: 'holiday-months', covers: ['src/shared/radioSeason.ts', 'src/client/audio/{radio,snotify,venueMusic,radioDefault}.ts', 'src/client/hud/jukebox/catalog.ts', 'src/server/game/systems/jukebox.ts', 'src/universes/bayhaven/radio.ts', 'content/radio/*/tracks.json'] },
  { script: 'rinks', covers: ['src/server/game/systems/{rinks,rinkSkaters}.ts', 'src/shared/world/{rinks,parkLayout}.ts', 'src/shared/sim/skate.ts', 'src/universes/bayhaven/{rink,items}.ts'] },
  { script: 'pad-guard', engine: false, covers: ['src/client/game/{padGuard,gamepad,layouts,input}.ts', 'src/client/arcade/screen.ts'] },
  { script: 'controls-clash', engine: false, covers: ['src/client/game/{controls,gamepad,layouts,input}.ts'] },
  { script: 'rooms', covers: SERVER_TOP },
  { script: 'payment-app', covers: ['src/server/db/**', 'src/server/{payments,room,workerRoom,roomWorker}.ts', 'src/shared/{ome,protocol}.ts', 'src/client/hud/{phone,phoneOMe}.ts', 'src/client/hud/phoneOMe.css'] },
  { script: 'payment-ledger', covers: ['src/server/db/**', 'src/server/{payments,room,workerRoom,roomWorker,roomSaver,lobbyJoin}.ts', 'src/shared/protocol.ts'] },
  { script: 'store', engine: false, covers: ['src/server/db/**', 'src/server/{deleteGame,handovers,persist,settleSaves,settleWorker,lobbyJoin,worldOpening,startOver,accountRoutes}.{ts,mjs}', 'scripts/{store-accounts,store-review,players}.ts'] },
  { script: 'save-backup', covers: ['src/server/{room,roomSaver,roomRecovery}.ts', 'src/server/db/{roomStorage,memoryStore}.ts', 'scripts/saveStore.ts'] },
  { script: 'character-import', engine: false, covers: ['src/client/lobby/{account,characterStore,serverCharacters}.ts', 'src/server/{accountRoutes,peerWindow}.ts'] },
  { script: 'accounts', engine: false, covers: ['src/server/{accountRoutes,recoveryRoutes,http,characters}.ts', 'src/server/db/{keys,accountTypes,memoryAccounts,characterRows,characterDoc}.ts', 'scripts/players.ts'] },
  { script: 'public-games', covers: [...SERVER_TOP, 'src/server/game/systems/cheats.ts', 'src/client/front/{launch,rooms}.ts', 'src/client/front/screens/{games,multiplayer}.ts', 'src/client/net/connection.ts', 'src/client/lobby/characterStore.ts'] },
  { script: 'persistence', covers: [...SERVER_TOP, 'src/server/game/items/gearSave.ts'] },
  { script: 'durable-transfers', covers: [...SERVER_TOP, 'src/server/handovers.ts'], weight: 3 },
  { script: 'save-off-tick', covers: [...SERVER_TOP], serial: true },
  { script: 'delete-games', covers: [...SERVER_TOP, 'src/server/game/items/{stashes,gearSave}.ts', 'src/server/game/vehicleRegistry.ts'] },
  // What a character held in a game, each released its own way (server/startOver.ts clearHoldings).
  // (Serial: it listens on a port.)
  { script: 'start-over', serial: true, covers: [...SERVER_TOP, 'src/server/game/{housing,rentals,firmBook,ownedServices,sellow,sellowDeals,movingOut,vehicleRegistry}.ts',
    'src/server/game/zoo/zooBook.ts', 'src/server/game/items/{stashes,placements,inventory,trunks}.ts', 'src/server/game/systems/{crews,economy,business}.ts'] },
  { script: 'tables', covers: ['src/server/game/systems/{card,keno}*.ts', 'src/shared/games/**', 'src/shared/world/tables.ts', 'src/universes/*/tables.ts'] },
  { script: 'melee', covers: ['src/server/game/combat/**', 'src/shared/meleeSwing.ts'] },
  { script: 'melee-pose', covers: ['src/client/render/{meleePose,fpSwing,keyframes,weaponPose}.ts', 'src/shared/meleeSwing.ts'] },
  { script: 'melee-guard', covers: ['src/server/game/combat/**', 'src/shared/meleeSwing.ts', 'src/shared/sim/parkour.ts', 'src/server/game/systems/{players,parkour}.ts'] },
  { script: 'melee-swing', covers: ['src/server/game/combat/**', 'src/shared/meleeSwing.ts', 'src/server/game/systems/{players,movement}.ts'] },
  { script: 'combat-ai', covers: ['src/server/game/combat/**', 'src/server/game/ai/{combat,cover,arrest,tasks}.ts', 'src/shared/sim/{coverLean,recoil}.ts'] },
  { script: 'combat-feel', covers: ['src/server/game/combat/**', 'src/shared/sim/recoil.ts', 'src/server/game/systems/{players,economy}.ts', 'src/server/game/items/{loot,inventory}.ts'] },
  { script: 'free-aim', covers: ['src/server/game/combat/**', 'src/shared/sim/{aimRay,gunHold}.ts', 'src/client/game/freeAim.ts', 'src/server/game/systems/players.ts'] },
  { script: 'gunplay', covers: ['src/server/game/combat/**', 'src/shared/sim/recoil.ts', 'src/client/game/{ownRecoil,freeAim}.ts', 'src/universes/*/weapons.ts', 'src/shared/weaponParts.ts'] },
  { script: 'lean-out', covers: ['src/server/game/combat/**', 'src/shared/sim/{leanOut,firingArc}.ts', 'src/server/game/systems/snapshot.ts', 'src/universes/*/{weapons,vehicles}.ts'] },
  { script: 'truck-bed', covers: ['src/shared/sim/{truckBed,leanOut,firingArc}.ts', 'src/server/game/factory.ts', 'src/server/game/systems/{players,occupants,contacts,hitching}.ts', 'src/server/game/combat/fire.ts', 'src/universes/*/vehicles.ts'] },
  { script: 'driver-gun', covers: ['src/server/game/combat/{driverGun,fire}.ts', 'src/shared/sim/firingArc.ts', 'src/server/game/factory.ts', 'src/server/game/systems/players.ts', 'src/universes/*/{weapons,vehicles}.ts'] },
  { script: 'accuracy', covers: ['src/server/game/combat/**', 'src/shared/sim/recoil.ts', 'src/universes/*/{weapons,peds}.ts'] },
  { script: 'free-aim-slopes', universe: 'redrock', covers: ['src/server/game/combat/**', 'src/shared/sim/{aimRay,gunHold}.ts', 'src/client/game/freeAim.ts', 'src/shared/world/terrain.ts'] },
  { script: 'molotov-fire', covers: ['src/server/game/combat/**', 'src/server/game/systems/projectiles.ts'] },
  { script: 'boom-sounds', covers: ['src/server/game/combat/damage.ts', 'src/server/game/systems/projectiles.ts', 'src/client/audio/{glass,sound}.ts', 'src/client/game/fxRouter.ts'] },
  { script: 'grenades', covers: ['src/server/game/combat/**', 'src/shared/sim/lob.ts', 'src/server/game/systems/{projectiles,players}.ts'] },
  { script: 'calendar', covers: ['src/shared/{calendar,daylight,gameTime}.ts', 'src/shared/world/weather.ts', 'src/server/game/systems/{weather,cheats}.ts'] },
  { script: 'starting-month', covers: ['src/shared/calendar.ts', 'src/server/game/systems/{startingMonth,weather,roadSnow}.ts', 'src/server/{lobby,room,roomHost,workerRoom,roomWorker,persist}.ts'] },
  { script: 'softened-lightning', engine: false, covers: ['src/client/render/{weather,snowfall,scene}.ts', 'src/client/game/{accessSettings,settingsRegistry}.ts', 'src/shared/world/weather.ts'] },
  { script: 'weather-months', covers: ['src/shared/world/weather.ts', 'src/server/game/systems/weather.ts', 'src/universes/bayhaven/index.ts'] },
  { script: 'console-complete', covers: ['src/server/game/systems/{console,cheats}.ts', 'src/server/{room,persist}.ts', 'src/client/hud/{consoleComplete,devConsole}.ts'] },
  { script: 'parkour', covers: ['src/shared/sim/{parkour,roofWalk}.ts', 'src/shared/world/collision.ts', 'src/server/game/systems/{parkour,players}.ts', 'src/client/game/predict.ts'] },
  { script: 'calendar', via: 'redrock', covers: ['src/shared/{calendar,daylight}.ts', 'src/server/game/systems/weather.ts', 'src/universes/redrock/index.ts'] },
  { script: 'weed-grow', covers: ['src/shared/grow.ts', 'src/server/game/{grow,items/placements}.ts', 'src/client/{hud/phone,render/placedView,render/growProps}.ts', 'src/universes/bayhaven/grow.ts'] },
  { script: 'swiftbox-secrets', covers: ['src/server/game/systems/{salvage,rovers,roverMinds,weather,unit404}.ts', 'src/universes/bayhaven/salvage.ts', 'src/client/render/{weather,roverView}.ts', 'src/shared/{radioSeason,jukebox}.ts'] },
  { script: 'help-swifty', covers: ['src/server/game/systems/{righting,roverChat,roverTalk,unit404,faceTalk,players}.ts'] },
  { script: 'revive', covers: ['src/server/game/systems/{revive,dispatch}.ts', 'src/server/game/ai/medicalScene.ts', 'src/server/fate.ts', 'src/server/game/missions/engine.ts'] },
  { script: 'interior-medics', covers: [...INDOORS, 'src/server/game/systems/{dispatch,stationFleet,revive}.ts', 'src/server/game/ai/{tasks,medicalScene}.ts'] },
  { script: 'medics', weight: 3, covers: ['src/server/game/systems/{revive,dispatch,stationFleet,players}.ts', 'src/server/game/ai/{medicalScene,gurney,tasks,brain,driving}.ts', 'src/server/game/residentPool.ts', 'src/server/game/combat/damage.ts', 'src/shared/packs/defaults.ts'] },
  { script: 'revive-memory', covers: ['src/server/game/systems/{revive,meet}.ts', 'src/server/game/{feelings,kinship,inspection,lifeEvents}.ts', 'src/server/game/ai/medicalScene.ts'] },
  { script: 'revive-memory', via: 'redrock', covers: ['src/server/game/systems/{revive,meet}.ts', 'src/server/game/feelings.ts', 'src/universes/redrock/chatter.ts'] },
  { script: 'fuel', covers: ['src/server/game/{systems/fuel,systems/snapshot,world,factory,vehicleRegistry,combat/damage}.ts', 'src/server/{room,roomSaver,reset}.ts', 'src/shared/{protocol,world/gas}.ts', 'src/client/{game/game,hud/hud,render/cabinView,render/dashFace}.ts'] },
  { script: 'gas-kiosks', covers: ['src/shared/world/{city,gas,placegen,interiors,shopLayout,atms}.ts', 'src/server/game/items/shop.ts', 'src/client/game/interact.ts'] },
  { script: 'counter-orders', covers: ['src/server/game/{items/shop,systems/roverOrders,systems/roverHomes,systems/rovers}.ts', 'src/shared/{protocol,delivery,shopHours}.ts', 'src/client/game/{game,interact}.ts', 'src/client/hud/{counterOrders,phoneOrders,phone}.ts', 'src/client/hud/menuModal.css'] },
  { script: 'home-delivery', covers: ['src/server/game/systems/{roverHomes,roverOrders,rovers}.ts', 'src/server/game/{housing,rentals,ai/commute}.ts', 'src/shared/{protocol,world/frontDoor}.ts', 'src/client/hud/{phone,phoneOrders}.ts'] },
  { script: 'deliveries', args: ['--large'], covers: ['src/server/game/story/verbs/{deliver,deliveryDrops}.ts', 'src/server/game/ai/doors.ts', 'src/server/game/systems/deliveryRounds.ts', 'src/shared/world/{ranch,barnLayout,circuit}.ts', 'src/universes/bayhaven/{ranches,speedway}.ts'] },
  { script: 'story-checkpoints', covers: ['src/server/game/story/**', 'src/shared/story/**', 'src/universes/bayhaven/story.ts', 'content/story/**', 'src/client/story/**', 'src/client/hud/{phone,bigMap,minimap,talk}.ts'] },
  { script: 'round-results', covers: ['src/server/rounds.ts', 'src/client/game/jobs.ts', 'src/client/hud/{hud,missionHud}.ts', 'src/client/style.css', 'src/universes/*/missions.ts'] },
  { script: 'coop', covers: ['src/server/game/missions/**', 'src/server/game/story/**', 'src/server/game/systems/{crews,meet}.ts', 'src/server/rounds.ts', 'src/universes/*/{missions,story}.ts', 'content/story/**'] },
  { script: 'redrock', universe: 'redrock', weight: 2, covers: ['src/server/game/systems/{mounts,spook,trailers,hitching,tack,tackStore,graze,horseboxes}.ts', 'src/shared/world/{terrain,terrainGen,relief,landforms,ranch,saloonLayout,barnLayout,fixtures}.ts', 'src/server/soundtrack.ts', 'src/shared/soundtrack.ts'] },
  { script: 'livestock', covers: ['src/shared/{livestock,verbs}.ts', 'src/universes/bayhaven/{country,ranches}.ts', 'src/server/game/{serviceRoster,ownedServices,systems/economy}.ts', 'src/client/{game/interact,hud/livestock,render/livestock}.ts'] },
  { script: 'stables', covers: ['src/shared/world/barnLayout.ts', 'src/server/game/systems/{stables,population,economy,horseboxes,snapshot}.ts', 'src/server/game/vehicleRegistry.ts', 'src/server/roomSaver.ts', 'src/client/hud/places.ts'] },
  { script: 'stored-animals', weight: 2, covers: ['src/server/reset.ts', 'src/server/game/systems/{carDelivery,valet,mounts,horseboxes,hitching}.ts', 'src/shared/sim/{kinds,physics}.ts'] },
  { script: 'east-bayhaven', covers: ['src/shared/world/{country,city,farms}.ts', 'src/universes/bayhaven/{country,vehicles,vehicleModels}.ts', 'src/server/game/{serviceRoster,systems/dispatch,systems/population,systems/rovers,systems/roverOrders}.ts', 'src/client/render/{farmPaint,brush,vehicleMesh}.ts'] },
  { script: 'npc-services', covers: [...POLICE, 'src/server/game/ownedServices.ts', 'src/server/game/ai/medicalScene.ts'] },
  { script: 'building-inspection', covers: ['src/server/game/inspection.ts', 'src/shared/world/buildingUse.ts'] },
  { script: 'building-inspection', via: 'redrock', covers: ['src/server/game/inspection.ts', 'src/shared/world/buildingUse.ts'] },
  { script: 'service-shifts', via: 'redrock', covers: [...POLICE, 'src/shared/shopHours.ts', 'src/server/game/systems/towing.ts'] },
  { script: 'npc-allies', covers: ['src/server/game/ai/reactions.ts'] },
  { script: 'indoors', covers: [...INDOORS, ...POLICE] },
  { script: 'dragout', covers: POLICE },
  { script: 'witnesses', covers: POLICE },
  { script: 'ped-crossings', covers: ['src/server/game/ai/{pedCrossings,crossings,footNavigation}.ts'] },
  { script: 'npc-interactions', covers: ['src/server/game/ai/{reactions,junctionPass}.ts', 'src/server/game/feelings.ts'] },
  { script: 'npc-driving', serial: true, weight: 4, covers: [...PARKING, 'src/server/game/ai/{junctionPass,crossings}.ts', 'src/server/game/systems/{ways,breakables}.ts', 'src/shared/world/{ways,wayTypes,breakables,curbFurniture}.ts'] },
  { script: 'junction-queue', weight: 10, covers: [...PARKING, 'src/server/game/ai/{driving,junctions,junctionPass,manoeuvres}.ts'] },
  { script: 'junction-exit', weight: 6, covers: [...PARKING, 'src/server/game/ai/{driving,junctions,junctionPass,manoeuvres}.ts'] },
  { script: 'turn-clearance', weight: 3, covers: [...PARKING, 'src/server/game/ai/{driving,manoeuvres}.ts', 'src/shared/sim/{physics,dynamic}.ts'] },
  { script: 'parking-bypass', weight: 10, covers: [...PARKING, 'src/server/game/ai/{driving,manoeuvres}.ts', 'src/server/game/residentPool.ts'] },
  { script: 'sweeper-queue', weight: 5, covers: [...PARKING, 'src/server/game/ai/{driving,manoeuvres}.ts', 'src/server/game/systems/{roadCrew,stationFleet}.ts'] },
  { script: 'head-on-queue', covers: [...PARKING, 'src/server/game/ai/driving.ts'] },
  { script: 'delivery-siren', covers: ['src/server/game/ai/{brain,driving}.ts', 'src/server/game/systems/{stationFleet,deliveryRounds}.ts'] },
  { script: 'semi', covers: ['src/shared/sim/{physics,trailer}.ts', 'src/server/game/systems/trailers.ts'] },
  { script: 'dealer-rigs', covers: [...TOWING, 'src/client/render/vehicleThumbs.ts', 'src/client/hud/dealerShop.ts', 'src/server/game/systems/economy.ts'] },
  { script: 'semi-recovery', weight: 4, covers: TOWING },
  // Trailers: honest backing, off-tracking, walls (shared/sim/trailer.ts), and the horse trailers.
  { script: 'trailer-backing', covers: ['src/shared/sim/{trailer,trailerBody}.ts', 'src/server/game/systems/trailers.ts', 'src/universes/bayhaven/{vehicles,horseTrailers}.ts'] },
  { script: 'trailer-weight', covers: ['src/shared/sim/{trailer,trailerBody,snow}.ts', 'src/server/game/systems/{trailers,snapshot}.ts', 'src/client/game/predict.ts', 'src/universes/bayhaven/{vehicles,horseTrailers}.ts'] },
  { script: 'wagons', engine: false, covers: ['src/shared/sim/{trailer,trailerBody,mount,physics}.ts', 'src/universes/redrock/vehicles.ts'] },
  { script: 'horse-trailers', covers: ['src/shared/sim/trailer.ts', 'src/server/game/systems/{trailers,hitching,horseboxes,mounts}.ts', 'src/universes/bayhaven/horseTrailers.ts'] },
  { script: 'npc-walking', covers: ['src/server/game/ai/{footNavigation,doors,pedCrossings}.ts', 'src/shared/world/{pavement,curbFurniture}.ts'] },
  { script: 'conversations', covers: ['src/server/{room,persist}.ts', 'src/server/game/{professions,firms,systems/conversations,systems/faceTalk,systems/meet}.ts', 'src/shared/{protocol,conversations,packs/chatter}.ts', 'src/universes/bayhaven/chatter.ts', 'src/client/hud/phone.ts'] },
  { script: 'migration', covers: [...LIFE, ...CAMPS, 'src/server/game/{census,inspection,sellestimate,systems/meet}.ts', 'src/server/roomSaver.ts', 'src/universes/bayhaven/rules.ts'] },
  { script: 'npc-life', covers: LIFE },
  { script: 'family-life', covers: LIFE },
  { script: 'shop-staff', covers: ['src/server/game/shopStaff.ts', 'src/shared/shopHours.ts', 'src/server/game/systems/business.ts', ...LIFE] },
  { script: 'outside-workers', weight: 2, covers: [...LIFE, 'src/server/game/{outsideWorkers,firmBook,firms,housing,inspection,systems/conversations,systems/meet}.ts', 'src/universes/bayhaven/rules.ts'] },
  { script: 'regional-commute', weight: 2, covers: [...LIFE, ...PARKING, 'src/server/game/{outsideWorkers,regionalCommute,housing,systems/buses,systems/trains}.ts', 'src/universes/bayhaven/rules.ts'] },
  { script: 'npc-commute', weight: 2, covers: [...LIFE, ...PARKING] },
  { script: 'train-chase', covers: ['src/client/game/{carEye,chaseOrbit,viewMode,vehicleChase}.ts', 'src/client/render/{seatView,railFade}.ts', 'src/server/game/systems/trains.ts'] },
  { script: 'boat-bridge-view', covers: ['src/client/render/{water,bridgeFade,overheadFade,worldView,seatView}.ts', 'src/client/game/{game,vehicleChase}.ts'] },
  { script: 'rear-lights', covers: ['src/client/render/{carLights,rearLenses,vehicleMesh,worldView,wetStreaks}.ts', 'src/server/game/systems/snapshot.ts'] },
  { script: 'npc-rail', covers: ['src/server/game/systems/trains.ts', 'src/server/game/transit.ts'] },
  { script: 'bus-boarding', covers: ['src/client/render/{busBoarding,seated,worldView}.ts', 'src/client/net/entities.ts', 'src/server/game/systems/{buses,occupants,snapshot}.ts', 'art/specs/vehicles.json'] },
  { script: 'npc-bus', covers: ['src/server/game/systems/{buses,trains}.ts', 'src/server/game/transit.ts', 'src/shared/world/busRoute.ts'] },
  { script: 'vehicle-skills', covers: ['src/server/game/{vehicleAccess,vehicleLocks,vehicleRegistry,inspection}.ts', 'src/server/game/systems/{carSkills,players}.ts', 'src/server/{roomSaver,characters}.ts', 'src/universes/bayhaven/items.ts', 'src/client/hud/itemRows.ts'] },
  { script: 'vehicle-access', covers: ['src/server/game/{vehicleAccess,vehicleRegistry,residentPool,inspection}.ts', 'src/server/game/systems/{players,carDelivery,valet,raceGrid,population}.ts', 'src/server/game/story/{story,verbs/cast}.ts', 'src/server/game/items/trunks.ts', 'src/server/resume.ts'] },
  { script: 'stolen-vehicles', covers: [...POLICE, 'src/server/game/vehicleRegistry.ts', 'src/server/game/systems/insurance.ts', 'src/server/resume.ts'] },
  { script: 'walker-visibility', covers: ['src/server/game/systems/{snapshot,population,sightLines}.ts', 'src/server/game/residentPool.ts'] },
  { script: 'remote-player-visibility', covers: ['src/server/game/systems/{snapshot,sightLines}.ts', 'src/server/game/ai/doors.ts', 'src/client/net/entities.ts', 'src/client/game/waypoint.ts'] },
  { script: 'vehicle-streaming', covers: ['src/server/game/systems/population.ts', 'src/server/game/{vehicleRegistry,factory,ai/roadObstruction}.ts', 'src/shared/world/city.ts'] },
  { script: 'seen-in-cars', covers: ['src/server/game/systems/{occupants,snapshot}.ts', 'src/client/net/entities.ts'] },
  { script: 'seen-in-cars', via: 'redrock', covers: ['src/server/game/systems/{occupants,snapshot}.ts', 'src/client/net/entities.ts'] },
  { script: 'driveway-fixtures', engine: false, covers: ['src/shared/world/{breakables,curbFurniture,driveway,municipalSigns,pavement}.ts', 'src/client/render/{cityMeshes,streetProps,signalHeads,holidayStreet}.ts', 'src/universes/bayhaven/streetProps.ts'] },
  { script: 'garage-parking', covers: [...PARKING, 'src/server/game/systems/{valet,economy}.ts', 'src/server/game/rentals.ts'] },
  { script: 'family-names', covers: ['src/server/game/familyNames.ts', 'src/shared/packs/characters.ts'] },
  { script: 'family-names', via: 'redrock', covers: ['src/server/game/familyNames.ts', 'src/shared/packs/characters.ts'] },
  { script: 'bums', covers: CAMPS },
  { script: 'camps', covers: [...CAMPS, 'src/shared/world/railgen.ts'] },
  { script: 'kids', covers: ['src/server/game/kids/**', 'src/shared/kids.ts', 'src/server/game/combat/**', 'src/server/game/systems/{projectiles,trailers}.ts',
    'src/server/game/{lifeEvents,housing}.ts', 'src/shared/verbs.ts', 'src/universes/bayhaven/{peds,places}.ts'] },
  { script: 'choir', covers: ['src/server/game/kids/**', 'src/server/radio.ts', 'src/shared/radioSeason.ts', 'src/shared/calendar.ts', 'src/universes/bayhaven/{choir,radio}.ts',
    'content/radio/holliday/**'] },
  { script: 'service-shifts', covers: POLICE },
  // Parked (PLAN O "Failing checks"): out of every run until fixed.
  { script: 'shop-staff', via: 'redrock', covers: ['src/server/game/shopStaff.ts'], skip: 'expects 394 shop staff; the western no longer matches' },
  { script: 'heavy-tow', weight: 3, covers: TOWING },
  { script: 'npc-tow', weight: 4, covers: TOWING },
  { script: 'tow-yards', weight: 2, covers: TOWING },
  { script: 'burnout', covers: ['src/server/game/systems/{burnout,mechanic,overheat}.ts'] },
  { script: 'stalker', covers: ['src/server/game/systems/stalker.ts', ...CAMPS] },
  { script: 'garage', weight: 1, covers: ['src/client/hud/{garageMenu,paintGarage}.ts', 'src/client/game/interact.ts', 'src/shared/{race,verbs,world/circuit}.ts', 'src/universes/bayhaven/speedway.ts', 'src/shared/garage.ts', 'src/shared/packs/garageTypes.ts', 'src/server/game/systems/{carMods,carDelivery,economy}.ts', 'src/server/{characters,reset}.ts', 'src/universes/*/garage.ts'] },
  { script: 'garage-tires', weight: 1, covers: ['src/shared/sim/{tuning,snow,physics,kinds}.ts', 'src/shared/garage.ts', 'src/universes/*/garage.ts', 'src/server/game/systems/{carMods,movement,players}.ts'] },
  { script: 'garage-performance', weight: 1, covers: ['src/shared/sim/{tuning,physics,kinds}.ts', 'src/shared/garage.ts', 'src/universes/*/garage.ts', 'src/server/game/systems/{carMods,players}.ts', 'src/client/game/predict.ts'] },
  { script: 'garage-looks', weight: 1, covers: ['src/shared/garage.ts', 'src/shared/sim/tuning.ts', 'src/universes/*/garage.ts', 'src/server/game/combat/{damage,parts,fire}.ts', 'src/server/game/ai/dragOut.ts', 'src/server/game/systems/contacts.ts'] },
  // All of world generation: a change there re-rolls the city and with it the hedges tried.
  { script: 'hedges', weight: 2, covers: ['src/shared/world/**', 'src/server/game/systems/hedges.ts', 'src/server/game/ai/footNavigation.ts', 'src/shared/sim/physics.ts', 'src/universes/*/hedge.ts'] },
  { script: 'snow-state', engine: false, covers: ['src/shared/sim/snow.ts', 'src/client/game/game.ts', 'src/client/render/{ground,groundAtlas,groundDetail,roadSnowLook,roadSnowMap,seasonLook}.ts'] },
  { script: 'snow-driving', weight: 2, covers: ['src/shared/sim/{snow,physics}.ts', 'src/server/game/systems/{roadSnow,roadUse}.ts', 'src/server/game/ai/driving.ts', 'src/shared/world/weather.ts'] },
  { script: 'road-use', weight: 1, covers: ['src/shared/sim/snow.ts', 'src/server/game/systems/{roadSnow,roadUse}.ts'] },
  { script: 'snowmobile', weight: 2, covers: ['src/shared/sim/{sled,snow,physics,kinds}.ts', 'src/server/game/systems/{sledYards,population,snapshot}.ts', 'src/server/game/vehicleRegistry.ts', 'src/client/game/predict.ts', 'src/universes/bayhaven/{snowmobiles,country,zones,places}.ts'] },
  { script: 'snow-plows', weight: 4, covers: ['src/server/game/systems/{roadCrew,roadSnow,weather,stationFleet,depotYard}.ts', 'src/server/game/serviceRoster.ts', 'src/shared/world/weather.ts'] },
  { script: 'economy-continuity', weight: 3, covers: CITY_ECONOMY },
  { script: 'economy-speedway', weight: 2, covers: CITY_ECONOMY },
  { script: 'economy-inspection', weight: 14, covers: CITY_ECONOMY },
  { script: 'economy-payroll', weight: 8, covers: CITY_ECONOMY },
  { script: 'cell', covers: ['src/server/game/missions/**', 'src/server/game/story/story.ts'] },
  { script: 'parole', covers: ['src/shared/{parole,hardcore,protocol}.ts', 'src/server/{room,fate,db/types,game/systems/{parole,hearings,jail,breakout}}.ts', 'src/client/{game/game,hud/chargeSheet,hud/fineClerk}.ts'] },
  { script: 'court-calendar', covers: ['src/shared/{hearing,hardcore,protocol}.ts', 'src/server/{room,persist,fate,game/systems/{hearings,bail,wanted,players}}.ts', 'src/client/hud/{hearingRows,chargeSheet,fineClerk}.ts'] },
  { script: 'fines', covers: ['src/shared/{fines,protocol,packs/defaults,packs/characters}.ts', 'src/server/{room,persist,db/characterRows,game/entities,game/systems/fines,game/systems/players}.ts', 'src/client/{hud/fineClerk,hud/hud,game/interact,game/game,lobby/characterPersistence,front/screens/characters}.ts'] },
  { script: 'hardcore', weight: 3, covers: ['src/server/{characters,fate}.ts', 'src/server/game/systems/{jail,players,revive}.ts', 'src/shared/hardcore.ts'] },
  { script: 'drive', covers: ['scripts/tests/asset-url.mjs', 'src/client/game/steering.ts', 'src/client/render/{skids,worldView}.ts'] },
  { script: 'interiors', weight: 3, covers: INDOORS },
  { script: 'plain-interiors', serial: true, covers: [...INDOORS, 'src/shared/world/buildingUse.ts'] },
  { script: 'storeys-walk', weight: 12, covers: [...INDOORS, 'src/shared/world/barnLayout.ts'] },
  { script: 'farm-home', weight: 4, covers: ['src/server/room.ts', 'src/server/game/{housing,firmBook,sellow,items/stashes}.ts'] },
  { script: 'housing', weight: 4, covers: ['src/server/game/{housing,sellow,movingOut}.ts'] },
  { script: 'stash', weight: 10, covers: ['src/server/game/missions/**'] },
  { script: 'story-1.5', weight: 6, covers: ['src/server/game/story/**', 'content/story/**'] },
  { script: 'citystats', covers: ['src/shared/world/{airportLots,circuit,reserveSite,frontage,alleys,collision}.ts'] },
  { script: 'square', covers: ['src/shared/world/{parkLayout,squareLayout,squares,seats}.ts'] },
  { script: 'sit-down', weight: 4, covers: ['src/server/game/missions/**', 'src/server/game/professions.ts'] },
  { script: 'story-1.3', weight: 5, covers: ['src/server/game/story/**', 'content/story/**'] },
  { script: 'terrain', universe: 'redrock', covers: ['src/shared/world/{terrain,terrainGen}.ts', 'src/universes/redrock/**'] },
  { script: 'zoo', weight: 4, covers: ['src/server/game/zoo/**', 'src/shared/world/grounds*.ts'] },
  { script: 'resident-indexes', weight: 4, covers: ['src/server/game/{lifeEvents,transit,residentPool,housing,homelessness,serviceRoster,firmBook}.ts', 'src/server/game/kids/kidPlaces.ts'] },
  { script: 'annual-census', serial: true, weight: 3, covers: ['src/server/game/{lifeEvents,kinship}.ts', 'src/server/{room,roomSaver}.ts'] },
  { script: 'census', weight: 2, covers: ['src/server/game/{census,serviceRoster}.ts'] },
  { script: 'airport-roster', weight: 2, covers: ['src/server/game/{airportRoster,census,inspection,serviceRoster,systems/population}.ts', 'src/shared/world/{airportLots,terminalLayout}.ts', 'src/universes/bayhaven/professions.ts'] },
  { script: 'ramp-jobs', covers: ['src/server/{room,game/world,game/vehicleAccess,game/systems/{airliners,groundCrew,airlinerRoutes,rampJobs,players,snapshot}}.ts', 'src/shared/{packs/types,protocol}.ts', 'src/universes/bayhaven/airport.ts', 'src/client/{game/jobs,hud/missionHud}.ts'] },
  { script: 'airliners', weight: 2, covers: ['src/server/game/systems/airliners.ts', 'src/shared/world/**'] },
  { script: 'ranch-business', weight: 3, covers: ['src/server/game/**/ranch*.ts'] },
  { script: 'sellow-frontage', covers: ['src/client/render/listingPhotos.ts', 'src/client/hud/phoneSellow.ts', 'src/server/game/sellow.ts'] },
  { script: 'sellow-occupancy', weight: 3, covers: ['src/server/room.ts', 'src/server/game/{housing,rentals,sellow,sellowDeals}.ts',
    'src/client/hud/{phoneSellow,phoneSellowActions}.ts', 'src/shared/protocol.ts'] },
  { script: 'apartment-stashes', covers: ['src/server/game/items/{stashes,inventory}.ts', 'src/server/game/{housing,rentals,movingOut}.ts', 'src/client/hud/inventory/**', 'src/shared/gearView.ts'] },
  { script: 'sellow-credits', weight: 4, covers: ['src/server/room.ts', 'src/server/game/{housing,rentals,sellow,sellowDeals}.ts'] },
  { script: 'sellow-rent', weight: 3, covers: ['src/server/game/{housing,sellow,movingOut}.ts'] },
  { script: 'placing', weight: 2, covers: ['src/shared/placing.ts', 'src/server/game/items/placements.ts'] },
  { script: 'front-budget', serial: true, covers: ['src/client/**', 'src/universes/**', 'vite.config.ts'] },
  // (Serial: it busies every core on purpose, which would starve the checks beside it.)
  { script: 'determinism', weight: 2, serial: true },
];

/** A check's name: its script, after the universe it runs in when that isn't the default. */
export const nameOf = (c) => (c.via ? `${c.via}/${c.script}` : c.script);

/** The command line (after `node --import tsx`) that runs a check. */
export const argsOf = (c) => (c.via ? ['scripts/universe.ts', c.via, c.script] : [`scripts/${c.script}.ts`, ...(c.args ?? [])]);
