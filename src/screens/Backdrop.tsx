// The faint dungeon picture behind every screen: the entrance outside a run,
// the interior during one. Purely decorative.
import { useEffect, useState } from 'react'
import { artUrl } from '../art'
import { accentFor, washFor, type BackdropScene } from '../ui/floorTheme'
import { cx } from '../ui/tone'

interface Props {
  inRun: boolean
  floor?: number | null
  scene?: BackdropScene
}

function WashLayer({ background }: { background: string }) {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const frame = requestAnimationFrame(() => setVisible(true))
    return () => cancelAnimationFrame(frame)
  }, [])

  return (
    <div
      className={cx(
        'absolute inset-0 transition-opacity duration-700 motion-reduce:transition-none',
        visible ? 'opacity-100' : 'opacity-0',
      )}
      style={{ background }}
    />
  )
}

export function Backdrop({ inRun, floor = null, scene = null }: Props) {
  const url = artUrl('rooms', inRun ? 'basalts-int' : 'basalt-entrance')
  const wash = inRun ? washFor(floor, scene) : null
  const accent = inRun ? accentFor(floor, scene) : null

  useEffect(() => {
    const style = document.documentElement.style
    if (accent !== null) {
      style.setProperty('--floor-accent', accent)
    } else {
      style.removeProperty('--floor-accent')
    }
    return () => {
      style.removeProperty('--floor-accent')
    }
  }, [accent])

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 bg-stone-950">
      {url && <img src={url} alt="" className="h-full w-full object-cover opacity-60" />}
      <div className="absolute inset-0 bg-gradient-to-b from-stone-950/40 via-stone-950/55 to-stone-950/75" />
      {/* Above the dark fade so the floor's color still shows around the panels. */}
      {wash && <WashLayer key={wash} background={wash} />}
    </div>
  )
}
