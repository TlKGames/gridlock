import * as THREE from 'three';
import { moonVisibility, PLANETS, type NightSky } from '../../shared/nightSky';

// Transparent sky layers follow the stars. Depth-test at the far plane so a
// mountain, mast or building always wins, even beyond the sky sphere.
export class NightBodies {
  private moon: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private planets: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private positions = new THREE.BufferAttribute(new Float32Array(PLANETS.length * 3), 3);
  private light = new THREE.Vector3();
  private inverse = new THREE.Quaternion();

  constructor(scene: THREE.Scene) {
    // Slightly enlarged so a crescent is legible at 720p. The plane includes room for a soft halo.
    this.moon = new THREE.Mesh(new THREE.PlaneGeometry(38, 38), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: { lightDir: { value: this.light }, strength: { value: 0 }, dark: { value: 0 }, detail: { value: 0 } },
      vertexShader: `varying vec2 p;
        void main(){
          p = (uv - 0.5) * 4.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position.z = gl_Position.w;
        }`,
      fragmentShader: `varying vec2 p;
        uniform vec3 lightDir;
        uniform float strength, dark, detail;
        float basin(vec2 at, float r) {
          return 1.0 - smoothstep(r * 0.55, r, length(p - at));
        }
        float crater(vec2 cell) {
          vec2 seed = floor(cell);
          vec3 h = fract(sin(vec3(dot(seed, vec2(12.73, 63.21)), dot(seed, vec2(7.91, 28.4)), dot(seed, vec2(38.1, 17.8)))) * 43758.54);
          float radius = 0.07 + 0.23 * h.z * h.z;
          vec2 pit = (fract(cell) - 0.5 + (h.xy - 0.5) * (0.9 - 2.5 * radius)) / radius;
          float d = length(pit);
          float rim = smoothstep(0.65, 1.0, d) * (1.0 - smoothstep(1.0, 1.25, d));
          float shade = dot(pit, lightDir.xy);
          return step(0.34, h.z) * (rim * (0.2 + shade * 0.3) - (0.36 + shade * 0.6) * (1.0 - smoothstep(0.4, 1.0, d)));
        }
        void main(){
          float r = length(p);
          float edge = 1.0 - smoothstep(0.94, 1.04, r);
          vec3 normal = vec3(p, sqrt(max(0.0, 1.0 - r*r)));
          float sun = dot(normal, lightDir);
          float lit = smoothstep(-0.045, 0.06, sun);
          float seas = basin(vec2(-0.36, 0.26), 0.41) + basin(vec2(0.2, 0.06), 0.26)
                     + basin(vec2(0.49, 0.24), 0.22) + basin(vec2(-0.56, -0.13), 0.27);
          vec3 rock = vec3(1.0, 0.96, 0.83) * (0.82 + 0.75 * max(sun, 0.0) - 0.38 * seas);
          if (detail > 0.0 && r < 1.0) {
            vec2 surface = p * (1.0 + 0.25 * r*r);
            float pits = crater(surface * 4.1) + crater(surface * 9.7 + 2.3) + 0.65 * crater(surface * 23.7);
            rock *= mix(1.0, 0.81 + pits, detail);
          }
          float halo = 0.17 * dark * max(0.0, lightDir.z) * (1.0 - smoothstep(0.97, 2.0, r));
          vec3 color = mix(vec3(0.009, 0.013, 0.023), rock, lit * edge + (1.0 - edge));
          float alpha = mix(halo, mix(dark * 0.85, 1.0, lit), edge);
          gl_FragColor = vec4(color, strength * alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.moon.renderOrder = -7;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', this.positions);
    // Base apparent brightness and color, in PLANETS order. Steady points against twinkling stars.
    geo.setAttribute('tint', new THREE.Float32BufferAttribute([
      1, 0.9, 0.75,  1.8, 1.7, 1.48,  1.28, 0.48, 0.27,  1.5, 1.22, 0.92,  1, 0.82, 0.56,
    ], 3));
    this.planets = new THREE.Points(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
      uniforms: { strength: { value: 0 }, pixels: { value: 1 } },
      vertexShader: `attribute vec3 tint;
        varying vec3 colorOut;
        uniform float strength, pixels;
        void main(){
          float b = smoothstep(0.025, 0.21, position.y) * strength;
          colorOut = tint * b;
          gl_PointSize = pixels * (3.0 + 2.7 * tint.r);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position * 790.0, 1.0);
          gl_Position.z = gl_Position.w;
        }`,
      fragmentShader: `varying vec3 colorOut;
        void main(){
          float r = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(colorOut * (1.0 - smoothstep(0.05, 1.0, r)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.planets.renderOrder = -8;
    this.planets.frustumCulled = false;
    this.moon.visible = this.planets.visible = false;
    scene.add(this.planets, this.moon);
  }

  update(camera: THREE.Camera, sky: NightSky | undefined, night: number, grey: number, px: number, aperture = 0): void {
    this.moon.visible = this.planets.visible = false;
    if (!sky) return;
    const strength = moonVisibility(sky, grey) * (0.44 + 0.56 * night);
    if (strength > 0 && sky.moon.illuminated > 0.001) {
      const d = sky.moon.direction;
      this.moon.visible = true;
      this.moon.position.set(d.x, d.y, d.z).multiplyScalar(780).add(camera.position);
      this.moon.lookAt(camera.position);
      this.light.copy(sky.sun).applyQuaternion(this.inverse.copy(this.moon.quaternion).invert());
      this.moon.material.uniforms.strength.value = strength * THREE.MathUtils.smoothstep(sky.moon.illuminated, 0.001, 0.018);
      this.moon.material.uniforms.detail.value = THREE.MathUtils.smoothstep(aperture, 40, 150);
      this.moon.material.uniforms.dark.value = night;
    }
    const clear = THREE.MathUtils.smoothstep(night, 0.32, 0.95) * (1 - THREE.MathUtils.smoothstep(grey, 0, 0.47));
    if (clear <= 0) return;
    this.planets.visible = true;
    this.planets.position.copy(camera.position);
    this.planets.material.uniforms.strength.value = clear;
    this.planets.material.uniforms.pixels.value = px;
    for (let i = 0; i < sky.planets.length; i++) {
      const d = sky.planets[i].direction;
      this.positions.setXYZ(i, d.x, d.y, d.z);
    }
    this.positions.needsUpdate = true;
  }
}
