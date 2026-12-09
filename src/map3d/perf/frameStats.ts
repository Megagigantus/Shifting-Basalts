// Pure rolling frame-time sampler for on-demand 3D rendering.
import { samplerConfig, type SamplerConfig } from './perfConfig'

/** Percentile share used for 1% low frame rate calculation. */
const LOW_PERCENTILE = 0.01

/** Rolling frame-rate summary over a window of rendered frame intervals. */
export interface FrameStats {
  avgFps: number
  low1Fps: number
  frames: number
  spanSec: number
}

interface IntervalSample {
  endMs: number
  dtMs: number
}

/** Compute average FPS and 1% low FPS from a list of frame intervals in milliseconds. */
export function summarizeIntervals(intervalsMs: readonly number[]): FrameStats | null {
  const frames = intervalsMs.length
  if (frames === 0) return null

  let sum = 0
  for (let i = 0; i < frames; i++) {
    sum += intervalsMs[i]
  }
  if (sum <= 0 || !Number.isFinite(sum)) return null

  const spanSec = sum / 1000
  const avgFps = frames / spanSec

  const slowCount = Math.max(1, Math.ceil(frames * LOW_PERCENTILE))
  const sorted = [...intervalsMs].sort((a, b) => b - a)
  let slowSum = 0
  for (let i = 0; i < slowCount; i++) {
    slowSum += sorted[i]
  }
  const slowMean = slowSum / slowCount
  if (slowMean <= 0 || !Number.isFinite(slowMean)) return null

  const low1Fps = 1000 / slowMean
  return { avgFps, low1Fps, frames, spanSec }
}

/** Rolling frame-time sampler that ignores idle gaps between on-demand render bursts. */
export class FrameSampler {
  private readonly cfg: SamplerConfig
  private lastMs: number | null = null
  private samples: IntervalSample[] = []

  constructor(cfg: SamplerConfig = samplerConfig()) {
    this.cfg = cfg
  }

  /** Record a rendered frame at monotonic timestamp nowMs (in milliseconds). */
  frame(nowMs: number): void {
    if (!Number.isFinite(nowMs)) return

    if (this.lastMs === null) {
      this.lastMs = nowMs
      return
    }

    const dtMs = nowMs - this.lastMs
    if (!Number.isFinite(dtMs) || dtMs <= 0) return

    this.lastMs = nowMs

    if (dtMs <= this.cfg.gapResetMs) {
      this.samples.push({ endMs: nowMs, dtMs })
    }

    const cutoff = nowMs - this.cfg.windowSec * 1000
    while (this.samples.length > 0 && this.samples[0].endMs < cutoff) {
      this.samples.shift()
    }
  }

  /** Return rolling stats for the current window, or null when below minFrames. */
  stats(): FrameStats | null {
    if (this.samples.length < this.cfg.minFrames) return null
    return summarizeIntervals(this.samples.map((s) => s.dtMs))
  }

  /** Clear recorded samples and the previous frame timestamp. */
  reset(): void {
    this.lastMs = null
    this.samples = []
  }
}
