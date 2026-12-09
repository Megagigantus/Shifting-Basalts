// Performance sampling and thresholds lookup from src/data/map-3d.json.
import map3dData from '../../data/map-3d.json'
import type { QualityLevel } from '../scene/quality'

/** Configuration for the rolling frame-time sampler. */
export interface SamplerConfig {
  windowSec: number
  maxFrameMs: number
  minFrames: number
}

/** Configuration for the dev stress switch (artificial CPU ms per frame choices). */
export interface StressConfig {
  stepsMs: number[]
}

/** Configuration for the first-visit quality probe (warm-up length and device hints). */
export interface ProbeConfig {
  /** Milliseconds of continuous rendering measured on a first visit. */
  warmupMs: number
  /** Milliseconds at the start of the warm-up ignored before measuring. */
  settleMs: number
  /** A screen's shorter side (CSS px) at or below this counts as phone-sized. */
  phoneMaxShortSidePx: number
  /** Tier cap for phone-sized screens. */
  phoneCap: QualityLevel
  /** Reported device memory (GB) at or below this counts as low memory. */
  lowMemoryGb: number
  /** Tier cap for low-memory devices. */
  lowMemoryCap: QualityLevel
}

/** Configuration for the in-visit tier downgrade rules. */
export interface DowngradeConfig {
  /** Average fps under this value for the given tier counts as slow. */
  belowFps: Record<QualityLevel, number>
  /** Seconds of sustained slow frames before dropping one tier. */
  sustainSec: number
  /** Seconds to wait after a tier change before judging again. */
  cooldownSec: number
}

/** Top-level performance configuration block from map-3d.json. */
export interface PerfData {
  sampler: SamplerConfig
  stress: StressConfig
  probe: ProbeConfig
  downgrade: DowngradeConfig
  roomReady: { compileTimeoutMs: number }
}

const perfData = map3dData.perf as unknown as PerfData

/** Return the frame-time sampler configuration from map-3d.json. */
export function samplerConfig(): SamplerConfig {
  return perfData.sampler
}

/** Return the dev stress switch configuration from map-3d.json. */
export function stressConfig(): StressConfig {
  return perfData.stress
}

/** Return the first-visit probe configuration from map-3d.json. */
export function probeConfig(): ProbeConfig {
  return perfData.probe
}

/** Return the in-visit downgrade configuration from map-3d.json. */
export function downgradeConfig(): DowngradeConfig {
  return perfData.downgrade
}

/** Longest wait (ms) for the background shader compile before a room's first frame is drawn anyway. */
export function compileTimeoutMs(): number {
  return perfData.roomReady.compileTimeoutMs
}
