// Golden fingerprints of buildGeometry output, so speed work on it must keep every vertex byte-identical.
import type * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { buildStone } from '../plan/build'
import { columnFaces, FACES } from '../plan/faces'
import { GOLD, groutGold } from '../plan/veins'
import { perfRoom } from '../review/perfPageRooms'
import { buildGeometry, drumKind } from './field'

/** FNV-1a over the float32 bits of every attribute, plus vertex count and index presence. */
function fingerprint(g: THREE.BufferGeometry): string {
  const names = Object.keys(g.attributes).sort()
  const parts: string[] = [`index:${g.index ? g.index.count : 'none'}`]
  for (const name of names) {
    const attr = g.getAttribute(name) as THREE.BufferAttribute
    const arr = attr.array as Float32Array
    const bits = new Uint32Array(arr.buffer, arr.byteOffset, arr.length)
    let h = 0x811c9dc5
    for (let i = 0; i < bits.length; i++) {
      h ^= bits[i]
      h = Math.imul(h, 0x01000193) >>> 0
    }
    parts.push(`${name}:${attr.itemSize}x${attr.count}:${h.toString(16)}`)
  }
  return parts.join(' ')
}

function geometryFor(roomId: string, shifted: boolean, maxDrums: number, gold: boolean) {
  const stone = buildStone(perfRoom(roomId, shifted).look)
  const kindOf = (c: (typeof stone.cells)[number]) => drumKind(c, stone.plan)
  const walkable = (c: (typeof stone.cells)[number]) => kindOf(c) === 'walk'
  const faces = columnFaces(stone.cells, walkable, FACES, true, kindOf)
  return buildGeometry(stone.cells, faces, maxDrums, gold ? groutGold(stone, GOLD) : undefined)
}

const CASES: [string, boolean, number, boolean][] = [
  ['r1', false, 0, false],
  ['r1', false, 4, true],
  ['r5', false, 4, true],
  ['warden', false, 4, true],
  ['warden', true, 4, true],
  ['warden', true, 2, false],
]

describe('buildGeometry golden output', () => {
  for (const [room, shifted, drums, gold] of CASES) {
    it(`${room}${shifted ? ' shifted' : ''} drums ${drums}${gold ? ' gold' : ''}`, () => {
      const g = geometryFor(room, shifted, drums, gold)
      try {
        expect(fingerprint(g)).toMatchSnapshot()
      } finally {
        g.dispose()
      }
    })
  }
})
