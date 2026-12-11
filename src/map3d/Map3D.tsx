// React wrapper around the three.js Stage for the 3D basalt battle map (stone field + play/top camera + gestures).
import { RotateCcw, RotateCw, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { dims, moveDistanceFeet } from '../rules/battleMap'
import type { RoomLook } from '../rules/map3dLook'
import type { ShiftStamp, SpellTemplate, StepStamp } from '../rules/rooms'
import { TEMPLATE_SHAPES } from '../rules/templates'
import type { BattleBoardProps, BoardPiece } from '../screens/BattleBoard'
import { cx } from '../ui/tone'
import { MapControls } from './controls'
import { CAMERA_CONFIG } from './scene/cameraRig'
import { arrowStep, snapTarget } from './scene/picking'
import { Stage, type CameraMode, type ExitState } from './scene/stage'
import { TOKEN_KINDS } from './scene/tokens'
import { shiftParamsFor } from './shiftParams'
import type { QualityLevel } from './scene/quality'
import { holdSoundBank } from '../moments/audio'
import { FrameSampler } from './perf/frameStats'
import { usePerfFlag } from './perf/perfFlag'
import { COMPILE_TIMEOUT_MS } from './perf/roomReady'
import { PerfOverlay } from './perf/PerfOverlay'
import { useAdaptiveQuality } from './perf/useAdaptiveQuality'

export type Map3DProps = BattleBoardProps & {
  look: RoomLook | null
  camera?: CameraMode
  /** Which exit is true and whether it is revealed; kept apart from the look, which never changes on a reveal. */
  exitState?: ExitState | null
  /** Revealed false wall square; kept apart from the look, which never changes on a reveal. */
  falseWall?: { x: number; y: number } | null
  /** The fight round (flickering rooms swell dim and dark each round); kept apart from the look. */
  round?: number | null
  /** Public stamp of the most recent applied boss map effect; kept apart from the look. */
  shiftStamp?: ShiftStamp | null
  /** Public stamp of the most recent Wardstone stone step (null while that Wardstone is hidden from this viewer). */
  stepStamp?: StepStamp | null
  /** Sprung room trick counts (public for revealed tricks; never includes unrevealed ones for players). */
  sprung?: readonly { id: string; count: number }[]
  /** DM view enables DM-only overlays (hidden tokens, HP markers). */
  dm?: boolean
  /** Called when even the Low tier is too slow, so the caller can switch the device to the 2D map. */
  onFallback2d?: () => void
}

interface ActiveDrag {
  pointerId: number
  key: string
  startX: number
  startY: number
  dx: number
  dy: number
  x: number
  y: number
  wasSelected: boolean
  movedPastThreshold: boolean
  movedSquare: boolean
}

interface TemplateDrag {
  pointerId: number
  id: string
  startX: number
  startY: number
  origX: number
  origY: number
  x: number
  y: number
  movedPastThreshold: boolean
  moved: boolean
}

interface PendingTap {
  pointerId: number
  startX: number
  startY: number
  movedPastThreshold: boolean
}

interface FloatingLabel {
  x: number
  y: number
  maxW: number
  maxH: number
}

const CREATURE_KINDS = new Set<string>(TOKEN_KINDS)
const TEMPLATE_LABEL_BY_ID = new Map(TEMPLATE_SHAPES.map((s) => [s.id, s.label.toLowerCase()]))

/**
 * Controller that pauses the background sound bank (room build to room ready). It releases on
 * `set(false)`, after a safety timeout if the room never becomes ready (hidden tab, zero-size
 * host), and is balanced so a repeated `set(true)` or `set(false)` never double-counts.
 */
function createBankHold(): { set: (on: boolean) => void } {
  let held = false
  let timer: number | null = null
  const set = (on: boolean): void => {
    if (timer !== null) {
      window.clearTimeout(timer)
      timer = null
    }
    if (held === on) return
    held = on
    holdSoundBank(on)
    if (on) {
      timer = window.setTimeout(() => set(false), COMPILE_TIMEOUT_MS * 2)
    }
  }
  return { set }
}

function templateShapeLabel(shape: string): string {
  return TEMPLATE_LABEL_BY_ID.get(shape) ?? shape.toLowerCase()
}

export default function Map3D({
  look,
  camera,
  exitState,
  falseWall,
  round,
  shiftStamp,
  stepStamp = null,
  squares,
  pieces,
  templates = [],
  busy,
  onMove,
  onTemplateMove,
  sprung = [],
  dm = false,
  onFallback2d,
  style,
}: Map3DProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<Stage | null>(null)
  const controlsRef = useRef<MapControls | null>(null)
  const appliedLookRef = useRef<RoomLook | null>(null)
  const appliedCameraRef = useRef<CameraMode | null>(null)
  const handledStampNRef = useRef<number>(0)
  const handledSprungRef = useRef(new Map<string, number>())
  const sprungRoomKeyRef = useRef<string | null>(null)
  const handledStepNRef = useRef<number>(0)
  const stepRoomKeyRef = useRef<string | null>(null)
  const dragRef = useRef<ActiveDrag | null>(null)
  const templateDragRef = useRef<TemplateDrag | null>(null)
  const tapRef = useRef<PendingTap | null>(null)
  const cancelDragRef = useRef<() => void>(() => {})
  const applyTemplatesRef = useRef<() => void>(() => {})
  const syncTemplateLabelsRef = useRef<() => void>(() => {})
  const templateLabelRefs = useRef(new Map<string, HTMLSpanElement>())
  const samplerRef = useRef<FrameSampler | null>(null)

  const [localCamera, setLocalCamera] = useState<CameraMode>('play')
  const [failed, setFailed] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [selectedTemplate, setSelectedTemplate] = useState<string | null>(null)
  const [rulerLabel, setRulerLabel] = useState<(FloatingLabel & { feet: number }) | null>(null)
  const [inspectTip, setInspectTip] = useState<(FloatingLabel & { key: string; text: string }) | null>(null)
  const [qualityOverride, setQualityOverride] = useState<'auto' | QualityLevel>('auto')

  const perfOn = usePerfFlag()
  const perfOnRef = useRef(perfOn)
  useEffect(() => {
    perfOnRef.current = perfOn
  }, [perfOn])
  // Room-ready time (ms) of the latest room, from the Stage; null until its first full frame.
  const [roomReadyMs, setRoomReadyMs] = useState<number | null>(null)
  // True once any room has been drawn; the first-visit probe waits for it so shader compile is not measured as slowness.
  const [everReady, setEverReady] = useState(false)
  // Holds the background sound bank from room build until room ready; one stable controller per map.
  const [bankHold] = useState(createBankHold)

  const isControlled = camera !== undefined
  const activeCamera: CameraMode = camera ?? localCamera
  const lookKey = look ? JSON.stringify(look) : null
  const stableLook = useMemo(() => (lookKey ? (JSON.parse(lookKey) as RoomLook) : null), [lookKey])
  const piecesKey = JSON.stringify(pieces)
  const stablePieces = useMemo(() => JSON.parse(piecesKey) as BoardPiece[], [piecesKey])
  const templatesKey = JSON.stringify(templates)
  const stableTemplates = useMemo(() => JSON.parse(templatesKey) as SpellTemplate[], [templatesKey])
  const stampKey = shiftStamp ? JSON.stringify(shiftStamp) : null
  const stableStamp = useMemo(() => (stampKey ? (JSON.parse(stampKey) as ShiftStamp) : null), [stampKey])
  const stepKey = stepStamp ? JSON.stringify(stepStamp) : null
  const stableStep = useMemo(() => (stepKey ? (JSON.parse(stepKey) as StepStamp) : null), [stepKey])
  const sprungKey = JSON.stringify(sprung)
  const stableSprung = useMemo(() => JSON.parse(sprungKey) as { id: string; count: number }[], [sprungKey])
  const hasLook = stableLook !== null
  const roomKey = stableLook ? `${stableLook.seed}:${stableLook.squares}:${stableLook.floor}` : null
  const canMoveTemplates = Boolean(onTemplateMove)
  const gridSquares = stableLook?.squares ?? squares
  const exitTrue = exitState?.trueExit ?? null
  const exitRevealed = exitState?.revealed ?? false
  const exitDm = exitState?.dm ?? false
  const hasExitState = Boolean(exitState)
  const falseWallX = falseWall?.x ?? null
  const falseWallY = falseWall?.y ?? null
  const hasFalseWall = Boolean(falseWall)

  const pieceByKey = useMemo(() => {
    const map = new Map<string, BoardPiece>()
    for (const p of stablePieces) {
      if (!CREATURE_KINDS.has(p.kind)) continue
      if (!dm && p.hidden) continue
      map.set(p.key, p)
    }
    return map
  }, [stablePieces, dm])

  const pieceByKeyRef = useRef(pieceByKey)
  pieceByKeyRef.current = pieceByKey
  const piecesRef = useRef(stablePieces)
  piecesRef.current = stablePieces
  const sprungRef = useRef(stableSprung)
  sprungRef.current = stableSprung
  const templatesRef = useRef(stableTemplates)
  templatesRef.current = stableTemplates
  const selectedRef = useRef(selected)
  selectedRef.current = selected
  const busyRef = useRef(busy)
  busyRef.current = busy
  const onMoveRef = useRef(onMove)
  onMoveRef.current = onMove
  const onTemplateMoveRef = useRef(onTemplateMove)
  onTemplateMoveRef.current = onTemplateMove
  const squaresRef = useRef(gridSquares)
  squaresRef.current = gridSquares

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

    const controls = new MapControls(
      el,
      {
        zoom: (factor, anchor) => {
          setInspectTip(null)
          stage.zoomCamera(factor, anchor)
        },
        pan: (dxPx, dyPx) => {
          setInspectTip(null)
          stage.panCamera(dxPx, dyPx)
        },
        canPan: () => stage.getView().zoom > 1,
      },
      {
        dragThresholdPx: CAMERA_CONFIG.dragThresholdPx,
        wheelStep: CAMERA_CONFIG.wheelStep,
      },
    )

    const toNdc = (clientX: number, clientY: number) => {
      const rect = el.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return null
      return {
        ndcX: ((clientX - rect.left) / rect.width) * 2 - 1,
        ndcY: -((clientY - rect.top) / rect.height) * 2 + 1,
        rect,
      }
    }

    const syncTemplateLabels = () => {
      const maxW = el.clientWidth
      const maxH = el.clientHeight
      const labels = stage.getTemplateLabels()
      const byId = new Map(labels.map((l) => [l.id, l]))
      for (const [id, span] of templateLabelRefs.current) {
        const pos = byId.get(id)
        if (!pos || maxW <= 0 || maxH <= 0) {
          span.style.visibility = 'hidden'
          continue
        }
        const padX = Math.min(48, maxW * 0.25)
        const x = Math.max(padX, Math.min(Math.max(padX, maxW - padX), pos.x))
        const y = Math.max(8, Math.min(Math.max(8, maxH - 8), pos.y))
        const flipAbove = pos.y >= maxH - 28
        span.style.visibility = 'visible'
        span.style.left = `${x}px`
        span.style.top = `${y}px`
        span.style.transform = flipAbove ? 'translate(-50%, calc(-100% - 10px))' : 'translate(-50%, 10px)'
      }
    }
    syncTemplateLabelsRef.current = syncTemplateLabels

    const applyTemplatesToStage = () => {
      const list = templatesRef.current
      const tDrag = templateDragRef.current
      const effective =
        tDrag && tDrag.moved
          ? list.map((t) => (t.id === tDrag.id ? { ...t, x: tDrag.x, y: tDrag.y } : t))
          : list
      stage.setTemplates(effective, Boolean(onTemplateMoveRef.current))
    }
    applyTemplatesRef.current = applyTemplatesToStage

    stage.setOnRender(syncTemplateLabels)
    stage.setOnRoomReady((ms) => {
      bankHold.set(false)
      const whole = Math.round(ms)
      setRoomReadyMs(whole)
      setEverReady(true)
      if (perfOnRef.current) console.info('[map3d] room ready', whole, 'ms')
    })

    const cancelDrag = () => {
      const tDrag = templateDragRef.current
      if (tDrag) {
        templateDragRef.current = null
        try {
          el.releasePointerCapture?.(tDrag.pointerId)
        } catch {
          // Ignore release errors for synthetic or already-released pointers.
        }
        applyTemplatesToStage()
        syncTemplateLabels()
      }
      const drag = dragRef.current
      if (!drag) return
      dragRef.current = null
      try {
        el.releasePointerCapture?.(drag.pointerId)
      } catch {
        // Ignore release errors for synthetic or already-released pointers.
      }
      stage.setDragPreview(null)
      setRulerLabel(null)
    }
    cancelDragRef.current = cancelDrag

    controls.setPointerFilter((e) => {
      if (busyRef.current) {
        cancelDrag()
        tapRef.current = null
        return false
      }
      if (templateDragRef.current !== null) {
        if (e.pointerId !== templateDragRef.current.pointerId) {
          cancelDrag()
        }
        tapRef.current = null
        return false
      }
      if (dragRef.current !== null) {
        if (e.pointerId !== dragRef.current.pointerId) {
          cancelDrag()
        }
        tapRef.current = null
        return false
      }
      if (controls.gestureActive) {
        tapRef.current = null
        return false
      }

      const coords = toNdc(e.clientX, e.clientY)
      if (!coords) return false

      if (onTemplateMoveRef.current) {
        const handleId = stage.pickTemplateHandle(coords.ndcX, coords.ndcY)
        const tpl = handleId ? templatesRef.current.find((t) => t.id === handleId) : undefined
        if (tpl) {
          e.preventDefault()
          el.focus({ preventScroll: true })
          setInspectTip(null)
          setSelected(null)
          setSelectedTemplate(tpl.id)
          templateDragRef.current = {
            pointerId: e.pointerId,
            id: tpl.id,
            startX: e.clientX,
            startY: e.clientY,
            origX: tpl.x,
            origY: tpl.y,
            x: tpl.x,
            y: tpl.y,
            movedPastThreshold: false,
            moved: false,
          }
          tapRef.current = null
          try {
            el.setPointerCapture?.(e.pointerId)
          } catch {
            // Ignore capture errors for synthetic pointers.
          }
          return true
        }
      }

      const hit = stage.pick(coords.ndcX, coords.ndcY)
      const piece = hit.tokenKey ? pieceByKeyRef.current.get(hit.tokenKey) : undefined

      if (piece && piece.movable) {
        e.preventDefault()
        el.focus({ preventScroll: true })
        setInspectTip(null)
        setSelectedTemplate(null)
        const wasSelected = selectedRef.current === piece.key
        setSelected(piece.key)
        const fp = dims(piece)
        const dx = hit.square ? Math.min(fp.w - 1, Math.max(0, hit.square.x - piece.x)) : 0
        const dy = hit.square ? Math.min(fp.h - 1, Math.max(0, hit.square.y - piece.y)) : 0
        dragRef.current = {
          pointerId: e.pointerId,
          key: piece.key,
          startX: e.clientX,
          startY: e.clientY,
          dx,
          dy,
          x: piece.x,
          y: piece.y,
          wasSelected,
          movedPastThreshold: false,
          movedSquare: false,
        }
        tapRef.current = null
        try {
          el.setPointerCapture?.(e.pointerId)
        } catch {
          // Ignore capture errors for synthetic pointers.
        }
        return true
      }

      if (tapRef.current && tapRef.current.pointerId !== e.pointerId) {
        tapRef.current = null
      } else if (!tapRef.current) {
        tapRef.current = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          movedPastThreshold: false,
        }
      }
      return false
    })

    const onPointerMove = (event: Event) => {
      const e = event as PointerEvent
      if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return

      if (tapRef.current) {
        if (controls.gestureActive) {
          tapRef.current = null
        } else if (e.pointerId === tapRef.current.pointerId) {
          const moved = Math.hypot(e.clientX - tapRef.current.startX, e.clientY - tapRef.current.startY)
          if (moved >= CAMERA_CONFIG.dragThresholdPx) {
            tapRef.current.movedPastThreshold = true
          }
        }
      }

      const tDrag = templateDragRef.current
      if (tDrag && e.pointerId === tDrag.pointerId) {
        if (busyRef.current) {
          cancelDrag()
          return
        }
        const moved = Math.hypot(e.clientX - tDrag.startX, e.clientY - tDrag.startY)
        if (!tDrag.movedPastThreshold) {
          if (moved < CAMERA_CONFIG.dragThresholdPx) return
          tDrag.movedPastThreshold = true
        }
        if (!onTemplateMoveRef.current || !templatesRef.current.some((t) => t.id === tDrag.id)) {
          cancelDrag()
          return
        }
        const coords = toNdc(e.clientX, e.clientY)
        if (coords) {
          const pt = stage.pickPoint(coords.ndcX, coords.ndcY)
          if (pt) {
            tDrag.x = pt.x
            tDrag.y = pt.y
            if (pt.x !== tDrag.origX || pt.y !== tDrag.origY) {
              tDrag.moved = true
            }
          }
        }
        applyTemplatesToStage()
        syncTemplateLabels()
        return
      }

      const drag = dragRef.current
      if (!drag || e.pointerId !== drag.pointerId) return
      if (busyRef.current) {
        cancelDrag()
        return
      }

      const moved = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY)
      if (!drag.movedPastThreshold) {
        if (moved < CAMERA_CONFIG.dragThresholdPx) return
        drag.movedPastThreshold = true
      }

      const piece = pieceByKeyRef.current.get(drag.key)
      if (!piece || !piece.movable) {
        cancelDrag()
        return
      }

      const coords = toNdc(e.clientX, e.clientY)
      if (coords) {
        const hit = stage.pick(coords.ndcX, coords.ndcY)
        if (hit.square) {
          const snapped = snapTarget(piece, hit.square.x - drag.dx, hit.square.y - drag.dy, squaresRef.current)
          drag.x = snapped.x
          drag.y = snapped.y
          if (snapped.x !== piece.x || snapped.y !== piece.y) {
            drag.movedSquare = true
          }
        }
      }

      const fp = dims(piece)
      stage.setDragPreview({
        key: piece.key,
        from: { x: piece.x, y: piece.y },
        to: { x: drag.x, y: drag.y },
        w: fp.w,
        h: fp.h,
      })

      if (drag.x !== piece.x || drag.y !== piece.y) {
        const world = stage.squareCenterWorld(drag.x, drag.y, fp.w, fp.h)
        const screen = world ? stage.projectToScreen([world[0], world[1] + 0.12, world[2]]) : null
        if (screen) {
          setRulerLabel({
            x: screen.x,
            y: screen.y,
            feet: moveDistanceFeet(piece, { x: drag.x, y: drag.y }),
            maxW: el.clientWidth,
            maxH: el.clientHeight,
          })
        } else {
          setRulerLabel(null)
        }
      } else {
        setRulerLabel(null)
      }
    }

    const onPointerUp = (event: Event) => {
      const e = event as PointerEvent
      const tDrag = templateDragRef.current
      if (tDrag && e.pointerId === tDrag.pointerId) {
        templateDragRef.current = null
        try {
          el.releasePointerCapture?.(e.pointerId)
        } catch {
          // Ignore release errors for synthetic pointers.
        }
        applyTemplatesToStage()
        syncTemplateLabels()
        const save = onTemplateMoveRef.current
        const tpl = templatesRef.current.find((t) => t.id === tDrag.id)
        if (tpl && save && !busyRef.current && tDrag.moved && (tDrag.x !== tDrag.origX || tDrag.y !== tDrag.origY)) {
          save(tDrag.id, tDrag.x, tDrag.y)
        }
        return
      }

      const drag = dragRef.current
      if (drag && e.pointerId === drag.pointerId) {
        dragRef.current = null
        try {
          el.releasePointerCapture?.(e.pointerId)
        } catch {
          // Ignore release errors for synthetic pointers.
        }
        stage.setDragPreview(null)
        setRulerLabel(null)
        const piece = pieceByKeyRef.current.get(drag.key)
        if (piece && piece.movable && !busyRef.current) {
          if (drag.x !== piece.x || drag.y !== piece.y) {
            onMoveRef.current(piece.key, drag.x, drag.y)
          } else if (drag.wasSelected && !drag.movedSquare) {
            setSelected(null)
          }
        }
        return
      }

      const tap = tapRef.current
      if (!tap || e.pointerId !== tap.pointerId) return
      tapRef.current = null
      if (tap.movedPastThreshold || controls.gestureActive || busyRef.current) return
      el.focus({ preventScroll: true })

      const coords = toNdc(e.clientX, e.clientY)
      if (!coords) return
      const hit = stage.pick(coords.ndcX, coords.ndcY)
      const hitPiece = hit.tokenKey ? pieceByKeyRef.current.get(hit.tokenKey) : undefined

      if (hitPiece && !hitPiece.movable) {
        const tag = hitPiece.state === 'down' ? ', down' : hitPiece.state === 'bloodied' ? ', Bloodied' : ''
        const anchor = stage.tokenAnchorWorld(hitPiece.key)
        const screen = anchor
          ? stage.projectToScreen(anchor)
          : { x: e.clientX - coords.rect.left, y: e.clientY - coords.rect.top }
        if (screen) {
          setInspectTip((prev) =>
            prev?.key === hitPiece.key
              ? null
              : {
                  key: hitPiece.key,
                  text: `${hitPiece.label}${tag}`,
                  x: screen.x,
                  y: screen.y,
                  maxW: el.clientWidth,
                  maxH: el.clientHeight,
                },
          )
        }
        return
      }

      setInspectTip(null)
      setSelectedTemplate(null)
      if (hit.square && selectedRef.current) {
        const sel = pieceByKeyRef.current.get(selectedRef.current)
        if (sel && sel.movable) {
          const dest = snapTarget(sel, hit.square.x, hit.square.y, squaresRef.current)
          if (dest.x !== sel.x || dest.y !== sel.y) {
            onMoveRef.current(sel.key, dest.x, dest.y)
          }
        }
      }
    }

    const onPointerCancel = (event: Event) => {
      const e = event as PointerEvent
      if (
        (dragRef.current && e.pointerId === dragRef.current.pointerId) ||
        (templateDragRef.current && e.pointerId === templateDragRef.current.pointerId)
      ) {
        cancelDrag()
      }
      if (tapRef.current && e.pointerId === tapRef.current.pointerId) {
        tapRef.current = null
      }
    }

    el.addEventListener('pointermove', onPointerMove)
    el.addEventListener('pointerup', onPointerUp)
    el.addEventListener('pointercancel', onPointerCancel)
    el.addEventListener('lostpointercapture', onPointerCancel)

    stageRef.current = stage
    const sampler = new FrameSampler()
    samplerRef.current = sampler
    stage.setFrameListener((t, consecutive) => sampler.frame(t, consecutive))
    controlsRef.current = controls
    appliedLookRef.current = null
    appliedCameraRef.current = null
    handledStampNRef.current = 0
    handledSprungRef.current.clear()
    sprungRoomKeyRef.current = null
    stepRoomKeyRef.current = null

    return () => {
      el.removeEventListener('pointermove', onPointerMove)
      el.removeEventListener('pointerup', onPointerUp)
      el.removeEventListener('pointercancel', onPointerCancel)
      el.removeEventListener('lostpointercapture', onPointerCancel)
      cancelDrag()
      cancelDragRef.current = () => {}
      applyTemplatesRef.current = () => {}
      syncTemplateLabelsRef.current = () => {}
      stage.setOnRender(null)
      tapRef.current = null
      stage.setFrameListener(null)
      stage.setOnRoomReady(null)
      bankHold.set(false)
      samplerRef.current = null
      controls.dispose()
      controlsRef.current = null
      stage.dispose()
      stageRef.current = null
      appliedLookRef.current = null
      appliedCameraRef.current = null
      handledStampNRef.current = 0
      handledSprungRef.current.clear()
      sprungRoomKeyRef.current = null
    stepRoomKeyRef.current = null
    }
  }, [hasLook, bankHold])

  // Declared after the stage effect so the stage exists when the probe and the tier apply run.
  const { autoTier, source: tierSource } = useAdaptiveQuality({
    stageRef,
    samplerRef,
    ready: hasLook && !failed && everReady,
    override: qualityOverride,
    onFallback2d,
  })
  const effectiveTier = qualityOverride === 'auto' ? autoTier : qualityOverride

  useEffect(() => {
    stageRef.current?.setTokens(stablePieces, dm)
  }, [hasLook, stablePieces, dm])

  useEffect(() => {
    const stage = stageRef.current
    if (stage && stage.getQuality() !== effectiveTier) {
      stage.setQuality(effectiveTier)
      samplerRef.current?.reset()
    }
  }, [hasLook, effectiveTier])

  useEffect(() => {
    stageRef.current?.setTricks(stablePieces, dm, stableSprung)
  }, [hasLook, stablePieces, dm, stableSprung])

  useEffect(() => {
    applyTemplatesRef.current()
    syncTemplateLabelsRef.current()
  }, [hasLook, stableTemplates, canMoveTemplates])

  useEffect(() => {
    if (selectedTemplate && (!canMoveTemplates || !stableTemplates.some((t) => t.id === selectedTemplate))) {
      setSelectedTemplate(null)
    }
  }, [stableTemplates, selectedTemplate, canMoveTemplates])

  useEffect(() => {
    stageRef.current?.setSelectedTemplate(selectedTemplate)
  }, [hasLook, selectedTemplate])

  useEffect(() => {
    if (selected && !pieceByKey.get(selected)?.movable) {
      setSelected(null)
    }
    if (inspectTip && !pieceByKey.has(inspectTip.key)) {
      setInspectTip(null)
    }
  }, [pieceByKey, selected, inspectTip])

  useEffect(() => {
    if (busy) {
      cancelDragRef.current()
    }
  }, [busy])

  useEffect(() => {
    stageRef.current?.setSelected(selected)
  }, [hasLook, selected])

  useEffect(() => {
    const stage = stageRef.current
    if (!stage || !stableLook) return

    const initialCamera = appliedCameraRef.current === null
    if (initialCamera) {
      // Set camera mode before setRoom so initial mount frames directly without easing.
      appliedCameraRef.current = activeCamera
      stage.setCamera(activeCamera, true)
    }

    const nextStampN = stableStamp?.n ?? 0
    const hasNewStamp = stableStamp !== null && nextStampN > handledStampNRef.current

    if (appliedLookRef.current !== stableLook) {
      const prevLook = appliedLookRef.current
      appliedLookRef.current = stableLook
      const sameRoom =
        prevLook !== null &&
        prevLook.seed === stableLook.seed &&
        prevLook.squares === stableLook.squares &&
        prevLook.floor === stableLook.floor

      if (!sameRoom) {
        // First look applied for this room (mount or room change): record stamp without playing.
        handledStampNRef.current = nextStampN
        // Pause background sound-bank jobs until the room's first full frame (released by onRoomReady).
        bankHold.set(true)
        setRoomReadyMs(null)
        stage.setRoom(stableLook)
      } else if (hasNewStamp) {
        handledStampNRef.current = nextStampN
        stage.setRoom(stableLook, {
          animate: true,
          shift: shiftParamsFor(stableStamp, piecesRef.current),
        })
        stage.playCreatureMove(stableStamp)
      } else {
        const shearCount = sprungRef.current.find((s) => s.id === 'gate-shear')?.count ?? 0
        const handledShear = handledSprungRef.current.get('gate-shear') ?? 0
        if (shearCount > handledShear) {
          const shearPiece = piecesRef.current.find((p) => p.key === 'trick:gate-shear')
          const target = shearPiece ? { x: shearPiece.x, y: shearPiece.y } : undefined
          stage.setRoom(stableLook, {
            animate: true,
            shift: target ? { kind: 'gate-shear', target } : { kind: 'gate-shear' },
          })
        } else {
          stage.setRoom(stableLook, { animate: true })
        }
      }
    } else if (hasNewStamp) {
      handledStampNRef.current = nextStampN
      if (stableStamp.which !== 'action') {
        stage.playShift(shiftParamsFor(stableStamp, piecesRef.current))
      }
      stage.playCreatureMove(stableStamp)
    }

    if (!initialCamera && appliedCameraRef.current !== activeCamera) {
      appliedCameraRef.current = activeCamera
      stage.setCamera(activeCamera)
    }
  }, [stableLook, activeCamera, stableStamp, bankHold])

  useEffect(() => {
    if (!hasLook || roomKey === null) return
    const handled = handledSprungRef.current
    if (sprungRoomKeyRef.current !== roomKey) {
      sprungRoomKeyRef.current = roomKey
      handled.clear()
      for (const entry of stableSprung) {
        handled.set(entry.id, entry.count)
      }
      return
    }
    for (const entry of stableSprung) {
      const prev = handled.get(entry.id) ?? 0
      if (entry.count > prev) {
        handled.set(entry.id, entry.count)
        stageRef.current?.playTrickSpring(entry.id)
      }
    }
  }, [hasLook, stablePieces, dm, stableSprung, roomKey])

  // Wardstone stone step: the first view of a room records the stamp; a later growth plays the sink-and-rise once.
  useEffect(() => {
    if (!hasLook || roomKey === null) return
    const n = stableStep?.n ?? 0
    if (stepRoomKeyRef.current !== roomKey) {
      stepRoomKeyRef.current = roomKey
      handledStepNRef.current = n
      return
    }
    if (stableStep && n > handledStepNRef.current) {
      handledStepNRef.current = n
      stageRef.current?.playStoneStep(stableStep)
    }
  }, [hasLook, stableStep, roomKey])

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

  const selectCamera = (mode: CameraMode) => {
    setInspectTip(null)
    if (activeCamera === mode) {
      stageRef.current?.setCamera(mode)
    } else {
      setLocalCamera(mode)
    }
  }

  const selectedPiece = selected ? (pieceByKey.get(selected) ?? null) : null
  const selectedTpl = selectedTemplate ? (stableTemplates.find((t) => t.id === selectedTemplate) ?? null) : null
  const selectedTag =
    selectedPiece?.state === 'down' ? ', down' : selectedPiece?.state === 'bloodied' ? ', Bloodied' : ''
  const mapAriaLabel = selectedPiece
    ? `3D battle map. Selected ${selectedPiece.label}${selectedTag}, square ${selectedPiece.x + 1}, ${selectedPiece.y + 1}. Use arrow keys to move, Escape to deselect.`
    : selectedTpl
      ? `3D battle map. Selected ${selectedTpl.size} ft ${templateShapeLabel(selectedTpl.shape)} template. Use arrow keys to move, Escape to deselect.`
      : '3D battle map'
  const liveAnnouncement = selectedPiece
    ? `Selected ${selectedPiece.label}, square ${selectedPiece.x + 1}, ${selectedPiece.y + 1}`
    : selectedTpl
      ? `Selected ${selectedTpl.size} ft ${templateShapeLabel(selectedTpl.shape)} template`
      : ''

  const clampLabel = (lbl: FloatingLabel) => {
    const padX = Math.min(48, lbl.maxW * 0.25)
    const x = Math.max(padX, Math.min(Math.max(padX, lbl.maxW - padX), lbl.x))
    const flipBelow = lbl.y < 36
    const y = Math.max(8, Math.min(Math.max(8, lbl.maxH - 8), lbl.y))
    return { x, y, flipBelow }
  }
  const rulerPos = rulerLabel ? clampLabel(rulerLabel) : null
  const tipPos = inspectTip ? clampLabel(inspectTip) : null

  return (
    <div
      className="relative mx-auto aspect-square w-full max-w-[44rem] touch-none select-none overflow-hidden rounded-lg bg-[#090c11]"
      style={style}
    >
      <div
        ref={hostRef}
        tabIndex={hasLook && !failed ? 0 : undefined}
        aria-label={mapAriaLabel}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            if (dragRef.current || templateDragRef.current) {
              e.preventDefault()
              cancelDragRef.current()
              return
            }
            if (selected !== null || selectedTemplate !== null || inspectTip !== null) {
              e.preventDefault()
              setSelected(null)
              setSelectedTemplate(null)
              setInspectTip(null)
            }
            return
          }
          if (busy) return
          if (selectedTemplate && onTemplateMove) {
            const tpl = stableTemplates.find((t) => t.id === selectedTemplate)
            if (tpl) {
              const turn = stageRef.current?.getView().turn ?? 0
              const step = arrowStep(e.key, turn, stableLook?.entrance)
              if (step) {
                e.preventDefault()
                const nextX = Math.max(0, Math.min(gridSquares, tpl.x + step[0] * 0.5))
                const nextY = Math.max(0, Math.min(gridSquares, tpl.y + step[1] * 0.5))
                if (nextX !== tpl.x || nextY !== tpl.y) {
                  onTemplateMove(tpl.id, nextX, nextY)
                }
                return
              }
            }
          }
          if (!selected) return
          const piece = pieceByKey.get(selected)
          if (!piece || !piece.movable) return
          const turn = stageRef.current?.getView().turn ?? 0
          const step = arrowStep(e.key, turn, stableLook?.entrance)
          if (!step) return
          e.preventDefault()
          const dest = snapTarget(piece, piece.x + step[0], piece.y + step[1], gridSquares)
          if (dest.x !== piece.x || dest.y !== piece.y) {
            onMove(piece.key, dest.x, dest.y)
          }
        }}
        className="absolute inset-0 touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/80"
      />
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>
      {rulerLabel && rulerPos && (
        <span
          aria-hidden="true"
          style={{ left: rulerPos.x, top: rulerPos.y }}
          className={cx(
            'pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-full border border-amber-400/50 bg-stone-950/90 px-2 py-0.5 font-mono text-xs font-semibold text-amber-300 shadow',
            rulerPos.flipBelow ? 'mt-2' : '-translate-y-full -mt-2',
          )}
        >
          {rulerLabel.feet} ft
        </span>
      )}
      {inspectTip && tipPos && (
        <span
          role="status"
          style={{ left: tipPos.x, top: tipPos.y }}
          className={cx(
            'pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-md border border-stone-700/80 bg-stone-950/90 px-2 py-1 text-xs font-medium text-stone-100 shadow',
            tipPos.flipBelow ? 'mt-2' : '-translate-y-full -mt-2',
          )}
        >
          {inspectTip.text}
        </span>
      )}
      {hasLook &&
        !failed &&
        stableTemplates.map((t) => (
          <span
            key={`tpl-label:${t.id}`}
            ref={(node) => {
              if (node) templateLabelRefs.current.set(t.id, node)
              else templateLabelRefs.current.delete(t.id)
            }}
            aria-hidden="true"
            className="pointer-events-none absolute z-[4] whitespace-nowrap rounded-full border border-orange-400/40 bg-stone-950/85 px-1.5 py-0.5 font-mono text-[0.65rem] font-semibold leading-tight text-orange-200 shadow"
          >
            {t.size} ft {templateShapeLabel(t.shape)}
          </span>
        ))}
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
      {perfOn && hasLook && !failed && (
        <PerfOverlay
          getStage={() => stageRef.current}
          getSampler={() => samplerRef.current}
          tierSource={tierSource}
          roomReadyMs={roomReadyMs}
          override={qualityOverride}
          onOverride={setQualityOverride}
        />
      )}
      {hasLook && !failed && !isControlled && (
        <div
          role="group"
          aria-label="Camera view"
          className="absolute top-2.5 right-2.5 z-10 inline-flex max-w-[calc(100%-1.25rem)] flex-wrap items-center justify-end gap-0.5 rounded-md border border-stone-700/80 bg-stone-900/80 p-0.5 text-stone-200 shadow-md"
        >
          <button
            type="button"
            aria-pressed={activeCamera === 'play'}
            aria-label="Play view"
            onClick={() => selectCamera('play')}
            className={cx(
              'rounded-sm border-0 px-2 py-1 text-xs font-medium transition-colors',
              activeCamera === 'play'
                ? 'bg-stone-700 text-stone-100'
                : 'bg-transparent text-stone-300 hover:bg-stone-800/80 hover:text-stone-100',
            )}
          >
            Play<span className="hidden sm:inline"> view</span>
          </button>
          <button
            type="button"
            aria-pressed={activeCamera === 'top'}
            aria-label="Top view"
            onClick={() => selectCamera('top')}
            className={cx(
              'rounded-sm border-0 px-2 py-1 text-xs font-medium transition-colors',
              activeCamera === 'top'
                ? 'bg-stone-700 text-stone-100'
                : 'bg-transparent text-stone-300 hover:bg-stone-800/80 hover:text-stone-100',
            )}
          >
            Top<span className="hidden sm:inline"> view</span>
          </button>
          <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-stone-700/80" />
          <button
            type="button"
            aria-label="Turn view left"
            title="Turn view left"
            onClick={() => {
              setInspectTip(null)
              stageRef.current?.turnCamera(-1)
            }}
            className="inline-flex items-center justify-center rounded-sm border-0 bg-transparent p-1 sm:p-1.5 text-stone-300 transition-colors hover:bg-stone-800/80 hover:text-stone-100"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Turn view right"
            title="Turn view right"
            onClick={() => {
              setInspectTip(null)
              stageRef.current?.turnCamera(1)
            }}
            className="inline-flex items-center justify-center rounded-sm border-0 bg-transparent p-1 sm:p-1.5 text-stone-300 transition-colors hover:bg-stone-800/80 hover:text-stone-100"
          >
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            title="Zoom in"
            onClick={() => {
              setInspectTip(null)
              stageRef.current?.zoomCamera(CAMERA_CONFIG.buttonZoomStep)
            }}
            className="inline-flex items-center justify-center rounded-sm border-0 bg-transparent p-1 sm:p-1.5 text-stone-300 transition-colors hover:bg-stone-800/80 hover:text-stone-100"
          >
            <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            title="Zoom out"
            onClick={() => {
              setInspectTip(null)
              stageRef.current?.zoomCamera(1 / CAMERA_CONFIG.buttonZoomStep)
            }}
            className="inline-flex items-center justify-center rounded-sm border-0 bg-transparent p-1 sm:p-1.5 text-stone-300 transition-colors hover:bg-stone-800/80 hover:text-stone-100"
          >
            <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  )
}
