import { describe, expect, it, vi } from 'vitest'
import { MapControls, type ControlsAnchor, type ControlsElement } from './controls'

class FakeElement extends EventTarget implements ControlsElement {
  captured: number[] = []
  released: number[] = []
  private readonly rect = { left: 10, top: 20, width: 200, height: 100 }

  getBoundingClientRect() {
    return this.rect
  }

  setPointerCapture(pointerId: number) {
    this.captured.push(pointerId)
  }

  releasePointerCapture(pointerId: number) {
    this.released.push(pointerId)
  }
}

function makeWheelEvent(deltaY: number, clientX = 110, clientY = 70) {
  let prevented = false
  const event = Object.assign(new Event('wheel', { cancelable: true }), {
    deltaY,
    clientX,
    clientY,
    preventDefault() {
      prevented = true
    },
  })
  return { event, wasPrevented: () => prevented }
}

function makePointerEvent(
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
  pointerId: number,
  clientX: number,
  clientY: number,
) {
  return Object.assign(new Event(type), {
    pointerId,
    clientX,
    clientY,
  })
}

describe('MapControls', () => {
  it('zooms in on negative wheel deltaY and passes pointer NDC anchor', () => {
    const el = new FakeElement()
    const zoom = vi.fn<(factor: number, anchor?: ControlsAnchor) => void>()
    const pan = vi.fn<(dxPx: number, dyPx: number) => void>()
    const controls = new MapControls(el, { zoom, pan, canPan: () => true }, { dragThresholdPx: 6, wheelStep: 0.0015 })

    // Center of rect (left=10, top=20, width=200, height=100) is (110, 70) -> NDC (0, 0).
    const up = makeWheelEvent(-120, 110, 70)
    el.dispatchEvent(up.event)
    expect(up.wasPrevented()).toBe(true)
    expect(zoom).toHaveBeenCalledTimes(1)
    expect(zoom.mock.calls[0][0]).toBeCloseTo(Math.exp(120 * 0.0015), 10)
    expect(zoom.mock.calls[0][0]).toBeGreaterThan(1)
    expect(zoom.mock.calls[0][1]).toEqual({ ndcX: 0, ndcY: 0 })

    // Top-left corner (10, 20) -> NDC (-1, 1), positive deltaY zooms out.
    const down = makeWheelEvent(100, 10, 20)
    el.dispatchEvent(down.event)
    expect(down.wasPrevented()).toBe(true)
    expect(zoom).toHaveBeenCalledTimes(2)
    expect(zoom.mock.calls[1][0]).toBeCloseTo(Math.exp(-100 * 0.0015), 10)
    expect(zoom.mock.calls[1][0]).toBeLessThan(1)
    expect(zoom.mock.calls[1][1]).toEqual({ ndcX: -1, ndcY: 1 })

    controls.dispose()
  })

  it('ignores one-finger drags under threshold and pans past threshold when canPan is true', () => {
    const el = new FakeElement()
    const zoom = vi.fn()
    const pan = vi.fn()
    let allowed = true
    const controls = new MapControls(
      el,
      { zoom, pan, canPan: () => allowed },
      { dragThresholdPx: 6, wheelStep: 0.0015 },
    )

    el.dispatchEvent(makePointerEvent('pointerdown', 1, 100, 50))
    el.dispatchEvent(makePointerEvent('pointermove', 1, 103, 53)) // dist ~4.24 < 6
    expect(pan).not.toHaveBeenCalled()
    expect(controls.gestureActive).toBe(false)

    el.dispatchEvent(makePointerEvent('pointermove', 1, 110, 50)) // dist = 10 >= 6
    expect(pan).toHaveBeenCalledTimes(1)
    expect(pan).toHaveBeenLastCalledWith(10, 0)
    expect(controls.gestureActive).toBe(true)

    el.dispatchEvent(makePointerEvent('pointermove', 1, 114, 55))
    expect(pan).toHaveBeenCalledTimes(2)
    expect(pan).toHaveBeenLastCalledWith(4, 5)

    el.dispatchEvent(makePointerEvent('pointerup', 1, 114, 55))
    expect(controls.gestureActive).toBe(false)

    // When canPan() is false, dragging past threshold does nothing.
    allowed = false
    el.dispatchEvent(makePointerEvent('pointerdown', 2, 100, 50))
    el.dispatchEvent(makePointerEvent('pointermove', 2, 140, 50))
    expect(pan).toHaveBeenCalledTimes(2)
    expect(controls.gestureActive).toBe(false)
    el.dispatchEvent(makePointerEvent('pointerup', 2, 140, 50))

    controls.dispose()
  })

  it('pinches to zoom anchored at midpoint and cancels active one-finger pan', () => {
    const el = new FakeElement()
    const zoom = vi.fn<(factor: number, anchor?: ControlsAnchor) => void>()
    const pan = vi.fn()
    const controls = new MapControls(el, { zoom, pan, canPan: () => true }, { dragThresholdPx: 6, wheelStep: 0.0015 })

    // Start one-finger pan.
    el.dispatchEvent(makePointerEvent('pointerdown', 1, 90, 70))
    el.dispatchEvent(makePointerEvent('pointermove', 1, 100, 70))
    expect(pan).toHaveBeenCalledTimes(1)
    expect(controls.gestureActive).toBe(true)

    // Second finger lands at (120, 70): initial distance 20, switches to pinch.
    el.dispatchEvent(makePointerEvent('pointerdown', 2, 120, 70))
    expect(controls.gestureActive).toBe(true)

    // Pinch out: finger 2 moves to (140, 70), distance doubles from 20 to 40, midpoint is (120, 70).
    el.dispatchEvent(makePointerEvent('pointermove', 2, 140, 70))
    expect(pan).toHaveBeenCalledTimes(1)
    expect(zoom).toHaveBeenCalledTimes(1)
    expect(zoom.mock.calls[0][0]).toBeCloseTo(2, 8)
    expect(zoom.mock.calls[0][1]?.ndcX).toBeCloseTo(((120 - 10) / 200) * 2 - 1, 8)
    expect(zoom.mock.calls[0][1]?.ndcY).toBeCloseTo(-((70 - 20) / 100) * 2 + 1, 8)

    // Pinch in: finger 2 moves back to (120, 70), distance halves from 40 to 20.
    el.dispatchEvent(makePointerEvent('pointermove', 2, 120, 70))
    expect(zoom).toHaveBeenCalledTimes(2)
    expect(zoom.mock.calls[1][0]).toBeCloseTo(0.5, 8)

    el.dispatchEvent(makePointerEvent('pointerup', 2, 120, 70))
    expect(controls.gestureActive).toBe(false)
    el.dispatchEvent(makePointerEvent('pointerup', 1, 100, 70))
    expect(controls.gestureActive).toBe(false)

    controls.dispose()
  })

  it('ignores pointers claimed by setPointerFilter', () => {
    const el = new FakeElement()
    const zoom = vi.fn()
    const pan = vi.fn()
    const controls = new MapControls(el, { zoom, pan, canPan: () => true }, { dragThresholdPx: 6, wheelStep: 0.0015 })

    controls.setPointerFilter((e) => e.clientX < 50)

    el.dispatchEvent(makePointerEvent('pointerdown', 1, 30, 50))
    el.dispatchEvent(makePointerEvent('pointermove', 1, 80, 50))
    el.dispatchEvent(makePointerEvent('pointerup', 1, 80, 50))

    expect(pan).not.toHaveBeenCalled()
    expect(zoom).not.toHaveBeenCalled()
    expect(el.captured).not.toContain(1)
    expect(controls.gestureActive).toBe(false)

    // Unfiltered pointer works normally.
    el.dispatchEvent(makePointerEvent('pointerdown', 2, 100, 50))
    el.dispatchEvent(makePointerEvent('pointermove', 2, 120, 50))
    expect(pan).toHaveBeenCalledWith(20, 0)
    expect(el.captured).toContain(2)

    controls.dispose()
  })

  it('detaches listeners on dispose', () => {
    const el = new FakeElement()
    const zoom = vi.fn()
    const pan = vi.fn()
    const controls = new MapControls(el, { zoom, pan, canPan: () => true }, { dragThresholdPx: 6, wheelStep: 0.0015 })

    controls.dispose()

    const w = makeWheelEvent(-100, 110, 70)
    el.dispatchEvent(w.event)
    expect(w.wasPrevented()).toBe(false)
    expect(zoom).not.toHaveBeenCalled()

    el.dispatchEvent(makePointerEvent('pointerdown', 1, 100, 50))
    el.dispatchEvent(makePointerEvent('pointermove', 1, 140, 50))
    expect(pan).not.toHaveBeenCalled()
  })
})
