// Restrict the disposable Gridlock server to this PC.
const net = require('node:net')
const listen = net.Server.prototype.listen
net.Server.prototype.listen = function (port, ...args) {
  if (typeof port === 'number' && port === Number(process.env.GRIDLOCK_PORT) && typeof args[0] === 'function')
    return listen.call(this, port, '127.0.0.1', ...args)
  return listen.call(this, port, ...args)
}
