// What Bayhaven's residents do for a living (server census.ts): the job, the clothes it comes in (a
// ped archetype), the household's means, and where it's found. A workplace's own trade (a hospital,
// the diner) outranks its zone, so the hospital is all medical staff while a midtown block is offices.
import type { ProfessionSpec, WeightedId } from '../../shared/packs/types';

const OFFICES = ['building:tower', 'zone:downtown', 'zone:midtown', 'property:office_tower'];
const SHOPS = ['zone:commercial', 'zone:residential', 'zone:barrio', 'zone:projects', 'zone:suburbs'];
const YARDS = ['zone:industrial', 'building:warehouse', 'building:hangar', 'property:warehouse', 'verb:depot'];
/** Shift starts (hours): office days, shop days, round-the-clock trades, nights out. */
const DAY = [8, 9], SHOP = [7, 8, 14], CLOCK = [6, 14, 22], NIGHT = [18, 20];

export const PROFESSIONS: ProfessionSpec[] = [
  // Offices.
  { id: 'office_worker', title: 'Office worker', arch: 'business', means: 2, at: OFFICES, weight: 6, shifts: DAY },
  { id: 'accountant', title: 'Accountant', arch: 'business', means: 2, at: OFFICES, weight: 1.5, shifts: DAY },
  { id: 'receptionist', title: 'Receptionist', arch: 'business', means: 1, at: OFFICES, weight: 1.2, shifts: DAY },
  { id: 'executive', title: 'Executive', arch: 'executive', means: 3, at: OFFICES, weight: 0.8, shifts: DAY, hours: 10 },
  { id: 'lawyer', title: 'Lawyer', arch: 'executive', means: 3, at: ['zone:downtown', 'building:tower', 'verb:lawyer'], weight: 0.6, shifts: DAY, hours: 10 },
  { id: 'office_security', title: 'Security guard', arch: 'security', means: 1, at: [...OFFICES, ...YARDS], weight: 0.6, shifts: CLOCK },
  { id: 'cleaner', title: 'Cleaner', arch: 'civilian', means: 0, at: ['any'], weight: 0.5, shifts: [5, 18] },
  // Shops and streets.
  { id: 'shop_assistant', title: 'Sales clerk', arch: 'retail', means: 1, at: [...SHOPS, 'property:corner_store'], weight: 3, shifts: SHOP },
  { id: 'hairdresser', title: 'Hairdresser', arch: 'retail', means: 1, at: SHOPS, weight: 0.5, shifts: [9] },
  { id: 'baker', title: 'Baker', arch: 'cook', means: 1, at: SHOPS, weight: 0.4, shifts: [4, 5] },
  { id: 'butcher', title: 'Butcher', arch: 'cook', means: 1, at: SHOPS, weight: 0.3, shifts: [7] },
  { id: 'tailor', title: 'Tailor', arch: 'retail', means: 1, at: SHOPS, weight: 0.3, shifts: [9] },
  { id: 'pharmacist', title: 'Pharmacist', arch: 'medical', means: 2, at: SHOPS, weight: 0.4, shifts: [8, 14] },
  { id: 'dentist', title: 'Dentist', arch: 'medical', means: 3, at: ['zone:commercial', 'zone:midtown', 'zone:residential', 'zone:suburbs'], weight: 0.25, shifts: [8] },
  { id: 'dental_nurse', title: 'Dental assistant', arch: 'medical', means: 1, at: ['zone:commercial', 'zone:midtown', 'zone:residential', 'zone:suburbs'], weight: 0.35, shifts: [8] },
  { id: 'clinic_nurse', title: 'Clinic nurse', arch: 'medical', means: 2, at: ['zone:residential', 'zone:projects', 'zone:barrio'], weight: 0.4, shifts: [7, 15] },
  { id: 'realtor', title: 'Real estate agent', arch: 'business', means: 2, at: SHOPS, weight: 0.5, shifts: [9] },
  { id: 'insurance_clerk', title: 'Insurance clerk', arch: 'business', means: 1, at: [...SHOPS, 'zone:midtown'], weight: 0.8, shifts: DAY },
  { id: 'social_worker', title: 'Social worker', arch: 'business', means: 1, at: ['zone:projects', 'zone:barrio', 'zone:residential'], weight: 0.5, shifts: DAY },
  { id: 'garage_mechanic', title: 'Mechanic', arch: 'mechanic', means: 1, at: ['zone:commercial', 'zone:barrio', 'zone:industrial'], weight: 0.6, shifts: SHOP },
  { id: 'printer', title: 'Print shop worker', arch: 'worker', means: 1, at: ['zone:commercial', 'zone:industrial'], weight: 0.3, shifts: DAY },
  { id: 'bookkeeper', title: 'Bookkeeper', arch: 'business', means: 1, at: SHOPS, weight: 0.5, shifts: DAY },
  { id: 'waiter', title: 'Waiter', arch: 'retail', means: 0, at: ['property:diner', 'zone:commercial'], weight: 1.5, shifts: [7, 11, 16] },
  { id: 'cook', title: 'Cook', arch: 'cook', means: 1, at: ['property:diner', 'property:nightclub', 'zone:commercial'], weight: 1.2, shifts: [6, 11, 16] },
  { id: 'bartender', title: 'Bartender', arch: 'retail', means: 1, at: ['property:nightclub'], weight: 2, shifts: NIGHT },
  { id: 'doorman', title: 'Doorman', arch: 'security', means: 1, at: ['property:nightclub'], weight: 1, shifts: NIGHT },
  { id: 'cabbie', title: 'Cab driver', arch: 'civilian', means: 0, at: ['zone:commercial', 'zone:midtown', 'zone:residential'], weight: 0.25,
    shifts: CLOCK, hours: 10, cars: [{ id: 'taxi', weight: 1 }] },
  { id: 'car_wash', title: 'Car wash attendant', arch: 'retail', means: 0, at: ['property:car_wash'], weight: 1, shifts: SHOP },
  // The arcade's change counter: its attendant on each shift is one (counter), paid by the owner.
  { id: 'arcade_attendant', title: 'Arcade attendant', arch: 'arcade_staff', means: 0, at: ['property:arcade'], weight: 1, shifts: [8, 16], counter: true },
  // Yards and the waterfront.
  { id: 'dock_worker', title: 'Dock worker', arch: 'worker', means: 1, at: ['zone:docks'], weight: 5, shifts: CLOCK },
  { id: 'crane_operator', title: 'Crane operator', arch: 'worker', means: 2, at: ['zone:docks'], weight: 1, shifts: CLOCK },
  { id: 'warehouse_hand', title: 'Warehouse hand', arch: 'worker', means: 1, at: YARDS, weight: 5, shifts: CLOCK },
  { id: 'forklift', title: 'Forklift driver', arch: 'worker', means: 1, at: YARDS, weight: 2, shifts: CLOCK },
  { id: 'trucker', title: 'Truck driver', arch: 'worker', means: 1, at: [...YARDS, 'zone:docks'], weight: 1.2, shifts: [5, 6, 7], hours: 10,
    cars: [{ id: 'pickup', weight: 2 }, { id: 'van', weight: 1 }] },
  { id: 'electrician', title: 'Electrician', arch: 'worker', means: 1, at: ['zone:industrial', 'zone:commercial'], weight: 0.8, shifts: [7, 8],
    cars: [{ id: 'van', weight: 2 }, { id: 'pickup', weight: 1 }] },
  { id: 'foreman', title: 'Site foreman', arch: 'worker', means: 2, at: ['zone:industrial', 'zone:docks'], weight: 0.5, shifts: [6, 7],
    cars: [{ id: 'pickup', weight: 1 }] },
  // Places with a trade of their own.
  { id: 'nurse', title: 'Nurse', arch: 'medical', means: 2, at: ['verb:hospital'], weight: 4, shifts: [7, 15, 23] },
  { id: 'doctor', title: 'Doctor', arch: 'medical', means: 3, at: ['verb:hospital'], weight: 1.5, shifts: [7, 19], hours: 12 },
  { id: 'porter', title: 'Hospital orderly', arch: 'medical', means: 1, at: ['verb:hospital'], weight: 1, shifts: [7, 15, 23] },
  { id: 'teller', title: 'Bank teller', arch: 'business', means: 2, at: ['verb:bank'], weight: 3, shifts: DAY },
  // The county jail (jailPlan.ts): officers round the clock (fewer overnight), the desk sergeant, the warden by day.
  { id: 'corrections_officer', title: 'Corrections officer', arch: 'security', means: 1, at: ['verb:jail'], weight: 5, shifts: [6, 6, 14, 14, 22] },
  { id: 'desk_sergeant', title: 'Desk sergeant', arch: 'security', means: 1, at: ['verb:jail'], weight: 1, shifts: CLOCK },
  { id: 'warden', title: 'Warden', arch: 'executive', means: 3, at: ['verb:jail'], weight: 0.3, shifts: [8], hours: 10 },
  // The courthouse (civicPlans.ts): court security at the arch round the clock, the judge on the
  // bench and the bailiff by day, the clerk of court at the window (counter), parole officers and
  // court reporters at their desks.
  // (The posts are hired whatever the weights: these share out the rest of its jobs, mostly desks.)
  { id: 'court_officer', title: 'Court security officer', arch: 'court_officer', means: 1, at: ['verb:court'], weight: 0.8, shifts: CLOCK },
  { id: 'judge', title: 'Judge', arch: 'judge', means: 3, at: ['verb:court'], weight: 0.15, shifts: [9] },
  { id: 'bailiff', title: 'Bailiff', arch: 'bailiff', means: 1, at: ['verb:court'], weight: 0.4, shifts: [8] },
  { id: 'court_clerk', title: 'Clerk of court', arch: 'court_clerk', means: 1, at: ['verb:court'], weight: 0.6, shifts: DAY, counter: true },
  { id: 'parole_officer', title: 'Parole officer', arch: 'business', means: 2, at: ['verb:court'], weight: 3, shifts: DAY },
  { id: 'court_reporter', title: 'Court reporter', arch: 'business', means: 2, at: ['verb:court'], weight: 1, shifts: [9] },
  // City hall: the clerks at the counter, the mayor in the back office, a guard on the door.
  { id: 'city_clerk', title: 'City hall clerk', arch: 'business', means: 1, at: ['verb:city_hall'], weight: 3, shifts: DAY, counter: true },
  { id: 'mayor', title: 'Mayor', arch: 'executive', means: 3, at: ['verb:city_hall'], weight: 0.2, shifts: [9], hours: 10 },
  { id: 'city_guard', title: 'Security guard', arch: 'security', means: 1, at: ['verb:city_hall'], weight: 0.6, shifts: [7, 15] },
  // The post office: the counter's clerks, the sorters and carriers out back.
  { id: 'postal_clerk', title: 'Postal clerk', arch: 'postal', means: 1, at: ['verb:post_office'], weight: 1, shifts: SHOP, counter: true },
  { id: 'postal_worker', title: 'Postal worker', arch: 'postal', means: 1, at: ['verb:post_office'], weight: 3, shifts: [5, 13] },
  // The Bayhaven Courier: reporters, the editor, the front desk.
  { id: 'reporter', title: 'Reporter', arch: 'business', means: 2, at: ['verb:newspaper'], weight: 3, shifts: [9, 14] },
  { id: 'editor', title: 'Editor', arch: 'executive', means: 3, at: ['verb:newspaper'], weight: 0.5, shifts: [9], hours: 10 },
  { id: 'news_desk', title: 'Receptionist', arch: 'business', means: 1, at: ['verb:newspaper'], weight: 0.5, shifts: DAY, counter: true },
  // Bail bonds, open all hours; a lawyer's secretary at reception.
  { id: 'bail_bondsman', title: 'Bail bondsman', arch: 'bondsman', means: 2, at: ['verb:bail_bonds'], weight: 1, shifts: CLOCK, counter: true },
  { id: 'legal_secretary', title: 'Legal secretary', arch: 'business', means: 1, at: ['verb:lawyer'], weight: 1, shifts: DAY, counter: true },
  { id: 'bank_manager', title: 'Branch manager', arch: 'executive', means: 3, at: ['verb:bank'], weight: 0.5, shifts: DAY, hours: 10 },
  { id: 'croupier', title: 'Croupier', arch: 'croupier', means: 1, at: ['verb:casino'], weight: 4, shifts: [12, 20, 4] },
  { id: 'pit_boss', title: 'Pit boss', arch: 'executive', means: 2, at: ['verb:casino'], weight: 0.6, shifts: [12, 20, 4] },
  { id: 'casino_security', title: 'Casino security', arch: 'security', means: 1, at: ['verb:casino'], weight: 1, shifts: [12, 20, 4] },
  { id: 'car_salesman', title: 'Car salesman', arch: 'business', means: 2, at: ['verb:dealer'], weight: 3, shifts: [9] },
  { id: 'mechanic', title: 'Mechanic', arch: 'mechanic', means: 1, at: ['verb:dealer', 'verb:respray', 'verb:chopshop', 'verb:helipad'], weight: 2, shifts: SHOP },
  { id: 'panel_beater', title: 'Auto body tech', arch: 'mechanic', means: 1, at: ['verb:respray', 'verb:chopshop'], weight: 1, shifts: SHOP },
  { id: 'pilot', title: 'Pilot', arch: 'executive', means: 3, at: ['verb:helipad'], weight: 1, shifts: [6, 14] },
  { id: 'attendant', title: 'Gas station attendant', arch: 'retail', means: 0, at: ['verb:gas'], weight: 3, shifts: CLOCK },
  { id: 'gun_clerk', title: 'Gun shop clerk', arch: 'retail', means: 1, at: ['verb:gunshop'], weight: 2, shifts: SHOP },
  { id: 'pawnbroker', title: 'Pawnbroker', arch: 'retail', means: 1, at: ['verb:pawnshop'], weight: 2, shifts: SHOP },
  { id: 'dispatcher', title: 'Dispatcher', arch: 'business', means: 1, at: ['verb:depot', 'verb:police', 'verb:fire'], weight: 1, shifts: CLOCK },
  // The Swiftbox depot's robot floor (server systems/rovers.ts): technicians keep the Swifties
  // running, loaders fill their lids.
  { id: 'bot_tech', title: 'Robot technician', arch: 'swiftbox_tech', means: 1, at: ['service:swiftbox'], weight: 1.5, shifts: CLOCK },
  { id: 'bot_loader', title: 'Robot loader', arch: 'courier', means: 0, at: ['service:swiftbox'], weight: 3, shifts: CLOCK },
  { id: 'records_clerk', title: 'Records clerk', arch: 'business', means: 1, at: ['verb:police', 'verb:fire', 'verb:military'], weight: 1, shifts: DAY },
  { id: 'contractor', title: 'Base contractor', arch: 'worker', means: 1, at: ['verb:military', 'zone:base'], weight: 1, shifts: [6, 7] },
  // The vet's offices: a vet and a vet tech in the consulting room (interiorPlans.ts `vet`, hired
  // post by post), the receptionist on the front desk (counter), paid by the owner. The zoo takes
  // its vet on as one too.
  { id: 'vet', title: 'Vet', arch: 'vet', means: 3, at: ['property:vet_office'], weight: 1, shifts: [8] },
  { id: 'vet_nurse', title: 'Vet tech', arch: 'vet_nurse', means: 2, at: ['property:vet_office'], weight: 1, shifts: [8] },
  { id: 'vet_receptionist', title: 'Vet receptionist', arch: 'vet_reception', means: 1, at: ['property:vet_office'], weight: 1, shifts: [9], counter: true },
  // Taken on by a place itself, post by post (no `at`: never handed out with the census's job
  // slots). A gang's hired hands for a job (server missions/crew.ts), in its colors on the day.
  { id: 'gang_muscle', title: 'Gang muscle', arch: 'worker', means: 0, shifts: NIGHT },
  // The zoo's staff (server game/zoo/zooCrew.ts).
  { id: 'zookeeper', title: 'Zookeeper', arch: 'zookeeper', means: 1, shifts: [7, 9] },
  { id: 'zoo_guard', title: 'Zoo security', arch: 'guard', means: 1, shifts: CLOCK },
  { id: 'ticket_seller', title: 'Ticket seller', arch: 'ticket_seller', means: 1, shifts: [9] },
  { id: 'stand_vendor', title: 'Stand vendor', arch: 'zoo_vendor', means: 0, shifts: [9] },
  // The town squares' market days (server game/systems/market.ts): a stall for the morning.
  { id: 'market_trader', title: 'Market trader', arch: 'market_trader', means: 1, shifts: [7] },
  // Airport positions are attached to actual facilities, never random office vacancies.
  { id: 'airport_screener', title: 'Airport screener', arch: 'security', means: 1, shifts: CLOCK },
  { id: 'gate_agent', title: 'Gate agent', arch: 'business', means: 2, shifts: CLOCK },
  { id: 'air_traffic_controller', title: 'Air traffic controller', arch: 'business', means: 3, shifts: CLOCK },
  { id: 'aircraft_mechanic', title: 'Aircraft mechanic', arch: 'mechanic', means: 2, shifts: CLOCK },
  { id: 'ramp_agent', title: 'Ramp agent', arch: 'worker', means: 1, shifts: CLOCK },
  // The ranches (ranches.ts `staff`, and a vet): hands work the horses dawn to late afternoon;
  // stable hands muck out and feed, an early and a late shift. Nobody's about at night.
  { id: 'ranch_hand', title: 'Ranch hand', arch: 'ranch_hand', means: 1, shifts: [6], hours: 10, cars: [{ id: 'dually', weight: 3 }, { id: 'pickup', weight: 1 }] },
  { id: 'stable_hand', title: 'Stable hand', arch: 'stable_hand', means: 0, shifts: [5, 13] },
  // The glue works (glueWorks.ts `staff`): the clerk in the weighbridge hut who buys what's brought
  // in, the rendering hands in rubber aprons, the foreman. Two shifts; nobody's there at night.
  { id: 'gate_clerk', title: 'Scale house clerk', arch: 'works_clerk', means: 1, shifts: [8, 16] },
  { id: 'renderer', title: 'Rendering hand', arch: 'renderer', means: 0, shifts: [6, 14] },
  { id: 'works_foreman', title: 'Works foreman', arch: 'worker', means: 2, shifts: [7], hours: 10, cars: [{ id: 'dually', weight: 1 }, { id: 'pickup', weight: 1 }] },
  // The feed & tack store's counter (tack.ts): the saddler who fits what you buy.
  { id: 'saddler', title: 'Saddler', arch: 'saddler', means: 1, at: ['verb:saddlery'], weight: 1, shifts: [8, 16], counter: true,
    cars: [{ id: 'pickup', weight: 1 }] },
  // No job.
  { id: 'retired', title: 'Retired', arch: 'elder', means: 1, life: 'retired' },
  { id: 'unemployed', title: 'Out of work', arch: 'civilian', means: 0, life: 'unemployed' },
  { id: 'child', title: 'At school', arch: 'civilian', means: 0, life: 'child' },
  // Living rough in a camp under the L (camps.ts): the street's bums.
  { id: 'homeless', title: 'No fixed address', arch: 'bum', archFemale: 'bum_woman', means: 0, life: 'homeless' },
];

/** Cars by a household's means: hard up, getting by, comfortable, wealthy. */
export const CARS_BY_MEANS: WeightedId[][] = [
  [{ id: 'hatchback', weight: 4 }, { id: 'compact', weight: 5 }, { id: 'wagon', weight: 1 }, { id: 'streetbike', weight: 1.5 }],
  [{ id: 'sedan', weight: 6 }, { id: 'compact', weight: 3 }, { id: 'hatchback', weight: 3 }, { id: 'wagon', weight: 2 }, { id: 'minivan', weight: 2 }, { id: 'pickup', weight: 2 }],
  [{ id: 'sedan', weight: 4 }, { id: 'suv', weight: 4 }, { id: 'minivan', weight: 2 }, { id: 'coupe', weight: 2 }, { id: 'wagon', weight: 1 }],
  [{ id: 'sports', weight: 3 }, { id: 'suv', weight: 3 }, { id: 'coupe', weight: 2 }, { id: 'roadster', weight: 1 }, { id: 'sedan', weight: 1 }, { id: 'supercar', weight: 0.4 }],
];
