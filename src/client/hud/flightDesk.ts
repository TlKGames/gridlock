import { FLIGHT_PAY, type C2S, type YouState } from '../../shared/protocol';
import { TRAINER_PRICE } from '../../shared/sim/trainer';
import type { MenuContent, MenuModal, MenuRow } from './menuModal';

export function flightMenu(you: YouState, pane: MenuModal, practice: () => void,
    send: (m: Extract<C2S,{t:'hangar'|'flight'}>) => void): MenuContent {
  const desk = you.hangar;
  const rows: MenuRow[] = [];
  for (const plane of desk?.planes ?? []) {
    const {vin,home,state} = plane;
    const busy = state==='deployed', recover = state==='recoverable';
    rows.push({
      name: busy ? 'Skylark in flight' : recover ? 'Recover Skylark' : 'Fly your Skylark',
      sub: home+' · '+vin.slice(0,8).toUpperCase()+' · '+state,
      price: recover ? 'Free' : undefined, disabled: busy,
      onClick: () => send({op:recover ? 'recover' : 'deploy', t:'hangar', vin}),
    });
  }
  rows.push({name:'Practice flight', sub:'Borrow a trainer for five minutes', price:'Free',
    onClick: () => { pane.close(); practice(); }});
  for (const op of desk?.flights ?? []) {
    rows.push({name:op==='charter' ? 'Coastal charter' : 'Cargo circuit',
      sub:op==='charter' ? 'One passenger · Company plane' : 'Three crates · Company plane',
      price:'+$'+FLIGHT_PAY[op], onClick:()=>send({t:'flight',op})});
  }
  if (desk?.available && !desk.planes.length) {
    const price = '$'+TRAINER_PRICE.toLocaleString('en-US');
    const affordable = you.cash+you.bank>=TRAINER_PRICE;
    rows.push({name:'Buy Skylark Trainer',sub:'Includes hangar storage in this world',price,affordable,disabled:!affordable,
      onClick: () => pane.ask('Buy a Skylark for '+price+' using cash first, then your bank balance?', 'Buy plane',
        () => send({t:'hangar',op:'buy'}))});
  }
  return {title:'Flight school & hangars',subtitle:'Five-minute slots. Land and stop to finish a job or store your plane.',rows};
}
