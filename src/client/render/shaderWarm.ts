// Start compiling programs before driving brings them into view for the first time.
import * as THREE from 'three';
import { hedgeMaterial } from './hedgeLook';
import { OverheadFade } from './overheadFade';
import { withSnow } from './seasonLook';
import { xray } from './xray';
import type { SnowTracks } from './snowTracks';
import { texturesIn } from './sceneTextures';
import { animatedPedMaterial } from './pedestrianBody';
import { spinMesh, wheelSpin } from './wheelSpin';

const nextFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

/** Start each shader pass separately. Poll completion before asking Three for the
 *  uniform locations that would otherwise stall its first draw. */
export async function warmShaders(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, tracks: SnowTracks): Promise<(samples: THREE.Group) => void> {
  // Keep the same representative materials for all presets. Creating new ones on
  // each change would keep increasing Three's program reference counts.
  const spin = wheelSpin(), wheels = spinMesh(new THREE.BufferGeometry(), spin);
  const moving = later(wheels), casters = shadows(spin.depth), driver = driverSamples(wheels);
  function prepareTargets(): void {
    const target = new THREE.WebGLRenderTarget(1, 1), was = renderer.getRenderTarget(), fog = scene.fog;
    try {
      renderer.setRenderTarget(target);
      scene.fog = null;
      tracks.prepare(renderer);
      if (renderer.shadowMap.enabled) renderer.compile(casters, camera, scene);
    } finally {
      scene.fog = fog;
      renderer.setRenderTarget(was);
      target.dispose();
    }
  }
  // A live preset switch changes the program key even for materials outside the
  // current view. Kick off compilation now, without waiting for uniform reads
  // or uploading the city's artwork a second time.
  function preparePreset(samples: THREE.Group): void {
    // Same lighting and output target. Let Three gather the city's lights once.
    samples.children.push(...moving.children, ...driver.children);
    renderer.compile(samples, camera, scene);
    xray.prepare(renderer, camera, wheels);
    prepareTargets();
  }

  await nextFrame();
  renderer.compile(scene, camera);
  await nextFrame();
  renderer.compile(moving, camera, scene);
  xray.prepare(renderer, camera, wheels);
  await nextFrame();
  prepareTargets();

  const gl = renderer.getContext();
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  // Queue the driver-only variants behind startup work. Do not wait for their
  // uniforms before showing the city. The driver can compile them in parallel
  // while the original program set settles and the canvas uploads finish.
  const startup = [...(renderer.info.programs ?? [])];
  renderer.compile(driver, camera, scene);
  const deadline = performance.now() + 10000;
  let slice = performance.now();
  for (const program of startup) {
    while (parallel && program.usedTimes > 0 && performance.now() < deadline &&
      !gl.getProgramParameter(program.program, parallel.COMPLETION_STATUS_KHR)) await nextFrame();
    if (gl.isContextLost()) return preparePreset;
    if (program.usedTimes > 0) program.getUniforms();
    if (performance.now() - slice >= 6) {
      await nextFrame();
      slice = performance.now();
    }
  }

  // Upload canvas artwork in small batches, without changing the live HUD canvas.
  let pixels = 0;
  for (const texture of texturesIn(scene)) {
    const image = texture.image;
    if (!(image instanceof HTMLCanvasElement) || texture.isRenderTargetTexture) continue;
    renderer.initTexture(texture);
    pixels += image.width * image.height;
    if (pixels >= 2_000_000 || performance.now() - slice >= 6) {
      await nextFrame();
      slice = performance.now();
      pixels = 0;
    }
  }
  return preparePreset;
}

/** First-person entry on the recorded Bayhaven drive. Only shader features
 *  matter here. No live vehicle, canvas allocation, texture upload or draw.
 *  Three compiles both faces for transparent double-sided materials. */
function driverSamples(wheels: ReturnType<typeof spinMesh>): THREE.Group {
  const samples = new THREE.Group(), geo = wheels.geometry;
  const fade = new OverheadFade(), map = new THREE.Texture();
  map.colorSpace = THREE.SRGBColorSpace;
  const paint = () => new THREE.MeshStandardMaterial({ vertexColors: true });
  for (const source of [
    withSnow(paint(), 0.15), paint(), wheels.material, new THREE.MeshLambertMaterial({ vertexColors: true }),
  ]) samples.add(new THREE.Mesh(geo, fade.material(source)));

  const hedge = new THREE.InstancedMesh(geo, hedgeMaterial(), 1);
  hedge.setColorAt(0, new THREE.Color());
  // tintPanes stores opacity in a fourth channel. RGB would warm a different
  // program on both sides of the window.
  const tinted = new THREE.BufferGeometry();
  tinted.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1], 4));
  const pane = { transparent: true, side: THREE.DoubleSide, depthWrite: false } as const;
  samples.add(hedge,
    new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, toneMapped: false })), // instruments
    new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ transparent: true })), // distant glass
    new THREE.Mesh(tinted, new THREE.MeshStandardMaterial({ ...pane, vertexColors: true })),
    new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ ...pane, map }))); // windscreen
  return samples;
}

/** Programs first needed while driving: turning wheels and distant articulated pedestrians. */
function later(wheels: THREE.Mesh): THREE.Scene {
  const s = new THREE.Scene();
  wheels.castShadow = wheels.receiveShadow = true;
  s.add(wheels, new THREE.SkinnedMesh(new THREE.BufferGeometry(), animatedPedMaterial));
  return s;
}

/** The sun's shadow of anything textured: three's own depth material with the caster's map, turned
 *  to the side the shadow pass draws (front faces cast from their backs, double-sided from both),
 *  for single meshes and instanced ones, tinted or not. */
function shadows(wheelDepth: THREE.MeshDepthMaterial): THREE.Scene {
  const s = new THREE.Scene(), geo = new THREE.BufferGeometry(), map = new THREE.Texture();
  // PCF and PCFSoft both draw the back of each front-facing tire. Match
  // Three's shadow pass, including the actual wheel-turn vertex transform.
  wheelDepth.side = THREE.BackSide;
  s.add(new THREE.Mesh(geo, wheelDepth));
  for (const side of [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide]) {
    const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, side });
    const tinted = new THREE.InstancedMesh(geo, mat, 1);
    tinted.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
    s.add(new THREE.Mesh(geo, mat), new THREE.InstancedMesh(geo, mat, 1), tinted);
  }
  return s;
}
