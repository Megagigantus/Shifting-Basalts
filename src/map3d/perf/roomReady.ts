// Pure timer for "room ready" time on the 3D map: from opening a room to its first full frame.

import { compileTimeoutMs } from './perfConfig'

/** Longest wait (ms) for the background shader compile before the first frame is drawn anyway (perf.roomReady in map-3d.json). */
export const COMPILE_TIMEOUT_MS = compileTimeoutMs()

/**
 * Measures how long a room takes to become ready. `arm` records a start when the
 * Stage is built, and the first `begin` (the first room) keeps that earlier start;
 * every later `begin` starts a fresh measurement. `finish` stops the clock once per
 * measurement and returns the elapsed time.
 */
export class RoomReadyTimer {
  private startMs: number | null = null
  private readyMs: number | null = null
  private armed = false

  /** Record the Stage construction time; the first room's measurement starts from here. */
  arm(nowMs: number): void {
    this.startMs = nowMs
    this.readyMs = null
    this.armed = true
  }

  /** Start measuring a room build at nowMs (the first call after `arm` keeps the armed start). */
  begin(nowMs: number): void {
    this.readyMs = null
    if (this.armed && this.startMs !== null) {
      this.armed = false
      return
    }
    this.armed = false
    this.startMs = nowMs
  }

  /** Stop the clock at nowMs. Returns the elapsed ms the first time only, else null. */
  finish(nowMs: number): number | null {
    if (this.startMs === null || this.readyMs !== null) return null
    this.readyMs = Math.max(0, nowMs - this.startMs)
    return this.readyMs
  }

  /** The measured time, or null until `finish` has run for the current measurement. */
  ms(): number | null {
    return this.readyMs
  }
}
