import { describe, expect, it } from 'vitest'
import { emptyDungeonLayer, emptyProfile, type Character } from '../model/character'
import type { RunState } from '../model/run'
import { enterRoom, startFloor } from './roomFlow'
import { clearRoom, defeatBoss, newRunState } from './runFlow'
import {
  addTemplate,
  clearTemplates,
  LINE_WIDTH_FEET,
  MAX_TEMPLATES,
  moveTemplate,
  removeTemplate,
  rotateTemplate,
  ROTATION_STEP,
  TEMPLATE_SHAPES,
  TEMPLATE_SIZES,
} from './templates'

function seeded(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

const char = (id: string, upgrades: Record<string, number> = {}): Character => ({
  ...emptyProfile(),
  ...emptyDungeonLayer(),
  id,
  name: id,
  level: 5,
  upgrades,
})

const start = (chars = [char('a'), char('b')], seed = 1) => startFloor(newRunState('r', 'X', chars, []), seeded(seed))

const reprieveRoom = (): RunState => {
  let state = start()
  state = {
    ...state,
    dm: { ...state.dm!, floorPlan: ['combat', 'reprieve', 'combat', 'combat'] },
    run: { ...state.run, room: 2 },
  }
  return enterRoom(state, seeded(6))
}

const bossRoom = (): RunState => {
  let state = start()
  for (let i = 0; i < 4; i++) state = enterRoom(clearRoom(state, 'combat'), seeded(70 + i))
  return state
}

const undefinedPaths = (value: unknown, path = ''): string[] => {
  if (value === undefined) return [path]
  if (value === null || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([k, v]) => undefinedPaths(v, `${path}.${k}`))
}

describe('spell template data', () => {
  it('loads shapes, sizes, line width, rotation step, and max per room from JSON', () => {
    expect(TEMPLATE_SHAPES.map((s) => s.id)).toEqual(['circle', 'cone', 'line', 'cube'])
    expect(TEMPLATE_SIZES).toEqual([10, 15, 20, 30])
    expect(LINE_WIDTH_FEET).toBe(5)
    expect(ROTATION_STEP).toBe(45)
    expect(MAX_TEMPLATES).toBe(8)
  })
})

describe('addTemplate', () => {
  it('places a centred template with stable incrementing ids and mirrors into roomView', () => {
    let state = start()
    expect('templates' in state.dm!.room!).toBe(false)
    expect(state.run.roomView?.templates).toEqual([])

    const squares = state.dm!.room!.map!.squares
    state = addTemplate(state, 'circle', 20)
    expect(state.dm?.room?.templates).toEqual([
      { id: 'tpl-1', shape: 'circle', size: 20, x: squares / 2, y: squares / 2, angle: 0 },
    ])
    expect(state.run.roomView?.templates).toEqual(state.dm?.room?.templates)
    expect(state.run.roomView?.templates).not.toBe(state.dm?.room?.templates)

    state = addTemplate(state, 'cone', 15)
    expect(state.dm?.room?.templates?.map((t) => t.id)).toEqual(['tpl-1', 'tpl-2'])

    state = removeTemplate(state, 'tpl-1')
    state = addTemplate(state, 'line', 30)
    expect(state.dm?.room?.templates?.map((t) => t.id)).toEqual(['tpl-2', 'tpl-3'])
    expect(state.run.roomView?.templates).toEqual(state.dm?.room?.templates)
  })

  it('works in boss rooms too', () => {
    let state = bossRoom()
    const squares = state.dm!.room!.map!.squares
    state = addTemplate(state, 'cube', 10)
    expect(state.dm?.room?.templates).toEqual([
      { id: 'tpl-1', shape: 'cube', size: 10, x: squares / 2, y: squares / 2, angle: 0 },
    ])
    expect(state.run.roomView?.templates).toEqual(state.dm?.room?.templates)
  })

  it('does not mutate previous state', () => {
    const before = addTemplate(start(), 'circle', 20)
    const snapshot = structuredClone(before)
    const after = moveTemplate(rotateTemplate(addTemplate(before, 'cone', 15), 'tpl-1', 1), 'tpl-1', 1, 2)
    expect(before).toEqual(snapshot)
    expect(after.dm?.room?.templates).not.toEqual(before.dm?.room?.templates)
  })

  it('throws on unknown shape, unknown size, or exceeding MAX_TEMPLATES', () => {
    let state = start()
    expect(() => addTemplate(state, 'sphere', 20)).toThrow('Unknown template shape.')
    expect(() => addTemplate(state, 'circle', 25)).toThrow('Unknown template size.')

    for (let i = 0; i < MAX_TEMPLATES; i++) {
      state = addTemplate(state, 'circle', 10)
    }
    expect(state.dm?.room?.templates).toHaveLength(MAX_TEMPLATES)
    expect(() => addTemplate(state, 'circle', 10)).toThrow('Too many templates in this room.')
  })

  it('throws in a Reprieve, when there is no map, or when there is no room', () => {
    const reprieve = reprieveRoom()
    expect(reprieve.dm?.room?.kind).toBe('reprieve')
    expect(() => addTemplate(reprieve, 'circle', 20)).toThrow("There's no battle map to place a template on.")

    const noRoom = enterRoom(defeatBoss(bossRoom()), seeded(20))
    expect(noRoom.dm?.room).toBeNull()
    expect(() => addTemplate(noRoom, 'circle', 20)).toThrow("There's no battle map to place a template on.")

    const base = start()
    const noMap: RunState = {
      ...base,
      dm: { ...base.dm!, room: { ...base.dm!.room!, map: null } },
    }
    expect(() => addTemplate(noMap, 'circle', 20)).toThrow("There's no battle map to place a template on.")
  })
})

describe('moveTemplate and rotateTemplate', () => {
  it('clamps coordinates to 0..squares and rounds to the nearest 0.5 square', () => {
    let state = addTemplate(start(), 'circle', 20)
    const squares = state.dm!.room!.map!.squares

    state = moveTemplate(state, 'tpl-1', 3.24, 3.26)
    expect(state.dm?.room?.templates?.[0]).toMatchObject({ x: 3, y: 3.5 })
    expect(state.run.roomView?.templates?.[0]).toMatchObject({ x: 3, y: 3.5 })

    state = moveTemplate(state, 'tpl-1', 3.74, 3.75)
    expect(state.dm?.room?.templates?.[0]).toMatchObject({ x: 3.5, y: 4 })

    state = moveTemplate(state, 'tpl-1', -4.3, squares + 5)
    expect(state.dm?.room?.templates?.[0]).toMatchObject({ x: 0, y: squares })
    expect(Object.is(state.dm?.room?.templates?.[0].x, 0)).toBe(true)

    state = moveTemplate(state, 'tpl-1', -0.1, -0)
    expect(Object.is(state.dm?.room?.templates?.[0].x, 0)).toBe(true)
    expect(Object.is(state.dm?.room?.templates?.[0].y, 0)).toBe(true)
  })

  it('rotates by ROTATION_STEP and wraps between 0 and 359', () => {
    let state = addTemplate(start(), 'cone', 15)
    expect(state.dm?.room?.templates?.[0].angle).toBe(0)

    state = rotateTemplate(state, 'tpl-1', -1)
    expect(state.dm?.room?.templates?.[0].angle).toBe(315)
    expect(state.run.roomView?.templates?.[0].angle).toBe(315)

    state = rotateTemplate(state, 'tpl-1', 1)
    expect(state.dm?.room?.templates?.[0].angle).toBe(0)
    expect(state.run.roomView?.templates?.[0].angle).toBe(0)

    state = rotateTemplate(state, 'tpl-1', 1)
    expect(state.dm?.room?.templates?.[0].angle).toBe(45)
  })

  it('throws on unknown id or missing battle map', () => {
    const state = addTemplate(start(), 'circle', 20)
    expect(() => moveTemplate(state, 'tpl-99', 1, 1)).toThrow('That template is gone.')
    expect(() => rotateTemplate(state, 'tpl-99', 1)).toThrow('That template is gone.')

    const reprieve = reprieveRoom()
    expect(() => moveTemplate(reprieve, 'tpl-1', 1, 1)).toThrow("There's no battle map to place a template on.")
    expect(() => rotateTemplate(reprieve, 'tpl-1', 1)).toThrow("There's no battle map to place a template on.")
  })
})

describe('removeTemplate, clearTemplates, room transitions, and Firestore safety', () => {
  it('removes one template or clears all, and throws on unknown id or missing battle map', () => {
    let state = addTemplate(addTemplate(start(), 'circle', 20), 'line', 30)
    state = removeTemplate(state, 'tpl-1')
    expect(state.dm?.room?.templates?.map((t) => t.id)).toEqual(['tpl-2'])
    expect(state.run.roomView?.templates?.map((t) => t.id)).toEqual(['tpl-2'])

    expect(() => removeTemplate(state, 'tpl-1')).toThrow('That template is gone.')

    state = clearTemplates(state)
    expect(state.dm?.room?.templates).toEqual([])
    expect(state.run.roomView?.templates).toEqual([])

    const reprieve = reprieveRoom()
    expect(() => removeTemplate(reprieve, 'tpl-1')).toThrow("There's no battle map to place a template on.")
    expect(() => clearTemplates(reprieve)).toThrow("There's no battle map to place a template on.")
  })

  it('entering the next room starts with no templates', () => {
    const withTpl = addTemplate(start(), 'circle', 20)
    expect(withTpl.dm?.room?.templates).toHaveLength(1)

    const next = enterRoom(clearRoom(withTpl, 'combat'), seeded(2))
    expect('templates' in next.dm!.room!).toBe(false)
    expect(next.run.roomView?.templates).toEqual([])
  })

  it('never leaves undefined values in dm.room or run.roomView after template operations', () => {
    let state = addTemplate(start(), 'circle', 20)
    expect(undefinedPaths(state.dm!.room)).toEqual([])
    expect(undefinedPaths(state.run.roomView)).toEqual([])

    state = addTemplate(state, 'cone', 15)
    state = moveTemplate(state, 'tpl-1', 2.4, 3.6)
    state = rotateTemplate(state, 'tpl-2', -1)
    expect(undefinedPaths(state.dm!.room)).toEqual([])
    expect(undefinedPaths(state.run.roomView)).toEqual([])

    state = removeTemplate(state, 'tpl-1')
    expect(undefinedPaths(state.dm!.room)).toEqual([])
    expect(undefinedPaths(state.run.roomView)).toEqual([])

    state = clearTemplates(state)
    expect(undefinedPaths(state.dm!.room)).toEqual([])
    expect(undefinedPaths(state.run.roomView)).toEqual([])
  })
})
