import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import map3dData from '../../data/map-3d.json'
import { buildStone } from '../plan/build'
import { columnFaces, FACES } from '../plan/faces'
import type { Plan, Sq } from '../plan/layout'
import { GOLD, groutGold } from '../plan/veins'
import { reviewLook } from '../review/room'
import { shotById, shotLook } from '../review/shots'
import { buildRoomParts, type RoomParts } from '../plan/stoneBuild'
import { buildGeometry, ColumnField, drumKind, stairDownDir } from './field'
import { MOTION, waveDuration, waveStart } from './motion'

function makeMediumStone() {
  return buildStone(
    reviewLook({
      seed: 303,
      floor: 1,
      shape: 'tiered-stair',
      size: 'medium',
      elevation: 1,
      lighting: 'dim-seam-light',
      terrain: [],
    }),
  )
}

function compileMaterial(mat: THREE.Material, includeFragment: boolean) {
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: ['#include <defaultnormal_vertex>', '#include <begin_vertex>'].join('\n'),
    fragmentShader: includeFragment
      ? [
          '#include <color_fragment>',
          '#include <roughnessmap_fragment>',
          '#include <normal_fragment_maps>',
          '#include <metalnessmap_fragment>',
          '#include <emissivemap_fragment>',
          '#include <opaque_fragment>',
          '#include <fog_fragment>',
        ].join('\n')
      : '',
  }
  mat.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
  return shader
}

describe('basalt column drum geometry', () => {
  const stone = makeMediumStone()
  const kindOf = (c: (typeof stone.cells)[number]) => drumKind(c, stone.plan)
  const walkable = (c: (typeof stone.cells)[number]) => kindOf(c) === 'walk'
  const faces = columnFaces(stone.cells, walkable, FACES, true, kindOf)

  it('matches plain single-drum geometry when maxDrums is 0 and keeps top/chamfer vertices identical at maxDrums 4', () => {
    const drum0Faces = faces.map((f) => ({ ...f, drums: f.drums.slice(0, 1) }))
    const g0 = buildGeometry(stone.cells, faces, 0)
    const gPlain = buildGeometry(stone.cells, drum0Faces, 4)
    const g4 = buildGeometry(stone.cells, faces, 4)
    try {
      expect(g0.getAttribute('position').count).toBe(gPlain.getAttribute('position').count)

      const extractTopAndChamfer = (g: THREE.BufferGeometry) => {
        const pos = g.getAttribute('position')
        const nor = g.getAttribute('normal')
        const aK = g.getAttribute('aK')
        const aDy = g.getAttribute('aDy')
        const aRimDy = g.getAttribute('aRimDy')
        const aFace = g.getAttribute('aFace')
        const out: number[] = []
        for (let i = 0; i < aK.count; i++) {
          if (aK.getX(i) < 1.5) {
            out.push(
              pos.getX(i),
              pos.getY(i),
              pos.getZ(i),
              nor.getX(i),
              nor.getY(i),
              nor.getZ(i),
              aK.getX(i),
              aDy.getX(i),
              aRimDy.getX(i),
              aFace.getX(i),
            )
          }
        }
        return out
      }

      const top0 = extractTopAndChamfer(g0)
      const top4 = extractTopAndChamfer(g4)
      expect(top0.length).toBeGreaterThan(0)
      expect(top4.length).toBe(top0.length)
      let maxDiff = 0
      for (let i = 0; i < top0.length; i++) maxDiff = Math.max(maxDiff, Math.abs(top4[i] - top0[i]))
      expect(maxDiff).toBeLessThan(1e-6)
    } finally {
      g0.dispose()
      gPlain.dispose()
      g4.dispose()
    }
  })

  it('increases vertex count at maxDrums 4 while staying under 4x the maxDrums 0 count for a medium room', () => {
    const g0 = buildGeometry(stone.cells, faces, 0)
    const g4 = buildGeometry(stone.cells, faces, 4)
    try {
      const c0 = g0.getAttribute('position').count
      const c4 = g4.getAttribute('position').count
      expect(c4).toBeGreaterThan(c0)
      expect(c4).toBeLessThan(c0 * 4)
    } finally {
      g0.dispose()
      g4.dispose()
    }
  })

  it('places every aK = 3 break vertex below its chamfer dy by at least the planned break depth', () => {
    const g4 = buildGeometry(stone.cells, faces, 4)
    try {
      const aK = g4.getAttribute('aK')
      const aCell = g4.getAttribute('aCell')
      const aDy = g4.getAttribute('aDy')
      const aRimDy = g4.getAttribute('aRimDy')
      const faceByCellId = new Map<number, (typeof faces)[number]>()
      for (let i = 0; i < stone.cells.length; i++) {
        faceByCellId.set(stone.cells[i].i, faces[i])
      }

      let breakVerts = 0
      const cellsReachingFullBreak = new Set<number>()
      for (let i = 0; i < aK.count; i++) {
        if (Math.abs(aK.getX(i) - 3) > 1e-4) continue
        breakVerts++
        const ci = Math.round(aCell.getX(i))
        const face = faceByCellId.get(ci)
        expect(face).toBeDefined()
        const firstBreak = face!.drums[1]
        expect(firstBreak).toBeDefined()
        const dropBelowChamfer = aRimDy.getX(i) - aDy.getX(i)
        expect(dropBelowChamfer).toBeGreaterThanOrEqual(firstBreak.depth - firstBreak.notch - 1e-6)
        if (dropBelowChamfer >= firstBreak.depth - 1e-6) {
          cellsReachingFullBreak.add(ci)
        }
      }
      expect(breakVerts).toBeGreaterThan(0)
      expect(cellsReachingFullBreak.size).toBeGreaterThan(0)
    } finally {
      g4.dispose()
    }
  }, 20000)

  it('classifies playable cells as walk, wall squares as wall, and cells with sx < 0 as outside', () => {
    const { n, sq } = stone.plan
    let walkCount = 0
    let wallCount = 0
    let outsideCount = 0

    for (const c of stone.cells) {
      const k = drumKind(c, stone.plan)
      if (c.sx < 0 || c.sy < 0) {
        expect(k).toBe('outside')
        outsideCount++
        continue
      }
      const s = sq[c.sy * n + c.sx]
      if (s.kind === 'wall') {
        expect(k).toBe('wall')
        wallCount++
      } else if (
        s.kind !== 'void' &&
        !(s.kind === 'block' && s.top - s.h > 1.2) &&
        !s.wallish &&
        c.sx > 0 &&
        c.sy > 0 &&
        c.sx < n - 1 &&
        c.sy < n - 1
      ) {
        expect(k).toBe('walk')
        walkCount++
      }
    }

    expect(walkCount).toBeGreaterThan(0)
    expect(wallCount).toBeGreaterThan(0)
    expect(outsideCount).toBeGreaterThan(0)
  })

  it('compiles field, depth, and normal materials with v24 cache keys and toggles painted joints with maxDrums', () => {
    const fieldWithDrums = new ColumnField(stone, {}, { surface: true, chips: true, grout: true, gold: false, maxDrums: 4 })
    const fieldPlain = new ColumnField(stone, {}, { surface: true, chips: true, grout: true, gold: false, maxDrums: 0 })
    try {
      const mainMat = fieldWithDrums.mesh.material as THREE.MeshStandardMaterial
      const depthMat = fieldWithDrums.mesh.customDepthMaterial as THREE.MeshDepthMaterial
      const normalMat = fieldWithDrums.normalMaterial

      expect(mainMat.customProgramCacheKey()).toContain('basalt-field-v24')
      expect(depthMat.customProgramCacheKey()).toBe('basalt-field-depth-v7')
      expect(normalMat.customProgramCacheKey()).toBe('basalt-field-normal-v7')

      const mainShader = compileMaterial(mainMat, true)
      const depthShader = compileMaterial(depthMat, false)
      const normalShader = compileMaterial(normalMat, false)

      for (const s of [mainShader, depthShader, normalShader]) {
        expect(s.vertexShader).toContain('attribute float aRimDy;')
        expect(s.vertexShader).toContain('max(aDy, -A.y)')
        expect(s.vertexShader).toContain('topY + aRimDy - transformed.y')
      }

      expect(mainShader.uniforms.uJointDarkness.value).toBe(0)

      const plainShader = compileMaterial(fieldPlain.mesh.material as THREE.MeshStandardMaterial, true)
      expect(plainShader.uniforms.uJointDarkness.value).toBe(FACES.sideJoints!.darkness)
    } finally {
      fieldWithDrums.dispose()
      fieldPlain.dispose()
    }
  })

  it('marks aGoldEdge only on chamfer and drum-0 side triangles of listed grout gold cells', () => {
    const groutEdges = groutGold(stone, GOLD)
    expect(groutEdges.length).toBeGreaterThan(0)
    const listedCellIds = new Set(groutEdges.map((e) => stone.cells[e.cell].i))

    const gPlain = buildGeometry(stone.cells, faces, 0, groutEdges)
    const gDrums = buildGeometry(stone.cells, faces, 4, groutEdges)
    try {
      for (const g of [gPlain, gDrums]) {
        const pos = g.getAttribute('position')
        const aGoldEdge = g.getAttribute('aGoldEdge')
        expect(aGoldEdge).toBeDefined()
        expect(aGoldEdge.itemSize).toBe(1)
        expect(aGoldEdge.count).toBe(pos.count)
        let ones = 0
        for (let i = 0; i < aGoldEdge.count; i++) {
          const v = aGoldEdge.getX(i)
          expect(v === 0 || v === 1).toBe(true)
          if (v === 1) ones++
        }
        expect(ones).toBeGreaterThan(0)
      }

      // Single-drum build: every marked vertex is on a chamfer (aFace = 1) or drum-0 side (|aFace| >= 2, aK < 2.5).
      {
        const aGoldEdge = gPlain.getAttribute('aGoldEdge')
        const aFace = gPlain.getAttribute('aFace')
        const aK = gPlain.getAttribute('aK')
        const aCell = gPlain.getAttribute('aCell')
        for (let i = 0; i < aGoldEdge.count; i++) {
          if (aGoldEdge.getX(i) !== 1) continue
          const f = aFace.getX(i)
          const k = aK.getX(i)
          const isChamfer = Math.abs(f - 1) < 1e-4 && k < 1.5
          const isDrum0Side = Math.abs(f) >= 2 - 1e-4 && k < 2.5
          expect(isChamfer || isDrum0Side).toBe(true)
          expect(listedCellIds.has(Math.round(aCell.getX(i)))).toBe(true)
        }
      }

      // Multi-drum build: every marked triangle is a chamfer (not a notch) or drum-0 side (not a deeper drum).
      {
        const aGoldEdge = gDrums.getAttribute('aGoldEdge')
        const aFace = gDrums.getAttribute('aFace')
        const aK = gDrums.getAttribute('aK')
        const aCell = gDrums.getAttribute('aCell')
        for (let i = 0; i < aGoldEdge.count; i += 3) {
          const g0 = aGoldEdge.getX(i)
          const g1 = aGoldEdge.getX(i + 1)
          const g2 = aGoldEdge.getX(i + 2)
          expect(g1).toBe(g0)
          expect(g2).toBe(g0)
          if (g0 !== 1) continue
          const f = aFace.getX(i)
          const ks = [aK.getX(i), aK.getX(i + 1), aK.getX(i + 2)]
          const isChamfer = Math.abs(f - 1) < 1e-4 && ks.every((k) => k < 1.5)
          const isDrum0Side = Math.abs(f) >= 2 - 1e-4 && ks.some((k) => Math.abs(k - 1) < 1e-4)
          expect(isChamfer || isDrum0Side).toBe(true)
          for (let j = 0; j < 3; j++) {
            expect(listedCellIds.has(Math.round(aCell.getX(i + j)))).toBe(true)
          }
        }
      }
    } finally {
      gPlain.dispose()
      gDrums.dispose()
    }
  }, 20000)

  it('sets all aGoldEdge to 0 and keeps positions identical when no grout edges are passed', () => {
    const groutEdges = groutGold(stone, GOLD)
    const gWithout = buildGeometry(stone.cells, faces, 4)
    const gWith = buildGeometry(stone.cells, faces, 4, groutEdges)
    try {
      const aGoldEdge = gWithout.getAttribute('aGoldEdge')
      expect(aGoldEdge).toBeDefined()
      for (let i = 0; i < aGoldEdge.count; i++) {
        expect(aGoldEdge.getX(i)).toBe(0)
      }

      const p0 = gWithout.getAttribute('position')
      const p1 = gWith.getAttribute('position')
      expect(p0.count).toBe(p1.count)
      for (let i = 0; i < p0.count; i++) {
        expect(p0.getX(i)).toBe(p1.getX(i))
        expect(p0.getY(i)).toBe(p1.getY(i))
        expect(p0.getZ(i)).toBe(p1.getZ(i))
      }
    } finally {
      gWithout.dispose()
      gWith.dispose()
    }
  }, 20000)

  it('compiles field, depth, and normal materials with gold enabled and exposes grout gold and min-pixel uniforms', () => {
    const field = new ColumnField(stone, {}, { surface: true, chips: true, grout: true, gold: true, maxDrums: 4 })
    try {
      const mainMat = field.mesh.material as THREE.MeshStandardMaterial
      const depthMat = field.mesh.customDepthMaterial as THREE.MeshDepthMaterial
      const normalMat = field.normalMaterial

      const mainShader = compileMaterial(mainMat, true)
      const depthShader = compileMaterial(depthMat, false)
      const normalShader = compileMaterial(normalMat, false)

      for (const s of [mainShader, depthShader, normalShader]) {
        expect(s.vertexShader).toContain('attribute float aGoldEdge;')
        expect(s.vertexShader).toContain('vGoldEdge = aGoldEdge;')
      }
      expect(mainShader.fragmentShader).toContain('uGoldGroutGlow')
      expect(mainShader.fragmentShader).toContain('uGoldMinPx')
      expect(mainShader.uniforms.uGoldGroutGlow).toBeDefined()
      expect(mainShader.uniforms.uGoldGroutWidth).toBeDefined()
      expect(mainShader.uniforms.uGoldGroutColorMix).toBeDefined()
      expect(mainShader.uniforms.uGoldMinPx).toBeDefined()
    } finally {
      field.dispose()
    }
  })

  it('makes gold wider, brighter and more side-veined in a boss arena only', () => {
    const detail = { surface: true, chips: true, grout: true, gold: true, maxDrums: 4 }
    const uniformsOf = (st: typeof stone) => {
      const f = new ColumnField(st, {}, detail)
      const shader = compileMaterial(f.mesh.material as THREE.MeshStandardMaterial, true)
      const out = {
        width: shader.uniforms.uGoldWidth.value as number,
        rest: shader.uniforms.uGoldRestGlow.value as number,
        grout: shader.uniforms.uGoldGroutGlow.value as number,
      }
      f.dispose()
      return out
    }
    const ordinary = uniformsOf({ ...stone, boss: false })
    const boss = uniformsOf({ ...stone, boss: true })
    expect(ordinary.width).toBeCloseTo(map3dData.gold.width, 9)
    expect(boss.width).toBeCloseTo(map3dData.gold.width * map3dData.gold.boss.widthMult, 9)
    expect(boss.rest).toBeGreaterThan(ordinary.rest)
    expect(boss.grout).toBeGreaterThan(ordinary.grout)
  })

  it('returns null from stairDownDir for non-stair cells and consistent unit downhill vectors on R3 stair cells', () => {
    const r3Stone = buildStone(shotLook(shotById('r3')!))
    const { n, sq } = r3Stone.plan
    const dirs: [number, number][] = []
    let nonStairChecked = 0

    for (const c of r3Stone.cells) {
      const s = c.sx >= 0 && c.sy >= 0 ? sq[c.sy * n + c.sx] : null
      const d = stairDownDir(c, r3Stone.plan)
      if (!s?.stair) {
        expect(d).toBeNull()
        nonStairChecked++
      } else if (d) {
        const len = Math.sqrt(d[0] * d[0] + d[1] * d[1])
        expect(len).toBeCloseTo(1, 5)
        dirs.push(d)
      }
    }

    expect(nonStairChecked).toBeGreaterThan(0)
    expect(dirs.length).toBeGreaterThan(0)

    let totalPairs = 0
    let alignedPairs = 0
    for (let i = 0; i < dirs.length; i++) {
      for (let j = i + 1; j < dirs.length; j++) {
        totalPairs++
        const dot = dirs[i][0] * dirs[j][0] + dirs[i][1] * dirs[j][1]
        if (dot > 0.5) alignedPairs++
      }
    }
    expect(totalPairs).toBeGreaterThan(0)
    expect(alignedPairs / totalPairs).toBeGreaterThanOrEqual(0.9)

    // Neighbor-h fallback when plan.stairRise is absent.
    const sq3: Sq[] = Array.from({ length: 9 }, () => ({ kind: 'floor', h: 1, top: 1, arch: false }))
    sq3[1 * 3 + 1].stair = true
    sq3[0 * 3 + 1].h = 2
    sq3[2 * 3 + 1].h = 0
    sq3[1 * 3 + 0].kind = 'wall'
    sq3[1 * 3 + 0].h = 0
    const fallbackPlan: Plan = {
      n: 3,
      sq: sq3,
      doors: [],
      entry: [],
      entrySide: 'south',
      routes: {},
      unreachable: [],
      carved: 0,
      hanging: [],
    }
    const dir = stairDownDir({ sx: 1, sy: 1, x: 0, z: 0 }, fallbackPlan)
    expect(dir).toEqual([0, 1])
    expect(stairDownDir({ sx: 0, sy: 1, x: -1, z: 0 }, fallbackPlan)).toBeNull()
  })

  it('keeps stair tread top vertices flat (same dy plane as without nosing) and passes aNose and uTreadNoseLighten to shader', () => {
    const r3Stone = buildStone(shotLook(shotById('r3')!))
    const r3Kind = (c: (typeof r3Stone.cells)[number]) => drumKind(c, r3Stone.plan)
    const r3Walk = (c: (typeof r3Stone.cells)[number]) => r3Kind(c) === 'walk'
    const stairCellIds = new Set<number>()
    for (const c of r3Stone.cells) {
      if (c.sx >= 0 && c.sy >= 0 && r3Stone.plan.sq[c.sy * r3Stone.plan.n + c.sx]?.stair) {
        stairCellIds.add(c.i)
      }
    }
    expect(stairCellIds.size).toBeGreaterThan(0)

    // With floorTilt = 0, k=0 vertices keep the exact same dy as without nosing.
    const flatCfg = { ...FACES, floorTilt: 0 }
    const flatBaseFaces = columnFaces(r3Stone.cells, r3Walk, flatCfg, true, r3Kind)
    const flatNoseFaces = columnFaces(r3Stone.cells, r3Walk, flatCfg, true, r3Kind, (c) => stairDownDir(c, r3Stone.plan))
    const gFlatBase = buildGeometry(r3Stone.cells, flatBaseFaces, 4)
    const gFlatNose = buildGeometry(r3Stone.cells, flatNoseFaces, 4)
    try {
      const kBase = gFlatBase.getAttribute('aK')
      const dyBase = gFlatBase.getAttribute('aDy')
      const kNose = gFlatNose.getAttribute('aK')
      const dyNose = gFlatNose.getAttribute('aDy')
      const cNose = gFlatNose.getAttribute('aCell')
      expect(kNose.count).toBe(kBase.count)
      for (let i = 0; i < kNose.count; i++) {
        if (kNose.getX(i) < 0.5 && stairCellIds.has(Math.round(cNose.getX(i)))) {
          expect(Math.abs(dyNose.getX(i) - dyBase.getX(i))).toBeLessThan(1e-6)
        }
      }
    } finally {
      gFlatBase.dispose()
      gFlatNose.dispose()
    }

    // With default FACES, tread top vertices stay on the un-dropped top plane and aNose marks only stair top/chamfer.
    const baseFaces = columnFaces(r3Stone.cells, r3Walk, FACES, true, r3Kind)
    const noseFaces = columnFaces(r3Stone.cells, r3Walk, FACES, true, r3Kind, (c) => stairDownDir(c, r3Stone.plan))
    const gBase = buildGeometry(r3Stone.cells, baseFaces, 4)
    const gNose = buildGeometry(r3Stone.cells, noseFaces, 4)
    const faceById = new Map<number, (typeof noseFaces)[number]>()
    const cellById = new Map<number, (typeof r3Stone.cells)[number]>()
    for (let i = 0; i < r3Stone.cells.length; i++) {
      faceById.set(r3Stone.cells[i].i, noseFaces[i])
      cellById.set(r3Stone.cells[i].i, r3Stone.cells[i])
    }
    try {
      const pos = gNose.getAttribute('position')
      const aK = gNose.getAttribute('aK')
      const aCell = gNose.getAttribute('aCell')
      const aDy = gNose.getAttribute('aDy')
      const dyBase = gBase.getAttribute('aDy')
      const aNose = gNose.getAttribute('aNose')
      expect(aNose).toBeDefined()
      let positiveStairNose = 0
      const maxTiltDelta = FACES.floorTilt * FACES.treadNosing!.width + 1e-6
      for (let i = 0; i < aK.count; i++) {
        const ci = Math.round(aCell.getX(i))
        const k = aK.getX(i)
        const nose = aNose.getX(i)
        const isStair = stairCellIds.has(ci)
        if (!isStair || k >= 1.5) {
          expect(nose).toBe(0)
        } else if (nose > 0) {
          positiveStairNose++
        }
        if (isStair && k < 0.5) {
          const cell = cellById.get(ci)!
          const face = faceById.get(ci)!
          const planeDy = face.tilt[0] * (pos.getX(i) - cell.x) + face.tilt[1] * (pos.getZ(i) - cell.z)
          expect(Math.abs(aDy.getX(i) - planeDy)).toBeLessThan(1e-6)
          expect(Math.abs(aDy.getX(i) - dyBase.getX(i))).toBeLessThan(maxTiltDelta)
        }
      }
      expect(positiveStairNose).toBeGreaterThan(0)
    } finally {
      gBase.dispose()
      gNose.dispose()
    }

    const field = new ColumnField(r3Stone, {}, { surface: true, chips: true, grout: true, gold: false, maxDrums: 4 })
    try {
      const mainShader = compileMaterial(field.mesh.material as THREE.MeshStandardMaterial, true)
      expect(mainShader.vertexShader).toContain('attribute float aNose;')
      expect(mainShader.vertexShader).toContain('vNose = aNose;')
      expect(mainShader.fragmentShader).toContain('uTreadNoseLighten')
      expect(mainShader.uniforms.uTreadNoseLighten.value).toBe(FACES.treadNosing!.lighten)
    } finally {
      field.dispose()
    }
  })

  it('compiles DETAIL_TINTS and fills paver tint uniforms from map-3d.json with distinct cache keys', () => {
    const fieldWith = new ColumnField(
      stone,
      {},
      { surface: true, chips: true, grout: true, gold: false, paverTints: true, maxDrums: 0 },
    )
    const fieldWithout = new ColumnField(
      stone,
      {},
      { surface: true, chips: true, grout: true, gold: false, paverTints: false, maxDrums: 0 },
    )
    try {
      const matWith = fieldWith.mesh.material as THREE.MeshStandardMaterial
      const matWithout = fieldWithout.mesh.material as THREE.MeshStandardMaterial

      expect(matWith.defines?.DETAIL_TINTS).toBe(1)
      expect(matWithout.defines?.DETAIL_TINTS).toBeUndefined()
      expect(matWith.customProgramCacheKey()).not.toBe(matWithout.customProgramCacheKey())

      const shaderWith = compileMaterial(matWith, true)
      expect(shaderWith.fragmentShader).toContain('DETAIL_TINTS')
      expect(shaderWith.fragmentShader).toContain('uPaverTints')
      expect(shaderWith.fragmentShader).toContain('uPaverWeights')
      expect(shaderWith.fragmentShader).toContain('uPaverStrengths')
      expect(shaderWith.fragmentShader).toContain('uPaverCloud')
      expect(shaderWith.fragmentShader).toContain('uPaverCloudScale')

      const cfg = map3dData.faces.paverTints
      const tints = shaderWith.uniforms.uPaverTints.value as THREE.Vector3[]
      expect(tints).toHaveLength(4)
      for (let i = 0; i < 4; i++) {
        expect(tints[i].x).toBeCloseTo(cfg.tints[i].color[0], 9)
        expect(tints[i].y).toBeCloseTo(cfg.tints[i].color[1], 9)
        expect(tints[i].z).toBeCloseTo(cfg.tints[i].color[2], 9)
      }

      const totalWeight = cfg.tints.reduce((acc, t) => acc + t.weight, 0)
      const weights = shaderWith.uniforms.uPaverWeights.value as THREE.Vector4
      expect(weights.x).toBeCloseTo(cfg.tints[0].weight / totalWeight, 9)
      expect(weights.y).toBeCloseTo((cfg.tints[0].weight + cfg.tints[1].weight) / totalWeight, 9)
      expect(weights.z).toBeCloseTo(
        (cfg.tints[0].weight + cfg.tints[1].weight + cfg.tints[2].weight) / totalWeight,
        9,
      )
      expect(weights.w).toBeCloseTo(1, 9)

      const strengths = shaderWith.uniforms.uPaverStrengths.value as THREE.Vector3
      expect(strengths.x).toBeCloseTo(cfg.floorStrength, 9)
      expect(strengths.y).toBeCloseTo(cfg.wallTopStrength, 9)
      expect(strengths.z).toBeCloseTo(cfg.wallSideStrength, 9)
      expect(shaderWith.uniforms.uPaverCloud.value).toBeCloseTo(cfg.cloud, 9)
      expect(shaderWith.uniforms.uPaverCloudScale.value).toBeCloseTo(cfg.cloudScale, 9)
      expect(shaderWith.uniforms.uGridChamfer.value).toBeCloseTo(map3dData.faces.gridChamfer, 9)
    } finally {
      fieldWith.dispose()
      fieldWithout.dispose()
    }
  })
})

describe('ColumnField motion API', () => {
  it('animates a raised column via wave, updates topAt mid-way, and fires onLand once on finish', () => {
    const stone = makeMediumStone()
    const field = new ColumnField(stone, {}, { surface: true, chips: true, grout: true, gold: false, maxDrums: 0 })
    try {
      const baseTops = Float32Array.from(stone.tops)
      field.snap(baseTops)
      expect(field.busy).toBe(false)
      expect(field.update(0)).toBe(false)

      const targetIdx = 0
      const cell = stone.cells[targetIdx]
      const oldTop = baseTops[targetIdx]
      const newTop = oldTop + 2
      const nextTops = Float32Array.from(baseTops)
      nextTops[targetIdx] = newTop

      const landed: { cellIdx: number; drop: number }[] = []
      field.onLand = (cellIdx, drop) => landed.push({ cellIdx, drop })

      const total = field.wave(nextTops, 1, { x: cell.x, z: cell.z }, { ripple: true })
      expect(total).toBeGreaterThan(0)
      expect(field.busy).toBe(true)

      const mid = waveStart(0, cell.r2, 1) + 0.15
      expect(field.update(mid)).toBe(true)
      expect(field.busy).toBe(true)
      expect(field.topAt(targetIdx)).toBeGreaterThan(oldTop)
      expect(field.topAt(targetIdx)).toBeLessThan(newTop)
      expect(landed).toEqual([])

      expect(field.update(1 + total)).toBe(false)
      expect(field.busy).toBe(false)
      expect(field.topAt(targetIdx)).toBe(newTop)
      expect(landed).toEqual([{ cellIdx: targetIdx, drop: 2 }])
      expect(field.update(2 + total)).toBe(false)
    } finally {
      field.dispose()
    }
  })

  it('snaps immediately on instant wave and returns 0 when nothing moves', () => {
    const stone = makeMediumStone()
    const field = new ColumnField(stone, {}, { surface: true, chips: true, grout: true, gold: false, maxDrums: 0 })
    try {
      const baseTops = Float32Array.from(stone.tops)
      field.snap(baseTops)
      expect(field.wave(baseTops, 1, { x: 0, z: 0 }, { ripple: false })).toBe(0)
      expect(field.busy).toBe(false)

      const nextTops = Float32Array.from(baseTops)
      nextTops[0] += 3
      expect(field.wave(nextTops, 2, { x: 0, z: 0 }, { instant: true })).toBe(0)
      expect(field.busy).toBe(false)
      expect(field.topAt(0)).toBe(nextTops[0])
    } finally {
      field.dispose()
    }
  })

  it('drops columns to floor and raises them back with a later wave', () => {
    const stone = makeMediumStone()
    const field = new ColumnField(stone, {}, { surface: true, chips: true, grout: true, gold: false, maxDrums: 0 })
    try {
      const baseTops = Float32Array.from(stone.tops)
      field.snap(baseTops)

      const landed: number[] = []
      field.onLand = (cellIdx) => landed.push(cellIdx)

      const dropIdxs = [0, 1, 2]
      const origin = { x: stone.cells[0].x, z: stone.cells[0].z }
      const dropDur = field.drop(dropIdxs, 1, origin)
      expect(dropDur).toBeGreaterThan(0)
      expect(field.busy).toBe(true)

      expect(field.update(1 + dropDur * 0.5)).toBe(true)
      expect(field.update(1 + dropDur)).toBe(false)
      expect(field.busy).toBe(false)
      for (const idx of dropIdxs) {
        expect(field.topAt(idx)).toBe(MOTION.drop.floor)
      }
      expect(landed).toEqual([])

      const waveDur = field.wave(baseTops, 10, origin, { ripple: false })
      expect(waveDur).toBeGreaterThan(0)
      expect(field.update(10 + waveDur)).toBe(false)
      expect(field.busy).toBe(false)
      for (const idx of dropIdxs) {
        expect(field.topAt(idx)).toBe(baseTops[idx])
      }
      expect(landed).toEqual(dropIdxs)
    } finally {
      field.dispose()
    }
  })

  it('tracks shake duration and clears all motion on snap', () => {
    const stone = makeMediumStone()
    const field = new ColumnField(stone, {}, { surface: true, chips: true, grout: true, gold: false, maxDrums: 0 })
    try {
      const baseTops = Float32Array.from(stone.tops)
      field.snap(baseTops)

      field.shake([0], 1, 0.5)
      expect(field.busy).toBe(true)
      expect(field.update(1.2)).toBe(true)
      expect(field.update(1.5)).toBe(false)
      expect(field.busy).toBe(false)

      const nextTops = Float32Array.from(baseTops)
      nextTops[0] += 2
      field.wave(nextTops, 5, { x: 0, z: 0 })
      expect(field.busy).toBe(true)

      field.snap(baseTops)
      expect(field.busy).toBe(false)
      expect(field.update(6)).toBe(false)
      expect(field.topAt(0)).toBe(baseTops[0])
    } finally {
      field.dispose()
    }
  })

  it('lands a changed column with waveWith all-zero delays and fires onLand once', () => {
    const stone = makeMediumStone()
    const field = new ColumnField(stone, {}, { surface: true, chips: true, grout: true, gold: false, maxDrums: 0 })
    try {
      const baseTops = Float32Array.from(stone.tops)
      field.snap(baseTops)

      const delay = new Float32Array(stone.cells.length)
      const ripple = new Float32Array(stone.cells.length)
      const nextTops = Float32Array.from(baseTops)
      const oldTop = baseTops[0]
      const newTop = oldTop + 2
      nextTops[0] = newTop

      const landed: { cellIdx: number; drop: number }[] = []
      field.onLand = (cellIdx, drop) => landed.push({ cellIdx, drop })

      const total = field.waveWith(nextTops, 1, { delay, ripple })
      const expectedDur = waveDuration(stone.cells[0].r1)
      expect(total).toBeCloseTo(expectedDur, 5)
      expect(field.busy).toBe(true)

      expect(field.update(1 + expectedDur * 0.5)).toBe(true)
      expect(field.topAt(0)).toBeGreaterThan(oldTop)
      expect(landed).toEqual([])

      expect(field.update(1 + total)).toBe(false)
      expect(field.busy).toBe(false)
      expect(field.topAt(0)).toBe(newTop)
      expect(landed).toEqual([{ cellIdx: 0, drop: 2 }])
    } finally {
      field.dispose()
    }
  })

  it('dips and restores an unchanged column with a negative ripple without firing onLand', () => {
    const stone = makeMediumStone()
    const field = new ColumnField(stone, {}, { surface: true, chips: true, grout: true, gold: false, maxDrums: 0 })
    try {
      const baseTops = Float32Array.from(stone.tops)
      field.snap(baseTops)

      const delay = new Float32Array(stone.cells.length)
      const ripple = new Float32Array(stone.cells.length)
      ripple[0] = -0.5

      const landed: { cellIdx: number; drop: number }[] = []
      field.onLand = (cellIdx, drop) => landed.push({ cellIdx, drop })

      const total = field.waveWith(baseTops, 1, { delay, ripple })
      expect(total).toBeGreaterThan(0)
      expect(field.busy).toBe(true)

      const dur = waveDuration(stone.cells[0].r1)
      expect(field.update(1 + dur * 0.5)).toBe(true)
      expect(field.topAt(0)).toBeCloseTo(baseTops[0] - 0.5, 5)
      expect(field.topAt(0)).toBeLessThan(baseTops[0])

      expect(field.update(1 + total)).toBe(false)
      expect(field.busy).toBe(false)
      expect(field.topAt(0)).toBeCloseTo(baseTops[0], 5)
      expect(landed).toEqual([])
    } finally {
      field.dispose()
    }
  })
})

describe('ColumnField built from prebuilt parts', () => {
  const detail = { surface: true, chips: true, grout: true, gold: true, maxDrums: 4 }
  const look = reviewLook({
    seed: 303,
    floor: 1,
    shape: 'tiered-stair',
    size: 'medium',
    elevation: 1,
    lighting: 'dim-seam-light',
    terrain: [],
  })
  const parts = buildRoomParts(look, { maxDrums: detail.maxDrums, gold: detail.gold, chips: detail.chips })

  function snapshotOf(field: ColumnField) {
    const g = field.mesh.geometry
    const shader = compileMaterial(field.mesh.material as THREE.Material, true)
    const vein = shader.uniforms.uVeinTex.value as THREE.DataTexture
    return {
      names: Object.keys(g.attributes).sort(),
      position: Array.from((g.getAttribute('position') as THREE.BufferAttribute).array),
      index: g.index ? Array.from(g.index.array) : null,
      veinWidth: vein.image.width,
      veinHeight: vein.image.height,
      veinData: Array.from(vein.image.data as Uint8Array),
      veinExtent: shader.uniforms.uVeinExtent.value as number,
    }
  }

  function snapshotWith(prebuilt: Omit<RoomParts, 'stone'> | undefined) {
    const field = new ColumnField(parts.stone, {}, detail, prebuilt)
    try {
      return snapshotOf(field)
    } finally {
      field.dispose()
    }
  }

  it('gives the same geometry and vein texture as building them itself', () => {
    const fresh = buildRoomParts(look, { maxDrums: detail.maxDrums, gold: detail.gold, chips: detail.chips })
    const own = snapshotWith(undefined)
    const prebuilt = snapshotWith({ veinField: fresh.veinField, geometry: fresh.geometry })
    expect(prebuilt.names).toEqual(own.names)
    expect(prebuilt.position.length).toBe(own.position.length)
    expect(prebuilt.position).toEqual(own.position)
    expect(prebuilt.index).toEqual(own.index)
    expect(prebuilt.veinWidth).toBe(own.veinWidth)
    expect(prebuilt.veinHeight).toBe(own.veinHeight)
    expect(prebuilt.veinExtent).toBe(own.veinExtent)
    expect(prebuilt.veinData).toEqual(own.veinData)
    expect(own.veinWidth).toBeGreaterThan(1)
  }, 20000)

  it('also works with parts that went through structuredClone, as a worker would send them', () => {
    const fresh = buildRoomParts(look, { maxDrums: detail.maxDrums, gold: detail.gold, chips: detail.chips })
    const { stone: _stone, ...rest } = fresh
    void _stone
    const cloned = structuredClone(rest)
    const own = snapshotWith(undefined)
    const viaClone = snapshotWith(cloned)
    expect(viaClone.position).toEqual(own.position)
    expect(viaClone.veinWidth).toBe(own.veinWidth)
    expect(viaClone.veinData).toEqual(own.veinData)
  }, 20000)

  it('uses the one-pixel vein texture when gold is off, even given parts', () => {
    const noGold = { ...detail, gold: false }
    const flat = buildRoomParts(look, { maxDrums: noGold.maxDrums, gold: false, chips: noGold.chips })
    expect(flat.veinField).toBeNull()
    const field = new ColumnField(flat.stone, {}, noGold, { veinField: null, geometry: flat.geometry })
    try {
      expect(snapshotOf(field).veinWidth).toBe(1)
    } finally {
      field.dispose()
    }
  }, 20000)
})
