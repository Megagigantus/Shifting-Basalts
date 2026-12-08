// DOM pointer and wheel gesture controls for the 3D battle map (pan, pinch zoom, wheel zoom).

export interface ControlsRect {
  left: number
  top: number
  width: number
  height: number
}

export interface ControlsElement {
  addEventListener(
    type: string,
    listener: (event: Event) => void,
    options?: boolean | AddEventListenerOptions,
  ): void
  removeEventListener(
    type: string,
    listener: (event: Event) => void,
    options?: boolean | EventListenerOptions,
  ): void
  getBoundingClientRect(): ControlsRect
  setPointerCapture?(pointerId: number): void
  releasePointerCapture?(pointerId: number): void
}

export interface ControlsAnchor {
  ndcX: number
  ndcY: number
}

export interface MapControlsHandlers {
  zoom(factor: number, anchor?: ControlsAnchor): void
  pan(dxPx: number, dyPx: number): void
  canPan(): boolean
}

export interface MapControlsOptions {
  dragThresholdPx: number
  wheelStep: number
}

interface TrackedPointer {
  startX: number
  startY: number
  lastX: number
  lastY: number
}

/** Handles wheel zoom, two-finger pinch zoom, and one-pointer drag panning on a host element. */
export class MapControls {
  private readonly el: ControlsElement
  private readonly handlers: MapControlsHandlers
  private readonly opts: MapControlsOptions
  private readonly pointers = new Map<number, TrackedPointer>()
  private pointerFilter: ((e: PointerEvent) => boolean) | null = null
  private panning = false
  private pinching = false
  private pinchDist = 0
  private disposed = false

  constructor(el: ControlsElement, handlers: MapControlsHandlers, opts: MapControlsOptions) {
    this.el = el
    this.handlers = handlers
    this.opts = opts

    el.addEventListener('wheel', this.onWheel, { passive: false })
    el.addEventListener('pointerdown', this.onPointerDown)
    el.addEventListener('pointermove', this.onPointerMove)
    el.addEventListener('pointerup', this.onPointerEnd)
    el.addEventListener('pointercancel', this.onPointerEnd)
    el.addEventListener('lostpointercapture', this.onPointerEnd)
  }

  /** Whether a pan or pinch gesture is currently active. */
  get gestureActive(): boolean {
    return this.panning || this.pinching
  }

  /** Register a predicate on pointerdown; returning true tells camera controls to ignore that pointer. */
  setPointerFilter(fn: ((e: PointerEvent) => boolean) | null): void {
    this.pointerFilter = fn
  }

  /** Detach all DOM event listeners and clear tracked pointers. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.el.removeEventListener('wheel', this.onWheel)
    this.el.removeEventListener('pointerdown', this.onPointerDown)
    this.el.removeEventListener('pointermove', this.onPointerMove)
    this.el.removeEventListener('pointerup', this.onPointerEnd)
    this.el.removeEventListener('pointercancel', this.onPointerEnd)
    this.el.removeEventListener('lostpointercapture', this.onPointerEnd)
    this.pointers.clear()
    this.panning = false
    this.pinching = false
    this.pinchDist = 0
  }

  private toNdc(clientX: number, clientY: number): ControlsAnchor | undefined {
    const rect = this.el.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return undefined
    return {
      ndcX: ((clientX - rect.left) / rect.width) * 2 - 1,
      ndcY: -((clientY - rect.top) / rect.height) * 2 + 1,
    }
  }

  private currentPinch(): { dist: number; midX: number; midY: number } | null {
    if (this.pointers.size < 2) return null
    const iter = this.pointers.values()
    const a = iter.next().value
    const b = iter.next().value
    if (!a || !b) return null
    return {
      dist: Math.hypot(a.lastX - b.lastX, a.lastY - b.lastY),
      midX: (a.lastX + b.lastX) * 0.5,
      midY: (a.lastY + b.lastY) * 0.5,
    }
  }

  private onWheel = (event: Event): void => {
    if (this.disposed) return
    const e = event as WheelEvent
    e.preventDefault()
    if (!Number.isFinite(e.deltaY) || e.deltaY === 0) return
    const factor = Math.exp(-e.deltaY * this.opts.wheelStep)
    const anchor =
      Number.isFinite(e.clientX) && Number.isFinite(e.clientY) ? this.toNdc(e.clientX, e.clientY) : undefined
    this.handlers.zoom(factor, anchor)
  }

  private onPointerDown = (event: Event): void => {
    if (this.disposed) return
    const e = event as PointerEvent
    if (e.pointerType === 'mouse' && typeof e.button === 'number' && e.button !== 0) return
    if (!Number.isFinite(e.pointerId) || !Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return
    if (this.pointerFilter?.(e)) return

    this.pointers.set(e.pointerId, {
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
    })

    try {
      this.el.setPointerCapture?.(e.pointerId)
    } catch {
      // Ignore capture errors for synthetic or non-active pointers.
    }

    if (this.pointers.size >= 2) {
      this.panning = false
      this.pinching = true
      const pinch = this.currentPinch()
      this.pinchDist = pinch ? pinch.dist : 0
    } else {
      this.panning = false
      this.pinching = false
      this.pinchDist = 0
    }
  }

  private onPointerMove = (event: Event): void => {
    if (this.disposed) return
    const e = event as PointerEvent
    const tracked = this.pointers.get(e.pointerId)
    if (!tracked) return
    if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return

    const dx = e.clientX - tracked.lastX
    const dy = e.clientY - tracked.lastY
    tracked.lastX = e.clientX
    tracked.lastY = e.clientY

    if (this.pointers.size >= 2) {
      this.panning = false
      this.pinching = true
      const pinch = this.currentPinch()
      if (!pinch) return
      if (this.pinchDist > 1e-3 && pinch.dist > 1e-3) {
        const factor = pinch.dist / this.pinchDist
        if (Math.abs(factor - 1) > 1e-6) {
          this.handlers.zoom(factor, this.toNdc(pinch.midX, pinch.midY))
        }
      }
      this.pinchDist = pinch.dist
      return
    }

    if (!this.panning) {
      if (!this.handlers.canPan()) return
      const moved = Math.hypot(tracked.lastX - tracked.startX, tracked.lastY - tracked.startY)
      if (moved < this.opts.dragThresholdPx) return
      this.panning = true
      const totalDx = tracked.lastX - tracked.startX
      const totalDy = tracked.lastY - tracked.startY
      if (totalDx !== 0 || totalDy !== 0) {
        this.handlers.pan(totalDx, totalDy)
      }
      return
    }

    if (this.handlers.canPan() && (dx !== 0 || dy !== 0)) {
      this.handlers.pan(dx, dy)
    }
  }

  private onPointerEnd = (event: Event): void => {
    if (this.disposed) return
    const e = event as PointerEvent
    if (!this.pointers.has(e.pointerId)) return
    this.pointers.delete(e.pointerId)

    try {
      this.el.releasePointerCapture?.(e.pointerId)
    } catch {
      // Ignore release errors for synthetic or already-released pointers.
    }

    if (this.pointers.size < 2) {
      this.pinching = false
      this.pinchDist = 0
    }
    if (this.pointers.size === 1) {
      const remaining = this.pointers.values().next().value
      if (remaining) {
        remaining.startX = remaining.lastX
        remaining.startY = remaining.lastY
      }
      this.panning = false
    } else if (this.pointers.size === 0) {
      this.panning = false
    }
  }
}
