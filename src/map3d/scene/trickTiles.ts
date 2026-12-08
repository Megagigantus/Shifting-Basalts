// Room trick pieces on the 3D battle map: pure deterministic spec builder
// (trickTileSpecs) and flat octagonal icon tiles + rims lying on the stone (TrickTiles).
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import type { BoardPiece } from '../../screens/BattleBoard'
import type { Plan } from '../plan/layout'
import { surfaceHeightAt } from './templates'

export type RgbColor = [number, number, number]

export interface TrickTilesConfig {
  size: number
  lift: number
  rimColor: RgbColor
  rimOpacity: number
  rimWidth: number
  ghostOpacity: number
  sprungTint: RgbColor
  sprungRimColor: RgbColor
  sprungRimOpacity: number
}

export const TRICK_TILES = map3dData.trickTiles as unknown as TrickTilesConfig

export type TrickTileState = 'revealed' | 'ghost' | 'sprung'

export interface TrickTileSpec {
  key: string
  id: string
  art: string | null
  centre: [number, number, number]
  footprint: [number, number]
  state: TrickTileState
}

export interface TrickTilesOptions {
  onLoad?: () => void
}

const TILE_RENDER_ORDER = 5
const GHOST_RENDER_ORDER = 10
const OCTAGON_SEGMENTS = 8
const ALPHA_TEST = 0.4
const TRANSPARENT_ALPHA_TEST = 0.02

function srgbColor(rgb: RgbColor): THREE.Color {
  return new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace)
}

/**
 * Pure deterministic layout for room trick icon tiles on the 3D battle map.
 * With `dm: false`, hidden pieces are dropped. A hidden trick on the DM board
 * is always `'ghost'` even if a stale sprung count exists.
 */
export function trickTileSpecs(
  pieces: readonly BoardPiece[],
  plan: Pick<Plan, 'n' | 'sq' | 'stairRise'>,
  opts: { dm: boolean; sprung: readonly { id: string; count: number }[] },
): TrickTileSpec[] {
  const sprungIds = new Set<string>()
  for (const entry of opts.sprung) {
    if (entry.count > 0) sprungIds.add(entry.id)
  }

  const half = plan.n * 0.5
  const specs: TrickTileSpec[] = []

  for (const piece of pieces) {
    if (piece.kind !== 'trick') continue
    if (!opts.dm && piece.hidden) continue

    const w = piece.w ?? piece.size
    const h = piece.h ?? piece.size
    if (!(w > 0 && h > 0)) continue

    const id = piece.key.startsWith('trick:') ? piece.key.slice('trick:'.length) : piece.key
    const sx = piece.x + w * 0.5
    const sy = piece.y + h * 0.5
    const wy = surfaceHeightAt(plan, sx, sy) + TRICK_TILES.lift
    const state: TrickTileState =
      opts.dm && piece.hidden ? 'ghost' : sprungIds.has(id) ? 'sprung' : 'revealed'

    specs.push({
      key: piece.key,
      id,
      art: piece.art ?? null,
      centre: [sx - half, wy, sy - half],
      footprint: [w, h],
      state,
    })
  }

  return specs
}

/** Three.js flat trick icon tiles and octagonal rims lying on the stone tops. */
export class TrickTiles {
  readonly group = new THREE.Group()
  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly materials: THREE.Material[] = []
  private readonly textures = new Map<string, THREE.Texture>()
  private disposed = false

  constructor(specs: readonly TrickTileSpec[], opts?: TrickTilesOptions) {
    if (specs.length === 0) return

    // TextureLoader uses HTML Image elements via document; guard for non-DOM test environments.
    const loader = typeof document !== 'undefined' ? new THREE.TextureLoader() : null

    const getTexture = (url: string): THREE.Texture => {
      const existing = this.textures.get(url)
      if (existing) return existing

      const tex = loader
        ? loader.load(url, () => {
            if (this.disposed) return
            opts?.onLoad?.()
          })
        : new THREE.Texture()
      tex.colorSpace = THREE.SRGBColorSpace
      tex.generateMipmaps = true
      this.textures.set(url, tex)
      return tex
    }

    let tileGeom: THREE.BufferGeometry | null = null
    let rimGeom: THREE.RingGeometry | null = null
    const tileMats = new Map<string, THREE.MeshBasicMaterial>()
    const rimMats = new Map<TrickTileState, THREE.MeshBasicMaterial>()

    const getTileGeom = (): THREE.BufferGeometry => {
      if (!tileGeom) {
        // The trick icons have solid dark corners, so cut the tile to the icon's octagon
        // (flat sides on the axes, flat-to-flat = 1) and map the square image onto it.
        tileGeom = new THREE.CircleGeometry(0.5 / Math.cos(Math.PI / OCTAGON_SEGMENTS), OCTAGON_SEGMENTS, Math.PI / OCTAGON_SEGMENTS)
        const pos = tileGeom.getAttribute('position')
        const uv = tileGeom.getAttribute('uv')
        for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) + 0.5, pos.getY(i) + 0.5)
        uv.needsUpdate = true
        tileGeom.rotateX(-Math.PI * 0.5)
        this.geometries.push(tileGeom)
      }
      return tileGeom
    }

    const getRimGeom = (): THREE.RingGeometry => {
      if (!rimGeom) {
        // An octagon inscribed in a square of side `size` has flat-side apothem `size * 0.5`,
        // so its circumradius is `(size * 0.5) / cos(pi / 8)`, rotated by `pi / 8` to align flat sides.
        const inner = (TRICK_TILES.size * 0.5) / Math.cos(Math.PI / OCTAGON_SEGMENTS)
        const outer = inner + TRICK_TILES.rimWidth
        rimGeom = new THREE.RingGeometry(inner, outer, OCTAGON_SEGMENTS)
        rimGeom.rotateZ(Math.PI / OCTAGON_SEGMENTS)
        rimGeom.rotateX(-Math.PI * 0.5)
        this.geometries.push(rimGeom)
      }
      return rimGeom
    }

    const getTileMat = (art: string, state: TrickTileState): THREE.MeshBasicMaterial => {
      const matKey = `${art}\0${state}`
      const existing = tileMats.get(matKey)
      if (existing) return existing

      const tex = getTexture(art)
      const isGhost = state === 'ghost'
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        color: state === 'sprung' ? srgbColor(TRICK_TILES.sprungTint) : new THREE.Color(1, 1, 1),
        transparent: isGhost,
        opacity: isGhost ? TRICK_TILES.ghostOpacity : 1,
        alphaTest: isGhost ? TRANSPARENT_ALPHA_TEST : ALPHA_TEST,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      })
      tileMats.set(matKey, mat)
      this.materials.push(mat)
      return mat
    }

    const getRimMat = (state: TrickTileState): THREE.MeshBasicMaterial => {
      const existing = rimMats.get(state)
      if (existing) return existing

      const color =
        state === 'sprung' ? srgbColor(TRICK_TILES.sprungRimColor) : srgbColor(TRICK_TILES.rimColor)
      const opacity =
        state === 'ghost'
          ? TRICK_TILES.ghostOpacity
          : state === 'sprung'
            ? TRICK_TILES.sprungRimOpacity
            : TRICK_TILES.rimOpacity

      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      })
      rimMats.set(state, mat)
      this.materials.push(mat)
      return mat
    }

    for (const spec of specs) {
      const renderOrder = spec.state === 'ghost' ? GHOST_RENDER_ORDER : TILE_RENDER_ORDER

      if (spec.art !== null) {
        const tile = new THREE.Mesh(getTileGeom(), getTileMat(spec.art, spec.state))
        tile.name = 'trick-tile'
        tile.position.set(spec.centre[0], spec.centre[1], spec.centre[2])
        tile.scale.set(TRICK_TILES.size * spec.footprint[0], 1, TRICK_TILES.size * spec.footprint[1])
        tile.castShadow = false
        tile.receiveShadow = false
        tile.renderOrder = renderOrder
        tile.userData.noGBuffer = true
        this.group.add(tile)
      }

      const rim = new THREE.Mesh(getRimGeom(), getRimMat(spec.state))
      rim.name = 'trick-rim'
      rim.position.set(spec.centre[0], spec.centre[1], spec.centre[2])
      rim.scale.set(spec.footprint[0], 1, spec.footprint[1])
      rim.castShadow = false
      rim.receiveShadow = false
      rim.renderOrder = renderOrder
      rim.userData.noGBuffer = true
      this.group.add(rim)
    }
  }

  /** Free all trick tile geometries, materials, and shared textures. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.group.clear()
    for (const g of this.geometries) g.dispose()
    for (const m of this.materials) m.dispose()
    for (const t of this.textures.values()) t.dispose()
    this.geometries.length = 0
    this.materials.length = 0
    this.textures.clear()
  }
}
