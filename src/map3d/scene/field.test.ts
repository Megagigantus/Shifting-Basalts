import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { buildStone } from '../plan/build'
import { columnFaces, FACES } from '../plan/faces'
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

  it('compiles field, depth, and normal materials with v19 cache keys and toggles painted joints with maxDrums', () => {
    const fieldWithDrums = new ColumnField(stone, {}, { surface: true, chips: true, grout: true, gold: false, maxDrums: 4 })
    const fieldPlain = new ColumnField(stone, {}, { surface: true, chips: true, grout: true, gold: false, maxDrums: 0 })
    try {
      const mainMat = fieldWithDrums.mesh.material as THREE.MeshStandardMaterial
      const depthMat = fieldWithDrums.mesh.customDepthMaterial as THREE.MeshDepthMaterial
      const normalMat = fieldWithDrums.normalMaterial

      expect(mainMat.customProgramCacheKey()).toContain('basalt-field-v19')
      expect(depthMat.customProgramCacheKey()).toBe('basalt-field-depth-v6')
      expect(normalMat.customProgramCacheKey()).toBe('basalt-field-normal-v6')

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
})
