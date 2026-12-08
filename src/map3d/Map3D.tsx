// React wrapper around the three.js Stage for the 3D basalt battle map (P0: stone field + play/top camera).
import { useEffect, useMemo, useRef, useState } from 'react'
import type { RoomLook } from '../rules/map3dLook'
import type { BattleBoardProps, BoardPiece } from '../screens/BattleBoard'
import { cx } from '../ui/tone'
import { Stage, type CameraMode, type ExitState } from './scene/stage'

export type Map3DProps = BattleBoardProps & {
  look: RoomLook | null
  camera?: CameraMode
  /** Which exit is true and whether it is revealed; kept apart from the look, which never changes on a reveal. */
  exitState?: ExitState | null
  /** Revealed false wall square; kept apart from the look, which never changes on a reveal. */
  falseWall?: { x: number; y: number } | null
  /** The fight round (flickering rooms swell dim and dark each round); kept apart from the look. */
  round?: number | null
  /** DM view enables DM-only overlays (hidden tokens, HP markers). */
  dm?: boolean
}

export default function Map3D({ look, camera, exitState, falseWall, round, pieces, dm = false, style }: Map3DProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<Stage | null>(null)
  const appliedLookRef = useRef<RoomLook | null>(null)
  const appliedCameraRef = useRef<CameraMode | null>(null)

  const [localCamera, setLocalCamera] = useState<CameraMode>('play')
  const [failed, setFailed] = useState(false)

  const isControlled = camera !== undefined
  const activeCamera: CameraMode = camera ?? localCamera
  const lookKey = look ? JSON.stringify(look) : null
  const stableLook = useMemo(() => (lookKey ? (JSON.parse(lookKey) as RoomLook) : null), [lookKey])
  const piecesKey = JSON.stringify(pieces)
  const stablePieces = useMemo(() => JSON.parse(piecesKey) as BoardPiece[], [piecesKey])
  const hasLook = stableLook !== null
  const exitTrue = exitState?.trueExit ?? null
  const exitRevealed = exitState?.revealed ?? false
  const exitDm = exitState?.dm ?? false
  const hasExitState = Boolean(exitState)
  const falseWallX = falseWall?.x ?? null
  const falseWallY = falseWall?.y ?? null
  const hasFalseWall = Boolean(falseWall)

  useEffect(() => {
    if (!hasLook) return
    const el = hostRef.current
    if (!el) return

    let stage: Stage
    try {
      stage = new Stage(el)
    } catch {
      setFailed(true)
      return
    }

    stageRef.current = stage
    appliedLookRef.current = null
    appliedCameraRef.current = null

    return () => {
      stage.dispose()
      stageRef.current = null
      appliedLookRef.current = null
      appliedCameraRef.current = null
    }
  }, [hasLook])

  useEffect(() => {
    stageRef.current?.setTokens(stablePieces, dm)
  }, [hasLook, stablePieces, dm])

  useEffect(() => {
    const stage = stageRef.current
    if (!stage || !stableLook) return

    const initialCamera = appliedCameraRef.current === null
    if (initialCamera) {
      // Set camera mode before setRoom so initial mount frames directly without easing.
      appliedCameraRef.current = activeCamera
      stage.setCamera(activeCamera, true)
    }

    if (appliedLookRef.current !== stableLook) {
      appliedLookRef.current = stableLook
      stage.setRoom(stableLook)
    }

    if (!initialCamera && appliedCameraRef.current !== activeCamera) {
      appliedCameraRef.current = activeCamera
      stage.setCamera(activeCamera)
    }
  }, [stableLook, activeCamera])

  useEffect(() => {
    stageRef.current?.setExitState(
      hasExitState ? { trueExit: exitTrue, revealed: exitRevealed, dm: exitDm } : null,
    )
  }, [hasLook, hasExitState, exitTrue, exitRevealed, exitDm])

  useEffect(() => {
    stageRef.current?.setFalseWall(
      hasFalseWall && falseWallX !== null && falseWallY !== null ? { x: falseWallX, y: falseWallY } : null,
    )
  }, [hasLook, hasFalseWall, falseWallX, falseWallY])

  const roundValue = round ?? null
  useEffect(() => {
    stageRef.current?.setRound(roundValue)
  }, [hasLook, roundValue])

  return (
    <div
      className="relative mx-auto aspect-square w-full max-w-[44rem] touch-none select-none overflow-hidden rounded-lg bg-[#090c11]"
      style={style}
    >
      <div ref={hostRef} className="absolute inset-0" />
      {!hasLook && (
        <div className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-stone-400">
          No map for this room
        </div>
      )}
      {hasLook && failed && (
        <div className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-stone-400">
          3D isn&apos;t available on this device
        </div>
      )}
      {hasLook && !failed && !isControlled && (
        <div
          role="group"
          aria-label="Camera view"
          className="absolute top-2.5 right-2.5 z-10 inline-flex rounded-md border border-stone-700/80 bg-stone-900/80 p-0.5 text-stone-200 shadow-md"
        >
          <button
            type="button"
            aria-pressed={activeCamera === 'play'}
            onClick={() => setLocalCamera('play')}
            className={cx(
              'rounded-sm border-0 px-2.5 py-1 text-xs font-medium transition-colors',
              activeCamera === 'play'
                ? 'bg-stone-700 text-stone-100'
                : 'bg-transparent text-stone-300 hover:bg-stone-800/80 hover:text-stone-100',
            )}
          >
            Play view
          </button>
          <button
            type="button"
            aria-pressed={activeCamera === 'top'}
            onClick={() => setLocalCamera('top')}
            className={cx(
              'rounded-sm border-0 px-2.5 py-1 text-xs font-medium transition-colors',
              activeCamera === 'top'
                ? 'bg-stone-700 text-stone-100'
                : 'bg-transparent text-stone-300 hover:bg-stone-800/80 hover:text-stone-100',
            )}
          >
            Top view
          </button>
        </div>
      )}
    </div>
  )
}
