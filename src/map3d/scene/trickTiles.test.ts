import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import map3dData from '../../data/map-3d.json'
import type { BoardPiece } from '../../screens/BattleBoard'
import type { Plan, Sq } from '../plan/layout'
import { TRICK_TILES, TrickTiles, trickTileSpecs } from './trickTiles'
import trickTilesText from './trickTiles.ts?raw'

const cfg = map3dData.trickTiles

function makeFlatPlan(n: number): Plan {
  const sq: Sq[] = Array.from({ length: n * n }, () => ({ kind: 'floor', h: 0, top: 0, arch: false }))
  return {
    n,
    sq,
    doors: [],
    entry: [],
    entrySide: 'south',
    routes: {},
    unreachable: [],
    carved: 0,
    hanging: [],
  }
}

function trickPiece(overrides: Partial<BoardPiece> = {}): BoardPiece {
  return {
    key: 'trick:static-vent',
    kind: 'trick',
    x: 2,
    y: 3,
    size: 1,
    art: '/art/tricks/static-vent.webp',
    label: 'Static Vent (trick)',
    fallback: 'St',
    hidden: false,
    movable: false,
    ...overrides,
  }
}

describe('trickTileSpecs', () => {
  it('builds one revealed spec at the right world centre for a revealed trick piece', () => {
    const plan = makeFlatPlan(10)
    const specs = trickTileSpecs([trickPiece()], plan, { dm: false, sprung: [] })

    expect(specs).toHaveLength(1)
    expect(specs[0]).toEqual({
      key: 'trick:static-vent',
      id: 'static-vent',
      art: '/art/tricks/static-vent.webp',
      centre: [2 - 5 + 0.5, cfg.lift, 3 - 5 + 0.5],
      footprint: [1, 1],
      state: 'revealed',
    })
  })

  it('drops hidden tricks when dm is false and marks them ghost when dm is true', () => {
    const plan = makeFlatPlan(10)
    const hidden = trickPiece({ hidden: true })

    expect(trickTileSpecs([hidden], plan, { dm: false, sprung: [] })).toEqual([])

    const dmSpecs = trickTileSpecs([hidden], plan, {
      dm: true,
      // Stale count must still resolve to ghost while hidden on the DM board.
      sprung: [{ id: 'static-vent', count: 2 }],
    })
    expect(dmSpecs).toHaveLength(1)
    expect(dmSpecs[0].state).toBe('ghost')
  })

  it('marks revealed tricks with sprung count > 0 as sprung, and count === 0 as revealed', () => {
    const plan = makeFlatPlan(10)
    const piece = trickPiece()

    const sprungSpecs = trickTileSpecs([piece], plan, {
      dm: false,
      sprung: [{ id: 'static-vent', count: 1 }],
    })
    expect(sprungSpecs[0].state).toBe('sprung')

    const zeroSpecs = trickTileSpecs([piece], plan, {
      dm: false,
      sprung: [{ id: 'static-vent', count: 0 }],
    })
    expect(zeroSpecs[0].state).toBe('revealed')
  })

  it('ignores non-trick pieces and preserves input order', () => {
    const plan = makeFlatPlan(10)
    const pieces: BoardPiece[] = [
      trickPiece({ key: 'pc:a', kind: 'player', x: 1, y: 1 }),
      trickPiece({ key: 'trick:snap-pillar', x: 1, y: 2 }),
      trickPiece({ key: 'enemy:0:0', kind: 'enemy', x: 4, y: 4 }),
      trickPiece({ key: 'trick:shatter-step', x: 5, y: 6 }),
    ]

    const specs = trickTileSpecs(pieces, plan, { dm: false, sprung: [] })
    expect(specs.map((s) => s.id)).toEqual(['snap-pillar', 'shatter-step'])
  })

  it('computes footprint [2, 1] and a world centre between its squares for a 2x1 piece', () => {
    const plan = makeFlatPlan(10)
    const wide = trickPiece({ x: 3, y: 4, w: 2, h: 1 })
    const specs = trickTileSpecs([wide], plan, { dm: false, sprung: [] })

    expect(specs).toHaveLength(1)
    expect(specs[0].footprint).toEqual([2, 1])
    expect(specs[0].centre[0]).toBeCloseTo(3 + 1 - 5, 6)
    expect(specs[0].centre[1]).toBeCloseTo(cfg.lift, 6)
    expect(specs[0].centre[2]).toBeCloseTo(4 + 0.5 - 5, 6)
  })

  it('never uses Math.random', () => {
    expect(trickTilesText).not.toMatch(/\bMath\.random\b/)
  })
})

describe('TrickTiles', () => {
  it('builds without a DOM, sets ghost opacity and render orders, shares textures, and disposes cleanly', () => {
    const plan = makeFlatPlan(10)
    const pieces: BoardPiece[] = [
      trickPiece({ key: 'trick:static-vent', x: 1, y: 1, hidden: false }),
      trickPiece({ key: 'trick:snap-pillar', x: 2, y: 1, hidden: true, art: '/art/tricks/snap-pillar.webp' }),
      trickPiece({ key: 'trick:shatter-step', x: 3, y: 1, hidden: false, art: '/art/tricks/static-vent.webp' }),
      trickPiece({ key: 'trick:no-art', x: 4, y: 1, hidden: false, art: null }),
    ]

    const specs = trickTileSpecs(pieces, plan, {
      dm: true,
      sprung: [{ id: 'shatter-step', count: 1 }],
    })
    expect(specs.map((s) => s.state)).toEqual(['revealed', 'ghost', 'sprung', 'revealed'])

    const tiles = new TrickTiles(specs, {})
    const meshes = tiles.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh)
    // 3 textured tiles (no-art skipped) + 4 octagon rims = 7 meshes
    expect(meshes).toHaveLength(7)

    for (const mesh of meshes) {
      expect(mesh.userData.noGBuffer).toBe(true)
      const mat = mesh.material as THREE.MeshBasicMaterial
      expect(mat.toneMapped).toBe(false)
      if (mat.transparent) {
        expect(mat.depthWrite).toBe(false)
      }
    }

    const ghostMeshes = meshes.filter((m) => m.renderOrder === 10)
    expect(ghostMeshes).toHaveLength(2)
    for (const m of ghostMeshes) {
      const mat = m.material as THREE.MeshBasicMaterial
      expect(mat.transparent).toBe(true)
      expect(mat.opacity).toBeCloseTo(TRICK_TILES.ghostOpacity, 6)
      expect(mat.depthWrite).toBe(false)
    }

    const normalMeshes = meshes.filter((m) => m.renderOrder === 5)
    expect(normalMeshes).toHaveLength(5)

    // Rims are 8-segment octagon rings.
    const rims = meshes.filter((m) => m.geometry instanceof THREE.RingGeometry)
    expect(rims).toHaveLength(4)
    for (const rim of rims) {
      expect((rim.geometry as THREE.RingGeometry).parameters.thetaSegments).toBe(8)
    }

    // Two specs sharing the same art URL share one Texture instance.
    const tileMeshes = meshes.filter((m) => m.geometry instanceof THREE.PlaneGeometry)
    expect(tileMeshes).toHaveLength(3)
    const revealedStaticTex = (tileMeshes[0].material as THREE.MeshBasicMaterial).map
    const sprungSharedTex = (tileMeshes[2].material as THREE.MeshBasicMaterial).map
    expect(revealedStaticTex).toBe(sprungSharedTex)
    expect(revealedStaticTex?.colorSpace).toBe(THREE.SRGBColorSpace)

    // Sprung tile tint & rim colour/opacity match config.
    const sprungTileMat = tileMeshes[2].material as THREE.MeshBasicMaterial
    const expectedTint = new THREE.Color().setRGB(...TRICK_TILES.sprungTint, THREE.SRGBColorSpace)
    expect(sprungTileMat.color.r).toBeCloseTo(expectedTint.r, 6)
    expect(sprungTileMat.color.g).toBeCloseTo(expectedTint.g, 6)
    expect(sprungTileMat.color.b).toBeCloseTo(expectedTint.b, 6)

    expect(() => tiles.dispose()).not.toThrow()
    expect(() => tiles.dispose()).not.toThrow()
    expect(tiles.group.children).toHaveLength(0)

    const empty = new TrickTiles([], {})
    expect(empty.group.children).toHaveLength(0)
    expect(() => empty.dispose()).not.toThrow()
  })
})
