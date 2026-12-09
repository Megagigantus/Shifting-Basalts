// Dev-only entry point for map3d-review.html: mounts Stage directly and exposes window.__map3d.
import type { RoomLook } from '../../rules/map3dLook'
import type { ShiftStamp, SpellTemplate } from '../../rules/rooms'
import type { BoardPiece } from '../../screens/BattleBoard'
import { isQualityLevel, type QualityLevel } from '../scene/quality'
import { Stage, type CameraMode, type ExitState, type ShiftMotionParams, type StagePose } from '../scene/stage'
import { reviewArena, reviewLook, type ReviewArenaOpts, type ReviewRoomOpts } from './room'
import { REVIEW_SHOTS, shotById } from './shots'

if (!import.meta.env.DEV) throw new Error('The 3D map review page is dev only')

/** Summary returned by window.__map3d.setRoom and setArena. */
export type ReviewRoomSummary = Pick<RoomLook, 'shape' | 'size' | 'squares' | 'exits' | 'structure'>

/** Dev-only browser hook for driving the 3D battle map stage and taking review shots. */
export interface Map3DReviewHook {
  ready: boolean
  shots: string[]
  setRoom(opts: ReviewRoomOpts): ReviewRoomSummary
  setArena(opts: ReviewArenaOpts): ReviewRoomSummary
  look(): RoomLook | null
  /** Apply an edited look; animate plays the shift wave as if the same room changed. */
  applyLook(look: RoomLook, animate?: boolean, shift?: ShiftMotionParams): void
  /** Play a shift sweep across the active room when the stone itself did not change. */
  playShift(shift: ShiftMotionParams): void
  /** Play a boss body motion for a public shift stamp (e.g. columnar-slam with x, y). */
  playCreatureMove(stamp: ShiftStamp): void
  setTricks(pieces: BoardPiece[], dm: boolean, sprung: { id: string; count: number }[]): void
  playTrickSpring(id: string): void
  setTokens(pieces: BoardPiece[], dm: boolean): void
  setTemplates(list: SpellTemplate[], editable: boolean): void
  setCamera(modeOrPose: CameraMode | StagePose): void
  getCameraPose(): StagePose
  setQuality(level: QualityLevel): void
  timeScale(v: number): void
  setTime(seconds: number): void
  setLive(on: boolean): void
  flare(v: number): void
  exits(state: ExitState | null): void
  round(n: number | null): void
  falseWall(square: { x: number; y: number } | null): void
  frame(): Promise<void>
  shot(id: string, quality?: QualityLevel): Promise<void>
}

declare global {
  interface Window {
    __map3d?: Map3DReviewHook
  }
}

const container = document.getElementById('stage')
if (!container) {
  throw new Error('Missing #stage container')
}

const stage = new Stage(container)
let currentLook: RoomLook | null = null

const isCameraMode = (v: unknown): v is CameraMode => v === 'play' || v === 'top' || v === 'low'

function roomSummary(look: RoomLook): ReviewRoomSummary {
  return {
    shape: look.shape,
    size: look.size,
    squares: look.squares,
    exits: look.exits,
    structure: look.structure,
  }
}

const hook: Map3DReviewHook = {
  ready: false,
  shots: REVIEW_SHOTS.map((s) => s.id),

  setRoom(opts) {
    const look = reviewLook(opts)
    currentLook = look
    stage.setRoom(look)
    return roomSummary(look)
  },

  setArena(opts) {
    const { look, pieces } = reviewArena(opts)
    currentLook = look
    stage.setRoom(look)
    stage.setTokens(pieces, false)
    return roomSummary(look)
  },

  look() {
    return currentLook
  },

  applyLook(look, animate = false, shift) {
    currentLook = look
    stage.setRoom(look, animate ? { animate: true, shift } : undefined)
  },

  playCreatureMove(stamp) {
    stage.playCreatureMove(stamp)
  },

  playShift(shift) {
    stage.playShift(shift)
  },

  setTricks(pieces, dm, sprung) {
    stage.setTricks(pieces, dm, sprung)
  },

  playTrickSpring(id) {
    stage.playTrickSpring(id)
  },

  setTokens(pieces, dm) {
    stage.setTokens(pieces, dm)
  },

  setTemplates(list, editable) {
    stage.setTemplates(list, editable)
  },

  setCamera(modeOrPose) {
    if (typeof modeOrPose === 'string') {
      if (!isCameraMode(modeOrPose)) {
        throw new Error(`Invalid camera mode: "${String(modeOrPose)}"`)
      }
      stage.setCamera(modeOrPose, true)
      return
    }
    stage.setCameraPose(modeOrPose)
  },

  getCameraPose() {
    return stage.getCameraPose()
  },

  setQuality(level) {
    if (!isQualityLevel(level)) {
      throw new Error(`Invalid quality level: "${String(level)}"`)
    }
    stage.setQuality(level)
  },

  timeScale(v) {
    stage.setTimeScale(v)
  },

  setTime(seconds) {
    stage.setTime(seconds)
  },

  flare(v) {
    stage.setVeinFlare(v)
  },

  exits(state) {
    stage.setExitState(state)
  },

  round(n) {
    stage.setRound(n)
  },

  falseWall(square) {
    stage.setFalseWall(square)
  },

  setLive(on) {
    stage.setLive(on)
  },

  frame() {
    stage.renderNow()
    return new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => resolve())
      })
    })
  },

  async shot(id, quality = 'high') {
    const s = shotById(id)
    if (!s) {
      throw new Error(`Unknown review shot: "${id}"`)
    }
    if (!isQualityLevel(quality)) {
      throw new Error(`Invalid quality level: "${String(quality)}"`)
    }
    if (stage.getQuality() !== quality) {
      stage.setQuality(quality)
    }
    if (s.arena && s.room) {
      throw new Error(`Review shot "${id}" cannot define both room and arena`)
    }
    if (s.arena) {
      const { look, pieces } = reviewArena(s.arena)
      currentLook = look
      stage.setRoom(look)
      // Clear first: tokens keep their keys across shots (boss:0), so they would hop from the last shot's squares.
      stage.setTokens([], false)
      stage.setTokens(pieces, false)
    } else if (s.room) {
      const look = reviewLook(s.room)
      currentLook = look
      stage.setRoom(look)
      stage.setTokens([], false)
    } else {
      throw new Error(`Review shot "${id}" must define either room or arena`)
    }
    stage.setCamera(s.camera, true)
    if (s.pose) {
      stage.setCameraPose(s.pose)
    }
    stage.setTime(s.time ?? 0)
    // Two frames: the first lets camera-dependent swaps (a built body becoming its portrait in the top view) settle.
    await hook.frame()
    await hook.frame()
  },
}

hook.ready = true
window.__map3d = hook
