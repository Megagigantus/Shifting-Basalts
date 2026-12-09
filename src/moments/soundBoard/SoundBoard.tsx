import { useEffect, useMemo, useRef, useState } from 'react'
import { Howler } from 'howler'
import soundCues from '../../data/sound-cues.json'
import { Panel } from '../../ui/Panel'
import { FIELD, PRIMARY_BUTTON, QUIET_BUTTON } from '../../ui/styles'
import { cx, toneClasses, type Tone } from '../../ui/tone'
import { unlockAudio, useAudioUnlocked } from '../audio'
import { ROOM_SIZES, SOUND_DESIGN, isPhoneDevice, type RoomSize } from '../soundDesign'
import {
  SYNTH_KEYS,
  currentSynthRoom,
  playSynth,
  setSynthRoom,
  stopSynth,
  synthLength,
  type SynthOptions,
} from '../synth'
import { boardRows, flavorsFromData, type BoardGroup, type BoardRow } from './boardModel'

export interface SoundBoardHook {
  keys: string[]
  play: (key: string, opts?: SynthOptions) => boolean
}

declare global {
  interface Window {
    __soundBoard?: SoundBoardHook
  }
}

const GROUPS: readonly BoardGroup[] = ['Dungeon and map', 'Moments and reveals']

const ROUTING_TONES: Record<string, Tone> = {
  table: 'amber',
  tableAndOwn: 'teal',
  own: 'sky',
  moment: 'stone',
}

function formatPan(value: number): string {
  const clean = Math.abs(value) < 0.001 ? 0 : Number(value.toFixed(2))
  return String(clean)
}

/** Dev-only interactive sound board listing every synthesized cue with live pan, room, and phone-mode controls. */
export function SoundBoard() {
  const unlocked = useAudioUnlocked()
  const [volume, setVolume] = useState(0.8)
  const [pan, setPan] = useState(0)
  const [room, setRoom] = useState<RoomSize>(() => currentSynthRoom())
  const [phone, setPhone] = useState<boolean>(() => isPhoneDevice())
  const [flavorsByKey, setFlavorsByKey] = useState<Record<string, string>>({})

  const liveOptsRef = useRef<SynthOptions>({ volume, pan, room, phone })
  liveOptsRef.current = { volume, pan, room, phone }

  useEffect(() => {
    try {
      // Ensure localStorage mute/volume from the main app does not silence the dev board.
      Howler.volume(1)
    } catch {
      // Ignore environments without Web Audio.
    }

    if (!import.meta.env.DEV) return
    const hook: SoundBoardHook = {
      keys: [...SYNTH_KEYS],
      play: (key, opts) => playSynth(key, { ...liveOptsRef.current, ...opts }),
    }
    window.__soundBoard = hook
    return () => {
      if (window.__soundBoard === hook) {
        delete window.__soundBoard
      }
    }
  }, [])

  const rows = useMemo(() => {
    const flavors = flavorsFromData(SOUND_DESIGN as unknown as Record<string, unknown>)
    return boardRows(SYNTH_KEYS, soundCues.cues, flavors)
  }, [])

  const groupedRows = useMemo(() => {
    return GROUPS.map((group) => ({
      group,
      items: rows.filter((row) => row.group === group),
    })).filter((entry) => entry.items.length > 0)
  }, [rows])

  const handleUnlock = () => {
    try {
      Howler.volume(1)
    } catch {
      // Ignore environments without Web Audio.
    }
    unlockAudio()
  }

  const handleRoomChange = (nextRoom: RoomSize) => {
    setRoom(nextRoom)
    setSynthRoom(nextRoom)
  }

  const baseOptions = (key: string): SynthOptions => {
    const flavor = flavorsByKey[key]
    return {
      volume,
      pan,
      room,
      phone,
      ...(flavor ? { flavor } : {}),
    }
  }

  const playCue = (row: BoardRow, variant?: number) => {
    const opts = baseOptions(row.key)
    playSynth(row.key, variant !== undefined ? { ...opts, variant } : opts)
  }

  const playAllVariants = (row: BoardRow) => {
    const opts = baseOptions(row.key)
    const step = synthLength(row.key) * 0.6
    for (let i = 0; i < row.variants; i++) {
      playSynth(row.key, {
        ...opts,
        variant: i,
        delay: i * step,
      })
    }
  }

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100">
      <header className="sticky top-0 z-20 border-b border-stone-800 bg-stone-950/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleUnlock}
              className={cx(
                unlocked
                  ? 'inline-flex items-center justify-center gap-2 rounded-lg border-0 px-4 py-2 text-sm font-bold cursor-pointer'
                  : PRIMARY_BUTTON,
                unlocked && toneClasses.emerald.button,
                'min-h-11 min-w-[11rem] flex-1',
              )}
            >
              {unlocked ? 'Sound on' : 'Tap to enable sound'}
            </button>
            <button
              type="button"
              onClick={() => stopSynth()}
              className={cx(
                'inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border px-4 py-2 text-sm font-bold',
                toneClasses.rose.pill,
                'hover:bg-rose-500/30',
              )}
            >
              Stop all
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="flex min-h-11 items-center gap-2 rounded-lg border border-stone-800 bg-stone-900/80 px-3 py-1.5">
              <label htmlFor="sb-volume" className="shrink-0 text-xs font-semibold text-stone-300">
                Volume
              </label>
              <input
                id="sb-volume"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="min-w-0 flex-1 cursor-pointer border-0 bg-transparent p-0 accent-amber-500"
              />
              <span className="w-10 text-right font-mono text-xs text-stone-300">
                {Math.round(volume * 100)}%
              </span>
            </div>

            <div className="flex min-h-11 items-center gap-2 rounded-lg border border-stone-800 bg-stone-900/80 py-1 pl-3 pr-1.5">
              <label htmlFor="sb-pan" className="shrink-0 text-xs font-semibold text-stone-300">
                Pan
              </label>
              <input
                id="sb-pan"
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={pan}
                onChange={(e) => setPan(Number(e.target.value))}
                className="min-w-0 flex-1 cursor-pointer border-0 bg-transparent p-0 accent-amber-500"
              />
              <span className="w-10 text-right font-mono text-xs text-stone-300">
                {formatPan(pan)}
              </span>
              <button
                type="button"
                onClick={() => setPan(0)}
                className={cx(QUIET_BUTTON, 'min-h-11 shrink-0 px-2.5 py-1.5')}
              >
                centre
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-label="Room size" className="flex flex-wrap items-center gap-1.5">
              <span className="mr-0.5 text-xs font-semibold text-stone-400">Room</span>
              {ROOM_SIZES.map((size) => {
                const active = room === size
                return (
                  <button
                    key={size}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleRoomChange(size)}
                    className={cx(
                      'min-h-11 cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-semibold capitalize',
                      active
                        ? toneClasses.amber.pill
                        : 'border-stone-700 bg-stone-900 text-stone-300 hover:bg-stone-800',
                    )}
                  >
                    {size}
                  </button>
                )
              })}
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={phone}
              onClick={() => setPhone((prev) => !prev)}
              className={cx(
                'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold',
                phone
                  ? toneClasses.sky.pill
                  : 'border-stone-700 bg-stone-900 text-stone-300 hover:bg-stone-800',
              )}
            >
              Phone mode: {phone ? 'On' : 'Off'}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-5xl flex-col gap-6 px-3 pb-8 pt-2">
        <p className="m-0 text-xs text-stone-400">
          Room echo: <span className="font-mono text-stone-200">{room}</span>. Phone mode:{' '}
          <span className="font-mono text-stone-200">{phone ? 'on' : 'off'}</span>. Pan:{' '}
          <span className="font-mono text-stone-200">{formatPan(pan)}</span>.
        </p>

        {groupedRows.map(({ group, items }) => (
          <section key={group} className="flex flex-col gap-3">
            <h2 className="m-0 text-base font-bold tracking-tight text-stone-100">{group}</h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {items.map((row) => {
                const routingTone = ROUTING_TONES[row.routing] ?? 'stone'
                return (
                  <Panel
                    key={row.key}
                    title={<span className="font-mono text-sm text-stone-100">{row.key}</span>}
                    actions={
                      <span
                        className={cx(
                          'rounded-full border px-2 py-0.5 text-[0.6875rem] font-semibold',
                          toneClasses[routingTone].pill,
                        )}
                      >
                        {row.routing}
                      </span>
                    }
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => playCue(row)}
                        className={cx(PRIMARY_BUTTON, 'min-h-11 px-3.5 py-2')}
                      >
                        Random
                      </button>

                      {Array.from({ length: row.variants }, (_, idx) => {
                        const num = idx + 1
                        return (
                          <button
                            key={num}
                            type="button"
                            title={`${row.key} variant ${num}`}
                            onClick={() => playCue(row, idx)}
                            className={cx(QUIET_BUTTON, 'min-h-11 min-w-11 px-3 py-2 font-mono')}
                          >
                            {num}
                          </button>
                        )
                      })}

                      {row.variants > 1 && (
                        <button
                          type="button"
                          onClick={() => playAllVariants(row)}
                          className={cx(QUIET_BUTTON, 'min-h-11 px-3 py-2')}
                        >
                          Play all variants
                        </button>
                      )}
                    </div>

                    {row.flavors.length > 0 && (
                      <label className="flex items-center gap-2 text-xs font-semibold text-stone-300">
                        <span className="shrink-0">Flavor</span>
                        <select
                          aria-label={`${row.key} flavor`}
                          value={flavorsByKey[row.key] ?? ''}
                          onChange={(e) =>
                            setFlavorsByKey((prev) => ({ ...prev, [row.key]: e.target.value }))
                          }
                          className={cx(FIELD, 'min-h-11 min-w-0 flex-1')}
                        >
                          <option value="">default</option>
                          {row.flavors.map((fl) => (
                            <option key={fl} value={fl}>
                              {fl}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </Panel>
                )
              })}
            </div>
          </section>
        ))}
      </main>
    </div>
  )
}
