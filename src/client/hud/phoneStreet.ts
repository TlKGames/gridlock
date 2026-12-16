import { distanceText } from '../game/units';
import type { NavCmd } from '../game/input';
import { currentRace, localLoops, myId, streetRequest } from './raceRows';

export class StreetApp {
  private sel = 0;
  private declined = -1;
  reset() { this.sel = 0; }

  private content() {
    const race = currentRace(), loops = localLoops();
    const actions: [string, string][] = [];
    let info = 'Wait for the current race to clear.';
    if (loops.length && !race) {
      info = 'Choose a route to invite everyone. Drive alone. 2–4 cars, one lap, $' + loops[0].prize + ' to win.';
      for (const loop of loops) actions.push([loop.name + ' · ' + distanceText(loop.length), 'start:' + loop.id]);
    } else if (race?.street && race.phase === 'open') {
      const entered = race.cars.some(c => c.pid === myId());
      info = race.host + ' · ' + race.cars.length + ' entered · ' + Math.ceil(race.t) + ' s';
      if (entered) {
        info += ' · Stay alone in this car. You’ll move to the grid.';
        actions.push([race.street.hostId === myId() ? 'Cancel race' : 'Withdraw', 'decline:' + race.id]);
      } else {
        info += ' · Enter alone in your car to move to the grid.';
        actions.push(['Accept invitation', 'join:' + race.id]);
        if (this.declined !== race.id) actions.push(['Decline', 'decline:' + race.id]);
        else info += ' · Declined';
      }
    }
    return { info, actions };
  }

  private choose(id: string) {
    if (id.startsWith('decline:')) this.declined = Number(id.split(':')[1]);
    this.sel = 0;
    streetRequest(id);
  }

  nav(c: NavCmd): boolean {
    if (c === 'back') return false;
    const { actions } = this.content();
    if (c === 'ok' && actions[this.sel]) this.choose(actions[this.sel][1]);
    else if (actions.length && ['up', 'down', 'right', 'left'].includes(c)) {
      const delta = c === 'up' || c === 'left' ? -1 : 1;
      this.sel = (this.sel + delta + actions.length) % actions.length;
    }
    return true;
  }

  draw(box: HTMLElement, redraw: () => void) {
    const { info, actions } = this.content();
    if (!actions[this.sel]) this.sel = 0;
    box.innerHTML = '<div class="ph-title"></div><div class="ph-empty"></div>';
    box.children[0].textContent = currentRace()?.street?.name ?? 'Street races';
    box.children[1].textContent = info;
    actions.forEach(([label, id], i) => {
      const button = document.createElement('button');
      button.className = 'ph-row' + (this.sel === i ? ' on' : '');
      button.textContent = label;
      button.tabIndex = -1;
      button.onclick = () => { this.choose(id); redraw(); };
      box.appendChild(button);
    });
  }
}
