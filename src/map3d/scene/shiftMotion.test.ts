import { describe, expect, it } from 'vitest'
import { MOTION } from './motion'
import { recipeFor, shiftWavePlan, type ShiftCell } from './shiftMotion'

function makeGridCells(n: number, jitterSeed = 0): ShiftCell[] {
  const half = n * 0.5
  const cells: ShiftCell[] = []
  for (let sy = 0; sy < n; sy++) {
    for (let sx = 0; sx < n; sx++) {
      cells.push({
        x: sx - half + 0.5,
        z: sy - half + 0.5,
        sx,
        sy,
        r1: 0.5,
        r2: jitterSeed,
        r3: 0.5,
      })
    }
  }
  return cells
}

describe('shiftMotion recipes and sweep plans', () => {
  it('uses the default recipe for unknown shift kinds', () => {
    expect(recipeFor('nonexistent-shift')).toEqual(recipeFor('default'))
    expect(recipeFor('_note')).toEqual(recipeFor('default'))
    expect(recipeFor('march').sweep).toBe('linear')
  })

  it('sweeps linear S (march) from the north row (smallest delay) to the south row (largest)', () => {
    const n = 4
    const cells = makeGridCells(n, 0.25)
    const { delay, ripple } = shiftWavePlan(cells, n, { kind: 'march' })

    const north = delay.slice(0, n)
    const south = delay.slice((n - 1) * n, n * n)
    const maxNorth = Math.max(...north)
    const minSouth = Math.min(...south)
    expect(minSouth).toBeGreaterThan(maxNorth)

    for (let r = 0; r < n - 1; r++) {
      expect(delay[(r + 1) * n]).toBeGreaterThan(delay[r * n])
    }
    for (let i = 0; i < cells.length; i++) {
      expect(delay[i]).toBeGreaterThanOrEqual(0)
      expect(ripple[i]).toBeGreaterThan(0)
    }
  })

  it('gives tilt with dir E negative ripple on the east side and positive on the west, falling back to edge without dir', () => {
    const n = 4
    const cells = makeGridCells(n, 0)
    const eastTilt = shiftWavePlan(cells, n, { kind: 'tilt', dir: 'E' })

    for (let i = 0; i < cells.length; i++) {
      if (cells[i].x > 0) {
        expect(eastTilt.ripple[i]).toBeLessThan(0)
      } else {
        expect(eastTilt.ripple[i]).toBeGreaterThan(0)
      }
      expect(eastTilt.delay[i]).toBeGreaterThanOrEqual(0)
    }

    // Without dir, tilt falls back to edge distance from changedOrigin (or centre) with tilt recipe ripple (0).
    const origin = { x: -1.5, z: -1.5 }
    const noDir = shiftWavePlan(cells, n, { kind: 'tilt' }, origin)
    expect(noDir.delay[0]).toBeCloseTo(0, 6)
    expect(noDir.delay[cells.length - 1]).toBeGreaterThan(noDir.delay[0])
    for (let i = 0; i < cells.length; i++) {
      expect(noDir.ripple[i]).toBe(0)
    }
  })

  it('sweeps centreLine ew (mirror) from the middle rows outward', () => {
    const n = 6
    const cells = makeGridCells(n, 0)
    const { delay } = shiftWavePlan(cells, n, { kind: 'mirror' })

    const middleRow = 2 // z = -0.5
    const outerRow = 0 // z = -2.5
    const southOuterRow = 5 // z = +2.5
    expect(delay[middleRow * n]).toBeLessThan(delay[outerRow * n])
    expect(delay[middleRow * n]).toBeLessThan(delay[southOuterRow * n])
    expect(delay[outerRow * n]).toBeCloseTo(delay[southOuterRow * n], 6)
  })

  it('sweeps converge (push) from the outermost cells inward to the target', () => {
    const n = 4
    const cells = makeGridCells(n, 0.5)
    const target = { x: 1, y: 1 } // world (-0.5, -0.5)
    const { delay } = shiftWavePlan(cells, n, { kind: 'push', target })

    const jitterOnly = 0.5 * MOTION.wave.jitter
    const targetIdx = target.y * n + target.x
    const cornerIdx = (n - 1) * n + (n - 1) // (3, 3) -> world (1.5, 1.5), furthest from (-0.5, -0.5)

    expect(delay[cornerIdx]).toBeCloseTo(jitterOnly, 5)
    for (let i = 0; i < cells.length; i++) {
      expect(delay[i]).toBeGreaterThanOrEqual(jitterOnly - 1e-6)
      if (i !== targetIdx) {
        expect(delay[targetIdx]).toBeGreaterThan(delay[i])
      }
    }
  })

  it('sweeps strips (conveyor) along each strip dy and zeroes ripple on non-strip cells', () => {
    const n = 4
    const cells = makeGridCells(n, 0)
    const strips = [
      { x: 0, w: 1, dy: 1 as const },
      { x: 2, w: 1, dy: -1 as const },
    ]
    const { delay, ripple } = shiftWavePlan(cells, n, { kind: 'conveyor', strips })

    // Strip x = 0 moves south (dy = 1): north cell (0,0) starts before south cell (0,3).
    for (let sy = 0; sy < n - 1; sy++) {
      expect(delay[(sy + 1) * n + 0]).toBeGreaterThan(delay[sy * n + 0])
    }
    // Strip x = 2 moves north (dy = -1): south cell (2,3) starts before north cell (2,0).
    for (let sy = 0; sy < n - 1; sy++) {
      expect(delay[sy * n + 2]).toBeGreaterThan(delay[(sy + 1) * n + 2])
    }

    for (let i = 0; i < cells.length; i++) {
      const inStrip = cells[i].sx === 0 || cells[i].sx === 2
      if (inStrip) {
        expect(ripple[i]).toBeGreaterThan(0)
      } else {
        expect(ripple[i]).toBe(0)
      }
    }

    // Without strips, falls back to edge.
    const fallback = shiftWavePlan(cells, n, { kind: 'conveyor' }, { x: -1.5, z: -1.5 })
    expect(fallback.ripple[1]).toBeGreaterThan(0)
  })

  it('handles outside-grid cells (sx < 0) with non-negative delays', () => {
    const n = 4
    const cells: ShiftCell[] = [
      ...makeGridCells(n, 0),
      { x: -3.5, z: -3.5, sx: -1, sy: -1, r1: 0.5, r2: 0, r3: 0.5 },
      { x: 3.5, z: 3.5, sx: -1, sy: -1, r1: 0.5, r2: 0, r3: 0.5 },
    ]
    const marchPlan = shiftWavePlan(cells, n, { kind: 'march' })
    const tiltPlan = shiftWavePlan(cells, n, { kind: 'tilt', dir: 'E' })
    for (let i = 0; i < cells.length; i++) {
      expect(marchPlan.delay[i]).toBeGreaterThanOrEqual(0)
      expect(tiltPlan.delay[i]).toBeGreaterThanOrEqual(0)
    }
    // Outside west cell has positive ripple and outside east cell has negative ripple for dir E.
    expect(tiltPlan.ripple[cells.length - 2]).toBeGreaterThan(0)
    expect(tiltPlan.ripple[cells.length - 1]).toBeLessThan(0)
  })

  it('sweeps ring clockwise from north (east < south < west)', () => {
    const n = 5
    const cells = makeGridCells(n, 0)
    const { delay, ripple } = shiftWavePlan(cells, n, { kind: 'orbit' })

    const northIdx = 0 * n + 2 // (0, -2)
    const eastIdx = 2 * n + 4 // (2, 0)
    const southIdx = 4 * n + 2 // (0, 2)
    const westIdx = 2 * n + 0 // (-2, 0)

    expect(delay[northIdx]).toBeCloseTo(0, 6)
    expect(delay[eastIdx]).toBeGreaterThan(delay[northIdx])
    expect(delay[southIdx]).toBeGreaterThan(delay[eastIdx])
    expect(delay[westIdx]).toBeGreaterThan(delay[southIdx])
    for (let i = 0; i < cells.length; i++) {
      expect(ripple[i]).toBeGreaterThan(0)
    }
  })

  it('zeroes ripple on inner cells when band is true and within is given', () => {
    const n = 4
    const cells = makeGridCells(n, 0)
    const { ripple } = shiftWavePlan(cells, n, { kind: 'rotate', within: 1 })

    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]
      const onEdge = c.sx === 0 || c.sy === 0 || c.sx === n - 1 || c.sy === n - 1
      if (onEdge) {
        expect(ripple[i]).toBeGreaterThan(0)
      } else {
        expect(ripple[i]).toBe(0)
      }
    }
  })

  it('tilts gravity toward params.dir and falls back to edge when dir is omitted', () => {
    const n = 4
    const cells = makeGridCells(n, 0)
    const eastGravity = shiftWavePlan(cells, n, { kind: 'gravity', dir: 'E' })
    for (let i = 0; i < cells.length; i++) {
      if (cells[i].x > 0) expect(eastGravity.ripple[i]).toBeLessThan(0)
      else expect(eastGravity.ripple[i]).toBeGreaterThan(0)
    }

    const noDir = shiftWavePlan(cells, n, { kind: 'gravity' }, { x: -1.5, z: -1.5 })
    expect(noDir.delay[0]).toBeCloseTo(0, 6)
    expect(noDir.delay[cells.length - 1]).toBeGreaterThan(noDir.delay[0])
    for (let i = 0; i < cells.length; i++) {
      expect(noDir.ripple[i]).toBe(0)
    }
  })

  it('resolves the five new shift kinds to their own recipes', () => {
    expect(recipeFor('chasms')).toEqual({ sweep: 'converge', speedScale: 0.8, ripple: 0.2, shudderSinking: true })
    expect(recipeFor('halves')).toEqual({ sweep: 'ring', speedScale: 1.1, ripple: 0.2 })
    expect(recipeFor('eclipse')).toEqual({ sweep: 'radiate', speedScale: 0.9, ripple: 0.25 })
    expect(recipeFor('highlight')).toEqual({ sweep: 'spots', speedScale: 1.4, ripple: 0.3, spotRadius: 1 })
    expect(recipeFor('place')).toEqual({ sweep: 'spots', speedScale: 1.2, ripple: 0.35, spotRadius: 1.5 })
  })

  it('sweeps radiate (eclipse) outward from the target and falls back to edge without target', () => {
    const n = 6
    const cells = makeGridCells(n, 0.5)
    const target = { x: 2, y: 1 }
    const { delay, ripple } = shiftWavePlan(cells, n, { kind: 'eclipse', target })

    const jitterOnly = 0.5 * MOTION.wave.jitter
    const targetIdx = target.y * n + target.x
    const farIdx = (n - 1) * n + (n - 1)

    expect(delay[targetIdx]).toBeCloseTo(jitterOnly, 5)
    expect(delay[farIdx]).toBeGreaterThan(delay[targetIdx])
    for (let i = 0; i < cells.length; i++) {
      expect(ripple[i]).toBeGreaterThan(0)
      if (i !== targetIdx) {
        expect(delay[i]).toBeGreaterThan(delay[targetIdx])
      }
    }

    const noTarget = shiftWavePlan(cells, n, { kind: 'eclipse' }, { x: -2.5, z: -2.5 })
    expect(noTarget.delay[0]).toBeCloseTo(jitterOnly, 5)
    expect(noTarget.delay[farIdx]).toBeGreaterThan(noTarget.delay[0])
  })

  it('sweeps spots (highlight/place) from target boxes and zeroes ripple beyond spotRadius', () => {
    const n = 6
    const cells = makeGridCells(n, 0.25)
    const targets = [{ x: 1, y: 1, w: 2, h: 2 }]
    const { delay, ripple } = shiftWavePlan(cells, n, { kind: 'highlight', targets })

    const jitterOnly = 0.25 * MOTION.wave.jitter
    const insideIdx = 1 * n + 1
    const adjacentIdx = 1 * n + 0 // 0.5 squares from box border <= spotRadius (1)
    const farIdx = 5 * n + 5 // > 1 square from box border

    expect(delay[insideIdx]).toBeCloseTo(jitterOnly, 5)
    expect(delay[farIdx]).toBeGreaterThan(delay[insideIdx])
    expect(ripple[insideIdx]).toBeGreaterThan(0)
    expect(ripple[adjacentIdx]).toBeGreaterThan(0)
    expect(ripple[farIdx]).toBe(0)
  })

  it('falls back to edge with non-zero ripples everywhere when spots has no targets', () => {
    const n = 4
    const cells = makeGridCells(n, 0.25)
    const origin = { x: -1.5, z: -1.5 }
    const jitterOnly = 0.25 * MOTION.wave.jitter

    const missing = shiftWavePlan(cells, n, { kind: 'highlight' }, origin)
    const empty = shiftWavePlan(cells, n, { kind: 'highlight', targets: [] }, origin)
    const expectedEdge = shiftWavePlan(cells, n, { kind: 'default' }, origin)

    expect(missing.delay[0]).toBeCloseTo(jitterOnly, 5)
    expect(missing.delay[cells.length - 1]).toBeGreaterThan(missing.delay[0])
    expect(empty.delay).toEqual(missing.delay)
    expect(empty.ripple).toEqual(missing.ripple)

    for (let i = 0; i < cells.length; i++) {
      expect(missing.ripple[i]).toBeGreaterThan(0)
      expect(missing.delay[i]).toBeGreaterThanOrEqual(expectedEdge.delay[0])
    }
  })
})
