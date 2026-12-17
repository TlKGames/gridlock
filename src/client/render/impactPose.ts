import type { PedView } from './pedMesh';

interface Joint { angle: number; rate: number }
interface Fall {
  pitch: Joint; limbs: Joint[]; yaw: number; speed: number; up: number;
}
const falls = new WeakMap<PedView,Fall>();
const joint = (rate: number): Joint => ({angle:0,rate});

// Each hinge carries its own angular momentum. Resolve joint stops with
// low restitution and feed torso and parent impulses into the distal links.
function bend(j: Joint, dt: number, torque: number, damping: number, lo: number, hi: number) {
  j.rate = (j.rate+torque*dt)*Math.exp(-damping*dt);
  j.angle += j.rate*dt;
  if (j.angle<lo || j.angle>hi) {
    j.angle = Math.min(hi,Math.max(lo,j.angle));
    j.rate *= -.21;
  }
  return j.angle;
}

export function impactPose(v: PedView, dt: number, scale: number, down: boolean,
    up: number | undefined, clearance: number, vx: number, vy: number) {
  let f = falls.get(v);
  if (!down || v.child) {
    if (f) {
      falls.delete(v);
      v.body.position.x = 0;
      v.legL.rotation.x = v.legR.rotation.x = 0;
    }
    return;
  }
  const speed = Math.hypot(vx,vy);
  if (!f) {
    if (up === undefined) return;
    const kick = Math.min(11,2+speed*.32);
    f = { pitch: joint(-kick*.55), yaw: speed>.1 ? -Math.atan2(vy,vx) : v.root.rotation.y,
      limbs:[1,-.6,.45,-1,.8,.2,-.55,-.25].map(k=>joint(k*kick)),speed,up };
    falls.set(v,f);
  }
  const air = clearance>.025;
  const shock = Math.max(0,(up??0)-f.up) + Math.max(0,f.speed-speed)*.35;
  f.up = up??0; f.speed = speed;
  f.pitch.rate += shock*.24;
  const steps = Math.max(1,Math.ceil(Math.min(.1,dt)*90)), h = Math.min(.1,dt)/steps;
  for (let n=0;n<steps;n++) {
    const p = f.pitch;
    // On contact settle onto the closest horizontal face, losing spin.
    const rest = Math.round((p.angle+Math.PI/2)/Math.PI)*Math.PI-Math.PI/2;
    bend(p,h,air ? 0 : (rest-p.angle)*125,air ? .32 : 15,-Infinity,Infinity);
    for (let i=0;i<8;i++) {
      const link = f.limbs[i], arm = i%4<2, distal = i>=4;
      const parent = distal ? f.limbs[i-4] : p;
      if (!n) link.rate += shock*(i%2 ? -.58 : .47);
      const gravity = air ? 0 : -23*Math.sin(p.angle+link.angle+(distal ? parent.angle : 0));
      const torque = gravity-parent.rate*2-link.angle*(air ? 3 : 30);
      bend(link,h,torque,air ? 1.8 : 10,distal ? arm ? 0 : -2.2 : arm ? -1.5 : -.65,
        distal ? arm ? 2.35 : 0 : arm ? 2.9 : 1.8);
    }
  }
  v.root.rotation.y = f.yaw;
  const pitch = f.pitch.angle;
  v.body.rotation.set(0,0,pitch);
  // Pivot about the pelvis. Keep the head, wrists and ankles above ground.
  const hip = .86*scale, c = Math.cos(pitch);
  let bottom = Math.min(0,1.7*c-.16);
  const bones = [v.armL,v.armR,v.legL,v.legR,v.foreL,v.foreR,v.shinL,v.shinR];
  for (let i=0;i<8;i++) {
    const spread = i<4 ? (i%2 ? -1 : 1)*(i<2 ? .6 : .21) : 0;
    bones[i].rotation.set(spread,0,f.limbs[i].angle);
    if (i<4) {
      const length = i<2 ? .32 : .43, angle = pitch+f.limbs[i].angle;
      const mid = (i<2 ? 1.4 : .86)*c-length*Math.cos(angle);
      bottom = Math.min(bottom,mid-.1,mid-length*Math.cos(angle+f.limbs[i+4].angle)-.1);
    }
  }
  v.body.position.x = hip*Math.sin(pitch);
  v.body.position.y = Math.max((.18-bottom)*scale,hip*(1-c)-Math.max(0,.8-clearance));
}
