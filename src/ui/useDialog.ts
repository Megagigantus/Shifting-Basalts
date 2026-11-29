// Shared dialog behavior: locks background scroll, traps Tab focus inside the
// dialog, closes on Escape, restores focus on close, and animates entrance.
import { useEffect, useRef, useState, type RefObject } from 'react'

/** Selector matching focusable controls inside a dialog. */
export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([type="hidden"]):not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"]):not([disabled])',
].join(', ')

/** Pick the next focus index inside a container, wrapping at both ends. */
export function nextFocusIndex(count: number, current: number, backwards: boolean): number {
  if (count <= 0) return -1
  if (current < 0 || current >= count) {
    return backwards ? count - 1 : 0
  }
  return backwards ? (current - 1 + count) % count : (current + 1) % count
}

// Track open dialogs so nested dialogs only restore scroll when the last closes,
// and only the topmost dialog handles Escape / Tab.
const openDialogs: symbol[] = []
let savedBodyOverflow = ''

/** Manage focus trapping, Escape-to-close, focus restoration, and body scroll lock. */
export function useDialog(
  containerRef: RefObject<HTMLElement | null>,
  onClose: () => void,
  initialFocusRef?: RefObject<HTMLElement | null>,
): void {
  const onCloseRef = useRef(onClose)
  // Keep the latest onClose without re-running the mount effect below.
  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    const token = Symbol()
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null

    if (openDialogs.length === 0) {
      savedBodyOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
    }
    openDialogs.push(token)

    const initialTarget =
      initialFocusRef?.current ??
      containerRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR) ??
      null
    initialTarget?.focus()

    const onKeyDown = (e: KeyboardEvent) => {
      if (openDialogs[openDialogs.length - 1] !== token) return

      if (e.key === 'Escape') {
        onCloseRef.current()
        return
      }

      if (e.key === 'Tab') {
        const container = containerRef.current
        if (!container) return
        const focusable = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
        if (focusable.length === 0) {
          e.preventDefault()
          return
        }
        const active = document.activeElement
        const currentIndex = active instanceof HTMLElement ? focusable.indexOf(active) : -1
        const nextIndex = nextFocusIndex(focusable.length, currentIndex, e.shiftKey)
        if (nextIndex >= 0) {
          e.preventDefault()
          focusable[nextIndex]?.focus()
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)

    return () => {
      window.removeEventListener('keydown', onKeyDown)

      const idx = openDialogs.lastIndexOf(token)
      if (idx !== -1) openDialogs.splice(idx, 1)
      if (openDialogs.length === 0) {
        document.body.style.overflow = savedBodyOverflow
      }

      if (previousFocus && document.contains(previousFocus)) {
        previousFocus.focus()
      }
    }
    // Mount/unmount only (the refs never change); onClose is read via onCloseRef
    // so parent re-renders never steal focus back to the initial element.
  }, [containerRef, initialFocusRef])
}

/** Return false on first render and true on the next animation frame for CSS transitions. */
export function useEntered(): boolean {
  const [entered, setEntered] = useState(false)

  useEffect(() => {
    const frameId = requestAnimationFrame(() => {
      setEntered(true)
    })
    return () => cancelAnimationFrame(frameId)
  }, [])

  return entered
}
