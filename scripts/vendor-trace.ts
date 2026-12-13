// Cold music-van encounters in a minimal browser page. Performance marks and V8
// collections share Chrome's monotonic trace clock, including the renderer thread ID.
import { createServer } from 'vite';

type Event = { name: string; ts: number; dur?: number; pid: number; tid: number };
export async function vendorTrace(ws: WebSocket, send: (method: string, params?: object) => Promise<any>, evaluate: (expr: string) => Promise<any>, fallback: boolean) {
  const server = await createServer({ plugins: [{ name: 'audio-test', resolveId(id) {
    if (id === '/audio-probe.ts') return process.cwd() + '/src/client/audio-probe.ts';
  }, load(id) {
    if (id.endsWith('/audio-probe.ts')) return `
      export { VEHICLES, installUniverse } from '../shared/packs';
      export { VF } from '../shared/protocol';
      export { loadUniverse } from '../universes';
    `;
  }, configureServer(s) {
    s.middlewares.use('/probe', (_, res) => { res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><title>Audio probe</title>'); });
  } }], server: { host: '127.0.0.1', port: 0, hmr: false, open: false }, logLevel: 'error' });
  try {
    await server.listen();
    const loaded = new Promise<void>(resolve => {
      const handler = (e: MessageEvent) => {
        if (JSON.parse(String(e.data)).method === 'Page.loadEventFired') {
          ws.removeEventListener('message', handler);
          resolve();
        }
      };
      ws.addEventListener('message', handler);
    });
    await send('Page.navigate', { url: server.resolvedUrls!.local[0] + 'probe' });
    await loaded;
    const events: Event[] = [];
    const done = new Promise<void>(resolve => ws.addEventListener('message', e => {
      const m = JSON.parse(String(e.data));
      if (m.method === 'Tracing.dataCollected') events.push(...m.params.value);
      if (m.method === 'Tracing.tracingComplete') resolve();
    }));
    await send('Tracing.start', { categories: 'blink.user_timing,devtools.timeline,v8', transferMode: 'ReportEvents' });
    const result = await evaluate(`(async () => {
      const { VEHICLES, installUniverse, VF, loadUniverse } = await import('/audio-probe.ts');
      installUniverse(await loadUniverse('bayhaven'));
      const { VendorMusic } = await import('/audio/vendorMusic.ts');
      const { nearestVendor } = await import('/game/ambient.ts');
      const vt = VEHICLES.findIndex(v => v.songs?.length);
      const ctx = new AudioContext(), master = ctx.createGain();
      master.connect(ctx.destination);
      await ctx.resume();
      const sound = { out: { ctx, master }, falloff: () => 1 };
      if (${fallback}) window.Worker = class { constructor() { throw Error('Worker blocked by probe'); } };
      const music = new VendorMusic(sound), rows = [];
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      const songs = VEHICLES[vt].songs;
      for (let id = 0; id < songs.length; id++) {
        const store = { all: new Map([[id, { id, kind: 1, x: 0, y: 0, data: [0,0,vt,0,0,0,0,VF.tune] }]]) };
        const times = [];
        await frame();
        const start = performance.now();
        do {
          if (times.length) await frame();
          performance.mark('van-start');
          const t = performance.now();
          nearestVendor(store, { x: 3, y: 0 }, music);
          times.push(performance.now() - t);
          performance.mark('van-end');
          if (performance.now() - start > 30000) throw Error('Playback timeout ' + [id, times.length, music.song?.name, music.pending?.name]);
        } while (music.song !== songs[id]);
        if (!!music.blocked !== ${fallback}) throw Error('Unexpected worker availability');
        if (!music.src.loop || !music.src.buffer.length) throw Error('Invalid loop');
        rows.push({ song: songs[id].name, updates: times.length, firstPlayMs: Math.round(performance.now() - start),
          startMs: +times[0].toFixed(2), finishMs: +times.at(-1).toFixed(2), totalMs: +times.reduce((a,b) => a+b,0).toFixed(2), worstMs: +Math.max(...times).toFixed(2),
          over3: times.filter(t => t > 3).length, over12: times.filter(t => t > 12).length });
      }
      if (music.dispose) music.dispose(); else music.stop();
      await ctx.close();
      return rows;
    })()`);
    await send('Tracing.end');
    await done;
    if (!Array.isArray(result)) throw Error(JSON.stringify(result));
    events.sort((a,b) => a.ts - b.ts);
    const starts = events.filter(e => e.name === 'van-start'), ends = events.filter(e => e.name === 'van-end');
    if (!starts.length || starts.length !== ends.length) throw Error('Missing audio trace spans');
    const gc = events.filter(e => e.tid === starts[0].tid && e.pid === starts[0].pid && /^(Major|Minor)GC$/.test(e.name) && e.dur);
    const overlap = gc.filter(e => starts.some((s,i) => e.ts < ends[i].ts && e.ts + e.dur! > s.ts));
    console.table(result);
    console.log('Renderer GC events during trace', gc.length, 'overlapping updates', overlap.length,
      'longest overlapping GC (ms)', Math.max(0, ...overlap.map(e => e.dur! / 1000)));
  } finally { await server.close(); }
}
