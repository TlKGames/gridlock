// Missions: payphone offers, kill-frenzy crates, gang respect, per-player job progress.
import { dist } from '../../../shared/math';
import { CALLS, faction, GANG_CALLERS, GANGS, MENTOR_CALLER, MISSIONS, RESPECT, RULES, weaponIndex, YOU } from '../../../shared/packs';
import { type MissionInfo, Mode, PK, type S2C } from '../../../shared/protocol';
import { type Booth, type CrateSpot, gangSpots } from '../../../shared/world/gangSpots';
import { turfOf } from '../../../shared/world/gangTurf';
import type { MissionState, Pickup, Ped, Player } from '../entities';
import { giveGun, gunsIn, takeGuns } from '../items/gearGuns';
import { dropThings } from '../items/loot';
import type { World } from '../world';
import { gainXp } from '../xp';
import { factionName, fill, markName, release } from './helpers';
import { KINDS, objectivePoint } from './kinds';
import type { Ring } from '../story/join';
import { casinoSite, ready, type CasinoRun } from './casino';
import { briefCall, canBrief, gangCaller, type Part, talk } from './talk';

const clampR = (v: number) => Math.max(RESPECT.min, Math.min(RESPECT.max, v));

/** A job given in person: who the giver speaks as, and their ped. */
export interface Face { who: string; ped: number }

export class Missions {
  mates: (pl: Player) => Player[] = () => [];
  ring: Ring | null = null;
  cancelRing: (pl: Player, id: string) => void = () => {};
  private casino?: MissionState;
  private callNumber = 0;
  private retry = new WeakMap<Player, { spec: number; until: number }>();

  private pick(pl: Player, pool: number[]): number {
    const retry = this.retry.get(pl);
    if (retry && this.w.time <= retry.until && pool.includes(retry.spec)) return retry.spec;
    return pool[Math.floor(this.w.rng.next() * pool.length)];
  }

  private offerRetry(st: MissionState, leaving?: Player): void {
    for (const p of st.casino!.team) {
      if (p === leaving) continue;
      this.retry.set(p, { spec: st.spec, until: this.w.time + 180 });
      this.w.notify('info', `Try ${factionName(st.giver)} again within three minutes to restart House Money.`, p);
    }
  }

  readonly booths: Booth[];
  readonly crates: CrateSpot[];
  private crateState: { pickup: number; readyAt: number }[];

  constructor(private w: World) {
    const s = gangSpots(w.city);
    this.booths = s.booths;
    this.crates = s.crates;
    this.crateState = this.crates.map(() => ({ pickup: 0, readyAt: 0 }));
  }

  respectOf(pl: Player, gang: string): number {
    return pl.respect[gang] ?? 0;
  }

  /** The nearest payphone ringing for this player (a gang that will work with them, off its
   *  cooldown), or null; none while they're on a job or sent to an urgent story mission's start. */
  ringingBooth(pl: Player): Booth | null {
    const p = this.w.peds.get(pl.pid);
    if (!p || pl.mission || pl.storyRun || pl.storyGuide?.hold) return null;
    const at = this.w.pedPos(p);
    let best: Booth | null = null, bd = Infinity;
    for (const b of this.booths) {
      if (this.respectOf(pl, b.gang) < RESPECT.noWorkBelow || (pl.boothCd.get(b.id) ?? 0) > this.w.time) continue;
      const d = dist(at.x, at.y, b.x, b.y);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  /** The mentor has had enough of this player's blown jobs. */
  fedUp(pl: Player): boolean {
    return pl.blownRun >= RESPECT.mentorFedUpAfter;
  }

  /** A player answers a payphone. Returns an error to show, or null when a job started. */
  answer(pl: Player, boothId: number): string | null {
    const w = this.w;
    const booth = this.booths[boothId];
    const p = w.peds.get(pl.pid);
    if (!booth || !p || p.dead || p.vehicle || pl.mode !== Mode.Foot) return 'Not now.';
    if (dist(p.body.x, p.body.y, booth.x, booth.y) > 4) return 'Too far from the phone.';
    if (pl.mission || pl.storyRun) return 'Finish the job you have first.';
    if (this.respectOf(pl, booth.gang) < RESPECT.noWorkBelow) return `The ${factionName(booth.gang)} won't work with you.`;
    if ((pl.boothCd.get(boothId) ?? 0) > w.time) return 'Nobody on the line. Try again later.';
    const pool = this.jobsFrom(booth.gang);
    if (!pool.length) return 'Nobody on the line. Try again later.';
    const i = this.pick(pl, pool);
    const rivals = this.rivals(booth.gang);
    pl.boothCd.set(boothId, w.time + RESPECT.phoneCooldown);
    this.begin(pl, i, booth.gang, rivals[Math.floor(w.rng.next() * rivals.length)] ?? '', booth, 1, 'payphone', [[YOU, 'payphone']]);
    return null;
  }

  /** Dev only ("/job id"): starts that job from where you stand, for the first gang it suits. */
  devJob(pl: Player, id: string): string | null {
    const i = MISSIONS.findIndex((m) => m.id === id), p = this.w.peds.get(pl.pid);
    if (i < 0 || !p) return `No job "${id}".`;
    if (MISSIONS[i].kind === 'casino' && (this.casino || !casinoSite(this.w, this.booths, MISSIONS[i].distance))) return 'Casino job unavailable.';
    if (pl.mission) this.drop(pl);
    const gang = GANGS.includes(MISSIONS[i].giver) ? MISSIONS[i].giver : GANGS[0];
    const rival = this.rivals(gang)[0] ?? '';
    this.begin(pl, i, gang, rival, this.w.pedPos(p));
    return null;
  }

  /** A gang gives the player a job over the phone (missions/cell.ts), from where they stand.
   *  `lead`: what's said before the brief (you picking up, or asking for work). `face`: one of
   *  theirs gives it in person instead (systems/faceTalk.ts): who they speak as, and their ped. */
  offer(pl: Player, gang: string, payMul: number, lead: Part[] = [], face?: Face): boolean {
    const w = this.w;
    const p = w.peds.get(pl.pid);
    if (!p || pl.mission || pl.storyRun) return false;
    const pool = this.jobsFrom(gang, face?.who);
    if (!pool.length) return false;
    const i = this.pick(pl, pool);
    const rivals = this.rivals(gang);
    this.begin(pl, i, gang, rivals[Math.floor(w.rng.next() * rivals.length)] ?? '', w.pedPos(p), payMul, 'cell', lead, face);
    return true;
  }

  private rivals(gang: string): string[] {
    return faction(gang).hostile.filter(id => GANGS.includes(id) && turfOf(this.w.city, id).length > 0);
  }

  /** The jobs a gang gives (its own and any gang's, by MISSIONS index), less those nobody would
   *  brief: by phone, a kind none of its callers has lines for; in person, one `who` has none for.
   *  A gang or speaker with no voice at all (a universe without calls) gives every job, unvoiced,
   *  as ever. */
  jobsFrom(gang: string, who?: string): number[] {
    if (!GANGS.includes(gang)) return [];
    const voiced = who ? !!CALLS[who] : !!GANG_CALLERS[gang]?.length;
    const briefs = (kind: (typeof MISSIONS)[number]['kind']) => !voiced || (who ? !!CALLS[who]?.[kind]?.length : canBrief(gang, kind));
    return MISSIONS.flatMap((m, i) => (m.giver === gang || m.giver === 'gang') && briefs(m.kind)
      && (m.kind !== 'casino' || (!this.casino && casinoSite(this.w, this.booths, m.distance)))
      && (m.kind !== 'frenzy' || this.rivals(gang).length) ? [i] : []);
  }

  /** `via`: how the job was given, if by phone: the giver's voice briefs you down that line
   *  (after `lead`); `face`: in person, by whoever gave it. */
  private begin(pl: Player, specIndex: number, giver: string, rival: string, from: { x: number; y: number }, payMul = 1, via?: 'payphone' | 'cell', lead: Part[] = [], face?: Face): void {
    const w = this.w;
    const spec = MISSIONS[specIndex];
    const r = (spec.reward[0] + w.rng.next() * (spec.reward[1] - spec.reward[0])) * payMul;
    const st: MissionState = {
      spec: specIndex, giver, rival, stage: 0, ends: spec.time ? w.time + spec.time : 0, targets: [], focus: 0,
      point: null, dest: null, kills: 0, reward: Math.round(r / 50) * 50, place: '', name: markName(w), weapon: -1, sentKey: '',
    };
    if (spec.kind === 'casino') {
      const site = casinoSite(w, this.booths, spec.distance);
      if (!site || this.casino) return;
      st.casino = { ...site, team: [pl], invited: [], call: `casino:${pl.id}:${++this.callNumber}` };
      this.casino = st;
    }
    KINDS[spec.kind].start(w, pl, st, from);
    if (spec.target?.weapon) {
      const p = w.peds.get(pl.pid)!;
      const wi = weaponIndex(spec.target.weapon);
      const had = gunsIn(pl.gear).some((t) => t.h.w === wi);
      // The job's gun goes in its slot even if you've no room: what was there is put down by you.
      const got = giveGun(pl.gear, p, wi, 9999, false, true);
      if (got.out) dropThings(w, p.body.x, p.body.y, [got.out]);
      if (got.wi >= 0) p.wi = got.wi;
      if (!had) st.weapon = wi;
    }
    this.retry.delete(pl);
    pl.mission = st;
    this.send(pl, true);
    if (st.casino) this.invite(pl, st, st.casino);
    // In person: what you asked, their brief, and you taking it.
    if (face) talk(w, pl, 'face', [...lead, [face.who, spec.kind], [YOU, 'take']], face.ped);
    else if (via && GANGS.includes(giver)) briefCall(w, pl, giver, spec.kind, via, lead);
  }

  private invite(host: Player, st: MissionState, run: CasinoRun): void {
    for (const mate of this.mates(host)) {
      if (!ready(this.w, mate) || mate.mission || mate.storyRun || mate.storyGuide?.hold) continue;
      if (this.ring?.(mate, run.call, host.name, 'Join House Money at the casino?', yes => {
        if (!yes || this.casino !== st || st.stage !== 0 || this.w.time >= st.ends ||
            !ready(this.w, mate) || mate.mission || mate.storyRun || mate.storyGuide?.hold || !this.mates(host).includes(mate)) return;
        run.team.push(mate);
        mate.mission = st;
        this.w.notify('info', run.team.length === 2 ? 'You are the vault runner.' : 'Back up the runner inside the casino.', mate);
        this.send(host, true);
      })) run.invited.push(mate);
    }
  }

  private closeInvites(run: CasinoRun): void {
    for (const mate of run.invited) {
      if (this.w.players.get(mate.id) === mate) this.cancelRing(mate, run.call);
    }
    run.invited.length = 0;
  }

  private info(st: MissionState): MissionInfo {
    const spec = MISSIONS[st.spec];
    const kind = KINDS[spec.kind];
    return {
      title: spec.title, giver: st.giver, brief: fill(spec.brief, st), objective: kind.objective(st),
      ends: st.ends ? Math.round(st.ends * 1000) : 0, progress: kind.progress?.(st),
    };
  }

  private send(pl: Player, force = false): void {
    const st = pl.mission;
    if (!st) return;
    const m = this.info(st);
    const key = `${m.objective}|${m.progress ?? ''}`;
    if (!force && key === st.sentKey) return;
    st.sentKey = key;
    const msg = { t: 'mission', m } satisfies S2C;
    if (st.casino) for (const member of st.casino.team) member.send(msg);
    else pl.send(msg);
  }

  /** Release the reservation and everyone's shared state before sending results. */
  private clearCasino(run: CasinoRun): void {
    this.casino = undefined;
    for (const member of run.team) member.mission = null;
    this.closeInvites(run);
  }

  private end(pl: Player, passed: boolean): void {
    const st = pl.mission;
    if (!st) return;
    const w = this.w;
    const spec = MISSIONS[st.spec];
    // Detach the complete roster before any reward, notification or later player tick.
    const run = st.casino;
    if (run) {
      pl = run.team[0];
      this.clearCasino(run);
      if (!passed) this.offerRetry(st);
      for (const mate of run.team.slice(1)) {
        mate.send({ t: 'mission', m: null, result: passed ? 'passed' : 'failed' } satisfies S2C);
      }
    }
    pl.mission = null;
    release(w, st);
    if (st.weapon >= 0) {
      const p = w.peds.get(pl.pid);
      takeGuns(pl.gear, p, (h) => h.w === st.weapon);
    }
    if (passed) {
      // Done with company: whoever rode with you or was close by splits the pay with you evenly
      // (the gang's respect is yours: it was your job).
      const crew = run ? run.team.slice(1) : this.crewOf(pl);
      const share = Math.floor(st.reward / (crew.length + 1));
      const leadPay = run ? st.reward - share * crew.length : share;
      w.earn(pl, leadPay);
      // The pay's split; the XP isn't: everyone on it gets it all.
      gainXp(w, pl, RULES.xp.job);
      for (const c of crew) {
        w.earn(c, share);
        gainXp(w, c, RULES.xp.job);
        w.notify('money', `+$${share.toLocaleString('en-US')} · your share of ${pl.name}'s ${spec.title}`, c);
      }
      if (st.giver) this.adjust(pl, st.giver, spec.respect);
      if (st.rival && spec.rivalRespect) this.adjust(pl, st.rival, -spec.rivalRespect);
      w.notify('money', crew.length
        ? `+$${leadPay.toLocaleString('en-US')} · ${spec.title} passed (split ${crew.length + 1} ways)`
        : `+$${st.reward.toLocaleString('en-US')} · ${spec.title} passed`, pl);
    } else {
      if (st.giver) this.adjust(pl, st.giver, -Math.ceil(spec.respect / 3));
    }
    pl.send({ t: 'mission', m: null, result: passed ? 'passed' : 'failed' } satisfies S2C);
    pl.blownRun = passed ? 0 : pl.blownRun + 1;
    // Somebody rings to say so: the gang, or, while it doesn't trust you with its number yet, the
    // mentor (packs MENTOR_CALLER) if they have something to say about it, ending on a nudge
    // about the next job when a payphone is waiting for you.
    if (RULES.cellPhone && GANGS.includes(st.giver)) {
      const s = passed ? 'pass' : 'fail';
      const stranger = this.respectOf(pl, st.giver) < RESPECT.cellAt;
      const mentor = stranger && MENTOR_CALLER && CALLS[MENTOR_CALLER]?.[s]?.length ? MENTOR_CALLER : null;
      const who = mentor ?? gangCaller(w, pl, st.giver, s);
      const parts: Part[] = mentor ? [[mentor, 'hello'], [mentor, s]] : who ? [[who, s]] : [];
      if (mentor && !this.fedUp(pl) && this.ringingBooth(pl)) parts.push([mentor, 'nudge']);
      if (parts.length) talk(w, pl, 'cell', [[YOU, 'pickup'], ...parts]);
    }
  }

  /** The other players in on a job when it's done: riding in your vehicle, or alive within
   *  RULES.shareRange of you on the same floor. */
  private crewOf(pl: Player): Player[] {
    const w = this.w, me = w.peds.get(pl.pid);
    if (!me) return [];
    const at = w.pedPos(me);
    return [...w.players.values()].filter((o) => {
      if (o === pl) return false;
      const p = w.peds.get(o.pid);
      if (!p || p.dead) return false;
      if (me.vehicle && p.vehicle === me.vehicle) return true;
      const q = w.pedPos(p);
      return dist(at.x, at.y, q.x, q.y) <= RULES.shareRange;
    });
  }

  private adjust(pl: Player, gang: string, delta: number): void {
    pl.respect[gang] = clampR((pl.respect[gang] ?? 0) + delta);
  }

  /** Kills feed frenzies and move respect. */
  onKill(killer: Ped | null, victim: Ped): void {
    // A player down (systems/revive.ts) keeps their job unless it runs out on them: onWasted.
    if (victim.player?.mission && !victim.player.down) this.end(victim.player, false);
    const pl = killer?.player;
    if (!pl || killer === victim) return;
    if (pl.mission) KINDS[MISSIONS[pl.mission.spec].kind].onKill?.(pl.mission, victim);
    if (!GANGS.includes(victim.faction)) return;
    this.adjust(pl, victim.faction, RESPECT.killMember);
    for (const g of GANGS) if (faction(g).hostile.includes(victim.faction)) this.adjust(pl, g, RESPECT.killRival);
  }

  /** A downed player wasn't got up in time (systems/revive.ts): their job's failed. */
  onWasted(pl: Player): void {
    if (pl.mission) this.end(pl, false);
  }

  /** A player walked over a kill-frenzy crate. */
  onCrate(pl: Player, pk: Pickup): void {
    const i = pk.value;
    if (this.crateState[i]) { this.crateState[i].pickup = 0; this.crateState[i].readyAt = this.w.time + RESPECT.frenzyRespawn; }
    const pool = MISSIONS.map((m, k) => ({ m, k })).filter(({ m }) => m.giver === 'crate');
    const { k } = pool[Math.floor(this.w.rng.next() * pool.length)];
    this.begin(pl, k, '', '', pk);
  }

  update(): void {
    const w = this.w;
    for (const pl of w.players.values()) {
      const st = pl.mission;
      if (!st) continue;
      if (st.casino) {
        const run = st.casino;
        if (run.team[0] !== pl) continue;
        if (run.team.length > 1) {
          const mates = this.mates(pl);
          if (run.team.some(p => p !== pl && !mates.includes(p))) { this.end(pl, false); continue; }
        }
      }
      if ((st.ends && w.time > st.ends) || pl.mode === Mode.Busted) { this.end(pl, false); continue; }
      const out = KINDS[MISSIONS[st.spec].kind].tick(w, pl, st);
      if (out !== 'run') { this.end(pl, out === 'pass'); continue; }
      if (st.casino && st.stage > 0 && st.casino.invited.length) this.closeInvites(st.casino);
      this.send(pl);
    }
    this.crateState.forEach((c, i) => {
      if (c.pickup && w.pickups.has(c.pickup)) return;
      if (w.time < c.readyAt) return;
      const spot = this.crates[i];
      const id = w.id();
      w.pickups.set(id, { id, kind: 'pickup', type: PK.frenzy, x: spot.x, y: spot.y, value: i, weapon: -1, life: 1e9 });
      c.pickup = id;
    });
  }

  objective(pl: Player): number[] | null {
    if (!pl.mission) return null;
    const p = objectivePoint(this.w, pl.mission);
    return p ? [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10] : null;
  }

  /** The job a player's on, as a call names it ("job, Torch the Ride"); null: none. */
  title(pl: Player): string | null {
    return pl.mission ? `job, "${MISSIONS[pl.mission.spec].title}"` : null;
  }

  /** Walks off a job by choice (to join a crewmate's story mission): no pay, no respect lost. */
  abandon(pl: Player, why: string): void {
    if (!pl.mission) return;
    this.drop(pl);
    pl.send({ t: 'mission', m: null } satisfies S2C);
    this.w.notify('info', why, pl);
  }

  /** Cancels a job (player left the room). */
  drop(pl: Player): void {
    const st = pl.mission;
    if (!st) return;
    if (st.casino) {
      this.clearCasino(st.casino);
      this.offerRetry(st, pl);
      for (const mate of st.casino.team) if (mate !== pl) {
        mate.send({ t: 'mission', m: null, result: 'failed' } satisfies S2C);
      }
    } else pl.mission = null;
    release(this.w, st);
  }
}
