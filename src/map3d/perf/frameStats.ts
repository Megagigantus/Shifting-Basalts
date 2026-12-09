// Pure rolling frame-time sampler for on-demand 3D rendering.
import { samplerConfig, type SamplerConfig } from './perfConfig'

/** Percentile share used for 1% low frame rate calculation. */
const LOW_PERCENTILE = 0.01

/** Rolling frame-rate summary over a window of rendered frame intervals. */
export interface FrameStats {
  avgFps: number
  /** fps of the median frame; a few one-off hitches (shader compile, asset load) barely move it. */
  medianFps: number
  low1Fps: number
  frames: number
  spanSec: number
}

interface IntervalSample {
  endMs: number
  dtMs: number
}

/** Compute average, median and 1% low FPS from a list of frame intervals in milliseconds. */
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
  // sorted is slowest first; the middle element (upper median for even counts) is the median frame time.
  const medianMs = sorted[Math.floor(frames / 2)]
  const medianFps = medianMs > 0 ? 1000 / medianMs : avgFps
  return { avgFps, medianFps, low1Fps, frames, spanSec }
}

/**
 * Rolling frame-time sampler that only measures frames drawn straight on from
 * the previous one. The Stage reports each frame as consecutive (scheduled by
 * the previous tick's continue-animating step) or not; a non-consecutive frame
 * followed an idle pause, so only its timestamp is refreshed, never recorded.
 * Intervals longer than maxFrameMs are dropped as stalls (tab switch, debugger).
 * The window keeps the last windowSec of frames but never fewer than the newest
 * minFrames, so very slow devices still get numbers.
 */
export class FrameSampler {
  private readonly cfg: SamplerConfig
  private lastMs: number | null = null
  private samples: IntervalSample[] = []

  constructor(cfg: SamplerConfig = samplerConfig()) {
    this.cfg = cfg
  }

  /**
   * Record a rendered frame at monotonic timestamp nowMs (in milliseconds).
   * When consecutive is false (or this is the first frame) only the previous
   * frame timestamp is refreshed; otherwise the interval since the previous
   * frame is recorded unless it is a stall over maxFrameMs.
   */
  frame(nowMs: number, consecutive = true): void {
    if (!Number.isFinite(nowMs)) return

    if (!consecutive || this.lastMs === null) {
      this.lastMs = nowMs
      return
    }

    const dtMs = nowMs - this.lastMs
    if (!Number.isFinite(dtMs) || dtMs <= 0) return

    this.lastMs = nowMs

    if (dtMs <= this.cfg.maxFrameMs) {
      this.samples.push({ endMs: nowMs, dtMs })
    }

    // Prune intervals ending before the window, but never below the newest
    // minFrames, so at 1 fps the window stretches to the last minFrames frames.
    const cutoff = nowMs - this.cfg.windowSec * 1000
    while (this.samples.length > this.cfg.minFrames && this.samples[0].endMs < cutoff) {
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
