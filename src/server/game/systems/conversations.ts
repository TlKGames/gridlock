import { dateOf, formatDate } from '../../../shared/calendar';
import { TOPICS, type Encounter, type SocialRequest, type Topic } from '../../../shared/conversations';
import { formatGameTime, formatGameTimeRange } from '../../../shared/gameTime';
import { CHATTER, RULES, DISTRICTS, SERVICES } from '../../../shared/packs';
import { Mode, type S2C } from '../../../shared/protocol';
import { groundOf } from '../../../shared/world/levels';
import { canWork, openJobSlots, type Census, type Resident } from '../census';
import type { Ped, Player } from '../entities';
import { feelingWords, remember } from '../feelings';
import { firmOf } from '../firms';
import { relatives } from '../kinship';
import { acceptOffer, professionOf, residentTitle } from '../professions';
import type { ResidentPool } from '../residentPool';
import { setTravelTimes } from '../transit';
import type { World } from '../world';
import { wellbeing } from '../residentHealth';
import { TALK_REACH } from './faceTalk';
import { cardOf, moodOf } from './meet';

const PAGE = 20;
const mood = (r: Resident, pl: Player) => r.moved ? 'Moved away' : r.deceased ? 'Deceased' : feelingWords(r, pl.ownerKey) ?? 'Knows you';
const location = (o: Ped) => groundOf(o.body.x, o.body.y);


function work(c: Census, r: Resident): string {
  const job = r.job;
  if (!job) return residentTitle(r) ?? 'No job right now.';
  return [residentTitle(r), firmOf(c, r)?.name ?? 'Lot ' + job.lot, formatGameTimeRange(job.start, job.start + job.duration)].filter(Boolean).join(' · ');
}

function answer(w: World, c: Census, o: Ped, topic: Topic): string {
  const r = o.resident, lines = CHATTER.topics!;
  const p = location(o);
  const range = (x: number, y: number) => (x - p.x) ** 2 + (y - p.y) ** 2;
  let detail: string;
  switch (topic) {
    case 'Work': detail = o.outside ? "I'm from " + o.outside.origin + '. I come in ' +
      (o.outside.mode ? 'by ' + o.outside.mode + ' via ' + o.outside.gateway : 'through ' + o.outside.entry) +
      '. ' + work(c, o.outside) : r ? work(c, r) : "I'm just passing through."; break;
    case 'Family': {
      const kin = r && relatives(c, r).filter(k => !k.r.deceased && k.r.identity).slice(0, 3);
      detail = kin?.length ? kin.map(k => 'My ' + k.as + ' is ' + k.r.identity!.name + '.').join(' ') : "It's just me around here.";
      break;
    }
    case 'Lately': detail = r?.history?.at(-1) ?? (r?.arrived ? 'I moved here on ' + r.arrived + '.' : 'Things have been pretty quiet.'); break;
    case 'Nearby': {
      let best = Infinity;
      detail = 'the city map';
      for (const s of w.city.services) {
        const d = range(s.x, s.y);
        if (d < best) { best = d; detail = (s.name ?? SERVICES[s.spec].name) + ' on lot ' + s.lot; }
      }
      break;
    }
    case 'Neighbors': {
      let best = Infinity;
      detail = "I don't know anyone nearby.";
      for (const h of c.households) {
        if (h.gone || h.emptySince !== undefined || !h.surname || h.id === r?.household || h.sale || h.let || h.owner || h.tenant) continue;
        const b = w.city.lots[h.lot].rect;
        const d = range((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
        if (d < best) { best = d; detail = 'The ' + h.surname + ' household lives on lot ' + h.lot + '.'; }
      }
      break;
    }
    case 'Job leads': {
      const slots = new Set(openJobSlots(c));
      let best = Infinity;
      detail = "I haven't heard of any openings.";
      for (const f of c.firms ?? []) if (slots.has(f.lot)) {
        const b = w.city.lots[f.lot].rect, d = range((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
        if (d < best) { best = d; detail = f.name + ' has openings on lot ' + f.lot + '.'; }
      }
      break;
    }
    case 'Rumors': detail = w.rng.pick(lines.rumors); break;
  }
  return lines[topic].replace('{detail}', () => detail);
}

interface Session { familiar: boolean; person: Ped; entry: Encounter; until: number; next: number; offers: [number, string][] }

/** A book belongs to a player in this city. A live conversation also requires proximity. */
export class Conversations {
  private sessions = new WeakMap<Player, Session>();
  private nextRead = new WeakMap<Player, number>();
  private nextCall = new WeakMap<Player, number>();
  private visitors = new WeakMap<Ped, WeakMap<Player, number>>();

  constructor(private w: World, private c: Census, private pool?: ResidentPool) {}

  begin(pl: Player, o: Ped, says: string, available: boolean): void {
    if (!CHATTER.topics) return;
    this.sessions.delete(pl);
    const book = pl.journal ??= [], r = o.resident;
    // Temporary actors have no persistent census identity. Never recycle a ped ID after reload.
    let id = r?.id ?? o.outside?.id ?? this.visitors.get(o)?.get(pl);
    if (id === undefined) {
      id = book.reduce((n, e) => Math.min(n, e.id - 1), -1);
      const ids = this.visitors.get(o) ?? new WeakMap<Player, number>();
      ids.set(pl, id);
      this.visitors.set(o, ids);
    }
    const i = book.findIndex(e => e.id === id || this.c.settledOutside?.[e.id] === id);
    const previous = i < 0 ? undefined : book.splice(i, 1)[0];
    const w = this.w, pos = location(o), date = dateOf(w.calendarDay, w.gameMinutes, w.calendar);
    const [name, title, feeling] = cardOf(w, o, pl.ownerKey);
    const entry: Encounter = { ...previous, id, name, feeling,
      where: (w.city.geography?.districts ?? DISTRICTS)[w.map.districtAt(pos.x, pos.y)]?.name ?? 'In town',
      when: formatDate(date, w.calendar) + ' ' + date.year + ' · ' + formatGameTime(w.gameMinutes),
      notes: { ...previous?.notes, Greeting: says || title || 'Met in person' } };
    book.unshift(entry);
    if (!available) return;
    const offers: [number, string][] = [];
    if (CHATTER.topics.hiring && r && canWork(r) && !r.side && this.pool) {
      const owned = this.c.firms?.filter(f => f.player === pl.ownerKey);
      if (owned?.length) {
        const open = new Set(openJobSlots(this.c));
        for (const f of owned) if (open.has(f.lot)) offers.push([f.id, f.name]);
      }
    }
    const familiar = !!(RULES.residentHealth && previous && r && !r.deceased && (r.age ?? 30) >= 18);
    this.sessions.set(pl, { familiar, person: o, entry, until: w.time + 9, next: w.time, offers });
    pl.send({ t: 'topics', ped: o.id, name, firms: offers, ...(familiar ? { wellbeing: true as const } : {}) } satisfies S2C);
    this.share(pl, o, name, says);
  }

  private share(pl: Player, o: Ped, name: string, says: string): void {
    if (!says) return;
    for (const other of this.w.players.values()) {
      const p = this.w.peds.get(other.pid);
      if (!p || other === pl || p.dead) continue;
      const at = this.w.pedPos(p);
      if (Math.hypot(at.x - o.body.x, at.y - o.body.y) <= 12)
        other.send({ t: 'overheard', ped: o.id, name, says } satisfies S2C);
    }
  }

  handle(pl: Player, msg: SocialRequest): boolean {
    if (!CHATTER.topics) return false;
    const w = this.w, book = pl.journal ?? [];
    if (msg.t === 'journal') {
      if (!Number.isSafeInteger(msg.page) || msg.page < 0 || msg.page * PAGE > book.length || (this.nextRead.get(pl) ?? 0) > w.time) return false;
      this.nextRead.set(pl, w.time + 0.1);
      const start = msg.page * PAGE, entries = book.slice(start, start + PAGE);
      const contacts: [number, string][] = [];
      for (const e of book) if (e.contact) contacts.push([e.id, e.name]);
      if (entries.length) {
        const ids = new Map(entries.map(e => [e.id, e]));
        for (const r of this.c.residents) {
          const e = ids.get(r.id);
          if (e) e.feeling = mood(r, pl);
        }
      }
      pl.send({ t: 'journal', page: msg.page, entries, more: start + PAGE < book.length, contacts } satisfies S2C);
      return false;
    }
    if (msg.t === 'reach') {
      if ((this.nextCall.get(pl) ?? 0) > w.time || (msg.via !== 'call' && msg.via !== 'text')) return false;
      this.nextCall.set(pl, w.time + 1);
      const entry = book.find(e => e.contact && e.id === msg.id);
      if (!entry) return false;
      const r = this.c.residents.find(r => r.id === entry.id);
      const says = !r || r.deceased ? 'This number is no longer in service.' : work(this.c, r);
      if (msg.via === 'text') pl.send({ t: 'text', from: entry.name, body: says } satisfies S2C);
      else pl.send({ t: 'callback', name: entry.name, says } satisfies S2C);
      return false;
    }
    const live = this.sessions.get(pl), p = w.peds.get(pl.pid), o = w.peds.get(msg.ped);
    if (!live || !o || live.person !== o || w.time >= live.until || !p || p.dead || p.vehicle ||
        pl.mode !== Mode.Foot || pl.wanted || p.aimHeld || o.dead || o.vehicle || o.player || o.down || !o.ai ||
        !(o.ai.task === 'chat' && o.ai.target === p.id || o.ai.heed?.id === p.id && o.ai.heed.until > w.time) ||
        Math.hypot(p.body.x - o.body.x, p.body.y - o.body.y) > TALK_REACH) return false;
    if (msg.topic === 'Offer') {
      if (!live.offers.some(([id]) => id === msg.firm)) return false;
    } else if (w.time < live.next) return false;
    else if (msg.topic === 'Wellbeing') {
      if (!live.familiar || o.resident?.id !== live.entry.id) return false;
    } else if (!TOPICS.includes(msg.topic)) return false;
    live.next = w.time + 0.3;
    live.until = w.time + 9;
    if (o.ai.post && o.ai.heed) o.ai.heed.until = live.until;
    else { o.ai.t = 0; o.ai.tx = 9; }
    // Never broadcast or write a personal answer to the encounter journal.
    if (msg.topic === 'Wellbeing') {
      const willing = ['known', 'likes', 'friendly', 'saved'].includes(moodOf(o, pl.ownerKey));
      const says = willing && o.resident && !o.resident.deceased ? wellbeing(o.resident, w.gameDay)
        : "I'd rather keep that to myself.";
      pl.send({ t: 'meet', ped: o.id, card: cardOf(w, o, pl.ownerKey), says } satisfies S2C);
      return true;
    }
    const entry = live.entry;
    const says = msg.topic === 'Offer' ? this.hire(pl, live, msg.firm) : answer(w, this.c, o, msg.topic);
    if (msg.topic === 'Offer') this.sessions.delete(pl);
    entry.notes[msg.topic] = says;
    pl.send({ t: 'meet', ped: o.id, card: cardOf(w, o, pl.ownerKey), says } satisfies S2C);
    this.share(pl, o, entry.name, says);
    return true;
  }

  private hire(pl: Player, live: Session, firm?: number): string {
    const r = live.person.resident, f = this.c.firms?.find(f => f.id === firm);
    if (!this.pool || !r || !canWork(r) || r.side || !f || f.player !== pl.ownerKey ||
        !openJobSlots(this.c).includes(f.lot)) return "That job isn't available.";
    if (['hates', 'killer', 'wary'].includes(moodOf(live.person, pl.ownerKey))) return "I'd rather work for someone else.";
    acceptOffer(this.w.rng, this.w.city, r, f.lot);
    r.job!.firm = f.id;
    setTravelTimes(this.w.city, this.c, [r]);
    this.pool.refresh(r);
    const h = this.c.households[r.household - 1];
    h.means = Math.max(h.means ?? 0, professionOf(r)?.means ?? 0);
    delete h.joblessSince;
    remember(r, 'started work at ' + f.name, this.w.gameDay);
    live.entry.contact = true;
    return "I'll take the job at " + f.name + '. You have my number.';
  }
}
