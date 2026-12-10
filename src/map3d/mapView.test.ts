import { describe, expect, it } from 'vitest'
import { effectiveView, map3dEnabled, readView } from './mapView'

describe('map3dEnabled', () => {
  it('is on for everyone with no URL flag (P7a flag off)', () => {
    expect(map3dEnabled({ search: '' })).toEqual({ enabled: true })
    expect(map3dEnabled({ search: '?foo=bar' })).toEqual({ enabled: true })
  })

  it('keeps old ?map3d=1 links working', () => {
    expect(map3dEnabled({ search: '?map3d=1' })).toEqual({ enabled: true })
    expect(map3dEnabled({ search: '?foo=bar&map3d=1' })).toEqual({ enabled: true })
  })

  it('turns off only for the ?map3d=0 escape hatch', () => {
    expect(map3dEnabled({ search: '?map3d=0' })).toEqual({ enabled: false })
    expect(map3dEnabled({ search: '?foo=bar&map3d=0' })).toEqual({ enabled: false })
    expect(map3dEnabled({ search: '?map3d=no' })).toEqual({ enabled: true })
  })
})

describe('readView', () => {
  it('defaults to 3d and returns 2d only for an exact stored "2d"', () => {
    expect(readView('2d')).toBe('2d')
    expect(readView('3d')).toBe('3d')
    expect(readView(null)).toBe('3d')
    expect(readView('')).toBe('3d')
    expect(readView('2D')).toBe('3d')
    expect(readView('other')).toBe('3d')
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

  it('opens a fresh device in 3D, and a slow one that fell back in 2D', () => {
    expect(effectiveView({ enabled: true, view: readView(null), fallback2d: false })).toBe('3d')
    expect(effectiveView({ enabled: true, view: readView(null), fallback2d: true })).toBe('2d')
  })
})
