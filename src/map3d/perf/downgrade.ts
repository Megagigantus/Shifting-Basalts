// Pure adaptive-downgrade state machine for the 3D map's quality tier.
import type { FrameStats } from './frameStats'
import { lowerTier } from './probe'
import { downgradeConfig, type DowngradeConfig } from './perfConfig'
import type { QualityLevel } from '../scene/quality'

/** What one downgrade update asks the map to do: nothing, drop a tier, or switch the device to 2D. */
export type DowngradeAction =
  | { kind: 'none' }
  | { kind: 'downgrade'; to: QualityLevel }
  | { kind: 'fallback2d' }

/**
 * Tracks the in-visit quality tier and decides when slow frames earn a
 * downgrade. Average fps under the current tier's target for sustainSec
 * drops one tier; the cooldown after each change is the hysteresis so the
 * tier does not flicker. Sustained slow frames on low switch the device to
 * 2D (fallback2d, once). The tier only ever moves down during a session;
 * restart re-arms the controller when a dev override returns to Auto or
 * the probe finishes.
 */
export class DowngradeController {
  private readonly cfg: DowngradeConfig
  private current: QualityLevel
  private lastChangeMs: number
  private streakStartMs: number | null = null
  private done = false

  constructor(tier: QualityLevel, nowMs: number, cfg: DowngradeConfig = downgradeConfig()) {
    this.cfg = cfg
    this.current = tier
    this.lastChangeMs = nowMs
  }

  /** The current tier as the controller knows it. */
  tier(): QualityLevel {
    return this.current
  }

  /**
   * Judge one sampler reading at nowMs. Returns downgrade once the tier
   * drops, fallback2d once sustained slow frames hit low, and none
   * otherwise: during the cooldown, on missing stats (no data is not
   * evidence of slowness), while fps holds, and forever after fallback2d.
   */
  update(nowMs: number, stats: FrameStats | null): DowngradeAction {
    if (this.done) return { kind: 'none' }

    if (nowMs - this.lastChangeMs < this.cfg.cooldownSec * 1000) {
      this.streakStartMs = null
      return { kind: 'none' }
    }

    if (stats === null) {
      this.streakStartMs = null
      return { kind: 'none' }
    }

    if (stats.medianFps >= this.cfg.belowFps[this.current]) {
      this.streakStartMs = null
      return { kind: 'none' }
    }

    if (this.streakStartMs === null) this.streakStartMs = nowMs
    if (nowMs - this.streakStartMs < this.cfg.sustainSec * 1000) return { kind: 'none' }

    if (this.current === 'low') {
      this.done = true
      this.streakStartMs = null
      return { kind: 'fallback2d' }
    }

    this.current = lowerTier(this.current)
    this.lastChangeMs = nowMs
    this.streakStartMs = null
    return { kind: 'downgrade', to: this.current }
  }

  /**
   * Re-arm the controller at a new tier (a dev override returning to Auto,
   * or the probe finishing): clears the slow streak and the fallback flag
   * and starts a fresh cooldown from nowMs.
   */
  restart(tier: QualityLevel, nowMs: number): void {
    this.current = tier
    this.streakStartMs = null
    this.done = false
    this.lastChangeMs = nowMs
  }
}