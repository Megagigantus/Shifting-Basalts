// DM modal for the Wardstone stone step. Step 1: pick a Wardstone. Step 2: pick a
// free square within 30 ft (top-left of its footprint) and confirm. Wardstones
// that already stepped this fight, or have no free square, are shown disabled.
import { Fragment, useState } from 'react'
import { isWardstone, STONE_STEP_RANGE_FEET, type BattleMap, type MapPiece } from '../rules/battleMap'
import { creatureOf } from '../rules/encounters'
import { Modal } from '../ui/Modal'
import { PRIMARY_BUTTON, SMALL_BUTTON } from '../ui/styles'
import { cx } from '../ui/tone'
import type { BoardPiece } from './BattleBoard'
import { columnLabel } from './boardLook'
import { freeStepTargets } from './stoneStepTargets'

const squareLabel = (x: number, y: number) => `${columnLabel(x)}${y + 1}`

interface Props {
  map: BattleMap
  /** Keys of the Wardstones that already stepped this fight. */
  stepped: readonly string[]
  pieces: readonly BoardPiece[]
  busy?: boolean
  onConfirm: (key: string, x: number, y: number) => void
  onCancel: () => void
}

export function StoneStepPicker({ map, stepped, pieces, busy = false, onConfirm, onCancel }: Props) {
  const [chosen, setChosen] = useState<string | null>(null)
  const [selected, setSelected] = useState<{ x: number; y: number } | null>(null)
  const n = map.squares
  const wardstones = map.pieces.filter(isWardstone)
  const piece: MapPiece | undefined = chosen ? wardstones.find((p) => p.key === chosen) : undefined
  const title = `Stone step (within ${STONE_STEP_RANGE_FEET} ft)`

  if (!piece) {
    return (
      <Modal title={title} onClose={onCancel}>
        <div className="flex flex-col gap-3">
          <p className="m-0 text-xs text-stone-300">Pick the Wardstone that sinks into its column. Each can step once per fight.</p>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {wardstones.map((w) => {
              const hasStepped = stepped.includes(w.key)
              const hasRoom = freeStepTargets(map, w.key, pieces).length > 0
              const note = hasStepped ? ' (stepped)' : !hasRoom ? ' (no room)' : ''
              return (
                <li key={w.key}>
                  <button
                    type="button"
                    className={`${SMALL_BUTTON} w-full text-left`}
                    disabled={hasStepped || !hasRoom}
                    onClick={() => {
                      setChosen(w.key)
                      setSelected(null)
                    }}
                  >
                    {creatureOf(w.id)?.name ?? w.id} at {squareLabel(w.x, w.y)}
                    {note}
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="flex justify-end">
            <button type="button" className={SMALL_BUTTON} onClick={onCancel}>
              Cancel
            </button>
          </div>
        </div>
      </Modal>
    )
  }

  const targets = new Set(freeStepTargets(map, piece.key, pieces).map((t) => `${t.x},${t.y}`))
  const name = creatureOf(piece.id)?.name ?? piece.id

  return (
    <Modal title={title} onClose={onCancel}>
      <div className="flex flex-col gap-3">
        <p className="m-0 text-xs text-stone-300">
          {name} at {squareLabel(piece.x, piece.y)} steps to a free square. Pick the top-left square it ends on.
        </p>
        <div className="grid gap-1" style={{ gridTemplateColumns: `auto repeat(${n}, minmax(0, 1fr))` }}>
          <span aria-hidden="true" />
          {Array.from({ length: n }, (_, x) => (
            <span key={`col:${x}`} aria-hidden="true" className="text-center font-mono text-[0.65rem] font-semibold text-stone-400">
              {columnLabel(x)}
            </span>
          ))}
          {Array.from({ length: n }, (_, y) => (
            <Fragment key={y}>
              <span aria-hidden="true" className="flex items-center justify-end pr-1 font-mono text-[0.65rem] font-semibold text-stone-400">
                {y + 1}
              </span>
              {Array.from({ length: n }, (_, x) => {
                const key = `${x},${y}`
                const isTarget = targets.has(key)
                const isSelected = selected?.x === x && selected?.y === y
                const isCurrent = piece.x === x && piece.y === y
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={!isTarget}
                    aria-label={`${squareLabel(x, y)}${isCurrent ? ' (current square)' : ''}`}
                    aria-pressed={isSelected}
                    onClick={() => setSelected({ x, y })}
                    className={cx(
                      'flex aspect-square items-center justify-center rounded border p-0 transition-colors',
                      isSelected
                        ? 'cursor-pointer border-amber-400 bg-amber-500/35 ring-2 ring-amber-400/70'
                        : isTarget
                          ? 'cursor-pointer border-stone-700/80 bg-stone-800/70 hover:border-amber-500/60 hover:bg-stone-700/80'
                          : isCurrent
                            ? 'cursor-not-allowed border-sky-400/70 bg-sky-500/20'
                            : 'cursor-not-allowed border-stone-800/70 bg-stone-950/60 opacity-35',
                    )}
                  >
                    {isCurrent && <span aria-hidden="true" className="block h-1.5 w-1.5 rounded-full bg-sky-300 sm:h-2 sm:w-2" />}
                  </button>
                )
              })}
            </Fragment>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-stone-400">{selected ? `Selected: ${squareLabel(selected.x, selected.y)}` : 'Pick a square'}</span>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={SMALL_BUTTON} onClick={() => setChosen(null)}>
              Back
            </button>
            <button type="button" className={SMALL_BUTTON} onClick={onCancel}>
              Cancel
            </button>
            <button
              type="button"
              className={PRIMARY_BUTTON}
              disabled={!selected || busy}
              onClick={() => selected && onConfirm(piece.key, selected.x, selected.y)}
            >
              Confirm
            </button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
