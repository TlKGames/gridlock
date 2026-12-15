// HTTP + WebSocket entry point. Serves the built client from dist/ and the game on /ws.
import './env';
import { existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, resolve } from 'node:path';
import { WebSocketServer } from 'ws';
import { loadAllUniverses } from '../universes';
import { Lobby } from './lobby';
import { InviteHost, lanAddresses } from './invites';
import { radioRoutes } from './radio';
import { soundtrackRoutes } from './soundtrack';
import { startOverRoute } from './startOver';
import { gamesRoute } from './deleteGame';
import { accountRoute } from './accountRoutes';
import { encodedFile, pipeFile, staticFile } from './httpFiles';
import { openStore } from './db/open';

const PORT = Number(process.env.GRIDLOCK_PORT ?? process.env.PORT ?? 5228);
const DIST = resolve(process.cwd(), 'dist');

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.ogg': 'audio/ogg', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm',
};

/** Every universe's manifest (radio folders, names); rooms install their own. */
const UNIVERSES = await loadAllUniverses();
/** Where games and characters are kept (db/open.ts: Postgres, or memory when asked for). */
const store = await openStore();
const lobby = new Lobby({ universes: UNIVERSES, store });
const invites = new InviteHost();

// The last net. A promise nobody caught is logged and the server carries on. Anything else thrown
// that nothing caught leaves the process in a state nobody planned for: every room saves, then the
// process exits with a failure, which the host restarts (railway.json: restartPolicyType ON_FAILURE).
process.on('unhandledRejection', (e) => console.error('[server] unhandled rejection:', e));
// Both ways down (a crash here, a stop signal below) share one flag and one save of the rooms, so
// neither starts a second save on a lobby the first has already emptied.
let stopping: 'crash' | 'signal' | null = null;
let saving: Promise<void> | null = null;
const saveRooms = (): Promise<void> =>
  (saving ??= lobby.closeAll().finally(() => { saving = null; }));
process.on('uncaughtException', (e) => {
  console.error('[server] uncaught exception; saving the rooms and exiting:', e);
  if (stopping) return;
  stopping = 'crash';
  setTimeout(() => process.exit(1), 8000).unref();
  void saveRooms().catch((err) => console.error('[server] final save failed:', err)).finally(() => process.exit(1));
});

// One bad request (a path that won't decode, a file that vanished) answers 400 and nothing else.
const server = createServer((req, res) => {
  try { serve(req, res); } catch (e) {
    console.error(`[http] ${req.method} ${req.url}:`, e);
    if (!res.headersSent) res.writeHead(400);
    res.end();
  }
});

function serve(req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname === '/api/invites') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(invites.addresses(req)));
    return;
  }
  if (url.pathname === '/api/rooms') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    // ?codes=ABCD,EFGH: those games (your recent ones), public or private.
    const codes = url.searchParams.get('codes');
    res.end(JSON.stringify(lobby.list(codes ? codes.split(',').slice(0, 20) : undefined)));
    return;
  }
  if (startOverRoute(req, res, url, store, (id) => lobby.playing(id), new Set(UNIVERSES.keys()))) return;
  if (accountRoute(req, res, url, { store, playing: (id) => lobby.playing(id), universes: new Set(UNIVERSES.keys()) })) return;
  if (gamesRoute(req, res, url, lobby, store)) return;
  if (radioRoutes(req, res, url, UNIVERSES)) return;
  if (soundtrackRoutes(req, res, url, UNIVERSES)) return;
  if (url.pathname === '/api/health') {
    // Unhealthy while the database can't be reached (a deploy that can't reach it never takes over).
    const ok = store.healthy();
    res.writeHead(ok ? 200 : 503, { 'content-type': 'application/json' });
    // Memory in use (MB): what an always-on host bills for.
    // The client bundle can be identical across server-only deployments.
    const revision = process.env.RAILWAY_GIT_COMMIT_SHA;
    const build = revision && /^[0-9a-f]{40}$/i.test(revision) ? revision.slice(0, 12) : 'unknown';
    res.end(JSON.stringify({ ok, build, store: store.kind, memMB: Math.round(process.memoryUsage().rss / 1e6), ...lobby.stats() }));
    return;
  }
  let file = staticFile(DIST, url.pathname);
  if (file === null) { res.writeHead(403).end(); return; }
  if (!existsSync(file) || statSync(file).isDirectory()) file = staticFile(DIST, '/index.html');
  if (file === null) { res.writeHead(403).end(); return; }
  if (!existsSync(file)) {
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('GRIDLOCK server is running. Build the client with `npm run build`, or use `npm run dev` and open port 5229.');
    return;
  }
  const ext = extname(file);
  // Compressed by the build where the browser takes it (scripts/compress.mjs).
  const encoded = encodedFile(req, file);
  res.writeHead(200, {
    'content-type': MIME[ext] ?? 'application/octet-stream',
    'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
    ...(encoded ? { 'content-encoding': encoded.encoding } : {}),
    vary: 'accept-encoding',
  });
  pipeFile(res, encoded?.path ?? file);
}

const wss = new WebSocketServer({
  server, path: '/ws', maxPayload: 64 * 1024,
  // Snapshots are repetitive JSON; deflate cuts them several-fold.
  perMessageDeflate: { threshold: 512, zlibDeflateOptions: { level: 1 }, serverNoContextTakeover: false },
});
// Use the actual peer, never a spoofable forwarded header. Proxies may share a rate allowance.
wss.on('connection', (ws, req) => lobby.attach(ws, req.socket.remoteAddress ?? 'unknown'));

// Stopping (Ctrl+C, or the host's stop): every room saves first, then the store lets go of its leases
// and the process ends (a room otherwise loses up to its last 30 s autosave). Final saves that fail
// (the database down) are retried every few seconds until they land or the host stops the process.
// A second signal ends it at once; a signal during a crash's save leaves that save to finish (the
// crash path exits when it has).
const stop = (code: number) => {
  if (stopping === 'signal') process.exit(code);
  if (stopping === 'crash') return;
  stopping = 'signal';
  console.log('Saving the rooms...');
  const attempt = (): void => void saveRooms().then(() => store.close().catch(() => {})).then(() => process.exit(code), (err) => {
    console.error('[server] final save failed; trying again in 5 s:', err);
    setTimeout(attempt, 5_000);
  });
  attempt();
};
process.on('SIGINT', () => stop(130));
process.on('SIGTERM', () => stop(143));

server.listen(PORT, () => {
  console.log(`GRIDLOCK server on http://localhost:${PORT}`);
  for (const { host, adapter } of lanAddresses()) console.log(`  LAN: http://${host}:${PORT} (${adapter})`);
  invites.start(PORT, process.argv.includes('--share'));
});
