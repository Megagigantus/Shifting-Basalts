// Glowing carved rune bands on room-facing wall pilasters for bright rune-light rooms:
// deterministic layout from the public plan, vertical distance-field rune quads,
// spaced non-shadowing point lights, cutaway matching, and clean GPU disposal.
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import type { Side } from '../../rules/battleMap'
import type { Plan, Sq } from '../plan/layout'
import { inscriptionFor } from '../plan/runes'
import { makeRuneTexture, type Vec2Tuple, type Vec3Tuple } from './doorways'

export interface RuneBandSpec {
  /** World-space [x, y, z] centre of the rune band. */
  position: Vec3Tuple
  /** Room-facing unit XZ normal [nx, nz] pointing into the room. */
  normal: Vec2Tuple
  /** Wall side this pilaster belongs to. */
  side: Side
  /** Grid coordinates [sx, sy] of the pilaster square. */
  square: Vec2Tuple
  /** Carved rune inscription text from lintel-inscriptions.json. */
  inscription: string
}

interface RuneBandsConfig {
  size: Vec2Tuple
  centreHeight: number
  proud: number
  texture: [number, number]
  stroke: number
  color: Vec3Tuple
  glow: number
  salt: number
  lights: number
  lightColor: Vec3Tuple
  lightIntensity: number
  lightDistance: number
}

const RUNE_BANDS = map3dData.runeBands as unknown as RuneBandsConfig
const WALLS = map3dData.walls as unknown as { pilasterSpacing: number }

const LIGHT_OFFSET = 0.35
const RUNE_GROOVE_THRESHOLD = 0.45
const RUNE_CORE_THRESHOLD = RUNE_GROOVE_THRESHOLD * 0.4
const GROOVE_ALPHA = 0.85

const isFloorLike = (s: Sq | undefined): boolean =>
  s !== undefined && (s.kind === 'floor' || s.kind === 'door' || s.kind === 'entry' || s.kind === 'drop')

function isPilasterSquare(sx: number, sy: number, n: number): boolean {
  const onNS = sy === 0 || sy === n - 1
  const onWE = sx === 0 || sx === n - 1
  if (onNS === onWE) return false
  const along = onNS ? sx : sy
  return along % WALLS.pilasterSpacing === Math.floor(WALLS.pilasterSpacing / 2)
}

function inwardFace(
  sx: number,
  sy: number,
  n: number,
): { side: Side; nx: number; ny: number; normal: Vec2Tuple; edgeX: number; edgeZ: number } {
  const half = n / 2
  if (sy === 0) {
    return { side: 'north', nx: sx, ny: 1, normal: [0, 1], edgeX: sx - half + 0.5, edgeZ: -half + 1 }
  }
  if (sy === n - 1) {
    return { side: 'south', nx: sx, ny: n - 2, normal: [0, -1], edgeX: sx - half + 0.5, edgeZ: half - 1 }
  }
  if (sx === 0) {
    return { side: 'west', nx: 1, ny: sy, normal: [1, 0], edgeX: -half + 1, edgeZ: sy - half + 0.5 }
  }
  return { side: 'east', nx: n - 2, ny: sy, normal: [-1, 0], edgeX: half - 1, edgeZ: sy - half + 0.5 }
}

function nearOpening(sx: number, sy: number, plan: Plan): boolean {
  for (const d of plan.doors) {
    if (Math.max(Math.abs(sx - d.x), Math.abs(sy - d.y)) <= 1) return true
  }
  for (const q of plan.entry) {
    if (Math.max(Math.abs(sx - q.x), Math.abs(sy - q.y)) <= 1) return true
  }
  return false
}

/** Pure, deterministic layout of room-facing pilaster rune bands from the public room plan. */
export function runeBandLayout(plan: Plan, seed: number): RuneBandSpec[] {
  const n = plan.n
  if (n < 3) return []

  const bands: RuneBandSpec[] = []
  for (let sy = 0; sy < n; sy++) {
    for (let sx = 0; sx < n; sx++) {
      if (!isPilasterSquare(sx, sy, n)) continue
      if (plan.sq[sy * n + sx]?.kind !== 'wall') continue
      if (nearOpening(sx, sy, plan)) continue

      const face = inwardFace(sx, sy, n)
      const inward = plan.sq[face.ny * n + face.nx]
      if (!isFloorLike(inward)) continue

      const index = bands.length
      bands.push({
        position: [
          face.edgeX + face.normal[0] * RUNE_BANDS.proud,
          inward.h + RUNE_BANDS.centreHeight,
          face.edgeZ + face.normal[1] * RUNE_BANDS.proud,
        ],
        normal: face.normal,
        side: face.side,
        square: [sx, sy],
        inscription: inscriptionFor(seed, RUNE_BANDS.salt + index),
      })
    }
  }
  return bands
}

function pickSpreadLightIndices(specs: readonly RuneBandSpec[], maxLights: number, seed: number): number[] {
  const count = Math.min(Math.max(0, Math.floor(maxLights)), specs.length)
  if (count === 0) return []
  if (count === specs.length) return specs.map((_, i) => i)

  const first = (seed >>> 0) % specs.length
  const chosen = [first]
  const used = new Set<number>([first])

  while (chosen.length < count) {
    let bestIdx = -1
    let bestDistSq = -1
    for (let i = 0; i < specs.length; i++) {
      if (used.has(i)) continue
      const p = specs[i].position
      let minDistSq = Infinity
      for (const cIdx of chosen) {
        const c = specs[cIdx].position
        const dx = p[0] - c[0]
        const dz = p[2] - c[2]
        const dSq = dx * dx + dz * dz
        if (dSq < minDistSq) minDistSq = dSq
      }
      if (minDistSq > bestDistSq + 1e-9) {
        bestDistSq = minDistSq
        bestIdx = i
      }
    }
    if (bestIdx < 0) break
    chosen.push(bestIdx)
    used.add(bestIdx)
  }

  return chosen
}

function bandRotationY(side: Side): number {
  switch (side) {
    case 'north':
      return 0
    case 'south':
      return Math.PI
    case 'west':
      return Math.PI / 2
    case 'east':
      return -Math.PI / 2
  }
}

function linearColor(rgb: Vec3Tuple): THREE.Color {
  return new THREE.Color(rgb[0], rgb[1], rgb[2])
}

function makeBandMaterial(
  runeTex: THREE.DataTexture,
  runeColorUniform: THREE.IUniform<THREE.Vector3>,
  runeGlowUniform: THREE.IUniform<number>,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uRuneTex: { value: runeTex },
      uRuneColor: runeColorUniform,
      uRuneGlow: runeGlowUniform,
    },
    vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
    fragmentShader: /* glsl */ `
uniform sampler2D uRuneTex;
uniform vec3 uRuneColor;
uniform float uRuneGlow;
varying vec2 vUv;

void main() {
  // Run the inscription vertically down the band (rotated 90 deg CW, un-mirrored).
  vec2 runeUv = vec2(1.0 - vUv.y, 1.0 - vUv.x);
  float runeDist = texture2D(uRuneTex, clamp(runeUv, 0.0, 1.0)).r;
  float runeFw = max(fwidth(runeDist), 1e-4);
  float grooveEdge0 = max(0.0, ${RUNE_GROOVE_THRESHOLD.toFixed(2)} - runeFw);
  float grooveEdge1 = max(grooveEdge0 + 1e-4, min(1.0, ${RUNE_GROOVE_THRESHOLD.toFixed(2)} + runeFw));
  float runeGroove = 1.0 - smoothstep(grooveEdge0, grooveEdge1, runeDist);
  float coreEdge0 = max(0.0, ${RUNE_CORE_THRESHOLD.toFixed(2)} - runeFw);
  float coreEdge1 = max(coreEdge0 + 1e-4, min(1.0, ${RUNE_CORE_THRESHOLD.toFixed(2)} + runeFw));
  float runeCore = 1.0 - smoothstep(coreEdge0, coreEdge1, runeDist);

  float alpha = max(runeGroove * ${GROOVE_ALPHA.toFixed(2)}, runeCore);
  if (alpha <= 0.001) discard;

  vec3 grooveColor = vec3(0.015, 0.02, 0.03);
  vec3 col = mix(grooveColor, uRuneColor * uRuneGlow, runeCore);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`,
    transparent: true,
    depthWrite: false,
    toneMapped: true,
    side: THREE.FrontSide,
  })
}

interface BandEntry {
  spec: RuneBandSpec
  mesh: THREE.Mesh
  material: THREE.ShaderMaterial
  runeTex: THREE.DataTexture
}

/** Three.js glowing pilaster rune bands and spaced accent lights for a Plan. */
export class RuneBands {
  readonly group = new THREE.Group()
  readonly specs: readonly RuneBandSpec[]
  private readonly geometry: THREE.PlaneGeometry
  private readonly entries: BandEntry[] = []
  private readonly lights: THREE.PointLight[] = []
  private readonly runeColorUniform: THREE.IUniform<THREE.Vector3>
  private readonly runeGlowUniform: THREE.IUniform<number> = { value: 0 }
  private disposed = false

  constructor(plan: Plan, seed: number) {
    this.specs = runeBandLayout(plan, seed)
    this.geometry = new THREE.PlaneGeometry(RUNE_BANDS.size[0], RUNE_BANDS.size[1])
    this.runeColorUniform = {
      value: new THREE.Vector3(RUNE_BANDS.color[0], RUNE_BANDS.color[1], RUNE_BANDS.color[2]),
    }

    for (const spec of this.specs) {
      const runeTex = makeRuneTexture(spec.inscription, RUNE_BANDS.texture, RUNE_BANDS.stroke)
      const material = makeBandMaterial(runeTex, this.runeColorUniform, this.runeGlowUniform)
      const mesh = new THREE.Mesh(this.geometry, material)
      mesh.position.set(spec.position[0], spec.position[1], spec.position[2])
      mesh.rotation.y = bandRotationY(spec.side)
      mesh.castShadow = false
      mesh.receiveShadow = false
      mesh.userData.noGBuffer = true
      this.group.add(mesh)

      this.entries.push({ spec, mesh, material, runeTex })
    }

    const lightIndices = pickSpreadLightIndices(this.specs, RUNE_BANDS.lights, seed)
    const lightColor = linearColor(RUNE_BANDS.lightColor)
    for (const idx of lightIndices) {
      const spec = this.specs[idx]
      const light = new THREE.PointLight(lightColor, 0, RUNE_BANDS.lightDistance)
      light.castShadow = false
      light.position.set(
        spec.position[0] + spec.normal[0] * LIGHT_OFFSET,
        spec.position[1],
        spec.position[2] + spec.normal[1] * LIGHT_OFFSET,
      )
      this.lights.push(light)
      this.group.add(light)
    }

    this.group.visible = false
  }

  /** Set room rune-light boost (lighting.runeGlow): hides group at 0, scales glyph glow and point lights otherwise. */
  setRuneLight(boost: number): void {
    if (this.disposed) return
    const b = Number.isFinite(boost) ? Math.max(0, boost) : 0
    this.group.visible = b > 0
    this.runeGlowUniform.value = RUNE_BANDS.glow * b
    const intensity = b > 0 ? RUNE_BANDS.lightIntensity * b : 0
    for (const light of this.lights) {
      light.intensity = intensity
    }
  }

  /** Hide camera-side pilaster bands to match the wall cutaway (keeping accent lights). */
  updateCutaway(camDirXZ: THREE.Vector2, cut: number, halfN: number): void {
    if (this.disposed) return
    const activeCut = cut > 0.5
    const threshold = halfN - 1.6

    for (const entry of this.entries) {
      const along = entry.spec.position[0] * camDirXZ.x + entry.spec.position[2] * camDirXZ.y
      entry.mesh.visible = !(activeCut && along > threshold)
    }
  }

  /** Release shared geometry, materials, rune textures, and point lights; safe to call twice. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true

    this.geometry.dispose()
    for (const entry of this.entries) {
      entry.material.dispose()
      entry.runeTex.dispose()
    }
    this.entries.length = 0

    for (const light of this.lights) {
      light.dispose()
    }
    this.lights.length = 0

    this.group.clear()
  }
}
