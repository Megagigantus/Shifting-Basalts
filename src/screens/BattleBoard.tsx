// The battle map board shared by the DM and player screens: map art, a 5 ft
// grid, the entrance, painted areas (outlined), spell area templates and pieces.
// Movable pieces can be dragged, tapped to select and moved by tapping a square,
// or selected and moved with the arrow keys; they snap to the grid and `onMove`
// saves them. Removable pieces (objects, for the DM) show a small remove button
// when selected. Callers decide what's on the board and what each viewer may move.
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { areaArtOf, dims, doorSquares, moveDistanceFeet, type MapArea, type Side } from '../rules/battleMap'
import type { SpellTemplate } from '../rules/rooms'
import { LINE_WIDTH_FEET, TEMPLATE_SHAPES } from '../rules/templates'
import { artUrl, type ArtKind } from '../art'
import { cx } from '../ui/tone'
import { LIGHT_TINT, lightFlickerClass } from './RoomCard'

export interface BoardPiece {
  key: string
  kind: 'exit' | 'terrain' | 'trick' | 'enemy' | 'player' | 'summon' | 'boss' | 'object'
  x: number
  y: number
  /** Squares per side; 0.5 for Tiny. */
  size: number
  /** Rectangles: width and height in squares. */
  w?: number
  h?: number
  art: string | null
  label: string
  /** Short text shown when there's no art (e.g. initials). */
  fallback: string
  badge?: string
  /** DM only: hidden from players (drawn dashed and faded). */
  hidden?: boolean
  state?: 'bloodied' | 'down' | null
  /** DM only: remaining HP fraction (0..1), shown as a thin rim on circular tokens. */
  hpPct?: number
  /** The viewer's own token. */
  mine?: boolean
  /** Honor glow classes (rules/portraitHonors.ts honorClasses): full-clear gold, full-collection green. */
  honorClass?: string
  movable: boolean
  /** The DM can remove it (objects). */
  removable?: boolean
}

interface Props {
  squares: number
  entrance: Side
  door?: { x: number; y: number; w: number; h: number }
  areas?: MapArea[]
  mapArt: string | null
  /** Flip the arena art north-to-south (Fold Space). */
  flipArt?: boolean
  /** Room lighting id (e.g. 'dim-seam-light', 'flickering'); applies the shared room tint over the map art. */
  lighting?: string | null
  /** Show column letters (A–N) along the top and row numbers (1–14) along the left. */
  labels?: boolean
  pieces: BoardPiece[]
  templates?: SpellTemplate[]
  busy: boolean
  /** Closing Ring: how many squares deep the hazardous outer ring is (0 or unset for none). */
  ringWidth?: number
  /** Optional inline style on the root board element (e.g. to override CSS max-width on the Table display). */
  style?: CSSProperties
  onMove: (key: string, x: number, y: number) => void
  onRemove?: (key: string) => void
  onTemplateMove?: (id: string, x: number, y: number) => void
}

interface Drag {
  key: string
  dx: number
  dy: number
  x: number
  y: number
  wasSelected: boolean
  movedSquare: boolean
}

interface TemplateDrag {
  id: string
  x: number
  y: number
  moved: boolean
}

const LABEL_SHADOW: CSSProperties = {
  textShadow: '0 1px 2px rgb(0 0 0 / 0.95), 0 0 4px rgb(0 0 0 / 0.8)',
}
const LABEL_CLASS = 'pointer-events-none absolute m-0.5 rounded-sm bg-stone-950/60 px-0.5 font-mono text-[0.7rem] font-semibold leading-tight text-stone-100'
const HP_RING_R = 16
const HP_RING_CIRCUMFERENCE = 2 * Math.PI * HP_RING_R
const TEMPLATE_SHAPE_STYLE = {
  fill: 'rgb(249 115 22 / 0.22)',
  stroke: 'rgb(251 146 60 / 0.9)',
  strokeWidth: 2,
  vectorEffect: 'non-scaling-stroke' as const,
}
const TEMPLATE_LABEL_BY_ID = new Map(TEMPLATE_SHAPES.map((s) => [s.id, s.label.toLowerCase()]))

function templateShapeLabel(shape: string): string {
  return TEMPLATE_LABEL_BY_ID.get(shape) ?? shape.toLowerCase()
}

/** SVG element for a spell area template at (x, y) in square coordinates. */
function renderTemplateShape(t: SpellTemplate, x: number, y: number) {
  const len = t.size / 5
  const rotate = `rotate(${t.angle} ${x} ${y})`
  switch (t.shape) {
    case 'circle':
      return <circle key={t.id} cx={x} cy={y} r={len} {...TEMPLATE_SHAPE_STYLE} />
    case 'cube':
      return <rect key={t.id} x={x - len / 2} y={y - len / 2} width={len} height={len} transform={rotate} {...TEMPLATE_SHAPE_STYLE} />
    case 'line': {
      const w = LINE_WIDTH_FEET / 5
      return <rect key={t.id} x={x} y={y - w / 2} width={len} height={w} transform={rotate} {...TEMPLATE_SHAPE_STYLE} />
    }
    case 'cone':
      return (
        <polygon
          key={t.id}
          points={`${x},${y} ${x + len},${y - len / 2} ${x + len},${y + len / 2}`}
          transform={rotate}
          {...TEMPLATE_SHAPE_STYLE}
        />
      )
    default:
      return null
  }
}

/** Zero-based column index to spreadsheet-style label: 0 -> "A", 25 -> "Z", 26 -> "AA". */
export function columnLabel(i: number): string {
  if (i < 0) return ''
  let n = i
  let out = ''
  do {
    out = String.fromCharCode(65 + (n % 26)) + out
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return out
}

/**
 * The area's picture layer (src/data/battle-map.json areaArt), tiled or
 * stretched and faded by its opacity, or null when it has none. It sits
 * inside the area so only the picture fades, not the outline.
 */
function areaArtStyle(a: MapArea): CSSProperties | null {
  const cfg = areaArtOf(a.kind)
  if (!cfg) return null
  const [folder, file] = cfg.art.split(':') as [ArtKind, string]
  const url = artUrl(folder, file)
  if (!url) return null
  const t = cfg.tileSquares ?? 2
  return {
    backgroundImage: `url(${url})`,
    backgroundSize: cfg.tile ? `${(t / a.w) * 100}% ${(t / a.h) * 100}%` : '100% 100%',
    backgroundRepeat: cfg.tile ? 'repeat' : 'no-repeat',
    opacity: cfg.opacity ?? 1,
  }
}

export function BattleBoard({
  squares: n,
  entrance,
  door,
  areas = [],
  mapArt,
  flipArt = false,
  lighting,
  labels = false,
  pieces,
  templates = [],
  busy,
  ringWidth = 0,
  style,
  onMove,
  onRemove,
  onTemplateMove,
}: Props) {
  const ring = Math.min(ringWidth, Math.floor(n / 2))
  const lightingTint = lighting ? LIGHT_TINT[lighting] : undefined
  const boardRef = useRef<HTMLDivElement>(null)
  const downOnPieceRef = useRef(false)
  const deselectedKeyRef = useRef<string | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [tplDrag, setTplDrag] = useState<TemplateDrag | null>(null)
  /** A dropped position, shown until the piece's saved position changes. */
  const [dropped, setDropped] = useState<{ key: string; x: number; y: number; fromX: number; fromY: number } | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const pct = (v: number) => `${(v / n) * 100}%`
  const templatePos = (t: SpellTemplate) => (tplDrag?.id === t.id ? { x: tplDrag.x, y: tplDrag.y } : { x: t.x, y: t.y })

  useEffect(() => {
    if (!selected) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelected(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selected])

  function toSquares(e: { clientX: number; clientY: number }) {
    const rect = boardRef.current!.getBoundingClientRect()
    return { x: ((e.clientX - rect.left) / rect.width) * n, y: ((e.clientY - rect.top) / rect.height) * n }
  }

  function snapSpot(p: BoardPiece, x: number, y: number) {
    const { w, h } = dims(p)
    return {
      x: Math.min(n - w, Math.max(0, Math.round(x))),
      y: Math.min(n - h, Math.max(0, Math.round(y))),
    }
  }

  function drop(p: BoardPiece, x: number, y: number) {
    const { x: cx, y: cy } = snapSpot(p, x, y)
    if (cx === p.x && cy === p.y) return
    setDropped({ key: p.key, x: cx, y: cy, fromX: p.x, fromY: p.y })
    onMove(p.key, cx, cy)
  }

  const dragPiece = drag ? pieces.find((q) => q.key === drag.key) : undefined
  const dragTarget = drag && dragPiece ? snapSpot(dragPiece, drag.x, drag.y) : null
  const dragDims = dragPiece ? dims(dragPiece) : null
  const showRuler = Boolean(dragPiece && dragTarget && (dragTarget.x !== dragPiece.x || dragTarget.y !== dragPiece.y))

  return (
    <div
      ref={boardRef}
      className="battle-map"
      style={style}
      onPointerDown={(e) => {
        downOnPieceRef.current = e.target instanceof Element && Boolean(e.target.closest('.map-piece, .map-template-handle'))
      }}
      onPointerMove={(e) => {
        if (tplDrag) {
          const at = toSquares(e)
          setTplDrag({ id: tplDrag.id, x: at.x, y: at.y, moved: true })
          return
        }
        if (!drag) return
        const at = toSquares(e)
        const nextX = at.x - drag.dx
        const nextY = at.y - drag.dy
        const p = pieces.find((q) => q.key === drag.key)
        const nextTarget = p ? snapSpot(p, nextX, nextY) : null
        const movedSquare = drag.movedSquare || Boolean(p && nextTarget && (nextTarget.x !== p.x || nextTarget.y !== p.y))
        setDrag({ ...drag, x: nextX, y: nextY, movedSquare })
      }}
      onPointerUp={() => {
        if (tplDrag) {
          if (tplDrag.moved && onTemplateMove) onTemplateMove(tplDrag.id, tplDrag.x, tplDrag.y)
          setTplDrag(null)
          return
        }
        if (!drag) return
        const p = pieces.find((q) => q.key === drag.key)
        if (p) {
          const target = snapSpot(p, drag.x, drag.y)
          if (target.x !== p.x || target.y !== p.y) {
            drop(p, drag.x, drag.y)
          } else if (drag.wasSelected && !drag.movedSquare) {
            deselectedKeyRef.current = p.key
            setTimeout(() => {
              if (deselectedKeyRef.current === p.key) deselectedKeyRef.current = null
            }, 0)
            setSelected(null)
          }
        }
        setDrag(null)
      }}
      onPointerCancel={() => {
        downOnPieceRef.current = false
        setDrag(null)
        setTplDrag(null)
      }}
      onClick={(e) => {
        const startedOnPiece = downOnPieceRef.current
        downOnPieceRef.current = false
        if (startedOnPiece) return
        if (e.target instanceof Element && e.target.closest('.map-piece, .map-template-handle')) return
        if (busy || !selected) return
        const p = pieces.find((q) => q.key === selected)
        if (!p || !p.movable) return
        const at = toSquares(e)
        drop(p, Math.floor(at.x), Math.floor(at.y))
      }}
    >
      {mapArt && <img className={flipArt ? 'battle-map-art is-flipped' : 'battle-map-art'} src={mapArt} alt="" draggable={false} />}
      {lighting && lightingTint && (
        <div aria-hidden="true" style={lightingTint} className={cx('pointer-events-none absolute inset-0', lightFlickerClass(lighting))} />
      )}
      <svg className="battle-map-grid" viewBox={`0 0 ${n} ${n}`} preserveAspectRatio="none" aria-hidden="true">
        {ring > 0 && (
          <g className="closing-ring">
            {/* The hazardous outer band, drawn as one shape with the safe middle cut out. */}
            <path d={`M0 0H${n}V${n}H0Z M${ring} ${ring}V${n - ring}H${n - ring}V${ring}Z`} fillRule="evenodd" />
            <rect x={ring} y={ring} width={n - 2 * ring} height={n - 2 * ring} className="closing-ring-edge" />
          </g>
        )}
        {doorSquares({ squares: n, entrance, door }).map((q) => (
          <rect key={`${q.x},${q.y}`} x={q.x} y={q.y} width={1} height={1} className="entrance-square" />
        ))}
        {Array.from({ length: n - 1 }, (_, i) => (
          <g key={i}>
            <line x1={i + 1} y1={0} x2={i + 1} y2={n} />
            <line x1={0} y1={i + 1} x2={n} y2={i + 1} />
          </g>
        ))}
      </svg>
      {areas.map((a) => {
        const art = areaArtStyle(a)
        return (
          <div
            key={a.key}
            className={`map-area map-area-${a.kind}`}
            style={{ left: pct(a.x), top: pct(a.y), width: pct(a.w), height: pct(a.h) }}
            title={a.name || undefined}
          >
            {art && <div className="map-area-art" style={art} />}
          </div>
        )
      })}
      {labels && (
        <>
          {Array.from({ length: n }, (_, i) => (
            <span
              key={`col:${i}`}
              aria-hidden="true"
              className={cx(LABEL_CLASS, i === 0 && 'flex flex-col gap-px')}
              style={{ ...LABEL_SHADOW, left: pct(i), top: 0 }}
            >
              <span>{columnLabel(i)}</span>
              {i === 0 && <span>1</span>}
            </span>
          ))}
          {Array.from({ length: Math.max(0, n - 1) }, (_, i) => (
            <span
              key={`row:${i + 1}`}
              aria-hidden="true"
              className={LABEL_CLASS}
              style={{ ...LABEL_SHADOW, left: 0, top: pct(i + 1) }}
            >
              {i + 2}
            </span>
          ))}
        </>
      )}
      {templates.length > 0 && (
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox={`0 0 ${n} ${n}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {templates.map((t) => {
            const pos = templatePos(t)
            return renderTemplateShape(t, pos.x, pos.y)
          })}
        </svg>
      )}
      {pieces.map((p) => {
        const { w, h } = dims(p)
        const stillMoving = dropped?.key === p.key && dropped.fromX === p.x && dropped.fromY === p.y
        const live = drag?.key === p.key ? drag : stillMoving ? dropped : p
        const classes = [
          'map-piece',
          `map-${p.kind}`,
          w !== h ? 'is-rect' : '',
          p.hidden ? 'is-hidden' : '',
          p.state === 'down' ? 'is-down' : p.state === 'bloodied' ? 'is-bloodied' : '',
          p.mine ? 'is-mine' : '',
          p.honorClass ?? '',
          p.movable ? 'is-movable' : '',
          selected === p.key ? 'is-selected' : '',
          drag?.key === p.key ? 'is-dragging' : '',
          p.size < 1 ? 'is-tiny' : '',
          p.key.startsWith('march:') ? 'is-marching' : '',
        ]
          .filter(Boolean)
          .join(' ')
        const tag = p.state === 'down' ? ', down' : p.state === 'bloodied' ? ', Bloodied' : ''
        const showHpRing = p.hpPct !== undefined && p.state !== 'down' && w === h
        const hpFraction = showHpRing ? Math.max(0, Math.min(1, p.hpPct!)) : 0
        return (
          <button
            key={p.key}
            type="button"
            className={classes}
            style={{ left: pct(live.x), top: pct(live.y), width: pct(w), height: pct(h) }}
            title={`${p.label}${tag}`}
            aria-label={`${p.label}${tag}${p.hidden ? ' (hidden from players)' : ''}, square ${p.x + 1}, ${p.y + 1}`}
            aria-disabled={!p.movable || busy}
            onFocus={() => {
              if (deselectedKeyRef.current === p.key) return
              setSelected(p.key)
            }}
            onPointerDown={(e) => {
              if (busy || !p.movable) return
              e.preventDefault()
              ;(e.currentTarget.parentElement as HTMLElement).setPointerCapture?.(e.pointerId)
              const at = toSquares(e)
              const wasSelected = selected === p.key
              setSelected(p.key)
              setDrag({ key: p.key, dx: at.x - p.x, dy: at.y - p.y, x: p.x, y: p.y, wasSelected, movedSquare: false })
            }}
            onKeyDown={(e) => {
              if ((e.key === 'Delete' || e.key === 'Backspace') && p.removable && onRemove && !busy) {
                e.preventDefault()
                onRemove(p.key)
                return
              }
              const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
              if (!step || busy || !p.movable) return
              e.preventDefault()
              drop(p, p.x + step[0], p.y + step[1])
            }}
          >
            {p.art ? <img src={p.art} alt="" draggable={false} /> : <span className="map-fallback">{p.fallback}</span>}
            {showHpRing && (
              <svg
                className="pointer-events-none absolute"
                style={{ inset: '-8%', width: '116%', height: '116%' }}
                viewBox="0 0 36 36"
                aria-hidden="true"
              >
                <circle
                  cx={18}
                  cy={18}
                  r={HP_RING_R}
                  fill="none"
                  stroke="rgb(255 255 255 / 0.16)"
                  strokeWidth={2.5}
                />
                {hpFraction > 0 && (
                  <circle
                    cx={18}
                    cy={18}
                    r={HP_RING_R}
                    fill="none"
                    stroke={hpFraction > 0.5 ? '#34d399' : '#fb7185'}
                    strokeWidth={2.5}
                    strokeLinecap="round"
                    strokeDasharray={`${hpFraction * HP_RING_CIRCUMFERENCE} ${HP_RING_CIRCUMFERENCE}`}
                    transform="rotate(-90 18 18)"
                  />
                )}
              </svg>
            )}
            {p.badge && <span className="map-badge">{p.badge}</span>}
            {p.removable && onRemove && selected === p.key && (
              <span
                role="button"
                tabIndex={-1}
                className="map-remove"
                title={`Remove ${p.label}`}
                onPointerDown={(e) => {
                  e.stopPropagation()
                  e.preventDefault()
                  if (!busy) onRemove(p.key)
                }}
                onClick={(e) => e.stopPropagation()}
              >
                ×
              </span>
            )}
          </button>
        )
      })}
      {showRuler && dragPiece && dragTarget && dragDims && (
        <>
          <svg
            className="pointer-events-none absolute inset-0 z-10 h-full w-full"
            viewBox={`0 0 ${n} ${n}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <rect
              x={dragTarget.x}
              y={dragTarget.y}
              width={dragDims.w}
              height={dragDims.h}
              fill="rgb(251 191 36 / 0.1)"
              stroke="rgb(251 191 36 / 0.5)"
              strokeWidth={1.5}
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1={dragPiece.x + dragDims.w / 2}
              y1={dragPiece.y + dragDims.h / 2}
              x2={dragTarget.x + dragDims.w / 2}
              y2={dragTarget.y + dragDims.h / 2}
              stroke="#fbbf24"
              strokeWidth={2}
              strokeDasharray="6 4"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <span
            aria-hidden="true"
            style={{
              top: dragTarget.y > 0 ? pct(dragTarget.y) : pct(dragTarget.y + dragDims.h),
              left:
                dragTarget.x === 0
                  ? pct(0)
                  : dragTarget.x + dragDims.w >= n
                    ? pct(dragTarget.x + dragDims.w)
                    : pct(dragTarget.x + dragDims.w / 2),
            }}
            className={cx(
              'pointer-events-none absolute z-10 whitespace-nowrap rounded-full border border-amber-400/50 bg-stone-950/90 px-2 py-0.5 font-mono text-xs font-semibold text-amber-300 shadow',
              dragTarget.y > 0 ? '-translate-y-full -mt-1' : 'mt-1',
              dragTarget.x === 0
                ? 'ml-1'
                : dragTarget.x + dragDims.w >= n
                  ? '-translate-x-full -ml-1'
                  : '-translate-x-1/2',
            )}
          >
            {moveDistanceFeet(dragPiece, dragTarget)} ft
          </span>
        </>
      )}
      {/* Area names (DM map only; players get them blank) sit above the pieces so art never hides them. */}
      {areas
        .filter((a) => a.name)
        .map((a) => (
          <span key={`label:${a.key}`} className="map-area-label" style={{ left: pct(a.x), top: pct(a.y) }}>
            {a.name}
          </span>
        ))}
      {templates.map((t) => {
        const pos = templatePos(t)
        const shapeLabel = templateShapeLabel(t.shape)
        return (
          <span
            key={`tpl-label:${t.id}`}
            style={{ left: pct(pos.x), top: pct(pos.y) }}
            className={cx(
              'pointer-events-none absolute z-[4] whitespace-nowrap rounded-full border border-orange-400/40 bg-stone-950/85 px-1.5 py-0.5 font-mono text-[0.65rem] font-semibold leading-tight text-orange-200 shadow',
              pos.y >= n - 0.6 ? '-translate-y-full -mt-2' : 'mt-2.5',
              pos.x <= 0.6 ? 'ml-1' : pos.x >= n - 0.6 ? '-translate-x-full -ml-1' : '-translate-x-1/2',
            )}
          >
            {t.size} ft {shapeLabel}
          </span>
        )
      })}
      {onTemplateMove &&
        templates.map((t) => {
          const pos = templatePos(t)
          const shapeLabel = templateShapeLabel(t.shape)
          const isDragging = tplDrag?.id === t.id
          return (
            <button
              key={`tpl-handle:${t.id}`}
              type="button"
              className={cx(
                'map-template-handle absolute z-10 -translate-x-1/2 -translate-y-1/2 touch-none rounded-full border-2 border-amber-400 bg-stone-950/85 p-0 shadow-md hover:bg-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300',
                isDragging ? 'cursor-grabbing ring-2 ring-amber-300/60' : 'cursor-grab',
              )}
              style={{ left: pct(pos.x), top: pct(pos.y), width: pct(0.45), height: pct(0.45) }}
              aria-label={`Move the ${t.size} ft ${shapeLabel} template`}
              aria-disabled={busy}
              title={`Move ${t.size} ft ${shapeLabel} (drag or arrow keys)`}
              onPointerDown={(e) => {
                if (busy) return
                e.preventDefault()
                e.currentTarget.focus()
                boardRef.current?.setPointerCapture?.(e.pointerId)
                setTplDrag({ id: t.id, x: t.x, y: t.y, moved: false })
              }}
              onKeyDown={(e) => {
                const step = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, -0.5], ArrowDown: [0, 0.5] }[e.key]
                if (!step || busy) return
                e.preventDefault()
                onTemplateMove(t.id, t.x + step[0], t.y + step[1])
              }}
            />
          )
        })}
    </div>
  )
}
