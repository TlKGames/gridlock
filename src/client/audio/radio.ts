// In-vehicle radio, as a broadcast: each station plays on the clock (shared/radioSchedule.ts), so
// tuning in joins whatever is on air and every player on a station hears the same thing. Like
// GTA2, the radio belongs to the car: each one comes tuned to its own station (picked from its id),
// and the radio key cycles that car's radio through the stations and Off, which it remembers. The
// server keeps a retuned car's station, so the driver and passengers share one radio.
//
// The clock is only used to tune in (the right track, the right second) and to check at each
// changeover that we're still with the broadcast. Between those the music runs itself: two decks,
// the next track loading on the second deck while the first plays, handed over the moment the
// first one ends, never seeked mid-song. If a changeover finds us more than a few seconds off the
// broadcast, it waits (ahead) or starts the next track a little in (behind) to rejoin it.
//
// Holiday songs play only in their months of the game's calendar (shared/radioSeason.ts): a station
// with nothing to play that month is off the dial, passed by, and a radio on it when its month ends
// plays the song out, then moves on to the next station.
//
// A setting (audio/radioDefault.ts) can have a car nobody's tuned come on to a station of your
// choosing, or Off, instead of its own.
//
// Getting out fades the sound but keeps it running for a few seconds, so hopping into another car
// on the same station carries straight on.
//
// After the stations the dial has one more slot, the phone (PHONE): the car plays your Snotify
// (audio/snotify.ts; each rider hears their own phone). Whenever Snotify is playing, on foot or
// in a car, the radio keeps quiet (`quiet`) and the line at the bottom shows Snotify's song;
// retuning to a station or Off pauses it.
//
// Snotify's Stations tune in live (`listen`), to the same broadcast: in a car its radio retunes;
// on foot the phone streams it (`live`) until you stop it, play a song, or get in a car.
import { RADIO, RULES, UNIVERSE } from '../../shared/packs';
import { onAir, type RadioListing, type StationList } from '../../shared/radioSchedule';
import { seasonal } from '../../shared/radioSeason';
import { awakened, currentSeason } from '../game/season';
import { setListing } from './radioDial';
import { RadioClock } from './radioClock';
import { RadioDisplay } from './radioDisplay';
import { carStation, type Item, itemOf, srcOf } from './radioItems';
import { radioDefault } from './radioDefault';

const NONE: StationList = { songs: [], ads: [] };
const FADE_S = 0.35;
/** Seconds the stream keeps running silently after you get out. */
const GRACE_S = 12;
/** Start loading the next track this long before the current one ends. */
const PRELOAD_S = 12;
/** At a changeover, further than this off the broadcast (seconds) and we rejoin it. */
const RESYNC_S = 3;
const REFRESH_S = 120;
/** The dial's slot after the stations: your phone's music. */
const PHONE = RADIO.length;
const PHONE_LOOK = { name: 'Snotify', color: '#a6d63a', font: 'Comfortaa' };
/** `listen(PHONE_ID)`: the dial's phone slot (Snotify through the car). */
export const PHONE_ID = 'phone';

export class Radio {
  private decks = [new Audio(), new Audio()];
  /** Index of the deck on air. */
  private cur = 0;
  /** What the deck on air holds, and what the other deck has loaded to play next. */
  private item: Item | null = null;
  private queued: Item | null = null;
  private queuedFailed = false;
  /** Broadcast time to start the deck on air (we finished early and are waiting for the broadcast). */
  private startAt = 0;
  /** Bumped whenever the decks are reset, so a load that finishes afterwards bows out. */
  private gen = 0;
  /** Every station's songs as listed, and as broadcast in `month` (the game's: shared/radioSeason.ts). */
  private all: Record<string, StationList> = {};
  private stations: Record<string, StationList> = {};
  private month = 0;
  private awake = false;
  /** The server's (RadioListing): which station each car comes tuned to. */
  private salt = 0;
  private clock = new RadioClock();
  private display = new RadioDisplay();
  /** The car you're in: -1 = off, else index into RADIO. */
  private station = 0;
  private inVehicle = false;
  /** The car you're in (0 = none), and the cars whose radio you've retuned. */
  private vehicle = 0;
  private retuned = new Map<number, number>();
  private target = 0;
  private grace = 0;
  private retryT = 0;
  private refreshT = REFRESH_S;
  private unblock: (() => void) | null = null;
  /** The car's dash screen is showing what's on: the line at the bottom stands down. */
  set dashed(on: boolean) { this.display.hidden = on; }
  /** Scaled by the music volume setting passed to update(). */
  volume = 1;
  /** Snotify is playing: the radio fades out (and back in when it stops). */
  quiet = false;
  /** The car's radio connected to the phone (true) or retuned away from it (false). */
  onPhone: (on: boolean) => void = () => {};
  /** Into a car nobody's tuned, on your setting's station (audio/radioDefault.ts): to pass on. */
  onPick: (station: number) => void = () => {};
  /** The car's radio moved on by itself (its station went off the dial): to pass on. */
  onRetune: (station: number) => void = () => {};
  /** Snotify's song (title, artist), and whether the line is showing it. */
  private phoneNow: [string, string] | null = null;
  private phoneShown = false;
  /** On foot: the station the phone streams live (Snotify's Stations), -1 none. */
  private live = -1;
  /** Each deck's level (0..1): the radio's own record, since a routed element ignores its volume. */
  private vols = [0, 0];

  constructor(private muted: boolean) {
    for (const d of this.decks) {
      d.preload = 'auto';
      d.volume = 0;
      d.addEventListener('ended', () => { if (d === this.deck) this.changeover(); });
      d.addEventListener('error', () => {
        if (!d.getAttribute('src')) return;
        console.warn('[radio] could not load', d.getAttribute('src'));
        if (d === this.deck) this.item = null; // rejoin on the next try
        else this.queuedFailed = true;
      });
    }
    void this.load();
  }

  private get deck(): HTMLAudioElement { return this.decks[this.cur]; }
  private get other(): HTMLAudioElement { return this.decks[1 - this.cur]; }
  private now(): number { return this.clock.now(); }
  private list(station: string): StationList { return this.stations[station] ?? NONE; }
  /** Listening to the radio: the car's, or a station live on the phone. */
  private get hearing(): boolean { return this.inVehicle || this.live >= 0; }

  /** Fetches the playlists and lines our clock up with the server's. */
  private async load(): Promise<void> {
    try {
      const list = (await (await fetch(`/api/radio?u=${encodeURIComponent(UNIVERSE.id)}`)).json()) as RadioListing;
      if (!list?.stations || typeof list.stations !== 'object') return;
      this.all = list.stations;
      setListing(this.all);
      this.stations = seasonal(this.all, this.month = currentSeason().month, this.awake = awakened());
      this.salt = list.salt >>> 0;
    } catch { /* offline: no radio */ }
    await this.clock.sync();
  }

  /** Call every frame with the vehicle you're in (0 = on foot). */
  update(dt: number, vehicle: number, level: number): void {
    if ((this.refreshT -= dt) <= 0) { this.refreshT = REFRESH_S; void this.load(); }
    // A new month: the song on air plays to its end; what follows is this month's, and a station
    // left with nothing to play gives way to the next (join).
    const month = currentSeason().month;
    if (month !== this.month || this.awake !== awakened()) {
      const unlock = this.awake !== awakened();
      this.month = month; this.awake = awakened();
      this.stations = seasonal(this.all, month, this.awake);
      if (unlock && this.hearing) this.tune();
    }
    if (vehicle && vehicle !== this.vehicle) {
      // Into a car (or straight from one into another): your phone's music stops and the car's
      // radio comes on, on its station (its phone slot: the phone's music again, through the car).
      // A station streaming on the phone gives way to it (carrying on if the car's on the same one).
      this.onPhone(false);
      this.vehicle = vehicle;
      this.inVehicle = true;
      this.live = -1;
      // A car nobody's tuned (that we know of) comes on to your setting's station, if you've set
      // one: passed on as yours for getting in, which the server keeps only if it's still untuned.
      const tuned = this.retuned.get(vehicle), pick = tuned === undefined ? radioDefault() : null;
      if (pick !== null) {
        this.station = pick < 0 ? -1 : this.onAirFrom(pick);
        this.retuned.set(vehicle, this.station);
        this.onPick(this.station);
      } else {
        this.station = tuned ?? this.onAirFrom(carStation(vehicle, this.salt));
        // A vehicle gets a different entity id across a border. Keep its first dial setting.
        if(tuned===undefined)this.onPick(this.station);
      }
      this.tune();
    } else if (!vehicle && this.inVehicle) {
      // Out of the car: Snotify, if it was playing (through the car or not), carries on from the phone.
      this.vehicle = 0;
      this.inVehicle = false;
      this.target = 0;
      this.grace = GRACE_S;
    }
    // A song played on the phone ends the station it was streaming.
    if (this.quiet && this.live >= 0) { this.live = -1; this.target = 0; this.grace = GRACE_S; }
    if (!this.hearing && this.item && (this.grace -= dt) <= 0) this.stop();
    // Tuned in but nothing on yet (the station list may still have been loading): keep trying.
    if (this.hearing && this.target > 0 && !this.item && (this.retryT -= dt) <= 0) { this.retryT = 1; this.join(); }
    if (this.startAt && this.now() >= this.startAt) { this.startAt = 0; this.start(); }
    this.preload();
    const want = this.muted || this.quiet ? 0 : this.target * level * this.volume;
    const v = this.vols[this.cur];
    const nv = Math.max(0, Math.min(1, v + Math.sign(want - v) * Math.min(Math.abs(want - v), dt / FADE_S)));
    this.setVol(this.cur, nv);
    // Snotify started or stopped: the line shows its song, or goes back to what the car's on.
    if (this.quiet !== this.phoneShown) {
      this.phoneShown = this.quiet;
      if (this.quiet && this.phoneNow) this.display.nowPlaying(PHONE_LOOK, ...this.phoneNow);
      else if (!this.quiet) this.retitle();
    }
    this.display.update(dt, this.hearing || this.quiet, nv);
  }

  /** The line shows what the radio is on again (Snotify stopped). */
  private retitle(): void {
    if (!this.hearing) return;
    const s = RADIO[this.station];
    if (this.station === PHONE) this.display.tuned(PHONE_LOOK);
    else if (!s) this.display.hide();
    else if (this.item?.station === s.id) this.nowPlaying(this.item);
    else this.display.tuned(s);
  }

  /** A deck's level: on its gain once the equaliser has routed the decks, else on the element. */
  private setVol(i: number, v: number): void {
    this.vols[i] = v;
    const g = this.display.eq.gains;
    if (g) g[i].gain.value = v; else this.decks[i].volume = v;
  }

  /** The radio key: this car's next station (`dir` -1: the previous one; or off), returned to pass
   *  on to everybody riding in the car; null when you're not in one. */
  next(dir: 1 | -1 = 1): number | null {
    if (!this.inVehicle) return null;
    // The phone's slot only where there are phones; stations with nothing to play yet are passed by.
    const last = RULES.cellPhone ? PHONE : PHONE - 1;
    let s = this.station;
    do s = dir > 0 ? (s + 1 > last ? -1 : s + 1) : (s - 1 < -1 ? last : s - 1);
    while (s >= 0 && s < PHONE && !this.hasSongs(s));
    this.station = s;
    this.retuned.set(this.vehicle, this.station);
    // Picking a station (or Off) over the phone's music: it stops so you hear what you picked.
    if (this.station !== PHONE) this.onPhone(false);
    this.tune();
    return this.station;
  }

  /** Snotify's Stations: tune in to a station live (null: stop). In a car its radio retunes
   *  (returned, to pass on to everybody riding in it); on foot the phone streams it (null). */
  listen(id: string | null): number | null {
    // PHONE_ID: the dial's phone slot, your Snotify (the car's dash picks it).
    const i = id === null ? -1 : id === PHONE_ID ? (RULES.cellPhone ? PHONE : -1) : RADIO.findIndex((s) => s.id === id);
    if (i === PHONE && !this.inVehicle) { this.live = -1; this.target = 0; this.onPhone(true); return null; }
    if (this.inVehicle) {
      if (this.station === PHONE) this.onPhone(false);
      this.station = i;
      this.retuned.set(this.vehicle, i);
      this.tune();
      return i;
    }
    this.live = i;
    if (i < 0) { this.target = 0; this.grace = GRACE_S; this.display.hide(); return null; }
    this.station = i;
    this.tune();
    return null;
  }

  /** The station you're listening to live (in a car or on the phone), if any. */
  get onAirStation(): string | null { return this.hearing && this.target > 0 ? RADIO[this.station]?.id ?? null : null; }

  /** What's on air there: the song and artist (a show and its host), or a commercial. */
  get onAirNow(): { title: string; artist: string } | null {
    const id = this.onAirStation;
    // What we're playing, while it plays (a holiday song finishing after its month is over).
    if (id && this.item?.station === id && this.now() < this.item.endsAt) return this.titleOf(this.item);
    const a = id ? onAir(id, this.list(id), this.now()) : null;
    return id && a ? this.titleOf(itemOf(id, a)) : null;
  }

  private titleOf(it: Item): { title: string; artist: string } {
    if (it.ad) return { title: 'Commercial', artist: '' };
    const t = (this.all[it.station]?.songs ?? []).find((x) => x.file === it.file);
    return { title: t?.title ?? it.file.replace(/\.[^.]+$/, ''), artist: t?.artist ?? '' };
  }

  /** Somebody in the car retuned its radio (or you got into a car someone retuned). */
  set(vehicle: number, station: number): void {
    this.retuned.set(vehicle, station);
    if (!this.inVehicle || vehicle !== this.vehicle || station === this.station) return;
    if (this.station === PHONE) this.onPhone(false);
    this.station = station;
    this.tune();
  }

  /** A station has something to play (assumed so until the song lists have loaded). */
  private hasSongs(i: number): boolean {
    const s = RADIO[i];
    return !!s && (!Object.keys(this.stations).length || this.list(s.id).songs.length > 0);
  }

  /** This station, or the next one round the dial that has something to play. */
  private onAirFrom(i: number): number {
    for (let k = 0; k < RADIO.length; k++) { const j = (i + k) % RADIO.length; if (this.hasSongs(j)) return j; }
    return i;
  }

  /** In a car with its radio on the phone (Snotify): skip keys skip songs. */
  get onPhoneSlot(): boolean { return this.inVehicle && this.station === PHONE; }

  /** The phone's song changed: the display shows it while Snotify plays (on foot or in a car). */
  phoneSong(title: string, artist: string): void {
    this.phoneNow = [title, artist];
    if (this.quiet || this.onPhoneSlot) this.display.nowPlaying(PHONE_LOOK, title, artist);
  }

  private tune(): void {
    if (this.station === PHONE) {
      this.target = 0;
      this.stop();
      this.display.tuned(PHONE_LOOK);
      this.onPhone(true);
      return;
    }
    const s = RADIO[this.station];
    if (!s) {
      this.target = 0;
      this.stop();
      this.display.off();
      return;
    }
    this.target = 1;
    this.display.tuned(s);
    if (this.item?.station === s.id) {
      // Back in a car on the station that's still running (the grace period): carry on.
      this.nowPlaying(this.item);
      if (this.deck.paused && !this.deck.ended && !this.startAt) this.start();
      return;
    }
    this.stop();
    this.join();
  }

  /** Tunes in to the broadcast as it is right now: the right track, the right second. */
  private join(): void {
    // Tuned to a station that's off the dial this month (its holiday over, its last song done):
    // round the dial to the next one with something on, for everybody riding along.
    if (this.station >= 0 && this.station < PHONE && !this.hasSongs(this.station)) {
      const next = this.onAirFrom(this.station);
      if (next !== this.station) { this.moveTo(next); return; }
    }
    const s = RADIO[this.station];
    const air = s && !this.muted ? onAir(s.id, this.list(s.id), this.now()) : null;
    if (!s || !air) return;
    const gen = ++this.gen;
    const it = itemOf(s.id, air);
    const d = this.deck;
    this.item = it;
    this.queued = null;
    this.startAt = 0;
    d.src = srcOf(it);
    this.nowPlaying(it);
    d.addEventListener('loadedmetadata', () => {
      if (gen !== this.gen) return;
      // Loading took a moment: start where the broadcast is now, or rejoin if this one's over.
      const at = this.now() - it.start;
      if (at >= d.duration - 0.25) { this.item = null; this.join(); return; }
      d.currentTime = Math.max(0, at);
      this.start();
    }, { once: true });
  }

  /** Retunes to another station by itself (the one it was on went off the dial): a car's radio
   *  for everybody in it (passed on), or the phone's live stream. */
  private moveTo(station: number): void {
    this.station = station;
    if (this.inVehicle) { this.retuned.set(this.vehicle, station); this.onRetune(station); } else if (this.live >= 0) this.live = station;
    this.tune();
  }

  /** Loads the next scheduled item on the other deck once the one on air is nearly done. */
  private preload(): void {
    const it = this.item;
    if (!it || this.queued || this.muted) return;
    const d = this.deck;
    const left = Number.isFinite(d.duration) ? d.duration - d.currentTime : it.endsAt - this.now();
    if (left > PRELOAD_S) return;
    const next = onAir(it.station, this.list(it.station), it.endsAt + 0.01);
    if (!next) return;
    this.queued = itemOf(it.station, next);
    this.queuedFailed = false;
    this.other.src = srcOf(this.queued);
  }

  /** The deck on air finished: hand over to the next one. */
  private changeover(): void {
    const q = this.queued;
    if (!q || this.queuedFailed || q.station !== RADIO[this.station]?.id) { this.item = null; this.join(); return; }
    const level = this.vols[this.cur];
    this.deck.pause();
    this.cur = 1 - this.cur;
    this.item = q;
    this.queued = null;
    const d = this.deck;
    this.setVol(this.cur, level);
    // Still with the broadcast? Positive: we're early; negative: we're late.
    const early = q.start - this.now();
    if (early > RESYNC_S) {
      d.currentTime = 0;
      this.startAt = q.start; // wait for the broadcast to catch up
    } else {
      d.currentTime = early < -RESYNC_S ? Math.min(-early, q.endsAt - q.start - 1) : 0;
      this.start();
    }
    this.nowPlaying(q);
  }

  /** Plays the deck on air. A browser that won't play sound before the page is used gets another
   *  go on the next key press or click. */
  private start(): void {
    this.display.eq.attach(this.decks);
    this.deck.play().catch((err: unknown) => {
      if ((err as { name?: string }).name !== 'NotAllowedError' || this.unblock) return;
      this.unblock = () => {
        window.removeEventListener('keydown', this.unblock!);
        window.removeEventListener('pointerdown', this.unblock!);
        this.unblock = null;
        if (this.item && this.target > 0 && !this.startAt) void this.deck.play().catch(() => {});
      };
      window.addEventListener('keydown', this.unblock);
      window.addEventListener('pointerdown', this.unblock);
    });
  }

  dispose(){
    this.stop();
    if(this.unblock){
      window.removeEventListener('keydown',this.unblock);
      window.removeEventListener('pointerdown',this.unblock);
      this.unblock=null;
    }
  }
  private stop(): void {
    this.gen++;
    for (const d of this.decks) {
      d.pause();
      d.removeAttribute('src');
      d.load();
    }
    this.item = null;
    this.queued = null;
    this.startAt = 0;
  }

  /** Shows what's on air: the song (or show) and its artist (or host), or that it's a commercial. */
  private nowPlaying(it: Item): void {
    const s = RADIO.find((r) => r.id === it.station);
    if (!s || !this.hearing || this.quiet) return; // Snotify's song has the line
    const t = this.titleOf(it);
    this.display.nowPlaying(s, t.title, t.artist);
  }
}
