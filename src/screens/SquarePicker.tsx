// Modal square picker for boss arena square actions (e.g. Columnar Slam and
// Raise Pillar). Shows the grid with board labels, disables blocked/door
// squares, and marks creature tokens with a small dot without names.
import { Fragment, useState } from 'react'
import { dims, doorSquares, type BattleMap, type SquareAction } from '../rules/battleMap'
import { Modal } from '../ui/Modal'
import { PRIMARY_BUTTON, SMALL_BUTTON } from '../ui/styles'
import { cx } from '../ui/tone'
import type { BoardPiece } from './BattleBoard'
import { columnLabel } from './boardLook'

const CREATURE_KINDS = new Set<BoardPiece['kind']>(['player', 'summon', 'enemy', 'boss'])

interface Props {
  action: SquareAction
  map: BattleMap
  pieces: readonly BoardPiece[]
  busy?: boolean
  onConfirm: (x: number, y: number) => void
  onCancel: () => void
}

export function SquarePicker({ action, map, pieces, busy = false, onConfirm, onCancel }: Props) {
  const [selected, setSelected] = useState<{ x: number; y: number } | null>(null)
  const n = map.squares

  const blocked = new Set<string>()
  for (const q of doorSquares(map)) {
    blocked.add(`${q.x},${q.y}`)
  }
  for (const p of map.pieces) {
    if (p.kind !== 'object' && p.kind !== 'terrain') continue
    const { w, h } = dims(p)
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        blocked.add(`${p.x + dx},${p.y + dy}`)
      }
    }
  }

  const tokenSquares = new Set<string>()
  for (const p of pieces) {
    if (!CREATURE_KINDS.has(p.kind)) continue
    const { w, h } = dims(p)
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        tokenSquares.add(`${p.x + dx},${p.y + dy}`)
      }
    }
  }

  return (
    <Modal title={action.label} onClose={onCancel}>
      <div className="flex flex-col gap-3">
        {action.note && <p className="m-0 text-xs text-stone-300">{action.note}</p>}
        <div
          className="grid gap-1"
          style={{ gridTemplateColumns: `auto repeat(${n}, minmax(0, 1fr))` }}
        >
          <span aria-hidden="true" />
          {Array.from({ length: n }, (_, x) => (
            <span
              key={`col:${x}`}
              aria-hidden="true"
              className="text-center font-mono text-[0.65rem] font-semibold text-stone-400"
            >
              {columnLabel(x)}
            </span>
          ))}
          {Array.from({ length: n }, (_, y) => (
            <Fragment key={y}>
              <span
                aria-hidden="true"
                className="flex items-center justify-end pr-1 font-mono text-[0.65rem] font-semibold text-stone-400"
              >
                {y + 1}
              </span>
              {Array.from({ length: n }, (_, x) => {
                const key = `${x},${y}`
                const isDisabled = blocked.has(key)
                const isSelected = selected?.x === x && selected?.y === y
                const hasToken = tokenSquares.has(key)
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={isDisabled}
                    aria-label={`${columnLabel(x)}${y + 1}`}
                    aria-pressed={isSelected}
                    onClick={() => setSelected({ x, y })}
                    className={cx(
                      'flex aspect-square items-center justify-center rounded border p-0 transition-colors',
                      isDisabled
                        ? 'cursor-not-allowed border-stone-800/70 bg-stone-950/60 opacity-35'
                        : isSelected
                          ? 'cursor-pointer border-amber-400 bg-amber-500/35 ring-2 ring-amber-400/70'
                          : 'cursor-pointer border-stone-700/80 bg-stone-800/70 hover:border-amber-500/60 hover:bg-stone-700/80',
                    )}
                  >
                    {hasToken && (
                      <span
                        aria-hidden="true"
                        className={cx(
                          'block h-1.5 w-1.5 rounded-full sm:h-2 sm:w-2',
                          isSelected ? 'bg-amber-200' : 'bg-stone-200',
                        )}
                      />
                    )}
                  </button>
                )
              })}
            </Fragment>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-stone-400">
            {selected ? `Selected: ${columnLabel(selected.x)}${selected.y + 1}` : 'Pick a square'}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={SMALL_BUTTON} onClick={onCancel}>
              Cancel
            </button>
            <button
              type="button"
              className={PRIMARY_BUTTON}
              disabled={!selected || busy}
              onClick={() => selected && onConfirm(selected.x, selected.y)}
            >
              {action.label}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
