import { ROOM_GLSL, STREET_GLASS, HALL_GLASS } from './facadeGlass';
import { PLAN_GLSL } from './facadePlan';
// Lambert material for instanced building masses: per-instance wall/roof colors, procedural
// facades (window grid, frames, floor bands, storefronts) that light up at night, and roof
// surfaces (gravel/tar for flat roofs, corrugated metal for industrial ones).
import * as THREE from 'three';
import { WORLD } from '../../shared/world/worldSpec';
import { FLOOR_H } from '../../shared/world/levels';
import { FINISH_FNS } from './buildingFinish';
import { SEASON_GLSL, seasonUniforms } from './seasonLook';

export interface BuildingUniforms { uNight: { value: number } }

export function buildingMaterial(plan?: THREE.DataTexture): { mat: THREE.MeshLambertMaterial; uniforms: BuildingUniforms } {
  const uniforms: BuildingUniforms = { uNight: { value: 0 } };
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  // Before glass and tar (WORLD.modern off): board roofs, clapboard, small sash windows, lamplight.
  if (!WORLD.modern) mat.defines = { OLD_ERA: '' };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = uniforms.uNight;
    sh.uniforms.uPlan = {value:plan??null};
    seasonUniforms(sh);
    // Interpolating the per-building seed can change the window hash within a single pane.
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aWall; attribute vec3 aRoof; attribute vec4 aWin; attribute vec4 aWallBases; attribute vec4 aDoor; attribute float aRear; attribute float aPad; attribute vec2 aRoomH; flat varying vec3 vPlan;
        varying vec3 vWall; varying vec3 vRoof; flat varying vec3 vWin; varying vec3 vGW; varying vec3 vGN;
        varying float vAcross; flat varying vec4 vFace; flat varying vec4 vEntry; flat varying float vSeed;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vWall = aWall; vRoof = aRoof; vEntry = aDoor; vSeed = aWin.y;
        bool side = abs(normal.x) > 0.5;
        int face = side ? (normal.x > 0.0 ? 1 : 3) : (normal.z > 0.0 ? 2 : 0);
        vWin = vec3(aWin.x, aWin.y + float(face) * 13.0, aWin.z);
        // Give the outer skin a small stand-off from the interior finish.
        // Offset shared corners identically on both faces and the roof.
        if (aRoomH.y>0.) {
          transformed.x += sign(position.x)*.009/max(.01,length(instanceMatrix[0].xyz));
          transformed.z += sign(position.z)*.009/max(.01,length(instanceMatrix[2].xyz));
        }
        vPlan = vec3(aRoomH,float(face));
        float width = side ? instanceMatrix[2].z : instanceMatrix[0].x;
        vAcross = ((side ? position.z : position.x) + 0.5) * width;
        vFace = vec4(width, instanceMatrix[3].y + instanceMatrix[1].y - aPad, aWallBases[face], float(face) == aWin.w ? 1.0 : 0.0);
        // Garage homes have independent front and kitchen doors. Only cut the opposite wall.
        if (aRear > 0.0 && side && abs(float(face) - aWin.w) == 2.0)
          vEntry = vec4(-1.0, aRear, -0.8, 2.11);
        vec4 gw = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vGW = gw.xyz; vGW.y -= aPad;
        vGN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        ${SEASON_GLSL}
        uniform float uNight; ${PLAN_GLSL}
        varying vec3 vWall; varying vec3 vRoof; flat varying vec3 vWin; varying vec3 vGW; varying vec3 vGN;
        varying float vAcross; flat varying vec4 vFace; flat varying vec4 vEntry; flat varying float vSeed;
        float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
        }
        ${ROOM_GLSL}
        ${FINISH_FNS}
        vec3 gWindowGlow = vec3(0.0);`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float kind = vWin.z;
          bool roof = vGN.y > 0.5;
          // How fine a wall's texture can be here before it shimmers (derivatives outside any branch).
          float aaU = 1.0 - smoothstep(0.012, 0.035, fwidth(abs(vGN.x) > 0.5 ? vGW.z : vGW.x));
          float aaV = 1.0 - smoothstep(0.012, 0.035, fwidth(vGW.y));
          // Behind a transparent aperture, never draw the other side of
          // a split mass or the nested shaft inside a tower podium.
          if (!roof && vPlan.x>0.0 && vFace.z>vGW.y) discard;
          float vDoor = vEntry.x;
          // Only the live door's own front face, between its hinges and below its lintel.
          if ((vFace.w > 0.5 || vEntry.z < 0.0) && vGW.y < vEntry.w && abs(vAcross - vEntry.y) < abs(vEntry.z)) discard;
          vec3 col;
          if (roof) {
            col = vRoof * 1.7;
            if (kind > 0.5 && kind < 1.5) {
              // Corrugated metal: fine ridges along the long axis.
              float ridge = 0.5 + 0.5 * sin((abs(vGN.x) > 0.5 ? vGW.z : vGW.x) * 6.0);
              col *= 0.88 + 0.12 * ridge;
            } else {
              float n = vnoise(vGW.xz * 0.35) * 0.6 + vnoise(vGW.xz * 2.1) * 0.4;
              col *= 0.82 + 0.3 * n;
            #ifdef OLD_ERA
              // A board roof: courses of planks, weathered unevenly.
              float run = abs(vGN.x) > 0.5 ? vGW.x : vGW.z;
              float course = floor(run / 0.32);
              col *= 0.86 + 0.18 * h21(vec2(course, floor((abs(vGN.x) > 0.5 ? vGW.z : vGW.x) / 2.4)));
              col *= 1.0 - 0.16 * step(0.86, fract(run / 0.32));
            #else
              // Tar seams.
              vec2 g = abs(fract(vGW.xz / 6.0) - 0.5);
              col *= 1.0 - 0.12 * step(0.485, max(g.x, g.y));
            #endif
            }
          } else {
            col = vWall;
            float u = abs(vGN.x) > 0.5 ? vGW.z : vGW.x;
            float v = vGW.y;
            float density = vWin.x;
            // Fit complete, centered bays to this wall. Density sets the spacing,
            // while occupancy only determines whether a finished pane is lit.
            float pitch = mix(5.8, 2.6, density);
            float bays = max(1.0, floor(vFace.x / pitch + 0.5));
            float bayWidth = vFace.x / bays;
            float bay = vAcross / bayWidth;
            float paneWidth = min(kind > 1.5 ? 1.3 : 1.65, bayWidth - 0.9);
            float floorH = kind > 1.5 && vPlan.y==0. ? min(2.8, vFace.y) : ${FLOOR_H};
            vec2 cell = vec2(floor(bay), floor(v / floorH));
            vec2 f = vec2(0.5 + (fract(bay) - 0.5) * bayWidth / max(0.1, paneWidth), fract(v / floorH));
            float bottom = cell.y * floorH;
            float fits = step(0.7, paneWidth) * step(0.101, density)
                       * step(vFace.z + 0.25, bottom + 0.24 * floorH)
                       * step(bottom + 0.88 * floorH + 0.15, vFace.y);
          #ifdef OLD_ERA
            // Clapboard siding: overlapping boards, each a little different.
            float board = floor(v / 0.26);
            col *= 0.9 + 0.12 * h21(vec2(board, floor(u / 4.0)));
            col *= 1.0 - 0.14 * step(0.82, fract(v / 0.26));
            // Small sash windows: dark panes, a timber frame darker than the wall, a muntin cross.
            float inWin = step(0.12, f.x) * step(f.x, 0.88) * step(0.3, f.y) * step(f.y, 0.78);
            float frame = step(0.06, f.x) * step(f.x, 0.94) * step(0.26, f.y) * step(f.y, 0.82) * (1.0 - inWin);
            float muntin = inWin * max(step(abs(f.x - 0.5), 0.015), step(abs(f.y - 0.54), 0.015));
            float wins = fits;
            float store = 0.0;
            vec3 glass = mix(vec3(0.04, 0.035, 0.03), vec3(0.16, 0.15, 0.13), 0.3 * h21(cell + 3.1));
            col = mix(col, col * 0.55, frame * wins);
            col = mix(col, glass, inWin * wins * 0.92);
            col = mix(col, col * 0.5, muntin * wins);
            // Lamplight: oil lamps, all warm.
            float lit = step(0.5, h21(cell + vWin.y * 7.0)) * inWin * wins * (1.0 - muntin);
            vec3 warm = mix(vec3(1.0, 0.66, 0.3), vec3(1.0, 0.74, 0.4), h21(cell * 1.3));
            gWindowGlow = warm * lit * uNight * 0.85;
          #else
            // What the wall is made of (buildingFinish.ts), and floor bands.
            int row = int(floor(max(0.0,v)/${FLOOR_H}));
            int first = int(vPlan.y);
            vec4 header=planAt(first);
            if(first>0 && header.x==0.0 && v<header.y)row=0;
            if(first>0 && row<=int(header.x)){
              vec3 index=planAt(first+1+4*row+int(vPlan.z)).xyz;
              // A recessed tower and its podium share the plan but not the wall plane.
              float plane = abs(vGN.x) > .5 ? vGW.x : vGW.z;
              if (abs(plane-index.z)>.025) index.y=0.;
              float localY=v-float(row)*${FLOOR_H};
              // Both halves of a stepped roof share one continuous finish.
              float seed=float(first);
              col=wallFinish(vWall,finishOf(vWall,seed,kind),u,v,u,seed,vFace.y,aaU,aaV);
              col*=1.0-.17*step(v,.28);
              for(int j=0;j<int(index.y);j++){
                vec4 slot=planAt(int(index.x)+j);
                float dx=min(u-slot.x,slot.y-u);
                if(dx<-.055)continue;
                bool door=slot.z<0.;
                float dy=min(localY-max(slot.z,0.),slot.w-localY);
                if(dy<-.055)continue;
                bool pair=door && mod(-slot.z,2.)>.5;
                float center=abs(u-.5*(slot.x+slot.y));
                if(min(dx,dy)<0.){col=vec3(.16,.17,.18);break;}
                // The near glass reaches its distant tint before the shell takes over.
                // Use the same mullion pitch as glazedWall even in the far view.
                float dist=length(cameraPosition.xz-vGW.xz);
                float reach=header.z>0. ? ${HALL_GLASS[1]+2}. : ${STREET_GLASS[1]+2}.;
                if(vPlan.x>0. && dist<(door ? 34. : reach)) discard;
                bool bar=(door?pair:slot.y-slot.x>(row==0?1.5:1.8))&&center<.04;
                if(!door && slot.y-slot.x>4.){
                  float pitch=(slot.y-slot.x)/round((slot.y-slot.x)/3.);
                  bar=abs(fract((u-slot.x)/pitch+.5)-.5)*pitch<.04;
                }
                bool wood=door && slot.z> -4.;
                col=wood?vec3(.19,.085,.038):vec3(.096,.145,.18);
                if(door && (min(dx,dy)<.065||bar))col=wood?vec3(.09,.045,.022):vec3(.27,.28,.27);
                else if(!door && (dx<(row==0?.08:.07)||dy<(row==0?.065:.06)||bar)){
                  int trim=int(header.w);
                  col=vec3((trim>>16)&255,(trim>>8)&255,trim&255)/255.;
                  if(row>0)col=dy<.06?vec3(.694,.694,.658):vec3(.098,.12,.141);
                  // Frame paint already receives scene lighting like the real mesh.
                  col/=mix(.6,1.,smoothstep(0.,3.5,v));
                }
                else if(!wood){
                  vec2 ray=cameraPosition.xz-vGW.xz;
                  vec2 view=vec2(dot(ray,vec2(vGN.z,-vGN.x)),dot(ray,vGN.xz));
                  float across=(u-slot.x)/(slot.y-slot.x);
                  if(vGN.z-vGN.x<0.)across=1.-across;
                  vec2 uv=door?vec2(.5):vec2(across,(localY-slot.z)/(slot.w-slot.z));
                  col=vec3(0.);
                  gWindowGlow=roomView(uv,door?vec2(0.,dist):view,uNight);
                }
                break;
              }
            }else{
              // No floor at this height: continue the cladding without
              // inventing another bank of windows or inaccessible doors.
              float seed=first>0 ? float(first) : vSeed;
              col=wallFinish(vWall,finishOf(vWall,seed,kind),u,v,u,seed,vFace.y,aaU,aaV);
            }
          #endif
            col *= mix(0.6, 1.0, smoothstep(0.0, 3.5, v));
          }
          // Snow lying on the roof (seasonLook.ts).
          if (roof && uSnowCover > 0.0) col = mix(col, SNOW, snowAt(vGW.xz, 0.0));
          // And drifted against its walls (roadSnowLook.ts).
          else if (uSnowCover > 0.0) col = mix(col, SNOW, snowBanked(vGW));
          diffuseColor.rgb = col;
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += gWindowGlow;`);
  };
  return { mat, uniforms };
}
