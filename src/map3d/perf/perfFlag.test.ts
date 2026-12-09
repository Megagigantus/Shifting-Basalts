import { describe, expect, it } from 'vitest'
import { perfEnabled } from './perfFlag'

describe('perfEnabled', () => {
  it('enables and remembers when ?perf=1 is present', () => {
    expect(perfEnabled({ search: '?perf=1', stored: null })).toEqual({ enabled: true, store: '1' })
  })

  it('disables and forgets when ?perf=0 is present', () => {
    expect(perfEnabled({ search: '?perf=0', stored: '1' })).toEqual({ enabled: false, store: null })
  })

  it('enables from a stored "1" when no flag is in search', () => {
    expect(perfEnabled({ search: '', stored: '1' })).toEqual({ enabled: true, store: undefined })
  })

  it('stays disabled when nothing is set', () => {
    expect(perfEnabled({ search: '', stored: null })).toEqual({ enabled: false, store: undefined })
    expect(perfEnabled({ search: '', stored: 'yes' })).toEqual({ enabled: false, store: undefined })
  })

  it('ignores other query params alongside perf=1', () => {
    expect(perfEnabled({ search: '?map3d=1&perf=1', stored: null })).toEqual({ enabled: true, store: '1' })
  })
})
