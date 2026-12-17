import { formatGameTime } from '../../shared/gameTime';
import { cargo, DEPART, duty, freight, jobs, RETURN, vessel, wages, yards,
  type CrewCommand, type Passage, type ShipView } from '../../shared/voyage';
import type { MenuContent, MenuModal, MenuRow } from './menuModal';

export class ShipPanel {
  private view?: ShipView;
  private active = false;

  constructor(private pane: MenuModal, private send: (m: Passage | CrewCommand) => void, private clock: () => number) {}

  receive(view: ShipView) {
    this.view = view;
    if (this.active) this.pane.refresh();
  }

  open() {
    if (!this.view) return;
    this.pane.open(() => this.menu(this.view!));
    this.active = true;
    this.pane.onClose = () => { this.active = false; };
  }

  private menu({call, aboard, seats, taken, shift}: ShipView): MenuContent {
    const minute = this.clock() % 60, boarding = minute < DEPART;
    const time = (m: number) => formatGameTime(call * 60 + m);
    const rows: MenuRow[] = [];
    const title = vessel(call);
    const subtitle = 'Voyage ' + call + ' · ' + time(DEPART) + ' – ' + time(RETURN) + ' · ' + seats + '/5 booked';
    const info = (name: string, sub = '') => rows.push({ name, sub });
    if (boarding) {
      if (!aboard) rows.push({ name: 'Board as passenger', fixed: seats < 5 ? 'Free' : 'Full', disabled: seats >= 5,
        sub: 'Board first to take a shift, or just enjoy the crossing.',
        onClick: () => this.send({t:'voyage', id:call, op:'board'}) });
      else info('Ticket confirmed', 'Close this menu to watch the sailing. Press E to reopen it.');
    } else if (!aboard) info('Boarding closed', vessel(call + 1) + ' boards at ' + time(60) + '.');

    if (shift) {
      const { call: trip, slot, step, returned } = shift;
      const box = cargo(trip, slot), freightJob = freight(trip);
      const act = (choice: number) => () => this.send({ t:'ship', op:'work', call:trip, step, choice });
      rows.push({ name: jobs(trip)[slot] + ' · Voyage ' + trip, group:'Your shift', fixed:'$' + wages(trip,slot),
        sub: freightJob ? box.tag + ' · ' + box.kg + ' kg · ' + box.goods + ' → ' + yards[box.yard]
          : step + '/2 requests filled · Finish both before docking.' });
      if (returned && aboard) info('Settle this shift on the pier.');
      else if (returned && !freightJob) rows.push({name:'Collect wages', onClick:act(0)});
      else if (!returned && boarding) info('Work starts at ' + time(DEPART) + '.');
      else if (!returned && step === (freightJob ? 1 : 2))
        info(freightJob ? 'Seal verified' : 'Service complete', 'Return to the pier at ' + time(RETURN) + (freightJob ? ' to unload.' : ' to collect wages.'));
      else if (!freightJob && step === 1 && minute < 35) info('Next request at ' + time(35) + '.');
      else {
        const task = duty(shift);
        info(task.title);
        task.options.forEach((name,i) => rows.push({name, onClick:act(i)}));
      }
    } else if (boarding || freight(call)) {
      jobs(call).forEach((name, slot) => {
        const box = cargo(call,slot), full = taken.includes(slot);
        rows.push({ group: slot ? undefined : freight(call) ? 'Container manifest' : 'Cruise shifts',
          name: (freight(call) && boarding && aboard && !full ? 'Load ' : '') + name,
          sub: freight(call) ? box.tag + ' · ' + box.goods + ' · ' + box.kg + ' kg → ' + yards[box.yard]
            : 'Fill two requests at sea and collect wages at the pier.',
          fixed: full ? (freight(call) ? 'Loaded' : 'Taken') : boarding ? '$' + wages(call,slot) : 'Empty',
          disabled: !boarding || !aboard || full,
          onClick: () => this.send({ t:'ship', op:'sign', call, slot }) });
      });
    } else if (aboard) info('Enjoy the cruise', 'Return to the north shore at ' + time(RETURN) + '.');

    if (!shift && aboard && boarding) info('Passenger ticket', 'Taking a job is optional. Close to travel as a passenger.');
    if (boarding && aboard) rows.push({name:'Cancel boarding', gap:true, sub:'Leave the ship and release this sailing’s shift.',
      onClick:()=>this.send({ t:'voyage', id:call, op:'cancel' })});
    return { title, subtitle, rows };
  }
}
