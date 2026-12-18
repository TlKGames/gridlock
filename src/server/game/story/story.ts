// The story (docs/MISSIONS.md): markers for the missions each player can start, a mission started by
// walking (or pulling up) into its marker, crewmates asked along (story/join.ts), its steps run one
// after another by the verbs (story/verbs), and the end: passed (paid; kept with the character of
// each who'd done the missions before it) or failed. One run of a mission at a time in a room.
import { assignDriver, releaseDriver } from '../vehicleAccess';
import { RULES, STORY } from '../../../shared/packs';
import { interrupted, record, resume } from './checkpoints';
import { type C2S, type MissionInfo, Mode, type S2C } from '../../../shared/protocol';
import type { StoryMarker, StoryMission } from '../../../shared/story/types';
import { setTask } from '../ai/tasks';
import { textTo } from '../missions/cell';
import type { Player } from '../entities';
import { seatPed } from '../factory';
import { devTeleport } from '../systems/ways';
import { gainXp } from '../xp';
import type { World } from '../world';
import { askCrew, bringTo, type Busy, catchUp, type Ring } from './join';
import { markerSpots } from './markers';
import { actorPed, hostPed, type Checkpoint, type Run, runVehicle, spotName, spotOf } from './run';
import { releaseBackground, startStep, tickBackground, tickStep } from './verbs';

/** Markers are refreshed every this many ticks; you start one this close on foot (m), or stopped in
 *  a vehicle. */
const MARK_EVERY = 15, START_FOOT = 2.5, START_CAR = 6;
/** Finished a mission standing on a marker (or this close to one, m): it starts once you've stepped
 *  off it and back. */
const LEAVE = START_CAR + 1;

const usesAliasAfter = (pl: Player, id: string): boolean => {
  const name = pl.character?.identity?.namesAt[id];
  return !!name && name.toLowerCase() !== pl.name.toLowerCase();
};

const passed = (pl: Player, id: string) => pl.met.has(`story:${id}`);
/** When a mission was passed (game minutes, kept with the character); undefined: not known (passed
 *  before this was kept). */
const passedAt = (pl: Player, id: string): number | undefined => {
  for (const k of pl.met) if (k.startsWith(`storyAt:${id}:`)) return Number(k.split(':')[2]);
  return undefined;
};
/** A mission's `gap` (game days) since the missions it needs were passed has gone by. A time from
 *  another room's clock that's ahead of this one counts as gone by. */
const waited = (pl: Player, m: StoryMission, now: number) =>
  !m.gap || m.needs.every((n) => { const at = passedAt(pl, n); return at === undefined || now < at || now - at >= m.gap! * 1440; });
/** Next in their story: not done (a repeat job: not ended), the missions before it are, and the
 *  time it waits for has passed. */
const due = (pl: Player, m: StoryMission, now: number) =>
  (!m.aliasAfter || (passed(pl, m.aliasAfter) && usesAliasAfter(pl, m.aliasAfter))) &&
  (m.repeat ? !(m.until && passed(pl, m.until)) : !passed(pl, m.id)) && m.needs.every((n) => passed(pl, n)) && waited(pl, m, now);

export class Story {
  /** A player's crewmates in the room, and a call to one (room.ts wires these to the crews and the
   *  phone); unwired, nobody's asked along. */
  mates: (pl: Player) => Player[] = () => [];
  ring: Ring | null = null;
  /** A player's job (room.ts wires the job engine): what it's called, and ending it. */
  job: { what: (pl: Player) => string | null; drop: (pl: Player, why: string) => void } = { what: () => null, drop: () => {} };
  /** What joining a crewmate's mission would end for a player: their own run, or their job. */
  private busy: Busy = {
    what: (pl) => (pl.storyRun ? `"${pl.storyRun.mission.title}"` : this.job.what(pl)),
    drop: (pl, why) => { if (pl.storyRun) this.quit(pl, why); else this.job.drop(pl, why); },
  };
  /** Missions being played now (one run of each at a time). */
  private live = new Set<string>();
  private ticks = 0;
  /** What each player was last sent (their markers, as a key), and where those markers are. */
  private marks = new Map<number, { key: string; at: { m: StoryMission; x: number; y: number }[] }>();
  /** Start texts sent (owner key + mission): once a session. */
  private texted = new Set<string>();
  /** The mission whose start each player's job panel shows ('' none). */
  private guided = new Map<number, string>();
  /** Where each player finished a mission: no marker starts until they've moved off (finishing a
   *  shift at the depot mustn't start the next one under them). */
  private away = new Map<number, { x: number; y: number }>();

  constructor(private w: World) {}

  private retries = new Map<number, Checkpoint>();
  private selected = new Map<number, StoryMission>();

  /** The phone selects a marker. Only walking up to it starts the mission. */
  chapters(pl: Player, op: Extract<C2S, { t: 'chapters' }>['op'], id?: string): void {
    const cp = this.retries.get(pl.id), selected = this.selected.get(pl.id);
    const done = STORY.filter(m => !m.repeat && passed(pl, m.id));
    if (op === 'list') {
      const entries: Extract<S2C, { t: 'chapters' }>['entries'] = [];
      if (selected) entries.push({ id: selected.id, title: selected.title, op: 'cancel', detail: 'Restore normal markers' });
      if (cp) entries.push({ id: cp.mission.id, title: cp.mission.title, op: 'retry',
        detail: cp.route ? 'Next drop ' + (cp.route.state.i + 1) + ' of ' + cp.route.state.drops.length : 'Checkpoint ' + (cp.mission.checkpoints!.indexOf(cp.step) + 1) });
      for (const m of done) entries.push({ id: m.id, title: m.title, op: 'replay', detail: m.giver });
      pl.send({ t: 'chapters', entries } satisfies S2C);
      return;
    }
    const m = op === 'retry' ? cp?.mission : op === 'replay' ? done.find(m => m.id === id) : undefined;
    if (op === 'cancel') {
      if (!selected || pl.storyRun) return;
      this.selected.delete(pl.id);
    }
    else {
      if (!m || m.id !== id || pl.storyRun || pl.mission || this.live.has(m.id)) {
        this.w.notify('warn', 'That mission is unavailable.', pl);
        return;
      }
      if (op === 'replay' && cp?.mission === m) this.retries.delete(pl.id);
      this.selected.set(pl.id, m);
      this.w.notify('info', m.title + ' · Start at ' + (spotName(this.w, pl, m.start.at) || 'the marked location'), pl);
    }
    this.marks.delete(pl.id);
    this.markers(pl);
  }

  /** The room's clock in game minutes since its first day (a mission's `gap` counts on it). */
  private now(): number { return this.w.gameDay * 1440 + Math.floor(this.w.gameMinutes); }

  /** The missions this player can start now (next in their story, and nobody's playing it; a
   *  repeat job is anyone's at once). */
  open(pl: Player): StoryMission[] {
    const selected = this.selected.get(pl.id);
    if (selected) return this.live.has(selected.id) ? [] : [selected];
    return STORY.filter((m) => due(pl, m, this.now()) && (m.repeat || !this.live.has(m.id)));
  }

  update(): void {
    this.ticks++;
    for (const pl of this.w.players.values()) {
      const run = pl.storyRun;
      if (run) { if (run.host === pl) this.step(run); continue; }
      if (this.ticks % MARK_EVERY === pl.id % MARK_EVERY) this.markers(pl);
      this.reach(pl);
    }
  }

  // Existing chapters remain playable at their markers or through the phone.
  private arrivals=new WeakMap<Player,Set<string>>();
  arriving(pl:Player){
    this.arrivals.set(pl,new Set(this.open(pl).map(m=>m.id)));
  }

  private markers(pl: Player): void {
    const w = this.w, list = pl.mission ? [] : this.open(pl);
    const at = markerSpots(w, pl, list);
    const markers: StoryMarker[] = at.map(({ m, x, y }) => [m.id, m.title, m.giver, m.color, Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
    const key = JSON.stringify(markers);
    // The nearest one that summons you (its start texts you) is where you're sent: your objective.
    let guide: { m: StoryMission; x: number; y: number } | undefined, gd = Infinity;
    const me = w.peds.get(pl.pid), from = me ? w.pedPos(me) : { x: 0, y: 0 };
    for (const a of at) {
      const d = Math.hypot(a.x - from.x, a.y - from.y);
      if (((a.m.start.text && !this.arrivals.get(pl)?.has(a.m.id)) || this.selected.has(pl.id)) && d < gd) { gd = d; guide = a; }
    }
    pl.storyGuide = guide && { x: guide.x, y: guide.y, hold: !!guide.m.start.urgent };
    this.guidePanel(pl, guide?.m);
    for (const { m } of at) {
      const k = `${pl.ownerKey}|${m.id}`;
      if (m.start.text && !this.arrivals.get(pl)?.has(m.id) && !passed(pl, m.id) && !this.texted.has(k)) { this.texted.add(k); textTo(pl, m.start.text.from, m.start.text.body); }
    }
    if (this.marks.get(pl.id)?.key === key) { this.marks.get(pl.id)!.at = at; return; }
    this.marks.set(pl.id, { key, at });
    pl.send({ t: 'story', markers } satisfies S2C);
  }

  /** Sent to a mission's start: the job panel says which and where to go ("Go to Swiftbox
   *  Fulfillment"). A job of yours has the panel meanwhile; a run's own panel takes over (send). */
  private guidePanel(pl: Player, m: StoryMission | undefined): void {
    const id = pl.mission ? '' : m?.id ?? '';
    if ((this.guided.get(pl.id) ?? '') === id) return;
    this.guided.set(pl.id, id);
    if (pl.mission) return;
    if (!m) { pl.send({ t: 'mission', m: null } satisfies S2C); return; }
    const where = spotName(this.w, pl, m.start.at);
    const info: MissionInfo = { title: m.title, giver: '', brief: '', objective: where ? `Go to ${where}` : 'Go to the marker', ends: 0, who: m.giver, color: m.color, guide: m.start.urgent ? 'hold' : 'free' };
    pl.send({ t: 'mission', m: info } satisfies S2C);
  }

  /** Walked into a marker (or pulled up on it): it starts. */
  private reach(pl: Player): void {
    const w = this.w, me = w.peds.get(pl.pid), marks = this.marks.get(pl.id);
    if (!me || me.dead || pl.down || pl.jailed || !marks?.at.length || pl.mission || pl.mode === Mode.Busted) return;
    const p = w.pedPos(me), v = w.vehicles.get(me.vehicle);
    const ended = this.away.get(pl.id);
    // (Walking from where you finished straight to a marker a few steps off starts it.)
    if (ended) { if (marks.at.some(({ x, y }) => Math.hypot(p.x - x, p.y - y) < LEAVE)) return; this.away.delete(pl.id); }
    if (v && Math.hypot(v.body.vx, v.body.vy) > 1) return;
    const r = v ? START_CAR : START_FOOT;
    const hit = marks.at.find(({ x, y }) => Math.hypot(p.x - x, p.y - y) <= r);
    if (hit && this.open(pl).includes(hit.m)) {
      const cp = this.retries.get(pl.id);
      this.begin(pl, hit.m, 0, cp?.mission === hit.m ? cp : undefined);
    }
  }

  private begin(pl: Player, mission: StoryMission, from = 0, retry?: Checkpoint): void {
    const w = this.w, me = w.peds.get(pl.pid);
    if (!me || (!mission.repeat && this.live.has(mission.id))) return;
    if (!mission.repeat) this.live.add(mission.id);
    if (!mission.repeat) this.retries.delete(pl.id);
    if (retry) from = mission.checkpoints![0];
    const run: Run = {
      retrying: !!retry, checkpoint: retry, resume: retry && retry.step > from ? retry : undefined,
      mission, host: pl, members: [], step: from, s: {}, actors: new Map(), vehicles: new Map(), spawned: [],
      objective: '', point: null, ack: null, sent: '', vars: {}, clock: null, meters: [], docked: 0,
    };
    if (!retry) record(run);
    this.enlist(run, pl);
    this.send(run, true);
    if (from) this.skipTo(run, from);
    startStep(w, run, mission.steps[run.step]);
    // A repeat job (a shift) is each player's own: crewmates take their own, nobody's rung.
    if (this.ring && !mission.repeat) askCrew(w, run, this.mates(pl), this.ring, this.busy, (q) => this.join(run, q));
  }

  /** Into a run: its markers and guide go (it has the job panel now). */
  private enlist(run: Run, pl: Player): void {
    this.selected.delete(pl.id);
    run.members.push(pl);
    pl.storyRun = run;
    pl.storyGuide = undefined;
    this.guided.delete(pl.id);
    this.marks.delete(pl.id);
    pl.send({ t: 'story', markers: [] } satisfies S2C);
  }

  /** A crewmate who picked up the host's call in time: brought to the host, in on it from here. */
  private join(run: Run, pl: Player): void {
    const host = hostPed(this.w, run);
    if (!host) return;
    bringTo(this.w, pl, this.w.pedPos(host));
    this.enlist(run, pl);
    pl.send({ t: 'mission', m: this.info(run) } satisfies S2C);
    if (!run.retrying) catchUp(this.w, run, pl);
    this.w.notify('info', `${pl.name} is on it with you.`, run.host);
  }

  /** Dev: starting part way in, the steps before it that set the stage are done at once (cast and
   *  vehicles put out, the vehicle boarded, the cast let go); the rest are skipped. */
  private skipTo(run: Run, k: number): void {
    const w = this.w;
    for (const step of run.mission.steps.slice(0, k)) {
      if (step.do === 'spawn' || step.do === 'vehicle' || step.do === 'dismiss' || step.do === 'street' || step.do === 'arm' || ((step.do === 'dog' || step.do === 'loop') && !step.stop)) startStep(w, run, step);
      else if (step.do === 'board') {
        const v = runVehicle(w, run, step.vehicle), me = hostPed(w, run);
        if (!v || !me) continue;
        assignDriver(w, v, me.id, 'mission');
        if (me.vehicle !== v.id) seatPed(w, me, v, 0);
        startStep(w, run, step);
        tickStep(w, run, step);
      }
    }
    run.s = {};
  }

  private step(run: Run): void {
    const w = this.w, me = hostPed(w, run);
    if (!me || me.dead || run.host.mode === Mode.Busted) { this.end(run, false, me?.dead ? 'You died.' : 'Busted.'); return; }
    // A failed party attempt restarts together at the same checkpoint.
    for (const m of run.members.slice(1)) {
      const p = w.peds.get(m.pid);
      if (!p || p.dead || m.mode === Mode.Busted) {
        if (run.checkpoint) { this.end(run, false, m.name + ' went down.'); return; }
        this.leaveRun(run, m);
      }
    }
    tickBackground(w, run);
    // Several steps can be done in a tick (putting the cast out, a text): on until one runs.
    for (let n = 0; n < 16 && !run.failed; n++) {
      const step = run.mission.steps[run.step];
      if (!step || tickStep(w, run, step) !== 'done') break;
      if (run.resume) { resume(w, run); continue; }
      run.step++;
      run.s = {};
      const next = run.mission.steps[run.step];
      if (!next) { this.end(run, true); return; }
      record(run);
      startStep(w, run, next);
    }
    if (run.failed) { this.end(run, false, run.failed); return; }
    this.send(run);
  }

  private info(run: Run): MissionInfo {
    const need = run.meters[0];
    return {
      title: run.mission.title, giver: '', brief: '', objective: run.objective, ends: run.clock ? Math.round(run.clock.ends * 1000) : 0,
      who: run.mission.giver, color: run.mission.color, ...(need ? { meter: [need.label, Math.round(need.v * 50) / 50] as [string, number] } : {}),
    };
  }

  private send(run: Run, force = false): void {
    // Sent again as the objective, the clock or the need (in 2% steps) changes.
    const key = `${run.objective}|${run.clock?.ends ?? 0}|${Math.round((run.meters[0]?.v ?? -1) * 50)}`;
    if (!force && key === run.sent) return;
    run.sent = key;
    const m = this.info(run);
    for (const pl of run.members) pl.send({ t: 'mission', m } satisfies S2C);
  }

  /** Someone drops out of a run that goes on without them. */
  private leaveRun(run: Run, pl: Player): void {
    run.members = run.members.filter((m) => m !== pl);
    run.ack?.waiting.delete(pl.id);
    pl.storyRun = undefined;
    const p = this.w.peds.get(pl.pid);
    if (p) p.carrying = false;
    pl.send({ t: 'mission', m: null } satisfies S2C);
  }

  private end(run: Run, ok: boolean, why = ''): void {
    const w = this.w, m = run.mission;
    const cp = !ok && why ? interrupted(w, run) : undefined;
    if (cp) this.retries.set(run.host.id, cp);
    this.live.delete(m.id);
    releaseBackground(w, run);
    for (const pl of run.members) {
      pl.storyRun = undefined;
      const p = w.peds.get(pl.pid);
      if (p) { p.carrying = false; this.away.set(pl.id, w.pedPos(p)); }
      if (ok) {
        if (this.retries.get(pl.id)?.mission === m) this.retries.delete(pl.id);
        // Credit for those it was next for; anyone ahead or behind gets the pay and XP all the same.
        if (m.repeat) { /* a job: nothing to keep */ }
        // (Played with a crewmate, it counts whether or not its gap had gone by for them.)
        else if (due(pl, m, Infinity)) {
          pl.met.add(`story:${m.id}`); pl.met.add(`storyAt:${m.id}:${this.now()}`);
          if (m.rememberName && pl.character) {
            const identity = pl.character.identity ??= { changes: 0, namesAt: {} };
            identity.namesAt[m.id] ??= pl.name;
          }
        }
        else if (!passed(pl, m.id)) w.notify('info', 'Paid, but no story credit: do the missions before it first.', pl);
        // Docked for being late or off task (never below nothing).
        // And what was handed in on top.
        const docked = Math.min(m.pay ?? 0, Math.round(run.docked)), pay = (m.pay ?? 0) - docked + (run.bonus ?? 0);
        if (pay) w.earn(pl, pay);
        if (pay || m.pay) w.notify('money', `+$${pay.toLocaleString('en-US')} · ${m.title}${docked ? ` ($${docked} docked)` : ''}`, pl);
        gainXp(w, pl, m.xp ?? RULES.xp.story);
      } else if (why) {
        w.notify('warn', why, pl);
        if (cp) w.notify('info', pl === run.host ? 'Checkpoint saved · Phone → Story → Retry' : run.host.name + ' can retry from the checkpoint and call you back.', pl);
      }
      pl.send({ t: 'mission', m: null, result: ok ? 'passed' : 'failed', retry: cp && pl === run.host ? m.id : undefined } satisfies S2C);
      this.marks.delete(pl.id);
    }
    // Let go of everything it put out: the cast wander off, the vehicles are left where they are.
    for (const id of run.actors.keys()) {
      const p = actorPed(w, run, id);
      if (!p || p.dead) continue;
      p.persistent = false;
      if (!p.vehicle) setTask(p, 'wander');
    }
    for (const id of run.vehicles.keys()) { const v = runVehicle(w, run, id); if (v) { releaseDriver(w, v, 'mission'); v.persistent = false; } }
  }

  /** A player's seen the panels or scene they were sent. */
  ack(pl: Player, id: number): void {
    const run = pl.storyRun;
    if (run?.ack?.id === id) run.ack.waiting.delete(pl.id);
  }

  /** A player walks off their run (to join a crewmate's): one they host fails for everyone on it,
   *  saying why; one they're in goes on without them. */
  quit(pl: Player, why: string): void {
    const run = pl.storyRun;
    if (!run) return;
    if (run.host === pl) {
      const others = run.members.filter((m) => m !== pl);
      this.end(run, false);
      for (const m of others) this.w.notify('warn', `${pl.name} left it for another mission.`, m);
    } else this.leaveRun(run, pl);
    this.w.notify('info', why, pl);
  }

  /** The next active member takes over when the host disconnects. */
  drop(pl: Player): void {
    const run = pl.storyRun;
    if (run) {
      if (run.host === pl && run.members.length === 1) this.end(run, false);
      else {
        this.leaveRun(run, pl);
        if (run.host === pl) {
          run.host = run.members[0];
          for (const id of run.vehicles.values()) {
            const v = this.w.vehicles.get(id);
            if (v?.authorizedDriver === pl.pid) assignDriver(this.w, v, run.host.pid, 'mission');
          }
          this.w.notify('info', 'You now lead ' + run.mission.title, run.host);
        }
      }
    }
    this.marks.delete(pl.id);
    this.guided.delete(pl.id);
    this.away.delete(pl.id);
    this.retries.delete(pl.id);
    this.selected.delete(pl.id);
  }

  /** Dev only ("/story id [step]"): puts you at a mission's marker and starts it (at that step). */
  devStart(pl: Player, id: string, from = 0): string | null {
    const m = STORY.find((s) => s.id === id);
    if (!m) return `No story mission "${id}".`;
    if (pl.mission) return 'Finish the job you have first.';
    if (pl.storyRun) this.drop(pl);
    // From its marker, as if you'd walked in (its cast and vehicles are put out there).
    const at = spotOf(this.w, pl, m.start.at);
    if (at) devTeleport(this.w, pl, at.x, at.y);
    this.begin(pl, m, Math.max(0, Math.min(m.steps.length - 1, from)));
    return null;
  }
}
