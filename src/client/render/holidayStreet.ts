// December street-level & downtown AAA over-street holiday decorations (wired into HolidayView):
// 1. Cleanly cantilevered street-lamp pole motifs (zero pole clipping; twin steel brackets on every motif).
// 2. Traffic-light mast-arm evergreen garlands, twinkling fairy lights & bracketed pole wreaths.
// 3. 6 AAA full-span downtown over-street light bridges physically anchored into real building walls
//    on both sides—or onto tall red-and-white striped Candy Cane holiday support poles on open curbs!
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STREET_PROPS, ZONES } from '../../shared/packs';
import { type Breakables, signalPosts } from '../../shared/world/breakables';
import { CityMap } from '../../shared/world/city';
import type { City } from '../../shared/world/cityTypes';
import { massesFor } from '../../shared/world/massing';
import { groundAt } from '../../shared/world/terrain';
import { WORLD } from '../../shared/world/worldSpec';
import { type HolidayBridgeId, holidayBridgeAtlas } from './holidayBridgeArt';
import type { Bulb } from './holidayLights';
import { type HolidayMotifId, holidayMotifAtlas } from './holidayStreetArt';
import { byTile, TILE } from './instancing';
import { tinted } from './roadSigns';

const PATCH = TILE * 2;
const BRACKET = '#2c3036';
const GARLAND = '#1b4a28';
const BOW_RED = '#b81d18';
const CANDY_RED = '#c81e1c';
const CANDY_WHITE = '#e4dfd6';
const GOLD_TRIM = '#d4a840';

interface QuadItem { x: number; y: number; z: number; angle: number; w: number; h: number; id: number }
interface HwPiece { x: number; y: number; z: number; angle: number; sx: number; kind: 'poleWrap' | 'bracket' | 'armGarland' | 'candyPole' | 'wallAnchor' }

function atlasMat(map: THREE.Texture, key: string): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    map, alphaTest: 0.28, side: THREE.DoubleSide, roughness: 0.45, metalness: 0.05,
    emissive: new THREE.Color('#ffffff'), emissiveMap: map, emissiveIntensity: 0.18,
  });
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aUvRect;')
      .replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\n#ifdef USE_MAP\n  vMapUv = uv * aUvRect.zw + aUvRect.xy;\n#endif\n#ifdef USE_EMISSIVEMAP\n  vEmissiveMapUv = uv * aUvRect.zw + aUvRect.xy;\n#endif',
      );
  };
  return mat;
}

/** Builds a 7.9 m tall festive red-and-white striped Candy Cane holiday support pole (+X = inward crook). */
function buildCandyCaneGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    tinted(new THREE.CylinderGeometry(0.2, 0.25, 0.28, 8).translate(0, 0.14, 0), BRACKET),
    tinted(new THREE.CylinderGeometry(0.14, 0.19, 0.14, 8).translate(0, 0.34, 0), GOLD_TRIM),
  ];
  // 14 alternating red & white candy-cane bands up the 7.0 m mast shaft.
  const bands = 14, segH = 7.0 / bands;
  for (let i = 0; i < bands; i++) {
    parts.push(tinted(new THREE.CylinderGeometry(0.095, 0.105, segH + 0.004, 8).translate(0, 0.4 + (i + 0.5) * segH, 0), i % 2 === 0 ? CANDY_RED : CANDY_WHITE));
  }
  // Curved Candy Cane crook at top arching +0.58 m inward over the curb (+X).
  const rCrook = 0.32, steps = 8;
  for (let i = 0; i < steps; i++) {
    const a0 = Math.PI - (i / steps) * Math.PI * 1.15;
    const a1 = Math.PI - ((i + 1) / steps) * Math.PI * 1.15;
    const am = (a0 + a1) / 2;
    const cx = rCrook + Math.cos(am) * rCrook, cy = 7.42 + Math.sin(am) * rCrook;
    const len = rCrook * (Math.PI * 1.15 / steps) + 0.03;
    const g = new THREE.CylinderGeometry(0.088, 0.088, len, 8).rotateZ(am).translate(cx, cy, 0);
    parts.push(tinted(g, i % 2 === 0 ? CANDY_WHITE : CANDY_RED));
  }
  // Steel guy-cable anchor collars at upper (7.45 m) & lower (5.45 m) bridge rigging heights + festive bow.
  parts.push(
    tinted(new THREE.CylinderGeometry(0.125, 0.125, 0.14, 8).translate(0, 7.45, 0), BRACKET),
    tinted(new THREE.CylinderGeometry(0.125, 0.125, 0.14, 8).translate(0, 5.45, 0), BRACKET),
    tinted(new THREE.CylinderGeometry(0.16, 0.17, 0.32, 8).translate(0, 2.75, 0), GARLAND),
    tinted(new THREE.BoxGeometry(0.08, 0.22, 0.34).translate(0.15, 2.75, 0), BOW_RED),
  );
  return mergeGeometries(parts)!;
}

function buildHwGeos(): Record<HwPiece['kind'], THREE.BufferGeometry> {
  const b = (w: number, h: number, d: number, x: number, y: number, z: number, col: string) =>
    tinted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), col);
  const poleWrap = mergeGeometries([
    tinted(new THREE.CylinderGeometry(0.145, 0.17, 2.05, 8).translate(0, 2.55, 0), GARLAND),
    b(0.28, 0.16, 0.08, 0, 3.38, 0.16, BOW_RED), b(0.28, 0.16, 0.08, 0, 3.38, -0.16, BOW_RED),
  ])!;
  const bracket = mergeGeometries([
    tinted(new THREE.CylinderGeometry(0.105, 0.105, 0.09, 8).translate(0, 0.48, 0), BRACKET),
    tinted(new THREE.CylinderGeometry(0.105, 0.105, 0.09, 8).translate(0, -0.48, 0), BRACKET),
    b(0.84, 0.042, 0.042, 0.42, 0.48, 0, BRACKET),
    b(0.84, 0.042, 0.042, 0.42, -0.48, 0, BRACKET),
  ])!;
  const armParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const t0 = 0.06 + (i / 6) * 0.9, t1 = 0.06 + ((i + 1) / 6) * 0.9;
    armParts.push(b(t1 - t0 + 0.02, 0.11, 0.13, (t0 + t1) / 2, 6.39 - (i % 2 ? 0.03 : 0.01), 0, GARLAND));
  }
  const wallAnchor = mergeGeometries([
    b(0.08, 0.28, 0.24, 0, 0, 0, BRACKET), b(0.16, 0.06, 0.06, 0.08, 0, 0, GOLD_TRIM),
  ])!;
  return { poleWrap, bracket, armGarland: mergeGeometries(armParts)!, candyPole: buildCandyCaneGeo(), wallAnchor };
}

/** Finds the nearest tall masonry building wall on one side of a street at `(cx, cy)` for cable anchoring. */
function findWallAnchor(city: City, h: boolean, cx: number, cy: number, side: -1 | 1, halfW: number, anchorZ: number): number | null {
  const roadPos = h ? cy : cx, at = h ? cx : cy;
  let best = halfW + 9.0, found = false;
  for (let i = 0; i < city.buildings.length; i++) {
    const b = city.buildings[i];
    if (b.obb || b.gen || b.kind === 'house') continue;
    const r = b.rect;
    if (h ? (at < r.x0 + 0.5 || at > r.x1 - 0.5) : (at < r.y0 + 0.5 || at > r.y1 - 0.5)) continue;
    const nearEdge = h ? (side > 0 ? r.y0 : r.y1) : (side > 0 ? r.x0 : r.x1);
    const dRough = (nearEdge - roadPos) * side;
    if (dRough < halfW + 0.2 || dRough >= best) continue;
    for (const m of massesFor(b, city.seed, i)) {
      if (h ? (at < m.r.x0 + 0.4 || at > m.r.x1 - 0.4) : (at < m.r.y0 + 0.4 || at > m.r.y1 - 0.4)) continue;
      if (m.base > anchorZ || m.h < anchorZ + 0.35) continue;
      const edge = h ? (side > 0 ? m.r.y0 : m.r.y1) : (side > 0 ? m.r.x0 : m.r.x1);
      const d = (edge - roadPos) * side;
      if (d >= halfW + 0.2 && d < best) { best = d; found = true; }
    }
  }
  return found ? best : null;
}

/** Appends December street-lamp motifs, traffic-light garlands & AAA wall/candy-cane anchored light bridges. */
export function buildHolidayStreets(
  city: City,
  props: Breakables | undefined,
  into: THREE.Group,
  halos: Bulb[],
  wire: Bulb[],
): (lit: number) => void {
  if (!WORLD.modern || city.authored) return () => {};
  const map = new CityMap(city);
  const motifs: QuadItem[] = [];
  const bridges: QuadItem[] = [];
  const hw: HwPiece[] = [];

  const pushCable = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
    wire.push({ x: ax, y: ay, z: az, color: 0, set: 0, owner: -1 }, { x: bx, y: by, z: bz, color: 0, set: 0, owner: -1 });
  };
  const pushStrand = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, colors: number[], arches: number, dip: number, step = 0.6, withWire = true) => {
    const n = Math.max(2, Math.round(Math.hypot(bx - ax, by - ay, bz - az) / step));
    for (let i = 0; i <= n; i++) {
      const t = i / n, s = (t * arches) % 1, sag = dip * 4 * s * (1 - s);
      const b: Bulb = { x: ax + (bx - ax) * t, y: ay + (by - ay) * t, z: az + (bz - az) * t - sag, color: colors[i % colors.length], set: i % 3 === 0 ? 1 + (i % 2) : 0, owner: -1 };
      halos.push(b);
      if (withWire && i > 0) wire.push(halos[halos.length - 2], b);
    }
  };
  const pushSpiral = (x: number, y: number, g: number, z0: number, z1: number, r: number, colors: number[]) => {
    for (let i = 0; i < 14; i++) {
      const t = i / 13, a = t * Math.PI * 6;
      halos.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, z: g + z0 + (z1 - z0) * t, color: colors[i % colors.length], set: i % 3 === 0 ? 1 + (i % 2) : 0, owner: -1 });
    }
  };

  // 1. Busy/downtown street-lamp motifs — EVERY motif cantilevered cleanly OFF the pole on twin steel brackets!
  if (props) {
    const lampKind = STREET_PROPS.findIndex((s) => s.id === 'lamp');
    for (const p of props.list) {
      if (p.kind !== lampKind) continue;
      const zi = map.zoneAt(p.x, p.y);
      if (!ZONES[zi]?.busy) continue;
      const g = groundAt(p.x, p.y), turn = Math.atan2(-p.oy, p.ox);
      const theme = (zi + (Math.abs(p.ox) > 0.5 ? 0 : 1)) % 4;
      if (theme === 0) {
        motifs.push(
          { x: p.x + p.ox * 0.9, y: p.y + p.oy * 0.9, z: g + 4.55, angle: turn, w: 1.44, h: 1.44, id: 0 as HolidayMotifId },
          { x: p.x - p.ox * 0.62, y: p.y - p.oy * 0.62, z: g + 4.45, angle: turn, w: 0.88, h: 1.52, id: 1 as HolidayMotifId },
        );
        hw.push(
          { x: p.x, y: p.y, z: g + 4.55, angle: turn, sx: 1, kind: 'bracket' },
          { x: p.x, y: p.y, z: g + 4.45, angle: turn + Math.PI, sx: 0.72, kind: 'bracket' },
        );
        pushSpiral(p.x, p.y, g, 1.6, 3.6, 0.16, [0xffd27a, 0xfff0c4]);
      } else if (theme === 1) {
        motifs.push({ x: p.x + p.ox * 0.8, y: p.y + p.oy * 0.8, z: g + 4.65, angle: turn, w: 1.24, h: 1.98, id: 2 as HolidayMotifId });
        hw.push({ x: p.x, y: p.y, z: g + 4.65, angle: turn, sx: 0.88, kind: 'bracket' });
        pushSpiral(p.x, p.y, g, 1.6, 3.6, 0.16, [0xc8ecff, 0x6ec2ff, 0xffe4a0]);
      } else if (theme === 2) {
        // Cantilevered cleanly off the pole (+0.86 m) with twin brackets so the pole NEVER slices the tree!
        motifs.push({ x: p.x + p.ox * 0.86, y: p.y + p.oy * 0.86, z: g + 4.62, angle: turn, w: 1.38, h: 1.88, id: 3 as HolidayMotifId });
        hw.push({ x: p.x, y: p.y, z: g + 4.62, angle: turn, sx: 0.96, kind: 'bracket' });
        pushSpiral(p.x, p.y, g, 1.6, 3.6, 0.16, [0xff3a2a, 0xffe07a, 0x36ee70]);
      } else {
        motifs.push({ x: p.x + p.ox * 0.88, y: p.y + p.oy * 0.88, z: g + 4.55, angle: turn, w: 1.42, h: 1.42, id: 4 as HolidayMotifId });
        hw.push(
          { x: p.x, y: p.y, z: g + 4.55, angle: turn, sx: 0.98, kind: 'bracket' },
          { x: p.x, y: p.y, z: g, angle: turn, sx: 1, kind: 'poleWrap' },
        );
        pushSpiral(p.x, p.y, g, 1.55, 3.65, 0.19, [0xffdc8a, 0xfff2c8]);
      }
    }
  }

  // 2. Traffic-light mast-arm garlands, fairy lights & cleanly bracketed pole wreaths/starbursts.
  for (const s of props?.signals ?? signalPosts(city)) {
    const zi = map.zoneAt(s.x, s.y);
    if (!ZONES[zi]?.busy) continue;
    const g = groundAt(s.x, s.y), ox = -s.rx, oy = -s.ry, turn = Math.atan2(-oy, ox), reach = s.reach ?? 3;
    hw.push(
      { x: s.x, y: s.y, z: g, angle: turn, sx: reach, kind: 'armGarland' },
      { x: s.x, y: s.y, z: g + 4.88, angle: turn + Math.PI, sx: 0.92, kind: 'bracket' },
    );
    const armCols = zi % 2 === 0 ? [0xffd878, 0xfff2c4, 0xff3b2b] : [0xffe08a, 0x34ee72, 0xff3b2b];
    pushStrand(s.x + ox * 0.25, s.y + oy * 0.25, g + 6.46, s.x + ox * (reach - 0.1), s.y + oy * (reach - 0.1), g + 6.46, armCols, Math.max(2, Math.round(reach / 2.4)), 0.12, 0.55, false);
    motifs.push({ x: s.x - ox * 0.88, y: s.y - oy * 0.88, z: g + 4.88, angle: turn, w: 1.26, h: 1.26, id: (zi % 2 === 0 ? 4 : 5) as HolidayMotifId });
    pushSpiral(s.x, s.y, g, 1.85, 3.55, 0.18, [0xffd87a, 0xfff0c0]);
  }

  // 3. AAA Full-Span Downtown Over-Street Light Bridges — physically anchored to building walls OR Candy Cane poles!
  for (const seg of city.segs) {
    if (seg.alley || seg.trail || seg.bridge) continue;
    const h = seg.axis === 'h', mx = (seg.x0 + seg.x1) / 2, my = (seg.y0 + seg.y1) / 2;
    const zi = map.zoneAt(mx, my);
    if (!ZONES[zi]?.busy) continue;
    const lineList = h ? city.ys : city.xs;
    if (lineList.some((l) => l.rail && Math.abs(l.pos - (h ? seg.y0 : seg.x0)) < 18)) continue;
    const a = city.nodes[seg.a], b = city.nodes[seg.b];
    const lo = (h ? seg.x0 + a.wv / 2 : seg.y0 + a.wh / 2) + 14;
    const hi = (h ? seg.x1 - b.wv / 2 : seg.y1 - b.wh / 2) - 14;
    if (hi - lo < 12) continue;
    const count = Math.max(1, Math.min(3, Math.floor((hi - lo) / 30) + 1));
    const style = ((zi * 3 + (h ? 0 : 1) + (seg.lanes > 1 ? 2 : 0)) % 6) as HolidayBridgeId;
    const halfW = seg.width / 2, bridgeW = seg.width + 0.8, angle = h ? Math.PI / 2 : 0;
    const sx = h ? 0 : 1, sy = h ? 1 : 0;
    const strandCols = style === 1 || style === 5 ? [0xcceeff, 0xffffff, 0xffdf80] : style === 3 ? [0xff3a2c, 0x30ee72] : [0xffe088, 0xfff4d0, 0xff4636];

    for (let k = 0; k < count; k++) {
      const at = count === 1 ? (lo + hi) / 2 : lo + ((k + 0.5) / count) * (hi - lo);
      const cx = h ? at : seg.x0, cy = h ? seg.y0 : at, g = groundAt(cx, cy);
      const zCenter = g + 6.6, zHi = g + 7.45, zLo = g + 5.45;
      // Resolve physical anchor on BOTH sides: real masonry building wall, or tall Candy Cane holiday stanchion!
      const ends: { x: number; y: number }[] = [];
      for (const side of [-1, 1] as const) {
        const wallD = findWallAnchor(city, h, cx, cy, side, halfW, zHi - g);
        const dist = wallD ?? (halfW + 0.72);
        const ax = cx + sx * side * dist, ay = cy + sy * side * dist;
        const inwardAngle = Math.atan2(sy * side, -sx * side);
        if (wallD !== null) {
          hw.push(
            { x: ax, y: ay, z: zHi, angle: inwardAngle, sx: 1, kind: 'wallAnchor' },
            { x: ax, y: ay, z: zLo, angle: inwardAngle, sx: 1, kind: 'wallAnchor' },
          );
        } else {
          hw.push({ x: ax, y: ay, z: groundAt(ax, ay), angle: inwardAngle, sx: 1, kind: 'candyPole' });
        }
        ends.push({ x: ax, y: ay });
      }
      // Full-span AAA illuminated truss bridge quad + taut tension guy-cables all the way to both anchors!
      bridges.push({ x: cx, y: cy, z: zCenter, angle, w: bridgeW, h: 3.15, id: style });
      pushCable(ends[0].x, ends[0].y, zHi, ends[1].x, ends[1].y, zHi);
      pushCable(ends[0].x, ends[0].y, zLo, ends[1].x, ends[1].y, zLo);
      // Twinkling top-rail fairy bulbs spanning cleanly between the two curb edges.
      pushStrand(
        cx - sx * (bridgeW / 2), cy - sy * (bridgeW / 2), zHi + 0.08,
        cx + sx * (bridgeW / 2), cy + sy * (bridgeW / 2), zHi + 0.08,
        strandCols, 1, -0.26, 0.75, false,
      );
    }
  }

  // Batch-build instanced alpha-cutout quads (1 draw/patch) + hardware meshes.
  const pose = new THREE.Object3D(), quadGeo = new THREE.PlaneGeometry(1, 1);
  const addAtlasLayer = (items: QuadItem[], atlas: { texture: THREE.Texture; uvOf: (id: never) => [number, number, number, number] }, key: string) => {
    const mat = atlasMat(atlas.texture, key);
    for (const group of byTile(items, (m) => [m.x, m.y], PATCH).values()) {
      const gq = quadGeo.clone(), uvRects = new Float32Array(group.length * 4), mesh = new THREE.InstancedMesh(gq, mat, group.length);
      group.forEach((m, i) => {
        pose.position.set(m.x, m.z, m.y); pose.rotation.set(0, m.angle, 0); pose.scale.set(m.w, m.h, 1); pose.updateMatrix();
        mesh.setMatrixAt(i, pose.matrix); uvRects.set(atlas.uvOf(m.id as never), i * 4);
      });
      gq.setAttribute('aUvRect', new THREE.InstancedBufferAttribute(uvRects, 4));
      mesh.castShadow = false; mesh.receiveShadow = false; mesh.computeBoundingSphere(); mesh.matrixAutoUpdate = false;
      into.add(mesh);
    }
    return mat;
  };
  const motifMat = addAtlasLayer(motifs, holidayMotifAtlas(), 'holiday-street-motif');
  const bridgeMat = addAtlasLayer(bridges, holidayBridgeAtlas(), 'holiday-street-bridge');
  const hwGeos = buildHwGeos(), hwMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  for (const kind of ['poleWrap', 'bracket', 'armGarland', 'candyPole', 'wallAnchor'] as const) {
    for (const group of byTile(hw.filter((item) => item.kind === kind), (item) => [item.x, item.y], PATCH).values()) {
      const mesh = new THREE.InstancedMesh(hwGeos[kind], hwMat, group.length);
      group.forEach((item, i) => {
        pose.position.set(item.x, item.z, item.y); pose.rotation.set(0, item.angle, 0); pose.scale.set(item.sx, 1, 1); pose.updateMatrix();
        mesh.setMatrixAt(i, pose.matrix);
      });
      mesh.castShadow = kind === 'candyPole'; mesh.receiveShadow = true; mesh.computeBoundingSphere(); mesh.matrixAutoUpdate = false;
      into.add(mesh);
    }
  }
  let lastLit = -1;
  return (lit: number) => {
    if (Math.abs(lit - lastLit) <= 0.01) return;
    lastLit = lit; motifMat.emissiveIntensity = bridgeMat.emissiveIntensity = 0.2 + lit * 1.5;
  };
}
