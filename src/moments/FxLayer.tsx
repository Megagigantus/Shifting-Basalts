import { useEffect, type RefObject } from 'react'
import { usePrefersReducedMotion } from './device'
import { destroyFx, initFx } from './fx'

/** Mounts the pointer-events-none effects canvas while active and tears it down on unmount. */
export function FxLayer({
  quality,
  shakeTargetRef,
}: {
  quality: 'full' | 'lite'
  shakeTargetRef?: RefObject<HTMLElement | null>
}) {
  const reducedMotion = usePrefersReducedMotion()

  useEffect(() => {
    initFx({
      quality,
      reducedMotion,
      shakeTarget: shakeTargetRef?.current ?? null,
      zIndex: 65,
    })
    return () => {
      destroyFx()
    }
  }, [quality, reducedMotion, shakeTargetRef])

  return null
}
