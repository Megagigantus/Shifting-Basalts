// Rides separate scene pieces (props, trick tiles, trick results) on their column's animated height during shifts,
// and injects vertex-shader column riding into merged overlay materials (zones, spell templates).
import * as THREE from 'three'
import { CELL_TEX_WIDTH } from './field'

const fallbackRideTexture = new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType)
fallbackRideTexture.magFilter = THREE.NearestFilter
fallbackRideTexture.minFilter = THREE.NearestFilter
fallbackRideTexture.needsUpdate = true

/** Shared uniforms driving GPU vertex-shader column riding for merged overlay meshes. */
export const COLUMN_RIDE_UNIFORMS: {
  uRideCells: THREE.IUniform<THREE.DataTexture>
  uRideOn: THREE.IUniform<number>
} = {
  uRideCells: { value: fallbackRideTexture },
  uRideOn: { value: 0 },
}

const RIDE_VERT_HEAD = /* glsl */ `
attribute float aRideCell;
attribute float aRideBase;
uniform highp sampler2D uRideCells;
uniform float uRideOn;
`

const RIDE_VERT_BODY = /* glsl */ `
if (uRideOn > 0.5 && aRideCell > 0.5) {
  int ci = int(aRideCell - 0.5);
  transformed.y += texelFetch(uRideCells, ivec2(ci % ${CELL_TEX_WIDTH}, ci / ${CELL_TEX_WIDTH}), 0).x - aRideBase;
}
`

const appliedMaterials = new WeakSet<THREE.Material>()

/**
 * Patch a material's vertex shader (chaining any existing `onBeforeCompile` and `customProgramCacheKey`)
 * so geometries with `aRideCell` and `aRideBase` attributes follow animated column heights when `uRideOn > 0.5`.
 */
export function applyColumnRideShader(material: THREE.Material): void {
  if (appliedMaterials.has(material)) return
  appliedMaterials.add(material)

  const prevCacheKey = material.customProgramCacheKey
  const prevCompile = material.onBeforeCompile

  material.customProgramCacheKey = () => {
    const base = prevCacheKey ? prevCacheKey.call(material) : ''
    return base ? `${base}|column-ride` : 'column-ride'
  }

  material.onBeforeCompile = (shader, renderer) => {
    prevCompile?.call(material, shader, renderer)
    shader.uniforms.uRideCells = COLUMN_RIDE_UNIFORMS.uRideCells
    shader.uniforms.uRideOn = COLUMN_RIDE_UNIFORMS.uRideOn
    shader.vertexShader =
      RIDE_VERT_HEAD +
      shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${RIDE_VERT_BODY}`)
  }
}

/** Attach per-vertex `aRideCell` (`cell.i + 1`, or 0 for none) and `aRideBase` attributes to `geom`. */
export function addColumnRideAttributes(
  geom: THREE.BufferGeometry,
  cellIds: Float32Array,
  bases: Float32Array,
): void {
  geom.setAttribute('aRideCell', new THREE.BufferAttribute(cellIds, 1))
  geom.setAttribute('aRideBase', new THREE.BufferAttribute(bases, 1))
}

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
