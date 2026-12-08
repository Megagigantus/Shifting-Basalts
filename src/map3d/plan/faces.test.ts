import fieldText from '../scene/field.ts?raw'
import { describe, expect, it } from 'vitest'
import { placeMap } from '../../rules/battleMap'
import { generateEncounter } from '../../rules/encounters'
import { roomLook } from '../../rules/map3dLook'
import { generateRoom, playerView, type Room } from '../../rules/rooms'
import { buildStone, type Stone } from './build'
import { columnFaces, FACES, type DrumKind } from './faces'
import facesText from './faces.ts?raw'
import type { Cell } from './lattice'
import { seeded } from './seeded'

function look(seed: number) {
  const r = seeded(seed)
  const base = generateRoom(2, seed, 'combat', r)
  const room: Room = { ...base, encounter: generateEncounter(2, false, [6, 6, 6, 6], 6, r) }
  room.map = placeMap(room, r)
  return roomLook(playerView(room), 'run-faces')!
}

function isWalkable(c: Cell, plan: Stone['plan']): boolean {
  const { n, sq } = plan
  const s = c.sx >= 0 && c.sy >= 0 ? sq[c.sy * n + c.sx] : null
  return (
    s !== null &&
    s.kind !== 'wall' &&
    s.kind !== 'void' &&
    !(s.kind === 'block' && s.top - s.h > 1.2) &&
    c.sx > 0 &&
    c.sy > 0 &&
    c.sx < n - 1 &&
    c.sy < n - 1
  )
}

describe('columnFaces', () => {
  const stone = buildStone(look(5))
  const walk = (c: Cell) => isWalkable(c, stone.plan)

  it('produces identical output twice for the same cells', () => {
    const a = columnFaces(stone.cells, walk)
    const b = columnFaces(stone.cells, walk)
    expect(a).toEqual(b)
  })

  it('keeps chamfer, drop, tilt slope, lean, and tone inside the faces config ranges', () => {
    const faces = columnFaces(stone.cells, walk)
    expect(faces.length).toBe(stone.cells.length)

    let walkableCount = 0
    for (let i = 0; i < stone.cells.length; i++) {
      const c = stone.cells[i]
      const f = faces[i]
      const isW = walk(c)
      if (isW) walkableCount++

      const s = Math.max(0.5, Math.min(1.3, c.across / 0.6))
      // Walkable pavers use the shallower faces.walk chamfer when it is set.
      const cham = isW && FACES.walk ? FACES.walk.chamfer : FACES.chamfer
      const drop = isW && FACES.walk ? FACES.walk.chamferDrop : FACES.chamferDrop
      expect(f.chamfer).toBeGreaterThanOrEqual(cham[0] * s - 1e-9)
      expect(f.chamfer).toBeLessThanOrEqual(cham[1] * s + 1e-9)
      expect(f.drop).toBeGreaterThanOrEqual(drop[0] * s - 1e-9)
      expect(f.drop).toBeLessThanOrEqual(drop[1] * s + 1e-9)

      const tiltSlope = Math.sqrt(f.tilt[0] * f.tilt[0] + f.tilt[1] * f.tilt[1])
      const maxWallTilt =
        (FACES.brokenTopChance ?? 0) > 0 ? Math.max(FACES.topTilt, FACES.brokenTopTilt?.[1] ?? 0) : FACES.topTilt
      expect(tiltSlope).toBeLessThanOrEqual((isW ? FACES.floorTilt : maxWallTilt) + 1e-9)

      const leanMag = Math.sqrt(f.lean[0] * f.lean[0] + f.lean[1] * f.lean[1])
      expect(leanMag).toBeLessThanOrEqual(FACES.lean + 1e-9)

      expect(Math.abs(f.tone)).toBeLessThanOrEqual(FACES.toneRange + 1e-9)
    }
    expect(walkableCount).toBeGreaterThan(0)
  })

  it('separates neighbouring column tones by toneMinStep for at least 95% of pairs with no exact ties', () => {
    const faces = columnFaces(stone.cells, walk)
    let totalPairs = 0
    let separatedPairs = 0

    for (const c of stone.cells) {
      for (const j of c.nb) {
        if (j <= c.i) continue
        totalPairs++
        const diff = Math.abs(faces[c.i].tone - faces[j].tone)
        expect(diff).toBeGreaterThan(0)
        if (diff >= FACES.toneMinStep - 1e-9) separatedPairs++
      }
    }

    expect(totalPairs).toBeGreaterThan(0)
    expect(separatedPairs / totalPairs).toBeGreaterThanOrEqual(0.95)
  })

  it('omits chips when chips=false and chips roughly chipChance of non-walkable corners when chips=true', () => {
    const noChips = columnFaces(stone.cells, walk, FACES, false)
    const withChips = columnFaces(stone.cells, walk, FACES, true)
    const segs = Math.max(1, Math.floor(FACES.ringSegments))

    const rimVar = FACES.rimVariation ?? 0.1
    const edgeVar = FACES.edgeVariation ?? 0
    for (let i = 0; i < stone.cells.length; i++) {
      const f = noChips[i]
      for (const v of f.ring) {
        expect(v.drop).toBeLessThanOrEqual(f.drop * (1 + rimVar) * (1 + edgeVar) + 1e-9)
        expect(v.drop).toBeGreaterThanOrEqual(f.drop * (1 - rimVar) * (1 - edgeVar) - 1e-9)
      }
    }

    let nonWalkCorners = 0
    let chippedNonWalkCorners = 0
    for (let i = 0; i < stone.cells.length; i++) {
      const c = stone.cells[i]
      if (walk(c) || c.poly.length < 3) continue
      const m = c.poly.length
      for (let k = 0; k < m; k++) {
        nonWalkCorners++
        const ri = k * segs
        if (withChips[i].ring[ri].drop > noChips[i].ring[ri].drop + 1e-6) {
          chippedNonWalkCorners++
        }
      }
    }

    expect(nonWalkCorners).toBeGreaterThan(0)
    expect(chippedNonWalkCorners).toBeGreaterThan(0)
    const rate = chippedNonWalkCorners / nonWalkCorners
    expect(rate).toBeGreaterThanOrEqual(FACES.chipChance - 0.06)
    expect(rate).toBeLessThanOrEqual(FACES.chipChance + 0.06)
  })

  it('caps every ring vertex inset at 22% of its distance from the column centre', () => {
    const faces = columnFaces(stone.cells, walk, FACES, true)
    for (let i = 0; i < stone.cells.length; i++) {
      const c = stone.cells[i]
      const f = faces[i]
      for (const v of f.ring) {
        const dx = v.x - c.x
        const dz = v.z - c.z
        const r = Math.sqrt(dx * dx + dz * dz)
        expect(v.inset).toBeGreaterThanOrEqual(0)
        expect(v.inset).toBeLessThanOrEqual(r * 0.22 + 1e-9)
      }
    }
  })

  it('contains no banned Math calls in faces.ts or field.ts and no rendering imports in faces.ts', () => {
    const bannedMath = /\bMath\.(random|sin|cos|tan|pow|exp|log|hypot)\b/
    expect(facesText).not.toMatch(bannedMath)
    expect(fieldText).not.toMatch(bannedMath)
    expect(facesText).not.toMatch(/concepts\/|['"]three['"]|['"]react['"]|['"]react-dom['"]/)
  })

  it('varies ring insets between edges when edgeVariation > 0 within the max-inset cap and computes deterministic wear in wearRange', () => {
    const cfg = { ...FACES, rimVariation: 0, edgeVariation: 0.5, wearRange: [0.25, 1.2] as [number, number] }
    const facesA = columnFaces(stone.cells, walk, cfg, false)
    const facesB = columnFaces(stone.cells, walk, cfg, false)
    const segs = Math.max(1, Math.floor(cfg.ringSegments))

    let variedColumns = 0
    for (let i = 0; i < stone.cells.length; i++) {
      const c = stone.cells[i]
      const f = facesA[i]
      expect(f.wear).toBe(facesB[i].wear)
      expect(f.wear).toBeGreaterThanOrEqual(cfg.wearRange[0] - 1e-9)
      expect(f.wear).toBeLessThanOrEqual(cfg.wearRange[1] + 1e-9)

      const m = c.poly.length
      if (m < 3) continue
      let minInset = Infinity
      let maxInset = -Infinity
      for (let k = 0; k < m; k++) {
        const ri = k * segs + (segs > 1 ? 1 : 0)
        const v = f.ring[ri]
        if (v.inset < minInset) minInset = v.inset
        if (v.inset > maxInset) maxInset = v.inset
      }
      if (maxInset - minInset > 1e-6) variedColumns++

      for (const v of f.ring) {
        const dx = v.x - c.x
        const dz = v.z - c.z
        const r = Math.sqrt(dx * dx + dz * dz)
        expect(v.inset).toBeGreaterThanOrEqual(0)
        expect(v.inset).toBeLessThanOrEqual(r * 0.22 + 1e-9)
      }
    }
    expect(variedColumns).toBeGreaterThan(0)
  })

  it('gives broken tops only to non-walkable columns while walkable columns stay within floorTilt', () => {
    const brokenAllCfg = {
      ...FACES,
      brokenTopChance: 1,
      brokenTopTilt: [0.18, 0.45] as [number, number],
    }
    const faces = columnFaces(stone.cells, walk, brokenAllCfg)
    let walkCount = 0
    let nonWalkCount = 0

    for (let i = 0; i < stone.cells.length; i++) {
      const f = faces[i]
      const slope = Math.sqrt(f.tilt[0] * f.tilt[0] + f.tilt[1] * f.tilt[1])
      if (walk(stone.cells[i])) {
        walkCount++
        expect(slope).toBeLessThanOrEqual(brokenAllCfg.floorTilt + 1e-9)
      } else {
        nonWalkCount++
        expect(slope).toBeGreaterThanOrEqual(brokenAllCfg.brokenTopTilt[0] - 1e-9)
        expect(slope).toBeLessThanOrEqual(brokenAllCfg.brokenTopTilt[1] + 1e-9)
      }
    }

    expect(walkCount).toBeGreaterThan(0)
    expect(nonWalkCount).toBeGreaterThan(0)
  })

  it('applies broken tops to roughly brokenTopChance of wall columns deterministically across a large sample', () => {
    const chance = FACES.brokenTopChance ?? 0.3
    const tiltRange = FACES.brokenTopTilt ?? [0.18, 0.45]
    let nonWalkTotal = 0
    let brokenTotal = 0

    for (const seed of [5, 11, 23]) {
      const s = buildStone(look(seed))
      const w = (c: Cell) => isWalkable(c, s.plan)
      const facesA = columnFaces(s.cells, w, FACES)
      const facesB = columnFaces(s.cells, w, FACES)
      expect(facesA).toEqual(facesB)

      for (let i = 0; i < s.cells.length; i++) {
        const slope = Math.sqrt(facesA[i].tilt[0] * facesA[i].tilt[0] + facesA[i].tilt[1] * facesA[i].tilt[1])
        if (w(s.cells[i])) {
          expect(slope).toBeLessThanOrEqual(FACES.floorTilt + 1e-9)
        } else {
          nonWalkTotal++
          if (slope > FACES.topTilt + 1e-6) {
            brokenTotal++
            expect(slope).toBeGreaterThanOrEqual(tiltRange[0] - 1e-9)
            expect(slope).toBeLessThanOrEqual(tiltRange[1] + 1e-9)
          }
        }
      }
    }

    expect(nonWalkTotal).toBeGreaterThan(200)
    const rate = brokenTotal / nonWalkTotal
    expect(rate).toBeGreaterThanOrEqual(chance - 0.08)
    expect(rate).toBeLessThanOrEqual(chance + 0.08)
  })

  it('uses cfg.block face settings only for block columns and leaves other kinds unchanged', () => {
    const b = FACES.block!
    expect(b).toBeDefined()
    const blockFaces = columnFaces(stone.cells, walk, FACES, true, () => 'block')
    expect(blockFaces.length).toBe(stone.cells.length)

    let levelCount = 0
    for (const f of blockFaces) {
      const tiltSlope = Math.sqrt(f.tilt[0] * f.tilt[0] + f.tilt[1] * f.tilt[1])
      expect(tiltSlope).toBeLessThanOrEqual(b.brokenTopTilt[1] + 1e-9)
      if (tiltSlope <= b.topTilt + 1e-9) levelCount++

      const leanMag = Math.sqrt(f.lean[0] * f.lean[0] + f.lean[1] * f.lean[1])
      expect(leanMag).toBeLessThanOrEqual(b.lean + 1e-9)
      expect(f.chamfer).toBeGreaterThanOrEqual(b.chamfer[0] * 0.5 - 1e-9)
    }
    expect(levelCount / blockFaces.length).toBeGreaterThanOrEqual(0.9)

    const wallWithBlock = columnFaces(stone.cells, walk, FACES, true, () => 'wall')
    const wallWithoutBlock = columnFaces(stone.cells, walk, { ...FACES, block: undefined }, true, () => 'wall')
    expect(wallWithBlock).toEqual(wallWithoutBlock)
  })

  it('adds deterministic tread nosing only to cells with stairDown while respecting the 22% inset cap', () => {
    const nosing = FACES.treadNosing!
    expect(nosing).toBeDefined()
    const stairDown = (c: Cell): [number, number] | null => (walk(c) && c.i % 2 === 0 ? [0, 1] : null)

    const baseFaces = columnFaces(stone.cells, walk, FACES, true)
    const noseFacesA = columnFaces(stone.cells, walk, FACES, true, undefined, stairDown)
    const noseFacesB = columnFaces(stone.cells, walk, FACES, true, undefined, stairDown)
    expect(noseFacesA).toEqual(noseFacesB)

    let stairCells = 0
    let nonStairCells = 0
    let widenedFront = 0
    let droppedFront = 0

    for (let i = 0; i < stone.cells.length; i++) {
      const c = stone.cells[i]
      const down = stairDown(c)
      const base = baseFaces[i]
      const faced = noseFacesA[i]

      if (!down) {
        nonStairCells++
        expect(faced).toEqual(base)
        for (const v of faced.ring) {
          expect(Object.hasOwn(v, 'nose')).toBe(false)
        }
        continue
      }

      stairCells++
      for (let ri = 0; ri < faced.ring.length; ri++) {
        const v = faced.ring[ri]
        const bv = base.ring[ri]
        const dx = v.x - c.x
        const dz = v.z - c.z
        const r = Math.sqrt(dx * dx + dz * dz)
        expect(v.inset).toBeGreaterThanOrEqual(0)
        expect(v.inset).toBeLessThanOrEqual(r * 0.22 + 1e-9)
        expect(v.nose).toBeGreaterThanOrEqual(0)
        expect(v.nose).toBeLessThanOrEqual(1)

        const dot = r > 1e-8 ? (dx * down[0] + dz * down[1]) / r : 0
        if (dot > nosing.spread + 1e-6) {
          expect(v.drop).toBeGreaterThan(bv.drop)
          droppedFront++
          if (bv.inset < r * 0.22 - 1e-6) {
            expect(v.inset).toBeGreaterThan(bv.inset)
            widenedFront++
          }
        }
      }
    }

    expect(stairCells).toBeGreaterThan(0)
    expect(nonStairCells).toBeGreaterThan(0)
    expect(droppedFront).toBeGreaterThan(0)
    expect(widenedFront).toBeGreaterThan(0)
  })
})

describe('column drums', () => {
  const stone = buildStone(look(5))
  const walk = (c: Cell) => isWalkable(c, stone.plan)

  it('produces identical drums for two runs on the same cells', () => {
    const a = columnFaces(stone.cells, walk)
    const b = columnFaces(stone.cells, walk)
    expect(a.map((f) => f.drums)).toEqual(b.map((f) => f.drums))
  })

  it('gives every column drum 0 with depth 0, inset 0, and shift [0, 0]', () => {
    const faces = columnFaces(stone.cells, walk)
    for (const f of faces) {
      expect(f.drums.length).toBeGreaterThanOrEqual(1)
      expect(f.drums[0].depth).toBe(0)
      expect(f.drums[0].inset).toBe(0)
      expect(f.drums[0].shift).toEqual([0, 0])
    }
  })

  it('keeps break depths strictly increasing with consecutive gaps >= minLength', () => {
    const minLength = FACES.drums!.minLength
    const faces = columnFaces(stone.cells, walk)
    for (const f of faces) {
      for (let i = 1; i < f.drums.length; i++) {
        const gap = f.drums[i].depth - f.drums[i - 1].depth
        expect(f.drums[i].depth).toBeGreaterThan(f.drums[i - 1].depth)
        expect(gap).toBeGreaterThanOrEqual(minLength - 1e-9)
      }
    }
  })

  it('keeps every break depth in range and break count at most the kind max', () => {
    const cfg = FACES.drums!
    const faces = columnFaces(stone.cells, walk)
    for (let i = 0; i < stone.cells.length; i++) {
      const kind: DrumKind = walk(stone.cells[i]) ? 'walk' : 'wall'
      const breaks = faces[i].drums.slice(1)
      expect(breaks.length).toBeLessThanOrEqual(cfg.count[kind][1])
      for (const d of breaks) {
        expect(d.depth).toBeGreaterThanOrEqual(cfg.depth[0] - 1e-9)
        expect(d.depth).toBeLessThanOrEqual(cfg.depth[1] + 1e-9)
      }
    }
  })

  it('gives every column exactly one drum when kindOf returns outside', () => {
    const faces = columnFaces(stone.cells, walk, FACES, true, () => 'outside')
    expect(faces.length).toBeGreaterThan(0)
    for (const f of faces) {
      expect(f.drums).toHaveLength(1)
    }
  })

  it('gives at least half the columns 2 or more drums when kindOf returns wall', () => {
    const faces = columnFaces(stone.cells, walk, FACES, true, () => 'wall')
    const multi = faces.filter((f) => f.drums.length >= 2).length
    expect(multi).toBeGreaterThanOrEqual(faces.length / 2)
  })

  it('keeps drum insets within [0, 0.15 * across]', () => {
    const faces = columnFaces(stone.cells, walk, FACES, true, () => 'wall')
    for (let i = 0; i < stone.cells.length; i++) {
      const maxInset = 0.15 * stone.cells[i].across
      for (const d of faces[i].drums) {
        expect(d.inset).toBeGreaterThanOrEqual(0)
        expect(d.inset).toBeLessThanOrEqual(maxInset + 1e-9)
      }
    }
  })

  it('keeps drums when chips=false and falls back to drum 0 when cfg.drums is missing', () => {
    const noChips = columnFaces(stone.cells, walk, FACES, false, () => 'wall')
    expect(noChips.some((f) => f.drums.length >= 2)).toBe(true)

    const withoutDrums = { ...FACES, drums: undefined }
    const noDrums = columnFaces(stone.cells, walk, withoutDrums)
    for (const f of noDrums) {
      expect(f.drums).toEqual([{ depth: 0, inset: 0, shift: [0, 0], notch: 0 }])
    }
  })
})
