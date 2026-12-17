import { RIDES, type RacerState } from '../../../shared/arcade/racer';
import { trackOf } from '../../../shared/arcade/racer/track';
import { TRACKS } from '../../../shared/arcade/racer/tracks';
import { text } from '../pixelFont';
import { trackArt } from './painter';
import { drawTruck, PAINTS } from './sprites';

export function grid(g: CanvasRenderingContext2D, s: RacerState, seat: number): void {
  const host = s.gone.indexOf(false), track = TRACKS[s.course], ride = RIDES[s.rides[seat]];
  const gold = '#ffda51', white = '#fff8e6', blue = '#6adbf2';
  g.fillStyle = '#101221'; g.fillRect(0, 0, 480, 270);
  for (let i = 0; i < 60; i++) {
    g.fillStyle = i % 2 ? '#292f43' : '#42495e';
    g.fillRect(i * 8, 8 * (i % 2), 8, 8);
  }
  text(g, 'MUDLINE', 15, 24, gold, 2);
  text(g, 'STARTING GRID', 112, 30, white);
  text(g, `START IN ${Math.ceil(s.wait / 60)}`, 465, 29, gold, 1, 'right');
  g.fillStyle = '#23283e'; g.fillRect(12, 48, 266, 166); g.fillRect(286, 48, 182, 166);
  text(g, `COURSE ${s.course + 1}/${TRACKS.length}`, 22, 57, blue);
  text(g, host === seat ? '< LEFT / RIGHT >' : `SET BY ${host + 1}UP`, 268, 57, white, 1, 'right');
  g.drawImage(trackArt(trackOf(track)), 22, 71, 246, 112);
  text(g, track.name, 145, 191, gold, 2, 'center');
  text(g, 'VEHICLE', 296, 57, blue);
  text(g, 'UP / DOWN', 458, 57, white, 1, 'right');
  g.save(); g.translate(377, 107); g.scale(4, 4);
  drawTruck(g, seat, 0, 0, -0.35, 0, s.rides[seat]);
  g.restore();
  text(g, ride.name, 377, 133, gold, 2, 'center');
  const stats = ride.stats;
  for (const [i, [label, value]] of ([['SPEED', stats.top / 105], ['LAUNCH', stats.accel / 100], ['MUD', stats.mud]] as const).entries()) {
    text(g, label, 298, 158 + i * 18, white);
    g.fillStyle = '#101221'; g.fillRect(347, 158 + i * 18, 108, 7);
    g.fillStyle = blue; g.fillRect(347, 158 + i * 18, Math.round(value * 108), 7);
  }
  s.ready.forEach((r, i) => {
    const x = 14 + i * 77;
    g.fillStyle = PAINTS[i].css; g.fillRect(x, 221, 4, 11);
    text(g, `${i + 1}UP ${s.gone[i] ? 'CPU' : r ? 'READY' : 'PICK'}`, x + 8, 223, r ? blue : white);
  });
  g.fillStyle = gold; g.fillRect(0, 242, 480, 28);
  text(g, s.ready[seat] ? 'B TO CHANGE' : 'A TO READY', 240, 249, '#14152a', 2, 'center');
}
