// Per-device ?perf=1 gate for the 3D perf overlay: URL flag plus remembered localStorage choice.
import { useEffect, useState } from 'react'

const PERF_KEY = 'basalts.map3d.perf'

/**
 * Determine whether the perf overlay is enabled for this device, and whether
 * the URL flag should update the stored override (`'1'` to remember, `null` to
 * forget, `undefined` to leave storage unchanged). Unlike the map3d flag, there
 * is no dev default: only the URL flag or a stored `'1'` turns perf on.
 */
export function perfEnabled(opts: {
  search: string
  stored: string | null
}): { enabled: boolean; store: string | null | undefined } {
  const flag = new URLSearchParams(opts.search).get('perf')
  if (flag === '1') return { enabled: true, store: '1' }
  if (flag === '0') return { enabled: false, store: null }
  return { enabled: opts.stored === '1', store: undefined }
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

/** Whether the dev perf overlay is enabled, remembering `?perf=1` / `?perf=0` per device. */
export function usePerfFlag(): boolean {
  const [{ enabled, store }] = useState(() =>
    perfEnabled({
      search: typeof window !== 'undefined' ? window.location.search : '',
      stored: safeGet(PERF_KEY),
    }),
  )

  useEffect(() => {
    if (store !== undefined) safeSet(PERF_KEY, store)
  }, [store])

  return enabled
}
