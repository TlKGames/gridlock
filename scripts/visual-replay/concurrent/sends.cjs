// Only in the disposable server. Match the first two connections by welcome order.
const { WebSocket } = require('ws')
const ids = new WeakMap()
let next = 0
const send = WebSocket.prototype.send
WebSocket.prototype.send = function (data, ...args) {
  const now = Date.now()
  const result = send.call(this, data, ...args)
  if (typeof data !== 'string') return result
  if (data.startsWith('{"t":"welcome",')) ids.set(this, next++)
  if (data.startsWith('{"t":"s",')) {
    const stamp = /"st":(\d+)/.exec(data.slice(0, 128))
    if (stamp) console.log('SEND', ids.get(this), stamp[1], now, this.bufferedAmount)
  }
  return result
}
