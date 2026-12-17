import { BUSHEL_PRICE, COST, plots, type FieldCommand, type FieldView, type Plot } from '../../shared/cultivation';
import type { City } from '../../shared/world/cityTypes';
import { showFields } from '../render/farmCrops';
import type { MenuContent, MenuModal, MenuRow } from './menuModal';

type Point = { x: number; y: number };
export class FieldPanel {
  private fields: FieldView[] = [];
  private opened = false;
  constructor(private pane: MenuModal, private send: (msg: FieldCommand) => void, private mark: (p: Point) => void) {}

  receive(city: City, fields: FieldView[]) {
    this.fields = fields;
    showFields(city, fields);
    if (this.opened) this.pane.refresh();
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
    const act = (op: FieldCommand['op']) => () => this.send({ t: 'field', id: plot.id, version: f?.version ?? 0, op });
    const guide = (name: string, p: Point) => rows.push({ name, onClick: () => { this.pane.close(); this.mark(p); } });
    const bushels = f?.mine ? f.bushels : plot.bushels;
    const value = bushels * BUSHEL_PRICE;
    let subtitle = bushels + ' bushels at $' + BUSHEL_PRICE + ' each · $' + value;
    if (home && home !== plot) {
      subtitle = 'Finish your current crop first';
      if (mine?.stage === 'harvested') guide('Mark your grain buyer', home.buyer);
      else guide('Mark your wheat field', home.center);
    } else if (f && !f.mine && f.stage !== 'idle') {
      subtitle = 'Another farmer is working this field';
      rows.push({ name: 'Find another W on the map' });
    } else if (f?.stage === 'harvested') {
      if (buyer) rows.push({ name: 'Sell wheat · $' + value, sub: 'Finish this lease and release the field', onClick: act('sell') });
      else guide('Mark grain buyer · $' + value, plot.buyer);
    } else if (buyer) {
      subtitle = 'Buying local wheat for $' + BUSHEL_PRICE + ' per bushel';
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
    return { title, subtitle, rows };
  }
}
