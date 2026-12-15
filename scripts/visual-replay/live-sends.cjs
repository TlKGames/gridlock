// Loaded only by the disposable live server. Record send calls, never payloads.
// The simulation timestamp pairs each send with browser and game observations.
const { WebSocket } = require('ws')
const send = WebSocket.prototype.send
WebSocket.prototype.send = function (data, ...args) {
  const start = performance.now()
  const result = send.call(this, data, ...args)
  if (typeof data === 'string' && data.startsWith('{"t":"s",')) {
    const stamp = /"st":(\d+)/.exec(data.slice(0, 128))
    if (stamp) console.log('LIVE_SEND', start.toFixed(2), stamp[1])
  }
  return result
}
