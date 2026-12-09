// Performance sampling and thresholds lookup from src/data/map-3d.json.
import map3dData from '../../data/map-3d.json'

/** Configuration for the rolling frame-time sampler. */
export interface SamplerConfig {
  windowSec: number
  gapResetMs: number
  minFrames: number
}

/** Top-level performance configuration block from map-3d.json. */
export interface PerfData {
  sampler: SamplerConfig
}

const perfData = map3dData.perf as unknown as PerfData

/** Return the frame-time sampler configuration from map-3d.json. */
export function samplerConfig(): SamplerConfig {
  return perfData.sampler
}
