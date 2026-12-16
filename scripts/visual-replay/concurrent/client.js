// Installed after loading. Store only times, frame counts and the simulation stamp.
() => {
  const game = window.__game
  const stage = game.stage
  const renderer = stage.renderer
  const gl = renderer.getContext()
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  const log = window.probe = { samples: [], phases: [], frames: [], tasks: [], lost: 0,
    adapter: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL), quality: stage.quality }
  document.addEventListener('webglcontextlost', () => log.lost++, true)
  const stamp = () => performance.timeOrigin + performance.now()
  game.conn.on(msg => {
    if (msg.t === 's') log.samples.push([msg.st, stamp()])
  })
  new PerformanceObserver(list => {
    for (const e of list.getEntries()) log.tasks.push([performance.timeOrigin + e.startTime, e.duration])
  }).observe({entryTypes: ['longtask']})
  let render = 0, waits = 0, draws = 0, primary = 0, polls = 0
  const measure = (obj, key, save) => {
    const orig = obj[key]
    obj[key] = function(...args) {
      const t = performance.now()
      const value = orig.apply(this, args)
      save(performance.now() - t)
      return value
    }
  }
  measure(stage, 'render', ms => {primary += ms; draws++})
  measure(renderer, 'render', ms => {render += ms})
  measure(gl, 'clientWaitSync', ms => {waits += ms; polls++})
  const frame = game.frame
  const available = game.frames.available
  let mode = 'normal'
  game.frames.available = function(dt) {
    if (mode === 'pause-draw') return false
    const free = available.call(this, dt)
    if (mode === 'single' && this.pending.length) return false
    return free
  }
  game.frame = function(ts) {
    const start = stamp()
    const i = Math.floor((start - log.start) / log.period)
    const next = log.modes?.[i] ?? 'normal'
    if (mode !== next) mode = next
    if (log.phases.at(-1)?.[0] !== i && i >= 0) log.phases.push([i, mode, start])
    frame.call(this, ts)
    log.frames.push([start, stamp()-start, draws, primary, render, waits, polls,
      this.frames.pending.length, performance.memory.usedJSHeapSize, document.hidden])
    render = waits = draws = primary = polls = 0
  }
  return log.adapter
}
