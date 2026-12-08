import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { buildStone } from '../plan/build'
import { columnFaces, FACES } from '../plan/faces'
import { GOLD, groutGold } from '../plan/veins'
import { reviewLook } from '../review/room'
import { buildGeometry, ColumnField, drumKind } from './field'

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
  })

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

  it('compiles field, depth, and normal materials with v21 cache keys and toggles painted joints with maxDrums', () => {
    const fieldWithDrums = new ColumnField(stone, {}, { surface: true, chips: true, grout: true, gold: false, maxDrums: 4 })
    const fieldPlain = new ColumnField(stone, {}, { surface: true, chips: true, grout: true, gold: false, maxDrums: 0 })
    try {
      const mainMat = fieldWithDrums.mesh.material as THREE.MeshStandardMaterial
      const depthMat = fieldWithDrums.mesh.customDepthMaterial as THREE.MeshDepthMaterial
      const normalMat = fieldWithDrums.normalMaterial

      expect(mainMat.customProgramCacheKey()).toContain('basalt-field-v21')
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
  })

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
})
