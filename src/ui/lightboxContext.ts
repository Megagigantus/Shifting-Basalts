// The shared art viewer's hook. The viewer itself is LightboxProvider in
// Lightbox.tsx, mounted once in main.tsx.
import { createContext, useContext, useEffect } from 'react'

export interface LightboxArt {
  src: string
  title: string
  subtitle?: string
  description?: string
  /** A second picture with its toggle label, e.g. { label: 'Phase 2', src }. */
  alternate?: { label: string; src: string }
  /** Label for the first picture when there is an alternate (default "Main"). */
  primaryLabel?: string
}

export type ShowOnTable = ((art: { src: string; title: string; subtitle?: string | null }) => Promise<void> | void) & {
  /** True when "No TV tonight" is on: the picture goes to players' devices, so the button says so. */
  toPlayers?: boolean
}

export const LightboxContext = createContext<(art: LightboxArt) => void>(() => {})

export const LightboxTableContext = createContext<(handler: ShowOnTable | null) => void>(() => {})

/** Open a picture in the shared viewer: `const showArt = useLightbox(); showArt({ src, title })`. */
export function useLightbox() {
  return useContext(LightboxContext)
}

/** Register a DM handler that pushes the viewed picture to the Table display. */
export function useShowOnTableHandler(handler: ShowOnTable | null) {
  const register = useContext(LightboxTableContext)
  useEffect(() => {
    register(handler)
    return () => register(null)
  }, [register, handler])
}
