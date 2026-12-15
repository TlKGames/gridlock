// After `vite build`: writes a brotli (.br) and a gzip (.gz) copy beside every text file in dist/
// (JavaScript, CSS, HTML, JSON, SVG, WebAssembly), so the server sends them compressed
// (server/httpFiles.ts encodedFile) without compressing on every request. The models (Draco),
// pictures (WebP, PNG) and sounds (Ogg) are compressed already and are left alone.
// `node scripts/compress.mjs [dir]`, default dist.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const ROOT = process.argv[2] ?? 'dist';
const TEXT = new Set(['.js', '.mjs', '.css', '.html', '.json', '.svg', '.wasm', '.txt', '.xml', '.webmanifest']);
/** Below this a compressed copy saves less than its own headers cost. */
const MIN = 1024;

let files = 0, before = 0, after = 0;
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) { walk(path); continue; }
    if (!TEXT.has(extname(name))) continue;
    const raw = readFileSync(path);
    if (raw.length < MIN) continue;
    const br = brotliCompressSync(raw, { params: {
      [constants.BROTLI_PARAM_QUALITY]: 11,
      [constants.BROTLI_PARAM_SIZE_HINT]: raw.length,
    } });
    writeFileSync(`${path}.br`, br);
    writeFileSync(`${path}.gz`, gzipSync(raw, { level: 9 }));
    files++; before += raw.length; after += br.length;
  }
};
walk(ROOT);
console.log(`compress: ${files} files, ${(before / 1048576).toFixed(1)} MB -> ${(after / 1048576).toFixed(1)} MB brotli`);
