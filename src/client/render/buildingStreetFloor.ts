// The street floor of a building as you see it from the sidewalk (the building shader,
// render/buildingMaterial.ts): a darker stone plinth all round with a cap; on the street front the
// door (the lot's own, render/cityMeshes.ts `aDoor`): glazed double doors with a push bar and a
// transom over them on shops and offices, lit from the lobby at night; a paneled timber door with a
// brass knob on a house; and on a warehouse, roller shutters along the front, and on a long front its
// office at the first bay. From above none of it shows: it's all on the walls' lowest few meters.
import { FLOOR_H } from '../../shared/world/levels';

/** A warehouse front's office (its first 9 m bay, when three or more shutters fit after it; the
 *  kit, render/industrialKit.ts, puts the canopy over the door and leaves the bay's hood out): a
 *  glazed aluminum door at 1.9 m, a ribbon of four windows from 3.2 m to 8.4 m, and on a shed 8.5 m
 *  or taller, the upstairs office's six. A few offices are lit at night, the door from the lobby. */
const OFFICE = /* glsl */ `
  float s = vAcross;
  vec3 alu = vec3(0.15, 0.16, 0.17), pane = vec3(0.07, 0.09, 0.11) + 0.05 * vnoise(vec2(s * 0.4, v * 0.7));
  float dx = abs(s - 1.9);
  float leaf = step(dx, 0.5) * step(v, 2.2);
  float dframe = step(dx, 0.58) * step(v, 2.3) * (1.0 - leaf);
  float stile = leaf * max(step(0.42, dx), step(v, 0.12));
  float bar = leaf * step(abs(v - 1.0), 0.025) * step(dx, 0.36);
  float rib = step(3.2, s) * step(s, 8.4) * step(1.0, v) * step(v, 2.3);
  float ribF = step(3.12, s) * step(s, 8.48) * step(0.94, v) * step(v, 2.36) * (1.0 - rib);
  float ribM = rib * step(abs(fract((s - 3.2) / 1.3 + 0.5) - 0.5) * 1.3, 0.035);
  float sill = step(3.05, s) * step(s, 8.55) * step(0.86, v) * step(v, 0.94);
  float upper = step(8.5, vFace.y) * step(0.8, s) * step(s, 8.4) * step(4.0, v) * step(v, 5.2);
  float upF = step(8.5, vFace.y) * step(0.72, s) * step(s, 8.48) * step(3.94, v) * step(v, 5.26) * (1.0 - upper);
  float upM = upper * step(abs(fract((s - 0.8) / 1.2667 + 0.5) - 0.5) * 1.2667, 0.035);
  float glazed = max(leaf - stile - bar, max(rib - ribM, upper - upM));
  col = mix(col, pane, glazed);
  col = mix(col, alu, min(1.0, dframe + stile + ribF + ribM + upF + upM));
  col = mix(col, vec3(0.7, 0.72, 0.74), bar);
  col = mix(col, vec3(0.55, 0.54, 0.5), sill);
  float onR = step(0.55, h21(vec2(floor((s - 3.2) / 1.3), vWin.y + 4.4)));
  float onU = step(0.6, h21(vec2(floor((s - 0.8) / 1.2667), vWin.y + 5.1)));
  lit = max(lit, (leaf - stile - bar) * 0.3 + (onR * (rib - ribM) + onU * (upper - upM)) * 0.5);
`;

/** GLSL, inside the modern facade branch: reads and changes `col` and `lit`. */
export const STREET_FLOOR = /* glsl */ `
  {
    bool street = vFace.z < 0.5 && v < ${FLOOR_H};
    if (street) {
      float stone = 0.9 + 0.2 * vnoise(vec2(u * 3.0, v * 9.0));
      col = mix(col, col * 0.6 * stone, step(v, 0.45));
      col *= 1.0 - 0.25 * step(abs(v - 0.46), 0.02);
    }
    bool front = street && vFace.w > 0.5;
    bool shed = kind > 0.5 && kind < 1.5;
    if (shed && vFace.z < 0.5) {
      // A shed's high strip of windows under the eaves, all round, a few lit at night.
      float top = vFace.y - 1.4, pane = step(0.12, fract(vAcross / 4.0)) * step(fract(vAcross / 4.0), 0.88);
      float clere = pane * step(top - 0.8, v) * step(v, top) * step(6.0, vFace.y);
      col = mix(col, vec3(0.1, 0.12, 0.14), clere);
      lit = max(lit, clere * step(0.6, h21(vec2(floor(vAcross / 4.0), vWin.y))));
      // A steel fire door every 30 m along the other walls.
      float fd = fract((vAcross + 11.0) / 30.0) * 30.0;
      float door = (1.0 - vFace.w) * step(fd, 1.0) * step(v, 2.15);
      col = mix(col, vec3(0.2, 0.3, 0.26), door);
      col = mix(col, vec3(0.6, 0.62, 0.6), door * step(abs(v - 1.0), 0.03) * step(0.15, fd) * step(fd, 0.85));
    }
    if (shed && vFace.z < 0.5 && vFace.w > 0.5) {
      // A warehouse front, to the hoods and above: roller shutters every 9 m (only whole ones, as
      // the kit hangs a hood over each), ribbed steel in a dark steel frame; or the office bay.
      float bays = floor((vFace.x - 6.55) / 9.0) + 1.0, k = floor(vAcross / 9.0);
      if (bays >= 3.0 && k < 0.5) {
        ${OFFICE}
      } else if (k < bays) {
        float r = fract(vAcross / 9.0) * 9.0;
        float inR = step(2.6, r) * step(r, 6.4) * step(v, 3.8);
        float edge = step(2.45, r) * step(r, 6.55) * step(v, 3.95) * (1.0 - inR);
        vec3 shutter = vec3(0.46, 0.48, 0.5) * (0.84 + 0.16 * step(0.5, fract(v / 0.12)));
        col = mix(col, shutter, inR);
        col = mix(col, vec3(0.17, 0.18, 0.19), edge);
      }
    } else if (front && vDoor >= 0.0) {
      float dx = abs(vAcross - vDoor);
      bool house = kind > 1.5;
      float w = house ? 0.48 : 0.8, h = house ? 2.1 : 2.4;
      float leaf = step(dx, w) * step(v, h);
      float frame = step(dx, w + 0.09) * step(v, h + 0.09) * (1.0 - leaf);
      if (house) {
        // The window grid may put a pane where the door goes: plain wall round the door instead.
        float paneOff = abs(cell.x + 0.5 - vDoor / bayWidth) * bayWidth;
        float clear = step(paneOff, paneWidth * 0.5 + w + 0.15) * step(cell.y, 0.5) * step(0.46, v);
        col = mix(col, wallTex, clear);
        lit *= 1.0 - clear;
        vec3 wood = vec3(0.2, 0.12, 0.07) * (0.85 + 0.2 * vnoise(vec2(dx * 8.0, v * 2.0)));
        float panel = step(0.1, w - dx) * (step(0.2, v) * step(v, 0.95) + step(1.15, v) * step(v, 1.95));
        col = mix(col, wood * (1.0 + 0.2 * panel), leaf);
        col = mix(col, vec3(0.84, 0.83, 0.79), frame);
        float knob = step(length(vec2(dx - (w - 0.09), v - 1.0)), 0.035) * leaf;
        col = mix(col, vec3(0.75, 0.6, 0.25), knob);
      } else {
        float transom = step(dx, w) * step(h + 0.09, v) * step(v, h + 0.5);
        float tframe = step(dx, w + 0.09) * step(h, v) * step(v, h + 0.59) * (1.0 - transom);
        // Its stiles, the two leaves meeting in the middle, and a kick plate.
        float stile = leaf * min(1.0, step(w - 0.07, dx) + step(dx, 0.03) + step(v, 0.14));
        float bar = leaf * step(abs(v - 1.0), 0.025) * step(0.1, dx) * step(dx, w - 0.12);
        vec3 dark = vec3(0.05, 0.06, 0.07);
        col = mix(col, dark, leaf);
        col = mix(col, dark * 1.5, transom);
        col = mix(col, vec3(0.36, 0.39, 0.41), min(1.0, frame + tframe + stile));
        col = mix(col, vec3(0.72, 0.74, 0.76), bar);
        // Dimmer than the display windows, so the doors still read as doors at night.
        lit = mix(lit, (leaf - stile - bar) * 0.4 + transom * 0.5, max(leaf, transom));
        // A warm lintel and two short downlit returns outline the opening at night.
        float reveal = frame * step(h - 0.55, v);
        col = mix(col, vec3(0.88, 0.67, 0.32), reveal);
        lit = mix(lit, 0.0, min(1.0, frame + tframe)) + reveal * 0.9;
      }
    }
  }
`;
