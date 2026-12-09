import { describe, expect, it } from 'vitest'
import { effectiveView, map3dEnabled, readView } from './mapView'

describe('map3dEnabled', () => {
  it('turns off by default when nothing is set outside dev', () => {
    expect(map3dEnabled({ dev: false, search: '', stored: null })).toEqual({
      enabled: false,
      store: undefined,
    })
  })

  it('enables in dev without changing stored preference', () => {
    expect(map3dEnabled({ dev: true, search: '', stored: null })).toEqual({
      enabled: true,
      store: undefined,
    })
  })

  it('enables and remembers when ?map3d=1 is present', () => {
    expect(map3dEnabled({ dev: false, search: '?map3d=1', stored: null })).toEqual({
      enabled: true,
      store: '1',
    })
    expect(map3dEnabled({ dev: false, search: '?foo=bar&map3d=1', stored: null })).toEqual({
      enabled: true,
      store: '1',
    })
  })

  it('stays enabled when stored is "1" and no flag is in search', () => {
    expect(map3dEnabled({ dev: false, search: '', stored: '1' })).toEqual({
      enabled: true,
      store: undefined,
    })
  })

  it('ignores unexpected stored or query values', () => {
    expect(map3dEnabled({ dev: false, search: '?map3d=yes', stored: 'true' })).toEqual({
      enabled: false,
      store: undefined,
    })
  })

  it('forgets stored flag on ?map3d=0 and stays enabled only in dev', () => {
    expect(map3dEnabled({ dev: false, search: '?map3d=0', stored: '1' })).toEqual({
      enabled: false,
      store: null,
    })
    expect(map3dEnabled({ dev: true, search: '?map3d=0', stored: '1' })).toEqual({
      enabled: true,
      store: null,
    })
  })
})

describe('readView', () => {
  it('returns "3d" only for exact "3d" and "2d" otherwise', () => {
    expect(readView('3d')).toBe('3d')
    expect(readView('2d')).toBe('2d')
    expect(readView(null)).toBe('2d')
    expect(readView('')).toBe('2d')
    expect(readView('3D')).toBe('2d')
    expect(readView('other')).toBe('2d')
  })
})

describe('effectiveView', () => {
  it('is 2d whenever 3D is not enabled', () => {
    expect(effectiveView({ enabled: false, view: '3d', fallback2d: false })).toBe('2d')
    expect(effectiveView({ enabled: false, view: '3d', fallback2d: true })).toBe('2d')
    expect(effectiveView({ enabled: false, view: '2d', fallback2d: false })).toBe('2d')
  })

  it('is 2d when enabled and the fallback is on, even if the view is 3d', () => {
    expect(effectiveView({ enabled: true, view: '3d', fallback2d: true })).toBe('2d')
    expect(effectiveView({ enabled: true, view: '2d', fallback2d: true })).toBe('2d')
  })

  it('follows the chosen view when enabled and no fallback', () => {
    expect(effectiveView({ enabled: true, view: '3d', fallback2d: false })).toBe('3d')
    expect(effectiveView({ enabled: true, view: '2d', fallback2d: false })).toBe('2d')
  })
})
