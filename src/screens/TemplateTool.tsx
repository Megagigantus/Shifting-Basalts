// DM control row for placing, rotating, and clearing spell area templates on
// the battle map. Shapes and sizes come from rules/templates.ts (spell-templates.json).
import { useState } from 'react'
import { Plus, RotateCcw, RotateCw, X } from 'lucide-react'
import type { SpellTemplate } from '../rules/rooms'
import { MAX_TEMPLATES, TEMPLATE_SHAPES, TEMPLATE_SIZES } from '../rules/templates'
import { FIELD, SMALL_BUTTON } from '../ui/styles'
import { cx } from '../ui/tone'

const SHAPE_LABEL_BY_ID = new Map(TEMPLATE_SHAPES.map((s) => [s.id, s.label.toLowerCase()]))

function shapeLabel(shape: string): string {
  return SHAPE_LABEL_BY_ID.get(shape) ?? shape.toLowerCase()
}

interface Props {
  templates: SpellTemplate[]
  busy: boolean
  onAdd: (shape: string, size: number) => void
  onRotate: (id: string, direction: 1 | -1) => void
  onRemove: (id: string) => void
  onClear: () => void
}

export function TemplateTool({ templates, busy, onAdd, onRotate, onRemove, onClear }: Props) {
  const [shape, setShape] = useState(TEMPLATE_SHAPES[0]?.id ?? '')
  const [size, setSize] = useState(() => (TEMPLATE_SIZES.includes(20) ? 20 : (TEMPLATE_SIZES[0] ?? 0)))

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-xs text-stone-300">
          Spell template
          <select value={shape} onChange={(e) => setShape(e.target.value)} disabled={busy} className={FIELD}>
            {TEMPLATE_SHAPES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <select
          aria-label="Template size"
          value={size}
          onChange={(e) => setSize(Number(e.target.value))}
          disabled={busy}
          className={FIELD}
        >
          {TEMPLATE_SIZES.map((ft) => (
            <option key={ft} value={ft}>
              {ft} ft
            </option>
          ))}
        </select>
        <button
          type="button"
          className={SMALL_BUTTON}
          disabled={busy || templates.length >= MAX_TEMPLATES || !shape || !size}
          onClick={() => onAdd(shape, size)}
        >
          <Plus size={12} aria-hidden="true" />
          Drop template
        </button>
      </div>
      {templates.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {templates.map((t) => {
              const name = `${t.size} ft ${shapeLabel(t.shape)}`
              return (
                <li key={t.id} className="flex items-center gap-1.5 text-xs text-stone-200">
                  <span className="min-w-0 truncate">{name}</span>
                  <button
                    type="button"
                    className={cx(SMALL_BUTTON, 'px-1.5')}
                    disabled={busy}
                    aria-label={`Rotate ${name} left`}
                    title={`Rotate ${name} left`}
                    onClick={() => onRotate(t.id, -1)}
                  >
                    <RotateCcw size={12} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={cx(SMALL_BUTTON, 'px-1.5')}
                    disabled={busy}
                    aria-label={`Rotate ${name} right`}
                    title={`Rotate ${name} right`}
                    onClick={() => onRotate(t.id, 1)}
                  >
                    <RotateCw size={12} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={cx(SMALL_BUTTON, 'px-1.5')}
                    disabled={busy}
                    aria-label={`Remove ${name}`}
                    title={`Remove ${name}`}
                    onClick={() => onRemove(t.id)}
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                </li>
              )
            })}
          </ul>
          <button type="button" className={cx(SMALL_BUTTON, 'self-start')} disabled={busy} onClick={onClear}>
            Clear templates
          </button>
        </div>
      )}
      <p className="m-0 text-[0.6875rem] text-stone-500">
        Drag a template&apos;s handle on the map to move it. Players and the TV see templates.
      </p>
    </div>
  )
}
