import { describe, expect, it } from 'vitest'
import { emptyDungeonLayer, emptyProfile, type Character } from '../model/character'
import type { RunState, TableStage } from '../model/run'
import { newRunState } from './runFlow'
import {
  clearTable,
  DEFAULT_STAGE,
  setCurtain,
  setGridLabels,
  setNoTv,
  setTableLayout,
  showOnTable,
  stageOf,
} from './tableStage'

const char = (id: string): Character => ({
  ...emptyProfile(),
  ...emptyDungeonLayer(),
  id,
  name: id,
  level: 5,
})

const makeState = (tableStage?: RunState['run']['tableStage']): RunState => {
  const state = newRunState('r1', 'ABCD', [char('a')], [])
  return tableStage === undefined
    ? state
    : { ...state, run: { ...state.run, tableStage } }
}

function expectCompleteStage(stage: TableStage | null | undefined) {
  expect(stage).toBeTruthy()
  expect(Object.keys(stage!).sort()).toEqual(['art', 'curtain', 'labels', 'layout', 'noTv'])
  for (const val of Object.values(stage!)) {
    expect(val).not.toBeUndefined()
  }
  if (stage!.art !== null) {
    expect(Object.keys(stage!.art).sort()).toEqual(['src', 'subtitle', 'title'])
    for (const val of Object.values(stage!.art)) {
      expect(val).not.toBeUndefined()
    }
  }
}

describe('stageOf', () => {
  it('returns DEFAULT_STAGE when tableStage is missing or null', () => {
    expect(stageOf(makeState().run)).toEqual(DEFAULT_STAGE)
    expect(stageOf(makeState(null).run)).toEqual(DEFAULT_STAGE)
  })

  it('repairs an invalid layout and missing fields', () => {
    const broken = {
      curtain: true,
      layout: 'widescreen',
    } as unknown as TableStage
    const stage = stageOf(makeState(broken).run)
    expect(stage).toEqual({
      curtain: true,
      layout: 'balanced',
      labels: true,
      art: null,
      noTv: false,
    })
    expectCompleteStage(stage)
  })

  it('repairs a non-boolean noTv to false', () => {
    const broken = { noTv: 'yes' } as unknown as TableStage
    const stage = stageOf(makeState(broken).run)
    expect(stage.noTv).toBe(false)
    expectCompleteStage(stage)
  })
})

describe('tableStage setters', () => {
  it('setCurtain updates only curtain and produces a complete stage with no undefined values', () => {
    const initial = showOnTable(setTableLayout(makeState(), 'map'), {
      src: '/art/boss.png',
      title: 'Boss',
      subtitle: 'Floor 1',
    })
    const next = setCurtain(initial, true)
    expect(next.run.tableStage).toEqual({
      curtain: true,
      layout: 'map',
      labels: true,
      art: { src: '/art/boss.png', title: 'Boss', subtitle: 'Floor 1' },
      noTv: false,
    })
    expectCompleteStage(next.run.tableStage)
  })

  it('setTableLayout updates only layout and throws on an unknown layout', () => {
    const initial = showOnTable(setCurtain(makeState(), true), {
      src: '/art/map.png',
      title: 'Maze',
    })
    const next = setTableLayout(initial, 'map')
    expect(next.run.tableStage).toEqual({
      curtain: true,
      layout: 'map',
      labels: true,
      art: { src: '/art/map.png', title: 'Maze', subtitle: null },
      noTv: false,
    })
    expectCompleteStage(next.run.tableStage)
    expect(() => setTableLayout(initial, 'split' as never)).toThrow('Unknown table layout.')
  })

  it('showOnTable trims title/subtitle, defaults empty title, nulls empty subtitle, and throws on empty src', () => {
    const base = setCurtain(setTableLayout(makeState(), 'map'), true)

    const withDetails = showOnTable(base, {
      src: '/art/relic.png',
      title: '  Obsidian Key  ',
      subtitle: '  Found in vault  ',
    })
    expect(withDetails.run.tableStage).toEqual({
      curtain: true,
      layout: 'map',
      labels: true,
      art: { src: '/art/relic.png', title: 'Obsidian Key', subtitle: 'Found in vault' },
      noTv: false,
    })
    expectCompleteStage(withDetails.run.tableStage)

    const withDefaults = showOnTable(base, {
      src: '/art/mystery.png',
      title: '   ',
      subtitle: '   ',
    })
    expect(withDefaults.run.tableStage).toEqual({
      curtain: true,
      layout: 'map',
      labels: true,
      art: { src: '/art/mystery.png', title: 'Untitled', subtitle: null },
      noTv: false,
    })
    expectCompleteStage(withDefaults.run.tableStage)

    expect(() => showOnTable(base, { src: '', title: 'A' })).toThrow('Nothing to show.')
    expect(() => showOnTable(base, { src: '   ', title: 'A' })).toThrow('Nothing to show.')
  })

  it('clearTable nulls art while keeping curtain and layout', () => {
    const shown = showOnTable(setCurtain(setTableLayout(makeState(), 'map'), true), {
      src: '/art/boss.png',
      title: 'Boss',
      subtitle: 'Floor 2',
    })
    const cleared = clearTable(shown)
    expect(cleared.run.tableStage).toEqual({
      curtain: true,
      layout: 'map',
      labels: true,
      art: null,
      noTv: false,
    })
    expectCompleteStage(cleared.run.tableStage)
  })

  it('setNoTv turns noTv on while keeping other fields unchanged, and turns it back off', () => {
    const initial = setGridLabels(
      showOnTable(setCurtain(setTableLayout(makeState(), 'map'), true), {
        src: '/art/boss.png',
        title: 'Boss',
        subtitle: 'Floor 1',
      }),
      false,
    )

    const on = setNoTv(initial, true)
    expect(on.run.tableStage).toEqual({
      curtain: true,
      layout: 'map',
      labels: false,
      art: { src: '/art/boss.png', title: 'Boss', subtitle: 'Floor 1' },
      noTv: true,
    })
    expectCompleteStage(on.run.tableStage)

    const off = setNoTv(on, false)
    expect(off.run.tableStage).toEqual({
      curtain: true,
      layout: 'map',
      labels: false,
      art: { src: '/art/boss.png', title: 'Boss', subtitle: 'Floor 1' },
      noTv: false,
    })
    expectCompleteStage(off.run.tableStage)
  })

  it('does not mutate the input state', () => {
    const original = showOnTable(makeState(), {
      src: '/art/boss.png',
      title: 'Boss',
      subtitle: 'Floor 1',
    })
    const snapshot = structuredClone(original)

    setCurtain(original, true)
    setTableLayout(original, 'map')
    showOnTable(original, { src: '/art/other.png', title: 'Other', subtitle: 'Sub' })
    clearTable(original)

    expect(original).toEqual(snapshot)
  })
})

describe('grid labels', () => {
  it('default on, toggle off and on, and repair a missing value', () => {
    expect(stageOf(makeState().run).labels).toBe(true)
    const off = setGridLabels(makeState(), false)
    expect(off.run.tableStage).toEqual({ curtain: false, layout: 'balanced', labels: false, art: null, noTv: false })
    expect(setGridLabels(off, true).run.tableStage?.labels).toBe(true)
  })
})
