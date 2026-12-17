import type { VehicleSpec, Part, Paint } from '../../shared/packs/types';
import { b, p, pair } from './modelParts';

const base = {
  movement: 'boat', engine: 'engine_diesel', horn: 'horn_air', brake: 3, reverse: 2, grip: 1.5,
  seats: 6, roles: [], price: 0, colors: [0], length: 14, width: 3.8, height: 5,
  mass: 14500, maxSpeed: 10, accel: 1.5, turnRate: .65, hp: 2100,
} satisfies Omit<VehicleSpec, 'id' | 'name' | 'model'>;
const navy = '#173453', white = '#f5f1e4', gold = '#eea842', glass = '#235268';
function hull(stripe: Paint): Part[] {
  return [
    p([[-.49,0],[.32,0],[.5,.26],[.5,.32],[-.5,.3]],-.5,.5,navy),
    ...pair(-.5,.48,.499,.505,.23,.265,stripe),
    b(-.5,.49,-.5,.5,.3,.33,'#987959'),
    ...pair(-.48,.46,.46,.49,.42,.435,white),
    ...Array.from({length:12},(_,i)=>pair(-.48+i*.084,-.473+i*.084,.46,.48,.32,.43,white)).flat(),
  ];
}
export const SHIPS: VehicleSpec[] = [
  { ...base, id: 'bay_liner', name: 'Bayhaven Star', model: [
    ...hull(gold),
    b(-.39,.35,-.405,.405,.33,.67,white),
    ...Array.from({length:10},(_,i)=>pair(-.36+i*.07,-.313+i*.07,.404,.412,.44,.59,glass)).flat(),
    b(-.43,.39,-.46,.46,.66,.69,white),
    b(-.29,.31,-.35,.35,.69,.91,white),
    ...pair(-.27,.31,.35,.36,.74,.87,glass),
    b(.31,.315,-.33,.33,.74,.87,glass),
    b(-.32,.34,-.4,.4,.9,.93,navy),
    b(-.23,-.14,-.2,.2,.93,1.11,gold),b(-.23,-.14,-.2,.2,1.08,1.12,navy),
    b(.18,.19,-.025,.025,.93,1.14,white), b(.16,.21,-.18,.18,1.11,1.14,white),
    ...pair(-.39,.35,.407,.415,.61,.63,gold),
  ] },
  { ...base, id: 'bay_freighter', name: 'Breakwater Freight', model: [
    ...hull('#de5532'),
    b(-.46,-.27,-.4,.4,.33,.79,white), b(-.46,-.26,-.44,.44,.64,.75,glass),
    b(-.48,-.24,-.47,.47,.78,.82,'#d65d32'),
    b(-.43,-.39,-.18,.18,.82,1,navy),
    ...pair(.36,.39,.33,.4,.33,.94,gold), b(.35,.4,-.42,.42,.92,.97,gold),
    b(.11,.37,-.04,.04,.92,.97,gold), b(.115,.12,-.01,.01,.79,.92,navy),
    ...[0,1,2,3].map(i=>b(-.24+i*.195,-.233+i*.195,-.42,.42,.33,.35,gold)),
  ] },
];
