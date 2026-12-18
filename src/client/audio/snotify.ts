// Snotify, the phone's music player (GTA-style parody of the streaming app): every song on the
// stations, and the talk shows' episodes, on demand. A queue played in order or shuffled, repeat off / all / one, skip and
// back, liked songs and your own playlists (hud/snotifyLibrary.ts). It plays through your phone on
// foot, and through the car when its radio is on the phone (audio/radio.ts); while it plays, the
// radio stays quiet.
import { RADIO, UNIVERSE } from '../../shared/packs';
import type { RadioListing } from '../../shared/radioSchedule';
import { inSeason } from '../../shared/radioSeason';
import { awakened, currentSeason } from '../game/season';

/** `talk`: an episode of a talk show (its station's), kept out of the music lists and shuffle. */
export interface Song { key: string; station: string; file: string; title: string; artist: string; album: string; dur: number; talk: boolean }
export type Repeat = 'off' | 'all' | 'one';

/** Seconds to fade in and out; back past this far into a song restarts it instead. */
const FADE_S = 0.3, RESTART_S = 3;

export const songKey = (station: string, file: string) => `${station}/${file}`;

export class Snotify {
  /** Every song listed, by key, in listing order; `songs` those it plays this month. */
  private all = new Map<string, Song>();
  private inMonth = { awake: false, month: 0, size: -1, songs: new Map<string, Song>() };
  private el = new Audio();
  private queue: Song[] = [];
  /** The play order over the queue (shuffled or straight), and where we are in it. */
  private order: number[] = [];
  private pos = -1;
  shuffle = false;
  repeat: Repeat = 'off';
  private want = false;
  private vol = 0;
  /** Something changed (a song started, play/pause): the phone redraws, the car's display updates. */
  onChange: (song: Song | null) => void = () => {};

  constructor(private muted: boolean) {
    this.el.preload = 'auto';
    this.el.volume = 0;
    this.el.addEventListener('ended', () => this.advance(true));
    this.el.addEventListener('error', () => { if (this.el.getAttribute('src')) this.advance(true); });
    void this.load();
  }

  private async load(): Promise<void> {
    let list: RadioListing;
    try { list = (await (await fetch(`/api/radio?u=${encodeURIComponent(UNIVERSE.id)}`)).json()) as RadioListing; } catch { return; }
    if (!list?.stations || typeof list.stations !== 'object') return;
    for (const st of RADIO) {
      for (const t of list.stations[st.id]?.songs ?? []) {
        const key = songKey(st.id, t.file);
        this.all.set(key, { key, station: st.id, file: t.file, title: t.title ?? t.file.replace(/\.[^.]+$/, ''), artist: t.artist ?? 'Unknown artist', album: t.album ?? '', dur: t.dur, talk: !!st.talk });
      }
    }
    this.onChange(this.current);
  }

  /** Every song it can play this month, by key, in listing order: holiday songs only in their
   *  months of the game's calendar (shared/radioSeason.ts). Out of season they drop out of every
   *  list (liked songs and playlists keep them for next time). */
  get songs(): Map<string, Song> {
    const month = currentSeason().month, c = this.inMonth;
    if (c.awake !== awakened() || c.month !== month || c.size !== this.all.size) {
      this.inMonth = { awake: awakened(), month, size: this.all.size, songs: new Map([...this.all].filter(([, s]) => inSeason(s.file, month, awakened()))) };
    }
    return this.inMonth.songs;
  }

  get current(): Song | null { return this.pos >= 0 ? this.queue[this.order[this.pos]] ?? null : null; }
  /** Playing (or about to): the radio keeps quiet while it is. */
  get playing(): boolean { return this.want && !!this.current; }
  /** Seconds into the song, and its length. */
  get progress(): [number, number] { return [this.el.currentTime || 0, this.current?.dur ?? 0]; }

  /** Plays a list from one of its songs (`from`; null: the top, or shuffled, anywhere). */
  play(list: Song[], from: number | null = null, shuffle = this.shuffle): void {
    if (!list.length) return;
    this.queue = list.slice();
    this.shuffle = shuffle;
    this.order = list.map((_, i) => i);
    if (shuffle) {
      shuffleIn(this.order);
      // The song you picked plays first; the rest follow shuffled.
      if (from !== null) { this.order.splice(this.order.indexOf(from), 1); this.order.unshift(from); }
    }
    this.pos = shuffle ? 0 : Math.max(0, Math.min(from ?? 0, list.length - 1));
    this.startSong();
  }

  toggle(): void { if (this.want) this.pause(); else this.resume(); }

  dispose():void { this.want=false; this.el.pause(); this.el.removeAttribute("src"); }
  pause(): void { this.want = false; this.onChange(this.current); }

  /** The music (talk show episodes left out), a song on two stations once. */
  get music(): Song[] { return once([...this.songs.values()].filter((s) => !s.talk)); }

  /** Carries on with the queue; with nothing queued, all your liked songs (else all the music) shuffled. */
  resume(fallback: Song[] = []): void {
    if (!this.current) { this.play(fallback.length ? once(fallback) : this.music, null, true); return; }
    this.want = true;
    void this.el.play().catch(() => {});
    this.onChange(this.current);
  }

  next(): void { this.advance(false); }

  prev(): void {
    if (!this.current) return;
    if (this.el.currentTime > RESTART_S || this.pos === 0) { this.el.currentTime = 0; return; }
    this.pos--;
    this.startSong();
  }

  setShuffle(on: boolean): void {
    const cur = this.order[this.pos];
    this.shuffle = on;
    this.order = this.queue.map((_, i) => i);
    if (on) { shuffleIn(this.order); if (cur !== undefined) { this.order.splice(this.order.indexOf(cur), 1); this.order.unshift(cur); } }
    this.pos = cur === undefined ? -1 : this.order.indexOf(cur);
    this.onChange(this.current);
  }

  cycleRepeat(): void {
    this.repeat = this.repeat === 'off' ? 'all' : this.repeat === 'all' ? 'one' : 'off';
    this.onChange(this.current);
  }

  /** A song finished (`ended`) or was skipped. */
  private advance(ended: boolean): void {
    if (!this.current) return;
    const playable = this.songs;
    if (ended && this.repeat === 'one' && playable.has(this.current.key)) { this.el.currentTime = 0; void this.el.play().catch(() => {}); return; }
    // The next in the queue, passing over any whose month is over since it was queued.
    for (let n = this.order.length; n > 0; n--) {
      if (this.pos + 1 < this.order.length) this.pos++;
      else if (this.repeat !== 'off' || !ended) {
        if (this.shuffle) shuffleIn(this.order);
        this.pos = 0;
      } else break;
      if (playable.has(this.current!.key)) { this.startSong(); return; }
    }
    this.want = false; this.el.currentTime = 0; this.onChange(this.current);
  }

  private startSong(): void {
    const s = this.current;
    if (!s) return;
    this.want = true;
    this.el.src = `/radio/${encodeURIComponent(UNIVERSE.id)}/${encodeURIComponent(s.station)}/${s.file.split('/').map(encodeURIComponent).join('/')}`;
    void this.el.play().catch(() => {});
    this.onChange(s);
  }

  /** Every frame: fades in and out with play/pause, at the music volume (`level`). */
  update(dt: number, level: number): void {
    const target = this.want && !this.muted ? level : 0;
    this.vol += Math.sign(target - this.vol) * Math.min(Math.abs(target - this.vol), dt / FADE_S);
    this.el.volume = Math.max(0, Math.min(1, this.vol));
    if (!this.want && this.vol <= 0 && !this.el.paused) this.el.pause();
    if (this.want && this.el.paused && this.el.getAttribute('src') && this.el.readyState >= 2) void this.el.play().catch(() => {});
  }
}

/** A song on two stations (the same artist and title) once: its first copy. Shuffle plays it as
 *  often as any other song, and the lists show it once. */
export function once(songs: Song[]): Song[] {
  const seen = new Set<string>();
  return songs.filter((s) => {
    const k = `${s.artist}|${s.title}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Fisher-Yates, in place (play order only: not shared, so Math.random is fine). */
function shuffleIn(a: number[]): void {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
}
