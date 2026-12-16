// The counter keeps its regular take-away rows. Delivery shares the phone's live order state.
import { deliveryProduct, orderShop } from '../../shared/delivery';
import { PROPERTIES, RULES, SERVICES } from '../../shared/packs';
import { HOME_HANDOFF_SECONDS, Mode, type YouState } from '../../shared/protocol';
import { counterClosed } from '../../shared/shopHours';
import type { Place } from '../../shared/world/cityTypes';
import type { MenuContent, MenuModal } from './menuModal';
import type { OrdersApp } from './phoneOrders';

export class CounterOrders {
  private item?: string;
  constructor(private orders: OrdersApp, private place: Place, private property: boolean, private menu: MenuModal) {}

  render(content: MenuContent, you: YouState, minute: number): MenuContent {
    const { orders, place, property } = this;
    const shop = orderShop();
    const spec = (property ? PROPERTIES : SERVICES)[place.spec];
    if (!shop || !RULES.cellPhone || !spec?.counterHours || you.mode !== Mode.Foot || counterClosed(spec.counterHours, minute)) {
      this.item = undefined;
      return content;
    }
    const tag = property ? 'property:' + spec.id : 'verb:' + place.verb;
    const products = shop.items.flatMap(id => deliveryProduct(id, tag, shop) ?? []);
    if (!products.length) return content;
    const group = shop.app + ' · Home delivery';
    if (orders.status || orders.pending) {
      this.item = undefined;
      const status = orders.status;
      content.rows.push({ group, name: status ? status.robot + (status.waiting ? ' is waiting outside' : ' is on the way') : 'Checking order…',
        sub: status ? status.destination ?? 'Find me' : undefined, disabled: true });
      return content;
    }
    const selected = products.find(p => p.id === this.item);
    if (!selected) {
      for (const product of products) {
        content.rows.push({ group, name: 'Deliver ' + product.name, sub: 'Includes $' + product.fee + ' delivery',
          price: '$' + product.total, affordable: you.cash + you.bank >= product.total,
          onClick: () => { this.item = product.id; orders.requestHomes(); } });
      }
      return content;
    }
    const back = () => { this.item = undefined; this.menu.refresh(); };
    const sheet: MenuContent = { title: shop.app + ' · ' + selected.name, closeText: 'Back', back,
      subtitle: '$' + selected.price + ' + $' + selected.fee + ' delivery · $' + selected.total + ' total', rows: [] };
    if (!orders.homes?.length) {
      sheet.rows.push({ name: orders.homes ? 'Buy or rent a home for doorstep delivery.' : 'Checking homes…',
        sub: orders.homes ? 'Take it with you or use Find me on your phone.' : undefined, disabled: true });
    }
    for (const home of orders.homes ?? []) {
      sheet.rows.push({ name: home.label, group: 'Choose a destination', sub: 'Meet the robot outside within ' + HOME_HANDOFF_SECONDS + 's of arrival.',
        onClick: () => this.menu.ask(`Deliver ${selected.name} to ${home.label} for $${selected.total} including the $${selected.fee} fee?`,
          'Place order', () => {
            this.item = undefined;
            orders.place(selected.id, home.id, { property, place: place.id });
          }) });
    }
    return sheet;
  }
}
