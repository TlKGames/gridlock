// Swiftbox checkout. Send identifiers for the item, home and optional counter. The room resolves the step and the price.
import { deliveryProduct, orderShop, type OrderCounter } from '../../shared/delivery';
import { HOME_HANDOFF_SECONDS, type C2S, type S2C } from '../../shared/protocol';
import type { NavCmd } from '../game/input';

export type OrderSend = Extract<C2S, { t: 'order' | 'orderHomes' }>;
type Status = Extract<S2C, { t: 'orderOut' }>;
type Address = { id?: string; label: string };
const instructions = `Meet the robot outside on foot within ${HOME_HANDOFF_SECONDS} seconds of arrival.`;
type Product = { id: string; name: string; total: number };

export { orderShop };

export class OrdersApp {
  private sel = 0;
  private actions: (() => void)[] = [];
  private product?: Product;
  homes?: { id: string; label: string }[];
  pending = false;
  private address?: Address;
  status?: Status;

  constructor(private send: (m: OrderSend) => void) {}

  receive(m: Extract<S2C, { t: 'orderOut' | 'orderHomes' | 'orderError' }>) {
    if (m.t === 'orderHomes') { this.homes = m.homes; return; }
    this.pending = false;
    if (m.t === 'orderOut') {
      this.status = m.robot ? m : undefined;
      this.reset();
    }
  }

  requestHomes() {
    this.homes = undefined;
    this.send({ t: 'orderHomes' });
  }

  place(item: string, home?: string, counter?: OrderCounter) {
    if (this.pending || this.status) return;
    this.pending = true;
    this.send({ t: 'order', item, home, ...(counter ? { counter } : {}) });
  }

  reset() { this.sel = 0; this.product = this.address = undefined; }
  tick() { return false; }

  nav(c: NavCmd): boolean {
    if (c === 'back') {
      if (!this.product) return false;
      if (this.address) { this.address = undefined; this.sel = 0; }
      else this.reset();
    } else if (c === 'ok') this.actions[this.sel]?.();
    else if (this.actions.length && ['up','down','left','right'].includes(c)) {
      const n = this.actions.length;
      this.sel = (this.sel + n + (c === 'up' || c === 'left' ? -1 : 1)) % n;
    }
    return true;
  }

  draw(box: HTMLElement, redraw: () => void): void {
    const shop = orderShop();
    if (!shop) return;
    this.actions = [];
    box.replaceChildren();
    const line = (text: string, className = 'ph-empty') => {
      const el = document.createElement('div');
      el.className = className;
      el.textContent = text;
      box.append(el);
    };
    const row = (label: string, action: () => void, price?: number) => {
      const i = this.actions.push(action) - 1;
      const el = document.createElement('button');
      el.className = 'ph-row' + (i === this.sel ? ' on' : '');
      el.tabIndex = -1;
      const span = document.createElement('span');
      span.textContent = label;
      span.style.whiteSpace = 'normal';
      el.append(span);
      if (price !== undefined) el.append(Object.assign(document.createElement('em'), { textContent: '$' + price }));
      el.onclick = () => { if (el.isConnected) { action(); redraw(); box.scrollTop = 0; } };
      box.append(el);
    };
    const product = this.product, address = this.address, status = this.status;
    line(shop.app, 'ph-title');
    if (this.pending) { line('Checking order…'); return; }
    if (status) {
      line(status.waiting ? status.robot + ' is waiting outside' : 'On its way with ' + status.robot);
      line(status.destination ?? 'Find me');
      if (status.destination) line(instructions);
      return;
    }
    if (!product) {
      line('Prices include $' + shop.fee + ' delivery');
      for (const id of shop.items) {
        const product = deliveryProduct(id, undefined, shop);
        if (!product) continue;
        row(product.name, () => {
          this.product = product;
          this.sel = 0;
          this.requestHomes();
        }, product.total);
      }
      return;
    }
    line(product.name + ' · $' + product.total + ' including $' + shop.fee + ' delivery');
    if (!address) {
      const choose = (a: Address) => { this.address = a; this.sel = 0; };
      row('Find me', () => choose({ label: 'Find me' }));
      if (!this.homes?.length) line(this.homes ? 'Buy or rent a home to add a doorstep.' : 'Checking homes…');
      for (const a of this.homes ?? []) row(a.label, () => choose(a));
    } else {
      line(address.label);
      line(address.id ? instructions + ' Miss it and you get a full refund.' : 'The robot will follow you. Meet it on foot.');
      row('Place order', () => {
        this.place(product.id, address.id);
        this.reset();
      }, product.total);
    }
    row('Back', () => this.nav('back'));
  }
}
