import { describe, expect, it } from 'vitest'
import { reviewArena, reviewLook } from '../review/room'
import { REVIEW_SHOTS, shotLook } from '../review/shots'
import { buildStone, type Stone } from './build'
import { GAP } from './faces'
import type { Cell } from './lattice'
import { floorGoldShare, GOLD, GOLD_BOSS, goldConfigFor, groutGold, veinDistanceField, veinNetwork, type GroutEdge, type VeinSegment } from './veins'
import veinsText from './veins.ts?raw'

function makeStone(
  seed: number,
  shape = 'column-forest',
  size = 'medium',
  elevation = 2,
  floor = 2,
): Stone {
  return buildStone(
    reviewLook({
      seed,
      floor,
      shape,
      size,
      elevation,
      lighting: 'dim-seam-light',
    }),
  )
}

function segLength(s: VeinSegment): number {
  const dx = s.x1 - s.x0
  const dz = s.z1 - s.z0
  return Math.sqrt(dx * dx + dz * dz)
}

function nearestCell(x: number, z: number, cells: Cell[]): Cell {
  let best = cells[0]
  let bestD2 = Infinity
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i]
    const dx = c.x - x
    const dz = c.z - z
    const d2 = dx * dx + dz * dz
    if (d2 < bestD2) {
      bestD2 = d2
      best = c
    }
  }
  return best
}

function distToPolyEdge(x: number, z: number, poly: [number, number][]): number {
  let best = Infinity
  const m = poly.length
  for (let i = 0; i < m; i++) {
    const [ax, az] = poly[i]
    const [bx, bz] = poly[(i + 1) % m]
    const dx = bx - ax
    const dz = bz - az
    const len2 = dx * dx + dz * dz
    const px = x - ax
    const pz = z - az
    let t = len2 > 1e-12 ? (px * dx + pz * dz) / len2 : 0
    if (t < 0) t = 0
    else if (t > 1) t = 1
    const cx = px - t * dx
    const cz = pz - t * dz
    const d = Math.sqrt(cx * cx + cz * cz)
    if (d < best) best = d
  }
  return best
}

describe('veinNetwork & veinDistanceField', () => {
  const mediumForest = makeStone(101, 'column-forest', 'medium', 2, 2)
  const largeVault = makeStone(202, 'twisted-vault', 'large', 1, 3)
  const splitRoom = makeStone(303, 'split-chamber', 'medium', 1, 2)
  const ringRoom = makeStone(404, 'ring', 'large', 1, 2)

  it('is deterministic: same stone produces identical segments and distance-field bytes', () => {
    const segA = veinNetwork(mediumForest)
    const segB = veinNetwork(mediumForest)
    expect(segA).toEqual(segB)

    const smallCfg = { ...GOLD, textureSize: 256 }
    const dfA = veinDistanceField(segA, mediumForest.plan.n, smallCfg)
    const dfB = veinDistanceField(segB, mediumForest.plan.n, smallCfg)
    expect(dfA.size).toBe(dfB.size)
    expect(dfA.extent).toBe(dfB.extent)
    expect(dfA.data).toEqual(dfB.data)
  })

  it('produces different networks for different room seeds', () => {
    const other = makeStone(999, 'column-forest', 'medium', 2, 2)
    const segA = veinNetwork(mediumForest)
    const segB = veinNetwork(other)
    expect(segA.length).toBeGreaterThan(0)
    expect(segB.length).toBeGreaterThan(0)
    expect(segA).not.toEqual(segB)
  })

  it('scales network count with density, keeps segments inside extent, and avoids void squares', () => {
    expect(veinNetwork(mediumForest, { ...GOLD, density: 0 })).toEqual([])

    const lowSegs = veinNetwork(largeVault, { ...GOLD, density: 1.0, branchChance: 0 })
    const highSegs = veinNetwork(largeVault, { ...GOLD, density: 4.0, branchChance: 0 })
    expect(lowSegs.length).toBeGreaterThan(0)
    expect(highSegs.length).toBeGreaterThan(lowSegs.length)

    for (const stone of [mediumForest, largeVault, splitRoom, ringRoom]) {
      const segs = veinNetwork(stone)
      const n = stone.plan.n
      const halfN = n * 0.5
      const extent = halfN + GOLD.margin
      expect(segs.length).toBeGreaterThan(0)

      for (const s of segs) {
        expect(Math.abs(s.x0)).toBeLessThanOrEqual(extent + 1e-6)
        expect(Math.abs(s.z0)).toBeLessThanOrEqual(extent + 1e-6)
        expect(Math.abs(s.x1)).toBeLessThanOrEqual(extent + 1e-6)
        expect(Math.abs(s.z1)).toBeLessThanOrEqual(extent + 1e-6)
        expect(s.w).toBeGreaterThan(0)

        for (const [x, z] of [
          [s.x0, s.z0],
          [s.x1, s.z1],
        ]) {
          const sx = Math.floor(x + halfN)
          const sy = Math.floor(z + halfN)
          if (sx >= 0 && sy >= 0 && sx < n && sy < n) {
            expect(stone.plan.sq[sy * n + sx].kind).not.toBe('void')
          }
        }
      }
    }
  })

  it('grows long main cracks within cfg.length and crosses at least 3 cells per network on average', () => {
    const noBranch = { ...GOLD, branchChance: 0 }
    let totalNets = 0
    let totalCellsCrossed = 0

    for (const stone of [mediumForest, largeVault, splitRoom, ringRoom]) {
      const n = stone.plan.n
      const netCount = Math.max(1, Math.round((noBranch.density * n * n) / 100))
      const segs = veinNetwork(stone, noBranch)
      let totalLen = 0
      const touched = new Set<number>()

      for (const s of segs) {
        totalLen += segLength(s)
        const c = nearestCell((s.x0 + s.x1) * 0.5, (s.z0 + s.z1) * 0.5, stone.cells)
        touched.add(c.i)
      }

      expect(totalLen).toBeGreaterThan(0)
      expect(totalLen).toBeLessThanOrEqual(netCount * (noBranch.length[1] + 1e-3))

      totalNets += netCount
      totalCellsCrossed += touched.size
    }

    expect(totalCellsCrossed / totalNets).toBeGreaterThanOrEqual(3)
  })

  it('places a reasonable share of segment midpoints along grout seams', () => {
    let totalMidpoints = 0
    let nearSeam = 0
    const threshold = GAP * 4

    for (const stone of [mediumForest, largeVault, splitRoom, ringRoom]) {
      const segs = veinNetwork(stone)
      for (const s of segs) {
        const mx = (s.x0 + s.x1) * 0.5
        const mz = (s.z0 + s.z1) * 0.5
        const c = nearestCell(mx, mz, stone.cells)
        let d = distToPolyEdge(mx, mz, c.poly)
        for (const nbIdx of c.nb) {
          const nb = stone.cells[nbIdx]
          if (!nb) continue
          const dn = distToPolyEdge(mx, mz, nb.poly)
          if (dn < d) d = dn
        }
        totalMidpoints++
        if (d <= threshold) nearSeam++
      }
    }

    expect(totalMidpoints).toBeGreaterThan(0)
    const share = nearSeam / totalMidpoints
    expect(share).toBeGreaterThanOrEqual(0.25)
    expect(share).toBeLessThanOrEqual(0.85)
  })

  it('grows full-length main cracks and networks across all REVIEW_SHOTS', () => {
    const noBranch = { ...GOLD, branchChance: 0 }
    const minCrackLen = 0.6 * GOLD.length[0]

    for (const shot of REVIEW_SHOTS) {
      const stone = buildStone(shotLook(shot))
      const n = stone.plan.n
      const expectedNetworkCount = Math.max(1, Math.round((GOLD.density * n * n) / 100))

      const mainSegs = veinNetwork(stone, noBranch)
      const chainLengths: number[] = []
      for (let i = 0; i < mainSegs.length; i++) {
        const s = mainSegs[i]
        const prev = i > 0 ? mainSegs[i - 1] : null
        const cont =
          prev !== null &&
          (s.x0 - prev.x1) * (s.x0 - prev.x1) + (s.z0 - prev.z1) * (s.z0 - prev.z1) <= 1e-8
        if (!cont) {
          chainLengths.push(0)
        }
        chainLengths[chainLengths.length - 1] += segLength(s)
      }

      expect(chainLengths.length, `${shot.id} main crack count`).toBe(expectedNetworkCount)
      for (const len of chainLengths) {
        expect(len, `${shot.id} main crack length`).toBeGreaterThanOrEqual(minCrackLen - 1e-6)
      }

      const fullSegs = veinNetwork(stone, GOLD)
      let totalLen = 0
      for (const s of fullSegs) totalLen += segLength(s)
      expect(totalLen, `${shot.id} total segment length`).toBeGreaterThanOrEqual(
        minCrackLen * expectedNetworkCount - 1e-6,
      )
    }
  })

  it('keeps veinNetwork segment midpoints out of drop and void squares across all REVIEW_SHOTS', () => {
    const r4Shot = REVIEW_SHOTS.find((s) => s.id === 'r4')
    expect(r4Shot).toBeDefined()
    const r4Stone = buildStone(shotLook(r4Shot!))
    expect(r4Stone.plan.sq.some((s) => s.kind === 'drop')).toBe(true)

    for (const shot of REVIEW_SHOTS) {
      const stone = buildStone(shotLook(shot))
      const segs = veinNetwork(stone)
      const n = stone.plan.n
      const halfN = n * 0.5
      expect(segs.length, `${shot.id} segments`).toBeGreaterThan(0)

      for (const s of segs) {
        const mx = (s.x0 + s.x1) * 0.5
        const mz = (s.z0 + s.z1) * 0.5
        const sx = Math.floor(mx + halfN)
        const sy = Math.floor(mz + halfN)
        if (sx >= 0 && sy >= 0 && sx < n && sy < n) {
          const kind = stone.plan.sq[sy * n + sx].kind
          expect(kind, `${shot.id} midpoint kind`).not.toBe('void')
          expect(kind, `${shot.id} midpoint kind`).not.toBe('drop')
        }
      }
    }
  })

  it('stays sparse: fewer than 45% of in-room columns in a medium room contain a segment midpoint', () => {
    const stone = mediumForest
    const n = stone.plan.n
    const inRoomIds = new Set<number>()
    for (const c of stone.cells) {
      if (c.sx >= 0 && c.sy >= 0 && c.sx < n && c.sy < n && stone.plan.sq[c.sy * n + c.sx].kind !== 'void') {
        inRoomIds.add(c.i)
      }
    }

    const segs = veinNetwork(stone)
    const hitInRoom = new Set<number>()
    for (const s of segs) {
      const c = nearestCell((s.x0 + s.x1) * 0.5, (s.z0 + s.z1) * 0.5, stone.cells)
      if (inRoomIds.has(c.i)) hitInRoom.add(c.i)
    }

    expect(inRoomIds.size).toBeGreaterThan(0)
    expect(hitInRoom.size / inRoomIds.size).toBeLessThan(0.45)
  })

  it('rasterises a distance field with zeros along segments, 255 far away, and size matching textureSize', () => {
    const segs = veinNetwork(mediumForest)
    const df = veinDistanceField(segs, mediumForest.plan.n, GOLD)
    expect(df.size).toBe(GOLD.textureSize)
    expect(df.extent).toBeCloseTo(mediumForest.plan.n * 0.5 + GOLD.margin, 9)
    expect(df.data.length).toBe(GOLD.textureSize * GOLD.textureSize)

    const span = df.extent * 2
    const texel = span / df.size
    let nearCount = 0
    for (const s of segs) {
      const mx = (s.x0 + s.x1) * 0.5
      const mz = (s.z0 + s.z1) * 0.5
      const ix = Math.max(0, Math.min(df.size - 1, Math.floor(((mx + df.extent) / span) * df.size)))
      const iz = Math.max(0, Math.min(df.size - 1, Math.floor(((mz + df.extent) / span) * df.size)))
      const maxExpected = Math.ceil((GOLD.width - s.w + texel) * (255 / GOLD.halo)) + 1
      expect(df.data[iz * df.size + ix]).toBeLessThanOrEqual(maxExpected)
      nearCount++
    }
    expect(nearCount).toBeGreaterThan(0)

    let farCount = 0
    for (let i = 0; i < df.data.length; i += 257) {
      if (df.data[i] === 255) farCount++
    }
    expect(farCount).toBeGreaterThan(0)

    const empty = veinDistanceField([], mediumForest.plan.n, { ...GOLD, textureSize: 64 })
    expect(empty.data.every((v) => v === 255)).toBe(true)
  })

  it('stores 0 on a main-width centerline and (width - branchWidth) * 255 / halo on a narrower branch centerline', () => {
    const cfg = { ...GOLD, textureSize: 256 }
    const n = 8
    const extent = n * 0.5 + cfg.margin
    const span = extent * 2
    const texel = span / cfg.textureSize

    const mainIx = 80
    const mainIz = 128
    const mainX = -extent + (mainIx + 0.5) * texel
    const mainZ = -extent + (mainIz + 0.5) * texel

    const branchIx = 176
    const branchIz = 128
    const branchX = -extent + (branchIx + 0.5) * texel
    const branchZ = -extent + (branchIz + 0.5) * texel

    const segs: VeinSegment[] = [
      { x0: mainX - 0.5, z0: mainZ, x1: mainX + 0.5, z1: mainZ, w: cfg.width },
      { x0: branchX - 0.5, z0: branchZ, x1: branchX + 0.5, z1: branchZ, w: cfg.branchWidth },
    ]
    const df = veinDistanceField(segs, n, cfg)

    expect(df.data[mainIz * df.size + mainIx]).toBe(0)
    const branchVal = df.data[branchIz * df.size + branchIx]
    const expected = ((cfg.width - cfg.branchWidth) * 255) / cfg.halo
    expect(branchVal).toBeGreaterThan(0)
    expect(Math.abs(branchVal - expected)).toBeLessThanOrEqual(1)
  })

  it('contains no banned Math calls or rendering imports in veins.ts', () => {
    const bannedMath = /\bMath\.(random|sin|cos|tan|pow|exp|log|hypot)\b/
    expect(veinsText).not.toMatch(bannedMath)
    expect(veinsText).not.toMatch(/concepts\/|['"]three['"]|['"]react['"]|['"]react-dom['"]/)
  })
})

function isWalkableFloorCell(c: Cell, stone: Stone): boolean {
  const n = stone.plan.n
  if (c.sx < 0 || c.sy < 0 || c.sx >= n || c.sy >= n) return false
  const s = stone.plan.sq[c.sy * n + c.sx]
  return (s.kind === 'floor' || s.kind === 'door' || s.kind === 'entry') && !s.feature && !s.stair
}

function pointDist(a: [number, number], b: [number, number]): number {
  const dx = a[0] - b[0]
  const dz = a[1] - b[1]
  return Math.sqrt(dx * dx + dz * dz)
}

function groutTotalLength(stone: Stone, grout: GroutEdge[]): number {
  let sum = 0
  for (const g of grout) {
    const poly = stone.cells[g.cell].poly
    const a = poly[g.edge]
    const b = poly[(g.edge + 1) % poly.length]
    sum += pointDist(a, b)
  }
  return sum * 0.5
}

function groutGraphStats(
  stone: Stone,
  grout: GroutEdge[],
): { edges: number; vertices: number; components: number } {
  const verts: [number, number][] = []
  const getVertex = (p: [number, number]): number => {
    for (let i = 0; i < verts.length; i++) {
      if (pointDist(verts[i], p) < 1e-3) return i
    }
    verts.push(p)
    return verts.length - 1
  }

  const edgeSet = new Set<string>()
  const adj = new Map<number, number[]>()
  for (const g of grout) {
    const poly = stone.cells[g.cell].poly
    const va = getVertex(poly[g.edge])
    const vb = getVertex(poly[(g.edge + 1) % poly.length])
    const lo = va < vb ? va : vb
    const hi = va < vb ? vb : va
    edgeSet.add(`${lo}:${hi}`)
    if (!adj.has(va)) adj.set(va, [])
    if (!adj.has(vb)) adj.set(vb, [])
    adj.get(va)!.push(vb)
    adj.get(vb)!.push(va)
  }

  const visited = new Set<number>()
  let components = 0
  for (const start of adj.keys()) {
    if (visited.has(start)) continue
    components++
    const stack = [start]
    visited.add(start)
    while (stack.length > 0) {
      const cur = stack.pop()!
      for (const nxt of adj.get(cur) ?? []) {
        if (!visited.has(nxt)) {
          visited.add(nxt)
          stack.push(nxt)
        }
      }
    }
  }
  return { edges: edgeSet.size, vertices: adj.size, components }
}

function countGroutComponents(stone: Stone, grout: GroutEdge[]): number {
  return groutGraphStats(stone, grout).components
}

describe('grout gold', () => {
  const mediumForest = makeStone(101, 'column-forest', 'medium', 2, 2)

  it('produces identical output twice for the same stone', () => {
    const a = groutGold(mediumForest)
    const b = groutGold(mediumForest)
    expect(a.length).toBeGreaterThan(0)
    expect(a).toEqual(b)
  })

  it('emits only valid walkable floor cell side pairs with matching endpoints and no duplicates', () => {
    const grout = groutGold(mediumForest)
    expect(grout.length).toBeGreaterThan(0)
    expect(grout.length % 2).toBe(0)

    const seen = new Set<string>()
    for (const g of grout) {
      expect(g.cell).toBeGreaterThanOrEqual(0)
      expect(g.cell).toBeLessThan(mediumForest.cells.length)
      const c = mediumForest.cells[g.cell]
      expect(isWalkableFloorCell(c, mediumForest)).toBe(true)
      expect(g.edge).toBeGreaterThanOrEqual(0)
      expect(g.edge).toBeLessThan(c.poly.length)

      const key = `${g.cell}:${g.edge}`
      expect(seen.has(key)).toBe(false)
      seen.add(key)

      const a0 = c.poly[g.edge]
      const a1 = c.poly[(g.edge + 1) % c.poly.length]
      const partners = grout.filter((other) => {
        if (other.cell === g.cell) return false
        const oc = mediumForest.cells[other.cell]
        const b0 = oc.poly[other.edge]
        const b1 = oc.poly[(other.edge + 1) % oc.poly.length]
        return (
          (pointDist(a0, b0) < 1e-3 && pointDist(a1, b1) < 1e-3) ||
          (pointDist(a0, b1) < 1e-3 && pointDist(a1, b0) < 1e-3)
        )
      })
      expect(partners.length).toBe(1)
    }
  })

  it('forms connected runs covering >= 2 squares and meeting minFloorShare in R1, R3 and R4', () => {
    const floorCfg = GOLD.floor
    expect(floorCfg).toBeDefined()

    for (const id of ['r1', 'r3', 'r4']) {
      const shot = REVIEW_SHOTS.find((s) => s.id === id)
      expect(shot, `missing shot ${id}`).toBeDefined()
      const stone = buildStone(shotLook(shot!))
      const grout = groutGold(stone)
      const segs = veinNetwork(stone)

      const walkableSquares = stone.plan.sq.filter(
        (s) => (s.kind === 'floor' || s.kind === 'door' || s.kind === 'entry') && !s.feature && !s.stair,
      ).length
      const expectedRuns = Math.max(1, Math.round((floorCfg!.runsPer100 * walkableSquares) / 100))

      const components = countGroutComponents(stone, grout)
      expect(components, `${id} connected components`).toBeGreaterThanOrEqual(1)
      expect(components, `${id} connected components`).toBeLessThanOrEqual(expectedRuns)

      const totalLen = groutTotalLength(stone, grout)
      expect(totalLen, `${id} grout length`).toBeGreaterThanOrEqual(2)

      const share = floorGoldShare(stone, segs, grout)
      expect(share, `${id} floorGoldShare`).toBeGreaterThanOrEqual(floorCfg!.minFloorShare)
    }
  })

  it('caps gilded edges per cell at maxCellEdges and forms an acyclic forest in every REVIEW_SHOTS room', () => {
    const floorCfg = GOLD.floor
    expect(floorCfg).toBeDefined()

    for (const shot of REVIEW_SHOTS) {
      const stone = buildStone(shotLook(shot))
      const grout = groutGold(stone)
      expect(grout.length, `${shot.id} grout edges`).toBeGreaterThan(0)

      const cellCounts = new Map<number, number>()
      for (const g of grout) {
        cellCounts.set(g.cell, (cellCounts.get(g.cell) ?? 0) + 1)
      }
      for (const [cell, count] of cellCounts) {
        expect(count, `${shot.id} cell ${cell} edge count`).toBeLessThanOrEqual(floorCfg!.maxCellEdges)
      }

      const { edges, vertices, components } = groutGraphStats(stone, grout)
      expect(edges, `${shot.id} forest invariant (edges = vertices - components)`).toBe(vertices - components)
    }
  })

  it('returns an empty result when cfg.floor is removed', () => {
    expect(groutGold(mediumForest, { ...GOLD, floor: undefined })).toEqual([])
    expect(floorGoldShare(mediumForest, [], [])).toBe(0)
  })

  describe('boss arenas', () => {
    const bossStone = buildStone(reviewArena({ bossId: 'sun-eaters-husk', seed: 606 }).look)

    it('flags only boss arenas, and applies the gold.boss multipliers only to them', () => {
      expect(bossStone.boss).toBe(true)
      expect(mediumForest.boss).toBe(false)
      expect(GOLD_BOSS).not.toBeNull()
      // Ordinary rooms keep the plain settings exactly.
      expect(goldConfigFor(mediumForest)).toBe(GOLD)
      expect(veinNetwork(mediumForest)).toEqual(veinNetwork(mediumForest, GOLD))
      expect(groutGold(mediumForest)).toEqual(groutGold(mediumForest, GOLD))
      // A boss arena is denser, wider and brighter, all by data.
      const boss = goldConfigFor(bossStone)
      expect(boss.density).toBeCloseTo(GOLD.density * GOLD_BOSS!.densityMult, 9)
      expect(boss.width).toBeCloseTo(GOLD.width * GOLD_BOSS!.widthMult, 9)
      expect(boss.restGlow).toBeCloseTo(GOLD.restGlow * GOLD_BOSS!.glowMult, 9)
      expect(boss.floor!.runsPer100).toBeCloseTo(GOLD.floor!.runsPer100 * GOLD_BOSS!.floorRunsMult, 9)
      expect(GOLD_BOSS!.densityMult).toBeGreaterThan(1)
      expect(GOLD_BOSS!.floorRunsMult).toBeGreaterThan(1)
    })

    it('grows more vein networks and more floor grout gold in a boss arena than the same stone as an ordinary room', () => {
      const ordinary: Stone = { ...bossStone, boss: false }
      const bossSegs = veinNetwork(bossStone)
      const plainSegs = veinNetwork(ordinary)
      expect(bossSegs.length).toBeGreaterThan(plainSegs.length)
      expect(plainSegs).toEqual(veinNetwork(ordinary, GOLD))
      expect(groutGold(bossStone).length).toBeGreaterThan(groutGold(ordinary).length)
      // Bigger networks, never fewer than the ordinary count.
      const n = bossStone.plan.n
      expect(Math.round((goldConfigFor(bossStone).density * n * n) / 100)).toBeGreaterThan(Math.round((GOLD.density * n * n) / 100))
    })

    it('keeps boss veins thin, soft and seam-following, and none run onto a wall square or off the floor', () => {
      const cfg = goldConfigFor(bossStone)
      // Thin: at most a hair wider than an ordinary vein; seam-following is raised; side branches and floor runs stay few.
      expect(GOLD_BOSS!.widthMult).toBeLessThanOrEqual(1.25)
      expect(GOLD_BOSS!.glowMult).toBeLessThanOrEqual(1.5)
      expect(GOLD_BOSS!.sideChanceMult).toBeLessThanOrEqual(2)
      expect(GOLD_BOSS!.floorRunsMult).toBeLessThanOrEqual(1.6)
      expect(cfg.seamShare).toBe(GOLD_BOSS!.seamShare)
      expect(cfg.seamShare).toBeGreaterThan(GOLD.seamShare)
      expect(cfg.keepToFloor).toBe(true)
      expect(goldConfigFor({ ...bossStone, boss: false }).keepToFloor).toBeUndefined()

      const { n, sq } = bossStone.plan
      const half = n / 2
      const segs = veinNetwork(bossStone)
      expect(segs.length).toBeGreaterThan(0)
      const onWallOrOutside = (x: number, z: number): boolean => {
        if (Math.abs(x) > half || Math.abs(z) > half) return true
        const sx = Math.min(n - 1, Math.floor(x + half))
        const sy = Math.min(n - 1, Math.floor(z + half))
        return sq[sy * n + sx].kind === 'wall'
      }
      for (const s of segs) {
        expect(onWallOrOutside(s.x0, s.z0)).toBe(false)
        expect(onWallOrOutside(s.x1, s.z1)).toBe(false)
        expect(onWallOrOutside((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2)).toBe(false)
      }
    })
  })
})
