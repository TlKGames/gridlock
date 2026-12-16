// Imported only by a disposable copy of the room. Server coordinates, not player input.
import { existsSync, readFileSync } from 'node:fs'
const attached = new WeakSet()

export function stageRoute(room, setWeather) {
  if (attached.has(room)) return
  attached.add(room)
  const w = room.world
  const tower = w.city.interiors.find(i => i.floors.length >= 4 && i.lift)
  const points = [{x:900,y:781}, {x:2530,y:90}, tower.lift, tower.floors.at(-1).lift,
    {x:963,y:1240}, {x:900,y:781}]
  let config, last = -1
  const guests = []
  const tick = room.tick.bind(room)
  room.tick = (...args) => {
    tick(...args)
    if (!config) {
      if (!existsSync(process.env.ROUTE_META)) return
      config = JSON.parse(readFileSync(process.env.ROUTE_META, 'utf8'))
    }
    const step = Math.floor(6 * (Date.now() - config.start) / config.period)
    if (step <= last || step >= 6 * config.modes.length) return
    last = step
    const phase = step % 6
    while (guests.length) room.leave(guests.pop())
    const {x,y} = points[phase]
    let n = 0
    for (const p of w.players.values()) {
      const ped = w.peds.get(p.pid)
      if (ped) Object.assign(ped.body, {x:x + (config.checkpoints ? 1.4 : -1.4)*n++, y, vx:0, vy:0, alt:0})
    }
    setWeather(w, ['clear','rain','fog','clear','rain','clear'][phase])
    for (let i = 0; i < (phase === 1 ? 4 : phase === 3 ? 1 : 0); i++) {
      const guest = room.join('Bench'+step+'x'+i, {send(){},close(){}})
      if (typeof guest === 'string') throw Error(guest)
      guests.push(guest)
    }
    console.log('ROUTE', Date.now(), step, n, guests.length, w.seed)
  }
}
