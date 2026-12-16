// Record synchronous canvas work and timer callback time. Never record image or DOM contents.
(() => {
  const calls = window.slowCanvas = []
  function note(kind, start, canvas, origin) {
    const ms = performance.now() - start
    if (ms >= 50) calls.push([kind, performance.timeOrigin + start, ms,
      canvas?.width, canvas?.height, origin || new Error().stack])
  }
  function wrap(type, keys) {
    for (const key of keys) {
      const original = type.prototype[key]
      if (!original) continue
      type.prototype[key] = function(...args) {
        const start = performance.now()
        try { return original.apply(this, args) }
        finally { note(key, start, this.canvas || this) }
      }
    }
  }
  wrap(CanvasRenderingContext2D, ['drawImage', 'getImageData', 'createPattern', 'putImageData', 'fillRect'])
  wrap(HTMLCanvasElement, ['toBlob', 'toDataURL'])
  wrap(WebGL2RenderingContext, ['readPixels', 'texImage2D', 'texSubImage2D'])
  for (const key of ['setTimeout', 'setInterval']) {
    const original = window[key]
    window[key] = function(fn, ...args) {
      if (typeof fn !== 'function') return original.call(window, fn, ...args)
      const origin = new Error().stack
      return original.call(window, function(...params) {
        const start = performance.now()
        try { return fn.apply(this, params) }
        finally { note(key, start, null, origin) }
      }, ...args)
    }
  }
})()
