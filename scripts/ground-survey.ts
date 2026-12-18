import assert from 'node:assert/strict';
import * as T from 'three';
import { generateCity, CityMap } from '../src/shared/world/city';
import { reliefOf } from '../src/shared/world/districtRelief';
import { streetGround } from '../src/client/render/streetGround';
import { withGroundDetail } from '../src/client/render/groundDetail';

// Tiles containing the largest bends in each of the four seed 1337 audit runs.
for (const [elevation, i, j] of [[0,35,2], [20,37,8], [65,37,8], [100,34,15]]) {
  const city = generateCity(1337, { landscape: { elevation, coast: 100, river: 100 }, suburbanLayout: 2 });
  const district = reliefOf(city)!;
  const map = new CityMap(city);
  let peak = 0, count = 0;
  for (let x = i - 1; x <= i + 1; x++) for (let y = j - 1; y <= j + 1; y++) {
    const geo = streetGround(map, x * 64, y * 64, 64);
    if (!geo) continue;
    const { position, surveyOffset } = geo.attributes;
    if (surveyOffset) assert.equal(surveyOffset.count, position.count);
    for (let k = 0; k < position.count; k++) {
      const wx = position.getX(k) + x * 64 + 32, wy = position.getZ(k) + y * 64 + 32;
      const dx = surveyOffset?.getX(k) ?? 0, dy = surveyOffset?.getY(k) ?? 0;
      const u = wx - dx, v = wy - dy;
      const bent = district.transform(u, v);
      assert.ok(Math.hypot((bent?.x ?? u) - wx, (bent?.y ?? v) - wy) < 0.001);
      peak = Math.max(peak, Math.hypot(dx, dy));
      count++;
    }
    geo.dispose();
  }
  assert.ok(peak > 1.4, 'missing road bend at elevation ' + elevation);
  console.log(elevation, count, 'vertices checked, largest offset', peak);
}

const overview = { tex: new T.Texture(), time: { value: 0 }, bounds: new T.Vector4() };
const keys = new Set<string>();
for (const bent of [false, true]) {
  const mat = withGroundDetail(new T.MeshLambertMaterial(), overview, false, false, null, undefined, false, bent);
  keys.add(mat.customProgramCacheKey());
  const shader = { ...T.ShaderLib.lambert, uniforms: {} } as Parameters<typeof mat.onBeforeCompile>[0];
  mat.onBeforeCompile(shader, {} as T.WebGLRenderer);
  assert.equal(shader.vertexShader.includes('vGroundSurvey = vGroundW.xz - surveyOffset'), bent);
  assert.equal(shader.fragmentShader.includes('uvCity = (vGroundSurvey -'), bent);
  assert.ok(shader.fragmentShader.includes('distance(cameraPosition.xz, vGroundW.xz)'));
}
assert.equal(keys.size, 2);
