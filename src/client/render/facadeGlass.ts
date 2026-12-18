import * as THREE from 'three';

// The shell takes over only after the pane has reached the distant tint.
// Unlike a screen-door mask, transmission varies continuously as the eye moves.
export const STREET_GLASS = [11, 27] as const;
export const HALL_GLASS = [70, 120] as const;
export const paneNight = { value: 0 };

// Both sides of the detail switch sample the same shallow room. Project the
// view onto a recessed wall so reveals move as you walk past. Keep the low
// furniture band, warm light and shaded lintel even after geometry unloads.
export const ROOM_GLSL = /* glsl */ `
  vec3 roomView(vec2 uv, vec2 ray, float night) {
    float shift = ray.x / max(1., ray.y);
    float back = uv.x - .38 * clamp(shift, -2., 2.);
    float reveal = smoothstep(.46,.54,abs(back-.5));
    float shade = smoothstep(.02,.28,uv.y) * (1.-.46*smoothstep(.78,1.,uv.y));
    float furniture = (1.-smoothstep(.24,.30,uv.y)) * (1.-smoothstep(.25,.31,abs(back-.63)));
    float light = .54 + .46 * shade - .27 * reveal - .28 * furniture;
    vec3 wall = mix(vec3(.116,.162,.195),vec3(.152,.127,.103),night);
    vec3 jamb = mix(vec3(.16,.21,.24),vec3(.09,.104,.125),night);
    return mix(wall,jamb,reveal)*light + vec3(.008,.014,.023);
  }
`;

export function facadeGlass<T extends THREE.Material>(material: T, hall = false, swinging = false): T {
  const [near, far] = hall ? HALL_GLASS : STREET_GLASS;
  material.customProgramCacheKey = () => 'facade-pane-' + far + (swinging ? '-door' : '');
  material.onBeforeCompile = shader => {
    shader.uniforms.paneNight = paneNight;
    const varyings = 'varying vec2 paneUV; varying vec2 paneRay;\n';
    shader.vertexShader = varyings + shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      vec4 pane = vec4(transformed,1.);
      #ifdef USE_INSTANCING
        pane = instanceMatrix * pane;
        vec3 outward = normalize(mat3(modelMatrix) * instanceMatrix[2].xyz);
      #else
        vec3 outward = normalize(modelMatrix[2].xyz);
      #endif
      vec2 ray = cameraPosition.xz - (modelMatrix * pane).xz;
      paneUV = ${swinging ? 'vec2(.5)' : 'position.xy + vec2(.5,0.)'};
      paneRay = ${swinging ? 'vec2(0.,length(ray))' : 'vec2(dot(ray,vec2(outward.z,-outward.x)),dot(ray,outward.xz))'};
    `);
    shader.fragmentShader = varyings + ROOM_GLSL + 'uniform float paneNight;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', `
        float tint = paneRay.y > 0. ? smoothstep(${near}.,${far}.,length(paneRay)) : 0.;
        // Blend the complete view (glass + room), avoiding a second opacity
        // multiplication that would brighten the middle of the transition.
        float alpha = mix(diffuseColor.a,1.,tint);
        outgoingLight = mix(outgoingLight,roomView(paneUV,paneRay,paneNight),tint/max(alpha,.001));
        diffuseColor.a = alpha;
        #include <opaque_fragment>
      `);
  };
  return material;
}

// Local +Z faces the street. Looking out from inside always keeps clear glass.
export function paneYaw(horizontal: boolean, low: boolean): number {
  return horizontal ? (low ? Math.PI : 0) : (low ? -Math.PI/2 : Math.PI/2);
}
