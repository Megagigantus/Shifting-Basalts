// Exit doorways for the 3D basalt map: deterministic lintel/corbelled-arch layout,
// carved rune inscriptions, warm threshold lamps, and player-safe exit state.
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import type { Door, Plan } from '../plan/layout'
import { inscriptionFor, runeMask } from '../plan/runes'

export type ExitState = { trueExit: number | null; revealed: boolean; dm: boolean }

export type Vec2Tuple = [number, number]
export type Vec3Tuple = [number, number, number]

export interface DoorwayBox {
  centre: Vec3Tuple
  size: Vec3Tuple
}

export interface DoorwaySpec {
  exit: number
  centre: { x: number; z: number }
  floor: number
  side: Door['side']
  normal: Vec2Tuple
  axis: Vec2Tuple
  arch: boolean
  brokenSide: -1 | 0 | 1
  lintel: DoorwayBox
  corbels: DoorwayBox[]
  inscription: string
}

interface DoorwaysConfig {
  lintelHeight: number
  lintelThickness: number
  lintelDepth: number
  lintelOverhang: number
  archChance: number
  corbelSteps: number
  corbelStep: number
  brokenSideChance: number
  inscriptionTexture: [number, number]
  inscriptionStroke: number
  inscriptionGlow: number
  inscriptionColor: Vec3Tuple
  lampColor: Vec3Tuple
  lampIntensity: number
  lampDistance: number
  trueExitColor: Vec3Tuple
  trueExitGlow: number
  trueExitLampBoost: number
  dmMarkerColor: Vec3Tuple
  dmMarkerGlow: number
}

const DOORWAYS = map3dData.doorways as unknown as DoorwaysConfig
const SIDE_COLOR = map3dData.faces.sideColor as Vec3Tuple

const LAMP_INSET = 0.8
const LAMP_HEIGHT_FACTOR = 2 / 3
const REVEAL_WALL_INSET = 0.15
const REVEAL_CENTRE_OFFSET = -(0.5 - REVEAL_WALL_INSET)
const REVEAL_GLOW_SCALE = 0.35
const CORBEL_HEIGHT_FACTOR = 0.65
const CORBEL_MAX_HEIGHT = 0.34
const CORBEL_DEPTH_FACTOR = 0.88
const CORBEL_OVERHANG_FACTOR = 0.85

function hashUnit(seed: number, exit: number, salt: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(exit | 0, 0x85ebca77) ^ Math.imul(salt | 0, 0x2c1b3c6d)) | 0
  h = Math.imul(h ^ (h >>> 16), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 13), 0x297a2d39)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function sideBasis(side: Door['side']): { normal: Vec2Tuple; axis: Vec2Tuple } {
  switch (side) {
    case 'north':
      return { normal: [0, -1], axis: [1, 0] }
    case 'south':
      return { normal: [0, 1], axis: [-1, 0] }
    case 'east':
      return { normal: [1, 0], axis: [0, 1] }
    case 'west':
      return { normal: [-1, 0], axis: [0, -1] }
  }
}

function worldSize(axis: Vec2Tuple, normal: Vec2Tuple, along: number, height: number, depth: number): Vec3Tuple {
  return [
    Math.abs(axis[0]) * along + Math.abs(normal[0]) * depth,
    height,
    Math.abs(axis[1]) * along + Math.abs(normal[1]) * depth,
  ]
}

function roomFaceIndex(side: Door['side']): number {
  switch (side) {
    case 'west':
      return 0
    case 'east':
      return 1
    case 'north':
      return 4
    case 'south':
      return 5
  }
}

function linearColor(rgb: Vec3Tuple): THREE.Color {
  return new THREE.Color(rgb[0], rgb[1], rgb[2])
}

/** Pure, deterministic layout of lintels, corbels, and rune inscriptions for every exit door in a plan. */
export function doorwayLayout(plan: Plan, seed: number): DoorwaySpec[] {
  const half = plan.n / 2
  const lintelLength = 1 + 2 * DOORWAYS.lintelOverhang
  const lintelThick = DOORWAYS.lintelThickness
  const lintelDepth = DOORWAYS.lintelDepth

  return plan.doors.map((door) => {
    const cx = door.x - half + 0.5
    const cz = door.y - half + 0.5
    const floor = plan.sq[door.y * plan.n + door.x]?.h ?? 0
    const { normal, axis } = sideBasis(door.side)

    const arch = hashUnit(seed, door.exit, 1) < DOORWAYS.archChance
    let brokenSide: -1 | 0 | 1 = 0
    if (arch && DOORWAYS.corbelSteps > 0 && hashUnit(seed, door.exit, 2) < DOORWAYS.brokenSideChance) {
      brokenSide = hashUnit(seed, door.exit, 3) < 0.5 ? -1 : 1
    }

    const lintelBottom = floor + DOORWAYS.lintelHeight
    const lintel: DoorwayBox = {
      centre: [cx, lintelBottom + lintelThick * 0.5, cz],
      size: worldSize(axis, normal, lintelLength, lintelThick, lintelDepth),
    }

    const corbels: DoorwayBox[] = []
    if (arch && DOORWAYS.corbelSteps > 0) {
      const steps = DOORWAYS.corbelSteps
      const blockH = Math.min(lintelThick * CORBEL_HEIGHT_FACTOR, CORBEL_MAX_HEIGHT)
      const blockDepth = lintelDepth * CORBEL_DEPTH_FACTOR
      const outerAnchor = 0.5 + DOORWAYS.lintelOverhang * CORBEL_OVERHANG_FACTOR
      const blockLen = Math.max(0.28, outerAnchor - (0.5 - DOORWAYS.corbelStep))

      for (const s of [-1, 1] as const) {
        for (let step = 0; step < steps; step++) {
          if (brokenSide === s && step === steps - 1) continue
          const innerEdge = Math.max(0.05, 0.5 - (step + 1) * DOORWAYS.corbelStep)
          const along = s * (innerEdge + blockLen * 0.5)
          const stepsFromLintel = steps - 1 - step
          const cy = lintelBottom - blockH * (stepsFromLintel + 0.5)
          corbels.push({
            centre: [cx + axis[0] * along, cy, cz + axis[1] * along],
            size: worldSize(axis, normal, blockLen, blockH, blockDepth),
          })
        }
      }
    }

    return {
      exit: door.exit,
      centre: { x: cx, z: cz },
      floor,
      side: door.side,
      normal,
      axis,
      arch,
      brokenSide,
      lintel,
      corbels,
      inscription: inscriptionFor(seed, door.exit),
    }
  })
}

interface DoorwayEntry {
  spec: DoorwaySpec
  lintelMesh: THREE.Mesh
  corbelMeshes: THREE.Mesh[]
  revealMesh: THREE.Mesh
  dmMarkerMesh: THREE.Mesh
  lamp: THREE.PointLight
  runeMat: THREE.MeshStandardMaterial
  runeTex: THREE.DataTexture
  runeColorUniform: THREE.IUniform<THREE.Vector3>
  runeGlowUniform: THREE.IUniform<number>
  cutAway: boolean
  revealActive: boolean
  dmActive: boolean
}

function makeRuneMaterial(
  runeTex: THREE.DataTexture,
  axis: Vec2Tuple,
  lintelLength: number,
  lintelThickness: number,
  runeColorUniform: THREE.IUniform<THREE.Vector3>,
  runeGlowUniform: THREE.IUniform<number>,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: linearColor(SIDE_COLOR),
    roughness: 0.85,
    metalness: 0.05,
  })

  const uniforms: Record<string, THREE.IUniform> = {
    uRuneTex: { value: runeTex },
    uRuneAxis: { value: new THREE.Vector2(axis[0], axis[1]) },
    uLintelLength: { value: lintelLength },
    uLintelThickness: { value: lintelThickness },
    uRuneColor: runeColorUniform,
    uRuneGlow: runeGlowUniform,
  }

  mat.customProgramCacheKey = () => 'basalt-lintel-rune-v1'
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader =
      /* glsl */ `
uniform vec2 uRuneAxis;
uniform float uLintelLength;
uniform float uLintelThickness;
varying vec2 vRuneUv;
` +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
  vRuneUv = vec2(dot(position.xz, uRuneAxis) / uLintelLength + 0.5, 0.5 - position.y / uLintelThickness);
`,
      )

    s.fragmentShader =
      /* glsl */ `
uniform sampler2D uRuneTex;
uniform vec3 uRuneColor;
uniform float uRuneGlow;
varying vec2 vRuneUv;
` +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
  float runeDist = texture2D(uRuneTex, clamp(vRuneUv, 0.0, 1.0)).r;
  float runeFw = max(fwidth(runeDist), 1e-4);
  float runeEdge0 = max(0.0, 0.45 - runeFw);
  float runeEdge1 = max(runeEdge0 + 1e-4, min(1.0, 0.45 + runeFw));
  float runeGroove = 1.0 - smoothstep(runeEdge0, runeEdge1, runeDist);
  diffuseColor.rgb *= mix(1.0, 0.2, runeGroove);
`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `#include <emissivemap_fragment>
  totalEmissiveRadiance += uRuneColor * uRuneGlow * runeGroove;
`,
        )
  }
  return mat
}

function makeBoxMesh(box: DoorwayBox, material: THREE.Material | THREE.Material[]): THREE.Mesh {
  const geom = new THREE.BoxGeometry(box.size[0], box.size[1], box.size[2])
  const mesh = new THREE.Mesh(geom, material)
  mesh.position.set(box.centre[0], box.centre[1], box.centre[2])
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

function makeRevealMaterial(color: Vec3Tuple, glow: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: {
        value: new THREE.Vector3(color[0], color[1], color[2]).multiplyScalar(glow * REVEAL_GLOW_SCALE),
      },
    },
    vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
    fragmentShader: /* glsl */ `
uniform vec3 uColor;
varying vec2 vUv;
void main() {
  float horiz = smoothstep(0.0, 0.3, vUv.x) * smoothstep(0.0, 0.3, 1.0 - vUv.x);
  float vert = 1.0 - smoothstep(0.0, 1.0, vUv.y);
  float alpha = horiz * vert;
  gl_FragColor = vec4(uColor, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    toneMapped: true,
    side: THREE.DoubleSide,
  })
}

function revealRotationY(side: Door['side']): number {
  switch (side) {
    case 'north':
      return 0
    case 'south':
      return Math.PI
    case 'east':
      return -Math.PI / 2
    case 'west':
      return Math.PI / 2
  }
}

function buildRevealSheet(
  spec: DoorwaySpec,
  geometry: THREE.PlaneGeometry,
  material: THREE.ShaderMaterial,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(
    spec.centre.x + spec.normal[0] * REVEAL_CENTRE_OFFSET,
    spec.floor + DOORWAYS.lintelHeight * 0.5,
    spec.centre.z + spec.normal[1] * REVEAL_CENTRE_OFFSET,
  )
  mesh.rotation.y = revealRotationY(spec.side)
  mesh.userData.noGBuffer = true
  mesh.visible = false
  return mesh
}

/** Three.js doorway meshes, carved runes, warm lamps, and exit-state controls for a Plan. */
export class Doorways {
  readonly group = new THREE.Group()
  private readonly entries: DoorwayEntry[] = []
  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly basaltMaterial: THREE.MeshStandardMaterial
  private readonly revealMaterial: THREE.ShaderMaterial
  private readonly dmMarkerMaterial: THREE.MeshStandardMaterial
  private disposed = false

  constructor(plan: Plan, seed: number) {
    this.basaltMaterial = new THREE.MeshStandardMaterial({
      color: linearColor(SIDE_COLOR),
      roughness: 0.85,
      metalness: 0.05,
    })

    this.revealMaterial = makeRevealMaterial(DOORWAYS.trueExitColor, DOORWAYS.trueExitGlow)

    const revealGeometry = new THREE.PlaneGeometry(1, DOORWAYS.lintelHeight)
    this.geometries.push(revealGeometry)

    const dmColor = linearColor(DOORWAYS.dmMarkerColor)
    this.dmMarkerMaterial = new THREE.MeshStandardMaterial({
      color: dmColor,
      emissive: dmColor,
      emissiveIntensity: DOORWAYS.dmMarkerGlow,
      roughness: 0.9,
      metalness: 0,
    })

    const [texW, texH] = DOORWAYS.inscriptionTexture
    const lintelLength = 1 + 2 * DOORWAYS.lintelOverhang
    const specs = doorwayLayout(plan, seed)

    for (const spec of specs) {
      const mask = runeMask(spec.inscription, texW, texH, DOORWAYS.inscriptionStroke)
      const runeTex = new THREE.DataTexture(mask, texW, texH, THREE.RedFormat, THREE.UnsignedByteType)
      runeTex.minFilter = THREE.LinearFilter
      runeTex.magFilter = THREE.LinearFilter
      runeTex.generateMipmaps = false
      runeTex.wrapS = THREE.ClampToEdgeWrapping
      runeTex.wrapT = THREE.ClampToEdgeWrapping
      runeTex.flipY = false
      runeTex.needsUpdate = true

      const runeColorUniform: THREE.IUniform<THREE.Vector3> = {
        value: new THREE.Vector3(
          DOORWAYS.inscriptionColor[0],
          DOORWAYS.inscriptionColor[1],
          DOORWAYS.inscriptionColor[2],
        ),
      }
      const runeGlowUniform: THREE.IUniform<number> = { value: DOORWAYS.inscriptionGlow }

      const runeMat = makeRuneMaterial(
        runeTex,
        spec.axis,
        lintelLength,
        DOORWAYS.lintelThickness,
        runeColorUniform,
        runeGlowUniform,
      )

      const lintelMats: THREE.Material[] = [
        this.basaltMaterial,
        this.basaltMaterial,
        this.basaltMaterial,
        this.basaltMaterial,
        this.basaltMaterial,
        this.basaltMaterial,
      ]
      lintelMats[roomFaceIndex(spec.side)] = runeMat

      const lintelMesh = makeBoxMesh(spec.lintel, lintelMats)
      this.geometries.push(lintelMesh.geometry)
      this.group.add(lintelMesh)

      const corbelMeshes: THREE.Mesh[] = []
      for (const corbel of spec.corbels) {
        const corbelMesh = makeBoxMesh(corbel, this.basaltMaterial)
        this.geometries.push(corbelMesh.geometry)
        corbelMeshes.push(corbelMesh)
        this.group.add(corbelMesh)
      }

      const revealMesh = buildRevealSheet(spec, revealGeometry, this.revealMaterial)
      this.group.add(revealMesh)

      // Quiet DM-only strip tucked along the room-facing underside edge of the lintel.
      const markerSize = worldSize(spec.axis, spec.normal, 0.72, 0.055, 0.1)
      const markerGeom = new THREE.BoxGeometry(markerSize[0], markerSize[1], markerSize[2])
      this.geometries.push(markerGeom)
      const dmMarkerMesh = new THREE.Mesh(markerGeom, this.dmMarkerMaterial)
      const markerInset = -(DOORWAYS.lintelDepth * 0.5 - 0.03)
      dmMarkerMesh.position.set(
        spec.centre.x + spec.normal[0] * markerInset,
        spec.floor + DOORWAYS.lintelHeight - 0.025,
        spec.centre.z + spec.normal[1] * markerInset,
      )
      dmMarkerMesh.visible = false
      this.group.add(dmMarkerMesh)

      const lamp = new THREE.PointLight(
        linearColor(DOORWAYS.lampColor),
        DOORWAYS.lampIntensity,
        DOORWAYS.lampDistance,
      )
      lamp.castShadow = false
      lamp.position.set(
        spec.centre.x - spec.normal[0] * LAMP_INSET,
        spec.floor + DOORWAYS.lintelHeight * LAMP_HEIGHT_FACTOR,
        spec.centre.z - spec.normal[1] * LAMP_INSET,
      )
      this.group.add(lamp)

      this.entries.push({
        spec,
        lintelMesh,
        corbelMeshes,
        revealMesh,
        dmMarkerMesh,
        lamp,
        runeMat,
        runeTex,
        runeColorUniform,
        runeGlowUniform,
        cutAway: false,
        revealActive: false,
        dmActive: false,
      })
    }
  }

  /** Apply exit reveal or DM-only marker state without leaking hidden data into the public room look. */
  setExitState(state: ExitState | null): void {
    if (this.disposed) return
    const trueExit = state?.trueExit ?? null
    const revealed = Boolean(state?.revealed) && trueExit !== null
    const dm = Boolean(state?.dm) && !revealed && trueExit !== null

    for (const entry of this.entries) {
      const isTrue = trueExit !== null && entry.spec.exit === trueExit
      const isRevealed = isTrue && revealed
      const isDm = isTrue && dm

      if (isRevealed) {
        entry.runeColorUniform.value.set(
          DOORWAYS.trueExitColor[0],
          DOORWAYS.trueExitColor[1],
          DOORWAYS.trueExitColor[2],
        )
        entry.runeGlowUniform.value = DOORWAYS.trueExitGlow
        entry.lamp.intensity = DOORWAYS.lampIntensity * DOORWAYS.trueExitLampBoost
      } else {
        entry.runeColorUniform.value.set(
          DOORWAYS.inscriptionColor[0],
          DOORWAYS.inscriptionColor[1],
          DOORWAYS.inscriptionColor[2],
        )
        entry.runeGlowUniform.value = DOORWAYS.inscriptionGlow
        entry.lamp.intensity = DOORWAYS.lampIntensity
      }

      entry.revealActive = isRevealed
      entry.dmActive = isDm
      this.applyVisibility(entry)
    }
  }

  /** Hide camera-side doorway masonry and markers (keeping lamps) to match the wall cutaway. */
  updateCutaway(camDirXZ: THREE.Vector2, cut: number, halfN: number): void {
    if (this.disposed) return
    const activeCut = cut > 0.5
    const threshold = halfN - 1.6

    for (const entry of this.entries) {
      const along = entry.spec.centre.x * camDirXZ.x + entry.spec.centre.z * camDirXZ.y
      entry.cutAway = activeCut && along > threshold
      this.applyVisibility(entry)
    }
  }

  /** Release all doorway geometries, materials, rune textures, and point lights. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true

    for (const geom of this.geometries) geom.dispose()
    this.geometries.length = 0

    this.basaltMaterial.dispose()
    this.revealMaterial.dispose()
    this.dmMarkerMaterial.dispose()

    for (const entry of this.entries) {
      entry.runeMat.dispose()
      entry.runeTex.dispose()
      entry.lamp.dispose()
    }
    this.entries.length = 0
  }

  private applyVisibility(entry: DoorwayEntry): void {
    const show = !entry.cutAway
    entry.lintelMesh.visible = show
    for (const corbel of entry.corbelMeshes) corbel.visible = show
    entry.revealMesh.visible = show && entry.revealActive
    entry.dmMarkerMesh.visible = show && entry.dmActive
  }
}
