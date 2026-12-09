// Performance sampling and thresholds lookup from src/data/map-3d.json.
import map3dData from '../../data/map-3d.json'

/** Configuration for the rolling frame-time sampler. */
export interface SamplerConfig {
  windowSec: number
  gapResetMs: number
  minFrames: number
}

/** Configuration for the dev stress switch (artificial CPU ms per frame choices). */
export interface StressConfig {
  stepsMs: number[]
}

/** Top-level performance configuration block from map-3d.json. */
export interface PerfData {
  sampler: SamplerConfig
  stress: StressConfig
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
