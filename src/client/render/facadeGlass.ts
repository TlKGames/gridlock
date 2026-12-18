import * as THREE from 'three';

// The shell takes over only after the pane has reached the distant tint.
// Unlike a screen-door mask, transmission varies continuously as the eye moves.
export const STREET_GLASS = [12, 23] as const;
export const HALL_GLASS = [70, 120] as const;
export const paneNight = { value: 0 };

export function facadeGlass<T extends THREE.Material>(material: T, hall = false, swinging = false): T {
  const [near, far] = hall ? HALL_GLASS : STREET_GLASS;
  material.customProgramCacheKey = () => 'facade-pane-' + far + (swinging ? '-door' : '');
  material.onBeforeCompile = shader => {
    shader.uniforms.paneNight = paneNight;
    shader.vertexShader = 'varying vec3 toPane;\n' + shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      vec4 pane = vec4(transformed,1.);
      #ifdef USE_INSTANCING
        pane = instanceMatrix * pane;
        vec3 outward = normalize(mat3(modelMatrix) * instanceMatrix[2].xyz);
      #else
        vec3 outward = normalize(modelMatrix[2].xyz);
      #endif
      vec2 ray = cameraPosition.xz - (modelMatrix * pane).xz;
      toPane = vec3(ray, ${swinging ? '1.' : 'dot(ray, outward.xz)'});
    `);
    shader.fragmentShader = 'varying vec3 toPane; uniform float paneNight;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', `
        float tint = toPane.z > 0. ? smoothstep(${near}.,${far}.,length(toPane.xy)) : 0.;
        outgoingLight = mix(outgoingLight, vec3(.065,.098,.122) + paneNight*vec3(.34,.23,.12), tint);
        diffuseColor.a = mix(diffuseColor.a,1.,tint);
        #include <opaque_fragment>
      `);
  };
  return material;
}

// Local +Z faces the street. Looking out from inside always keeps clear glass.
export function paneYaw(horizontal: boolean, low: boolean): number {
  return horizontal ? (low ? Math.PI : 0) : (low ? -Math.PI/2 : Math.PI/2);
}
