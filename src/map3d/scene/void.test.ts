import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import map3dData from '../../data/map-3d.json'
import { buildStone } from '../plan/build'
import { reviewLook } from '../review/room'
import { ColumnField, pitRimLine, voidLine } from './field'
import fieldText from './field.ts?raw'

describe('voidLine and field determinism', () => {
  it('returns the lowest walkable height for a split-chamber room and ignores void squares', () => {
    const look = reviewLook({
      seed: 202,
      floor: 1,
      shape: 'split-chamber',
      size: 'medium',
      elevation: 1,
      lighting: 'bright-rune-light',
      terrain: [],
    })
    const stone = buildStone(look)
    expect(stone.plan.sq.some((s) => s.kind === 'void')).toBe(true)

    const walkableHeights = stone.plan.sq
      .filter((s) => s.kind === 'floor' || s.kind === 'door' || s.kind === 'entry' || s.kind === 'drop')
      .map((s) => s.h)
    expect(walkableHeights.length).toBeGreaterThan(0)

    const line = voidLine(stone.plan)
    expect(line).toBe(Math.min(...walkableHeights))
    expect(line).toBe(0)

    const deeperVoidPlan = {
      ...stone.plan,
      sq: stone.plan.sq.map((s) => (s.kind === 'void' ? { ...s, h: -999 } : s)),
    }
    expect(voidLine(deeperVoidPlan)).toBe(line)
  })

  it('places voidLine at or below the pit floor for an elevation 4 room so the sunken floor stays readable', () => {
    const look = reviewLook({
      seed: 404,
      floor: 1,
      shape: 'column-forest',
      size: 'large',
      elevation: 4,
      lighting: 'dim-seam-light',
      terrain: [],
    })
    const stone = buildStone(look)
    const dropHeights = stone.plan.sq.filter((s) => s.kind === 'drop').map((s) => s.h)
    expect(dropHeights.length).toBeGreaterThan(0)

    const pitFloor = Math.min(...dropHeights)
    const line = voidLine(stone.plan)
    expect(line).toBeLessThanOrEqual(pitFloor)
    expect(line).toBe(pitFloor)
  })

  it('keeps Math.random out of field.ts', () => {
    expect(fieldText).not.toMatch(/\bMath\.random\b/)
  })
})

function compileFieldMaterial(field: ColumnField) {
  const mat = field.mesh.material as THREE.MeshStandardMaterial
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: '#include <begin_vertex>',
    fragmentShader: [
      '#include <color_fragment>',
      '#include <roughnessmap_fragment>',
      '#include <metalnessmap_fragment>',
      '#include <emissivemap_fragment>',
      '#include <opaque_fragment>',
      '#include <fog_fragment>',
    ].join('\n'),
  }
  mat.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
  return shader
}

describe('pitRimLine and pit haze', () => {
  it('returns null for the R2 split-chamber room and for a flat room', () => {
    const r2Stone = buildStone(
      reviewLook({
        seed: 202,
        floor: 1,
        shape: 'split-chamber',
        size: 'medium',
        elevation: 1,
        lighting: 'bright-rune-light',
        terrain: [],
      }),
    )
    expect(pitRimLine(r2Stone.plan)).toBeNull()

    const flatStone = buildStone(
      reviewLook({
        seed: 101,
        floor: 1,
        shape: 'column-forest',
        size: 'medium',
        elevation: 1,
        lighting: 'dim-seam-light',
        terrain: [],
      }),
    )
    expect(pitRimLine(flatStone.plan)).toBeNull()

    const field = new ColumnField(flatStone, {}, { surface: true, chips: true, grout: true, gold: false })
    try {
      const shader = compileFieldMaterial(field)
      expect(shader.uniforms.uPitActive.value).toBe(0)
    } finally {
      field.dispose()
    }
  })

  it('equals the lowest non-drop walkable height above voidLine for the R4 room', () => {
    const stone = buildStone(
      reviewLook({
        seed: 404,
        floor: 1,
        shape: 'column-forest',
        size: 'large',
        elevation: 4,
        lighting: 'dim-seam-light',
        terrain: [],
      }),
    )
    const nonDropWalkable = stone.plan.sq
      .filter((s) => s.kind === 'floor' || s.kind === 'door' || s.kind === 'entry')
      .map((s) => s.h)
    expect(nonDropWalkable.length).toBeGreaterThan(0)

    const rim = pitRimLine(stone.plan)
    expect(rim).toBe(Math.min(...nonDropWalkable))
    expect(rim).not.toBeNull()
    expect(rim!).toBeGreaterThan(voidLine(stone.plan))
  })

  it('passes pit haze uniforms from map-3d.json and includes pit haze code in the shader', () => {
    const stone = buildStone(
      reviewLook({
        seed: 404,
        floor: 1,
        shape: 'column-forest',
        size: 'large',
        elevation: 4,
        lighting: 'dim-seam-light',
        terrain: [],
      }),
    )
    const field = new ColumnField(stone, {}, { surface: true, chips: true, grout: true, gold: false })
    try {
      const shader = compileFieldMaterial(field)
      expect(shader.uniforms.uPitRimLine.value).toBe(pitRimLine(stone.plan))
      expect(shader.uniforms.uPitActive.value).toBe(1)
      expect(shader.uniforms.uPitVisibleDepth.value).toBe(map3dData.void.pitVisibleDepth)
      expect(shader.uniforms.uPitFadeDepth.value).toBe(map3dData.void.pitFadeDepth)
      expect(shader.uniforms.uPitWallHaze.value).toBe(map3dData.void.pitWallHaze)
      expect(shader.uniforms.uPitFloorHaze.value).toBe(map3dData.void.pitFloorHaze)
      expect(shader.uniforms.uPitGridKeep.value).toBe(map3dData.void.pitGridKeep)

      expect(shader.fragmentShader).toContain('uPitRimLine')
      expect(shader.fragmentShader).toContain('uPitActive')
      expect(shader.fragmentShader).toContain('pitBelow')
      expect(shader.fragmentShader).toContain('smoothstep(uPitVisibleDepth, uPitVisibleDepth + max(uPitFadeDepth, 1e-4), pitBelow)')
      expect(shader.fragmentShader).toContain('uPitWallHaze')
      expect(shader.fragmentShader).toContain('uPitFloorHaze')
      expect(shader.fragmentShader).toContain('uPitGridKeep')
      expect(fieldText).toContain('export function pitRimLine')
    } finally {
      field.dispose()
    }
  })
})
