// Rides separate scene pieces (props, trick tiles, trick results) on their column's animated height during shifts.
import type * as THREE from 'three'

/** A scene object bound to a stone column cell index for vertical ride offsets. */
export interface ColumnRideItem {
  object: THREE.Object3D
  cellIdx: number
}

interface TrackedItem {
  object: THREE.Object3D
  cellIdx: number
  baseY: number
}

/** Tracks base Y positions per source and applies column height offsets during animated shifts. */
export class ColumnRide {
  private readonly sources = new Map<string, TrackedItem[]>()

  /** Replace tracked items for `source` and snapshot each object's current `position.y` as its base. */
  track(source: string, items: readonly ColumnRideItem[]): void {
    if (items.length === 0) {
      this.sources.delete(source)
      return
    }
    const tracked: TrackedItem[] = items.map((item) => ({
      object: item.object,
      cellIdx: item.cellIdx,
      baseY: item.object.position.y,
    }))
    this.sources.set(source, tracked)
  }

  /** Apply `baseY + offsetAt(cellIdx)` to every tracked object with `cellIdx >= 0`. */
  apply(offsetAt: (cellIdx: number) => number): void {
    for (const list of this.sources.values()) {
      for (const entry of list) {
        if (entry.cellIdx < 0) continue
        entry.object.position.y = entry.baseY + offsetAt(entry.cellIdx)
      }
    }
  }

  /** Restore every tracked object to its recorded base `position.y`. */
  reset(): void {
    for (const list of this.sources.values()) {
      for (const entry of list) {
        if (entry.cellIdx < 0) continue
        entry.object.position.y = entry.baseY
      }
    }
  }

  /** Forget tracked items for one `source`, or all sources when omitted, without moving objects. */
  clear(source?: string): void {
    if (source === undefined) {
      this.sources.clear()
      return
    }
    this.sources.delete(source)
  }
}
