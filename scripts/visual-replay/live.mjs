// Run in the disposable draw guard. DevTools observes transport timestamps.
// The page independently records delivery to the game on the browser main thread.
export function windows(samples, moved) {
  let latest = -Infinity
  const counts = [0, 0, 0]
  for (const [time, stamp] of samples) {
    if (!Number.isFinite(stamp) || stamp <= latest) continue
    latest = stamp
    if (time <= moved) continue
    const index = Math.floor((time - moved) / 5000)
    if (index >= 0 && index < 3) counts[index]++
  }
  return counts
}

export function longestGap(times) {
  let gap = 0
  for (let i = 1; i < times.length; i++) gap = Math.max(gap, times[i] - times[i - 1])
  return Math.round(gap * 10) / 10
}

// Fixed windows can each get a burst while a long silence straddles two windows.
export function holdGap(samples, moved) {
  if (!Number.isFinite(moved)) return null
  const times = [moved]
  let latest = -Infinity
  for (const [time, stamp] of samples) {
    if (!Number.isFinite(stamp) || stamp <= latest) continue
    latest = stamp
    if (time > moved && time < moved + 15000) times.push(time)
  }
  times.push(moved + 15000)
  return longestGap(times)
}

export function failures(d) {
  const problems = []
  if (!d.renderer || /swiftshader|llvmpipe|softpipe|software|basic render/i.test(d.renderer)) problems.push('unverified GPU')
  if (d.actual !== d.quality || d.viewport[0] !== d.width || d.viewport[1] !== d.height) problems.push('wrong settings')
  if (d.hidden || d.lost) problems.push('hidden page or graphics context lost')
  if (d.welcome !== 1 || d.ready !== 1 || d.closed || d.rejected) problems.push('handshake or socket failure')
  if (!(d.keyMs >= 0 && d.packetMs >= d.keyMs && d.movedMs >= d.packetMs &&
        d.movedMs - d.keyMs <= 20000)) problems.push('movement not confirmed')
  if (!(d.endMs - d.movedMs >= 15000) || d.windows.length !== 3 || !d.windows.every(n => n > 0)) problems.push('missed live window')
  if (d.holdGapMs >= 5000) problems.push('five-second snapshot gap')
  return problems
}

export async function liveSession({ send, evaluate, ws, base, width, height, quality, save }) {
  const d = { width, height, quality, ready: 0, welcome: 0, closed: false, rejected: false, transport: [] }
  const sockets = new Set()
  let first
  ws.addEventListener('message', event => {
    const { method, params: p } = JSON.parse(String(event.data))
    if (method === 'Network.webSocketCreated' && new URL(p.url).pathname === '/ws') sockets.add(p.requestId)
    if (!p || !sockets.has(p.requestId)) return
    if (method === 'Network.webSocketClosed' || method === 'Network.webSocketFrameError') d.closed = true
    if (method !== 'Network.webSocketFrameSent' && method !== 'Network.webSocketFrameReceived') return
    if (p.response.opcode !== 1) return
    const msg = JSON.parse(p.response.payloadData)
    if (msg.t === 'welcome') d.welcome++
    if (msg.t === 'ready') d.ready++
    if (msg.t === 'reject') d.rejected = true
    if (msg.t === 's') {
      first ??= p.timestamp
      d.transport.push([Math.round((p.timestamp - first) * 1000), msg.st])
    }
  })
  async function read(expression) {
    const value = await evaluate(expression)
    if (!value || value.error) throw Error(value?.error || 'Page probe unavailable')
    return value
  }
  try {
    await send('Page.addScriptToEvaluateOnNewDocument', { source:
      "localStorage.setItem('gridlock.quality', " + JSON.stringify(quality) + ")" })
    await send('Page.navigate', { url: base + '/?mute&play=LiveCheck' })
    // Wait for navigation before awaiting an expression in the new page.
    for (let i = 0; i < 60 && await evaluate('location.origin') !== base; i++)
      await new Promise(resolve => setTimeout(resolve, 200))
    Object.assign(d, await read(`(async () => {
      const now = () => performance.now()
      while (!window.__game?.you || !document.getElementById('loading')?.hidden) {
        if (now() > 120000) throw Error('Join timed out')
        await new Promise(resolve => setTimeout(resolve, 100))
      }
      const g = window.__game, gl = g.stage.renderer.getContext()
      const debug = gl.getExtension('WEBGL_debug_renderer_info')
      const probe = window.__live = { samples: [], hidden: document.hidden, lost: false }
      document.addEventListener('visibilitychange', () => { probe.hidden ||= document.hidden })
      window.addEventListener('webglcontextlost', () => { probe.lost = true }, true)
      const start = g.you.body.slice(0, 2)
      g.conn.on(m => {
        if (m.t !== 's') return
        const t = now()
        probe.samples.push([t, m.st])
        if (probe.packetMs !== undefined && Math.hypot(m.you.body[0]-start[0], m.you.body[1]-start[1]) > .15)
          probe.movedMs ??= t
      })
      window.addEventListener('keydown', e => {
        if (e.code === 'KeyW') probe.keyMs ??= now()
      }, true)
      const send = g.conn.send
      g.conn.send = function(m) {
        if (probe.keyMs !== undefined && m.t === 'in' && m.i.some(i => i[1] || i[2])) probe.packetMs ??= now()
        return send.call(this, m)
      }
      return { loadedMs: now(), renderer: debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),
        actual: g.stage.quality, viewport: [innerWidth, innerHeight], browser: navigator.userAgent }
    })()`))
    save(d)
    const key = { key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87 }
    try {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', ...key })
      await read(`(async () => {
        const deadline = performance.now() + 20000
        while (!__live.movedMs && performance.now() < deadline)
          await new Promise(resolve => setTimeout(resolve, 25))
        return true
      })()`)
    } finally {
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...key })
    }
    Object.assign(d, await read(`(async () => {
      while (performance.now() < __live.movedMs + 15000)
        await new Promise(resolve => setTimeout(resolve, 100))
      return { ...__live, endMs: performance.now() }
    })()`))
    d.windows = windows(d.samples, d.movedMs)
    d.holdGapMs = holdGap(d.samples, d.movedMs)
    d.transportGapMs = longestGap(d.transport.map(([t]) => t))
    d.deliveryGapMs = longestGap(d.samples.map(([t]) => t))
    if (d.packetMs !== undefined) d.keyToPacketMs = d.packetMs - d.keyMs
    d.failures = failures(d)
    return d
  } finally {
    save(d)
  }
}
