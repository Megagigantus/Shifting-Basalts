import { describe, expect, it, vi } from 'vitest'
import map3dData from '../../data/map-3d.json'
import type { BoardPiece } from '../../screens/BattleBoard'
import type { Plan, Sq } from '../plan/layout'
import { tokenSpecs, Tokens } from './tokens'

const cfg = map3dData.tokens
const step = map3dData.stoneStep

function makeFlatPlan(n = 10): Plan {
  const sq: Sq[] = Array.from({ length: n * n }, () => ({ kind: 'floor', h: 0, top: 0, arch: false }))
  return {
    n,
    sq,
    doors: [],
    entry: [],
    entrySide: 'south',
    routes: {},
    unreachable: [],
    carved: 0,
    hanging: [],
  }
}

function piece(x: number, y: number): BoardPiece {
  return { key: 'ws:1', kind: 'enemy', x, y, size: 1, art: null, label: 'Wardstone', fallback: 'WS', movable: true }
}

const SINK = step.sinkSec
const HOLD = step.holdSec
const RISE = step.riseSec
const FULL = SINK + HOLD + RISE

/** A token standing at (2, 2) with the world centres of (2, 2) and (6, 2), ready for a step. */
function setup() {
  const plan = makeFlatPlan(10)
  const tokens = new Tokens()
  const start = tokenSpecs([piece(2, 2)], plan, { dm: true })
  const end = tokenSpecs([piece(6, 2)], plan, { dm: true })
  tokens.setSpecs(start, 0)
  const group = tokens.group.children[0]
  return { plan, tokens, group, start: start[0], end: end[0] }
}

describe('stoneStep data', () => {
  it('has a note and valid numbers', () => {
    expect(typeof step._note).toBe('string')
    for (const key of ['sinkSec', 'holdSec', 'riseSec', 'extraDepth', 'overshoot', 'columnDip', 'columnLift'] as const) {
      expect(Number.isFinite(step[key])).toBe(true)
      expect(step[key]).toBeGreaterThanOrEqual(0)
    }
    expect(typeof step.dust).toBe('boolean')
    expect(step.sinkSec).toBeGreaterThan(0)
    expect(step.riseSec).toBeGreaterThan(0)
  })
})

describe('Tokens.playStoneStep', () => {
  it('sinks straight down below its start height while sinking', () => {
    const { tokens, group, start, end } = setup()
    tokens.playStoneStep('ws:1', start.centre, end.centre, 10)
    expect(tokens.hasStep('ws:1')).toBe(true)

    expect(tokens.update(10 + SINK * 0.5)).toBe(true)
    expect(group.position.y).toBeLessThan(start.centre[1])
    expect(group.position.x).toBeCloseTo(start.centre[0], 6)
    expect(group.position.z).toBeCloseTo(start.centre[2], 6)
    tokens.dispose()
  })

  it('is fully below the floor during the hold', () => {
    const { tokens, group, start, end } = setup()
    tokens.playStoneStep('ws:1', start.centre, end.centre, 0)
    expect(tokens.update(SINK + HOLD * 0.5)).toBe(true)

    // The token's top (base + card) must be under the floor surface.
    const fullHeight = cfg.baseHeight + cfg.cardLift + cfg.cardHeight * (start.baseRadius / cfg.baseRadius)
    expect(group.position.y + fullHeight).toBeLessThan(start.centre[1])
    // It has not jumped to the target column yet.
    expect(group.position.x).toBeCloseTo(start.centre[0], 6)
    tokens.dispose()
  })

  it('jumps to the target column below the floor and overshoots while rising, then lands exactly', () => {
    const { tokens, group, start, end } = setup()
    tokens.playStoneStep('ws:1', start.centre, end.centre, 0)

    expect(tokens.update(SINK + HOLD + RISE * 0.05)).toBe(true)
    expect(group.position.x).toBeCloseTo(end.centre[0], 6)
    expect(group.position.y).toBeLessThan(end.centre[1] - cfg.cardHeight * 0.5)

    expect(tokens.update(SINK + HOLD + RISE * 0.8)).toBe(true)
    expect(group.position.y).toBeGreaterThan(end.centre[1])
    expect(group.position.y).toBeCloseTo(end.centre[1] + step.overshoot, 6)

    expect(tokens.update(FULL + 0.01)).toBe(false)
    expect(tokens.hasStep('ws:1')).toBe(false)
    expect(group.position.x).toBe(end.centre[0])
    expect(group.position.y).toBe(end.centre[1])
    expect(group.position.z).toBe(end.centre[2])
    tokens.dispose()
  })

  it('does not hop when setSpecs moves the token during a step, and aims at the new square', () => {
    const { plan, tokens, group, start, end } = setup()
    tokens.playStoneStep('ws:1', start.centre, end.centre, 0)
    // The new position arrives through setSpecs just after the step starts.
    tokens.setSpecs(tokenSpecs([piece(6, 2)], plan, { dm: true }), 0.05)
    expect(tokens.hasStep('ws:1')).toBe(true)

    // A hop would slide the token sideways; a step stays over its own column while sinking.
    tokens.update(SINK * 0.5)
    expect(group.position.x).toBeCloseTo(start.centre[0], 6)

    tokens.update(FULL + 0.01)
    expect(group.position.x).toBe(end.centre[0])
    expect(group.position.y).toBe(end.centre[1])
    tokens.dispose()
  })

  it('still starts from the given start when setSpecs moved the token first', () => {
    const { plan, tokens, group, start, end } = setup()
    tokens.setSpecs(tokenSpecs([piece(6, 2)], plan, { dm: true }), 0)
    tokens.playStoneStep('ws:1', start.centre, end.centre, 0)
    tokens.update(SINK * 0.5)
    expect(group.position.x).toBeCloseTo(start.centre[0], 6)
    expect(group.position.y).toBeLessThan(start.centre[1])

    tokens.update(FULL + 0.01)
    expect(group.position.x).toBe(end.centre[0])
    tokens.dispose()
  })

  it('puts the token at the target at once with reduced motion', () => {
    const { tokens, group, start, end } = setup()
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) })
    try {
      tokens.playStoneStep('ws:1', start.centre, end.centre, 0)
      expect(tokens.hasStep('ws:1')).toBe(false)
      expect(group.position.x).toBe(end.centre[0])
      expect(group.position.y).toBe(end.centre[1])
      expect(group.position.z).toBe(end.centre[2])
      expect(tokens.update(0.1)).toBe(false)
    } finally {
      vi.unstubAllGlobals()
      tokens.dispose()
    }
  })

  it('does nothing for an unknown token key', () => {
    const { tokens, group, start, end } = setup()
    const before = group.position.clone()
    expect(() => tokens.playStoneStep('nope', start.centre, end.centre, 0)).not.toThrow()
    expect(tokens.hasStep('nope')).toBe(false)
    expect(tokens.hasStep('ws:1')).toBe(false)
    expect(tokens.update(0.5)).toBe(false)
    expect(group.position.equals(before)).toBe(true)
    tokens.dispose()
  })
})
