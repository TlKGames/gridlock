import type { C2S, S2C } from '../../shared/protocol';
import { NOTE_LIMIT, type Entry, type Peer, type OMePage } from '../../shared/ome';
import type { NavCmd } from '../game/input';
import './phoneOMe.css';

type Command = Extract<C2S, { t: 'ome' | 'pay' }>;
type Screen = 'home' | 'people' | 'compose' | 'review' | 'requests' | 'history' | 'decision' | 'status';
const money = (n: number) => '$' + n.toLocaleString('en-US');
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, '0')).join('');
const who = (p: Peer) => p.name + ' · ' + p.id.slice(-6);
const date = (t: number) => new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export class OMeApp {
  private screen: Screen = 'home';
  private sel = 0;
  private actions: (() => void)[] = [];
  private asking = false;
  private people?: Peer[];
  private peer!: Peer;
  private amount = '';
  private note = '';
  private page?: OMePage;
  private pages: (number | undefined)[] = [];
  private selected!: Entry;
  private message = '';
  private retry?: Command;
  private lastBank = -1;
  constructor(private send: (m: Command) => void, private bank: () => number) {}

  private go(screen: Screen) { this.screen = screen; this.sel = 0; this.message = ''; }
  reset() {
    if (this.retry) return;
    this.go('home');
  }
  tick() { return this.screen === 'home' && this.lastBank !== this.bank(); }

  private list(op: 'requests' | 'history', before?: number, previous = false) {
    if (this.screen !== op) this.pages = [];
    if (!previous) this.pages.push(before);
    this.go(op);
    this.page = undefined;
    this.send({ t: 'ome', op, before });
  }

  receive(m: Extract<S2C, { t: 'ome' | 'payment' }>) {
    if (m.t === 'payment') {
      const r = this.retry;
      if (!r || m.request !== (r.t === 'pay' ? r.request : r.op === 'accept' ? 'ask_' + r.id : '')) return;
      this.go('status');
      this.message = m.status === 'paid' ? 'Sent ' + money(m.receipt.amount) + ' · Receipt ' + m.receipt.id.slice(0, 8) : m.reason;
      if (m.status !== 'pending') this.retry = undefined;
    } else if (m.op === 'result') {
      this.go('status'); this.message = m.text; this.retry = undefined;
    } else if (m.op === this.screen) {
      if (m.op === 'people') this.people = m.people;
      else this.page = m;
    }
  }

  private submit(cmd: Command) {
    this.retry = cmd;
    this.go('status');
    this.message = 'Waiting for confirmation…';
    this.send(cmd);
  }

  nav(c: NavCmd): boolean {
    if (c === 'back') {
      if (this.screen === 'home' || this.retry) return false;
      if (this.screen === 'decision') this.go('requests');
      else if (this.screen === 'review') this.go('compose');
      else if (this.screen === 'compose') this.go('people');
      else this.go('home');
    } else if (c === 'ok') this.actions[this.sel]?.();
    else if (this.actions.length && ['up','down','left','right'].includes(c)) {
      this.sel = (this.sel + this.actions.length + (c === 'up' || c === 'left' ? -1 : 1)) % this.actions.length;
    }
    return true;
  }

  draw(box: HTMLElement, redraw: () => void) {
    this.actions = [];
    const root = document.createElement('div');
    root.className = 'ome';
    box.replaceChildren(root);
    const line = (text: string, cls = 'ome-copy') => {
      const el = document.createElement('div');
      el.textContent = text; el.className = cls; root.append(el);
      return el;
    };
    const row = (label: string, action: () => void, sub = '', primary = false) => {
      const i = this.actions.push(action) - 1;
      const b = document.createElement('button');
      b.className = 'ph-row' + (this.sel === i ? ' on' : '') + (primary ? ' ome-primary' : '');
      b.textContent = label; b.tabIndex = -1;
      if (sub) { const info = document.createElement('small'); info.textContent = sub; b.append(info); }
      b.onclick = () => { if (!root.isConnected) return; action(); redraw(); box.scrollTop = 0; };
      root.append(b);
    };
    const title = this.screen === 'home' ? 'Money' : this.screen === 'people' ? 'Choose player' :
      this.screen === 'compose' ? this.asking ? 'Request' : 'Send' : this.screen === 'history' ? 'Receipts' :
      this.screen === 'requests' ? 'Requests' : this.screen === 'status' ? 'Activity' : 'Review';
    line('O-Me', 'ome-brand').append(Object.assign(document.createElement('small'), { textContent: title }));
    const choose = (ask: boolean) => {
      this.asking = ask; this.people = undefined; this.go('people'); this.send({ t: 'ome', op: 'people' });
    };
    if (this.screen === 'home') {
      this.lastBank = this.bank();
      line('Available in bank', 'ome-balance').append(Object.assign(document.createElement('strong'), { textContent: money(this.lastBank) }));
      row('↗  Send money', () => choose(false), '', true);
      row('↙  Request money', () => choose(true));
      row('Requests', () => this.list('requests'));
      row('Payment history', () => this.list('history'));
    } else if (this.screen === 'people') {
      if (!this.people?.length) line(this.people ? 'No other players in this room.' : 'Loading players…');
      this.people?.forEach(p => row(p.name, () => {
        this.peer = p; this.amount = ''; this.note = ''; this.go('compose');
      }, 'ID · ' + p.id.slice(-6)));
      row('Refresh players', () => choose(this.asking));
    } else if (this.screen === 'compose') {
      line((this.asking ? 'From ' : 'To ') + who(this.peer));
      const input = (field: 'amount' | 'note', label: string) => {
        const el = document.createElement('input');
        el.placeholder = label; el.setAttribute('aria-label', label); el.autocomplete = 'off';
        el.maxLength = field === 'amount' ? 10 : NOTE_LIMIT;
        if (field === 'amount') el.inputMode = 'numeric';
        el.value = this[field]; el.oninput = () => { this[field] = el.value; };
        root.append(el);
      };
      input('amount', 'Whole dollars');
      input('note', 'Optional note · ' + NOTE_LIMIT + ' max');
      if (this.message) line(this.message);
      row('Review', () => {
        if (!/^[1-9]\d{0,9}$/.test(this.amount) || +this.amount > 1e9) this.message = 'Enter a positive whole dollar amount up to $1 billion.';
        else if (!this.asking && +this.amount > this.bank()) this.message = 'Not enough in the bank.';
        else this.go('review');
      }, '', true);
      const amounts = [10, 25, 50, 100, 500, 1000];
      const next = amounts[(amounts.indexOf(+this.amount) + 1) % amounts.length];
      row('Set amount to ' + money(next), () => { this.amount = String(next); this.message = ''; });
      row('Change player', () => this.go('people'));
    } else if (this.screen === 'review') {
      line((this.asking ? 'Request from ' : 'Send to ') + who(this.peer));
      line(money(+this.amount), 'ome-amount');
      if (this.note) line(this.note);
      row(this.asking ? 'Confirm request' : 'Confirm payment', () => this.submit(this.asking
        ? { t: 'ome', op: 'ask', id: token(), payer: this.peer.id, amount: +this.amount, note: this.note }
        : { t: 'pay', request: token(), recipient: this.peer.id, amount: +this.amount, note: this.note }), '', true);
      row('Edit', () => this.go('compose'));
    } else if (this.screen === 'status') {
      line(this.message);
      if (this.retry) row('Check again', () => this.submit(this.retry!));
      else {
        row('Payment history', () => this.list('history'));
        row('Requests', () => this.list('requests'));
      }
    } else if (this.screen === 'decision') {
      const a = this.selected;
      line('Pay ' + who(a.peer)); line(money(a.amount), 'ome-amount');
      if (a.note) line(a.note);
      row('Approve payment', () => this.submit({ t: 'ome', op: 'accept', id: a.id }), '', true);
      row('Decline', () => this.submit({ t: 'ome', op: 'decline', id: a.id }));
      row('Cancel', () => this.go('requests'));
    } else {
      const op = this.screen;
      if (!this.page?.entries.length) line(this.page ? 'Nothing here yet.' : 'Loading…');
      for (const e of this.page?.entries ?? []) {
        const label = (e.incoming ? 'From ' : 'To ') + who(e.peer);
        const info = money(e.amount) + ' · ' + e.status + ' · ' + date(e.at) + (e.note ? '\n' + e.note : '');
        if (op === 'requests' && e.incoming && e.status === 'pending') {
          row(label, () => { this.selected = e; this.go('decision'); }, info + '\nReview request');
        } else line(label + '\n' + info + (op === 'history' ? '\nReceipt ' + e.id.slice(0, 8) : ''), 'ome-entry');
      }
      if (this.page?.next) row('Older', () => this.list(op, this.page!.next));
      if (this.pages.length > 1) row('Newer', () => { this.pages.pop(); this.list(op, this.pages.at(-1), true); });
      row('Refresh', () => { this.pages = []; this.list(op); });
    }
    if (this.screen !== 'home' && !this.retry) row('Back', () => this.nav('back'));
  }
}
