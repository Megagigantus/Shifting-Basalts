import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import map3dData from '../../data/map-3d.json'
import { makePlan } from '../plan/layout'
import { reviewLook } from '../review/room'
import { propLayout, TerrainProps, type PropSpec } from './props'
import propsText from './props.ts?raw'

const ALL_FIVE_TERRAIN = [
  'broken-column-field',
  'collapsed-archway',
  'rotating-column-ring',
  'echoing-chamber',
  'hex-dais',
]

function makePropsRoom(
  seed: number,
  terrain: string[] = ALL_FIVE_TERRAIN,
  overrides: Partial<{ shape: string; elevation: number; objects: { art: string; x: number; y: number }[] }> = {},
) {
  const look = reviewLook({
    seed,
    floor: 1,
    shape: overrides.shape ?? 'hex-hall',
    size: 'large',
    elevation: overrides.elevation ?? 2,
    lighting: 'dim-seam-light',
    terrain,
    objects: overrides.objects,
  })
  return { look, plan: makePlan(look) }
}

function prismRotatedHalfExtents(spec: PropSpec): [number, number, number] {
  const m = new THREE.Matrix4().makeRotationFromEuler(
    new THREE.Euler(spec.rotation[0], spec.rotation[1], spec.rotation[2]),
  )
  const e = m.elements
  const r = spec.size[0] * 0.5
  const h = spec.size[1] * 0.5
  return [
    h * Math.abs(e[4]) + r * Math.hypot(e[0], e[8]),
    h * Math.abs(e[5]) + r * Math.hypot(e[1], e[9]),
    h * Math.abs(e[6]) + r * Math.hypot(e[2], e[10]),
  ]
}

function verticalHalfSize(spec: PropSpec): number {
  if (spec.shape === 'hexPrism' || spec.shape === 'octPrism' || spec.shape === 'cylinder') {
    return prismRotatedHalfExtents(spec)[1]
  }
  return spec.size[1] * 0.5
}

function horizontalHalfSizes(spec: PropSpec): [number, number] {
  if (spec.shape === 'hexPrism' || spec.shape === 'octPrism' || spec.shape === 'cylinder') {
    const [hx, , hz] = prismRotatedHalfExtents(spec)
    return [hx, hz]
  }
  if (spec.shape === 'box') {
    const cosY = Math.abs(Math.cos(spec.rotation[1]))
    const sinY = Math.abs(Math.sin(spec.rotation[1]))
    return [
      0.5 * (spec.size[0] * cosY + spec.size[2] * sinY),
      0.5 * (spec.size[0] * sinY + spec.size[2] * cosY),
    ]
  }
  return [spec.size[0] * 0.5, spec.size[2] * 0.5]
}

describe('propLayout', () => {
  it('is deterministic for the same plan, look, and seed', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const { look, plan } = makePropsRoom(seed)
      const a = propLayout(plan, look, look.seed)
      const b = propLayout(plan, look, look.seed)
      expect(a).toEqual(b)
      expect(a.length).toBeGreaterThan(0)
    }
  })

  it('keeps every piece inside its own square within ±0.5 of the square centre', () => {
    const shapes = ['hex-hall', 'column-forest', 'split-chamber']
    for (let i = 0; i < shapes.length; i++) {
      const { look, plan } = makePropsRoom(10 + i, ALL_FIVE_TERRAIN, { shape: shapes[i] })
      const specs = propLayout(plan, look, look.seed)
      const half = plan.n / 2

      expect(specs.length).toBeGreaterThan(0)
      for (const spec of specs) {
        const [gx, gy] = spec.square
        const cx = gx - half + 0.5
        const cz = gy - half + 0.5
        const [hx, hz] = horizontalHalfSizes(spec)

        expect(Math.abs(spec.centre[0] - cx) + hx).toBeLessThanOrEqual(0.5 + 1e-6)
        expect(Math.abs(spec.centre[2] - cz) + hz).toBeLessThanOrEqual(0.5 + 1e-6)
      }
    }
  })

  it('places every piece at or above its square floor height minus 0.01', () => {
    for (const elevation of [1, 2, 3]) {
      const { look, plan } = makePropsRoom(20 + elevation, ALL_FIVE_TERRAIN, { elevation })
      const specs = propLayout(plan, look, look.seed)
      expect(specs.length).toBeGreaterThan(0)

      for (const spec of specs) {
        const [gx, gy] = spec.square
        const sq = plan.sq[gy * plan.n + gx]
        const baseY = sq.h
        const bottomY = spec.centre[1] - verticalHalfSize(spec)
        expect(bottomY).toBeGreaterThanOrEqual(baseY - 0.01)
      }
    }
  })

  it('gives broken-column-field jagged-topped stumps, non-cross tilted drums, chunks, and clustered chips inside the square and under 0.35 above sq.h', () => {
    const cfg = map3dData.props['broken-column-field']
    for (let seed = 30; seed <= 36; seed++) {
      const { look, plan } = makePropsRoom(seed, ['broken-column-field', 'collapsed-archway'])
      const specs = propLayout(plan, look, look.seed)
      const lowParts = specs.filter(
        (s) =>
          s.id === 'broken-column-field' ||
          (s.id === 'collapsed-archway' && (s.part === 'fallen-stone' || s.part === 'lintel')),
      )
      expect(lowParts.length).toBeGreaterThan(0)

      for (const spec of lowParts) {
        const [gx, gy] = spec.square
        const sq = plan.sq[gy * plan.n + gx]
        const topY = spec.centre[1] + verticalHalfSize(spec)
        expect(topY - sq.h).toBeLessThan(0.35)
      }

      const half = plan.n / 2
      const fieldSquares = look.structure.filter((p) => p.kind === 'terrain' && p.id === 'broken-column-field')
      expect(fieldSquares.length).toBeGreaterThan(0)

      for (const sqPiece of fieldSquares) {
        const cx = sqPiece.x - half + 0.5
        const cz = sqPiece.y - half + 0.5
        const sqSpecs = specs.filter(
          (s) => s.id === 'broken-column-field' && s.square[0] === sqPiece.x && s.square[1] === sqPiece.y,
        )

        for (const spec of sqSpecs) {
          const [hx, hz] = horizontalHalfSizes(spec)
          expect(Math.abs(spec.centre[0] - cx) + hx).toBeLessThanOrEqual(0.5 + 1e-6)
          expect(Math.abs(spec.centre[2] - cz) + hz).toBeLessThanOrEqual(0.5 + 1e-6)
        }

        const stumps = sqSpecs.filter((s) => s.part === 'stump')
        const wedges = sqSpecs.filter((s) => s.part === 'stump-wedge')
        const drums = sqSpecs.filter((s) => s.part === 'drum')
        const drumEnds = sqSpecs.filter((s) => s.part === 'drum-end')
        const chunks = sqSpecs.filter((s) => s.part === 'chunk')
        const chips = sqSpecs.filter((s) => s.part === 'chip')

        expect(stumps.length).toBeGreaterThanOrEqual(cfg.stumps[0])
        expect(stumps.length).toBeLessThanOrEqual(cfg.stumps[1])
        for (const stump of stumps) {
          expect(stump.shape).toBe('hexPrism')
          expect(stump.material).toBe('basalt')
          expect(stump.color).toBeDefined()
          const nearWedges = wedges.filter(
            (w) => Math.hypot(w.centre[0] - stump.centre[0], w.centre[2] - stump.centre[2]) <= stump.size[0] * 0.75,
          )
          expect(nearWedges.length).toBeGreaterThanOrEqual(2)
          for (const wedge of nearWedges) {
            expect(wedge.shape).toBe('hexPrism')
            expect(wedge.material).toBe('basalt')
            const m = new THREE.Matrix4().makeRotationFromEuler(
              new THREE.Euler(wedge.rotation[0], wedge.rotation[1], wedge.rotation[2]),
            )
            const tiltDeg = (Math.acos(Math.min(1, Math.abs(m.elements[5]))) * 180) / Math.PI
            expect(tiltDeg).toBeGreaterThanOrEqual(15 - 1e-4)
            expect(tiltDeg).toBeLessThanOrEqual(35 + 1e-4)
          }
        }

        expect(drums.length).toBeGreaterThanOrEqual(3)
        expect(drums.length).toBeGreaterThanOrEqual(cfg.drums[0])
        expect(drums.length).toBeLessThanOrEqual(cfg.drums[1])
        for (let i = 0; i < drums.length; i++) {
          const drum = drums[i]
          expect(drum.shape).toBe('hexPrism')
          expect(drum.material).toBe('basalt')
          expect(drum.color).toBeDefined()
          const tiltDeg = (Math.abs(Math.abs(drum.rotation[2]) - Math.PI * 0.5) * 180) / Math.PI
          expect(tiltDeg).toBeLessThanOrEqual(8 + 1e-4)

          for (let j = i + 1; j < drums.length; j++) {
            const rawDiff = Math.abs(drum.rotation[1] - drums[j].rotation[1]) % (Math.PI * 2)
            const circDeg = (Math.min(rawDiff, Math.PI * 2 - rawDiff) * 180) / Math.PI
            const axialMod = Math.abs(drum.rotation[1] - drums[j].rotation[1]) % Math.PI
            const axialDeg = (Math.min(axialMod, Math.PI - axialMod) * 180) / Math.PI
            expect(circDeg).toBeGreaterThanOrEqual(25)
            expect(axialDeg).toBeGreaterThanOrEqual(25)
            expect(Math.abs(axialDeg - 90)).toBeGreaterThanOrEqual(10)
          }
        }

        expect(drumEnds.length).toBeGreaterThanOrEqual(1)
        for (const endPiece of drumEnds) {
          expect(endPiece.shape).toBe('hexPrism')
          expect(endPiece.material).toBe('basalt')
        }

        expect(chunks.length).toBeGreaterThanOrEqual(cfg.chunks[0])
        expect(chunks.length).toBeLessThanOrEqual(cfg.chunks[1])
        for (const chunk of chunks) {
          expect(chunk.shape).toBe('hexPrism')
          expect(chunk.material).toBe('basalt')
          expect(chunk.color).toBeUndefined()
        }

        expect(chips.length).toBeGreaterThanOrEqual(cfg.chips[0])
        expect(chips.length).toBeLessThanOrEqual(cfg.chips[1])
        for (const chip of chips) {
          expect(chip.shape).toBe('hexPrism')
          expect(chip.material).toBe('basalt')
          expect(chip.color).toBeUndefined()
        }
      }

      const fieldSpecs = specs.filter((s) => s.id === 'broken-column-field')
      const props = new TerrainProps(fieldSpecs)
      const tonedMaterials = new Set(
        fieldSpecs
          .map((s, idx) => (s.color ? (props.group.children[idx] as THREE.Mesh).material : null))
          .filter(Boolean),
      )
      expect(tonedMaterials.size).toBeGreaterThan(1)
      props.dispose()
    }
  })

  it('gives collapsed-archway stacked broken piers, 2 low lintel halves, and hexPrism rubble outside the passage clearance', () => {
    const [minStones, maxStones] = map3dData.props['collapsed-archway'].fallenStones
    for (const shape of ['hex-hall', 'split-chamber', 'switchback']) {
      for (let seed = 40; seed <= 43; seed++) {
        const { look, plan } = makePropsRoom(seed, ['collapsed-archway'], { shape })
        const specs = propLayout(plan, look, look.seed)
        const archSquares = look.structure.filter((p) => p.kind === 'terrain' && p.id === 'collapsed-archway')
        expect(archSquares.length).toBeGreaterThan(0)

        const half = plan.n / 2
        const alongX = plan.entrySide === 'south' || plan.entrySide === 'north'

        for (const sqPiece of archSquares) {
          const sq = plan.sq[sqPiece.y * plan.n + sqPiece.x]
          const sqSpecs = specs.filter(
            (s) => s.id === 'collapsed-archway' && s.square[0] === sqPiece.x && s.square[1] === sqPiece.y,
          )
          const piers = sqSpecs.filter((s) => s.part === 'pier')
          const drums = sqSpecs.filter((s) => s.part === 'pier-drum')
          const caps = sqSpecs.filter((s) => s.part === 'pier-cap')
          const lintels = sqSpecs.filter((s) => s.part === 'lintel')
          const stones = sqSpecs.filter((s) => s.part === 'fallen-stone')

          expect(piers).toHaveLength(2)
          expect(drums).toHaveLength(2)
          expect(caps).toHaveLength(2)
          expect(lintels).toHaveLength(2)
          expect(stones.length).toBeGreaterThanOrEqual(minStones)
          expect(stones.length).toBeLessThanOrEqual(maxStones)

          const cx = sqPiece.x - half + 0.5
          const cz = sqPiece.y - half + 0.5

          for (const lintel of lintels) {
            expect(lintel.shape).toBe('hexPrism')
            expect(lintel.material).toBe('basalt')
            const topY = lintel.centre[1] + verticalHalfSize(lintel)
            expect(topY - sq.h).toBeLessThan(0.3)
            const [hx, hz] = horizontalHalfSizes(lintel)
            if (alongX) expect(hz).toBeGreaterThan(hx)
            else expect(hx).toBeGreaterThan(hz)
          }

          for (const stone of stones) {
            expect(stone.shape).toBe('hexPrism')
            expect(stone.material).toBe('basalt')
            const acrossDist = alongX ? Math.abs(stone.centre[0] - cx) : Math.abs(stone.centre[2] - cz)
            expect(acrossDist).toBeGreaterThanOrEqual(0.2)
          }

          for (const piece of sqSpecs) {
            expect(piece.shape).toBe('hexPrism')
            const topRel = piece.centre[1] + verticalHalfSize(piece) - sq.h
            if (topRel > 0.05) {
              const [hx, hz] = horizontalHalfSizes(piece)
              const acrossDist = alongX ? Math.abs(piece.centre[0] - cx) : Math.abs(piece.centre[2] - cz)
              const halfAcross = alongX ? hx : hz
              expect(acrossDist - halfAcross).toBeGreaterThanOrEqual(0.21 - 1e-6)
            }
          }
        }
      }
    }
  })

  it('gives rotating-column-ring exactly count columns with cut tops, one gold groove ring, and two same-way gold curved arrows inside the square', () => {
    const { look, plan } = makePropsRoom(50, ['rotating-column-ring'])
    const specs = propLayout(plan, look, look.seed)
    const count = map3dData.props['rotating-column-ring'].count
    const squares = look.structure.filter((p) => p.kind === 'terrain' && p.id === 'rotating-column-ring')
    expect(squares.length).toBeGreaterThan(0)

    const half = plan.n / 2
    for (const sq of squares) {
      const cx = sq.x - half + 0.5
      const cz = sq.y - half + 0.5
      const sqSpecs = specs.filter((s) => s.square[0] === sq.x && s.square[1] === sq.y)
      const cols = sqSpecs.filter((s) => s.part === 'column' && s.shape === 'hexPrism')
      const tops = sqSpecs.filter((s) => s.part === 'column-top' && s.shape === 'disc' && s.material === 'stoneCut')
      const grooves = sqSpecs.filter((s) => s.part === 'groove' && s.shape === 'ring' && s.material === 'gold')
      const arrowArcs = sqSpecs.filter((s) => s.part === 'arrow-arc' && s.shape === 'tube' && s.material === 'gold')
      const arrowHeads = sqSpecs.filter((s) => s.part === 'arrow-head' && s.shape === 'tube' && s.material === 'gold')
      expect(cols).toHaveLength(count)
      expect(tops).toHaveLength(count)
      expect(grooves).toHaveLength(1)
      expect(arrowArcs).toHaveLength(2)
      expect(arrowHeads).toHaveLength(2)

      const windings: number[] = []
      for (let i = 0; i < arrowArcs.length; i++) {
        const arc = arrowArcs[i]
        const head = arrowHeads[i]
        expect(arc.glow ?? 0).toBeLessThanOrEqual(0.35)
        expect(head.glow ?? 0).toBeLessThanOrEqual(0.35)
        const pts = arc.points ?? []
        const headPts = head.points ?? []
        const r = arc.tubeRadius ?? 0
        expect(pts.length).toBeGreaterThanOrEqual(8)
        expect(headPts.length).toBeGreaterThanOrEqual(3)
        for (const [px, , pz] of [...pts, ...headPts]) {
          expect(Math.abs(px - cx) + r).toBeLessThanOrEqual(0.5 + 1e-6)
          expect(Math.abs(pz - cz) + r).toBeLessThanOrEqual(0.5 + 1e-6)
        }
        const p0 = pts[0]
        const p1 = pts[1]
        windings.push(Math.sign((p0[0] - cx) * (p1[2] - cz) - (p0[2] - cz) * (p1[0] - cx)))
        const tip = pts[pts.length - 1]
        const headTip = headPts[Math.floor(headPts.length / 2)]
        expect(Math.hypot(headTip[0] - tip[0], headTip[2] - tip[2])).toBeLessThan(1e-5)
      }
      expect(windings[0]).not.toBe(0)
      expect(windings[0]).toBe(windings[1])
    }
  })

  it('gives echoing-chamber exactly rings gold ring parts', () => {
    const { look, plan } = makePropsRoom(60, ['echoing-chamber'])
    const specs = propLayout(plan, look, look.seed)
    const rings = map3dData.props['echoing-chamber'].rings
    const squares = look.structure.filter((p) => p.kind === 'terrain' && p.id === 'echoing-chamber')
    expect(squares.length).toBeGreaterThan(0)

    for (const sq of squares) {
      const sqSpecs = specs.filter((s) => s.square[0] === sq.x && s.square[1] === sq.y)
      expect(sqSpecs).toHaveLength(rings)
      for (const s of sqSpecs) {
        expect(s.shape).toBe('ring')
        expect(s.material).toBe('gold')
        expect(s.innerRadius).toBeGreaterThan(0)
      }
    }
  })

  it('produces no specs for terrain ids without a props entry or for object pieces', () => {
    const { look, plan } = makePropsRoom(70, ['low-columns', 'fissure', 'polished-floor'], {
      objects: [{ art: 'darkness', x: 3, y: 3 }],
    })
    expect(look.structure.length).toBeGreaterThan(0)
    expect(propLayout(plan, look, look.seed)).toEqual([])
  })

  it('returns [] for a look with no terrain', () => {
    const { look, plan } = makePropsRoom(80, [])
    expect(propLayout(plan, { structure: [] }, look.seed)).toEqual([])
    expect(propLayout(plan, look, look.seed)).toEqual([])
  })

  it('never uses Math.random', () => {
    expect(propsText).not.toMatch(/\bMath\.random\b/)
  })
})

describe('TerrainProps', () => {
  it('builds basalt and gold meshes with proper shadow, G-buffer, and emissive settings and disposes cleanly', () => {
    const { look, plan } = makePropsRoom(90, ALL_FIVE_TERRAIN)
    const specs = propLayout(plan, look, look.seed)
    expect(specs.length).toBeGreaterThan(0)

    const props = new TerrainProps(specs)
    expect(props.group.children).toHaveLength(specs.length)

    for (let i = 0; i < specs.length; i++) {
      const spec = specs[i]
      const mesh = props.group.children[i] as THREE.Mesh
      expect(mesh).toBeInstanceOf(THREE.Mesh)
      const mat = mesh.material as THREE.MeshStandardMaterial
      const isFlat = (spec.shape === 'ring' && spec.size[1] <= 0) || spec.shape === 'disc'

      if (isFlat) {
        expect(mesh.userData.noGBuffer).toBe(true)
        expect(mat.polygonOffset).toBe(true)
      } else {
        expect(mesh.userData.noGBuffer).not.toBe(true)
        expect(mesh.castShadow).toBe(true)
        expect(mesh.receiveShadow).toBe(true)
      }

      if (spec.material === 'gold') {
        expect(mat.blending).toBe(THREE.NormalBlending)
        expect(mat.emissive.r).toBeLessThan(0.6)
        expect(mat.emissive.g).toBeLessThan(0.6)
        expect(mat.emissive.b).toBeLessThan(0.6)
      }
    }

    props.dispose()
    expect(props.group.children).toHaveLength(0)
  })
})

describe('TerrainProps flavor animations and material cloning', () => {
  it('returns false when no animated props are present and true when animated flavor specs are present', () => {
    const { look, plan } = makePropsRoom(280, ['broken-column-field', 'echoing-chamber', 'transit-rune-pair'])
    const staticSpecs = propLayout(plan, look, look.seed)
    const staticProps = new TerrainProps(staticSpecs)
    expect(staticProps.update(0)).toBe(false)
    expect(staticProps.update(1.25)).toBe(false)
    staticProps.dispose()

    const runeSpec: PropSpec = {
      id: 'breathing-runes',
      part: 'rune-breath',
      shape: 'box',
      centre: [0, 0.1, 0],
      size: [0.1, 0.01, 0.02],
      rotation: [0, 0, 0],
      material: 'rune',
      square: [1, 1],
      glow: 0.55,
    }
    const runeProps = new TerrainProps([runeSpec])
    expect(runeProps.update(0)).toBe(true)
    runeProps.dispose()

    const striderSpec: PropSpec = {
      id: 'flickering-strider',
      part: 'strider-body',
      shape: 'ellipsoid',
      centre: [0, 0.3, 0],
      size: [0.13, 0.19, 0.08],
      rotation: [0, 0, 0],
      material: 'stride',
      square: [1, 1],
      opacity: 0.36,
      glow: 0.45,
      facing: [0, 0, 1],
    }
    const striderProps = new TerrainProps([striderSpec])
    expect(striderProps.update(0)).toBe(true)
    striderProps.dispose()
  })

  it('clones animated materials so shared terrain materials stay unchanged and disposes clones cleanly', () => {
    const { look, plan } = makePropsRoom(281, ['pool-of-raw-stride-energy', 'transit-rune-pair'])
    const terrainSpecs = propLayout(plan, look, look.seed)
    const poolSpecIdx = terrainSpecs.findIndex((s) => s.id === 'pool-of-raw-stride-energy' && s.shape === 'disc')
    const transitRuneSpecIdx = terrainSpecs.findIndex((s) => s.id === 'transit-rune-pair' && s.shape === 'ring')
    expect(poolSpecIdx).toBeGreaterThanOrEqual(0)
    expect(transitRuneSpecIdx).toBeGreaterThanOrEqual(0)

    const striderSpec: PropSpec = {
      id: 'flickering-strider',
      part: 'strider-body',
      shape: 'ellipsoid',
      centre: [0, 0.3, 0],
      size: [0.13, 0.19, 0.08],
      rotation: [0, 0, 0],
      material: 'stride',
      square: [1, 1],
      opacity: 0.36,
      glow: 0.45,
      facing: [0, 0, 1],
    }
    const breathingRuneSpec: PropSpec = {
      id: 'breathing-runes',
      part: 'rune-breath',
      shape: 'box',
      centre: [0, 0.1, 0],
      size: [0.12, 0.005, 0.015],
      rotation: [0, 0, 0],
      material: 'rune',
      square: [1, 2],
      glow: terrainSpecs[transitRuneSpecIdx].glow,
    }
    const beaconLensSpec: PropSpec = {
      id: 'survey-beacon',
      part: 'beacon-lens',
      shape: 'cylinder',
      centre: [0, 0.2, 0],
      size: [0.1, 0.02, 0.1],
      rotation: [0, 0, 0],
      material: 'beaconLens',
      square: [1, 3],
      glow: 1.2,
    }

    const combined = [...terrainSpecs, striderSpec, breathingRuneSpec, beaconLensSpec]
    const props = new TerrainProps(combined)

    const poolMesh = props.group.children[poolSpecIdx] as THREE.Mesh
    const poolMat = poolMesh.material as THREE.ShaderMaterial
    const transitRuneMesh = props.group.children[transitRuneSpecIdx] as THREE.Mesh
    const transitRuneMat = transitRuneMesh.material as THREE.MeshStandardMaterial
    const transitEmissiveBefore = transitRuneMat.emissive.clone()

    const striderMesh = props.group.children[terrainSpecs.length] as THREE.Mesh
    const striderMat = striderMesh.material as THREE.MeshStandardMaterial
    const breathMesh = props.group.children[terrainSpecs.length + 1] as THREE.Mesh
    const breathMat = breathMesh.material as THREE.MeshStandardMaterial
    const beaconMesh = props.group.children[terrainSpecs.length + 2] as THREE.Mesh
    const beaconMat = beaconMesh.material as THREE.MeshStandardMaterial

    expect(striderMat).not.toBe(poolMat)
    expect(breathMat).not.toBe(transitRuneMat)

    const striderDispose = vi.spyOn(striderMat, 'dispose')
    const breathDispose = vi.spyOn(breathMat, 'dispose')
    const beaconDispose = vi.spyOn(beaconMat, 'dispose')

    const striderPeriod = map3dData.flavorProps['flickering-strider'].animPeriod
    props.update(striderPeriod * 0.78)
    expect(striderMat.opacity).toBeCloseTo(0, 5)
    expect(poolMat.opacity).toBe(1)
    expect(transitRuneMat.emissive.r).toBeCloseTo(transitEmissiveBefore.r, 6)
    expect(transitRuneMat.emissive.g).toBeCloseTo(transitEmissiveBefore.g, 6)
    expect(transitRuneMat.emissive.b).toBeCloseTo(transitEmissiveBefore.b, 6)

    props.dispose()
    expect(striderDispose).toHaveBeenCalledTimes(1)
    expect(breathDispose).toHaveBeenCalledTimes(1)
    expect(beaconDispose).toHaveBeenCalledTimes(1)
  })
})

const THREE_NEW_TERRAIN = ['shrine-to-thils', 'strider-remains', 'hanging-cables']

function boxRotatedHalfExtents(spec: PropSpec): [number, number, number] {
  const m = new THREE.Matrix4().makeRotationFromEuler(
    new THREE.Euler(spec.rotation[0], spec.rotation[1], spec.rotation[2]),
  )
  const e = m.elements
  const hx = spec.size[0] * 0.5
  const hy = spec.size[1] * 0.5
  const hz = spec.size[2] * 0.5
  return [
    Math.abs(e[0]) * hx + Math.abs(e[4]) * hy + Math.abs(e[8]) * hz,
    Math.abs(e[1]) * hx + Math.abs(e[5]) * hy + Math.abs(e[9]) * hz,
    Math.abs(e[2]) * hx + Math.abs(e[6]) * hy + Math.abs(e[10]) * hz,
  ]
}

function ellipsoidRotatedHalfExtents(spec: PropSpec): [number, number, number] {
  const m = new THREE.Matrix4().makeRotationFromEuler(
    new THREE.Euler(spec.rotation[0], spec.rotation[1], spec.rotation[2]),
  )
  const e = m.elements
  const hx = spec.size[0] * 0.5
  const hy = spec.size[1] * 0.5
  const hz = spec.size[2] * 0.5
  return [
    Math.hypot(e[0] * hx, e[4] * hy, e[8] * hz),
    Math.hypot(e[1] * hx, e[5] * hy, e[9] * hz),
    Math.hypot(e[2] * hx, e[6] * hy, e[10] * hz),
  ]
}

function specVerticalHalfSize(spec: PropSpec): number {
  if (spec.shape === 'box') {
    return boxRotatedHalfExtents(spec)[1]
  }
  if (spec.shape === 'ellipsoid') {
    return ellipsoidRotatedHalfExtents(spec)[1]
  }
  if (
    (spec.shape === 'hexPrism' || spec.shape === 'octPrism' || spec.shape === 'cylinder') &&
    Math.abs(spec.rotation[2]) > Math.PI * 0.25
  ) {
    return spec.size[0] * 0.5
  }
  return spec.size[1] * 0.5
}

function specHorizontalHalfSizes(spec: PropSpec): [number, number] {
  if (spec.shape === 'box' || spec.shape === 'glyph') {
    const [ex, , ez] = boxRotatedHalfExtents(spec)
    return [ex, ez]
  }
  if (spec.shape === 'ellipsoid') {
    const [ex, , ez] = ellipsoidRotatedHalfExtents(spec)
    return [ex, ez]
  }
  if (
    (spec.shape === 'hexPrism' || spec.shape === 'octPrism' || spec.shape === 'cylinder') &&
    Math.abs(spec.rotation[2]) > Math.PI * 0.25
  ) {
    const len = spec.size[1]
    const d = spec.size[0]
    const cosY = Math.abs(Math.cos(spec.rotation[1]))
    const sinY = Math.abs(Math.sin(spec.rotation[1]))
    return [0.5 * (len * cosY + d * sinY), 0.5 * (len * sinY + d * cosY)]
  }
  return [spec.size[0] * 0.5, spec.size[2] * 0.5]
}

describe('propLayout and TerrainProps for shrine, remains, and cables', () => {
  it('is deterministic for shrine-to-thils, strider-remains, and hanging-cables', () => {
    for (let seed = 101; seed <= 106; seed++) {
      const { look, plan } = makePropsRoom(seed, THREE_NEW_TERRAIN)
      const a = propLayout(plan, look, look.seed)
      const b = propLayout(plan, look, look.seed)
      expect(a).toEqual(b)
      expect(a.length).toBeGreaterThan(0)
    }
  })

  it('keeps every piece and every tube point inside its own square horizontally', () => {
    const shapes = ['hex-hall', 'column-forest', 'split-chamber']
    for (let i = 0; i < shapes.length; i++) {
      const { look, plan } = makePropsRoom(110 + i, THREE_NEW_TERRAIN, { shape: shapes[i] })
      const specs = propLayout(plan, look, look.seed)
      const half = plan.n / 2

      expect(specs.length).toBeGreaterThan(0)
      for (const spec of specs) {
        const [gx, gy] = spec.square
        const cx = gx - half + 0.5
        const cz = gy - half + 0.5

        if (spec.shape === 'tube') {
          const pts = spec.points ?? []
          const r = spec.tubeRadius ?? 0
          expect(pts.length).toBeGreaterThanOrEqual(2)
          for (const [px, , pz] of pts) {
            expect(Math.abs(px - cx) + r).toBeLessThanOrEqual(0.5 + 1e-6)
            expect(Math.abs(pz - cz) + r).toBeLessThanOrEqual(0.5 + 1e-6)
          }
        } else {
          const [hx, hz] = specHorizontalHalfSizes(spec)
          expect(Math.abs(spec.centre[0] - cx) + hx).toBeLessThanOrEqual(0.5 + 1e-6)
          expect(Math.abs(spec.centre[2] - cz) + hz).toBeLessThanOrEqual(0.5 + 1e-6)
        }
      }
    }
  })

  it('keeps strider-remains on sq.h, under 0.3 tall, spread at least 0.5 across, with pack, rope coil, lantern, and pair of boots', () => {
    const cfg = map3dData.props['strider-remains']
    for (let seed = 120; seed <= 125; seed++) {
      const { look, plan } = makePropsRoom(seed, ['strider-remains'])
      const specs = propLayout(plan, look, look.seed)
      const squares = look.structure.filter((p) => p.kind === 'terrain' && p.id === 'strider-remains')
      expect(squares.length).toBeGreaterThan(0)

      for (const sqPiece of squares) {
        const sq = plan.sq[sqPiece.y * plan.n + sqPiece.x]
        const sqSpecs = specs.filter((s) => s.square[0] === sqPiece.x && s.square[1] === sqPiece.y)
        expect(sqSpecs.length).toBeGreaterThan(0)

        let minX = Infinity
        let maxX = -Infinity
        let minZ = Infinity
        let maxZ = -Infinity

        for (const spec of sqSpecs) {
          if (spec.shape === 'tube') {
            const r = spec.tubeRadius ?? 0
            for (const [px, py, pz] of spec.points ?? []) {
              expect(py - r).toBeGreaterThanOrEqual(sq.h - 0.01)
              expect(py + r - sq.h).toBeLessThan(0.3)
              minX = Math.min(minX, px - r)
              maxX = Math.max(maxX, px + r)
              minZ = Math.min(minZ, pz - r)
              maxZ = Math.max(maxZ, pz + r)
            }
          } else {
            const halfY = specVerticalHalfSize(spec)
            expect(spec.centre[1] - halfY).toBeGreaterThanOrEqual(sq.h - 0.01)
            expect(spec.centre[1] + halfY - sq.h).toBeLessThan(0.3)
            const [hx, hz] = specHorizontalHalfSizes(spec)
            minX = Math.min(minX, spec.centre[0] - hx)
            maxX = Math.max(maxX, spec.centre[0] + hx)
            minZ = Math.min(minZ, spec.centre[2] - hz)
            maxZ = Math.max(maxZ, spec.centre[2] + hz)
          }
        }

        expect(maxX - minX).toBeGreaterThanOrEqual(0.5)
        expect(maxZ - minZ).toBeGreaterThanOrEqual(0.5)

        const packBody = sqSpecs.filter((s) => s.part === 'backpack' || s.part === 'backpack-upper' || s.part === 'backpack-pocket')
        expect(packBody.length).toBeGreaterThanOrEqual(2)
        expect(packBody.filter((s) => s.shape === 'ellipsoid').length).toBeGreaterThanOrEqual(2)
        expect(sqSpecs.filter((s) => s.part === 'backpack-flap')).toHaveLength(1)
        expect(sqSpecs.filter((s) => s.part === 'backpack-strap' && s.material === 'leather')).toHaveLength(2)
        expect(sqSpecs.filter((s) => s.part === 'buckle' && s.material === 'brass')).toHaveLength(2)

        const ropeLoops = sqSpecs.filter((s) => s.shape === 'torus' && s.material === 'rope')
        expect(ropeLoops).toHaveLength(cfg.ropeLoops)
        expect(sqSpecs.filter((s) => s.part === 'rope-tail' && s.shape === 'tube' && s.material === 'rope')).toHaveLength(1)

        expect(sqSpecs.filter((s) => s.part === 'lantern-glass' && s.material === 'lanternGlass')).toHaveLength(1)
        expect(sqSpecs.filter((s) => s.part === 'lantern-handle' && s.shape === 'torus')).toHaveLength(1)

        expect(sqSpecs.filter((s) => s.part === 'boot-heel' && s.material === 'leather')).toHaveLength(2)
        expect(sqSpecs.filter((s) => s.part === 'boot-sole' && s.material === 'leather')).toHaveLength(2)
        expect(sqSpecs.filter((s) => s.part === 'boot-foot' && s.material === 'leather')).toHaveLength(2)
        expect(sqSpecs.filter((s) => s.part === 'boot-toe' && s.shape === 'ellipsoid' && s.material === 'leather')).toHaveLength(2)
        const bootShafts = sqSpecs.filter((s) => s.part === 'boot-shaft' && s.material === 'leather')
        expect(bootShafts).toHaveLength(2)
        for (const shaft of bootShafts) expect(shaft.topScale ?? 1).toBeGreaterThan(1)
      }
    }
  })

  it('keeps shrine-to-thils under maxHeight above sq.h with stacked cairn stones, candles, drips, wax pools, flower blooms, entry-facing placard and prayer strokes, calm spiral, and one light', () => {
    const cfg = map3dData.props['shrine-to-thils']
    for (let seed = 130; seed <= 135; seed++) {
      const { look, plan } = makePropsRoom(seed, ['shrine-to-thils'])
      const specs = propLayout(plan, look, look.seed)
      const squares = look.structure.filter((p) => p.kind === 'terrain' && p.id === 'shrine-to-thils')
      expect(squares.length).toBeGreaterThan(0)

      const half = plan.n / 2
      for (const sqPiece of squares) {
        const sq = plan.sq[sqPiece.y * plan.n + sqPiece.x]
        const cx = sqPiece.x - half + 0.5
        const cz = sqPiece.y - half + 0.5
        const sqSpecs = specs.filter((s) => s.square[0] === sqPiece.x && s.square[1] === sqPiece.y)
        const flames = sqSpecs.filter((s) => s.material === 'flame' && s.shape !== 'light')
        const lights = sqSpecs.filter((s) => s.shape === 'light')
        const spirals = sqSpecs.filter((s) => s.material === 'gold')
        const dripRuns = sqSpecs.filter((s) => s.part === 'drip-run' && s.material === 'wax')
        const waxPools = sqSpecs.filter((s) => s.part === 'wax-pool' && s.material === 'wax')
        const petals = sqSpecs.filter((s) => s.part === 'flower' && s.material === 'flower')
        const loosePetals = sqSpecs.filter((s) => s.part === 'petal' && s.material === 'flower')
        const leaves = sqSpecs.filter((s) => s.part === 'flower-leaf' && s.material === 'flower')
        const placards = sqSpecs.filter((s) => s.part === 'placard' && s.material === 'brass')
        const insets = sqSpecs.filter((s) => s.part === 'placard-inset' && s.material === 'brass')
        const prayerStrokes = sqSpecs.filter((s) => s.part === 'prayer-stroke' && s.material === 'gold')
        const prayerGrooves = sqSpecs.filter((s) => s.part === 'prayer-groove' && s.material === 'basalt')

        expect(flames).toHaveLength(cfg.candles)
        expect(lights).toHaveLength(1)
        expect(spirals.length).toBeGreaterThan(0)
        for (const s of spirals) expect(s.glow ?? 0).toBeLessThanOrEqual(0.12)
        expect(dripRuns.length).toBeGreaterThanOrEqual(cfg.candles * cfg.dripRuns[0])
        expect(dripRuns.length).toBeLessThanOrEqual(cfg.candles * cfg.dripRuns[1])
        expect(waxPools).toHaveLength(cfg.waxPools)
        expect(loosePetals).toHaveLength(cfg.petals)
        expect(prayerStrokes.length).toBeGreaterThan(0)
        expect(prayerGrooves).toHaveLength(prayerStrokes.length)

        // Cluster flower petals into individual blooms.
        const bloomGroups: PropSpec[][] = []
        for (const p of petals) {
          const group = bloomGroups.find((g) => {
            const ref = g[0]
            return Math.hypot(p.centre[0] - ref.centre[0], p.centre[1] - ref.centre[1], p.centre[2] - ref.centre[2]) < 0.06
          })
          if (group) group.push(p)
          else bloomGroups.push([p])
        }
        expect(bloomGroups.length).toBeGreaterThanOrEqual(cfg.flowers)
        for (const g of bloomGroups) {
          expect(g.length).toBeGreaterThanOrEqual(3)
          expect(g.length).toBeLessThanOrEqual(5)
        }
        expect(leaves.length).toBeGreaterThanOrEqual(cfg.flowers * 2)

        expect(placards).toHaveLength(1)
        expect(insets).toHaveLength(1)
        expect(placards[0].centre[2]).toBeGreaterThan(cz)
        expect(insets[0].centre[2]).toBeGreaterThan(placards[0].centre[2])
        for (const stroke of prayerStrokes) {
          expect(stroke.centre[2]).toBeGreaterThan(cz)
        }

        const cairnStones = sqSpecs
          .filter((s) => s.part === 'base-tier' || s.part === 'cairn-stone' || s.part === 'top-tier')
          .sort((a, b) => a.centre[1] - b.centre[1])
        expect(cairnStones.length).toBeGreaterThanOrEqual(cfg.cairnStones[0])
        expect(cairnStones.length).toBeLessThanOrEqual(cfg.cairnStones[1])
        for (let i = 1; i < cairnStones.length; i++) {
          expect(cairnStones[i].size[0]).toBeLessThan(cairnStones[i - 1].size[0])
        }

        const baseTier = sqSpecs.find((s) => s.part === 'base-tier')!
        const topTier = sqSpecs.find((s) => s.part === 'top-tier')!
        expect(baseTier.material).toBe('basalt')
        expect(topTier.material).toBe('basalt')
        expect(baseTier.color).toEqual(map3dData.propMaterials.shrineStone)
        expect(topTier.color).toEqual(map3dData.propMaterials.shrineStone)

        for (const spec of sqSpecs) {
          if (spec.shape === 'tube') {
            const r = spec.tubeRadius ?? 0
            for (const [px, py, pz] of spec.points ?? []) {
              expect(py - r).toBeGreaterThanOrEqual(sq.h - 0.01)
              expect(py + r - sq.h).toBeLessThan(cfg.maxHeight)
              expect(Math.abs(px - cx) + r).toBeLessThanOrEqual(0.48 + 1e-6)
              expect(Math.abs(pz - cz) + r).toBeLessThanOrEqual(0.48 + 1e-6)
            }
          } else {
            const halfY = specVerticalHalfSize(spec)
            expect(spec.centre[1] - halfY).toBeGreaterThanOrEqual(sq.h - 0.01)
            expect(spec.centre[1] + halfY - sq.h).toBeLessThan(cfg.maxHeight)
            const [hx, hz] = specHorizontalHalfSizes(spec)
            expect(Math.abs(spec.centre[0] - cx) + hx).toBeLessThanOrEqual(0.48 + 1e-6)
            expect(Math.abs(spec.centre[2] - cz) + hz).toBeLessThanOrEqual(0.48 + 1e-6)
          }
        }
      }
    }

    // Placard and floor prayer strokes face plan.entrySide for all four room orientations.
    for (const side of ['south', 'north', 'east', 'west'] as const) {
      const { look, plan } = makePropsRoom(131, ['shrine-to-thils'])
      plan.entrySide = side
      const specs = propLayout(plan, look, look.seed)
      const sqPiece = look.structure.find((p) => p.kind === 'terrain' && p.id === 'shrine-to-thils')!
      const half = plan.n / 2
      const cx = sqPiece.x - half + 0.5
      const cz = sqPiece.y - half + 0.5
      const sqSpecs = specs.filter((s) => s.square[0] === sqPiece.x && s.square[1] === sqPiece.y)
      const placard = sqSpecs.find((s) => s.part === 'placard')!
      const inset = sqSpecs.find((s) => s.part === 'placard-inset')!
      const prayerStrokes = sqSpecs.filter((s) => s.part === 'prayer-stroke')
      expect(prayerStrokes.length).toBeGreaterThan(0)

      if (side === 'south') {
        expect(placard.centre[2]).toBeGreaterThan(cz)
        expect(inset.centre[2]).toBeGreaterThan(placard.centre[2])
        for (const s of prayerStrokes) expect(s.centre[2]).toBeGreaterThan(cz)
      } else if (side === 'north') {
        expect(placard.centre[2]).toBeLessThan(cz)
        expect(inset.centre[2]).toBeLessThan(placard.centre[2])
        for (const s of prayerStrokes) expect(s.centre[2]).toBeLessThan(cz)
      } else if (side === 'east') {
        expect(placard.centre[0]).toBeGreaterThan(cx)
        expect(inset.centre[0]).toBeGreaterThan(placard.centre[0])
        for (const s of prayerStrokes) expect(s.centre[0]).toBeGreaterThan(cx)
      } else {
        expect(placard.centre[0]).toBeLessThan(cx)
        expect(inset.centre[0]).toBeLessThan(placard.centre[0])
        for (const s of prayerStrokes) expect(s.centre[0]).toBeLessThan(cx)
      }
    }

    // Shrine tiers use a cached basalt material in shrineStone colour while other basalt props keep stone.
    const { look: mixedLook, plan: mixedPlan } = makePropsRoom(136, ['shrine-to-thils', 'collapsed-archway'])
    const mixedSpecs = propLayout(mixedPlan, mixedLook, mixedLook.seed)
    const mixedProps = new TerrainProps(mixedSpecs)
    const baseIdx = mixedSpecs.findIndex((s) => s.id === 'shrine-to-thils' && s.part === 'base-tier')
    const topIdx = mixedSpecs.findIndex((s) => s.id === 'shrine-to-thils' && s.part === 'top-tier')
    const pierIdx = mixedSpecs.findIndex((s) => s.id === 'collapsed-archway' && s.material === 'basalt')
    expect(baseIdx).toBeGreaterThanOrEqual(0)
    expect(topIdx).toBeGreaterThanOrEqual(0)
    expect(pierIdx).toBeGreaterThanOrEqual(0)

    const baseMat = (mixedProps.group.children[baseIdx] as THREE.Mesh).material as THREE.MeshStandardMaterial
    const topMat = (mixedProps.group.children[topIdx] as THREE.Mesh).material as THREE.MeshStandardMaterial
    const pierMat = (mixedProps.group.children[pierIdx] as THREE.Mesh).material as THREE.MeshStandardMaterial
    const expectedShrine = new THREE.Color().setRGB(
      map3dData.propMaterials.shrineStone[0],
      map3dData.propMaterials.shrineStone[1],
      map3dData.propMaterials.shrineStone[2],
      THREE.SRGBColorSpace,
    )
    const expectedStone = new THREE.Color().setRGB(
      map3dData.propMaterials.stone[0],
      map3dData.propMaterials.stone[1],
      map3dData.propMaterials.stone[2],
      THREE.SRGBColorSpace,
    )
    expect(baseMat).toBe(topMat)
    expect(baseMat).not.toBe(pierMat)
    expect(baseMat.color.r).toBeCloseTo(expectedShrine.r, 5)
    expect(baseMat.color.g).toBeCloseTo(expectedShrine.g, 5)
    expect(baseMat.color.b).toBeCloseTo(expectedShrine.b, 5)
    expect(pierMat.color.r).toBeCloseTo(expectedStone.r, 5)
    expect(pierMat.color.g).toBeCloseTo(expectedStone.g, 5)
    expect(pierMat.color.b).toBeCloseTo(expectedStone.b, 5)
    mixedProps.dispose()
  })

  it('builds a hand-piled shrine cairn with offset/tilted/toned stones, pale top rims, tilted cupped flowers with dried stems, and small offerings', () => {
    const cfg = map3dData.props['shrine-to-thils']

    const shrineStone = map3dData.propMaterials.shrineStone
    const yaws: number[] = []

    for (let seed = 130; seed <= 138; seed++) {
      const { look, plan } = makePropsRoom(seed, ['shrine-to-thils'])
      const specs = propLayout(plan, look, look.seed)
      const squares = look.structure.filter((p) => p.kind === 'terrain' && p.id === 'shrine-to-thils')
      expect(squares.length).toBeGreaterThan(0)

      const half = plan.n / 2
      for (const sqPiece of squares) {
        const sq = plan.sq[sqPiece.y * plan.n + sqPiece.x]
        const cx = sqPiece.x - half + 0.5
        const cz = sqPiece.y - half + 0.5
        const sqSpecs = specs.filter((s) => s.square[0] === sqPiece.x && s.square[1] === sqPiece.y)

        const cairnStones = sqSpecs
          .filter((s) => s.part === 'base-tier' || s.part === 'cairn-stone' || s.part === 'top-tier')
          .sort((a, b) => a.centre[1] - b.centre[1])
        const rims = sqSpecs.filter((s) => s.part === 'stone-rim' && s.shape === 'ring' && s.material === 'stoneCut')
        expect(rims).toHaveLength(cairnStones.length)

        for (let i = 0; i < cairnStones.length; i++) {
          const stone = cairnStones[i]
          const m = new THREE.Matrix4().makeRotationFromEuler(
            new THREE.Euler(stone.rotation[0], stone.rotation[1], stone.rotation[2]),
          )
          const tiltDeg = (Math.acos(Math.min(1, Math.abs(m.elements[5]))) * 180) / Math.PI
          expect(tiltDeg).toBeGreaterThanOrEqual(cfg.cairnTilt[0] - 1e-3)
          expect(tiltDeg).toBeLessThanOrEqual(cfg.cairnTilt[1] + 1e-3)
          yaws.push(Math.atan2(m.elements[2], m.elements[0]))

          if (i > 0) {
            const prev = cairnStones[i - 1]
            const offsetDist = Math.hypot(stone.centre[0] - prev.centre[0], stone.centre[2] - prev.centre[2])
            expect(offsetDist).toBeGreaterThanOrEqual(cfg.cairnOffset[0] - 1e-5)
            expect(offsetDist).toBeLessThanOrEqual(cfg.cairnOffset[1] + 1e-5)

            const ratio = stone.size[0] / prev.size[0]
            expect(ratio).toBeGreaterThanOrEqual(0.75 - 1e-5)
            expect(ratio).toBeLessThanOrEqual(0.95 + 1e-5)
          }

          if (stone.part === 'cairn-stone') {
            expect(stone.color).toBeDefined()
            for (let c = 0; c < 3; c++) {
              expect(stone.color![c]).toBeGreaterThanOrEqual(Math.min(1, shrineStone[c] * cfg.cairnTone[0]) - 1e-6)
              expect(stone.color![c]).toBeLessThanOrEqual(Math.min(1, shrineStone[c] * cfg.cairnTone[1]) + 1e-6)
            }
          }
        }

        const petals = sqSpecs.filter((s) => s.part === 'flower' && s.material === 'flower')
        let tiltedPetals = 0
        const topStone = cairnStones[cairnStones.length - 1]
        for (const p of petals) {
          const pm = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(p.rotation[0], p.rotation[1], p.rotation[2]))
          const petalTiltDeg = (Math.acos(Math.min(1, Math.abs(pm.elements[5]))) * 180) / Math.PI
          if (petalTiltDeg >= 20) tiltedPetals++
          if (p.centre[1] >= topStone.centre[1] + topStone.size[1] * 0.45) {
            expect(petalTiltDeg).toBeGreaterThanOrEqual(30 - 1e-3)
            expect(petalTiltDeg).toBeLessThanOrEqual(60 + 1e-3)
          }
          const bounds = coneRotatedBounds(p)
          expect(p.centre[1] + bounds.minY).toBeGreaterThanOrEqual(sq.h - 0.01)
          expect(p.centre[1] + bounds.maxY - sq.h).toBeLessThan(cfg.maxHeight)
          expect(Math.abs(p.centre[0] - cx) + bounds.hx).toBeLessThanOrEqual(0.48 + 1e-6)
          expect(Math.abs(p.centre[2] - cz) + bounds.hz).toBeLessThanOrEqual(0.48 + 1e-6)
        }
        expect(tiltedPetals).toBeGreaterThan(petals.length * 0.7)

        const stems = sqSpecs.filter((s) => s.part === 'flower-stem' && s.shape === 'tube')
        expect(stems.length).toBeGreaterThanOrEqual(4)
        for (const stem of stems) {
          expect(stem.color).toBeDefined()
          expect(stem.color![1]).toBeGreaterThan(stem.color![2])
        }

        const pebbles = sqSpecs.filter(
          (s) => s.part === 'offering-pebble' && s.shape === 'ellipsoid' && s.material === 'stoneCut',
        )
        const coins = sqSpecs.filter(
          (s) => s.part === 'offering-coin' && s.shape === 'cylinder' && s.material === 'brass',
        )
        const beadStrings = sqSpecs.filter((s) => s.part === 'offering-bead-string' && s.shape === 'tube')
        const beads = sqSpecs.filter((s) => s.part === 'offering-bead' && s.shape === 'ellipsoid')
        expect(pebbles.length).toBeGreaterThanOrEqual(2)
        expect(coins.length).toBeGreaterThanOrEqual(2)
        expect(beadStrings).toHaveLength(1)
        expect(beads.length).toBeGreaterThanOrEqual(3)
        expect(pebbles.length + coins.length + beadStrings.length).toBe(cfg.offerings)

        for (const spec of sqSpecs) {
          if (spec.shape === 'hexPrism' || spec.shape === 'cylinder') {
            const [hx, hy, hz] = prismRotatedHalfExtents(spec)
            expect(spec.centre[1] - hy).toBeGreaterThanOrEqual(sq.h - 0.01)
            expect(spec.centre[1] + hy - sq.h).toBeLessThan(cfg.maxHeight)
            expect(Math.abs(spec.centre[0] - cx) + hx).toBeLessThanOrEqual(0.48 + 1e-6)
            expect(Math.abs(spec.centre[2] - cz) + hz).toBeLessThanOrEqual(0.48 + 1e-6)
          }
        }
      }
    }

    // Hex stones repeat every 60 degrees, so yaws span about +-30 degrees; require most of that range.
    expect(Math.max(...yaws) - Math.min(...yaws)).toBeGreaterThan(Math.PI / 4)
  })

  it('flickers shrine candle light and flames deterministically within bounds and returns false without a shrine', () => {
    const cfg = map3dData.props['shrine-to-thils']
    const { look, plan } = makePropsRoom(137, ['shrine-to-thils'])
    const specs = propLayout(plan, look, look.seed)
    const lightIdx = specs.findIndex((s) => s.id === 'shrine-to-thils' && s.shape === 'light')
    const flameIdx = specs.findIndex((s) => s.id === 'shrine-to-thils' && s.material === 'flame' && s.shape === 'cone')
    expect(lightIdx).toBeGreaterThanOrEqual(0)
    expect(flameIdx).toBeGreaterThanOrEqual(0)

    const propsA = new TerrainProps(specs)
    const propsB = new TerrainProps(specs)
    const lightA = propsA.group.children[lightIdx] as THREE.PointLight
    const lightB = propsB.group.children[lightIdx] as THREE.PointLight
    const flameA = propsA.group.children[flameIdx] as THREE.Mesh
    const flameB = propsB.group.children[flameIdx] as THREE.Mesh
    const baseIntensity = specs[lightIdx].lightIntensity ?? cfg.lightIntensity

    expect(propsA.update(0.1)).toBe(true)
    const intensityT1 = lightA.intensity
    const flameScaleT1 = flameA.scale.y
    expect(propsA.update(0.27)).toBe(true)
    expect(lightA.intensity).not.toBeCloseTo(intensityT1, 6)
    expect(flameA.scale.y).not.toBeCloseTo(flameScaleT1, 6)

    for (let i = 0; i < 200; i++) {
      const t = i * 0.037
      expect(propsA.update(t)).toBe(true)
      expect(propsB.update(t)).toBe(true)
      expect(lightA.intensity).toBeGreaterThanOrEqual(baseIntensity * 0.6 - 1e-6)
      expect(lightA.intensity).toBeLessThanOrEqual(baseIntensity * (1 + cfg.flickerAmount) + 1e-6)
      expect(lightA.intensity).toBe(lightB.intensity)
      expect(flameA.scale.y).toBe(flameB.scale.y)
    }

    propsA.dispose()
    propsB.dispose()

    const emptyProps = new TerrainProps([])
    expect(emptyProps.update(0.5)).toBe(false)
    emptyProps.dispose()

    const { look: otherLook, plan: otherPlan } = makePropsRoom(138, ['echoing-chamber', 'transit-rune-pair'])
    const otherSpecs = propLayout(otherPlan, otherLook, otherLook.seed)
    const otherProps = new TerrainProps(otherSpecs)
    expect(otherProps.update(0.5)).toBe(false)
    otherProps.dispose()
  })

  it('gives hanging-cables an iron anchor bracket, strut, brass collars, and count braided swaying cables with ferrules, bands, and fray tips', () => {
    const cfg = map3dData.props['hanging-cables']
    expect(map3dData.propMaterials.cable[0]).toBeGreaterThanOrEqual(0.3)
    expect(map3dData.propMaterials.cable[1]).toBeGreaterThanOrEqual(0.3)
    expect(map3dData.propMaterials.cable[2]).toBeGreaterThanOrEqual(0.3)

    for (let seed = 140; seed <= 145; seed++) {
      const { look, plan } = makePropsRoom(seed, ['hanging-cables'])
      const specs = propLayout(plan, look, look.seed)
      const squares = look.structure.filter((p) => p.kind === 'terrain' && p.id === 'hanging-cables')
      expect(squares.length).toBeGreaterThan(0)

      for (const sqPiece of squares) {
        const sq = plan.sq[sqPiece.y * plan.n + sqPiece.x]
        const sqSpecs = specs.filter((s) => s.square[0] === sqPiece.x && s.square[1] === sqPiece.y)
        const brackets = sqSpecs.filter((s) => s.part === 'bracket')
        const struts = sqSpecs.filter((s) => s.part === 'strut')
        const collars = sqSpecs.filter((s) => s.part === 'collar' && s.material === 'brass')
        const cableStrands = sqSpecs.filter((s) => s.part === 'cable' && s.shape === 'tube')
        const ferrules = sqSpecs.filter((s) => s.part === 'ferrule' && s.material === 'brass')
        const bands = sqSpecs.filter((s) => s.part === 'band' && s.material === 'brass')
        const frays = sqSpecs.filter((s) => s.part === 'fray' && s.shape === 'tube')

        expect(brackets).toHaveLength(1)
        expect(brackets[0].centre[1] - sq.h).toBeCloseTo(cfg.top, 6)
        expect(struts).toHaveLength(1)
        expect(struts[0].centre[1] + specVerticalHalfSize(struts[0]) - sq.h).toBeCloseTo(cfg.top + cfg.strutHeight, 6)
        expect(collars).toHaveLength(cfg.count)
        expect(cableStrands).toHaveLength(cfg.count * 2)
        expect(ferrules).toHaveLength(cfg.count)
        expect(bands.length).toBeGreaterThanOrEqual(1)
        expect(bands.length).toBeLessThanOrEqual(2)
        expect(frays.length).toBeGreaterThanOrEqual(cfg.count * cfg.frayCount[0])
        expect(frays.length).toBeLessThanOrEqual(cfg.count * cfg.frayCount[1])

        for (const strand of cableStrands) {
          const pts = strand.points ?? []
          expect(pts.length).toBeGreaterThanOrEqual(8)
          const xs = pts.map((p) => p[0])
          const zs = pts.map((p) => p[2])
          const horizSpan = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs))
          expect(horizSpan).toBeGreaterThanOrEqual(0.05)

          // Midpoint bows at least 0.08 from the straight line between its ends.
          const p0 = new THREE.Vector3(...pts[0])
          const p1 = new THREE.Vector3(...pts[pts.length - 1])
          const pMid = new THREE.Vector3(...pts[Math.floor(pts.length / 2)])
          const line = new THREE.Line3(p0, p1)
          const closest = new THREE.Vector3()
          line.closestPointToPoint(pMid, false, closest)
          expect(pMid.distanceTo(closest)).toBeGreaterThanOrEqual(0.08)

          const minPtY = Math.min(...pts.map((p) => p[1]))
          expect(minPtY - sq.h).toBeGreaterThanOrEqual(cfg.bottomClearance[0] - 1e-6)
        }

        for (const fray of frays) {
          const pts = fray.points ?? []
          const minPtY = Math.min(...pts.map((p) => p[1]))
          const maxPtY = Math.max(...pts.map((p) => p[1]))
          expect(minPtY - sq.h).toBeGreaterThanOrEqual(cfg.bottomClearance[0] - 1e-6)

          // Match this fray tip to its cable's ferrule horizontally and verify it sits below the ferrule.
          let nearestFerrule = ferrules[0]
          let bestDist = Infinity
          for (const fer of ferrules) {
            const d = Math.hypot(pts[0][0] - fer.centre[0], pts[0][2] - fer.centre[2])
            if (d < bestDist) {
              bestDist = d
              nearestFerrule = fer
            }
          }
          expect(maxPtY).toBeLessThanOrEqual(nearestFerrule.centre[1] - cfg.ferruleLength * 0.5 + 1e-6)
          expect(minPtY).toBeLessThan(nearestFerrule.centre[1] - cfg.ferruleLength * 0.5)
        }

        for (const spec of sqSpecs) {
          if (spec.shape !== 'tube') {
            const halfY = specVerticalHalfSize(spec)
            expect(spec.centre[1] - halfY - sq.h).toBeGreaterThanOrEqual(cfg.bottomClearance[0] - 1e-6)
          }
        }
      }
    }
  })

  it('produces no specs for other terrain ids without props data', () => {
    const { look, plan } = makePropsRoom(150, ['tall-columns', 'hex-dais', 'dead-end-alcoves'])
    expect(look.structure.length).toBeGreaterThan(0)
    expect(propLayout(plan, look, look.seed)).toEqual([])
  })

  it('builds meshes and point lights with proper shadow, G-buffer, and flame settings and disposes cleanly', () => {
    const { look, plan } = makePropsRoom(160, THREE_NEW_TERRAIN)
    const specs = propLayout(plan, look, look.seed)
    expect(specs.length).toBeGreaterThan(0)

    const props = new TerrainProps(specs)
    expect(props.group.children).toHaveLength(specs.length)

    for (let i = 0; i < specs.length; i++) {
      const spec = specs[i]
      const child = props.group.children[i]
      if (spec.shape === 'light') {
        expect(child).toBeInstanceOf(THREE.PointLight)
        expect((child as THREE.PointLight).castShadow).toBe(false)
        continue
      }

      const mesh = child as THREE.Mesh
      expect(mesh).toBeInstanceOf(THREE.Mesh)
      if (spec.material === 'flame') {
        const mat = mesh.material as THREE.MeshBasicMaterial
        expect(mat).toBeInstanceOf(THREE.MeshBasicMaterial)
        expect(mat.blending).toBe(THREE.AdditiveBlending)
        expect(mat.toneMapped).toBe(false)
        expect(mesh.castShadow).toBe(false)
        expect(mesh.userData.noGBuffer).toBe(true)
      } else if (
        (spec.shape === 'ring' && spec.size[1] <= 0) ||
        spec.shape === 'disc' ||
        spec.material === 'chalk'
      ) {
        const mat = mesh.material as THREE.MeshStandardMaterial
        expect(mesh.userData.noGBuffer).toBe(true)
        expect(mesh.castShadow).toBe(false)
        expect(mat.polygonOffset).toBe(true)
      } else {
        expect(mesh.userData.noGBuffer).not.toBe(true)
        expect(mesh.castShadow).toBe(true)
        expect(mesh.receiveShadow).toBe(true)
        if (spec.material === 'gold') {
          const mat = mesh.material as THREE.MeshStandardMaterial
          expect(mat.emissive.r).toBeLessThan(0.6)
          expect(mat.emissive.g).toBeLessThan(0.6)
          expect(mat.emissive.b).toBeLessThan(0.6)
        }
        if (spec.material === 'lanternGlass') {
          const mat = mesh.material as THREE.MeshStandardMaterial
          expect(mat.emissive.r).toBeLessThanOrEqual(0.2 + 1e-6)
          expect(mat.emissive.g).toBeLessThanOrEqual(0.2 + 1e-6)
          expect(mat.emissive.b).toBeLessThanOrEqual(0.2 + 1e-6)
        }
      }
    }

    props.dispose()
    expect(props.group.children).toHaveLength(0)
  })
})

describe('TerrainProps flavor animations and material cloning', () => {
  it('returns false when no animated props are present and true when animated flavor specs are present', () => {
    const { look, plan } = makePropsRoom(280, ['broken-column-field', 'echoing-chamber', 'transit-rune-pair'])
    const staticSpecs = propLayout(plan, look, look.seed)
    const staticProps = new TerrainProps(staticSpecs)
    expect(staticProps.update(0)).toBe(false)
    expect(staticProps.update(1.25)).toBe(false)
    staticProps.dispose()

    const runeSpec: PropSpec = {
      id: 'breathing-runes',
      part: 'rune-breath',
      shape: 'box',
      centre: [0, 0.1, 0],
      size: [0.1, 0.01, 0.02],
      rotation: [0, 0, 0],
      material: 'rune',
      square: [1, 1],
      glow: 0.55,
    }
    const runeProps = new TerrainProps([runeSpec])
    expect(runeProps.update(0)).toBe(true)
    runeProps.dispose()

    const striderSpec: PropSpec = {
      id: 'flickering-strider',
      part: 'strider-body',
      shape: 'ellipsoid',
      centre: [0, 0.3, 0],
      size: [0.13, 0.19, 0.08],
      rotation: [0, 0, 0],
      material: 'stride',
      square: [1, 1],
      opacity: 0.36,
      glow: 0.45,
      facing: [0, 0, 1],
    }
    const striderProps = new TerrainProps([striderSpec])
    expect(striderProps.update(0)).toBe(true)
    striderProps.dispose()
  })

  it('clones animated materials so shared terrain materials stay unchanged and disposes clones cleanly', () => {
    const { look, plan } = makePropsRoom(281, ['pool-of-raw-stride-energy', 'transit-rune-pair'])
    const terrainSpecs = propLayout(plan, look, look.seed)
    const poolSpecIdx = terrainSpecs.findIndex((s) => s.id === 'pool-of-raw-stride-energy' && s.shape === 'disc')
    const transitRuneSpecIdx = terrainSpecs.findIndex((s) => s.id === 'transit-rune-pair' && s.shape === 'ring')
    expect(poolSpecIdx).toBeGreaterThanOrEqual(0)
    expect(transitRuneSpecIdx).toBeGreaterThanOrEqual(0)

    const striderSpec: PropSpec = {
      id: 'flickering-strider',
      part: 'strider-body',
      shape: 'ellipsoid',
      centre: [0, 0.3, 0],
      size: [0.13, 0.19, 0.08],
      rotation: [0, 0, 0],
      material: 'stride',
      square: [1, 1],
      opacity: 0.36,
      glow: 0.45,
      facing: [0, 0, 1],
    }
    const breathingRuneSpec: PropSpec = {
      id: 'breathing-runes',
      part: 'rune-breath',
      shape: 'box',
      centre: [0, 0.1, 0],
      size: [0.12, 0.005, 0.015],
      rotation: [0, 0, 0],
      material: 'rune',
      square: [1, 2],
      glow: terrainSpecs[transitRuneSpecIdx].glow,
    }
    const beaconLensSpec: PropSpec = {
      id: 'survey-beacon',
      part: 'beacon-lens',
      shape: 'cylinder',
      centre: [0, 0.2, 0],
      size: [0.1, 0.02, 0.1],
      rotation: [0, 0, 0],
      material: 'beaconLens',
      square: [1, 3],
      glow: 1.2,
    }

    const combined = [...terrainSpecs, striderSpec, breathingRuneSpec, beaconLensSpec]
    const props = new TerrainProps(combined)

    const poolMesh = props.group.children[poolSpecIdx] as THREE.Mesh
    const poolMat = poolMesh.material as THREE.ShaderMaterial
    const transitRuneMesh = props.group.children[transitRuneSpecIdx] as THREE.Mesh
    const transitRuneMat = transitRuneMesh.material as THREE.MeshStandardMaterial
    const transitEmissiveBefore = transitRuneMat.emissive.clone()

    const striderMesh = props.group.children[terrainSpecs.length] as THREE.Mesh
    const striderMat = striderMesh.material as THREE.MeshStandardMaterial
    const breathMesh = props.group.children[terrainSpecs.length + 1] as THREE.Mesh
    const breathMat = breathMesh.material as THREE.MeshStandardMaterial
    const beaconMesh = props.group.children[terrainSpecs.length + 2] as THREE.Mesh
    const beaconMat = beaconMesh.material as THREE.MeshStandardMaterial

    expect(striderMat).not.toBe(poolMat)
    expect(breathMat).not.toBe(transitRuneMat)

    const striderDispose = vi.spyOn(striderMat, 'dispose')
    const breathDispose = vi.spyOn(breathMat, 'dispose')
    const beaconDispose = vi.spyOn(beaconMat, 'dispose')

    const striderPeriod = map3dData.flavorProps['flickering-strider'].animPeriod
    props.update(striderPeriod * 0.78)
    expect(striderMat.opacity).toBeCloseTo(0, 5)
    expect(poolMat.opacity).toBe(1)
    expect(transitRuneMat.emissive.r).toBeCloseTo(transitEmissiveBefore.r, 6)
    expect(transitRuneMat.emissive.g).toBeCloseTo(transitEmissiveBefore.g, 6)
    expect(transitRuneMat.emissive.b).toBeCloseTo(transitEmissiveBefore.b, 6)

    props.dispose()
    expect(striderDispose).toHaveBeenCalledTimes(1)
    expect(breathDispose).toHaveBeenCalledTimes(1)
    expect(beaconDispose).toHaveBeenCalledTimes(1)
  })
})

const FOUR_NEW_TERRAIN = [
  'transit-rune-pair',
  'gate-glass-shards',
  'pool-of-raw-stride-energy',
  'inverted-overgrowth',
]

function coneRotatedBounds(spec: PropSpec): { hx: number; hz: number; minY: number; maxY: number } {
  const m = new THREE.Matrix4().makeRotationFromEuler(
    new THREE.Euler(spec.rotation[0], spec.rotation[1], spec.rotation[2]),
  )
  const e = m.elements
  const r = spec.size[0] * 0.5
  const h = spec.size[1]
  const hx = 0.5 * h * Math.abs(e[4]) + r * Math.hypot(e[0], e[8])
  const hz = 0.5 * h * Math.abs(e[6]) + r * Math.hypot(e[2], e[10])
  const tipY = 0.5 * h * e[5]
  const baseMidY = -0.5 * h * e[5]
  const baseRadY = r * Math.hypot(e[1], e[9])
  return {
    hx,
    hz,
    minY: Math.min(tipY, baseMidY - baseRadY),
    maxY: Math.max(tipY, baseMidY + baseRadY),
  }
}

describe('propLayout and TerrainProps for transit runes, gate glass, stride pool, and inverted overgrowth', () => {
  it('is deterministic for all four new features', () => {
    for (let seed = 201; seed <= 206; seed++) {
      const { look, plan } = makePropsRoom(seed, FOUR_NEW_TERRAIN)
      const a = propLayout(plan, look, look.seed)
      const b = propLayout(plan, look, look.seed)
      expect(a).toEqual(b)
      expect(a.length).toBeGreaterThan(0)
    }
  })

  it('keeps every piece and every tube point inside its own square horizontally', () => {
    const shapes = ['hex-hall', 'column-forest', 'split-chamber']
    for (let i = 0; i < shapes.length; i++) {
      const { look, plan } = makePropsRoom(210 + i, FOUR_NEW_TERRAIN, { shape: shapes[i] })
      const specs = propLayout(plan, look, look.seed)
      const half = plan.n / 2

      expect(specs.length).toBeGreaterThan(0)
      for (const spec of specs) {
        const [gx, gy] = spec.square
        const cx = gx - half + 0.5
        const cz = gy - half + 0.5

        if (spec.shape === 'tube') {
          const pts = spec.points ?? []
          const r = spec.tubeRadius ?? 0
          expect(pts.length).toBeGreaterThanOrEqual(2)
          for (const [px, , pz] of pts) {
            expect(Math.abs(px - cx) + r).toBeLessThanOrEqual(0.5 + 1e-6)
            expect(Math.abs(pz - cz) + r).toBeLessThanOrEqual(0.5 + 1e-6)
          }
        } else if (spec.shape === 'ribbon') {
          const pts = spec.points ?? []
          const halfW = spec.size[0] * 0.5
          expect(pts.length).toBeGreaterThanOrEqual(3)
          for (const [px, , pz] of pts) {
            expect(Math.abs(px - cx) + halfW).toBeLessThanOrEqual(0.5 + 1e-6)
            expect(Math.abs(pz - cz) + halfW).toBeLessThanOrEqual(0.5 + 1e-6)
          }
        } else if (spec.shape === 'cone') {
          const { hx, hz } = coneRotatedBounds(spec)
          expect(Math.abs(spec.centre[0] - cx) + hx).toBeLessThanOrEqual(0.5 + 1e-6)
          expect(Math.abs(spec.centre[2] - cz) + hz).toBeLessThanOrEqual(0.5 + 1e-6)
        } else {
          const [hx, hz] = specHorizontalHalfSizes(spec)
          expect(Math.abs(spec.centre[0] - cx) + hx).toBeLessThanOrEqual(0.5 + 1e-6)
          expect(Math.abs(spec.centre[2] - cz) + hz).toBeLessThanOrEqual(0.5 + 1e-6)
        }
      }
    }
  })

  it('gives transit-rune-pair two identical runes, one per piece, each with glyphs rune groups and one light', () => {
    const cfg = map3dData.props['transit-rune-pair']
    for (let seed = 220; seed <= 223; seed++) {
      const { look, plan } = makePropsRoom(seed, ['transit-rune-pair'])
      const specs = propLayout(plan, look, look.seed)
      const squares = look.structure.filter((p) => p.kind === 'terrain' && p.id === 'transit-rune-pair')
      expect(squares).toHaveLength(2)

      const half = plan.n / 2
      const normalizedBySq = squares.map((sqPiece) => {
        const sq = plan.sq[sqPiece.y * plan.n + sqPiece.x]
        const cx = sqPiece.x - half + 0.5
        const cz = sqPiece.y - half + 0.5
        const sqSpecs = specs.filter((s) => s.square[0] === sqPiece.x && s.square[1] === sqPiece.y)
        const rings = sqSpecs.filter((s) => s.shape === 'ring')
        const glyphs = sqSpecs.filter((s) => s.part === 'glyph')
        const lights = sqSpecs.filter((s) => s.shape === 'light')
        expect(rings).toHaveLength(2)
        expect(glyphs).toHaveLength(cfg.glyphs)
        expect(lights).toHaveLength(1)
        expect(lights[0].lightIntensity).toBeCloseTo(cfg.lightIntensity, 6)
        expect(lights[0].lightDistance).toBeCloseTo(cfg.lightDistance, 6)
        for (const g of glyphs) {
          expect(g.shape).toBe('glyph')
          expect(g.strokes?.length).toBeGreaterThanOrEqual(2)
          expect(g.strokes?.length).toBeLessThanOrEqual(4)
          expect(g.size[2]).toBeGreaterThanOrEqual(0.05)
        }
        return sqSpecs.map((s) => ({
          part: s.part,
          shape: s.shape,
          material: s.material,
          offset: [
            Number((s.centre[0] - cx).toFixed(6)),
            Number((s.centre[1] - sq.h).toFixed(6)),
            Number((s.centre[2] - cz).toFixed(6)),
          ],
          size: s.size,
          rotation: s.rotation,
          innerRadius: s.innerRadius,
          strokes: s.strokes,
          lightIntensity: s.lightIntensity,
          lightDistance: s.lightDistance,
        }))
      })

      expect(normalizedBySq[0]).toEqual(normalizedBySq[1])
    }
  })

  it('gives gate-glass-shards a seeded count within count and every shard top under 0.35 above sq.h', () => {
    const cfg = map3dData.props['gate-glass-shards']
    for (let seed = 230; seed <= 235; seed++) {
      const { look, plan } = makePropsRoom(seed, ['gate-glass-shards'])
      const specs = propLayout(plan, look, look.seed)
      const squares = look.structure.filter((p) => p.kind === 'terrain' && p.id === 'gate-glass-shards')
      expect(squares.length).toBeGreaterThan(0)

      for (const sqPiece of squares) {
        const sq = plan.sq[sqPiece.y * plan.n + sqPiece.x]
        const sqSpecs = specs.filter((s) => s.square[0] === sqPiece.x && s.square[1] === sqPiece.y)
        expect(sqSpecs.length).toBeGreaterThanOrEqual(cfg.count[0])
        expect(sqSpecs.length).toBeLessThanOrEqual(cfg.count[1])

        for (const shard of sqSpecs) {
          expect(shard.shape).toBe('cone')
          expect(shard.material).toBe('glass')
          expect(shard.segments).toBeGreaterThanOrEqual(4)
          expect(shard.segments).toBeLessThanOrEqual(6)
          const { maxY } = coneRotatedBounds(shard)
          expect(shard.centre[1] + maxY - sq.h).toBeLessThan(0.35)
        }
      }
    }
  })

  it('gives pool-of-raw-stride-energy one light, crackles, rim stones inside 0.495, and its disc at the profile height', () => {
    const cfg = map3dData.props['pool-of-raw-stride-energy']
    const profileHeight = map3dData.profiles['pool-of-raw-stride-energy'].height
    for (let seed = 240; seed <= 245; seed++) {
      const { look, plan } = makePropsRoom(seed, ['pool-of-raw-stride-energy'])
      const specs = propLayout(plan, look, look.seed)
      const squares = look.structure.filter((p) => p.kind === 'terrain' && p.id === 'pool-of-raw-stride-energy')
      expect(squares.length).toBeGreaterThan(0)

      const half = plan.n / 2
      for (const sqPiece of squares) {
        const sq = plan.sq[sqPiece.y * plan.n + sqPiece.x]
        const cx = sqPiece.x - half + 0.5
        const cz = sqPiece.y - half + 0.5
        const sqSpecs = specs.filter((s) => s.square[0] === sqPiece.x && s.square[1] === sqPiece.y)
        const lights = sqSpecs.filter((s) => s.shape === 'light')
        const discs = sqSpecs.filter((s) => s.shape === 'disc')
        const crackles = sqSpecs.filter((s) => s.shape === 'tube')
        const rimParts = sqSpecs.filter((s) => s.part === 'rim')

        expect(lights).toHaveLength(1)
        expect(discs).toHaveLength(1)
        expect(crackles).toHaveLength(cfg.crackles)
        expect(discs[0].centre[1]).toBeCloseTo(sq.h + profileHeight + 0.02, 6)
        expect(rimParts.length).toBeGreaterThanOrEqual(8)
        expect(rimParts.length).toBeLessThanOrEqual(10)
        expect(rimParts).toHaveLength(cfg.rimStones)
        for (const rim of rimParts) {
          expect(rim.shape).toBe('hexPrism')
          expect(rim.material).toBe('basalt')
          const outerEdge = Math.hypot(rim.centre[0] - cx, rim.centre[2] - cz) + rim.size[0] * 0.5
          expect(outerEdge).toBeLessThanOrEqual(0.495 + 1e-6)
        }
      }
    }
  })

  it('keeps every inverted-overgrowth piece at or above sq.h + lowest with a root mat at top, curved drooping blades, and curved vines', () => {
    const cfg = map3dData.props['inverted-overgrowth']
    const grassColor = map3dData.propMaterials.grass
    const deepColor = map3dData.propMaterials.grassDeep
    for (let seed = 250; seed <= 255; seed++) {
      const { look, plan } = makePropsRoom(seed, ['inverted-overgrowth'])
      const specs = propLayout(plan, look, look.seed)
      const squares = look.structure.filter((p) => p.kind === 'terrain' && p.id === 'inverted-overgrowth')
      expect(squares.length).toBeGreaterThan(0)

      const half = plan.n / 2
      for (const sqPiece of squares) {
        const sq = plan.sq[sqPiece.y * plan.n + sqPiece.x]
        const cx = sqPiece.x - half + 0.5
        const cz = sqPiece.y - half + 0.5
        const sqSpecs = specs.filter((s) => s.square[0] === sqPiece.x && s.square[1] === sqPiece.y)
        const rootMats = sqSpecs.filter((s) => s.part === 'root-mat')
        const blades = sqSpecs.filter((s) => s.part === 'blade')
        const vines = sqSpecs.filter((s) => s.part === 'vine' && s.shape === 'tube')
        const leaves = sqSpecs.filter((s) => s.part === 'leaf')

        expect(rootMats.length).toBeGreaterThanOrEqual(1)
        expect(Math.abs(rootMats[0].centre[1] - (sq.h + cfg.top))).toBeLessThanOrEqual(0.05)
        let matMinX = Infinity
        let matMaxX = -Infinity
        let matMinZ = Infinity
        let matMaxZ = -Infinity
        for (const mat of rootMats) {
          expect(mat.shape).toBe('octPrism')
          expect(mat.material).toBe('rootMat')
          const [hx, hz] = specHorizontalHalfSizes(mat)
          matMinX = Math.min(matMinX, mat.centre[0] - hx)
          matMaxX = Math.max(matMaxX, mat.centre[0] + hx)
          matMinZ = Math.min(matMinZ, mat.centre[2] - hz)
          matMaxZ = Math.max(matMaxZ, mat.centre[2] + hz)
        }
        expect(matMaxX - matMinX).toBeGreaterThanOrEqual(0.7 - 1e-6)
        expect(matMaxX - matMinX).toBeLessThanOrEqual(0.9 + 1e-6)
        expect(matMaxZ - matMinZ).toBeGreaterThanOrEqual(0.7 - 1e-6)
        expect(matMaxZ - matMinZ).toBeLessThanOrEqual(0.9 + 1e-6)

        expect(blades).toHaveLength(cfg.blades)
        expect(vines).toHaveLength(cfg.vines)
        expect(leaves).toHaveLength(cfg.vines * cfg.leavesPerVine)

        let edgeBlades = 0
        let maxSpread = 0
        for (const blade of blades) {
          expect(blade.shape).toBe('ribbon')
          expect(blade.material).toBe('grass')
          expect(blade.size[0]).toBeGreaterThanOrEqual(cfg.bladeWidth[0] - 1e-6)
          expect(blade.size[0]).toBeLessThanOrEqual(cfg.bladeWidth[1] + 1e-6)
          expect(blade.color).toEqual(grassColor)
          expect(blade.baseColor).toEqual(deepColor)

          const pts = blade.points ?? []
          expect(pts.length).toBeGreaterThanOrEqual(4)
          const horizSpan = Math.hypot(pts[pts.length - 1][0] - pts[0][0], pts[pts.length - 1][2] - pts[0][2])
          expect(horizSpan).toBeGreaterThanOrEqual(0.03)

          // Verify the horizontal offset varies non-linearly (curved droop, not a straight line).
          const p0 = new THREE.Vector3(...pts[0])
          const p1 = new THREE.Vector3(...pts[pts.length - 1])
          const pMid = new THREE.Vector3(...pts[Math.floor(pts.length / 2)])
          const line = new THREE.Line3(p0, p1)
          const closest = new THREE.Vector3()
          line.closestPointToPoint(pMid, false, closest)
          expect(pMid.distanceTo(closest)).toBeGreaterThan(0.005)

          let arcLen = 0
          for (let k = 1; k < pts.length; k++) {
            arcLen += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1], pts[k][2] - pts[k - 1][2])
          }
          expect(arcLen).toBeGreaterThanOrEqual(cfg.bladeLength[0] - 1e-4)
          expect(arcLen).toBeLessThanOrEqual(cfg.bladeLength[1] + 1e-4)

          const startRad = Math.hypot(pts[0][0] - cx, pts[0][2] - cz)
          if (startRad >= 0.22) edgeBlades++
          for (const [px, , pz] of pts) {
            maxSpread = Math.max(maxSpread, Math.abs(px - cx), Math.abs(pz - cz))
          }
        }
        expect(edgeBlades).toBeGreaterThan(blades.length * 0.5)
        expect(maxSpread).toBeGreaterThanOrEqual(0.35)

        for (const vine of vines) {
          const pts = vine.points ?? []
          const xs = pts.map((p) => p[0])
          const zs = pts.map((p) => p[2])
          const horizSpan = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs))
          expect(horizSpan).toBeGreaterThanOrEqual(0.04)
        }

        for (const leaf of leaves) {
          expect(leaf.size[0]).toBeGreaterThanOrEqual(cfg.leafSize[0] - 1e-6)
          expect(leaf.size[0]).toBeLessThanOrEqual(cfg.leafSize[1] + 1e-6)
        }

        for (const spec of sqSpecs) {
          if (spec.shape === 'tube') {
            const r = spec.tubeRadius ?? 0
            for (const [, py] of spec.points ?? []) {
              expect(py - r - sq.h).toBeGreaterThanOrEqual(cfg.lowest - 1e-6)
            }
          } else if (spec.shape === 'ribbon') {
            for (const [, py] of spec.points ?? []) {
              expect(py - sq.h).toBeGreaterThanOrEqual(cfg.lowest - 1e-6)
            }
          } else if (spec.shape === 'cone') {
            const { minY } = coneRotatedBounds(spec)
            expect(spec.centre[1] + minY - sq.h).toBeGreaterThanOrEqual(cfg.lowest - 1e-6)
          } else {
            const halfY = specVerticalHalfSize(spec)
            expect(spec.centre[1] - halfY - sq.h).toBeGreaterThanOrEqual(cfg.lowest - 1e-6)
          }
        }
      }
    }
  })

  it('gives nothing for terrain ids without props data', () => {
    const { look, plan } = makePropsRoom(260, ['tall-columns', 'narrow-catwalk', 'dead-end-alcoves'])
    expect(look.structure.length).toBeGreaterThan(0)
    expect(propLayout(plan, look, look.seed)).toEqual([])
  })

  it('builds meshes and lights for the four new features with proper G-buffer, shadow, and material settings and disposes cleanly', () => {
    const { look, plan } = makePropsRoom(270, FOUR_NEW_TERRAIN)
    const specs = propLayout(plan, look, look.seed)
    expect(specs.length).toBeGreaterThan(0)

    const props = new TerrainProps(specs)
    expect(props.group.children).toHaveLength(specs.length)

    for (let i = 0; i < specs.length; i++) {
      const spec = specs[i]
      const child = props.group.children[i]
      if (spec.shape === 'light') {
        expect(child).toBeInstanceOf(THREE.PointLight)
        expect((child as THREE.PointLight).castShadow).toBe(false)
        continue
      }

      if (spec.shape === 'glyph') {
        const glyphGroup = child as THREE.Group
        expect(glyphGroup).toBeInstanceOf(THREE.Group)
        expect(glyphGroup.userData.noGBuffer).toBe(true)
        expect(glyphGroup.children.length).toBeGreaterThanOrEqual(2)
        expect(glyphGroup.children.length).toBeLessThanOrEqual(4)
        for (const strokeChild of glyphGroup.children) {
          const strokeMesh = strokeChild as THREE.Mesh
          expect(strokeMesh).toBeInstanceOf(THREE.Mesh)
          const mat = strokeMesh.material as THREE.MeshStandardMaterial
          expect(mat).toBeInstanceOf(THREE.MeshStandardMaterial)
          expect(mat.toneMapped).toBe(true)
          expect(mat.polygonOffset).toBe(true)
          expect(mat.envMap).toBeNull()
          expect(strokeMesh.castShadow).toBe(false)
          expect(strokeMesh.userData.noGBuffer).toBe(true)
        }
        continue
      }

      const mesh = child as THREE.Mesh
      expect(mesh).toBeInstanceOf(THREE.Mesh)
      if (spec.material === 'rune') {
        const mat = mesh.material as THREE.MeshStandardMaterial
        expect(mat).toBeInstanceOf(THREE.MeshStandardMaterial)
        expect(mat.toneMapped).toBe(true)
        expect(mat.polygonOffset).toBe(true)
        expect(mat.envMap).toBeNull()
        expect(mesh.castShadow).toBe(false)
        expect(mesh.userData.noGBuffer).toBe(true)
      } else if (spec.material === 'glass') {
        const mat = mesh.material as THREE.MeshPhysicalMaterial
        expect(mat).toBeInstanceOf(THREE.MeshPhysicalMaterial)
        expect(mat.iridescence).toBe(1)
        expect(mat.iridescenceIOR).toBeCloseTo(map3dData.props['gate-glass-shards'].iridescenceIOR, 6)
        expect(mat.iridescenceThicknessRange).toEqual(map3dData.props['gate-glass-shards'].iridescenceThicknessRange)
        expect(mat.transparent).toBe(true)
        expect(mat.opacity).toBeCloseTo(map3dData.props['gate-glass-shards'].opacity, 6)
        expect(mat.flatShading).toBe(true)
        expect(mat.envMap).toBeInstanceOf(THREE.DataTexture)
        expect(mat.envMap?.mapping).toBe(THREE.EquirectangularReflectionMapping)
        expect(mat.envMap?.colorSpace).toBe(THREE.SRGBColorSpace)
        expect(mat.envMapIntensity).toBeCloseTo(map3dData.props['gate-glass-shards'].envMapIntensity, 6)
        expect(mat.emissive.r + mat.emissive.g + mat.emissive.b).toBe(0)
        expect(mesh.castShadow).toBe(true)
        expect(mesh.receiveShadow).toBe(true)
        expect(mesh.userData.noGBuffer).not.toBe(true)
      } else if (spec.material === 'stride') {
        const mat = mesh.material as THREE.ShaderMaterial
        expect(mat).toBeInstanceOf(THREE.ShaderMaterial)
        expect(mat.blending).toBe(THREE.NormalBlending)
        expect(mat.transparent).toBe(false)
        expect(mat.uniforms.uRimColor).toBeDefined()
        expect(mat.toneMapped).toBe(true)
        expect(mesh.castShadow).toBe(false)
        expect(mesh.userData.noGBuffer).toBe(true)
      } else if (spec.material === 'strideCrackle') {
        const mat = mesh.material as THREE.MeshBasicMaterial
        expect(mat).toBeInstanceOf(THREE.MeshBasicMaterial)
        expect(mat.blending).toBe(THREE.NormalBlending)
        expect(mat.toneMapped).toBe(true)
        expect(mesh.castShadow).toBe(false)
        expect(mesh.userData.noGBuffer).toBe(true)
      } else {
        const mat = mesh.material as THREE.MeshStandardMaterial
        expect(mat).toBeInstanceOf(THREE.MeshStandardMaterial)
        expect(mat.envMap).toBeNull()
        if (spec.material === 'grass') {
          expect(mat.side).toBe(THREE.DoubleSide)
          if (spec.shape === 'ribbon') {
            expect(mat.vertexColors).toBe(true)
            expect(mesh.geometry.getAttribute('color')).toBeDefined()
          }
        }
        expect(mat.emissive.r + mat.emissive.g + mat.emissive.b).toBe(0)
        expect(mesh.castShadow).toBe(true)
        expect(mesh.receiveShadow).toBe(true)
        expect(mesh.userData.noGBuffer).not.toBe(true)
      }
    }

    props.dispose()
    expect(props.group.children).toHaveLength(0)
  })
})

describe('TerrainProps flavor animations and material cloning', () => {
  it('returns false when no animated props are present and true when animated flavor specs are present', () => {
    const { look, plan } = makePropsRoom(280, ['broken-column-field', 'echoing-chamber', 'transit-rune-pair'])
    const staticSpecs = propLayout(plan, look, look.seed)
    const staticProps = new TerrainProps(staticSpecs)
    expect(staticProps.update(0)).toBe(false)
    expect(staticProps.update(1.25)).toBe(false)
    staticProps.dispose()

    const runeSpec: PropSpec = {
      id: 'breathing-runes',
      part: 'rune-breath',
      shape: 'box',
      centre: [0, 0.1, 0],
      size: [0.1, 0.01, 0.02],
      rotation: [0, 0, 0],
      material: 'rune',
      square: [1, 1],
      glow: 0.55,
    }
    const runeProps = new TerrainProps([runeSpec])
    expect(runeProps.update(0)).toBe(true)
    runeProps.dispose()

    const striderSpec: PropSpec = {
      id: 'flickering-strider',
      part: 'strider-body',
      shape: 'ellipsoid',
      centre: [0, 0.3, 0],
      size: [0.13, 0.19, 0.08],
      rotation: [0, 0, 0],
      material: 'stride',
      square: [1, 1],
      opacity: 0.36,
      glow: 0.45,
      facing: [0, 0, 1],
    }
    const striderProps = new TerrainProps([striderSpec])
    expect(striderProps.update(0)).toBe(true)
    striderProps.dispose()
  })

  it('clones animated materials so shared terrain materials stay unchanged and disposes clones cleanly', () => {
    const { look, plan } = makePropsRoom(281, ['pool-of-raw-stride-energy', 'transit-rune-pair'])
    const terrainSpecs = propLayout(plan, look, look.seed)
    const poolSpecIdx = terrainSpecs.findIndex((s) => s.id === 'pool-of-raw-stride-energy' && s.shape === 'disc')
    const transitRuneSpecIdx = terrainSpecs.findIndex((s) => s.id === 'transit-rune-pair' && s.shape === 'ring')
    expect(poolSpecIdx).toBeGreaterThanOrEqual(0)
    expect(transitRuneSpecIdx).toBeGreaterThanOrEqual(0)

    const striderSpec: PropSpec = {
      id: 'flickering-strider',
      part: 'strider-body',
      shape: 'ellipsoid',
      centre: [0, 0.3, 0],
      size: [0.13, 0.19, 0.08],
      rotation: [0, 0, 0],
      material: 'stride',
      square: [1, 1],
      opacity: 0.36,
      glow: 0.45,
      facing: [0, 0, 1],
    }
    const breathingRuneSpec: PropSpec = {
      id: 'breathing-runes',
      part: 'rune-breath',
      shape: 'box',
      centre: [0, 0.1, 0],
      size: [0.12, 0.005, 0.015],
      rotation: [0, 0, 0],
      material: 'rune',
      square: [1, 2],
      glow: terrainSpecs[transitRuneSpecIdx].glow,
    }
    const beaconLensSpec: PropSpec = {
      id: 'survey-beacon',
      part: 'beacon-lens',
      shape: 'cylinder',
      centre: [0, 0.2, 0],
      size: [0.1, 0.02, 0.1],
      rotation: [0, 0, 0],
      material: 'beaconLens',
      square: [1, 3],
      glow: 1.2,
    }

    const combined = [...terrainSpecs, striderSpec, breathingRuneSpec, beaconLensSpec]
    const props = new TerrainProps(combined)

    const poolMesh = props.group.children[poolSpecIdx] as THREE.Mesh
    const poolMat = poolMesh.material as THREE.ShaderMaterial
    const transitRuneMesh = props.group.children[transitRuneSpecIdx] as THREE.Mesh
    const transitRuneMat = transitRuneMesh.material as THREE.MeshStandardMaterial
    const transitEmissiveBefore = transitRuneMat.emissive.clone()

    const striderMesh = props.group.children[terrainSpecs.length] as THREE.Mesh
    const striderMat = striderMesh.material as THREE.MeshStandardMaterial
    const breathMesh = props.group.children[terrainSpecs.length + 1] as THREE.Mesh
    const breathMat = breathMesh.material as THREE.MeshStandardMaterial
    const beaconMesh = props.group.children[terrainSpecs.length + 2] as THREE.Mesh
    const beaconMat = beaconMesh.material as THREE.MeshStandardMaterial

    expect(striderMat).not.toBe(poolMat)
    expect(breathMat).not.toBe(transitRuneMat)

    const striderDispose = vi.spyOn(striderMat, 'dispose')
    const breathDispose = vi.spyOn(breathMat, 'dispose')
    const beaconDispose = vi.spyOn(beaconMat, 'dispose')

    const striderPeriod = map3dData.flavorProps['flickering-strider'].animPeriod
    props.update(striderPeriod * 0.78)
    expect(striderMat.opacity).toBeCloseTo(0, 5)
    expect(poolMat.opacity).toBe(1)
    expect(transitRuneMat.emissive.r).toBeCloseTo(transitEmissiveBefore.r, 6)
    expect(transitRuneMat.emissive.g).toBeCloseTo(transitEmissiveBefore.g, 6)
    expect(transitRuneMat.emissive.b).toBeCloseTo(transitEmissiveBefore.b, 6)

    props.dispose()
    expect(striderDispose).toHaveBeenCalledTimes(1)
    expect(breathDispose).toHaveBeenCalledTimes(1)
    expect(beaconDispose).toHaveBeenCalledTimes(1)
  })
})
