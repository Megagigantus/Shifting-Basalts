// Pure first-visit quality probe logic: tier hints and measurement-based tier pick.
import type { QualityLevel } from '../scene/quality'
import { QUALITY_LEVELS } from '../scene/quality'
import { downgradeConfig, probeConfig, type DowngradeConfig, type ProbeConfig } from './perfConfig'

/** Device hints for the first-visit probe (subset of DeviceInfo used by the cap rules). */
export interface ProbeHints {
  /** Screen width in CSS px. */
  screenW: number
  /** Screen height in CSS px. */
  screenH: number
  /** Reported navigator.deviceMemory in GB; null when the browser does not report it. */
  deviceMemoryGb: number | null
}

/** Measurement result for the probe's warm-up on a candidate tier. */
export interface ProbeMeasurement {
  /** The tier measured during warm-up. */
  tried: QualityLevel
  /** Average fps over the warm-up window; null when no frames were measured. */
  avgFps: number | null
}

/** Step one tier down in QUALITY_LEVELS order; low stays low. */
export function lowerTier(t: QualityLevel): QualityLevel {
  const i = QUALITY_LEVELS.indexOf(t)
  if (i < 0 || i === QUALITY_LEVELS.length - 1) return t
  return QUALITY_LEVELS[i + 1]
}

/** Return the lower of two tiers using QUALITY_LEVELS order. */
export function minTier(a: QualityLevel, b: QualityLevel): QualityLevel {
  return QUALITY_LEVELS.indexOf(a) >= QUALITY_LEVELS.indexOf(b) ? a : b
}

/** Highest starting tier the hints allow: start at high, capped by screen size and memory hints. */
export function capFromHints(
  hints: ProbeHints,
  cfg: ProbeConfig = probeConfig(),
): QualityLevel {
  const shortSide = Math.min(hints.screenW, hints.screenH)
  let cap: QualityLevel = 'high'
  if (shortSide > 0 && shortSide <= cfg.phoneMaxShortSidePx) {
    cap = minTier(cap, cfg.phoneCap)
  }
  if (typeof hints.deviceMemoryGb === 'number' && hints.deviceMemoryGb <= cfg.lowMemoryGb) {
    cap = minTier(cap, cfg.lowMemoryCap)
  }
  return cap
}

/** Tier to start a session at after the probe measurement: keep the tried tier when fps holds, else one lower. */
export function pickStartTier(
  input: ProbeMeasurement,
  down: DowngradeConfig = downgradeConfig(),
): QualityLevel {
  if (input.avgFps === null) return input.tried
  return input.avgFps >= down.belowFps[input.tried] ? input.tried : lowerTier(input.tried)
}
