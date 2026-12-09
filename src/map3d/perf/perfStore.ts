// Per-device localStorage store for the remembered 3D quality tier and 2D fallback flag.
import type { QualityLevel } from '../scene/quality'
import { isQualityLevel } from '../scene/quality'

/** localStorage key for the remembered render quality tier. */
export const TIER_KEY = 'basalts.map3d.tier'

/** localStorage key for the 2D fallback flag ('1' when the device fell back to 2D). */
export const FALLBACK_2D_KEY = 'basalts.map3d.fallback2d'

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function safeSet(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, value)
  } catch {
    // Private browsing or blocked storage: ignore.
  }
}

/** Read the remembered render quality tier for this device; null when unset or invalid. */
export function readStoredTier(): QualityLevel | null {
  const stored = safeGet(TIER_KEY)
  return stored !== null && isQualityLevel(stored) ? stored : null
}

/** Remember a render quality tier for this device; null removes the stored value. */
export function writeStoredTier(t: QualityLevel | null): void {
  safeSet(TIER_KEY, t)
}

/** Whether this device is remembered as using the 2D fallback map. */
export function readFallback2d(): boolean {
  return safeGet(FALLBACK_2D_KEY) === '1'
}

/** Remember whether this device uses the 2D fallback map; false removes the stored flag. */
export function writeFallback2d(on: boolean): void {
  safeSet(FALLBACK_2D_KEY, on ? '1' : null)
}
