import latticeText from './lattice.ts?raw'
import { describe, expect, it } from 'vitest'
import map3dData from '../../data/map-3d.json'
import { REVIEW_SHOTS, shotLook } from '../review/shots'
import { buildStone } from './build'
import { makeCells, type Cell, type Seam } from './lattice'

const SEEDS = [1, 2, 3, 4, 5, 6, 7]

function inGrid(cells: Cell[]): Cell[] {
  return cells.filter((c) => c.sx >= 0)
}

function polyArea(poly: [number, number][]): number {
  let a = 0
  for (let i = 0; i < poly.length; i++) {
    const [x0, z0] = poly[i]
    const [x1, z1] = poly[(i + 1) % poly.length]
    a += x0 * z1 - x1 * z0
  }
  return Math.abs(a) * 0.5
}

describe('makeCells', () => {
  it('is deterministic for identical inputs and varies with seed', () => {
    const a = makeCells(10, 42)
    const b = makeCells(10, 42)
    const c = makeCells(10, 43)
    expect(a).toEqual(b)
    expect(a).not.toEqual(c)

    const lim = (x: number, z: number) => (x + z > 0 ? 0.35 : 0.9)
    expect(makeCells(10, 42, { limit: lim })).toEqual(makeCells(10, 42, { limit: lim }))
  })

  it('produces varied column sizes in the expected range across room sizes and seeds', () => {
    for (const n of [6, 10, 14]) {
      for (const seed of SEEDS) {
        const inside = inGrid(makeCells(n, seed))
        expect(inside.length).toBeGreaterThan(0)

        let inRange = 0
        let under045 = 0
        let over065 = 0
        for (const c of inside) {
          if (c.across >= 0.27 && c.across <= 1.1) inRange++
          if (c.across < 0.45) under045++
          if (c.across > 0.65) over065++
        }

        expect(inRange / inside.length, `n=${n} seed=${seed} inRange`).toBeGreaterThanOrEqual(0.9)
        expect(under045 / inside.length, `n=${n} seed=${seed} under045`).toBeGreaterThanOrEqual(0.2)
        expect(over065 / inside.length, `n=${n} seed=${seed} over065`).toBeGreaterThanOrEqual(0.08)
      }
    }
  })

  it('mixes small and large columns in every quadrant of a 10x10 room', () => {
    for (const seed of SEEDS.slice(0, 5)) {
      const inside = inGrid(makeCells(10, seed))
      const quadrants = [
        inside.filter((c) => c.sx < 5 && c.sy < 5),
        inside.filter((c) => c.sx >= 5 && c.sy < 5),
        inside.filter((c) => c.sx < 5 && c.sy >= 5),
        inside.filter((c) => c.sx >= 5 && c.sy >= 5),
      ]
      for (const [qi, q] of quadrants.entries()) {
        expect(q.some((c) => c.across < 0.45), `seed=${seed} quadrant=${qi} small`).toBe(true)
        expect(q.some((c) => c.across > 0.6), `seed=${seed} quadrant=${qi} large`).toBe(true)
      }
    }
  })

  it('produces mostly six-sided interior columns alongside five- and seven-sided ones', () => {
    for (const n of [6, 10, 14]) {
      const halfN = n / 2
      const interior = inGrid(makeCells(n, 1)).filter((c) =>
        c.poly.every(([px, pz]) => Math.abs(px) < halfN && Math.abs(pz) < halfN),
      )
      expect(interior.length).toBeGreaterThan(0)

      let fives = 0
      let sixes = 0
      let sevens = 0
      for (const c of interior) {
        if (c.poly.length === 5) fives++
        else if (c.poly.length === 6) sixes++
        else if (c.poly.length === 7) sevens++
      }

      expect(sixes / interior.length, `n=${n} six-sided`).toBeGreaterThanOrEqual(0.45)
      expect(fives, `n=${n} five-sided`).toBeGreaterThanOrEqual(1)
      expect(sevens, `n=${n} seven-sided`).toBeGreaterThanOrEqual(1)
    }
  })

  it('respects opts.limit', () => {
    const inside = inGrid(makeCells(10, 1, { limit: () => 0.35 }))
    expect(inside.length).toBeGreaterThan(0)
    const underLimit = inside.filter((c) => c.across <= 0.45).length
    expect(underLimit / inside.length).toBeGreaterThanOrEqual(0.95)
  })

  it('assigns valid, mutual neighbor indexes and consistent grid coordinates', () => {
    const n = 10
    const halfN = n / 2
    const cells = makeCells(n, 7)
    let totalPairs = 0
    let mutualPairs = 0

    for (let idx = 0; idx < cells.length; idx++) {
      const c = cells[idx]
      expect(c.i).toBe(idx)
      expect(c.poly.length).toBeGreaterThanOrEqual(3)

      if (c.sx >= 0) {
        expect(c.sx).toBeLessThan(n)
        expect(c.sy).toBeGreaterThanOrEqual(0)
        expect(c.sy).toBeLessThan(n)
        expect(c.x).toBeGreaterThanOrEqual(c.sx - halfN)
        expect(c.x).toBeLessThan(c.sx - halfN + 1)
        expect(c.z).toBeGreaterThanOrEqual(c.sy - halfN)
        expect(c.z).toBeLessThan(c.sy - halfN + 1)
      } else {
        expect(c.sx).toBe(-1)
        expect(c.sy).toBe(-1)
      }

      for (const j of c.nb) {
        expect(Number.isInteger(j)).toBe(true)
        expect(j).toBeGreaterThanOrEqual(0)
        expect(j).toBeLessThan(cells.length)
        expect(j).not.toBe(c.i)
        totalPairs++
        if (cells[j].nb.includes(c.i)) mutualPairs++
      }
    }

    expect(totalPairs).toBeGreaterThan(0)
    expect(mutualPairs / totalPairs).toBeGreaterThanOrEqual(0.99)
  })

  it('contains no banned Math calls or rendering imports', () => {
    const bannedMath = /\bMath\.(random|sin|cos|tan|pow|exp|log|hypot)\b/
    expect(latticeText).not.toMatch(bannedMath)
    expect(latticeText).not.toMatch(/concepts\/|['"]three['"]|['"]react['"]|['"]react-dom['"]/)
  })

  it('builds the largest room (n = 14) well within 1500 ms', () => {
    const t0 = performance.now()
    const cells = makeCells(14, 1)
    const elapsed = performance.now() - t0
    expect(cells.length).toBeGreaterThan(0)
    expect(elapsed).toBeLessThan(1500)
  })

  it('prevents columns from crossing a seam and stays deterministic with seams', () => {
    const seams = [{ x0: 0, z0: -3, x1: 0, z1: 3 }]
    const cellsA = makeCells(10, 42, { seams })
    const cellsB = makeCells(10, 42, { seams })
    expect(cellsA).toEqual(cellsB)
    expect(cellsA.length).toBeGreaterThan(0)

    for (let idx = 0; idx < cellsA.length; idx++) {
      const c = cellsA[idx]
      expect(c.i).toBe(idx)
      expect(c.poly.length).toBeGreaterThanOrEqual(3)

      let hasLeft = false
      let hasRight = false
      for (const [vx, vz] of c.poly) {
        const px = vx + (c.x - vx) * 0.02
        const pz = vz + (c.z - vz) * 0.02
        if (pz < -3 || pz > 3) continue
        if (px < 0) hasLeft = true
        if (px > 0) hasRight = true
      }
      expect(hasLeft && hasRight, `cell ${c.i} at (${c.x}, ${c.z}) crosses x=0 seam`).toBe(false)

      for (const j of c.nb) {
        expect(j).toBeGreaterThanOrEqual(0)
        expect(j).toBeLessThan(cellsA.length)
        expect(j).not.toBe(c.i)
        expect(cellsA[j].nb).toContain(c.i)
      }
    }
  })

  it('builds mostly six-sided, evenly sized hex pavers inside opts.paver', () => {
    const paver = (x: number, z: number) => Math.abs(x) < 4 && Math.abs(z) < 4
    for (const seed of SEEDS.slice(0, 3)) {
      const cells = makeCells(12, seed, { paver })
      const wellInside = cells.filter((c) => Math.abs(c.x) < 3 && Math.abs(c.z) < 3)
      expect(wellInside.length).toBeGreaterThan(0)

      let sixes = 0
      let sum = 0
      for (const c of wellInside) {
        if (c.poly.length === 6) sixes++
        sum += c.across
        expect(c.across, `seed=${seed} across in [0.3, 1.0]`).toBeGreaterThanOrEqual(0.3)
        expect(c.across, `seed=${seed} across in [0.3, 1.0]`).toBeLessThanOrEqual(1.0)
      }

      expect(sixes / wellInside.length, `seed=${seed} six-sided fraction`).toBeGreaterThanOrEqual(0.8)

      const mean = sum / wellInside.length
      let sqDiff = 0
      for (const c of wellInside) {
        const d = c.across - mean
        sqDiff += d * d
      }
      const cv = Math.sqrt(sqDiff / wellInside.length) / mean
      expect(cv, `seed=${seed} across CV`).toBeLessThan(0.2)
    }
  })

  it('is deterministic with opts.paver, varies with seed, and leaves no-paver output unchanged', () => {
    const paver = (x: number, z: number) => Math.abs(x) < 3 && Math.abs(z) < 3
    const a = makeCells(10, 42, { paver })
    const b = makeCells(10, 42, { paver })
    const c = makeCells(10, 43, { paver })
    expect(a).toEqual(b)
    expect(a).not.toEqual(c)

    const baseline = makeCells(10, 42)
    expect(makeCells(10, 42, {})).toEqual(baseline)
    expect(makeCells(10, 42, { paver: undefined })).toEqual(baseline)
    expect(a).not.toEqual(baseline)
  })

  it('seeds regular hex columns inside opts.pillar and stays deterministic', () => {
    const { margin, blockAcross } = map3dData.pavers
    const pillar = (x: number, z: number) => Math.abs(x) < 1.5 && Math.abs(z) < 1.5
    const a = makeCells(10, 42, { pillar })
    const b = makeCells(10, 42, { pillar })
    expect(a).toEqual(b)

    for (const seed of SEEDS.slice(0, 3)) {
      const cells = makeCells(10, seed, { pillar })
      const inside = cells.filter((c) => Math.abs(c.x) < 1.5 - margin && Math.abs(c.z) < 1.5 - margin)
      expect(inside.length).toBeGreaterThan(0)

      let distSum = 0
      let pairCount = 0
      for (const c of inside) {
        for (const j of c.nb) {
          const nb = cells[j]
          const dx = nb.x - c.x
          const dz = nb.z - c.z
          distSum += Math.sqrt(dx * dx + dz * dz)
          pairCount++
        }
      }
      expect(pairCount).toBeGreaterThan(0)
      const meanSpacing = distSum / pairCount
      expect(Math.abs(meanSpacing - blockAcross) / blockAcross, `seed=${seed} meanSpacing`).toBeLessThanOrEqual(0.2)
    }
  })

  it('makes each opts.columns entry one regular hexagon cell, deterministically, and leaves cells without it unchanged', () => {
    const column = { x: 1.5, z: -0.5, across: 0.84 }
    const a = makeCells(10, 42, { columns: [column] })
    expect(makeCells(10, 42, { columns: [column] })).toEqual(a)
    expect(makeCells(10, 42, { columns: [] })).toEqual(makeCells(10, 42))
    for (const seed of SEEDS.slice(0, 3)) {
      const cells = makeCells(10, seed, { columns: [column] })
      const near = cells.filter((c) => Math.abs(c.x - column.x) < 0.45 && Math.abs(c.z - column.z) < 0.45)
      expect(near, `seed=${seed}`).toHaveLength(1)
      const area = polyArea(near[0].poly)
      // A regular hexagon 0.84 across the flats has an area of about 0.61.
      expect(Math.abs(area)).toBeGreaterThan(0.5)
      expect(Math.abs(area)).toBeLessThan(0.7)
      expect(near[0].poly.length).toBeGreaterThanOrEqual(6)
    }
  })

  it('keeps floor paver sites unchanged when opts.pillar is added', () => {
    const paver = (x: number, z: number) => x >= -5 && x <= 0 && Math.abs(z) <= 4
    const pillar = (x: number, z: number) => x >= 2 && x <= 5 && Math.abs(z) <= 2
    const withoutPillar = makeCells(12, 42, { paver })
    const withPillar = makeCells(12, 42, { paver, pillar })

    const floorSites = (cells: Cell[]) =>
      cells
        .filter((c) => c.x >= -4 && c.x <= -1 && Math.abs(c.z) <= 3)
        .map((c) => [c.x, c.z] as [number, number])
        .sort((p, q) => p[0] - q[0] || p[1] - q[1])

    const sitesWithout = floorSites(withoutPillar)
    const sitesWith = floorSites(withPillar)
    expect(sitesWithout.length).toBeGreaterThan(0)
    // Centroids are recomputed from a different point set, so allow floating-point noise only.
    expect(sitesWith).toHaveLength(sitesWithout.length)
    sitesWith.forEach(([x, z], i) => {
      expect(Math.abs(x - sitesWithout[i][0])).toBeLessThan(1e-9)
      expect(Math.abs(z - sitesWithout[i][1])).toBeLessThan(1e-9)
    })
  })

  it('uses opts.across when non-null and matches baseline when always null', () => {
    const inBox = (x: number, z: number) => Math.abs(x) < 2 && Math.abs(z) < 2
    const meanAcross = (cells: Cell[]) => {
      const inside = cells.filter((c) => inBox(c.x, c.z))
      expect(inside.length).toBeGreaterThan(0)
      return inside.reduce((sum, c) => sum + c.across, 0) / inside.length
    }

    const wide = meanAcross(makeCells(10, 42, { across: (x, z) => (inBox(x, z) ? 0.8 : null) }))
    const narrow = meanAcross(makeCells(10, 42, { across: (x, z) => (inBox(x, z) ? 0.4 : null) }))
    expect(wide / narrow).toBeGreaterThanOrEqual(1.6)

    const baseline = makeCells(10, 42)
    expect(makeCells(10, 42, { across: () => null })).toEqual(baseline)
  })

  it('places aligned hex edge pavers along a one-sided paver seam without crossing or slivers', () => {
    const { across, minEdgeShare } = map3dData.pavers
    const minArea = minEdgeShare * (Math.sqrt(3) / 2) * across ** 2
    const seam: Seam = { x0: -5, z0: 0, x1: 5, z1: 0 }
    const paver = (_x: number, z: number) => z > 0

    const cells = makeCells(10, 42, { seams: [seam], paver })
    const inside = inGrid(cells)
    expect(inside.length).toBeGreaterThan(0)

    for (const c of inside) {
      if (!c.poly.every(([vx]) => vx >= -5 && vx <= 5)) continue
      const allPos = c.poly.every(([, vz]) => vz >= -1e-6)
      const allNeg = c.poly.every(([, vz]) => vz <= 1e-6)
      expect(allPos || allNeg, `cell ${c.i} at (${c.x}, ${c.z}) crosses z=0 seam`).toBe(true)
    }

    const edgeCells = inside.filter((c) => c.z > 0 && c.z < across)
    expect(edgeCells.length).toBeGreaterThan(0)
    let fullEnough = 0
    for (const c of edgeCells) {
      const area = polyArea(c.poly)
      expect(area, `edge cell ${c.i} at (${c.x}, ${c.z}) area`).toBeGreaterThanOrEqual(minArea * 0.5)
      if (area >= minArea) fullEnough++
    }
    expect(fullEnough / edgeCells.length).toBeGreaterThanOrEqual(0.85)

    const baseline = makeCells(10, 42, { seams: [seam] })
    expect(makeCells(10, 42, { seams: [seam], paver: undefined })).toEqual(baseline)
    expect(makeCells(10, 42, { seams: [seam], paver: () => false })).toEqual(baseline)
  })

  it('keeps the plain seam treatment where paver floor faces a pit or chasm (opts.lowEdge)', () => {
    const seam: Seam = { x0: -5, z0: 0, x1: 5, z1: 0 }
    const paver = (_x: number, z: number) => z > 0
    const lowEdge = (_x: number, z: number) => z < 0
    const plain = makeCells(10, 42, { seams: [seam], paver, lowEdge })
    const row = makeCells(10, 42, { seams: [seam], paver })
    // A paver row puts floor edge cells on the row spacing; the plain seam does not.
    const { across } = map3dData.pavers
    const onRow = (cells: Cell[]) => {
      const edge = cells.filter((c) => c.z > 0 && c.z < across && Math.abs(c.x) < 4)
      const hits = edge.filter((c) => {
        const k = (c.x + 5 - across / 2) / across
        return Math.abs(k - Math.round(k)) < 0.06
      }).length
      return hits / edge.length
    }
    expect(onRow(row)).toBeGreaterThan(0.5)
    expect(onRow(plain)).toBeLessThan(0.2)
    expect(makeCells(10, 42, { seams: [seam], paver, lowEdge: () => false })).toEqual(row)
  })

  it('avoids sliver pavers across walkable floor in R1, R4 and R5', () => {
    const { across, minEdgeShare } = map3dData.pavers
    const minArea = minEdgeShare * (Math.sqrt(3) / 2) * across ** 2

    for (const id of ['r1', 'r4', 'r5']) {
      const shot = REVIEW_SHOTS.find((s) => s.id === id)!
      const { plan, cells } = buildStone(shotLook(shot))
      // Floor beside a pit or chasm keeps its chipped lip (P1g task 8), so it is not counted here.
      const nearLow = (sx: number, sy: number): boolean => {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = sx + dx
            const ny = sy + dy
            if (nx < 0 || ny < 0 || nx >= plan.n || ny >= plan.n) continue
            const k = plan.sq[ny * plan.n + nx].kind
            if (k === 'drop' || k === 'void') return true
          }
        }
        return false
      }
      const walkable = cells.filter((c) => {
        if (c.sx < 0 || nearLow(c.sx, c.sy)) return false
        const sq = plan.sq[c.sy * plan.n + c.sx]
        return (sq.kind === 'floor' || sq.kind === 'door' || sq.kind === 'entry') && !sq.feature && !sq.stair
      })
      expect(walkable.length, `${id} walkable count`).toBeGreaterThan(0)
      const good = walkable.filter((c) => polyArea(c.poly) >= minArea).length
      expect(good / walkable.length, `${id} walkable paver share`).toBeGreaterThanOrEqual(0.95)
    }
  })
})
