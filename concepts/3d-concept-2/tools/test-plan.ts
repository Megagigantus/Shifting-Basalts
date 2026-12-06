// Route check: builds 400 seeded rooms and reports any exit the party can't reach.
// Run from the repo root: node concepts/3d-concept-2/build.mjs --routes
import { buildRoom } from '../src/rooms'
import { makePlan } from '../src/layout'
let bad = 0, total = 0, carved = 0
for (let seed = 1; seed <= 400; seed++) {
  const floor = 1 + (seed % 4)
  const b = buildRoom(seed, floor, seed % 7 === 0 ? 'boss' : 'combat')
  const plan = makePlan(b.room, b.map)
  total++; carved += plan.carved
  if (plan.unreachable.length) { bad++; if (bad < 8) console.log('UNREACHABLE', seed, b.room.shape, b.room.size, b.room.elevation, plan.unreachable, b.room.terrain) }
}
console.log({ total, bad, carved })
const b = buildRoom(11, 1, 'combat', { shape: 'tiered-stair', size: 'medium' } as any)
const plan = makePlan(b.room, b.map)
const n = plan.n
const ch: Record<string, string> = { floor: '.', wall: '#', block: 'B', void: ' ', drop: 'v', door: 'D', entry: 'E' }
for (let y = 0; y < n; y++) console.log(Array.from({ length: n }, (_, x) => { const s = plan.sq[y * n + x]; const r = Object.values(plan.routes).some(rt => rt.some(q => q.x === x && q.y === y)); return (r && s.kind==='floor' ? '*' : ch[s.kind]) + (s.kind==='floor'? Math.round(s.h): ' ') }).join(' '))
console.log(b.room.shape, b.room.elevation, b.map.pieces.map(p => p.kind + ':' + p.id + '@' + p.x + ',' + p.y).join(' '))
