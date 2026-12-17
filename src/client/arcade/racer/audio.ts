import type { RacerState } from '../../../shared/arcade/racer';
import type { Sound } from '../../audio/sound';

// Each paid play owns its oscillators. Only the local truck drives the engine.
export class RaceAudio {
  private bus: GainNode;
  private engine: OscillatorNode;
  private level: GainNode;
  private last = '';
  private nitro = false;
  private cash = 0;
  private voices = new Set<OscillatorNode>();

  constructor(private out: NonNullable<Sound['out']>) {
    const { ctx, master } = out;
    this.bus = ctx.createGain();
    this.bus.connect(master);
    this.level = ctx.createGain();
    this.level.gain.value = 0;
    this.level.connect(this.bus);
    this.engine = ctx.createOscillator();
    this.engine.type = 'sawtooth';
    this.engine.connect(this.level);
    this.engine.start();
  }

  private cue(hz: number, end: number, duration: number): void {
    const { ctx } = this.out, now = ctx.currentTime;
    const tone = ctx.createOscillator(), gain = ctx.createGain();
    tone.type = 'square';
    tone.frequency.setValueAtTime(hz, now);
    tone.frequency.exponentialRampToValueAtTime(end, now + duration);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    tone.connect(gain).connect(this.bus);
    this.voices.add(tone);
    tone.onended = () => { this.voices.delete(tone); tone.disconnect(); gain.disconnect(); };
    tone.start(); tone.stop(now + duration);
  }

  update(s: RacerState, seat: number): void {
    const t = s.race.trucks[seat], now = this.out.ctx.currentTime;
    const racing = s.stage === 'race' && s.race.phase === 'racing' && !t.finished;
    const speed = Math.hypot(t.vx, t.vy);
    this.engine.frequency.setTargetAtTime([54, 76, 39][s.rides[seat]] + speed * 1.45, now, 0.06);
    this.level.gain.setTargetAtTime(racing ? 0.085 : 0, now, 0.04);
    const key = s.stage === 'select' ? `pick${s.course}/${s.rides[seat]}/${s.ready[seat]}`
      : s.stage === 'result' ? 'result' : racing ? 'go' : t.finished ? 'flag' : `light${s.race.lightsLit}`;
    if (key !== this.last) {
      if (key === 'go') this.cue(880, 1320, 0.32);
      else if (key === 'flag' || key === 'result') this.cue(440, 1760, 0.5);
      else if (key.startsWith('light')) this.cue(440, 440, 0.16);
      else if (this.last) this.cue(660, 990, 0.09);
      this.last = key;
    }
    if (t.nitroT > 0 && !this.nitro) this.cue(120, 900, 0.42);
    if (t.cash > this.cash) this.cue(1046, 1568, 0.18);
    this.cash = t.cash;
    this.nitro = t.nitroT > 0;
  }

  stop(): void {
    this.bus.disconnect();
    this.engine.stop();
    this.engine.disconnect();
    this.level.disconnect();
    for (const tone of this.voices) tone.stop();
    this.voices.clear();
  }
}
