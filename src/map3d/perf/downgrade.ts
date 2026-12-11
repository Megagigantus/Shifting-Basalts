// Pure adaptive-downgrade state machine for the 3D map's quality tier.
import type { FrameStats } from './frameStats'
import { lowerTier } from './probe'
import { downgradeConfig, type DowngradeConfig } from './perfConfig'
import type { QualityLevel } from '../scene/quality'

/** What one downgrade update asks the map to do: nothing, drop a tier, turn bodies back into cards, or switch the device to 2D. */
export type DowngradeAction =
  | { kind: 'none' }
  | { kind: 'downgrade'; to: QualityLevel }
  | { kind: 'cardsOnly' }
  | { kind: 'fallback2d' }

/**
 * Tracks the in-visit quality tier and decides when slow frames earn a
 * downgrade. Average fps under the current tier's target for sustainSec
 * drops one tier; the cooldown after each change is the hysteresis so the
 * tier does not flicker. Sustained slow frames on low first turn built
 * creature bodies back into portrait cards (cardsOnly, once, only when
 * hasBodies says there are bodies), then switch the device to 2D
 * (fallback2d, once). The tier only ever moves down during a session;
 * restart re-arms the controller when a dev override returns to Auto or
 * the probe finishes.
 */
export class DowngradeController {
  private readonly cfg: DowngradeConfig
  private current: QualityLevel
  private lastChangeMs: number
  private streakStartMs: number | null = null
  private done = false
  private cardsOnlyUsed = false
  private hasBodies: () => boolean

  constructor(
    tier: QualityLevel,
    nowMs: number,
    cfg: DowngradeConfig = downgradeConfig(),
    hasBodies: () => boolean = () => false,
  ) {
    this.cfg = cfg
    this.current = tier
    this.lastChangeMs = nowMs
    this.hasBodies = hasBodies
  }

  /** The current tier as the controller knows it. */
  tier(): QualityLevel {
    return this.current
  }

  /**
   * Judge one sampler reading at nowMs. Returns downgrade once the tier
   * drops, cardsOnly once (when bodies exist) and then fallback2d as
   * sustained slow frames persist on low, and none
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
      if (!this.cardsOnlyUsed && this.hasBodies()) {
        this.cardsOnlyUsed = true
        this.lastChangeMs = nowMs
        this.streakStartMs = null
        return { kind: 'cardsOnly' }
      }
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
   * and the cards-only step and starts a fresh cooldown from nowMs. An
   * optional hasBodies replaces the stored body check.
   */
  restart(tier: QualityLevel, nowMs: number, hasBodies?: () => boolean): void {
    this.current = tier
    this.streakStartMs = null
    this.done = false
    this.cardsOnlyUsed = false
    if (hasBodies) this.hasBodies = hasBodies
    this.lastChangeMs = nowMs
  }
}