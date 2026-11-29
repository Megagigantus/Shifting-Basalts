// DM-controlled presentation state for the Table display (TV). Always
// returns a complete TableStage with every key (and no undefined values),
// since Firestore set(..., { merge: true }) keeps omitted nested keys.
import type { Run, RunState, TableArt, TableStage } from '../model/run'

export const DEFAULT_STAGE: TableStage = {
  curtain: false,
  layout: 'balanced',
  labels: true,
  art: null,
  noTv: false,
}

function validArt(art: TableArt | null | undefined): TableArt | null {
  if (!art || typeof art.src !== 'string' || !art.src.trim()) return null
  return {
    src: art.src,
    title: typeof art.title === 'string' && art.title.trim() ? art.title.trim() : 'Untitled',
    subtitle: typeof art.subtitle === 'string' && art.subtitle.trim() ? art.subtitle.trim() : null,
  }
}

/** Returns a complete TableStage for a run, filling missing or invalid fields from DEFAULT_STAGE. */
export function stageOf(run: Run): TableStage {
  const s = run.tableStage
  if (!s) return { ...DEFAULT_STAGE }
  return {
    curtain: typeof s.curtain === 'boolean' ? s.curtain : DEFAULT_STAGE.curtain,
    layout: s.layout === 'balanced' || s.layout === 'map' ? s.layout : DEFAULT_STAGE.layout,
    labels: typeof s.labels === 'boolean' ? s.labels : DEFAULT_STAGE.labels,
    art: validArt(s.art),
    noTv: typeof s.noTv === 'boolean' ? s.noTv : DEFAULT_STAGE.noTv,
  }
}

function withStage(state: RunState, patch: Partial<TableStage>): RunState {
  const tableStage: TableStage = {
    ...stageOf(state.run),
    ...patch,
  }
  return {
    ...state,
    run: {
      ...state.run,
      tableStage,
    },
  }
}

/** Shows or hides the Table display curtain. */
export function setCurtain(state: RunState, on: boolean): RunState {
  return withStage(state, { curtain: Boolean(on) })
}

/** Switches the Table display layout between "balanced" and "map". */
export function setTableLayout(state: RunState, layout: 'balanced' | 'map'): RunState {
  if (layout !== 'balanced' && layout !== 'map') {
    throw new Error('Unknown table layout.')
  }
  return withStage(state, { layout })
}

/** Pushes art to the Table display; throws when src is empty after trimming. */
export function showOnTable(
  state: RunState,
  art: { src: string; title: string; subtitle?: string | null },
): RunState {
  if (!art.src?.trim()) {
    throw new Error('Nothing to show.')
  }
  return withStage(state, {
    art: {
      src: art.src,
      title: art.title.trim() || 'Untitled',
      subtitle: art.subtitle?.trim() || null,
    },
  })
}

/** Clears pushed art from the Table display while keeping curtain and layout. */
export function clearTable(state: RunState): RunState {
  return withStage(state, { art: null })
}

/** Shows or hides grid coordinate labels on the TV map. */
export function setGridLabels(state: RunState, on: boolean): RunState {
  return withStage(state, { labels: Boolean(on) })
}

/** Switches "No TV tonight" on or off (plays TV-only cues and art on players' devices). */
export function setNoTv(state: RunState, on: boolean): RunState {
  return withStage(state, { noTv: Boolean(on) })
}
