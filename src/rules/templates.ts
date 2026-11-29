// Spell area templates placed by the DM on a fight room's battle map.
// Pure functions that rebuild both dm.room and run.roomView without mutating
// state or writing undefined values (Firestore rejects undefined).
import templateData from '../data/spell-templates.json'
import type { RunState } from '../model/run'
import { hasRing } from './closingRing'
import { playerView, type Room, type SpellTemplate } from './rooms'

export interface TemplateShape {
  id: string
  label: string
  anchor: 'center' | 'origin'
}

export const TEMPLATE_SHAPES: TemplateShape[] = templateData.shapes as TemplateShape[]
export const TEMPLATE_SIZES: number[] = templateData.sizes
export const LINE_WIDTH_FEET: number = templateData.lineWidthFeet
export const ROTATION_STEP: number = templateData.rotationStep
export const MAX_TEMPLATES: number = templateData.maxPerRoom

function requireMapRoom(state: RunState): { dm: NonNullable<RunState['dm']>; room: Room; squares: number } {
  const dm = state.dm
  const room = dm?.room
  if (!dm || !room || !hasRing(room) || !room.map) {
    throw new Error("There's no battle map to place a template on.")
  }
  return { dm, room, squares: room.map.squares }
}

function withTemplates(state: RunState, dm: NonNullable<RunState['dm']>, room: Room, templates: SpellTemplate[]): RunState {
  const nextRoom: Room = { ...room, templates }
  return {
    ...state,
    run: { ...state.run, roomView: playerView(nextRoom) },
    dm: { ...dm, room: nextRoom },
  }
}

function nextTemplateId(existing: SpellTemplate[]): string {
  let max = 0
  for (const t of existing) {
    const match = /^tpl-(\d+)$/.exec(t.id)
    if (match) max = Math.max(max, Number(match[1]))
  }
  return `tpl-${max + 1}`
}

function snapToHalf(value: number, max: number): number {
  const clamped = Math.max(0, Math.min(max, value))
  return Math.round(clamped * 2) / 2 || 0
}

function updateTemplate(
  state: RunState,
  id: string,
  transform: (template: SpellTemplate, squares: number) => SpellTemplate,
): RunState {
  const { dm, room, squares } = requireMapRoom(state)
  const existing = room.templates ?? []
  const index = existing.findIndex((t) => t.id === id)
  if (index === -1) throw new Error('That template is gone.')
  const templates = existing.map((t, i) => (i === index ? transform(t, squares) : t))
  return withTemplates(state, dm, room, templates)
}

/** Add a spell area template at the centre of the battle map, pointing east (angle 0). */
export function addTemplate(state: RunState, shape: string, size: number): RunState {
  const { dm, room, squares } = requireMapRoom(state)
  if (!TEMPLATE_SHAPES.some((s) => s.id === shape)) throw new Error('Unknown template shape.')
  if (!TEMPLATE_SIZES.includes(size)) throw new Error('Unknown template size.')
  const existing = room.templates ?? []
  if (existing.length >= MAX_TEMPLATES) throw new Error('Too many templates in this room.')
  const center = squares / 2
  const template: SpellTemplate = {
    id: nextTemplateId(existing),
    shape,
    size,
    x: center,
    y: center,
    angle: 0,
  }
  return withTemplates(state, dm, room, [...existing, template])
}

/** Move a template to (x, y) in squares, clamped to 0..squares and rounded to the nearest 0.5 square. */
export function moveTemplate(state: RunState, id: string, x: number, y: number): RunState {
  return updateTemplate(state, id, (t, squares) => ({
    ...t,
    x: snapToHalf(x, squares),
    y: snapToHalf(y, squares),
  }))
}

/** Rotate a template by one ROTATION_STEP clockwise (1) or counter-clockwise (-1), normalized to 0..359. */
export function rotateTemplate(state: RunState, id: string, direction: 1 | -1): RunState {
  return updateTemplate(state, id, (t) => ({
    ...t,
    angle: (((t.angle + direction * ROTATION_STEP) % 360) + 360) % 360,
  }))
}

/** Remove one template by id from the current room. */
export function removeTemplate(state: RunState, id: string): RunState {
  const { dm, room } = requireMapRoom(state)
  const existing = room.templates ?? []
  if (!existing.some((t) => t.id === id)) throw new Error('That template is gone.')
  return withTemplates(state, dm, room, existing.filter((t) => t.id !== id))
}

/** Remove all spell area templates from the current room. */
export function clearTemplates(state: RunState): RunState {
  const { dm, room } = requireMapRoom(state)
  return withTemplates(state, dm, room, [])
}
