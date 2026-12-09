import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { inscriptionFor } from '../plan/runes'
import { buildWarden, WARDEN, type WardenParts } from './warden'
import wardenText from './warden.ts?raw'

function collectMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = []
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) meshes.push(obj)
  })
  return meshes
}

function positionArrays(root: THREE.Object3D): Float32Array[] {
  return collectMeshes(root).map((m) => new Float32Array((m.geometry.getAttribute('position') as THREE.BufferAttribute).array))
}

describe('buildWarden', () => {
  it('never uses Math.random in warden.ts', () => {
    expect(wardenText).not.toMatch(/\bMath\.random\b/)
  })

  it('builds identical geometry for the same seed and different geometry for different seeds', () => {
    const a = buildWarden(12345)
    const b = buildWarden(12345)
    const c = buildWarden(98765)

    const posA = positionArrays(a.group)
    const posB = positionArrays(b.group)
    const posC = positionArrays(c.group)

    expect(posA).toHaveLength(posB.length)
    for (let i = 0; i < posA.length; i++) {
      expect(posA[i]).toEqual(posB[i])
    }

    let differs = false
    for (let i = 0; i < posA.length; i++) {
      for (let j = 0; j < posA[i].length; j++) {
        if (Math.abs(posA[i][j] - posC[i][j]) > 1e-5) {
          differs = true
          break
        }
      }
      if (differs) break
    }
    expect(differs).toBe(true)

    a.dispose()
    b.dispose()
    c.dispose()
  })

  it('fits a 2x2 footprint plus 0.25 overhang, rests feet on y = 0, and matches data height within 10%', () => {
    const body = buildWarden(42)
    body.group.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(body.group)

    expect(box.min.y).toBeCloseTo(0, 3)
    expect(box.min.x).toBeGreaterThanOrEqual(-1.25)
    expect(box.max.x).toBeLessThanOrEqual(1.25)
    expect(box.min.z).toBeGreaterThanOrEqual(-1.25)
    expect(box.max.z).toBeLessThanOrEqual(1.25)

    const height = box.max.y - box.min.y
    expect(height).toBeGreaterThanOrEqual(WARDEN.height * 0.9)
    expect(height).toBeLessThanOrEqual(WARDEN.height * 1.1)

    body.dispose()
  })

  it('uses at least 150 prisms merged into no more than 12 meshes with shadows enabled', () => {
    const body = buildWarden(77)
    const meshes = collectMeshes(body.group).filter((m) => m.name.endsWith('-mesh'))

    expect(meshes.length).toBeGreaterThan(0)
    expect(meshes.length).toBeLessThanOrEqual(12)

    let totalPrisms = 0
    for (const m of meshes) {
      expect(m.castShadow).toBe(true)
      expect(m.receiveShadow).toBe(true)
      expect(typeof m.userData.prismCount).toBe('number')
      totalPrisms += m.userData.prismCount as number
      // Every hex prism has 36 triangles = 108 vertices.
      const posAttr = m.geometry.getAttribute('position') as THREE.BufferAttribute
      expect(posAttr.count).toBe((m.userData.prismCount as number) * 108)
    }
    expect(totalPrisms).toBeGreaterThanOrEqual(150)

    body.dispose()
  })

  it('exposes all named parts and anchors, with the lens anchor in the upper half of the torso facing +Z', () => {
    const body = buildWarden(505)
    body.group.updateMatrixWorld(true)

    const partNames = ['root', 'torso', 'head', 'armL', 'armR', 'fistL', 'fistR', 'legL', 'legR'] as const
    for (const name of partNames) {
      expect(body.parts[name]).toBeInstanceOf(THREE.Object3D)
    }

    // Lens anchor sits in the upper half of the torso and faces +Z.
    const torsoMesh = body.parts.torso.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.name === 'torso-mesh',
    )!
    expect(torsoMesh).toBeDefined()
    const torsoBox = new THREE.Box3().setFromObject(torsoMesh)
    const torsoMidY = (torsoBox.min.y + torsoBox.max.y) * 0.5

    expect(body.anchors.lens.position.y).toBeGreaterThan(torsoMidY)
    expect(body.anchors.lens.position.y).toBeLessThan(torsoBox.max.y)
    expect(body.anchors.lens.normal.x).toBeCloseTo(0, 5)
    expect(body.anchors.lens.normal.y).toBeCloseTo(0, 5)
    expect(body.anchors.lens.normal.z).toBeCloseTo(1, 5)
    expect(body.anchors.lens.radius).toBeCloseTo(WARDEN.socketRadius, 5)

    // Band anchors cover wrists, forearms, upper arms, waist, thighs, shins, and neck (12 total).
    expect(body.anchors.bands).toHaveLength(12)
    const validParts = new Set<string>(partNames)
    for (const band of body.anchors.bands) {
      expect(validParts.has(band.part)).toBe(true)
      expect(band.axis.length()).toBeCloseTo(1, 4)
      expect(band.radius).toBeGreaterThan(0)
    }

    body.dispose()
  })

  it('leaves transforms unchanged under reduced motion and sways smoothly when motion is allowed', () => {
    const body = buildWarden(19)
    const snapshot = () => ({
      torsoPos: body.parts.torso.position.toArray(),
      torsoRot: [body.parts.torso.rotation.x, body.parts.torso.rotation.y, body.parts.torso.rotation.z],
      armLRot: [body.parts.armL.rotation.x, body.parts.armL.rotation.y, body.parts.armL.rotation.z],
      armRRot: [body.parts.armR.rotation.x, body.parts.armR.rotation.y, body.parts.armR.rotation.z],
      headRot: [body.parts.head.rotation.x, body.parts.head.rotation.y, body.parts.head.rotation.z],
    })

    const before = snapshot()
    body.update(1.75, true)
    expect(snapshot()).toEqual(before)

    body.update(1.75, false)
    const after = snapshot()
    expect(after).not.toEqual(before)

    body.dispose()
  })

  it('disposes every merged geometry on dispose()', () => {
    const body = buildWarden(314)
    const meshes = collectMeshes(body.group)
    const spies = meshes.map((m) => vi.spyOn(m.geometry, 'dispose'))

    body.dispose()
    for (const spy of spies) {
      expect(spy).toHaveBeenCalledTimes(1)
    }

    // Idempotent second dispose does not double-dispose.
    body.dispose()
    for (const spy of spies) {
      expect(spy).toHaveBeenCalledTimes(1)
    }
  })

  it('adds one rune band per anchor parented under its named part in at most 2 extra meshes', () => {
    const body = buildWarden(42)
    body.group.updateMatrixWorld(true)

    const bandNodes: THREE.Object3D[] = []
    body.group.traverse((obj) => {
      if (typeof obj.userData.bandIndex === 'number') {
        bandNodes.push(obj)
      }
    })
    expect(bandNodes).toHaveLength(body.anchors.bands.length)

    for (let i = 0; i < body.anchors.bands.length; i++) {
      const anchor = body.anchors.bands[i]
      const node = bandNodes.find((n) => n.userData.bandIndex === i)
      expect(node).toBeDefined()
      const expectedParent = body.parts[anchor.part as keyof WardenParts]
      expect(node!.parent).toBe(expectedParent)
    }

    const nonPrismMeshes = collectMeshes(body.group).filter((m) => !m.name.endsWith('-mesh'))
    const bandMeshes = nonPrismMeshes.filter((m) => m.name.startsWith('rune-band'))
    expect(bandMeshes.length).toBeGreaterThanOrEqual(1)
    expect(bandMeshes.length).toBeLessThanOrEqual(2)

    // Bands follow part rotations when update() animates the limbs.
    const armBand = bandNodes.find((n) => n.parent === body.parts.armL)!
    const beforePos = new THREE.Vector3().setFromMatrixPosition(armBand.matrixWorld)
    body.update(1.2, false)
    body.group.updateMatrixWorld(true)
    const afterPos = new THREE.Vector3().setFromMatrixPosition(armBand.matrixWorld)
    expect(afterPos.distanceTo(beforePos)).toBeGreaterThan(1e-4)

    body.dispose()
  })

  it('assigns deterministic band texts in order for the same seed and distinct texts across band indices', () => {
    const a = buildWarden(12345)
    const b = buildWarden(12345)

    const textsOf = (root: THREE.Object3D): string[] => {
      const rows: { idx: number; text: string }[] = []
      root.traverse((obj) => {
        if (typeof obj.userData.bandIndex === 'number') {
          rows.push({ idx: obj.userData.bandIndex as number, text: obj.userData.bandText as string })
        }
      })
      rows.sort((x, y) => x.idx - y.idx)
      return rows.map((r) => r.text)
    }

    const textsA = textsOf(a.group)
    const textsB = textsOf(b.group)

    expect(textsA).toEqual(textsB)
    expect(textsA).toEqual(a.anchors.bands.map((_, i) => inscriptionFor(12345, i)))
    expect(new Set(textsA).size).toBeGreaterThan(1)

    a.dispose()
    b.dispose()
  })

  it('maps the chest lens UVs to the portrait crop rectangle and provides a warm golden fallback texture', () => {
    const body = buildWarden(777)
    const lensMesh = body.parts.torso.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.name === 'chest-lens',
    )!
    expect(lensMesh).toBeDefined()

    const uvAttr = lensMesh.geometry.getAttribute('uv') as THREE.BufferAttribute
    let minU = Infinity
    let maxU = -Infinity
    let minV = Infinity
    let maxV = -Infinity
    for (let i = 0; i < uvAttr.count; i++) {
      const u = uvAttr.getX(i)
      const v = uvAttr.getY(i)
      if (u < minU) minU = u
      if (u > maxU) maxU = u
      if (v < minV) minV = v
      if (v > maxV) maxV = v
    }

    const [x0, y0, x1, y1] = WARDEN.lensCrop
    expect(minU).toBeCloseTo(x0, 5)
    expect(maxU).toBeCloseTo(x1, 5)
    expect(minV).toBeCloseTo(1 - y1, 5)
    expect(maxV).toBeCloseTo(1 - y0, 5)

    const lensMat = lensMesh.material as THREE.MeshStandardMaterial
    expect(lensMat.map).toBeInstanceOf(THREE.DataTexture)
    const img = lensMat.map!.image as { data: Uint8Array; width: number; height: number }
    const midIdx = (Math.floor(img.height / 2) * img.width + Math.floor(img.width / 2)) * 4
    expect(img.data[midIdx]).toBeGreaterThanOrEqual(img.data[midIdx + 1])
    expect(img.data[midIdx + 1]).toBeGreaterThan(img.data[midIdx + 2])

    body.dispose()
  })

  it('changes crack and glow uniforms/material values via setCrackWidth and flare, and flare(0) restores rest', () => {
    const body = buildWarden(888)
    const lensMesh = body.parts.torso.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.name === 'chest-lens',
    )!
    const crackMesh = body.parts.torso.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.name === 'chest-lens-cracks',
    )!
    const glowSprite = body.parts.torso.children.find(
      (c): c is THREE.Sprite => c instanceof THREE.Sprite && c.name === 'chest-lens-glow',
    )!

    expect(lensMesh).toBeDefined()
    expect(crackMesh).toBeDefined()
    expect(glowSprite).toBeDefined()

    const lensMat = lensMesh.material as THREE.MeshStandardMaterial
    const crackMat = crackMesh.material as THREE.MeshStandardMaterial
    const crackUniforms = crackMat.userData.uniforms as {
      uCrackWidth: { value: number }
      uCrackGlow: { value: number }
    }
    const glowMat = glowSprite.material

    const restEmissive = lensMat.emissiveIntensity
    const restCrackWidth = crackUniforms.uCrackWidth.value
    const restCrackGlow = crackUniforms.uCrackGlow.value
    const restGlowOpacity = glowMat.opacity
    const restGlowVisible = glowSprite.visible

    expect(restEmissive).toBeGreaterThan(0)
    expect(restEmissive).toBeLessThan(0.9)
    // Round 3: the lens keeps a soft halo at rest (it used to be hidden until a flare), so the meadow reads as a bright spot.
    expect(restGlowVisible).toBe(true)
    expect(restGlowOpacity).toBe(WARDEN.lensRestHalo)
    expect(WARDEN.lensRestHalo).toBeGreaterThan(0)

    body.lens.setCrackWidth(2.4)
    expect(crackUniforms.uCrackWidth.value).toBeCloseTo(2.4, 5)
    body.lens.setCrackWidth(1)
    expect(crackUniforms.uCrackWidth.value).toBeCloseTo(restCrackWidth, 5)

    body.lens.flare(1.0)
    expect(lensMat.emissiveIntensity).toBeGreaterThan(restEmissive)
    expect(lensMat.emissiveIntensity).toBeGreaterThanOrEqual(0.9)
    expect(crackUniforms.uCrackGlow.value).toBeGreaterThan(restCrackGlow)
    expect(glowSprite.visible).toBe(true)
    expect(glowMat.opacity).toBeGreaterThan(0)

    body.lens.flare(0)
    expect(lensMat.emissiveIntensity).toBeCloseTo(restEmissive, 5)
    expect(crackUniforms.uCrackGlow.value).toBeCloseTo(restCrackGlow, 5)
    expect(glowSprite.visible).toBe(restGlowVisible)
    expect(glowMat.opacity).toBeCloseTo(restGlowOpacity, 5)

    body.dispose()
  })

  it('reads in the play view: strongly emissive gold bands, a warm gold-green lens with a rest halo, and a cool rim light, all from data', () => {
    // Above the values before round 3 (bandGlow [0.45, 1.25], lensRestGlow 0.38, lens hidden halo, no rim).
    expect(WARDEN.bandGlow[0]).toBeGreaterThan(1.25 - 1e-9)
    expect(WARDEN.bandGlow[1]).toBeGreaterThan(1.25)
    expect(WARDEN.lensRestGlow).toBeGreaterThan(0.38)
    expect(WARDEN.lensRestHalo).toBeGreaterThan(0)
    expect(WARDEN.rimStrength).toBeGreaterThan(0)
    // Round 4: the stone is back to dark charcoal (not lightened), with a thin cool rim only.
    expect(WARDEN.bodyTone).toBeLessThanOrEqual(1.15)
    expect(WARDEN.rimStrength).toBeLessThanOrEqual(0.5)
    expect(WARDEN.bandHeight).toBeGreaterThanOrEqual(0.12)
    expect(WARDEN.socketRadius).toBeGreaterThanOrEqual(0.26)
    expect(WARDEN.bandBaseGlow).toBeGreaterThan(0)
    // The rim is cool (blue above red), the lens is warm gold-green (red and green above blue, green high).
    expect(WARDEN.rimColor[2]).toBeGreaterThan(WARDEN.rimColor[0])
    const [lr, lg, lb] = WARDEN.lensEmissiveColor
    expect(lr).toBeGreaterThan(lb)
    expect(lg).toBeGreaterThan(lb)
    expect(lg).toBeGreaterThanOrEqual(lr)
    // The rune colour is palette gold: warm, red over green over blue.
    const [br, bg, bb] = WARDEN.bandRuneColor
    expect(br).toBeGreaterThan(bg)
    expect(bg).toBeGreaterThan(bb)

    const body = buildWarden(321)
    const bandMesh = collectMeshes(body.group).find((m) => m.name === 'rune-bands')!
    const bandUniforms = (bandMesh.material as THREE.MeshStandardMaterial).userData.uniforms as { uGlowMid: { value: number } }
    expect(bandUniforms.uGlowMid.value).toBeCloseTo((WARDEN.bandGlow[0] + WARDEN.bandGlow[1]) * 0.5, 5)
    expect(bandUniforms.uGlowMid.value).toBeGreaterThan(0.85)

    const lensMesh = body.parts.torso.children.find((c): c is THREE.Mesh => c instanceof THREE.Mesh && c.name === 'chest-lens')!
    const lensMat = lensMesh.material as THREE.MeshStandardMaterial
    expect(lensMat.emissiveIntensity).toBeCloseTo(WARDEN.lensRestGlow, 6)
    expect(lensMat.emissive.r).toBeCloseTo(lr, 6)
    expect(lensMat.emissive.g).toBeCloseTo(lg, 6)

    // The stone shader carries the cool rim, and the stone tone comes from bodyTone.
    const stoneMesh = collectMeshes(body.group).find((m) => m.name === 'torso-mesh')!
    const stoneMat = stoneMesh.material as THREE.MeshStandardMaterial
    const rim = stoneMat.userData.uniforms as { uWardenRimColor: { value: THREE.Vector3 }; uWardenRimStrength: { value: number } }
    expect(rim.uWardenRimStrength.value).toBe(WARDEN.rimStrength)
    expect(rim.uWardenRimColor.value.z).toBeCloseTo(WARDEN.rimColor[2], 6)
    const shader = { vertexShader: '#include <begin_vertex>', fragmentShader: '#include <color_fragment>\n#include <emissivemap_fragment>', uniforms: {} as Record<string, unknown> }
    stoneMat.onBeforeCompile(shader as never, null as never)
    expect(shader.fragmentShader).toContain('uWardenRimColor')
    expect(shader.fragmentShader).toContain('totalEmissiveRadiance += uWardenRimColor')
    expect(shader.uniforms.uWardenRimStrength).toBeDefined()
    body.dispose()
  })

  it('stands taller than before round 3 yet inside its 2x2 footprint', () => {
    expect(WARDEN.height).toBeGreaterThan(2.6)
    const body = buildWarden(42)
    body.group.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(body.group)
    expect(box.max.y - box.min.y).toBeGreaterThan(2.6)
    expect(box.max.x).toBeLessThanOrEqual(1.25)
    expect(box.min.x).toBeGreaterThanOrEqual(-1.25)
    body.dispose()
  })

  it('holds band glow constant under reduced motion and reports no pulse animation', () => {
    const body = buildWarden(515)
    const bandMesh = collectMeshes(body.group).find((m) => m.name === 'rune-bands')!
    expect(bandMesh).toBeDefined()

    const bandUniforms = (bandMesh.material as THREE.MeshStandardMaterial).userData.uniforms as {
      uGlowMid: { value: number }
      uGlowAmp: { value: number }
      uPulsePhase: { value: number }
    }
    const expectedMid = (WARDEN.bandGlow[0] + WARDEN.bandGlow[1]) * 0.5
    expect(bandUniforms.uGlowMid.value).toBeCloseTo(expectedMid, 5)
    expect(bandUniforms.uGlowAmp.value).toBe(0)

    const initialPhase = bandUniforms.uPulsePhase.value
    expect(body.update(0.75, true)).toBe(false)
    expect(body.update(2.5, true)).toBe(false)
    expect(bandUniforms.uGlowAmp.value).toBe(0)
    expect(bandUniforms.uGlowMid.value).toBeCloseTo(expectedMid, 5)
    expect(bandUniforms.uPulsePhase.value).toBe(initialPhase)

    expect(body.update(1.5, false)).toBe(true)
    expect(bandUniforms.uGlowAmp.value).toBeGreaterThan(0)
    expect(bandUniforms.uPulsePhase.value).not.toBe(initialPhase)

    expect(body.update(3.0, true)).toBe(false)
    expect(bandUniforms.uGlowAmp.value).toBe(0)

    body.dispose()
  })

  it('disposes band, lens, crack, and glow geometries, materials, and textures on dispose()', () => {
    const body = buildWarden(999)
    const bandMesh = collectMeshes(body.group).find((m) => m.name === 'rune-bands')!
    const lensMesh = body.parts.torso.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.name === 'chest-lens',
    )!
    const crackMesh = body.parts.torso.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.name === 'chest-lens-cracks',
    )!
    const glowSprite = body.parts.torso.children.find(
      (c): c is THREE.Sprite => c instanceof THREE.Sprite && c.name === 'chest-lens-glow',
    )!

    const bandMat = bandMesh.material as THREE.MeshStandardMaterial
    const lensMat = lensMesh.material as THREE.MeshStandardMaterial
    const crackMat = crackMesh.material as THREE.MeshStandardMaterial
    const glowMat = glowSprite.material

    const bandTex = (bandMat.userData.uniforms as { uRuneTex: { value: THREE.Texture } }).uRuneTex.value
    const crackTex = (crackMat.userData.uniforms as { uCrackTex: { value: THREE.Texture } }).uCrackTex.value
    const lensTex = lensMat.map!
    const glowTex = glowMat.map!

    const spies = [
      vi.spyOn(bandMesh.geometry, 'dispose'),
      vi.spyOn(lensMesh.geometry, 'dispose'),
      vi.spyOn(crackMesh.geometry, 'dispose'),
      vi.spyOn(bandMat, 'dispose'),
      vi.spyOn(lensMat, 'dispose'),
      vi.spyOn(crackMat, 'dispose'),
      vi.spyOn(glowMat, 'dispose'),
      vi.spyOn(bandTex, 'dispose'),
      vi.spyOn(crackTex, 'dispose'),
      vi.spyOn(lensTex, 'dispose'),
      vi.spyOn(glowTex, 'dispose'),
    ]

    body.dispose()
    for (const spy of spies) {
      expect(spy).toHaveBeenCalledTimes(1)
    }

    body.dispose()
    for (const spy of spies) {
      expect(spy).toHaveBeenCalledTimes(1)
    }
  })

  it('moves expected parts for slam, stamp, pull, and brace mid-motion and returns them to rest after duration', () => {
    const poseOf = (parts: WardenParts) => ({
      rootY: parts.root.position.y,
      torsoY: parts.torso.position.y,
      torsoRot: [parts.torso.rotation.x, parts.torso.rotation.y, parts.torso.rotation.z],
      headRot: [parts.head.rotation.x, parts.head.rotation.y, parts.head.rotation.z],
      armLRot: [parts.armL.rotation.x, parts.armL.rotation.y, parts.armL.rotation.z],
      armRRot: [parts.armR.rotation.x, parts.armR.rotation.y, parts.armR.rotation.z],
      fistLRot: [parts.fistL.rotation.x, parts.fistL.rotation.y, parts.fistL.rotation.z],
      fistRRot: [parts.fistR.rotation.x, parts.fistR.rotation.y, parts.fistR.rotation.z],
      legLRot: [parts.legL.rotation.x, parts.legL.rotation.y, parts.legL.rotation.z],
      legRRot: [parts.legR.rotation.x, parts.legR.rotation.y, parts.legR.rotation.z],
    })

    const cases: {
      motion: 'slam' | 'stamp' | 'pull' | 'brace'
      sampleFrac: number
      checkMid: (body: ReturnType<typeof buildWarden>, idle: ReturnType<typeof buildWarden>) => void
    }[] = [
      {
        motion: 'slam',
        sampleFrac: 0.58,
        checkMid: (b, idle) => {
          expect(Math.abs(b.parts.armR.rotation.x - idle.parts.armR.rotation.x)).toBeGreaterThan(0.2)
          expect(Math.abs(b.parts.fistR.rotation.x)).toBeGreaterThan(0.1)
          expect(Math.abs(b.parts.torso.rotation.x)).toBeGreaterThan(0.1)
          expect(Math.abs(b.parts.torso.rotation.y - idle.parts.torso.rotation.y)).toBeGreaterThan(0.1)
        },
      },
      {
        motion: 'stamp',
        sampleFrac: 0.35,
        checkMid: (b) => {
          expect(Math.abs(b.parts.legR.rotation.x)).toBeGreaterThan(0.15)
          expect(Math.abs(b.parts.fistL.rotation.x)).toBeGreaterThan(0.1)
          expect(Math.abs(b.parts.fistR.rotation.x)).toBeGreaterThan(0.1)
        },
      },
      {
        motion: 'pull',
        sampleFrac: 0.78,
        checkMid: (b, idle) => {
          expect(Math.abs(b.parts.armL.rotation.x - idle.parts.armL.rotation.x)).toBeGreaterThan(0.15)
          expect(Math.abs(b.parts.armR.rotation.x - idle.parts.armR.rotation.x)).toBeGreaterThan(0.15)
          expect(Math.abs(b.parts.torso.rotation.x)).toBeGreaterThan(0.08)
          const bandMesh = collectMeshes(b.group).find((m) => m.name === 'rune-bands')!
          const uGlowMid = ((bandMesh.material as THREE.MeshStandardMaterial).userData.uniforms as { uGlowMid: { value: number } }).uGlowMid.value
          const restMid = (WARDEN.bandGlow[0] + WARDEN.bandGlow[1]) * 0.5
          expect(uGlowMid).toBeGreaterThan(restMid + 0.5)
        },
      },
      {
        motion: 'brace',
        sampleFrac: 0.5,
        checkMid: (b) => {
          expect(b.parts.root.position.y).toBeLessThan(-0.02)
          expect(b.parts.torso.rotation.x).toBeGreaterThan(0.1)
          expect(Math.abs(b.parts.legL.rotation.x)).toBeGreaterThan(0.15)
          expect(Math.abs(b.parts.legR.rotation.x)).toBeGreaterThan(0.15)
          expect(b.parts.armL.rotation.z).toBeGreaterThan(0.15)
          expect(b.parts.armR.rotation.z).toBeLessThan(-0.15)
        },
      },
    ]

    for (const c of cases) {
      const body = buildWarden(42)
      const idle = buildWarden(42)
      const dur = WARDEN.motions[c.motion].duration
      const start = 2.0
      const mid = start + dur * c.sampleFrac
      const end = start + dur + 0.05

      body.playMove(c.motion, null, start)
      body.update(mid, false)
      idle.update(mid, false)
      c.checkMid(body, idle)

      // Remains within the 2x2 footprint plus overhang during the move.
      body.group.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(body.group)
      expect(box.min.x).toBeGreaterThanOrEqual(-1.25)
      expect(box.max.x).toBeLessThanOrEqual(1.25)
      expect(box.min.z).toBeGreaterThanOrEqual(-1.25)
      expect(box.max.z).toBeLessThanOrEqual(1.25)

      body.update(end, false)
      idle.update(end, false)
      const endPose = poseOf(body.parts)
      const idlePose = poseOf(idle.parts)
      expect(endPose.rootY).toBeCloseTo(0, 6)
      expect(endPose.legLRot).toEqual([0, 0, 0])
      expect(endPose.legRRot).toEqual([0, 0, 0])
      expect(endPose.fistLRot).toEqual([0, 0, 0])
      expect(endPose.fistRRot).toEqual([0, 0, 0])
      expect(endPose.torsoY).toBeCloseTo(idlePose.torsoY, 6)
      for (let i = 0; i < 3; i++) {
        expect(endPose.torsoRot[i]).toBeCloseTo(idlePose.torsoRot[i], 6)
        expect(endPose.armLRot[i]).toBeCloseTo(idlePose.armLRot[i], 6)
        expect(endPose.armRRot[i]).toBeCloseTo(idlePose.armRRot[i], 6)
        expect(endPose.headRot[i]).toBeCloseTo(idlePose.headRot[i], 6)
      }

      body.dispose()
      idle.dispose()
    }
  })

  it('picks the arm on the target side for slam and defaults to the right arm when target is null', () => {
    const dur = WARDEN.motions.slam.duration
    const mid = 1.0 + dur * 0.58

    const leftBody = buildWarden(11)
    leftBody.playMove('slam', new THREE.Vector3(-2, 0, 2), 1.0)
    leftBody.update(mid, false)
    expect(Math.abs(leftBody.parts.fistL.rotation.x)).toBeGreaterThan(0.15)
    expect(leftBody.parts.fistR.rotation.x).toBe(0)
    leftBody.dispose()

    const rightBody = buildWarden(11)
    rightBody.playMove('slam', new THREE.Vector3(2, 0, 2), 1.0)
    rightBody.update(mid, false)
    expect(Math.abs(rightBody.parts.fistR.rotation.x)).toBeGreaterThan(0.15)
    expect(rightBody.parts.fistL.rotation.x).toBe(0)
    rightBody.dispose()

    const defaultBody = buildWarden(11)
    defaultBody.playMove('slam', null, 1.0)
    defaultBody.update(mid, false)
    expect(Math.abs(defaultBody.parts.fistR.rotation.x)).toBeGreaterThan(0.15)
    expect(defaultBody.parts.fistL.rotation.x).toBe(0)
    defaultBody.dispose()
  })

  it('leaves joints untouched under reduced motion and reports update animating only while a move plays', () => {
    const body = buildWarden(77)
    const bandMesh = collectMeshes(body.group).find((m) => m.name === 'rune-bands')!
    const uGlowMid = ((bandMesh.material as THREE.MeshStandardMaterial).userData.uniforms as { uGlowMid: { value: number } }).uGlowMid
    const restMid = (WARDEN.bandGlow[0] + WARDEN.bandGlow[1]) * 0.5

    const snapshot = () => ({
      rootPos: body.parts.root.position.toArray(),
      torsoPos: body.parts.torso.position.toArray(),
      torsoRot: [body.parts.torso.rotation.x, body.parts.torso.rotation.y, body.parts.torso.rotation.z],
      armLRot: [body.parts.armL.rotation.x, body.parts.armL.rotation.y, body.parts.armL.rotation.z],
      armRRot: [body.parts.armR.rotation.x, body.parts.armR.rotation.y, body.parts.armR.rotation.z],
      fistLRot: [body.parts.fistL.rotation.x, body.parts.fistL.rotation.y, body.parts.fistL.rotation.z],
      fistRRot: [body.parts.fistR.rotation.x, body.parts.fistR.rotation.y, body.parts.fistR.rotation.z],
      legLRot: [body.parts.legL.rotation.x, body.parts.legL.rotation.y, body.parts.legL.rotation.z],
      legRRot: [body.parts.legR.rotation.x, body.parts.legR.rotation.y, body.parts.legR.rotation.z],
    })
    const rest = snapshot()

    // Idle sway is ignored when reduced motion is on.
    expect(body.update(0.5, true)).toBe(false)
    expect(snapshot()).toEqual(rest)

    // Playing a move animates only the rune band glow for its duration, leaving joints at rest.
    const dur = WARDEN.motions.slam.duration
    body.playMove('slam', new THREE.Vector3(2, 0, 2), 1.0)
    expect(body.update(1.0 + dur * 0.5, true)).toBe(true)
    expect(snapshot()).toEqual(rest)
    expect(uGlowMid.value).toBeGreaterThan(restMid + 0.5)

    expect(body.update(1.0 + dur + 0.05, true)).toBe(false)
    expect(snapshot()).toEqual(rest)
    expect(uGlowMid.value).toBeCloseTo(restMid, 5)

    body.dispose()
  })
})
