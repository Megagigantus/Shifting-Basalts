import { afterEach, describe, expect, it, vi } from 'vitest'
import { perfRoom } from '../review/perfPageRooms'
import { reviewLook } from '../review/room'
import { buildGeometry, drumKind, isPlayableCell, stairDownDir } from '../scene/field'
import { buildStone } from './build'
import { columnFaces, FACES } from './faces'
import {
  buildRoomParts,
  partsForPost,
  partsTransferables,
  StoneRequestTracker,
  type RoomParts,
  type StoneWorkerReply,
  type StoneWorkerRequest,
  arraysToGeometry,
} from './stoneBuild'
import { goldConfigFor, groutGold } from './veins'

const DETAIL = { maxDrums: 4, gold: true, chips: true }

/** The geometry ColumnField builds for itself, called "the old way" (columnFaces then buildGeometry). */
function oldWayGeometry(look: ReturnType<typeof perfRoom>['look'], detail: typeof DETAIL) {
  const stone = buildStone(look)
  const faces = columnFaces(
    stone.cells,
    (c) => isPlayableCell(c, stone.plan),
    FACES,
    detail.chips,
    (c) => drumKind(c, stone.plan),
    (c) => stairDownDir(c, stone.plan),
  )
  const grout = detail.gold ? groutGold(stone, goldConfigFor(stone)) : undefined
  return buildGeometry(stone.cells, faces, detail.maxDrums, grout)
}

function allTypedArrays(parts: RoomParts) {
  const out: (Float32Array | Uint8Array | Uint16Array | Uint32Array)[] = []
  for (const name of Object.keys(parts.geometry.attributes)) out.push(parts.geometry.attributes[name].array)
  if (parts.geometry.index) out.push(parts.geometry.index)
  if (parts.veinField) out.push(parts.veinField.data)
  out.push(parts.stone.tops)
  return out
}

describe('buildRoomParts', () => {
  const look = perfRoom('warden', true).look

  it('gives geometry equal element for element to the old way of building it', () => {
    const parts = buildRoomParts(look, DETAIL)
    const g = oldWayGeometry(look, DETAIL)
    try {
      expect(Object.keys(parts.geometry.attributes).sort()).toEqual(Object.keys(g.attributes).sort())
      for (const name of Object.keys(g.attributes)) {
        const attr = g.getAttribute(name)
        const got = parts.geometry.attributes[name]
        expect(got.itemSize).toBe(attr.itemSize)
        const want = attr.array as Float32Array
        expect(got.array.length).toBe(attr.count * attr.itemSize)
        let same = true
        for (let i = 0; i < got.array.length; i++) {
          if (!Object.is(got.array[i], want[i])) {
            same = false
            break
          }
        }
        expect(same, `attribute ${name}`).toBe(true)
      }
      expect(parts.geometry.index).toBeNull()
      expect(g.index).toBeNull()
      expect(parts.stone.cells.length).toBe(buildStone(look).cells.length)
    } finally {
      g.dispose()
    }
  }, 30000)

  it('leaves the vein field null when gold is off, and builds it when gold is on', () => {
    const off = buildRoomParts(look, { ...DETAIL, gold: false })
    expect(off.veinField).toBeNull()
    const on = buildRoomParts(look, DETAIL)
    expect(on.veinField).not.toBeNull()
    expect(on.veinField!.size).toBeGreaterThan(1)
    expect(on.veinField!.data.length).toBe(on.veinField!.size * on.veinField!.size)
  }, 30000)

  it('lists every typed array buffer exactly once for transfer', () => {
    const parts = buildRoomParts(look, DETAIL)
    const list = partsTransferables(parts)
    const buffers = allTypedArrays(parts).map((a) => a.buffer)
    expect(new Set(list).size).toBe(list.length)
    expect(new Set(buffers).size).toBe(buffers.length)
    expect(list.length).toBe(buffers.length)
    for (const b of buffers) expect(list).toContain(b)
    // Each array owns its whole buffer, so the transfer carries no spare capacity.
    for (const a of allTypedArrays(parts)) {
      expect(a.byteOffset).toBe(0)
      expect(a.buffer.byteLength).toBe(a.byteLength)
    }
  }, 30000)

  it('survives a real postMessage-style structuredClone with the buffers transferred', () => {
    const parts = buildRoomParts(look, DETAIL)
    const pos = Array.from(parts.geometry.attributes.position.array.subarray(0, 12))
    const { parts: post, stairs } = partsForPost(parts)
    expect(stairs).toBe(false)
    const clone = structuredClone(post, { transfer: partsTransferables(post) })
    expect(Array.from(clone.geometry.attributes.position.array.subarray(0, 12))).toEqual(pos)
    expect(clone.stone.cells.length).toBe(post.stone.cells.length)
    expect(clone.stone.holes instanceof Set).toBe(true)
  }, 30000)

  it('carries the bounding sphere, so the main thread never measures the vertices on the first draw', () => {
    const parts = buildRoomParts(look, DETAIL)
    const want = oldWayGeometry(look, DETAIL)
    try {
      want.computeBoundingSphere()
      const { parts: post } = partsForPost(parts)
      const clone = structuredClone(post, { transfer: partsTransferables(post) })
      const g = arraysToGeometry(clone.geometry)
      expect(g.boundingSphere).not.toBeNull()
      expect(g.boundingSphere!.radius).toBeCloseTo(want.boundingSphere!.radius, 4)
      expect(g.boundingSphere!.center.distanceTo(want.boundingSphere!.center)).toBeLessThan(1e-4)
      g.dispose()
    } finally {
      want.dispose()
    }
  }, 30000)
})

describe('partsForPost', () => {
  it('drops the stair function a worker cannot send and flags it', () => {
    const stairLook = reviewLook({
      seed: 303,
      floor: 1,
      shape: 'tiered-stair',
      size: 'medium',
      elevation: 1,
      lighting: 'dim-seam-light',
      terrain: [],
    })
    const parts = buildRoomParts(stairLook, { maxDrums: 0, gold: false, chips: false })
    expect(typeof parts.stone.plan.stairRise).toBe('function')
    expect(() => structuredClone(parts.stone)).toThrow()
    const { parts: post, stairs } = partsForPost(parts)
    expect(stairs).toBe(true)
    expect(post.stone.plan.stairRise).toBeUndefined()
    expect(() => structuredClone(post.stone)).not.toThrow()
    // The original is left alone.
    expect(typeof parts.stone.plan.stairRise).toBe('function')
  }, 30000)
})

describe('StoneRequestTracker', () => {
  it('only treats the newest request as current', () => {
    const t = new StoneRequestTracker()
    const a = t.next()
    expect(t.isCurrent(a)).toBe(true)
    const b = t.next()
    expect(t.isCurrent(a)).toBe(false)
    expect(t.isCurrent(b)).toBe(true)
  })

  it('makes outstanding requests stale on invalidate, and everything stale once closed', () => {
    const t = new StoneRequestTracker()
    const a = t.next()
    t.invalidate()
    expect(t.isCurrent(a)).toBe(false)
    const b = t.next()
    expect(t.isCurrent(b)).toBe(true)
    t.close()
    expect(t.isCurrent(b)).toBe(false)
  })
})

describe('stone worker entry', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  async function startWorker() {
    let handler: ((e: { data: StoneWorkerRequest }) => void) | null = null
    const replies: { msg: StoneWorkerReply; transfer: Transferable[] }[] = []
    vi.stubGlobal('self', {
      addEventListener: (_t: string, fn: typeof handler) => {
        handler = fn
      },
      postMessage: (msg: StoneWorkerReply, transfer: Transferable[]) => replies.push({ msg, transfer }),
    })
    vi.resetModules()
    await import('./stoneWorker')
    return { send: (data: StoneWorkerRequest) => handler!({ data }), replies }
  }

  it('replies with the parts for the request id and transfers the big buffers', async () => {
    const w = await startWorker()
    const look = perfRoom('warden', true).look
    w.send({ id: 7, look, detail: DETAIL })
    expect(w.replies).toHaveLength(1)
    const { msg, transfer } = w.replies[0]
    expect(msg.id).toBe(7)
    if ('error' in msg) throw new Error(msg.error)
    expect(msg.stairs).toBe(false)
    expect(msg.parts.geometry.attributes.position.array.length).toBeGreaterThan(0)
    expect(transfer.length).toBe(partsTransferables(msg.parts).length)
  }, 30000)

  it('replies with an error message when the build throws', async () => {
    const w = await startWorker()
    w.send({ id: 3, look: null as unknown as StoneWorkerRequest['look'], detail: DETAIL })
    expect(w.replies).toHaveLength(1)
    const { msg } = w.replies[0]
    expect(msg.id).toBe(3)
    expect('error' in msg).toBe(true)
  })
})
