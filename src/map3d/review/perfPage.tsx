// Preview-only 3D map perf test page (map3d-perf.html): opens fixed rooms with no sign-in,
// shows the ?perf=1 overlay and can replay the Warden's shift. Built only with PERF_PAGE=1.
import { StrictMode, useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '../../index.css'
import type { ShiftStamp } from '../../rules/rooms'
import { SMALL_BUTTON } from '../../ui/styles'
import { cx } from '../../ui/tone'
import Map3D from '../Map3D'
import { useMapView } from '../mapView'
import { Fallback2dNote, MapViewSwitch } from '../switch'
import { nextStamp, PERF_ROOMS, perfRoom } from './perfPageRooms'

const LOOP_EVERY_MS = 3000
const LOOP_TOTAL_MS = 15000
const BUTTON = 'min-h-8 rounded-md px-3 py-1'
const IDLE_BUTTON = 'border-stone-700 bg-stone-900 text-stone-300 hover:bg-stone-800'

/** The perf test page: room buttons, shift controls and the 3D map. */
export function PerfPage() {
  const mapView = useMapView()
  const [roomId, setRoomId] = useState(PERF_ROOMS[0].id)
  const [shifted, setShifted] = useState(false)
  const [stamp, setStamp] = useState<ShiftStamp | null>(null)
  const [looping, setLooping] = useState(false)
  const timers = useRef<{ every?: number; stop?: number }>({})

  const stopLoop = useCallback(() => {
    window.clearInterval(timers.current.every)
    window.clearTimeout(timers.current.stop)
    timers.current = {}
    setLooping(false)
  }, [])

  // Clear the loop timers when the page goes away.
  useEffect(() => stopLoop, [stopLoop])

  const { look, pieces, shiftKind } = perfRoom(roomId, shifted)
  const isWarden = roomId === 'warden'

  const playShift = useCallback(() => {
    if (!shiftKind) return
    setShifted((s) => !s)
    setStamp((prev) => nextStamp(prev, shiftKind))
  }, [shiftKind])

  const toggleLoop = () => {
    if (looping) {
      stopLoop()
      return
    }
    setLooping(true)
    playShift()
    timers.current.every = window.setInterval(playShift, LOOP_EVERY_MS)
    timers.current.stop = window.setTimeout(stopLoop, LOOP_TOTAL_MS)
  }

  const chooseRoom = (id: string) => {
    if (id === roomId) return
    stopLoop()
    setRoomId(id)
    setShifted(false)
    setStamp(null)
  }

  return (
    <div className="min-h-screen bg-stone-950 p-3 text-stone-200">
      <header className="mx-auto mb-3 flex max-w-[44rem] flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {PERF_ROOMS.map((room) => {
            const active = room.id === roomId
            return (
              <button
                key={room.id}
                type="button"
                aria-pressed={active}
                onClick={() => chooseRoom(room.id)}
                className={cx(
                  SMALL_BUTTON,
                  BUTTON,
                  active ? 'border-amber-500/40 bg-amber-500/20 text-amber-200' : IDLE_BUTTON,
                )}
              >
                {room.label}
              </button>
            )
          })}
          <MapViewSwitch view={mapView.view} onChange={mapView.setView} />
        </div>
        {isWarden && (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={playShift} className={cx(SMALL_BUTTON, BUTTON, IDLE_BUTTON)}>
              Play shift
            </button>
            <button
              type="button"
              aria-pressed={looping}
              onClick={toggleLoop}
              className={cx(
                SMALL_BUTTON,
                BUTTON,
                looping ? 'border-amber-500/40 bg-amber-500/20 text-amber-200' : IDLE_BUTTON,
              )}
            >
              {looping ? 'Stop loop' : 'Loop shifts 15 s'}
            </button>
          </div>
        )}
        <p className="text-xs text-stone-400">
          Open once with ?perf=1. Use the overlay's Copy report after 10 s idle and during Loop shifts.
        </p>
        {mapView.fallback2d && <Fallback2dNote onRetry={mapView.retry3d} />}
      </header>
      {!mapView.enabled ? (
        <p className="mx-auto max-w-[44rem] text-sm text-stone-300">3D is off on this load (?map3d=0). Remove it from the URL to test 3D.</p>
      ) : mapView.view === '3d' ? (
        <Map3D
          key={roomId}
          look={look}
          squares={look.squares}
          entrance={look.entrance}
          mapArt={null}
          pieces={pieces}
          busy={false}
          onMove={() => {}}
          shiftStamp={stamp}
          onFallback2d={mapView.fallBackTo2d}
        />
      ) : (
        <div className="mx-auto flex aspect-square w-full max-w-[44rem] items-center justify-center rounded-lg border border-stone-800 bg-stone-900 text-sm text-stone-400">
          2D map (fallback)
        </div>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PerfPage />
  </StrictMode>,
)
