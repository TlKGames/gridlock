// Small canvas-drawn textures for the bar games' 3D pictures (poolTable3d.ts, dartsCabinet3d.ts):
// drawn once, tiled, in sRGB (they hold colors).
import * as THREE from 'three';

/** A canvas texture, drawn once and tiled `repeat` times. */
export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat: [number, number]): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d', { willReadFrequently: true })!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 8;
  return t;
}

/** Wood: long wavering grain along u over `base`. */
export const woodGrain = (base: string, repeat: [number, number]) => canvasTex(1024, 256, (g) => {
  g.fillStyle = base; g.fillRect(0, 0, 1024, 256);
  for (let k = 0; k < 140; k++) {
    const y0 = Math.random() * 256, amp = 2 + Math.random() * 6, f = 0.004 + Math.random() * 0.01, ph = Math.random() * 6;
    g.strokeStyle = Math.random() < 0.5 ? `rgba(20,6,2,${0.15 + Math.random() * 0.3})` : `rgba(150,70,35,${0.06 + Math.random() * 0.12})`;
    g.lineWidth = 0.6 + Math.random() * 2.2;
    g.beginPath();
    for (let x = 0; x <= 1024; x += 16) g.lineTo(x, y0 + Math.sin(x * f + ph) * amp);
    g.stroke();
  }
}, repeat);

/** Fine speckle over `base`: felt, plaster, slate (`amount`: how strong). */
export const speckle = (base: string, amount: number, repeat: [number, number]) => canvasTex(256, 256, (g) => {
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  const img = g.getImageData(0, 0, 256, 256), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amount + ((i / 4) % 2 ? 3 : -3);
    d[i] += n * 0.7; d[i + 1] += n; d[i + 2] += n * 0.8;
  }
  g.putImageData(img, 0, 0);
}, repeat);
