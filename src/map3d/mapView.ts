// 2D/3D battle map view state: the ?map3d=0 escape hatch and the per-device choice.
import { useCallback, useState } from 'react'
import { readFallback2d, writeFallback2d, writeStoredTier } from './perf/perfStore'

export type MapView = '2d' | '3d'

const VIEW_KEY = 'basalts.map3d.view'

/**
 * Whether the 2D/3D map switch is on for this page load. Since P7a it is on for everyone;
 * `?map3d=0` in the URL is the escape hatch that forces 2D (and hides the switch) on that load.
 */
export function map3dEnabled(opts: { search: string }): { enabled: boolean } {
  return { enabled: new URLSearchParams(opts.search).get('map3d') !== '0' }
}

/**
 * Parse a stored view preference. A device that has not chosen yet gets 3D: the first-visit speed
 * check then picks its quality tier, and a device too slow even on Low falls back to 2D on its own.
 */
export function readView(stored: string | null): MapView {
  return stored === '2d' ? '2d' : '3d'
}

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function safeSet(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, value)
  } catch {
    // Private browsing or blocked storage: ignore.
  }
}

/** The view actually shown: 2D unless 3D is enabled, and 2D while the slow-device fallback is on. */
export function effectiveView(opts: { enabled: boolean; view: MapView; fallback2d: boolean }): MapView {
  if (!opts.enabled || opts.fallback2d) return '2d'
  return opts.view
}

/** Per-device 2D/3D map view state (3D by default; `?map3d=0` forces 2D). */
export function useMapView(): {
  enabled: boolean
  view: MapView
  setView: (v: MapView) => void
  fallback2d: boolean
  fallBackTo2d: () => void
  retry3d: () => void
} {
  const [{ enabled }] = useState(() =>
    map3dEnabled({ search: typeof window !== 'undefined' ? window.location.search : '' }),
  )

  const [rawView, setRawView] = useState<MapView>(() => readView(safeGet(VIEW_KEY)))
  const [rawFallback2d, setFallback2d] = useState<boolean>(() => readFallback2d())
  const fallback2d = enabled && rawFallback2d
  const view = effectiveView({ enabled, view: rawView, fallback2d })

  const fallBackTo2d = useCallback(() => {
    if (!enabled) return
    writeFallback2d(true)
    setFallback2d(true)
  }, [enabled])

  const retry3d = useCallback(() => {
    if (!enabled) return
    writeFallback2d(false)
    writeStoredTier(null)
    setFallback2d(false)
    setRawView('3d')
    safeSet(VIEW_KEY, '3d')
  }, [enabled])

  const setView = useCallback(
    (next: MapView) => {
      if (!enabled) return
      if (next === '3d' && fallback2d) {
        retry3d()
        return
      }
      setRawView(next)
      safeSet(VIEW_KEY, next)
    },
    [enabled, fallback2d, retry3d],
  )

  return { enabled, view, setView, fallback2d, fallBackTo2d, retry3d }
}
