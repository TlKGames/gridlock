import type { FactionSpec, PedArchetype } from '../../shared/packs/types';
import { SWIFTY } from './swifties';
import { SWIFTY_AWAKE } from './swiftyAwake';

export const SKIN = ['#f1c9a5', '#e0ac69', '#c68642', '#8d5524', '#5c3a21', '#ffdbac', '#a5704a'];
// Civilian clothes stay clear of the gang colors (lime, red, yellow) so gangs read at a glance.
const CIV_TOP = ['#5c7fa3', '#8a5a7a', '#e8e2d0', '#3f5e6e', '#8a6db0', '#a0775a', '#2d2d33', '#9aa5ad', '#d76f9c', '#4a90a8'];
export const HAIR = ['#1a1410', '#2b1d14', '#4a3020', '#6b4a2a', '#a07a4a', '#c9a76a', '#8a8a8a', '#d8d2c8', '#5a1e14'];
export const SHOES = ['#141414', '#2b2018', '#e8e6e0', '#3a3a40', '#5a3a24'];
const CIV_BOTTOM =['#2c3e57', '#3a3a3a', '#6b5a45', '#25324a', '#7a7466', '#1f1f22'];

export const FACTIONS: FactionSpec[] = [
  { id: 'civ', name: 'Civilians', color: '#9aa5ad', hostile: [], witness: true },
  { id: 'player', name: 'Players', color: '#ffffff', hostile: [] },
  { id: 'police', name: 'Bayhaven PD', color: '#2f6fb3', hostile: [], lawful: true },
  { id: 'military', name: 'National Guard', color: '#5d7a3a', hostile: [], lawful: true },
  { id: 'services', name: 'City Services', color: '#e8e2d0', hostile: [] },
  // The three contract IDs and their order also identify saved respect, callers and jobs.
  { id: 'v22', name: 'Los Reyes', color: '#2bb34a', hostile: ['d9', 'oro7', 'bhs'], gang: true, carColor: 18,
    turf: [{ preferred: ['San Isidro'], zones: ['barrio', 'commercial', 'residential'] }],
    street: { group: [2, 3], standChance: 0.35, ride: 'lowrider' },
    brand: { symbol: 'wheel', accent: '#f2f2ee' }, tags: ['LR', 'REYES', 'S.I.'] },
  { id: 'd9', name: 'Sixty Block Kings', color: '#c62a22', hostile: ['v22', 'oro7', 'bhs'], gang: true, carColor: 5,
    turf: [{ preferred: ['The Pits', 'Ashgrove'], zones: ['projects', 'residential', 'commercial'] }, { zones: ['projects'] }],
    street: { group: [3, 4], standChance: 0.85, ride: 'muscle' },
    brand: { symbol: 'crown', accent: '#f2f2ee' }, tags: ['60', 'SBK', 'KINGS'] },
  { id: 'oro7', name: 'Vescari family', color: '#e3b30c', hostile: ['v22', 'd9', 'bhs'], gang: true, carColor: 11,
    turf: [{ zones: ['downtown', 'midtown', 'commercial', 'docks'] }, { zones: ['docks'] }],
    street: { group: [1, 2], standChance: 0.95 },
    brand: { symbol: 'diamond', accent: '#16171a' }, tags: ['VF', 'VESCARI', 'V'] },
  { id: 'bhs', name: 'Bayhaven Heritage Society', color: '#8c9196', hostile: ['v22', 'd9', 'oro7'],
    gang: true, noContracts: true, carColor: 2, turf: [{ zones: ['suburbs', 'trailers'] }],
    street: { group: [2, 2], standChance: 0.9 },
    brand: { symbol: 'mailbox', accent: '#b8a88a' }, tags: ['BHS', 'LODGE', 'DUE$'] },
  { id: 'street', name: 'Street Trade', color: '#e04e8c', hostile: [] },
];

const base = { hp: 100, armor: 0, walkSpeed: 1.5, runSpeed: 5.2, courage: 0.1, accuracy: 0.1, loadout: [], cash: [5, 60] as [number, number] };
// Kids: unarmed, no fight in them, pocket money.
const KID = { ...base, behaviour: 'civilian' as const, faction: 'civ', child: true, hp: 60, walkSpeed: 1.2, runSpeed: 4.2, courage: 0, cash: [0, 5] as [number, number] };
// Half a grown-up's height, a child's big head; any hair color but gray.
const KID_LOOK = { skin: SKIN, size: 0.52, head: 1.5, build: 0.92, hair: ['#1a1410', '#2b1d14', '#4a3020', '#6b4a2a', '#a07a4a', '#c9a76a', '#5a1e14'] };
// Bright children's colors (kept off the gangs' lime, red and yellow) and caps to match.
const KID_TOP = ['#4fa3e0', '#f08a3c', '#f28fb0', '#2fb5a8', '#8a5ad0', '#ff7a6b', '#f2f2ee', '#3a5a9a', '#8fd6b0'];
const KID_CAP = ['#4fa3e0', '#f08a3c', '#2fb5a8', '#3a5a9a', '#f2f2ee'];

export const PEDS: PedArchetype[] = [
  { ...base, id: 'player', name: 'Player', behaviour: 'player', faction: 'player', runSpeed: 6.5, courage: 1, accuracy: 1, cash: [0, 0],
    look: { skin: SKIN, top: ['#ffffff'], bottom: ['#2c3e57', '#3a3a3a'] } },

  { ...base, id: 'civilian', name: 'Civilian', behaviour: 'civilian', faction: 'civ',
    loadout: [{ weapon: 'pistol', chance: 0.03, ammo: 15 }, { weapon: 'knife', chance: 0.04, ammo: 0 }],
    look: { skin: SKIN, top: CIV_TOP, bottom: CIV_BOTTOM, hat: ['#2d2d33', '#c94b4b', '#e8e2d0'], hatChance: 0.15, pack: ['daypack', 'daypack', 'schoolbag', 'messenger'], packChance: 0.15 } },
  { ...base, id: 'business', name: 'Office worker', behaviour: 'civilian', faction: 'civ', cash: [40, 250],
    loadout: [{ weapon: 'pistol', chance: 0.04, ammo: 15 }],
    look: { skin: SKIN, top: ['#2d2d33', '#25324a', '#4a4a50', '#e8e2d0'], bottom: ['#1f1f22', '#25324a'], pack: ['messenger'], packChance: 0.2 } },
  { ...base, id: 'elder', name: 'Retiree', behaviour: 'civilian', faction: 'civ', walkSpeed: 1.0, runSpeed: 3.2, hp: 70,
    look: { skin: SKIN, top: ['#b8a88a', '#9aa5ad', '#8a6db0', '#d4d0c4'], bottom: ['#6b5a45', '#7a7466'], hat: ['#6b5a45', '#d4d0c4'], hatChance: 0.5 } },
  // Bums: living rough in a camp under the L (camps.ts, professions.ts 'homeless'). Worn-out layers
  // in faded browns and grays, a beanie often, his whole life in a bag now and then; slow, broke,
  // scared of trouble. Every so often he finds a wall (or a tree, a post) and pees on it.
  { ...base, id: 'bum', name: 'Bum', behaviour: 'vagrant', faction: 'civ', walkSpeed: 0.9, runSpeed: 3.6, hp: 75, courage: 0.08, cash: [0, 12],
    gender: 'male', pees: 75,
    look: { skin: SKIN, top: ['#5a4a38', '#6b6450', '#4a4c44', '#7a5a3c', '#3e3a34', '#6e6a5e'], bottom: ['#3a3630', '#4a4236', '#2e2c28', '#55504a'],
      hat: ['#3a3630', '#5a2a24', '#2e3a44', '#4a4c44'], hatChance: 0.55, build: 1.05, pack: ['daypack', 'frame_pack'], packChance: 0.35 } },
  // The women in the camps: the same worn layers, a knit cap or a scarf over her hair now and then,
  // a bag or a pack with everything in it.
  { ...base, id: 'bum_woman', name: 'Bum', behaviour: 'vagrant', faction: 'civ', walkSpeed: 0.9, runSpeed: 3.6, hp: 70, courage: 0.08, cash: [0, 12],
    gender: 'female',
    look: { skin: SKIN, top: ['#5a4a38', '#6b5a5a', '#4a4c44', '#7a5a3c', '#5a4f5e', '#6e6a5e'], bottom: ['#3a3630', '#4a4236', '#2e2c28', '#55504a'],
      hat: ['#5a2a24', '#4a4c44', '#6b4a5a'], hatChance: 0.4, build: 0.98, pack: ['daypack', 'messenger'], packChance: 0.5 } },
  { ...base, id: 'worker', name: 'Laborer', behaviour: 'civilian', faction: 'civ', courage: 0.35, hp: 120,
    loadout: [{ weapon: 'bat', chance: 0.25, ammo: 0 }],
    look: { skin: SKIN, top: ['#d9661b', '#e3b30c', '#5c7fa3'], bottom: ['#25324a', '#3a3a3a'], hat: ['#e3b30c', '#f2f2ee'], hatChance: 0.8 } },
  // Swiftbox's delivery drivers: navy polo and cap, the van's orange (only the depot hires them).
  { ...base, id: 'courier', name: 'Swiftbox courier', behaviour: 'civilian', faction: 'civ', courage: 0.2, cash: [10, 80],
    look: { skin: SKIN, top: ['#1f2f4f'], bottom: ['#3a3a3a', '#25324a'], hat: ['#f08a24'], hatChance: 0.7, pack: ['messenger'], packChance: 0.6 } },
  // Public works drivers: the plows and sweepers (only the yard hires them). Hi-vis orange.
  { ...base, id: 'road_crew', name: 'Public works driver', behaviour: 'civilian', faction: 'civ', courage: 0.35, cash: [10, 90], hp: 120,
    look: { skin: SKIN, top: ['#e8731a'], bottom: ['#25324a', '#3a3a3a'], hat: ['#e8731a', '#f2f2ee'], hatChance: 0.6 } },
  { ...base, id: 'tourist', name: 'Tourist', behaviour: 'civilian', faction: 'civ', cash: [80, 300],
    look: { skin: SKIN, top: ['#f28fb0', '#7fd1e8', '#ffffff'], bottom: ['#e8e2d0', '#5c7fa3'], hat: ['#ffffff', '#7fd1e8'], hatChance: 0.6,
      pack: ['daypack', 'hiking_pack', 'frame_pack'], packChance: 0.5 } },
  // Dressed for work (professions.ts): who a resident is in the street follows their job.
  { ...base, id: 'executive', name: 'Executive', behaviour: 'civilian', faction: 'civ', cash: [200, 900], courage: 0.05,
    loadout: [{ weapon: 'pistol', chance: 0.05, ammo: 15 }],
    look: { skin: SKIN, top: ['#16171a', '#22283a', '#3a3d44'], bottom: ['#16171a', '#22283a'] } },
  { ...base, id: 'medical', name: 'Hospital staff', behaviour: 'civilian', faction: 'civ', cash: [30, 160], courage: 0.2,
    look: { skin: SKIN, top: ['#7fb8c4', '#8fc9a8', '#f2f2ee'], bottom: ['#7fb8c4', '#8fc9a8', '#f2f2ee'] } },
  { ...base, id: 'mechanic', name: 'Mechanic', behaviour: 'civilian', faction: 'civ', cash: [20, 120], courage: 0.4, hp: 115,
    loadout: [{ weapon: 'bat', chance: 0.1, ammo: 0 }],
    look: { skin: SKIN, top: ['#2f3d55', '#4a4f55', '#3f5e6e'], bottom: ['#2f3d55', '#4a4f55'], hat: ['#2f3d55', '#16171a'], hatChance: 0.4 } },
  { ...base, id: 'cook', name: 'Kitchen staff', behaviour: 'civilian', faction: 'civ', cash: [10, 80], courage: 0.25,
    loadout: [{ weapon: 'knife', chance: 0.15, ammo: 0 }],
    look: { skin: SKIN, top: ['#f2f2ee'], bottom: ['#3a3a3a', '#5a5a60'], hat: ['#f2f2ee'], hatChance: 0.5 } },
  { ...base, id: 'retail', name: 'Shop worker', behaviour: 'civilian', faction: 'civ', cash: [10, 90],
    look: { skin: SKIN, top: ['#3f5e6e', '#8a5a7a', '#4a90a8', '#a0775a', '#5c7fa3'], bottom: ['#2c3e57', '#7a7466', '#1f1f22'] } },
  { ...base, id: 'security', name: 'Security guard', behaviour: 'civilian', faction: 'civ', cash: [20, 90], courage: 0.7, hp: 110,
    look: { skin: SKIN, top: ['#4a4f55', '#3a3d44'], bottom: ['#16171a'], hat: ['#16171a'], hatChance: 0.6 } },
  // The zoo's: keepers in khaki work shirts and a bush hat; a vet in green scrubs.
  { ...base, id: 'zookeeper', name: 'Zookeeper', behaviour: 'civilian', faction: 'civ', cash: [10, 80], courage: 0.5, hp: 105,
    look: { skin: SKIN, top: ['#8a7a4e', '#7a6e48', '#6e6a3e'], bottom: ['#4e4a36', '#5a5440'], hat: ['#8a7a4e'], hatChance: 0.7 } },
  { ...base, id: 'vet', name: 'Vet', behaviour: 'civilian', faction: 'civ', cash: [40, 200], courage: 0.35, atPost: 'Seeing a patient',
    look: { skin: SKIN, top: ['#3e7a5e', '#4a8a6a'], bottom: ['#3e7a5e', '#4a8a6a'] } },
  // A vet's office: the tech in navy scrubs, the receptionist in the practice's teal polo.
  { ...base, id: 'vet_nurse', name: 'Vet tech', behaviour: 'civilian', faction: 'civ', cash: [20, 120], courage: 0.35, atPost: 'Holding a patient',
    look: { skin: SKIN, top: ['#2c3e66', '#34497a'], bottom: ['#2c3e66', '#34497a'] } },
  { ...base, id: 'vet_reception', name: 'Vet receptionist', behaviour: 'civilian', faction: 'civ', cash: [20, 120], courage: 0.3, atPost: 'On the front desk',
    look: { skin: SKIN, top: ['#2f9e8a', '#3aae98'], bottom: ['#16171a', '#3a3a40'] } },
  { ...base, id: 'croupier', name: 'Croupier', behaviour: 'civilian', faction: 'civ', cash: [30, 150], atPost: 'Running a table',
    look: { skin: SKIN, top: ['#f2f2ee', '#5a1e14'], bottom: ['#16171a'] } },
  // An arcade's attendant: the staff shirt in the sign's colors, a change apron's worth of quarters.
  { ...base, id: 'arcade_staff', name: 'Arcade attendant', behaviour: 'civilian', faction: 'civ', cash: [40, 200], atPost: 'Giving change',
    look: { skin: SKIN, top: ['#3cf0ff', '#d84ab8'], bottom: ['#16171a', '#2c3e57'], hat: ['#16171a', '#3cf0ff'], hatChance: 0.4 } },

  { ...base, id: 'v22_soldier', name: 'Los Reyes member', properName: true, behaviour: 'gang', faction: 'v22', courage: 0.85, accuracy: 0.4, hp: 110, cash: [20, 160],
    loadout: [{ weapon: 'pistol', chance: 0.6, ammo: 45 }, { weapon: 'smg', chance: 0.3, ammo: 96 }, { weapon: 'bat', chance: 0.3, ammo: 0 }, { weapon: 'machete', chance: 0.15, ammo: 0 }, { weapon: 'molotov', chance: 0.06, ammo: 2 }],
    look: { skin: SKIN, top: ['#2bb34a'], bottom: ['#16171a'], hat: ['#2bb34a'], hatChance: 0.9 } },
  { ...base, id: 'd9_soldier', name: 'Sixty Block King', properName: true, behaviour: 'gang', faction: 'd9', courage: 0.9, accuracy: 0.35, hp: 120, cash: [20, 140],
    loadout: [{ weapon: 'pistol', chance: 0.5, ammo: 45 }, { weapon: 'shotgun', chance: 0.25, ammo: 24 }, { weapon: 'sawnoff', chance: 0.2, ammo: 20 }, { weapon: 'bat', chance: 0.4, ammo: 0 }],
    look: { skin: SKIN, top: ['#c62a22'], bottom: ['#16171a'], hat: ['#16171a'], hatChance: 0.85 } },
  { ...base, id: 'oro7_soldier', name: 'Vescari associate', properName: true, behaviour: 'gang', faction: 'oro7', courage: 0.8, accuracy: 0.45, hp: 110, cash: [40, 220],
    loadout: [{ weapon: 'pistol', chance: 0.6, ammo: 45 }, { weapon: 'smg', chance: 0.4, ammo: 96 }, { weapon: 'rifle', chance: 0.12, ammo: 90 }, { weapon: 'grenade', chance: 0.05, ammo: 2 }],
    look: { skin: SKIN, top: ['#16171a', '#4a4f55'], bottom: ['#16171a'], hat: ['#e3b30c'], hatChance: 1 } },
  { ...base, id: 'dealer', name: 'Dealer', behaviour: 'dealer', faction: 'street', courage: 0.75, accuracy: 0.35, cash: [200, 900], atPost: 'Dealing on the corner',
    loadout: [{ weapon: 'pistol', chance: 0.7, ammo: 45 }, { weapon: 'revolver', chance: 0.25, ammo: 18 }, { weapon: 'sawnoff', chance: 0.15, ammo: 10 }],
    look: { skin: SKIN, top: ['#16171a', '#5a2a6e', '#3a3a3a'], bottom: ['#16171a', '#25324a'], hat: ['#16171a'], hatChance: 0.7 } },
  { ...base, id: 'streetwalker', name: 'Streetwalker', behaviour: 'streetwalker', faction: 'street', walkSpeed: 1.1, courage: 0.2, cash: [50, 320], atPost: 'Working the street',
    loadout: [{ weapon: 'knife', chance: 0.3, ammo: 0 }],
    look: { skin: SKIN, top: ['#e04e8c', '#9e1b32', '#5a2a6e', '#f2f2ee', '#16171a'], bottom: ['#16171a', '#e04e8c', '#9e1b32'] } },

  { ...base, id: 'cop', name: 'Police officer', behaviour: 'police', faction: 'police', courage: 1, accuracy: 0.55, hp: 110, armor: 25, cash: [30, 120],
    loadout: [{ weapon: 'pistol', chance: 1, ammo: 90 }, { weapon: 'carbine', chance: 0.4, ammo: 120 }],
    look: { skin: SKIN, top: ['#1d3557'], bottom: ['#16171a'], hat: ['#16171a'], hatChance: 0.9 } },
  { ...base, id: 'swat', name: 'SWAT', behaviour: 'police', faction: 'police', courage: 1, accuracy: 0.65, hp: 120, armor: 100, runSpeed: 5, cash: [40, 150],
    loadout: [{ weapon: 'carbine', chance: 1, ammo: 180 }, { weapon: 'auto_shotgun', chance: 0.3, ammo: 36 }, { weapon: 'pistol', chance: 1, ammo: 45 }],
    look: { skin: SKIN, top: ['#22252a'], bottom: ['#22252a'], hat: ['#16171a'], hatChance: 1, build: 1.1 } },
  { ...base, id: 'agent', name: 'Federal agent', behaviour: 'police', faction: 'police', courage: 1, accuracy: 0.65, hp: 120, armor: 60, cash: [60, 200],
    loadout: [{ weapon: 'tac_smg', chance: 1, ammo: 180 }, { weapon: 'pistol', chance: 1, ammo: 45 }],
    look: { skin: SKIN, top: ['#16171a'], bottom: ['#16171a'] } },
  { ...base, id: 'soldier', name: 'Soldier', behaviour: 'military', faction: 'military', courage: 1, accuracy: 0.85, hp: 130, armor: 100, runSpeed: 5.4, cash: [20, 100],
    loadout: [{ weapon: 'rifle', chance: 1, ammo: 240 }, { weapon: 'grenade', chance: 0.3, ammo: 3 }, { weapon: 'rpg', chance: 0.1, ammo: 3 }, { weapon: 'lmg', chance: 0.12, ammo: 200 }],
    look: { skin: SKIN, top: ['#575b3c'], bottom: ['#3c3f2e'], hat: ['#3c3f2e'], hatChance: 1, build: 1.05 } },
  // Behind shop counters (world/interiors.ts clerk spots): holds the post, defends the till.
  { ...base, id: 'clerk', name: 'Clerk', behaviour: 'guard', faction: 'civ', courage: 0.55, accuracy: 0.1, hp: 90, cash: [40, 160], atPost: 'Working the counter',
    loadout: [{ weapon: 'pistol', chance: 0.5, ammo: 30 }],
    look: { skin: SKIN, top: ['#c62a22', '#2f6fb3', '#2bb34a', '#e3b30c', '#f2f2ee'], bottom: ['#16171a', '#3a3d44'], hat: ['#16171a'], hatChance: 0.2 } },
  // The zoo office's window (server game/zoo/zooTill.ts): the zoo's green polo, a cap.
  { ...base, id: 'ticket_seller', name: 'Ticket seller', behaviour: 'guard', faction: 'civ', courage: 0.45, accuracy: 0.1, hp: 90, cash: [20, 120], atPost: 'Selling tickets',
    loadout: [{ weapon: 'pistol', chance: 0.15, ammo: 24 }],
    look: { skin: SKIN, top: ['#4f7a3a', '#5a8a44'], bottom: ['#4e4a36', '#16171a'], hat: ['#4f7a3a'], hatChance: 0.5 } },
  // The zoo's stands (ZooSpec.stands): the catering's mustard polo, a paper cap.
  { ...base, id: 'zoo_vendor', name: 'Stand vendor', behaviour: 'civilian', faction: 'civ', cash: [10, 90], courage: 0.3, atPost: 'Serving at the stand',
    look: { skin: SKIN, top: ['#d9b44a', '#e3c04a'], bottom: ['#3a3a40', '#16171a'], hat: ['#f2ecd8'], hatChance: 0.6 } },
  // A market trader behind their stall on the square (server systems/market.ts): their own clothes
  // under a canvas apron, a cap against the sun.
  { ...base, id: 'market_trader', name: 'Market trader', behaviour: 'civilian', faction: 'civ', cash: [20, 160], courage: 0.35, atPost: 'Minding the stall',
    look: { skin: SKIN, top: ['#7a6a4e', '#8a7b5c', '#5f6e58', '#9a5a44', '#4e5a6e'], bottom: ['#3a3a40', '#4a3f32', '#26303c'], hat: ['#6a5a40', '#2e3a2e'], hatChance: 0.5 } },
  // A car dealer's: at the sales desk in the office; talk to him to buy a car (places.ts dealer `clerk`).
  { ...base, id: 'salesman', name: 'Salesman', behaviour: 'guard', faction: 'civ', courage: 0.4, accuracy: 0.1, hp: 90, cash: [80, 400], serves: true, atPost: 'Waiting on customers',
    look: { skin: SKIN, top: ['#22283a', '#3a3d44', '#16171a', '#5a1e14'], bottom: ['#16171a', '#22283a', '#3a3d44'] } },
  { ...base, id: 'guard', name: 'Security guard', behaviour: 'guard', faction: 'civ', courage: 0.9, accuracy: 0.25, hp: 110, armor: 30, cash: [30, 90],
    loadout: [{ weapon: 'pistol', chance: 1, ammo: 45 }],
    look: { skin: SKIN, top: ['#4a4f55'], bottom: ['#16171a'], hat: ['#16171a'], hatChance: 0.8 } },
  // Strip clubs (interiorPlans.ts): the dancers on the stages, the customers around them, the door
  // staff and the bar. Dancers and customers keep their spots (dancing, seated) and scatter at gunfire.
  { ...base, id: 'dancer', name: 'Dancer', behaviour: 'streetwalker', faction: 'civ', talker: 'dancer', walkSpeed: 1.2, courage: 0.15, hp: 85, cash: [150, 700], gender: 'female', rain: 100,
    look: { skin: SKIN, top: ['#e04e8c', '#c9a227', '#f2f2ee', '#16171a', '#9e1b32', '#7fd1e8', '#b0306a'], bottom: ['#16171a', '#e04e8c', '#c9a227', '#f2f2ee', '#b0306a'], build: 0.92, outfit: 'bare' },
    digits: {
      give: [
        'It\'s {name}. You\'re sweet. Don\'t make me regret this.',
        '{name} from the club. That\'s my real number, so don\'t pass it round.',
        'Hey, it\'s {name}. You can call me. Sometimes I even pick up.',
        '{name}. You were the only one in there who wasn\'t a creep. Call me.',
      ],
      working: [
        'I\'m working, babe. Come in and see me.',
        'Can\'t talk, I\'m on. Come by the club.',
        'I\'m at work. Bring cash.',
      ],
      free: [
        'Hey you. I\'m off and I\'m not spending it on the phone. Come see me when I\'m on.',
        'I\'m not working today. Ask me again some time.',
        'Hi. Just woke up. Call me later?',
        'I\'m out with the girls. Talk soon.',
      ],
    } },
  { ...base, id: 'punter', name: 'Customer', behaviour: 'streetwalker', faction: 'civ', courage: 0.3, cash: [60, 400], atPost: 'Watching the show',
    loadout: [{ weapon: 'pistol', chance: 0.05, ammo: 15 }, { weapon: 'knife', chance: 0.05, ammo: 0 }],
    look: { skin: SKIN, top: CIV_TOP, bottom: CIV_BOTTOM, hat: ['#2d2d33', '#c94b4b'], hatChance: 0.2 } },
  { ...base, id: 'high_roller', name: 'High roller', behaviour: 'streetwalker', faction: 'civ', courage: 0.2, cash: [400, 2000], atPost: 'Watching the show',
    loadout: [{ weapon: 'pistol', chance: 0.1, ammo: 15 }],
    look: { skin: SKIN, top: ['#16171a', '#22283a', '#3a3d44', '#5a1e14'], bottom: ['#16171a', '#22283a'] } },
  { ...base, id: 'bouncer', name: 'Bouncer', behaviour: 'guard', faction: 'civ', courage: 0.95, accuracy: 0.3, hp: 150, armor: 20, cash: [40, 150], atPost: 'Working the door',
    loadout: [{ weapon: 'bat', chance: 0.6, ammo: 0 }, { weapon: 'pistol', chance: 0.5, ammo: 30 }],
    look: { skin: SKIN, top: ['#16171a'], bottom: ['#16171a'], build: 1.18 } },
  { ...base, id: 'bartender', name: 'Bartender', behaviour: 'guard', faction: 'civ', courage: 0.5, accuracy: 0.2, hp: 95, cash: [60, 250], atPost: 'Tending bar',
    loadout: [{ weapon: 'sawnoff', chance: 0.35, ammo: 10 }],
    look: { skin: SKIN, top: ['#16171a', '#f2f2ee'], bottom: ['#16171a'] } },
  { ...base, id: 'paramedic', name: 'Paramedic', behaviour: 'medic', faction: 'services', courage: 0.3, cash: [10, 60],
    medKit: { bag: ['#c62a22', '#f2f2ee'], defib: true },
    look: { skin: SKIN, top: ['#f2f2ee'], bottom: ['#25324a'] } },
  { ...base, id: 'firefighter', name: 'Firefighter', behaviour: 'firefighter', faction: 'services', courage: 0.5, hp: 140, armor: 40, cash: [10, 60],
    look: { skin: SKIN, top: ['#c9a227'], bottom: ['#3a3a3a'], hat: ['#c62a22'], hatChance: 1, build: 1.1 } },
  // The story's cast (docs/ACT1.md, content/story): one look each, always the same.
  // Benny: the Swiftbox navy polo, khakis, and the faded bucket hat he never takes off.
  // A fair shot from a moving car: he lands one now and then (story 1.5, the truck's doors).
  { ...base, id: 'benny', name: 'Benny', behaviour: 'civilian', faction: 'civ', courage: 0.3, accuracy: 0.35, cash: [5, 40],
    look: { skin: ['#e8b98f'], top: ['#1f2f4f'], bottom: ['#8a7a5a'], hat: ['#b8a27a'], hatChance: 1, build: 1.08 } },
  // Linda of Linda Live (docs/STORY.md): fifties, a lilac cardigan, pressed slacks.
  { ...base, id: 'linda', name: 'Linda', behaviour: 'civilian', faction: 'civ', gender: 'female', courage: 0.4, cash: [20, 120],
    look: { skin: ['#efc9a8'], top: ['#b9a4d8'], bottom: ['#d8cfc0'], build: 0.98 } },
  // A neighborhood kid (story cast): small, a hoodie, a phone always up.
  { ...base, id: 'kid', name: 'Kid', behaviour: 'civilian', faction: 'civ', courage: 0.2, hp: 70, cash: [0, 15],
    look: { skin: SKIN, top: ['#e8433a', '#3d7fb8', '#6fe08a', '#16171a'], bottom: ['#2a2e35', '#3d5a80'], hat: ['#16171a', '#e8433a'], hatChance: 0.5, build: 0.78 } },
  // Ranch hands (places.ts `ranch`): work shirts, jeans, a straw or felt hat.
  { ...base, id: 'ranch_hand', name: 'Ranch hand', behaviour: 'civilian', faction: 'civ', courage: 0.5, hp: 120, cash: [20, 120],
    look: { skin: SKIN, top: ['#8a3a2a', '#5c7fa3', '#6b6450', '#a8a08a', '#3e5a7a'], bottom: ['#2c3e57', '#34465e'], hat: ['#c9b48a', '#6b5a45', '#3a3024'], hatChance: 0.9, build: 1.05 } },
  // Stable hands (professions.ts): mucking out and feeding, in coveralls and a ball cap.
  { ...base, id: 'stable_hand', name: 'Stable hand', behaviour: 'civilian', faction: 'civ', courage: 0.4, hp: 110, cash: [10, 60],
    look: { skin: SKIN, top: ['#4f5a3c', '#5a4a3a', '#3a4a5a'], bottom: ['#4f5a3c', '#5a4a3a', '#3a4a5a'], hat: ['#2a2e35', '#6b2a22', '#3a5a3a'], hatChance: 0.6, build: 1 } },
  // The glue works (glueWorks.ts): rendering hands in rubber aprons and boots; the weighbridge
  // clerk in a gray works coat.
  { ...base, id: 'renderer', name: 'Rendering hand', behaviour: 'civilian', faction: 'civ', courage: 0.5, hp: 120, cash: [10, 50],
    look: { skin: SKIN, top: ['#d8d2c0', '#c9c2a8'], bottom: ['#2a2e2a', '#3a3a32'], hat: ['#d8d2c0', '#2a2e35'], hatChance: 0.5, build: 1.08 } },
  { ...base, id: 'works_clerk', name: 'Scale house clerk', behaviour: 'civilian', faction: 'civ', courage: 0.3, hp: 100, cash: [20, 90],
    look: { skin: SKIN, top: ['#7a7a72', '#6a6e66'], bottom: ['#3a3a3e'], hat: ['#3a3a3e'], hatChance: 0.3, build: 1 } },
  // The feed & tack store's counter (tack.ts): a check work shirt, jeans and a cattleman's hat.
  { ...base, id: 'saddler', name: 'Saddler', behaviour: 'civilian', faction: 'civ', courage: 0.4, hp: 100, cash: [20, 120],
    look: { skin: SKIN, top: ['#8a3a2e', '#3a5a7a', '#6a7a4a'], bottom: ['#2c3e57', '#25324a'], hat: ['#c9b48a', '#6b5a45'], hatChance: 0.8, build: 1 } },
  // The county jail (jailPlan.ts): its officers, and the prisoners always in its cells.
  { ...base, id: 'corrections', name: 'Corrections officer', behaviour: 'guard', faction: 'police', courage: 0.9, accuracy: 0.35, hp: 110, armor: 30, cash: [20, 80], atPost: 'On duty',
    loadout: [{ weapon: 'pistol', chance: 1, ammo: 30 }],
    look: { skin: SKIN, top: ['#5c6b5a'], bottom: ['#2a2e35'], hat: ['#2a2e35'], hatChance: 0.3, build: 1.08 } },
  // The jail's warden on duty, in a suit (professions.ts `warden`).
  { ...base, id: 'warden', name: 'Warden', behaviour: 'guard', faction: 'police', courage: 0.6, hp: 100, cash: [60, 300], atPost: 'Running the jail',
    look: { skin: SKIN, top: ['#22283a', '#2d2d33'], bottom: ['#22283a', '#16171a'] } },
  { ...base, id: 'inmate', name: 'Inmate', behaviour: 'guard', faction: 'civ', courage: 0.4, hp: 100, cash: [0, 5], atPost: 'Doing time',
    look: { skin: SKIN, top: ['#d9661b'], bottom: ['#d9661b'] } },
  // The courthouse (civicPlans.ts): the judge in black robes, the sheriff's bailiff in tan and brown,
  // court security at the arch in white shirts, the clerk of court at the window.
  { ...base, id: 'judge', name: 'Judge', behaviour: 'guard', faction: 'civ', courage: 0.3, hp: 90, cash: [80, 400], atPost: 'Presiding',
    look: { skin: SKIN, top: ['#121214'], bottom: ['#121214'] } },
  { ...base, id: 'bailiff', name: 'Bailiff', behaviour: 'guard', faction: 'police', courage: 0.9, accuracy: 0.35, hp: 110, armor: 20, cash: [20, 90], atPost: 'Keeping order',
    loadout: [{ weapon: 'pistol', chance: 1, ammo: 30 }],
    look: { skin: SKIN, top: ['#b8a47a'], bottom: ['#4a3a28'], hat: ['#4a3a28'], hatChance: 0.2, build: 1.06 } },
  { ...base, id: 'court_officer', name: 'Court security officer', behaviour: 'guard', faction: 'police', courage: 0.85, accuracy: 0.3, hp: 110, armor: 20, cash: [20, 90], atPost: 'Screening',
    loadout: [{ weapon: 'pistol', chance: 1, ammo: 30 }],
    look: { skin: SKIN, top: ['#e8e6e0'], bottom: ['#1c1f26'], hat: ['#1c1f26'], hatChance: 0.4 } },
  { ...base, id: 'court_clerk', name: 'Clerk of Court', behaviour: 'guard', faction: 'civ', courage: 0.3, hp: 90, cash: [30, 150], atPost: 'At the window',
    look: { skin: SKIN, top: ['#6a5a7a', '#5a6a5a', '#8a7a6a', '#3a4a6a'], bottom: ['#2a2a30', '#3a3a40'] } },
  // The post office (civicPlans.ts): the postal service's light blue shirts, navy pants, a cap.
  { ...base, id: 'postal', name: 'Postal worker', behaviour: 'guard', faction: 'civ', courage: 0.3, hp: 95, cash: [20, 100], atPost: 'At work',
    look: { skin: SKIN, top: ['#9fb8d8', '#a8c0dc'], bottom: ['#22304a'], hat: ['#22304a'], hatChance: 0.4 } },
  // A bail bondsman behind his counter: a leather jacket, open all hours.
  { ...base, id: 'bondsman', name: 'Bail bondsman', behaviour: 'guard', faction: 'civ', courage: 0.7, accuracy: 0.25, hp: 100, cash: [100, 600], atPost: 'Writing bonds',
    loadout: [{ weapon: 'pistol', chance: 0.8, ammo: 30 }],
    look: { skin: SKIN, top: ['#3a2a20', '#16171a', '#4a3a2a'], bottom: ['#25324a', '#16171a'] } },
  // Swifties: Swiftbox's sidewalk robots, knee-high six-wheeled cooler boxes in navy with the orange
  // band (art/swifty.py). Rolling at a brisk walk, no cash on them and no fight in them. Their status
  // light blinks Swiftbox orange.
  { ...base, id: 'swifty', name: 'Swifty', behaviour: 'rover', faction: 'civ', walkSpeed: 1.7, runSpeed: 2.8, hp: 90, courage: 0, cash: [0, 0],
    rover: { model: 'swifty_rover', blink: '#ff8a1c', persona: SWIFTY, lidHits: 2, report: 12, awake: SWIFTY_AWAKE },
    look: { skin: ['#1c2a4a'], top: ['#1c2a4a'], bottom: ['#1c2a4a'] } },
  // The depot's robot technicians (professions.ts `bot_tech`): Swiftbox navy coveralls, a gray cap.
  { ...base, id: 'swiftbox_tech', name: 'Robot technician', behaviour: 'civilian', faction: 'civ', cash: [20, 120], courage: 0.3, hp: 105,
    look: { skin: SKIN, top: ['#1f2f4f'], bottom: ['#1f2f4f'], hat: ['#4a4f55', '#3a3a3a'], hatChance: 0.6 } },
  // Kids (docs/SPRINT.md item 24): about half as tall as a grown-up, with a child's big head, short
  // legs that step quickly, and a children's haircut. They can never be hurt or targeted (`child`).
  // Play clothes, summer shorts, a school uniform with a bag, and the Children's Home's hand-me-downs.
  { ...KID, id: 'child', name: 'Kid', kidWear: 'play',
    look: { ...KID_LOOK, top: KID_TOP, bottom: ['#3d5a80', '#2c3e57', '#a89a78', '#6a6e75'], hat: KID_CAP, hatChance: 0.2,
      pack: ['schoolbag', 'daypack'], packChance: 0.2 } },
  { ...KID, id: 'child_summer', name: 'Kid', kidWear: 'summer',
    look: { ...KID_LOOK, outfit: 'summer', top: KID_TOP, bottom: ['#3d5a80', '#a89a78', '#5c7fa3', '#e8e2d0'], hat: KID_CAP, hatChance: 0.3 } },
  { ...KID, id: 'child_school', name: 'Schoolkid', kidWear: 'school',
    look: { ...KID_LOOK, top: ['#f2f2ee', '#c8dcf0', '#f2f2ee'], bottom: ['#22304a', '#4a4f58'], pack: ['schoolbag'], packChance: 0.85 } },
  { ...KID, id: 'child_home', name: "Kid from the Children's Home", kidWear: 'care',
    look: { ...KID_LOOK, top: ['#8a9aa8', '#a08a70', '#7a8a6a', '#9a7a8a', '#b8b0a0'], bottom: ['#4a5a6e', '#6b5a45', '#5a5a5a'],
      hat: ['#5a4f5e', '#4a5a6e', '#7a5a3c'], hatChance: 0.3, build: 0.88 } },
  // Append to preserve numeric archetypes in existing saves.
  { ...base, id: 'bhs_member', name: 'Heritage Society member', properName: true, behaviour: 'gang', faction: 'bhs',
    look: { skin: SKIN, top: ['#8c9196'], bottom: ['#b8a88a'], hat: ['#4a4f55'], hatChance: 0.5 } },
];
