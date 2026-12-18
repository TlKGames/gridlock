// Check the shared Blender exports with the game's Draco decoder. After rebuilding
// art, use node scripts/clean-models.mjs --write to repair them, then run without flags.
// Deliberately limited to these static, indexed POSITION + NORMAL glTF primitives.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const write = process.argv.includes('--write');
const directory = fileURLToPath(new URL('../src/client/models/', import.meta.url));
const lib = dirname(createRequire(import.meta.url).resolve('three/examples/jsm/libs/draco/gltf/draco_decoder.wasm'));
const load = (file, name) => runInNewContext(readFileSync(join(lib, file), 'utf8') + '\n' + name,
  { TextDecoder, WebAssembly, console, setTimeout, clearTimeout });
const D = await load('draco_wasm_wrapper.js', 'DracoDecoderModule')({ wasmBinary: readFileSync(join(lib, 'draco_decoder.wasm')) });
const E = write && load('draco_encoder.js', 'DracoEncoderModule')();

function decode(bytes, quantized = false) {
  const decoder = new D.Decoder(), mesh = new D.Mesh(), tmp = new D.DracoFloat32Array(), face = new D.DracoInt32Array();
  try {
    if (quantized) decoder.SkipAttributeTransform(D.POSITION);
    const status = decoder.DecodeArrayToMesh(bytes, bytes.length, mesh);
    assert(status.ok(), status.error_msg());
    assert.equal(mesh.num_attributes(), 2);
    function attribute(id) {
      assert(decoder.GetAttributeFloatForAllPoints(mesh, decoder.GetAttributeByUniqueId(mesh, id), tmp));
      assert.equal(tmp.size(), mesh.num_points() * 3);
      const data = new Float32Array(tmp.size());
      for (let i = 0; i < data.length; i++) data[i] = tmp.GetValue(i);
      assert(data.every(Number.isFinite));
      return data;
    }
    const position = attribute(0);
    if (quantized) {
      const q = new D.AttributeQuantizationTransform();
      try {
        assert(q.InitFromAttribute(decoder.GetAttributeByUniqueId(mesh, 0)));
        return { position, bits: q.quantization_bits(), transform: [q.min_value(0), q.min_value(1), q.min_value(2), q.range()] };
      } finally { D.destroy(q); }
    }
    const normal = attribute(1), indices = [];
    for (let i = 0; i < mesh.num_faces(); i++) {
      decoder.GetFaceFromMesh(mesh, i, face);
      indices.push(face.GetValue(0), face.GetValue(1), face.GetValue(2));
    }
    return { position, normal, indices };
  } finally {
    for (const object of [face, tmp, mesh, decoder]) D.destroy(object);
  }
}

// No epsilon. Tiny but real surfaces must survive, including wheel and cabin detail.
function usable({ position: p, indices }) {
  const keep = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2];
    assert(a >= 0 && a < p.length && b >= 0 && b < p.length && c >= 0 && c < p.length);
    const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2];
    const r = p[c] - p[a], s = p[c + 1] - p[a + 1], t = p[c + 2] - p[a + 2];
    if (y * t !== z * s || z * r !== x * t || x * s !== y * r) keep.push(indices[i], indices[i + 1], indices[i + 2]);
  }
  assert(keep.length, 'Empty primitive would lose a material slot');
  return keep;
}

// Draco can permute faces and rotate their starting corner. Compare the multiset
// of oriented triangles bit for bit, including each corner's original normal.
function triangles({ position, normal, indices }) {
  const p = new Uint32Array(position.buffer), n = new Uint32Array(normal.buffer);
  const corners = [];
  for (let i = 0; i < p.length; i += 3) corners.push(p.subarray(i, i + 3).join(',') + ',' + n.subarray(i, i + 3).join(','));
  const faces = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = corners[indices[i]], b = corners[indices[i + 1]], c = corners[indices[i + 2]];
    faces.push((a < b && a < c ? [a, b, c] : b < c ? [b, c, a] : [c, a, b]).join(':'));
  }
  return faces.sort();
}

function encode(source, { indices, normal }) {
  const { position, bits, transform } = decode(source, true);
  const builder = new E.MeshBuilder(), encoder = new E.Encoder(), mesh = new E.Mesh(), out = new E.DracoInt8Array();
  try {
    builder.AddFacesToMesh(mesh, indices.length / 3, Uint32Array.from(indices));
    builder.AddFloatAttributeToMesh(mesh, E.POSITION, position.length / 3, 3, position);
    builder.AddFloatAttributeToMesh(mesh, E.NORMAL, normal.length / 3, 3, normal);
    encoder.SetSpeedOptions(3, 3);
    encoder.SetEncodingMethod(E.MESH_EDGEBREAKER_ENCODING);
    encoder.SetAttributeQuantization(E.NORMAL, 10);
    // This encoder rounds explicit float offsets. Encode the original integer
    // grid directly, then replace its unique identity transform with the original
    // four floats. A different codec format or any changed triangle fails closed.
    const range = 2 ** bits - 1;
    encoder.SetAttributeExplicitQuantization(E.POSITION, bits, 3, [0, 0, 0], range);
    const length = encoder.EncodeMeshToDracoBuffer(mesh, out);
    assert(length > 0);
    const bytes = Buffer.alloc(length);
    for (let i = 0; i < length; i++) bytes[i] = out.GetValue(i);
    const marker = Buffer.alloc(17);
    marker.writeFloatLE(range, 12);
    marker[16] = bits;
    const offset = bytes.indexOf(marker);
    assert(offset >= 0 && bytes.lastIndexOf(marker) === offset, 'Unexpected Draco transform');
    transform.forEach((value, i) => bytes.writeFloatLE(value, offset + 4 * i));
    return bytes;
  } finally {
    for (const object of [out, mesh, encoder, builder]) E.destroy(object);
  }
}

const padding = (bytes, fill = 0) => Buffer.alloc((-bytes.length) & 3, fill);
function pack(json, blocks) {
  let size = 0;
  const chunks = [];
  blocks.forEach((block, i) => {
    const pad = padding(block);
    Object.assign(json.bufferViews[i], { byteOffset: size, byteLength: block.length });
    size += block.length + pad.length;
    chunks.push(block, pad);
  });
  json.buffers[0].byteLength = size;
  const text = Buffer.from(JSON.stringify(json)), spaces = padding(text, 32);
  const length = text.length + spaces.length;
  const words = (...ns) => {
    const b = Buffer.alloc(4 * ns.length);
    ns.forEach((n, i) => b.writeUInt32LE(n, i * 4));
    return b;
  };
  return Buffer.concat([words(0x46546c67, 2, 28 + length + size, length, 0x4e4f534a), text, spaces,
    words(size, 0x004e4942), ...chunks]);
}

function processFile(file, input) {
  assert.equal(input.readUInt32LE(0), 0x46546c67);
  assert.equal(input.readUInt32LE(4), 2);
  assert.equal(input.readUInt32LE(8), input.length);
  const end = 20 + input.readUInt32LE(12), json = JSON.parse(input.toString('utf8', 20, end));
  assert.equal(input.readUInt32LE(16), 0x4e4f534a);
  assert.equal(input.readUInt32LE(end + 4), 0x004e4942);
  assert.equal(end + 8 + input.readUInt32LE(end), input.length);
  assert.equal(json.buffers.length, 1);
  assert(!json.images && !json.animations && !json.skins);
  const blocks = [], updated = [], byKey = new Map();
  // Blender shares accessor descriptions between unrelated primitives. Split
  // counts that now differ without mutating another primitive's descriptor.
  function accessor(id, count) {
    const old = json.accessors[id];
    assert(old.bufferView === undefined && !old.sparse);
    const entry = { ...old, count }, key = JSON.stringify(entry);
    if (!byKey.has(key)) byKey.set(key, updated.push(entry) - 1);
    return byKey.get(key);
  }
  let total = 0, removed = 0, stale = 0;
  for (const mesh of json.meshes) for (const p of mesh.primitives) {
    const ext = p.extensions.KHR_draco_mesh_compression, id = ext.bufferView, view = json.bufferViews[id];
    assert.deepEqual(ext.attributes, { POSITION: 0, NORMAL: 1 });
    assert.equal(p.mode ?? 4, 4);
    assert(!p.targets && !blocks[id] && view.buffer === 0);
    const start = end + 8 + (view.byteOffset ?? 0);
    const bytes = input.subarray(start, start + view.byteLength);
    assert.equal(bytes.length, view.byteLength);
    let geometry = decode(bytes);
    const vertices = geometry.position.length / 3;
    if (json.accessors[p.indices].count !== geometry.indices.length ||
        json.accessors[p.attributes.POSITION].count !== vertices || json.accessors[p.attributes.NORMAL].count !== vertices) stale++;
    const indices = usable(geometry);
    total += geometry.indices.length / 3;
    removed += (geometry.indices.length - indices.length) / 3;
    blocks[id] = bytes;
    if (write && indices.length !== geometry.indices.length) {
      const cleaned = { ...geometry, indices };
      blocks[id] = encode(bytes, cleaned);
      geometry = decode(blocks[id]);
      assert.deepEqual(triangles(geometry), triangles(cleaned), file + ' ' + mesh.name);
    }
    p.indices = accessor(p.indices, geometry.indices.length);
    p.attributes.POSITION = accessor(p.attributes.POSITION, geometry.position.length / 3);
    p.attributes.NORMAL = accessor(p.attributes.NORMAL, geometry.normal.length / 3);
  }
  assert.equal(blocks.filter(Boolean).length, json.bufferViews.length);
  console.log(file, { triangles: total, zeroArea: removed, staleCounts: stale });
  if (!removed && !stale) return;
  if (!write) { process.exitCode = 1; return; }
  json.accessors = updated;
  return pack(json, blocks);
}

// Validate every asset before overwriting any of them.
const changes = [];
for (const name of readdirSync(directory).filter(f => f.endsWith('.glb')).sort()) {
  const path = join(directory, name), output = processFile(name, readFileSync(path));
  if (output) changes.push({ path, output });
}
for (const { path, output } of changes) writeFileSync(path, output);
