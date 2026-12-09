// 2D/3D battle map switch: the segmented toggle and the lazy-loaded Map3D wrapper.
import { lazy, Suspense } from 'react'
import type { RoomLook } from '../rules/map3dLook'
import type { ShiftStamp } from '../rules/rooms'
import type { ExitState } from './scene/doorways'
import type { BattleBoardProps } from '../screens/BattleBoard'
import { SMALL_BUTTON } from '../ui/styles'
import { cx } from '../ui/tone'
import type { MapView } from './mapView'

/** Two-button 2D / 3D segmented switch for map panel headers. */
export function MapViewSwitch({ view, onChange }: { view: MapView; onChange: (v: MapView) => void }) {
  return (
    <div
      role="group"
      aria-label="Map view"
      className="inline-flex items-center gap-0.5 rounded-lg border border-stone-700 bg-stone-950 p-0.5"
    >
      {(['2d', '3d'] as const).map((option) => {
        const active = view === option
        return (
          <button
            key={option}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option)}
            className={cx(
              SMALL_BUTTON,
              'rounded-md border-0 px-2 py-0.5',
              active
                ? 'bg-amber-500/20 text-amber-200'
                : 'bg-transparent text-stone-400 hover:bg-stone-800/70 hover:text-stone-200',
            )}
          >
            {option.toUpperCase()}
          </button>
        )
      })}
    </div>
  )
}

export type LazyMap3DProps = BattleBoardProps & {
  look: RoomLook | null
  camera?: 'play' | 'top'
  exitState?: ExitState | null
  falseWall?: { x: number; y: number } | null
  round?: number | null
  shiftStamp?: ShiftStamp | null
  sprung?: readonly { id: string; count: number }[]
  dm?: boolean
  onFallback2d?: () => void
}

const Map3DLazy = lazy(() => import('./Map3D'))

/** Lazy-loaded 3D map with a square placeholder matching the board's dimensions. */
export function LazyMap3D(props: LazyMap3DProps) {
  return (
    <Suspense
      fallback={
        <div
          className="relative mx-auto flex aspect-square w-full max-w-[44rem] items-center justify-center overflow-hidden rounded-lg bg-[#090c11] p-4 text-center text-sm text-stone-400"
          style={props.style}
        >
          Raising the stone…
        </div>
      }
    >
      <Map3DLazy {...props} />
    </Suspense>
  )
}
