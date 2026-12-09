// 2D/3D battle map view state: the dev / ?map3d=1 gate and the per-device choice.
import { useCallback, useEffect, useState } from 'react'
import { readFallback2d, writeFallback2d, writeStoredTier } from './perf/perfStore'

export type MapView = '2d' | '3d'

const ENABLED_KEY = 'basalts.map3d.enabled'
const VIEW_KEY = 'basalts.map3d.view'

/**
 * Determine whether the 2D/3D map switch is enabled for this device, and whether
 * the URL flag should update the stored override (`'1'` to remember, `null` to
 * forget, `undefined` to leave storage unchanged).
 */
export function map3dEnabled(opts: {
  dev: boolean
  search: string
  stored: string | null
}): { enabled: boolean; store: string | null | undefined } {
  const flag = new URLSearchParams(opts.search).get('map3d')
  if (flag === '1') return { enabled: true, store: '1' }
  if (flag === '0') return { enabled: opts.dev, store: null }
  return { enabled: opts.dev || opts.stored === '1', store: undefined }
}

/** Parse a stored view preference, defaulting anything other than `'3d'` to `'2d'`. */
export function readView(stored: string | null): MapView {
  return stored === '3d' ? '3d' : '2d'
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

/** Per-device 2D/3D map view state, gated by local dev or `?map3d=1`. */
export function useMapView(): {
  enabled: boolean
  view: MapView
  setView: (v: MapView) => void
  fallback2d: boolean
  fallBackTo2d: () => void
  retry3d: () => void
} {
  const [{ enabled, store }] = useState(() =>
    map3dEnabled({
      dev: import.meta.env.DEV,
      search: typeof window !== 'undefined' ? window.location.search : '',
      stored: safeGet(ENABLED_KEY),
    }),
  )

  useEffect(() => {
    if (store !== undefined) safeSet(ENABLED_KEY, store)
  }, [store])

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

