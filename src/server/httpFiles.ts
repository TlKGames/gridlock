// Shared filesystem boundaries for static assets and streamed audio.
import { createReadStream, existsSync, realpathSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream';

function inside(root: string, file: string): boolean {
  const rel = relative(root, file);
  return rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel);
}

/** Null for escapes, including a sibling with the same prefix or an existing external symlink.
 *  Invalid URL encoding throws to the HTTP boundary, which answers 400. */
export function staticFile(root: string, pathname: string): string | null {
  root = resolve(root);
  const file = resolve(join(root, decodeURIComponent(pathname)));
  if (!inside(root, file)) return null;
  if (existsSync(file) && !inside(realpathSync(root), realpathSync(file))) return null;
  return file;
}

/** A vanished/unreadable file or an aborted client destroys only this stream and response.
 *  pipeline installs error listeners on both ends, including errors after headers were sent. */
export function pipeFile(res: ServerResponse, file: string, range?: { start: number; end: number }): void {
  pipeline(createReadStream(file, range), res, () => { /* the response is already destroyed on error */ });
}

/** The build's compressed copy of `file` the browser accepts (scripts/compress.mjs writes .br and
 *  .gz beside each text file), brotli first; null to send the file as it is. */
export function encodedFile(req: IncomingMessage, file: string): { path: string; encoding: 'br' | 'gzip' } | null {
  // "br;q=0" refuses it; a missing q means 1.
  const takes = (coding: string) => String(req.headers['accept-encoding'] ?? '').split(',').some((part) => {
    const [name, ...params] = part.trim().toLowerCase().split(';');
    const q = params.map((x) => x.trim()).find((x) => x.startsWith('q='));
    return name.trim() === coding && (q === undefined || Number(q.slice(2)) > 0);
  });
  if (takes('br') && existsSync(`${file}.br`)) return { path: `${file}.br`, encoding: 'br' };
  if (takes('gzip') && existsSync(`${file}.gz`)) return { path: `${file}.gz`, encoding: 'gzip' };
  return null;
}
