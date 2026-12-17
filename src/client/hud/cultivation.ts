import { bid, cost, COST, plots, TOOLS, unloading, WORK_MINUTES, type Task, type FieldCommand, type FieldView, type Plot } from '../../shared/cultivation';
import type { City } from '../../shared/world/cityTypes';
import { showFields } from '../render/farmCrops';
import type { MenuContent, MenuModal, MenuRow } from './menuModal';

type Point = { x: number; y: number };
export class FieldPanel {
  private fields: FieldView[] = [];
  private opened = false;
  constructor(private pane: MenuModal, private send: (msg: FieldCommand) => void, private mark: (p: Point) => void, private day: () => number) {}

  receive(city: City, fields: FieldView[]) {
    this.fields = fields;
    showFields(city, fields);
    if (this.opened) {
      if (this.driver && !fields.some(f => f.machine?.vid === this.driver?.vid)) this.pane.close();
      else this.pane.refresh();
    }
  }

  private driver?: { vid: number; plot: Plot; buyer?: Plot };

  driverPrompt(city: City, own: Point & { vid: number }) {
    this.driver = undefined;
    if (!own.vid) return;
    const f = this.fields.find(v => v.machine?.vid === own.vid);
    if (!f?.machine) return;
    const plot = plots(city).find(p => p.id === f.id)!;
    const buyer = unloading(city, own.x, own.y);
    this.driver = { vid: own.vid, plot, buyer };
    if (f.machine.hauling) return buyer ? 'Unload wheat · $' + bid(buyer, this.day(), true) + '/bu' : 'Grain truck · Find a buyer';
    if (!f.job) return 'Pass complete · Return equipment';
    if (f.machine.detached) return 'Reattach ' + TOOLS[f.job.task];
    return TOOLS[f.job.task] + ' · Drive straight · ' + f.job.progress + '%';
  }

  openDriver(city: City) {
    if (!this.driver) return false;
    this.open(city, { plot: this.driver.plot, buyer: false });
    return true;
  }

  open(city: City, site: { plot: Plot; buyer: boolean }) {
    this.pane.open(() => this.menu(city, site.plot, site.buyer));
    this.opened = true;
    this.pane.onClose = () => { this.opened = false; };
  }

  private menu(city: City, plot: Plot, buyer: boolean): MenuContent {
    const current = () => this.fields.find(v => v.id === plot.id);
    const f = current();
    const mine = this.fields.find(v => v.mine);
    const home = plots(city).find(p => p.id === mine?.id);
    const title = buyer ? 'Grain buyer' : 'Wheat field';
    const rows: MenuRow[] = [];
    const day = this.day();
    const act = (op: FieldCommand['op'], task?: Task, buyer?: Plot) => () => {
      if (['drive', 'resume', 'load', 'toggle', 'return', 'deliver'].includes(op)) this.pane.close();
      this.send({ t: 'field', id: plot.id, version: f?.version ?? 0, op, task,
        buyer: buyer?.id, price: buyer && bid(buyer, day, op === 'deliver') });
    };
    const guide = (name: string, p: Point) => rows.push({ name, onClick: () => { this.pane.close(); this.mark(p); } });
    const bushels = f?.mine ? f.bushels : plot.bushels;
    const price = bid(plot, this.day(), false), value = bushels * price;
    const job = f?.job;
    if (f?.machine) {
      const yard = this.driver?.buyer;
      if (f.machine.hauling) {
        if (yard) rows.push({ name: 'Unload and sell · $' + bid(yard, this.day(), true) * bushels,
          sub: 'Stop within 8 m of the grain buyer', onClick: act('deliver', undefined, yard) });
        const yards = plots(city).slice().sort((a, b) => bid(b, this.day(), true) - bid(a, this.day(), true));
        for (const p of new Set([plot, ...yards.slice(0, 3)])) {
          guide((p === plot ? 'Home' : 'Farm ' + p.lot) + ' · $' + bid(p, this.day(), true) + '/bu · Mark buyer', p.buyer);
        }
      } else if (job && job.task !== 'harvest') {
        rows.push({ name: (f.machine.detached ? 'Reattach ' : 'Detach ') + TOOLS[job.task],
          sub: 'Stop first. Detached tools do no work.', onClick: act('toggle') });
      }
      rows.push({ name: 'Return equipment and step out', sub: f.machine.hauling ? 'Unsold grain stays at the field' :
        job ? 'Resume at the field without paying again' : 'Pass complete', onClick: act('return') });
      return { title: f.machine.hauling ? 'Grain truck' : 'Field equipment',
        subtitle: f.machine.hauling ? bushels + ' bushels · Bids change daily' : 'Stop before changing equipment', rows };
    }
    if (job && f.mine && !buyer) {
      if (job.remaining !== undefined) rows.push({ name: 'Farmhand at work', sub: 'Reserved until the pass is complete',
        ticking: () => (current()?.job?.remaining ?? 0) + ' min' });
      else rows.push({ name: 'Resume ' + TOOLS[job.task], sub: job.progress + '% complete · Already paid', onClick: act('resume') });
      return { title, subtitle: TOOLS[job.task] + ' pass', rows };
    }
    let subtitle = bushels + ' bushels at $' + price + ' each · $' + value;
    if (home && home !== plot) {
      subtitle = 'Finish your current crop first';
      if (mine?.stage === 'harvested') guide('Mark your grain buyer', home.buyer);
      else guide('Mark your wheat field', home.center);
    } else if (f && !f.mine && f.stage !== 'idle') {
      subtitle = 'Another farmer is working this field';
      rows.push({ name: 'Find another W on the map' });
    } else if (f?.stage === 'harvested') {
      if (buyer) rows.push({ name: 'Sell wheat · $' + value, sub: 'Finish this lease and release the field', onClick: act('sell', undefined, plot) });
      else {
        rows.push({ name: 'Load grain truck', sub: 'Drive to any G for a delivery premium of $2 per bushel', onClick: act('load') });
        guide('Mark grain buyer · $' + value, plot.buyer);
      }
    } else if (buyer) {
      subtitle = 'Buying local wheat for $' + price + ' per bushel';
      guide('Mark the matching field', plot.center);
    } else if (!f || f.stage === 'idle') {
      rows.push({ name: 'Lease and plow · $' + COST.plow, sub: 'One crop · Seed costs $' + COST.sow + ' extra', onClick: act('plow') });
    } else if (f.stage === 'plowed') {
      rows.push({ name: 'Sow wheat · $' + COST.sow, sub: 'Grows fastest in summer and slowest in winter', onClick: act('sow') });
    } else if (f.stage === 'ready') {
      rows.push({ name: 'Harvest ' + bushels + ' bushels', sub: 'Sell at this farm’s grain bin', onClick: act('harvest') });
    } else {
      rows.push({ name: f.stage === 'treated' ? 'Treated wheat' : 'Growing wheat',
        ticking: () => Math.floor((current() ?? f).growth * 100) + '%',
        tickingSub: () => {
          const { minutes } = current() ?? f;
          return Math.floor(minutes / 60) + ' h ' + minutes % 60 + ' min of game time until harvest';
        } });
      if (f.stage === 'sown') rows.push({ name: 'Treat crop · $' + COST.treat, sub: 'Increase yield by about 25%', onClick: act('treat') });
    }
    if (!buyer && (!home || home === plot) && (!f || f.mine || f.stage === 'idle')) {
      const task = !f || f.stage === 'idle' ? 'plow' : f.stage === 'plowed' ? 'sow' :
        f.stage === 'sown' ? 'treat' : f.stage === 'ready' ? 'harvest' : undefined;
      if (task) {
        rows.push({ name: 'Drive ' + TOOLS[task] + (task === 'harvest' ? '' : ' · $' + cost(task, 'drive')),
          sub: 'Drive straight down the strip, then stop and return equipment', onClick: act('drive', task) });
        if (task !== 'treat' || f!.minutes > WORK_MINUTES) rows.push({
          name: 'Hire a farmhand · $' + cost(task, 'hire'), sub: TOOLS[task] + ' pass · ' + WORK_MINUTES + ' game minutes including time away',
          onClick: act('hire', task) });
      }
    }
    return { title, subtitle, rows };
  }
}
