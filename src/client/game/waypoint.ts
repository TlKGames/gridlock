// The player's map waypoint and its road route, re-planned as you move; cleared on arrival. Picking
// another player on the map makes it follow them (hud/mapPlayers.ts) till it's cleared or they leave.
import { type City, onMap } from '../../shared/world/cityTypes';
import { type Pt, Router } from './route';

const REPLAN_S = 0.5;
const ARRIVE_M = 18;
/** A followed waypoint goes to the server (for whoever rides with you) at most this often, once it's
 *  moved this far (s, m). */
const TELL_S = 1, TELL_M = 10;
/** How long (s) a followed player must be missing from the player list to have left the game. */
const GONE_S = 2;

// Water is a valid destination. Only reject coordinates outside the world.
export const validWaypoint = (p: Pt): boolean => Number.isFinite(p.x) && Number.isFinite(p.y) && onMap(p.x, p.y);

export class Waypoint {
  point: Pt | null = null;
  route: Pt[] = [];
  /** The player it follows, if it follows one. */
  following: { id: number; name: string } | null = null;
  private router: Router;
  private t = 0;
  private told = { x: 0, y: 0, t: 0 };
  /** When the followed player went missing from the list (null: they're there). */
  private missing: number | null = null;
  onArrive: () => void = () => {};

  constructor(city: City) {
    this.router = new Router(city);
  }

  set(p: Pt | null, from: Pt | null): boolean {
    if (p !== null && !validWaypoint(p)) return false;
    this.following = null;
    this.point = p;
    this.route = p && from ? this.router.route(from, p) : [];
    this.t = performance.now() / 1000;
    return true;
  }

  /** The waypoint follows a player from where they are now. */
  follow(who: { id: number; name: string }, at: Pt, from: Pt | null): boolean {
    if (!this.set(at, from)) return false;
    this.following = { id: who.id, name: who.name };
    this.missing = null;
    this.told = { ...at, t: this.t };
    return true;
  }

  /** Following: the point moves to where they are (`at`; null while they're not in the player list:
   *  after GONE_S of that they've left the game, and the waypoint's cleared: 'gone'; a blink in the
   *  list, a reconnect, keeps it where they were). Returns the spot to tell the server when it's
   *  time to, else null. */
  track(at: Pt | null): Pt | 'gone' | null {
    if (!this.following) return null;
    const now = performance.now() / 1000;
    if (!at) {
      this.missing ??= now;
      if (now - this.missing < GONE_S) return null;
      this.set(null, null);
      return 'gone';
    }
    this.missing = null;
    if (!validWaypoint(at)) return null;
    this.point = at;
    if (now - this.told.t < TELL_S || Math.hypot(at.x - this.told.x, at.y - this.told.y) < TELL_M) return null;
    this.told = { ...at, t: now };
    return at;
  }

  update(from: Pt): void {
    if (!this.point) return;
    // A player you follow is never "reached": they move on, and so does the waypoint.
    if (!this.following && Math.hypot(this.point.x - from.x, this.point.y - from.y) < ARRIVE_M) {
      this.set(null, null);
      this.onArrive();
      return;
    }
    const now = performance.now() / 1000;
    if (now - this.t < REPLAN_S) {
      // Between re-plans the line still starts at you.
      if (this.route.length) this.route[0] = from;
      return;
    }
    this.t = now;
    this.route = this.router.route(from, this.point);
  }
}

/** A waypoint as the radar and map draw it: the point, the road route to it, whose color. */
export interface Mark { point: Pt; route: Pt[]; color: string; /** Where your things lie since you died. */ grave?: boolean;
  /** It follows this player: drawn as a ring round them rather than a pin. */ follow?: number;
  /** Its route drawn in short dots, not dashes (a delivery robot's: apart from the job's yellow). */ dots?: boolean }

/** The road route to a point that may move (the job objective: a mark driving off; a friend's
 *  waypoint), re-planned as you both move. It goes when the point does, not on arrival. */
export class JobRoute {
  route: Pt[] = [];
  private router: Router;
  private t = 0;

  constructor(city: City) {
    this.router = new Router(city);
  }

  update(target: Pt | null, from: Pt): void {
    if (!target) { this.route = []; return; }
    const now = performance.now() / 1000;
    if (this.route.length && now - this.t < REPLAN_S) { this.route[0] = from; return; }
    this.t = now;
    this.route = this.router.route(from, target);
  }
}
