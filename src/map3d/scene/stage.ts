// Three.js scene stage for the static 3D basalt map: renderer, lighting,
// fog, play/top cameras, container resize handling, demand-driven loop, and cleanup.
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import map3dData from '../../data/map-3d.json'
import type { RoomLook } from '../../rules/map3dLook'
import type { ShiftStamp, SpellTemplate, StepStamp } from '../../rules/rooms'
import type { BoardPiece } from '../../screens/BattleBoard'
import { burnCpu, readGpuName, type RenderStats } from '../perf/renderStats'
import { COMPILE_TIMEOUT_MS, RoomReadyTimer } from '../perf/roomReady'
import { buildStone, type Stone } from '../plan/build'
import { StoneRequestTracker, type StoneWorkerReply, type StoneWorkerRequest } from '../plan/stoneBuild'
import type { Plan } from '../plan/layout'
import { ArenaDecor, buildArenaDecor } from './arenaDecor'
import { CAMERA_CONFIG, cameraPose, clampPan, clampZoom, normalizeTurn, type CameraMode } from './cameraRig'
import { COLUMN_RIDE_UNIFORMS, ColumnRide } from './columnRide'
import { DARKNESS, darknessRects, DarknessVolumes } from './darkness'
import { Doorways, type ExitState } from './doorways'
import { Dust, DUST_CONFIG } from './dust'
import { ColumnField, stairDownDir, type PrebuiltParts } from './field'
import { falseWallLayout } from './falseWall'
import { flavorLighting } from './flavorLook'
import { flavorLayout } from './flavorProps'
import { propLayout, TerrainProps } from './props'
import {
  footprintSurfaceY,
  PICKING,
  PickingOverlay,
  pointUnderRay,
  squareUnderRay,
  type DragPreviewSpec,
} from './picking'
import { defaultQuality, qualityTier, type QualityLevel, type QualitySettings } from './quality'
import { MOTION } from './motion'
import { changedCells, changedSquares, keepChangedOnly, nearestCellIndex, remapTops, waveOrigin } from './remap'
import { RuneBands } from './runeBands'
import { LightShafts, SHAFTS, shaftLayoutFor } from './shafts'
import { recipeFor, shiftWavePlan, type ShiftMotionParams } from './shiftMotion'
import { standeeLayout, Standees } from './standees'
import { surfaceHeightAt, TEMPLATES, Templates, type ColumnSurface } from './templates'
import { STONE_STEP, TOKENS, Tokens, tokenSpecs, type TokenSpec } from './tokens'
import {
  gateShearTrench,
  nearestWallSide,
  TRICK_SPRINGS,
  trickResultSpecs,
  trickSpringPose,
  trickSpringTimeline,
  wallFacePoint,
} from './trickSprings'
import { TrickFx } from './trickFx'
import { TRICK_TILES, TrickTiles, trickTileSpecs, type TrickTileSpec } from './trickTiles'
import { zoneLayout, Zones, ZONES } from './zones'

export type { ExitState } from './doorways'

export type { CameraMode } from './cameraRig'

export type { DragPreviewSpec } from './picking'

export type { ShiftDir, ShiftMotionParams } from './shiftMotion'

/** Interactive camera view state (90-degree turn steps, zoom factor, and world XZ pan). */
export interface CameraView {
  turn: number
  zoom: number
  pan: [number, number]
}

/** [r, g, b] sRGB colour channels in [0, 1]. */
export type RgbColor = [number, number, number]

/** Per-round flicker settings for a room lighting preset. */
export interface FlickerConfig {
  dim: number
  dark: number
  swellSeconds: number
}

/** Resolved per-room lighting parameters from src/data/map-3d.json. */
export interface RoomLighting {
  keyColor: RgbColor
  keyIntensity: number
  keyPosition: [number, number, number]
  hemiSky: RgbColor
  hemiGround: RgbColor
  hemiIntensity: number
  rimColor: RgbColor
  rimIntensity: number
  seam: number
  /** Rune-light boost: doorway inscriptions and plaque glow (1 + runeGlow) times brighter. */
  runeGlow?: number
  exposure: number
  uplight: number
  uplightColor: RgbColor
  uplightHeight: number
  shaftCount: number
  shaftStrength: number
  stairFill: number
  stairFillColor: RgbColor
  stairFillElevation: number
  /** How dark the key light's shadows are from the top camera (0 none, 1 full); the play and low cameras always use 1. */
  topShadowIntensity: number
  flicker?: FlickerConfig
}

const ATMOSPHERE = map3dData.atmosphere as unknown as {
  background: RgbColor
  fogColor: RgbColor
  fogDensityScale: number
  islandStart: number
  islandFade: number
  islandColor: RgbColor
}

const lightingData = map3dData.lighting as unknown as {
  default: RoomLighting
  floors?: Record<string, Partial<RoomLighting>>
  rooms: Record<string, Partial<RoomLighting>>
}

function stripLightingNote(override: Partial<RoomLighting> | undefined): Partial<RoomLighting> | undefined {
  if (!override || !Object.hasOwn(override, '_note')) return override
  const copy = { ...override }
  delete (copy as Record<string, unknown>)._note
  return copy
}

/** Return the resolved lighting configuration for a room lighting id and optional floor, falling back to default. */
export function lightingFor(id: string, floor?: number | null): RoomLighting {
  const base = lightingData.default
  const floors = lightingData.floors
  const floorKey = typeof floor === 'number' && Number.isFinite(floor) ? String(floor) : ''
  const floorOverride =
    floors && floorKey && floorKey !== '_note' && Object.hasOwn(floors, floorKey)
      ? stripLightingNote(floors[floorKey])
      : undefined
  const roomOverride = Object.hasOwn(lightingData.rooms, id)
    ? stripLightingNote(lightingData.rooms[id])
    : undefined
  return {
    ...base,
    ...floorOverride,
    ...roomOverride,
  }
}

/** Return the target lighting multiplier for a room lighting config and combat round (null counts as 1). */
export function flickerMultiplier(lighting: RoomLighting, round: number | null = 1): number {
  if (!lighting.flicker) return 1
  const normalized = round !== null && Number.isFinite(round) ? Math.max(1, Math.floor(round)) : 1
  return normalized % 2 === 1 ? lighting.flicker.dim : lighting.flicker.dark
}

/** Target centre and unit horizontal downhill direction for the stair fill light, or null when no stairs exist. */
export function stairFillLayout(plan: Plan): { target: [number, number, number]; from: [number, number] } | null {
  const { n, sq } = plan
  const half = n * 0.5
  let sumX = 0
  let sumH = 0
  let sumZ = 0
  let count = 0
  let gxSum = 0
  let gzSum = 0
  let minH = Infinity
  let maxH = -Infinity
  let minX = 0
  let minZ = 0
  let maxX = 0
  let maxZ = 0

  for (let sy = 0; sy < n; sy++) {
    for (let sx = 0; sx < n; sx++) {
      const s = sq[sy * n + sx]
      if (!s.stair) continue
      const wx = sx - half + 0.5
      const wz = sy - half + 0.5
      sumX += wx
      sumH += s.h
      sumZ += wz
      count++
      if (s.h < minH) {
        minH = s.h
        minX = wx
        minZ = wz
      }
      if (s.h > maxH) {
        maxH = s.h
        maxX = wx
        maxZ = wz
      }
      const dir = stairDownDir({ sx, sy, x: wx, z: wz }, plan)
      if (dir) {
        gxSum += dir[0]
        gzSum += dir[1]
      }
    }
  }
  if (count === 0) return null

  let fx = gxSum
  let fz = gzSum
  let len = Math.hypot(fx, fz)
  if (len < 1e-6) {
    fx = minX - maxX
    fz = minZ - maxZ
    len = Math.hypot(fx, fz)
  }
  if (len < 1e-6) {
    fx = 0
    fz = 1
    len = 1
  }
  return {
    target: [sumX / count, sumH / count, sumZ / count],
    from: [fx / len, fz / len],
  }
}

/** Explicit camera world pose used by the review harness and frozen shots. */
export interface StagePose {
  pos: [number, number, number]
  target: [number, number, number]
  fov: number
}

const CAMERA_EASE_MS = 650

const CAMERA_SHAKE = map3dData.motion.cameraShake as unknown as {
  amplitude: number
  seconds: number
}

const EMPTY_OFFSETS: ReadonlyMap<string, number> = new Map()

interface CameraShake {
  startSec: number
  durationSec: number
  amplitude: number
  phaseX: number
  phaseY: number
  phaseZ: number
}

interface CameraPose {
  pos: THREE.Vector3
  target: THREE.Vector3
  fov: number
}

interface CameraOrbit {
  fromAngle: number
  deltaAngle: number
  fromRadius: number
  toRadius: number
  fromHeight: number
  toHeight: number
}

interface CameraTransition {
  fromPos: THREE.Vector3
  toPos: THREE.Vector3
  fromTarget: THREE.Vector3
  toTarget: THREE.Vector3
  fromFov: number
  toFov: number
  startMs: number
  durationMs: number
  orbit?: CameraOrbit
}

interface FlickerEase {
  from: number
  to: number
  startSec: number
  durationSec: number
}

interface TrickResultPart {
  mesh: THREE.Object3D
  part: string
  partIndex: number
  basePos: [number, number, number]
  pivotOffset: [number, number, number]
  baseScale: [number, number, number]
  rest: [number, number, number]
}

interface TrickResultEntry {
  id: string
  tile: TrickTileSpec
  props: TerrainProps
  parts: TrickResultPart[]
}

interface TrickSpringEvent {
  atSec: number
  fired: boolean
  fire: () => void
}

interface TrickSpringAnim {
  id: string
  startSec: number
  durationSec: number
  events: TrickSpringEvent[]
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

function makeAbyssMaterial(): THREE.ShaderMaterial {
  const v = map3dData.void
  return new THREE.ShaderMaterial({
    fog: false,
    uniforms: {
      uSpeckDensity: { value: v.speckDensity },
      uSpeckSize: { value: v.speckSize },
      uSpeckBrightness: { value: v.speckBrightness },
      uSpeckColor: { value: new THREE.Vector3(v.speckColor[0], v.speckColor[1], v.speckColor[2]) },
      uSpeckExtent: { value: 5 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vWorldXz;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldXz = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uSpeckDensity;
      uniform float uSpeckSize;
      uniform float uSpeckBrightness;
      uniform vec3 uSpeckColor;
      uniform float uSpeckExtent;
      varying vec2 vWorldXz;

      vec3 hash32(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
        p3 += dot(p3, p3.yxz + 33.33);
        return fract((p3.xxy + p3.yzz) * p3.zyx);
      }

      void main() {
        if (uSpeckDensity <= 0.0 || uSpeckSize <= 0.0 || uSpeckBrightness <= 0.0) {
          gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
          return;
        }
        float cellSize = 1.0 / sqrt(uSpeckDensity);
        vec2 cell = floor(vWorldXz / cellSize);
        vec2 fw = fwidth(vWorldXz);
        float px = max(max(fw.x, fw.y), 1e-5);
        float diamPx = (2.0 * uSpeckSize) / px;
        float pxFade = smoothstep(0.5, 1.5, diamPx);
        float aa = max(px * 0.75, 1e-4);

        float speck = 0.0;
        for (int dy = -1; dy <= 1; dy++) {
          for (int dx = -1; dx <= 1; dx++) {
            vec2 nb = cell + vec2(float(dx), float(dy));
            vec3 h = hash32(nb + vec2(17.3, 31.7));
            if (h.z < 0.35) {
              vec2 pt = (nb + h.xy) * cellSize;
              float d = length(vWorldXz - pt);
              float dotF = 1.0 - smoothstep(uSpeckSize * 0.15, uSpeckSize + aa, d);
              speck = max(speck, dotF);
            }
          }
        }

        float inRoom = 1.0 - step(uSpeckExtent, max(abs(vWorldXz.x), abs(vWorldXz.y)));
        vec3 col = uSpeckColor * uSpeckBrightness * speck * pxFade * inRoom;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
}

/** Replaces NaN or infinite colour values with black so bloom cannot spread them. */
const FINITE_COLOR_SHADER = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    // Test the exponent bits: some GPU compilers optimise isnan() and isinf() away.
    bool badFloat(float x) { return (floatBitsToUint(x) & 0x7f800000u) == 0x7f800000u; }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      gl_FragColor = vec4(
        badFloat(c.r) ? 0.0 : c.r,
        badFloat(c.g) ? 0.0 : c.g,
        badFloat(c.b) ? 0.0 : c.b,
        badFloat(c.a) ? 1.0 : c.a
      );
    }
  `,
}

/** Owns the WebGLRenderer, scene, lights, cameras, and active ColumnField for a container element. */
export class Stage {
  private readonly container: HTMLElement
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene: THREE.Scene
  private readonly fog: THREE.FogExp2
  private readonly camera: THREE.PerspectiveCamera
  private readonly cameraTarget = new THREE.Vector3()
  private readonly hemi: THREE.HemisphereLight
  private readonly key: THREE.DirectionalLight
  private readonly rim: THREE.DirectionalLight
  private readonly stairFill: THREE.DirectionalLight
  private readonly abyss: THREE.Mesh
  private readonly plainNormalMaterial: THREE.MeshNormalMaterial
  private readonly drawingSize = new THREE.Vector2()
  private readonly savedClearColor = new THREE.Color()
  private readonly resizeObserver: ResizeObserver
  private readonly uniforms: {
    uCam: THREE.IUniform<THREE.Vector2>
    uCut: THREE.IUniform<number>
    uHalfN: THREE.IUniform<number>
    uTime: THREE.IUniform<number>
    uDark: THREE.IUniform<THREE.Vector4[]>
    uDarkCount: THREE.IUniform<number>
    uDarkStone: THREE.IUniform<number>
    uDarkGridKeep: THREE.IUniform<number>
    uPulse: THREE.IUniform<number>
    uGrid: THREE.IUniform<number>
    uHalf: THREE.IUniform<number>
    uVein: THREE.IUniform<number>
    uSeam: THREE.IUniform<number>
    uUplight: THREE.IUniform<number>
    uUplightColor: THREE.IUniform<THREE.Vector3>
    uUplightHeight: THREE.IUniform<number>
    uIslandStart: THREE.IUniform<number>
    uIslandFade: THREE.IUniform<number>
    uIslandColor: THREE.IUniform<THREE.Vector3>
  }

  private quality: QualityLevel
  private composer: EffectComposer | null = null
  private gbufferTarget: THREE.WebGLRenderTarget | null = null
  private stone: Stone | null = null
  private stairFillPos: { target: [number, number, number]; from: [number, number] } | null = null
  private isBoss = false
  private field: ColumnField | null = null
  private fieldAnimating = false
  private readonly columnRide = new ColumnRide()
  private readonly dust: Dust
  private dustAnimating = false
  private cameraShake: CameraShake | null = null
  private doorways: Doorways | null = null
  private runeBands: RuneBands | null = null
  private darkness: DarknessVolumes | null = null
  private shafts: LightShafts | null = null
  private props: TerrainProps | null = null
  private propsAnimating = false
  private propsReducedApplied = false
  private falseWall: TerrainProps | null = null
  private falseWallSquare: { x: number; y: number } | null = null
  private standees: Standees | null = null
  /** Standees of the room before a phase change, still fading out and sinking. */
  private readonly leavingStandees: Standees[] = []
  private standeesAnimating = false
  private decor: ArenaDecor | null = null
  private decorFade: { startSec: number; durationSec: number } | null = null
  private decorAnimating = false
  private zones: Zones | null = null
  private zonesFade: { startSec: number; durationSec: number } | null = null
  /** The areas the current zones were built from, so a shift that leaves them alone does not fade them. */
  private zonesAreasKey = ''
  private tokens: Tokens | null = null
  private tokenPieces: BoardPiece[] = []
  private tokenSpecsList: TokenSpec[] = []
  private readonly tokenCellIndex = new Map<string, number>()
  private readonly tokenGroundOffsets = new Map<string, number>()
  private tokenDm = false
  private tokensAnimating = false
  private trickTiles: TrickTiles | null = null
  private trickResultsGroup: THREE.Group | null = null
  private trickResults: TrickResultEntry[] = []
  private trickPieces: BoardPiece[] = []
  private trickDm = false
  private trickSprung: { id: string; count: number }[] = []
  private trickSpecsKey = ''
  private trickResultsKey = ''
  private readonly trickSpringAnims = new Map<string, TrickSpringAnim>()
  private trickFx: TrickFx | null = null
  private trickFxAnimating = false
  private trickFxSeedCounter = 0
  private templates: Templates | null = null
  private readonly templateSurfaces = new WeakMap<Stone, ColumnSurface>()
  private templateList: SpellTemplate[] = []
  private templatesEditable = false
  private selectedTemplateId: string | null = null
  private onRender: (() => void) | null = null
  private readonly raycaster = new THREE.Raycaster()
  private readonly rayNdc = new THREE.Vector2()
  private readonly picking = new PickingOverlay()
  private selectedKey: string | null = null
  private dragPreview: DragPreviewSpec | null = null
  private exitState: ExitState | null = null
  private cameraMode: CameraMode = 'play'
  private viewTurn = 0
  private viewZoom = 1
  private viewPan: [number, number] = [0, 0]
  private manualPose: StagePose | null = null
  private transition: CameraTransition | null = null
  private baseFogDensity = 0.03
  private floor: number | null = null
  private lighting: RoomLighting = lightingFor('')
  private shadowFromTop = false
  private round: number | null = null
  private currentMultiplier = 1
  private flickerEase: FlickerEase | null = null
  private width = 0
  private height = 0
  private clockSeconds = 0
  private clockScale = 1
  private live = false
  private lastFrameMs: number | null = null
  private needsRender = false
  private rafId: number | null = null
  /** True when the previous tick scheduled its own next frame, so the next frame is consecutive with it. */
  private continuing = false
  private frameListener: ((nowMs: number, consecutive: boolean) => void) | null = null
  /** Dev-only artificial per-frame CPU burn (ms); > 0 also forces continuous frames. */
  private stressMs = 0
  private readonly gpuName: string | null = null
  private disposed = false
  /** Web Worker that builds a shifted room's stone, veins and column geometry off the main thread (created on first shift). */
  private stoneWorker: Worker | null = null
  /** Set when the worker failed to start or crashed: shifts then build on the main thread. */
  private stoneWorkerBroken = false
  private readonly stoneRequests = new StoneRequestTracker()
  private readonly stonePending = new Map<
    number,
    {
      look: RoomLook
      opts: { animate?: boolean; shift?: ShiftMotionParams }
      detail: QualitySettings['detail']
      timer: ReturnType<typeof setTimeout>
    }
  >()
  /** Times a room from opening to its first full frame (see getRoomReadyMs). */
  private readonly roomTimer = new RoomReadyTimer()
  private onRoomReady: ((ms: number) => void) | null = null
  /** True from a non-animated setRoom until the first full frame of that room is drawn. */
  private roomPending = false
  /** True once the room's shaders are compiled (or compiling is skipped), so its first frame may be drawn. */
  private compileDone = false
  /** True while a background shader compile is in flight; rendering waits for it. */
  private compiling = false
  /** Bumped to discard a stale compile result (new room, quality change, early render, dispose). */
  private compileEpoch = 0
  private compileTimer: ReturnType<typeof setTimeout> | null = null

  constructor(container: HTMLElement, opts: { quality?: QualityLevel } = {}) {
    this.container = container

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
    } catch (err) {
      throw err instanceof Error ? err : new Error('WebGL is unavailable')
    }
    this.renderer = renderer
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.AgXToneMapping
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    // renderer.info auto-resets per renderer.render() call, so accumulate across passes and
    // reset once per frame in renderFrame() instead (see getRenderStats).
    this.renderer.info.autoReset = false
    this.gpuName = readGpuName(renderer.getContext())

    const canvas = this.renderer.domElement
    canvas.style.display = 'block'
    canvas.style.width = '100%'
    canvas.style.height = '100%'

    this.scene = new THREE.Scene()
    const bgColor = new THREE.Color().setRGB(
      ATMOSPHERE.background[0],
      ATMOSPHERE.background[1],
      ATMOSPHERE.background[2],
      THREE.SRGBColorSpace,
    )
    const fogColor = new THREE.Color().setRGB(
      ATMOSPHERE.fogColor[0],
      ATMOSPHERE.fogColor[1],
      ATMOSPHERE.fogColor[2],
      THREE.SRGBColorSpace,
    )
    this.scene.background = bgColor
    this.fog = new THREE.FogExp2(fogColor, this.baseFogDensity)
    this.scene.fog = this.fog

    this.camera = new THREE.PerspectiveCamera(CAMERA_CONFIG.playFov, 1, 0.1, 200)

    this.hemi = new THREE.HemisphereLight()
    this.scene.add(this.hemi)

    this.key = new THREE.DirectionalLight()
    this.key.shadow.bias = -0.001
    this.key.shadow.normalBias = 0.08
    this.scene.add(this.key, this.key.target)

    this.rim = new THREE.DirectionalLight()
    this.rim.position.set(8, 5, 10)
    this.scene.add(this.rim)

    this.stairFill = new THREE.DirectionalLight()
    this.scene.add(this.stairFill, this.stairFill.target)

    this.abyss = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), makeAbyssMaterial())
    this.abyss.rotation.x = -Math.PI / 2
    this.abyss.position.y = map3dData.heights.voidDepth + 2
    this.abyss.userData.noGBuffer = true
    this.scene.add(this.abyss)

    this.plainNormalMaterial = new THREE.MeshNormalMaterial({ blending: THREE.NoBlending })
    this.scene.add(this.picking.group)
    this.dust = new Dust()
    this.scene.add(this.dust.points)

    const islandColor = new THREE.Color().setRGB(
      ATMOSPHERE.islandColor[0],
      ATMOSPHERE.islandColor[1],
      ATMOSPHERE.islandColor[2],
      THREE.SRGBColorSpace,
    )
    this.uniforms = {
      uCam: { value: new THREE.Vector2(0, 1) },
      uCut: { value: 1 },
      uHalfN: { value: 5 },
      uTime: { value: 0 },
      uDark: { value: Array.from({ length: DARKNESS.maxPatches }, () => new THREE.Vector4(0, 0, 0, 0)) },
      uDarkCount: { value: 0 },
      uDarkStone: { value: DARKNESS.stoneDarken },
      uDarkGridKeep: { value: DARKNESS.gridKeep },
      uPulse: { value: 0 },
      uGrid: { value: 1 },
      uHalf: { value: 0 },
      uVein: { value: 1 },
      uSeam: { value: 0 },
      uUplight: { value: 0 },
      uUplightColor: { value: new THREE.Vector3() },
      uUplightHeight: { value: 1.4 },
      uIslandStart: { value: ATMOSPHERE.islandStart },
      uIslandFade: { value: ATMOSPHERE.islandFade },
      uIslandColor: { value: new THREE.Vector3(islandColor.r, islandColor.g, islandColor.b) },
    }
    this.applyLightingValues(this.lighting, this.currentMultiplier)

    container.appendChild(canvas)

    this.resizeObserver = new ResizeObserver(this.handleResize)
    this.resizeObserver.observe(container)
    document.addEventListener('visibilitychange', this.onVisibilityChange)

    this.roomTimer.arm(performance.now())
    this.quality = opts.quality ?? defaultQuality()
    this.setQuality(this.quality)
    this.handleResize()
  }

  /** Milliseconds from opening the current room to its first full frame (shaders compiled), or null until then. */
  getRoomReadyMs(): number | null {
    return this.roomTimer.ms()
  }

  /** Register a callback fired once per room with the room-ready time in ms (null clears). */
  setOnRoomReady(cb: ((ms: number) => void) | null): void {
    if (this.disposed) return
    this.onRoomReady = cb
  }

  /** Return the active render quality tier. */
  getQuality(): QualityLevel {
    return this.quality
  }

  /** Apply a render quality tier, updating pixel ratio, shadows, post-processing, and field detail. */
  setQuality(level: QualityLevel): void {
    if (this.disposed) return
    this.quality = level
    const tier = qualityTier(level)
    const dpr = Math.min(window.devicePixelRatio || 1, tier.pixelRatio)

    this.renderer.setPixelRatio(dpr)
    if (this.width > 0 && this.height > 0) {
      this.renderer.setSize(this.width, this.height, false)
      this.renderer.getDrawingBufferSize(this.drawingSize)
      this.shafts?.setPixelScale(this.drawingSize.y * 0.5)
      this.dust.setPixelScale(this.drawingSize.y * 0.5)
    }

    this.renderer.shadowMap.enabled = tier.shadows
    this.key.castShadow = tier.shadows
    if (this.key.shadow.mapSize.x !== tier.shadowMapSize || this.key.shadow.mapSize.y !== tier.shadowMapSize) {
      this.key.shadow.mapSize.set(tier.shadowMapSize, tier.shadowMapSize)
      if (this.key.shadow.map) {
        this.key.shadow.map.dispose()
        this.key.shadow.map = null
      }
    }

    this.rebuildComposer(tier, dpr)

    if (this.tokens) {
      this.tokens.setQualityLevel(level)
      this.tokensAnimating = this.tokens.update(this.clockSeconds)
    }

    if (this.stone) {
      this.rebuildField(this.stone, tier.detail)
      this.fieldAnimating = false
      this.tokens?.setGroundOffsets(EMPTY_OFFSETS)
      this.columnRide.reset()
      COLUMN_RIDE_UNIFORMS.uRideOn.value = 0
    }

    // The composer and field were rebuilt, so a room still waiting for its first frame compiles again.
    if (this.roomPending) this.invalidateCompile()
    this.requestRender()
  }

  /** Build and display a room's stone field from its public RoomLook, optionally animating from the current room. */
  setRoom(look: RoomLook, opts?: { animate?: boolean; shift?: ShiftMotionParams }): void {
    if (this.disposed) return
    // A shift over an existing room asks a worker to build the new stone off the main thread and keeps
    // showing the old room until the reply lands; every other call builds synchronously, as before.
    if (opts?.animate && this.stone && this.field && this.requestStoneFromWorker(look, opts)) return
    this.stoneRequests.invalidate()
    this.applyRoom(look, opts, buildStone(look))
  }

  /** Post a shift's look to the stone worker. Returns false (nothing posted) when no worker can be used. */
  private requestStoneFromWorker(look: RoomLook, opts: { animate?: boolean; shift?: ShiftMotionParams }): boolean {
    const worker = this.ensureStoneWorker()
    if (!worker) return false
    const id = this.stoneRequests.next()
    const detail = qualityTier(this.quality).detail
    const request: StoneWorkerRequest = {
      id,
      look,
      detail: { maxDrums: detail.maxDrums, gold: detail.gold, chips: detail.chips },
    }
    try {
      worker.postMessage(request)
    } catch {
      this.stoneWorkerBroken = true
      return false
    }
    const timer = setTimeout(() => this.onStoneTimeout(id), map3dData.perf.shiftWorkerTimeoutMs)
    this.stonePending.set(id, { look, opts, detail, timer })
    return true
  }

  private ensureStoneWorker(): Worker | null {
    if (this.stoneWorker) return this.stoneWorker
    if (this.stoneWorkerBroken || typeof Worker === 'undefined') return null
    try {
      const worker = new Worker(new URL('../plan/stoneWorker.ts', import.meta.url), { type: 'module' })
      worker.addEventListener('message', (e: MessageEvent<StoneWorkerReply>) => this.onStoneReply(e.data))
      worker.addEventListener('error', () => this.onStoneWorkerError())
      this.stoneWorker = worker
      return worker
    } catch {
      this.stoneWorkerBroken = true
      return null
    }
  }

  private onStoneReply(reply: StoneWorkerReply): void {
    const req = this.stonePending.get(reply.id)
    if (!req) return
    this.stonePending.delete(reply.id)
    clearTimeout(req.timer)
    // A newer setRoom was made since (or the stage is gone): drop the reply.
    if (!this.stoneRequests.isCurrent(reply.id)) return
    if ('error' in reply) {
      this.applyRoom(req.look, req.opts, buildStone(req.look))
      return
    }
    const { parts } = reply
    // A stair plan's stairRise function cannot cross to the worker and back, but it is only read while
    // buildStone runs (cellTop, heightSeams), so the worker's finished stone is complete without it.
    const stone = parts.stone
    // If the quality tier changed while waiting, the worker's geometry no longer matches: let the field build its own.
    const now = qualityTier(this.quality).detail
    const same =
      now.maxDrums === req.detail.maxDrums && now.gold === req.detail.gold && now.chips === req.detail.chips
    this.applyRoom(req.look, req.opts, stone, same ? { veinField: parts.veinField, geometry: parts.geometry } : undefined)
  }

  /** No reply in time: build the newest request's room on the main thread. */
  private onStoneTimeout(id: number): void {
    const req = this.stonePending.get(id)
    if (!req) return
    this.stonePending.delete(id)
    if (!this.stoneRequests.isCurrent(id)) return
    this.applyRoom(req.look, req.opts, buildStone(req.look))
  }

  /** The worker crashed or could not load: stop using it and build any waiting shift on the main thread. */
  private onStoneWorkerError(): void {
    this.stoneWorkerBroken = true
    this.stoneWorker?.terminate()
    this.stoneWorker = null
    const waiting = [...this.stonePending.entries()]
    this.stonePending.clear()
    for (const [id, req] of waiting) {
      clearTimeout(req.timer)
      if (this.stoneRequests.isCurrent(id)) this.applyRoom(req.look, req.opts, buildStone(req.look))
    }
  }

  /** The body of setRoom: show `stone` (built here or by the worker) for `look`, using prebuilt field parts when given. */
  private applyRoom(
    look: RoomLook,
    opts: { animate?: boolean; shift?: ShiftMotionParams } | undefined,
    stone: Stone,
    prebuilt?: PrebuiltParts,
  ): void {
    if (this.disposed) return
    if (!opts?.animate) {
      // Mount or room change: time it, and hold the first frame until its shaders are compiled.
      this.roomTimer.begin(performance.now())
      this.roomPending = true
      this.invalidateCompile()
    }
    this.columnRide.reset()
    COLUMN_RIDE_UNIFORMS.uRideOn.value = 0
    this.columnRide.clear()

    const oldStone = this.stone
    const oldField = this.field
    this.stone = stone
    this.isBoss = Boolean(look.arena)
    this.floor = look.floor
    const n = stone.plan.n

    const canAnimate = Boolean(
      opts?.animate && oldStone && oldField && oldStone.plan.n === n && oldStone.seed === stone.seed,
    )

    this.uniforms.uHalf.value = (n / 2) % 1
    this.uniforms.uHalfN.value = n / 2
    ;(this.abyss.material as THREE.ShaderMaterial).uniforms.uSpeckExtent.value = n / 2

    const reduced = prefersReducedMotion()
    let waveDur = 0
    if (canAnimate && oldStone && oldField) {
      const oldTops = new Float32Array(oldStone.cells.length)
      for (let i = 0; i < oldStone.cells.length; i++) {
        oldTops[i] = oldField.topAt(i)
      }
      const remapped = keepChangedOnly(
        remapTops(oldStone.cells, oldTops, stone.cells, n),
        stone.tops,
        stone.cells,
        n,
        changedSquares(oldStone.plan.sq, stone.plan.sq, oldStone.holes, stone.holes),
      )
      const changed = changedCells(remapped, stone.tops)
      const origin = waveOrigin(stone.cells, changed, n)

      this.rebuildField(stone, qualityTier(this.quality).detail, remapped, prebuilt)

      const field = this.field
      if (field) {
        if (!reduced && changed.length > 0 && DUST_CONFIG.maxBursts > 0) {
          const stride = Math.max(1, Math.ceil(changed.length / DUST_CONFIG.maxBursts))
          let landCount = 0
          let burstCount = 0
          field.onLand = (cellIdx) => {
            if (prefersReducedMotion() || burstCount >= DUST_CONFIG.maxBursts) return
            if (landCount++ % stride !== 0) return
            const cell = stone.cells[cellIdx]
            if (!cell) return
            this.dust.burst([[cell.x, field.topAt(cellIdx), cell.z]], this.clockSeconds)
            burstCount++
            this.dustAnimating = this.dust.liveCount > 0
          }
        }
        if (opts?.shift) {
          const wavePlan = shiftWavePlan(stone.cells, n, opts.shift, origin)
          if (!reduced && recipeFor(opts.shift.kind).shudderSinking) {
            const shudder = MOTION.drop.shudder
            const sinking: number[] = []
            for (let i = 0; i < stone.cells.length; i++) {
              if (remapped[i] - stone.tops[i] > 0.5) {
                wavePlan.delay[i] += shudder
                sinking.push(i)
              }
            }
            if (sinking.length > 0) {
              field.shake(sinking, this.clockSeconds, shudder)
            }
          }
          waveDur = field.waveWith(stone.tops, this.clockSeconds, {
            ...wavePlan,
            instant: reduced,
          })
          // Dust spills from the seams as each changed column starts to move (rising and sinking alike).
          if (!reduced && changed.length > 0 && DUST_CONFIG.maxBursts > 0) {
            const startCap = Math.min(DUST_CONFIG.maxBursts, 24, changed.length)
            for (let k = 0; k < startCap; k++) {
              const cellIdx = changed[Math.floor((k * changed.length) / startCap)]
              const cell = stone.cells[cellIdx]
              if (!cell) continue
              const seamY = Math.min(remapped[cellIdx] ?? 0, stone.tops[cellIdx] ?? 0)
              this.dust.burst([[cell.x, seamY, cell.z]], this.clockSeconds + (wavePlan.delay[cellIdx] ?? 0))
            }
            this.dustAnimating = this.dust.liveCount > 0
          }
        } else {
          waveDur = field.wave(stone.tops, this.clockSeconds, origin, { instant: reduced })
        }
        this.fieldAnimating = field.busy
        this.startCameraShake(waveDur, reduced)
      }
    } else {
      this.fieldAnimating = false
      this.dust.clear()
      this.dustAnimating = false
      this.cameraShake = null
      this.trickSpringAnims.clear()
      this.disposeTrickFx()
      this.rebuildField(stone, qualityTier(this.quality).detail, stone.tops, prebuilt)
    }

    this.rebuildDoorways(stone, look)
    this.rebuildDarkness(stone, look)
    this.rebuildShafts(stone, look)
    this.rebuildProps(stone, look)
    this.rebuildFalseWall(stone.plan, this.falseWallSquare)
    this.rebuildStandees(stone, look, canAnimate && !reduced)
    this.rebuildDecor(stone, look, canAnimate, waveDur)
    const zonesAreasKey = JSON.stringify(look.areas ?? [])
    const zonesChanged = zonesAreasKey !== this.zonesAreasKey
    this.zonesAreasKey = zonesAreasKey
    this.rebuildZones(stone, look)
    if (this.zones && canAnimate && zonesChanged && !reduced && ZONES.fadeSeconds > 0) {
      this.zonesFade = {
        startSec: this.clockSeconds + waveDur,
        durationSec: ZONES.fadeSeconds,
      }
      this.zones.setOpacity(0)
    } else {
      this.zonesFade = null
      this.zones?.setOpacity(1)
    }
    this.applyTokens(true)
    this.applyTrickTiles(true)
    this.applyTemplates()
    this.stairFillPos = stairFillLayout(stone.plan)

    this.applyLighting(flavorLighting(look) ?? look.lighting, this.floor)

    const lim = n / 2 + 5
    this.key.shadow.camera.left = -lim
    this.key.shadow.camera.right = lim
    this.key.shadow.camera.top = lim
    this.key.shadow.camera.bottom = -lim
    this.key.shadow.camera.near = 1
    this.key.shadow.camera.far = 60
    this.key.shadow.camera.updateProjectionMatrix()

    this.baseFogDensity = ATMOSPHERE.fogDensityScale / (n + 4)
    if (canAnimate) {
      this.viewPan = clampPan(this.viewPan, n)
    } else {
      this.viewZoom = 1
      this.viewPan = [0, 0]
      this.applyCameraPose(this.cameraMode, true)
    }
    this.updateCameraUniforms()
    this.requestRender()
  }

  /** Play a non-stone-changing shift wave (such as push or tilt) across the current room. */
  playShift(shift: ShiftMotionParams): void {
    if (this.disposed || !this.stone || !this.field) return
    if (prefersReducedMotion()) return

    const stone = this.stone
    const field = this.field
    const plan = shiftWavePlan(stone.cells, stone.plan.n, shift)
    const waveDur = field.waveWith(stone.tops, this.clockSeconds, plan)
    this.fieldAnimating = field.busy

    if (DUST_CONFIG.maxBursts > 0) {
      const rippling: number[] = []
      for (let i = 0; i < plan.ripple.length; i++) {
        if (plan.ripple[i] !== 0) rippling.push(i)
      }
      if (rippling.length > 0) {
        rippling.sort((a, b) => plan.delay[a] - plan.delay[b])
        const burstCap = Math.min(DUST_CONFIG.maxBursts, 24, rippling.length)
        for (let k = 0; k < burstCap; k++) {
          const cellIdx = rippling[Math.floor((k * rippling.length) / burstCap)]
          const cell = stone.cells[cellIdx]
          if (!cell) continue
          this.dust.burst([[cell.x, stone.tops[cellIdx] ?? 0, cell.z]], this.clockSeconds + plan.delay[cellIdx])
        }
        this.dustAnimating = this.dust.liveCount > 0
      }
    }

    this.startCameraShake(waveDur, false)
    if (field.busy) {
      this.syncTokenGroundOffsets()
      this.syncColumnRide()
    }
    this.requestRender()
  }

  /** Play a boss creature body motion for a public ShiftStamp on any matching built body. */
  playCreatureMove(stamp: ShiftStamp): void {
    if (this.disposed || !this.stone || !this.tokens) return
    this.tokens.faceCamera(this.camera)
    const target =
      stamp.x !== undefined && stamp.y !== undefined ? this.squareCenterWorld(stamp.x, stamp.y, 1, 1) : null
    this.tokens.playCreatureMove(stamp, target, this.clockSeconds)
    this.tokensAnimating = this.tokens.update(this.clockSeconds)
    this.requestRender()
  }

  /**
   * Play a Wardstone stone step for a public StepStamp: the token sinks into its column and rises out of the target column,
   * the two columns dip and lift, and dust puffs at both squares. Does nothing without a room or for an unknown token.
   */
  playStoneStep(stamp: StepStamp): void {
    if (this.disposed || !this.stone || !this.tokens) return
    const spec = this.tokenSpecsList.find((s) => s.key === stamp.key)
    if (!spec) return
    const { w, h } = spec.footprint
    const from = this.squareCenterWorld(stamp.fromX, stamp.fromY, w, h)
    const to = this.squareCenterWorld(stamp.x, stamp.y, w, h)
    if (!from || !to) return

    const now = this.clockSeconds
    this.tokens.playStoneStep(stamp.key, from, to, now)
    this.tokensAnimating = this.tokens.update(now)

    if (!prefersReducedMotion()) {
      const swallow = STONE_STEP.sinkSec + STONE_STEP.holdSec
      const field = this.field
      if (field) {
        field.bump(this.footprintCellIndexes(stamp.fromX, stamp.fromY, w, h), now, -STONE_STEP.columnDip, swallow)
        field.bump(this.footprintCellIndexes(stamp.x, stamp.y, w, h), now, STONE_STEP.columnLift, STONE_STEP.riseSec, swallow)
        this.fieldAnimating = field.busy
        if (field.busy) {
          this.syncTokenGroundOffsets()
          this.syncColumnRide()
        }
      }
      if (STONE_STEP.dust && DUST_CONFIG.maxBursts > 0) {
        this.dust.burst([from], now)
        this.dust.burst([to], now + swallow)
        this.dustAnimating = this.dust.liveCount > 0
      }
    }
    this.requestRender()
  }

  /** Indices into `stone.cells` of the columns standing in a w by h footprint with top-left square (x, y); the nearest column if none. */
  private footprintCellIndexes(x: number, y: number, w: number, h: number): number[] {
    const stone = this.stone
    if (!stone) return []
    const out: number[] = []
    for (let i = 0; i < stone.cells.length; i++) {
      const c = stone.cells[i]
      if (c.sx >= x && c.sx < x + w && c.sy >= y && c.sy < y + h) out.push(i)
    }
    if (out.length === 0) {
      const half = stone.plan.n * 0.5
      const nearest = nearestCellIndex(stone.cells, x + w * 0.5 - half, y + h * 0.5 - half)
      if (nearest >= 0) out.push(nearest)
    }
    return out
  }

  private startCameraShake(
    waveDur: number,
    reduced: boolean,
    durationSec = CAMERA_SHAKE.seconds,
    startSec = this.clockSeconds,
  ): void {
    if (!reduced && waveDur > 0 && CAMERA_SHAKE.amplitude > 0 && durationSec > 0) {
      this.cameraShake = {
        startSec,
        durationSec,
        amplitude: CAMERA_SHAKE.amplitude,
        phaseX: Math.random() * Math.PI * 2,
        phaseY: Math.random() * Math.PI * 2,
        phaseZ: Math.random() * Math.PI * 2,
      }
    } else {
      this.cameraShake = null
    }
  }

  /** Frame the room in the play, top, or low reveal view, clearing any manual pose override. */
  setCamera(mode: CameraMode, instant = false): void {
    if (this.disposed) return
    const hadManual = this.manualPose !== null
    this.manualPose = null
    const changed = mode !== this.cameraMode
    const hadZoomOrPan = this.viewZoom !== 1 || this.viewPan[0] !== 0 || this.viewPan[1] !== 0
    this.cameraMode = mode
    this.viewZoom = 1
    this.viewPan = [0, 0]
    if (!this.stone) return
    if (!changed && !hadManual && !hadZoomOrPan && !this.transition && !instant) return
    this.applyCameraPose(mode, instant || prefersReducedMotion())
    this.requestRender()
  }

  /** Return the current view state (turn step, zoom factor, and world XZ pan). */
  getView(): CameraView {
    return {
      turn: this.viewTurn,
      zoom: this.viewZoom,
      pan: [this.viewPan[0], this.viewPan[1]],
    }
  }

  /** Rotate the camera view around the room centre in 90-degree clockwise (1) or counter-clockwise (-1) steps. */
  turnCamera(step: 1 | -1): void {
    if (this.disposed) return
    if (step !== 1 && step !== -1) return
    this.viewTurn = normalizeTurn(this.viewTurn + step)
    if (this.manualPose || !this.stone || this.cameraMode === 'low') return

    const instant = prefersReducedMotion() || CAMERA_CONFIG.turnMs <= 0
    if (instant) {
      this.applyCameraPose(this.cameraMode, true)
      this.requestRender()
      return
    }

    const next = this.computePose(this.cameraMode, this.stone)
    const fromOffsetX = this.camera.position.x - this.cameraTarget.x
    const fromOffsetZ = this.camera.position.z - this.cameraTarget.z
    const toOffsetX = next.pos.x - next.target.x
    const toOffsetZ = next.pos.z - next.target.z
    const fromAngle = Math.atan2(fromOffsetZ, fromOffsetX)
    const toAngle = Math.atan2(toOffsetZ, toOffsetX)
    let deltaAngle = toAngle - fromAngle
    while (deltaAngle > Math.PI) deltaAngle -= Math.PI * 2
    while (deltaAngle <= -Math.PI) deltaAngle += Math.PI * 2
    if (step > 0 && deltaAngle <= 0) deltaAngle += Math.PI * 2
    if (step < 0 && deltaAngle >= 0) deltaAngle -= Math.PI * 2

    this.transition = {
      fromPos: this.camera.position.clone(),
      toPos: next.pos,
      fromTarget: this.cameraTarget.clone(),
      toTarget: next.target,
      fromFov: this.camera.fov,
      toFov: next.fov,
      startMs: performance.now(),
      durationMs: CAMERA_CONFIG.turnMs,
      orbit: {
        fromAngle,
        deltaAngle,
        fromRadius: Math.hypot(fromOffsetX, fromOffsetZ),
        toRadius: Math.hypot(toOffsetX, toOffsetZ),
        fromHeight: this.camera.position.y - this.cameraTarget.y,
        toHeight: next.pos.y - next.target.y,
      },
    }
    this.requestRender()
  }

  /** Zoom the camera by a multiplicative factor, optionally keeping the world y=0 point at the NDC anchor fixed. */
  zoomCamera(factor: number, anchor?: { ndcX: number; ndcY: number }): void {
    if (this.disposed || this.manualPose || !this.stone || this.cameraMode === 'low') return
    if (!Number.isFinite(factor) || factor <= 0) return

    if (this.transition) {
      this.transition = null
      this.applyCameraPose(this.cameraMode, true)
    }

    const oldZoom = this.viewZoom
    const newZoom = clampZoom(oldZoom * factor)
    if (newZoom <= 1) {
      if (oldZoom === 1 && this.viewPan[0] === 0 && this.viewPan[1] === 0) return
      this.viewZoom = 1
      this.viewPan = [0, 0]
      this.applyCameraPose(this.cameraMode, true)
      this.requestRender()
      return
    }

    if (anchor && Number.isFinite(anchor.ndcX) && Number.isFinite(anchor.ndcY)) {
      const before = this.floorPointAtNdc(anchor.ndcX, anchor.ndcY)
      this.viewZoom = newZoom
      this.applyCameraPose(this.cameraMode, true)
      if (before) {
        const after = this.floorPointAtNdc(anchor.ndcX, anchor.ndcY)
        if (after) {
          this.viewPan = clampPan(
            [this.viewPan[0] + before[0] - after[0], this.viewPan[1] + before[1] - after[1]],
            this.stone.plan.n,
          )
          this.applyCameraPose(this.cameraMode, true)
        }
      }
    } else {
      this.viewZoom = newZoom
      this.viewPan = clampPan(this.viewPan, this.stone.plan.n)
      this.applyCameraPose(this.cameraMode, true)
    }
    this.requestRender()
  }

  /** Pan the camera across the floor plane (y=0) from a screen-pixel pointer delta so the ground follows the pointer. */
  panCamera(dxPx: number, dyPx: number): void {
    if (this.disposed || this.manualPose || !this.stone || this.cameraMode === 'low') return
    if (!Number.isFinite(dxPx) || !Number.isFinite(dyPx)) return
    if (dxPx === 0 && dyPx === 0) return
    if (this.viewZoom <= 1) return
    if (this.width <= 0 || this.height <= 0) return

    if (this.transition) {
      this.transition = null
      this.applyCameraPose(this.cameraMode, true)
    }

    const center = this.floorPointAtNdc(0, 0)
    const eps = 0.01
    const stepX = this.floorPointAtNdc(eps, 0)
    const stepY = this.floorPointAtNdc(0, eps)
    if (!center || !stepX || !stepY) return

    const dNdcX = (2 * dxPx) / this.width
    const dNdcY = -(2 * dyPx) / this.height
    const dWorldX = ((stepX[0] - center[0]) / eps) * dNdcX + ((stepY[0] - center[0]) / eps) * dNdcY
    const dWorldZ = ((stepX[1] - center[1]) / eps) * dNdcX + ((stepY[1] - center[1]) / eps) * dNdcY

    this.viewPan = clampPan([this.viewPan[0] - dWorldX, this.viewPan[1] - dWorldZ], this.stone.plan.n)
    this.applyCameraPose(this.cameraMode, true)
    this.requestRender()
  }

  /** Reset turn, zoom, and pan back to the default framing for the active camera mode. */
  resetView(): void {
    if (this.disposed) return
    this.viewTurn = 0
    this.viewZoom = 1
    this.viewPan = [0, 0]
    if (this.manualPose || !this.stone) return
    this.applyCameraPose(this.cameraMode, prefersReducedMotion())
    this.requestRender()
  }

  /** Override the camera with an exact world pose (instant), or pass null to return to the active preset. */
  setCameraPose(pose: StagePose | null): void {
    if (this.disposed) return
    if (!pose) {
      this.manualPose = null
      if (this.stone) {
        this.applyCameraPose(this.cameraMode, true)
        this.requestRender()
      }
      return
    }
    this.manualPose = {
      pos: [pose.pos[0], pose.pos[1], pose.pos[2]],
      target: [pose.target[0], pose.target[1], pose.target[2]],
      fov: pose.fov,
    }
    this.applyDirectPose(this.manualPose)
    this.requestRender()
  }

  /** Return the camera's current world position, target, and vertical field of view. */
  getCameraPose(): StagePose {
    return {
      pos: [this.camera.position.x, this.camera.position.y, this.camera.position.z],
      target: [this.cameraTarget.x, this.cameraTarget.y, this.cameraTarget.z],
      fov: this.camera.fov,
    }
  }

  /** Set the exit reveal and DM marker state (passed separately from public RoomLook). */
  setExitState(state: ExitState | null): void {
    if (this.disposed) return
    this.exitState = state ? { ...state } : null
    this.doorways?.setExitState(this.exitState)
    this.requestRender()
  }

  /** Set the revealed false wall square (passed separately from public RoomLook). */
  setFalseWall(square: { x: number; y: number } | null): void {
    if (this.disposed) return
    this.falseWallSquare = square ? { x: square.x, y: square.y } : null
    if (this.stone) {
      this.rebuildFalseWall(this.stone.plan, this.falseWallSquare)
    }
    this.requestRender()
  }

  /** Set the creature board pieces and viewer role (snaps on room rebuild, hops on moves). */
  setTokens(pieces: BoardPiece[], dm: boolean): void {
    if (this.disposed) return
    this.tokenPieces = pieces
    this.tokenDm = dm
    if (!this.stone) return
    this.applyTokens(false)
    this.requestRender()
  }

  /** Set the board pieces, viewer role, and sprung trick counts for 3D trick tiles. */
  setTricks(pieces: BoardPiece[], dm: boolean, sprung: readonly { id: string; count: number }[]): void {
    if (this.disposed) return
    this.trickPieces = pieces
    this.trickDm = dm
    this.trickSprung = sprung.map((s) => ({ id: s.id, count: s.count }))
    if (!this.stone) return
    if (this.applyTrickTiles()) {
      this.requestRender()
    }
  }

  /** Play the spring motion for a sprung trick id (restarts if already playing). */
  playTrickSpring(id: string): void {
    if (this.disposed || !this.stone) return
    const entries = this.trickResults.filter((r) => r.id === id)
    if (entries.length === 0) return
    const durationSec = trickSpringTimeline(id)
    if (durationSec <= 0) return
    if (prefersReducedMotion()) return

    const startSec = this.clockSeconds
    const events = this.buildTrickSpringEvents(id, entries, startSec)
    this.trickSpringAnims.set(id, { id, startSec, durationSec, events })
    this.updateTrickSprings()
    this.requestRender()
  }

  /** Set the spell area templates and whether DM origin handles are shown and pickable. */
  setTemplates(list: readonly SpellTemplate[], editable: boolean): void {
    if (this.disposed) return
    this.templateList = list.map((t) => ({ ...t }))
    this.templatesEditable = editable
    if (!this.stone) return
    this.applyTemplates()
    this.requestRender()
  }

  /** Highlight a selected template handle, or pass null to clear. */
  setSelectedTemplate(id: string | null): void {
    if (this.disposed) return
    if (this.selectedTemplateId === id) return
    this.selectedTemplateId = id
    this.templates?.setSelected(this.templatesEditable ? id : null)
    this.requestRender()
  }

  /** Raycast template origin handles for an NDC pointer position, returning the hit template id or null. */
  pickTemplateHandle(ndcX: number, ndcY: number): string | null {
    if (
      this.disposed ||
      !this.stone ||
      !this.templates ||
      !this.templatesEditable ||
      !Number.isFinite(ndcX) ||
      !Number.isFinite(ndcY)
    ) {
      return null
    }
    this.camera.updateMatrixWorld()
    this.rayNdc.set(ndcX, ndcY)
    this.raycaster.setFromCamera(this.rayNdc, this.camera)
    return this.templates.pickHandle(this.raycaster)
  }

  /** Raycast the floor plane or column tops and return fractional square coordinates, or null. */
  pickPoint(ndcX: number, ndcY: number): { x: number; y: number } | null {
    if (this.disposed || !this.stone || !Number.isFinite(ndcX) || !Number.isFinite(ndcY)) {
      return null
    }
    this.camera.updateMatrixWorld()
    this.rayNdc.set(ndcX, ndcY)
    this.raycaster.setFromCamera(this.rayNdc, this.camera)
    const { origin, direction } = this.raycaster.ray
    return pointUnderRay(
      [origin.x, origin.y, origin.z],
      [direction.x, direction.y, direction.z],
      this.stone.plan,
    )
  }

  /** Return container CSS pixel positions for each active template's origin label. */
  getTemplateLabels(): { id: string; x: number; y: number }[] {
    if (this.disposed || !this.stone || this.templateList.length === 0) return []
    const plan = this.stone.plan
    const half = plan.n * 0.5
    const out: { id: string; x: number; y: number }[] = []
    for (const t of this.templateList) {
      const y = surfaceHeightAt(plan, t.x, t.y) + TEMPLATES.lift
      const screen = this.projectToScreen([t.x - half, y, t.y - half])
      if (screen) {
        out.push({ id: t.id, x: screen.x, y: screen.y })
      }
    }
    return out
  }

  /** Register a lightweight callback invoked after each rendered frame (used to reposition HTML labels). */
  setOnRender(cb: (() => void) | null): void {
    if (this.disposed) return
    this.onRender = cb
  }

  /** Raycast live tokens first, then grid squares via `squareUnderRay`, for an NDC pointer position. */
  pick(ndcX: number, ndcY: number): { tokenKey: string | null; square: { x: number; y: number } | null } {
    if (this.disposed || !this.stone || !Number.isFinite(ndcX) || !Number.isFinite(ndcY)) {
      return { tokenKey: null, square: null }
    }
    this.camera.updateMatrixWorld()
    this.rayNdc.set(ndcX, ndcY)
    this.raycaster.setFromCamera(this.rayNdc, this.camera)

    let tokenKey: string | null = null
    if (this.tokens) {
      this.tokens.group.updateMatrixWorld(true)
      const hits = this.raycaster.intersectObject(this.tokens.group, true)
      for (const hit of hits) {
        const key = this.tokens.keyOf(hit.object)
        if (key) {
          tokenKey = key
          break
        }
      }
    }

    const { origin, direction } = this.raycaster.ray
    const square = squareUnderRay(
      [origin.x, origin.y, origin.z],
      [direction.x, direction.y, direction.z],
      this.stone.plan,
    )
    return { tokenKey, square }
  }

  /** Highlight a selected token with a base ring, or pass null to clear. */
  setSelected(key: string | null): void {
    if (this.disposed) return
    if (this.selectedKey === key) return
    this.selectedKey = key
    this.syncSelectionOverlay()
    this.requestRender()
  }

  /** Show or clear the drag target outline, dashed path line, and token lift. */
  setDragPreview(preview: DragPreviewSpec | null): void {
    if (this.disposed) return
    const cur = this.dragPreview
    if (
      cur === preview ||
      (cur !== null &&
        preview !== null &&
        cur.key === preview.key &&
        cur.from.x === preview.from.x &&
        cur.from.y === preview.from.y &&
        cur.to.x === preview.to.x &&
        cur.to.y === preview.to.y &&
        cur.w === preview.w &&
        cur.h === preview.h)
    ) {
      return
    }
    this.dragPreview = preview
      ? {
          key: preview.key,
          from: { x: preview.from.x, y: preview.from.y },
          to: { x: preview.to.x, y: preview.to.y },
          w: preview.w,
          h: preview.h,
        }
      : null
    this.tokens?.setLift(this.dragPreview ? this.dragPreview.key : null, this.dragPreview ? PICKING.liftHeight : 0)
    this.picking.setDragPreview(this.dragPreview, this.stone?.plan ?? null)
    this.requestRender()
  }

  /** Project a world-space point into container CSS pixel coordinates, or null if behind the camera. */
  projectToScreen(world: readonly [number, number, number]): { x: number; y: number } | null {
    if (this.disposed || this.width <= 0 || this.height <= 0) return null
    this.camera.updateMatrixWorld()
    const v = new THREE.Vector3(world[0], world[1], world[2]).project(this.camera)
    if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z) || v.z < -1 || v.z > 1) {
      return null
    }
    return {
      x: (v.x * 0.5 + 0.5) * this.width,
      y: (-v.y * 0.5 + 0.5) * this.height,
    }
  }

  /** World-space surface centre of a square or footprint, or null before a room is loaded. */
  squareCenterWorld(x: number, y: number, w = 1, h = 1): [number, number, number] | null {
    if (this.disposed || !this.stone) return null
    const plan = this.stone.plan
    const half = plan.n * 0.5
    return [x + w * 0.5 - half, footprintSurfaceY(plan, x, y, w, h), y + h * 0.5 - half]
  }

  /** World-space anchor above a live token card for floating HTML labels, or null if absent. */
  tokenAnchorWorld(key: string): [number, number, number] | null {
    if (this.disposed) return null
    const spec = this.tokenSpecsList.find((s) => s.key === key)
    if (!spec) return null
    const scaleFactor = spec.baseRadius / TOKENS.baseRadius
    const cardTop = TOKENS.baseHeight + TOKENS.cardLift + TOKENS.cardHeight * scaleFactor
    return [spec.centre[0], spec.centre[1] + cardTop, spec.centre[2]]
  }

  /** Flare the gold veins: 0 is the faint resting glow, 1 is full flare (when the dungeon acts). */
  setVeinFlare(v: number): void {
    if (this.disposed) return
    this.uniforms.uPulse.value = Number.isFinite(v) ? Math.max(0, v) : 0
    this.requestRender()
  }

  /** Set the current combat round (null counts as round 1), easing flickering room lights smoothly. */
  setRound(round: number | null): void {
    if (this.disposed) return
    this.round = round
    if (!this.stone || !this.lighting.flicker) return

    const target = flickerMultiplier(this.lighting, round)
    const activeTarget = this.flickerEase ? this.flickerEase.to : this.currentMultiplier
    if (Math.abs(target - activeTarget) < 1e-9) return

    const durationSec = this.lighting.flicker.swellSeconds
    if (durationSec <= 0) {
      this.flickerEase = null
      this.currentMultiplier = target
      this.applyLightingMultiplier(target)
      this.requestRender()
      return
    }

    this.flickerEase = {
      from: this.currentMultiplier,
      to: target,
      startSec: this.clockSeconds,
      durationSec,
    }
    this.requestRender()
  }

  /** Set the virtual clock time (seconds) driving uTime and request a render. */
  setTime(seconds: number): void {
    if (this.disposed) return
    this.clockSeconds = Number.isFinite(seconds) ? seconds : 0
    this.uniforms.uTime.value = this.clockSeconds
    this.lastFrameMs = null
    this.updateFlicker()
    this.updateTrickSprings()
    this.updateField()
    this.updateDust()
    this.updateZonesFade()
    this.updateCameraShake()
    this.updateProps()
    this.updateTokens()
    this.requestRender()
  }

  /** Set the virtual clock speed multiplier (0 freezes time). */
  setTimeScale(v: number): void {
    if (this.disposed) return
    this.clockScale = Number.isFinite(v) ? v : 0
    if (this.hasClockAnimation() && this.clockScale > 0) {
      this.scheduleFrame()
    }
  }

  /** Toggle continuous frame-by-frame rendering and virtual clock advancement. */
  setLive(on: boolean): void {
    if (this.disposed) return
    if (this.live === on) return
    this.live = on
    this.lastFrameMs = null
    if (on) {
      // The next frame follows an idle pause, so its interval is not render time.
      this.continuing = false
      this.scheduleFrame()
    }
  }

  /**
   * Register a per-frame callback fired with the rAF timestamp after each rendered frame (null clears).
   * `consecutive` is true when this frame was scheduled by the previous tick's own continue-animating
   * step, so the interval since the previous frame is real render time, not idle time.
   */
  setFrameListener(cb: ((nowMs: number, consecutive: boolean) => void) | null): void {
    if (this.disposed) return
    this.frameListener = cb
  }

  /**
   * Set a dev-only artificial CPU burn per rendered frame (ms), for proving the fallback
   * path works on slow devices; > 0 keeps the stage live, 0 returns it to on-demand rendering.
   */
  setStressMs(ms: number): void {
    if (this.disposed) return
    const next = Number.isFinite(ms) ? Math.max(0, ms) : 0
    if (next === this.stressMs) return
    const wasOn = this.stressMs > 0
    this.stressMs = next
    if (wasOn !== next > 0) {
      this.setLive(next > 0)
    }
  }

  /** Return whole-frame render stats (draw calls, triangles, pixel ratio, drawing buffer size, GPU), or null when disposed. */
  getRenderStats(): RenderStats | null {
    if (this.disposed) return null
    return {
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      pixelRatio: this.renderer.getPixelRatio(),
      width: this.drawingSize.x,
      height: this.drawingSize.y,
      gpu: this.gpuName,
    }
  }

  /** Turn every built creature body off (portrait cards stand in) or back on; no-op once disposed. */
  setBodiesSuppressed(suppressed: boolean): void {
    if (this.disposed) return
    this.tokens?.setBodiesSuppressed(suppressed)
    this.requestRender()
  }

  /** True when any token currently shows a built creature body; false once disposed. */
  hasBuiltBodies(): boolean {
    if (this.disposed) return false
    return this.tokens?.hasBuiltBodies() ?? false
  }

  /** Finish any active camera transition and render one frame synchronously. */
  renderNow(): void {
    if (this.disposed) return
    if (this.transition) {
      const { toPos, toTarget, toFov } = this.transition
      this.transition = null
      this.camera.position.copy(toPos)
      this.cameraTarget.copy(toTarget)
      this.camera.fov = toFov
      this.camera.lookAt(this.cameraTarget)
      this.camera.updateProjectionMatrix()
      this.updateFogForDistance()
    }
    this.updateFlicker()
    this.updateTrickSprings()
    this.updateField()
    this.updateDust()
    this.updateZonesFade()
    this.updateCameraShake()
    this.updateProps()
    this.updateTokens()
    this.renderFrame()
  }

  /** Stop the render loop, disconnect observers, and release all GPU and DOM resources. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.stoneRequests.close()
    for (const req of this.stonePending.values()) clearTimeout(req.timer)
    this.stonePending.clear()
    this.stoneWorker?.terminate()
    this.stoneWorker = null
    this.invalidateCompile()
    this.roomPending = false
    this.onRoomReady = null
    this.flickerEase = null
    this.fieldAnimating = false
    this.dustAnimating = false
    this.zonesFade = null
    this.cameraShake = null
    this.propsAnimating = false
    this.propsReducedApplied = false
    this.tokensAnimating = false

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
    document.removeEventListener('visibilitychange', this.onVisibilityChange)
    this.resizeObserver.disconnect()

    this.scene.remove(this.picking.group)
    this.picking.dispose()
    this.scene.remove(this.dust.points)
    this.dust.dispose()
    this.dragPreview = null
    this.selectedKey = null
    this.tokenSpecsList = []
    this.tokenCellIndex.clear()
    this.tokenGroundOffsets.clear()
    this.onRender = null
    this.frameListener = null
    this.templateList = []
    this.templatesEditable = false
    this.selectedTemplateId = null

    if (this.templates) {
      this.scene.remove(this.templates.group)
      this.templates.dispose()
      this.templates = null
    }
    if (this.tokens) {
      this.scene.remove(this.tokens.group)
      this.tokens.dispose()
      this.tokens = null
    }
    if (this.trickTiles) {
      this.scene.remove(this.trickTiles.group)
      this.trickTiles.dispose()
      this.trickTiles = null
    }
    this.trickSpringAnims.clear()
    this.disposeTrickResults()
    this.trickPieces = []
    this.trickSprung = []
    this.trickSpecsKey = ''
    this.trickResultsKey = ''
    if (this.zones) {
      this.scene.remove(this.zones.group)
      this.zones.dispose()
      this.zones = null
    }
    if (this.standees) {
      this.scene.remove(this.standees.group)
      this.standees.dispose()
      this.standees = null
    }
    this.disposeLeavingStandees()
    this.standeesAnimating = false
    if (this.decor) {
      this.scene.remove(this.decor.group)
      this.decor.dispose()
      this.decor = null
    }
    this.decorFade = null
    this.decorAnimating = false
    if (this.falseWall) {
      this.scene.remove(this.falseWall.group)
      this.falseWall.dispose()
      this.falseWall = null
    }
    if (this.props) {
      this.scene.remove(this.props.group)
      this.props.dispose()
      this.props = null
    }
    this.columnRide.clear()
    if (this.shafts) {
      this.scene.remove(this.shafts.group)
      this.shafts.dispose()
      this.shafts = null
    }
    if (this.darkness) {
      this.scene.remove(this.darkness.group)
      this.darkness.dispose()
      this.darkness = null
    }
    if (this.runeBands) {
      this.scene.remove(this.runeBands.group)
      this.runeBands.dispose()
      this.runeBands = null
    }
    if (this.doorways) {
      this.scene.remove(this.doorways.group)
      this.doorways.dispose()
      this.doorways = null
    }
    if (this.field) {
      this.scene.remove(this.field.mesh)
      this.field.dispose()
      this.field = null
    }
    this.disposeComposer()
    this.plainNormalMaterial.dispose()
    this.abyss.geometry.dispose()
    ;(this.abyss.material as THREE.Material).dispose()
    this.key.shadow.map?.dispose()

    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  private rebuildField(
    stone: Stone,
    detail: QualitySettings['detail'],
    initialTops: Float32Array = stone.tops,
    prebuilt?: PrebuiltParts,
  ): void {
    if (this.field) {
      this.scene.remove(this.field.mesh)
      this.field.dispose()
      this.field = null
    }
    const field = new ColumnField(stone, this.uniforms, detail, prebuilt)
    field.snap(initialTops)
    this.field = field
    this.scene.add(field.mesh)
  }

  private rebuildDoorways(stone: Stone, look: RoomLook): void {
    if (this.doorways) {
      this.scene.remove(this.doorways.group)
      this.doorways.dispose()
      this.doorways = null
    }
    if (this.runeBands) {
      this.scene.remove(this.runeBands.group)
      this.runeBands.dispose()
      this.runeBands = null
    }
    if (look.arena && stone.plan.doors.length === 0) return
    const doorways = new Doorways(stone.plan, stone.seed)
    doorways.setExitState(this.exitState)
    doorways.setRuneLight((this.lighting.runeGlow ?? 0) * this.currentMultiplier)
    this.doorways = doorways
    this.scene.add(doorways.group)

    const runeBands = new RuneBands(stone.plan, stone.seed)
    runeBands.setRuneLight((this.lighting.runeGlow ?? 0) * this.currentMultiplier)
    this.runeBands = runeBands
    this.scene.add(runeBands.group)
  }

  private rebuildDarkness(stone: Stone, look: RoomLook): void {
    if (this.darkness) {
      this.scene.remove(this.darkness.group)
      this.darkness.dispose()
      this.darkness = null
    }
    const rects = darknessRects(look)
    this.uniforms.uDarkCount.value = rects.length
    const vecs = this.uniforms.uDark.value
    for (let i = 0; i < vecs.length; i++) {
      const r = rects[i]
      if (r) {
        vecs[i].set(r.x0, r.z0, r.x1, r.z1)
      } else {
        vecs[i].set(0, 0, 0, 0)
      }
    }
    // Opacity 0 in data turns the visible volumes off; the stone inside still goes dark.
    if (rects.length === 0 || DARKNESS.opacity <= 0) return
    const darkness = new DarknessVolumes(rects, stone.plan)
    this.darkness = darkness
    this.scene.add(darkness.group)
  }

  private rebuildShafts(stone: Stone, look: RoomLook): void {
    if (this.shafts) {
      this.scene.remove(this.shafts.group)
      this.shafts.dispose()
      this.shafts = null
    }
    const lighting = lightingFor(flavorLighting(look) ?? look.lighting, look.floor)
    const layout = shaftLayoutFor(stone.plan, look, stone.seed, lighting.shaftCount)
    if (layout.length === 0) return
    const keyDir = new THREE.Vector3(
      lighting.keyPosition[0],
      lighting.keyPosition[1],
      lighting.keyPosition[2],
    ).normalize()
    const shafts = new LightShafts(layout, keyDir, SHAFTS, this.uniforms.uTime, stone.seed)
    if (this.width > 0 && this.height > 0) {
      this.renderer.getDrawingBufferSize(this.drawingSize)
      shafts.setPixelScale(this.drawingSize.y * 0.5)
    }
    this.shafts = shafts
    this.scene.add(shafts.group)
  }

  private rebuildProps(stone: Stone, look: RoomLook): void {
    if (this.props) {
      this.scene.remove(this.props.group)
      this.props.dispose()
      this.props = null
    }
    this.columnRide.clear('props')
    this.propsAnimating = false
    this.propsReducedApplied = false
    const specs = [...propLayout(stone.plan, look, stone.seed), ...flavorLayout(stone.plan, look, stone.seed)]
    if (specs.length === 0) return
    const props = new TerrainProps(specs)
    this.wrapAndTrack(props.group, 'props', stone.cells)
    this.props = props
    this.scene.add(props.group)
    this.updateProps()
    if (this.field?.busy) {
      this.syncColumnRide()
    }
  }

  private rebuildFalseWall(plan: Stone['plan'], square: { x: number; y: number } | null): void {
    if (this.falseWall) {
      this.scene.remove(this.falseWall.group)
      this.falseWall.dispose()
      this.falseWall = null
    }
    const specs = falseWallLayout(plan, square)
    if (specs.length === 0) return
    const falseWall = new TerrainProps(specs)
    this.falseWall = falseWall
    this.scene.add(falseWall.group)
  }

  private rebuildStandees(stone: Stone, look: RoomLook, fade: boolean): void {
    this.disposeLeavingStandees()
    const old = this.standees
    this.standees = null
    const specs = standeeLayout(stone.plan, look)
    const next = specs.length > 0 ? new Standees(specs, { onLoad: () => this.requestRender() }) : null
    if (next) {
      this.standees = next
      this.scene.add(next.group)
    }
    if (old) {
      // At a phase change, objects that left the look fade out and sink while new ones fade in and rise.
      const oldKeys = old.keys()
      if (fade) old.fadeOut(this.clockSeconds, next ? next.keys() : new Set<string>())
      if (fade && old.hasActiveFades()) {
        this.leavingStandees.push(old)
      } else {
        this.scene.remove(old.group)
        old.dispose()
      }
      if (fade) next?.fadeIn(this.clockSeconds, oldKeys)
    }
    this.standeesAnimating = this.updateStandees()
  }

  private disposeLeavingStandees(): void {
    for (const leaving of this.leavingStandees) {
      this.scene.remove(leaving.group)
      leaving.dispose()
    }
    this.leavingStandees.length = 0
  }

  private rebuildDecor(stone: Stone, look: RoomLook, canAnimate: boolean, delaySec: number): void {
    const hadKey = this.decor?.key ?? null
    if (this.decor) {
      this.scene.remove(this.decor.group)
      this.decor.dispose()
      this.decor = null
    }
    this.decorFade = null
    const decor = buildArenaDecor(look, stone.plan)
    if (!decor) {
      this.decorAnimating = false
      return
    }
    this.decor = decor
    this.scene.add(decor.group)
    // Fade in over the room animation when it appears (a phase change), not on every rebuild.
    if (canAnimate && hadKey !== decor.key && !prefersReducedMotion() && decor.fadeSeconds > 0) {
      this.decorFade = { startSec: this.clockSeconds + delaySec, durationSec: decor.fadeSeconds }
      decor.setOpacity(0)
    }
    this.decorAnimating = this.updateDecor()
  }

  private rebuildZones(stone: Stone, look: RoomLook): void {
    if (this.zones) {
      this.scene.remove(this.zones.group)
      this.zones.dispose()
      this.zones = null
    }
    this.zonesFade = null
    const specs = zoneLayout(stone.plan, stone.holes, look.areas ?? [])
    if (specs.length === 0) return
    const zones = new Zones(specs, stone.plan, { onLoad: () => this.requestRender() }, this.surfaceFor(stone))
    this.zones = zones
    this.scene.add(zones.group)
  }

  private applyTokens(instant: boolean): void {
    if (!this.stone) return
    if (!this.tokens) {
      this.tokens = new Tokens({ onLoad: () => this.requestRender() })
      this.tokens.setViewportHeight(this.height)
      this.tokens.setQualityLevel(this.quality)
      this.scene.add(this.tokens.group)
    }
    const specs = tokenSpecs(this.tokenPieces, this.stone.plan, { dm: this.tokenDm })
    this.tokenSpecsList = specs
    this.tokenCellIndex.clear()
    for (const spec of specs) {
      const cellIdx = nearestCellIndex(this.stone.cells, spec.centre[0], spec.centre[2])
      if (cellIdx >= 0) {
        this.tokenCellIndex.set(spec.key, cellIdx)
      }
    }
    this.tokens.setSpecs(specs, this.clockSeconds, instant)
    this.tokens.setLift(this.dragPreview ? this.dragPreview.key : null, this.dragPreview ? PICKING.liftHeight : 0)
    if (this.field?.busy) {
      this.syncTokenGroundOffsets()
      this.syncColumnRide()
    } else {
      this.tokens.setGroundOffsets(EMPTY_OFFSETS)
      this.columnRide.reset()
      COLUMN_RIDE_UNIFORMS.uRideOn.value = 0
    }
    this.tokensAnimating = this.tokens.update(this.clockSeconds)
    this.syncSelectionOverlay()
    this.picking.setDragPreview(this.dragPreview, this.stone.plan)
  }

  private syncTokenGroundOffsets(): void {
    if (!this.tokens || !this.field || !this.stone) return
    this.tokenGroundOffsets.clear()
    for (const [key, cellIdx] of this.tokenCellIndex) {
      const finalTop = this.stone.tops[cellIdx] ?? 0
      const curTop = this.field.topAt(cellIdx)
      this.tokenGroundOffsets.set(key, curTop - finalTop)
    }
    this.tokens.setGroundOffsets(this.tokenGroundOffsets)
  }

  private syncColumnRide(): void {
    const field = this.field
    const stone = this.stone
    if (!field || !stone) return
    COLUMN_RIDE_UNIFORMS.uRideCells.value = field.cellTexture
    COLUMN_RIDE_UNIFORMS.uRideOn.value = 1
    this.columnRide.apply((i) => field.topAt(i) - (stone.tops[i] ?? 0))
  }

  private childAnchorXZ(child: THREE.Object3D): [number, number] {
    if (child instanceof THREE.Mesh && child.position.x === 0 && child.position.z === 0) {
      const geom = child.geometry
      if (!geom.boundingBox) geom.computeBoundingBox()
      if (geom.boundingBox && !geom.boundingBox.isEmpty()) {
        return [
          (geom.boundingBox.min.x + geom.boundingBox.max.x) * 0.5,
          (geom.boundingBox.min.z + geom.boundingBox.max.z) * 0.5,
        ]
      }
    }
    return [child.position.x, child.position.z]
  }

  private wrapAndTrack(group: THREE.Group, source: string, cells: Stone['cells']): void {
    const children = [...group.children]
    const items: { object: THREE.Object3D; cellIdx: number }[] = []
    for (const child of children) {
      const [x, z] = this.childAnchorXZ(child)
      const cellIdx = nearestCellIndex(cells, x, z)
      const wrapper = new THREE.Group()
      wrapper.add(child)
      group.add(wrapper)
      items.push({ object: wrapper, cellIdx })
    }
    this.columnRide.track(source, items)
  }

  private trackTrickTiles(cells: Stone['cells']): void {
    if (!this.trickTiles) {
      this.columnRide.clear('tiles')
      return
    }
    const items: { object: THREE.Object3D; cellIdx: number }[] = []
    for (const wrapper of this.trickTiles.group.children) {
      const target = wrapper.children[0] ?? wrapper
      const [x, z] = this.childAnchorXZ(target)
      items.push({ object: wrapper, cellIdx: nearestCellIndex(cells, x, z) })
    }
    this.columnRide.track('tiles', items)
  }

  private trackTrickResults(cells: Stone['cells']): void {
    if (this.trickResults.length === 0) {
      this.columnRide.clear('results')
      return
    }
    this.columnRide.track(
      'results',
      this.trickResults.map((entry) => ({
        object: entry.props.group,
        cellIdx: nearestCellIndex(cells, entry.tile.centre[0], entry.tile.centre[2]),
      })),
    )
  }

  private ensureTrickFx(): TrickFx {
    if (!this.trickFx) {
      this.trickFx = new TrickFx()
      this.scene.add(this.trickFx.group)
    }
    return this.trickFx
  }

  private disposeTrickFx(): void {
    this.trickFxAnimating = false
    if (this.trickFx) {
      this.scene.remove(this.trickFx.group)
      this.trickFx.dispose()
      this.trickFx = null
    }
  }

  private disposeTrickResults(): void {
    this.disposeTrickFx()
    this.columnRide.clear('results')
    for (const entry of this.trickResults) {
      entry.props.dispose()
    }
    this.trickResults = []
    if (this.trickResultsGroup) {
      this.trickResultsGroup.clear()
      this.scene.remove(this.trickResultsGroup)
      this.trickResultsGroup = null
    }
  }

  private applyTrickTiles(retrackUnchanged = false): boolean {
    if (!this.stone) return false
    const specs = trickTileSpecs(this.trickPieces, this.stone.plan, {
      dm: this.trickDm,
      sprung: this.trickSprung,
    })
    const n = this.stone.plan.n
    const half = n * 0.5
    const holes = this.stone.holes
    const tileSpecs = specs.filter((spec) => {
      const cols = Math.max(1, Math.round(spec.footprint[0]))
      const rows = Math.max(1, Math.round(spec.footprint[1]))
      for (let fy = 0; fy < rows; fy++) {
        for (let fx = 0; fx < cols; fx++) {
          const gx = Math.floor(spec.centre[0] + half - cols * 0.5 + fx + 0.5)
          const gy = Math.floor(spec.centre[2] + half - rows * 0.5 + fy + 0.5)
          if (holes.has(`${gx},${gy}`)) return false
        }
      }
      return true
    })
    const key = JSON.stringify(tileSpecs)
    const holesKey = holes.size > 0 ? [...holes].sort().join(';') : ''
    const resultsKey = `${this.stone.seed}\0${holesKey}\0${JSON.stringify(specs)}`
    const tilesChanged = key !== this.trickSpecsKey
    const resultsChanged = resultsKey !== this.trickResultsKey
    if (!tilesChanged && !resultsChanged) {
      if (retrackUnchanged) {
        this.trackTrickTiles(this.stone.cells)
        this.trackTrickResults(this.stone.cells)
        if (this.field?.busy) {
          this.syncColumnRide()
        }
      }
      return false
    }

    if (tilesChanged) {
      this.trickSpecsKey = key
      if (this.trickTiles) {
        this.scene.remove(this.trickTiles.group)
        this.trickTiles.dispose()
        this.trickTiles = null
      }
      this.columnRide.clear('tiles')
      if (tileSpecs.length > 0) {
        const trickTiles = new TrickTiles(tileSpecs, { onLoad: () => this.requestRender() })
        this.wrapAndTrack(trickTiles.group, 'tiles', this.stone.cells)
        this.trickTiles = trickTiles
        this.scene.add(trickTiles.group)
      }
    } else if (retrackUnchanged) {
      this.trackTrickTiles(this.stone.cells)
    }

    if (resultsChanged) {
      this.trickResultsKey = resultsKey
      this.disposeTrickResults()
      const sprungSpecs = specs.filter((s) => s.state === 'sprung')
      if (sprungSpecs.length > 0) {
        const group = new THREE.Group()
        group.name = 'trick-results'
        const ctx = { holes, n, plan: this.stone.plan }
        for (const spec of sprungSpecs) {
          const propSpecs = trickResultSpecs(spec, this.stone.seed, ctx)
          if (propSpecs.length === 0) continue
          const props = new TerrainProps(propSpecs)
          const parts: TrickResultPart[] = []
          const count = Math.min(propSpecs.length, props.group.children.length)
          for (let i = 0; i < count; i++) {
            const mesh = props.group.children[i]
            const ps = propSpecs[i]
            parts.push({
              mesh,
              part: ps.part,
              partIndex: i,
              basePos: [mesh.position.x, mesh.position.y, mesh.position.z],
              pivotOffset: [
                ps.centre[0] - mesh.position.x,
                ps.centre[1] - mesh.position.y,
                ps.centre[2] - mesh.position.z,
              ],
              baseScale: [mesh.scale.x, mesh.scale.y, mesh.scale.z],
              rest: [
                ps.centre[0] - spec.centre[0],
                ps.centre[1] - spec.centre[1],
                ps.centre[2] - spec.centre[2],
              ],
            })
          }
          group.add(props.group)
          this.trickResults.push({ id: spec.id, tile: spec, props, parts })
        }
        if (this.trickResults.length > 0) {
          this.trickResultsGroup = group
          this.scene.add(group)
          this.trackTrickResults(this.stone.cells)
        }
      }
      for (const animId of [...this.trickSpringAnims.keys()]) {
        if (!this.trickResults.some((r) => r.id === animId)) {
          this.trickSpringAnims.delete(animId)
        }
      }
      if (this.trickSpringAnims.size > 0) {
        this.updateTrickSprings()
      }
    } else if (retrackUnchanged) {
      this.trackTrickResults(this.stone.cells)
    }

    if (this.field?.busy) {
      this.syncColumnRide()
    }

    return true
  }

  private surfaceFor(stone: Stone): ColumnSurface {
    let surface = this.templateSurfaces.get(stone)
    if (!surface) {
      const { n, sq } = stone.plan
      const wall = new Uint8Array(stone.cells.length)
      for (let i = 0; i < stone.cells.length; i++) {
        const c = stone.cells[i]
        if (c.sx >= 0 && c.sy >= 0 && c.sx < n && c.sy < n && sq[c.sy * n + c.sx]?.kind === 'wall') {
          wall[i] = 1
        }
      }
      surface = { cells: stone.cells, tops: stone.tops, wall }
      this.templateSurfaces.set(stone, surface)
    }
    return surface
  }

  private applyTemplates(): void {
    if (!this.stone) return
    if (!this.templates) {
      this.templates = new Templates()
      this.scene.add(this.templates.group)
    }
    const surface = this.surfaceFor(this.stone)
    this.templates.setTemplates(this.templateList, this.stone.plan.n, this.stone.plan, this.templatesEditable, surface)
    this.templates.setSelected(this.templatesEditable ? this.selectedTemplateId : null)
  }

  private syncSelectionOverlay(): void {
    if (!this.selectedKey) {
      this.picking.setSelected(null)
      return
    }
    const spec = this.tokenSpecsList.find((s) => s.key === this.selectedKey) ?? null
    this.picking.setSelected(spec ? { centre: spec.centre, baseRadius: spec.baseRadius } : null)
  }

  private disposeComposer(): void {
    if (this.composer) {
      for (const pass of this.composer.passes) {
        if (pass instanceof GTAOPass) {
          pass.gtaoMaterial.dispose()
          pass.blendMaterial.dispose()
        }
        pass.dispose()
      }
      this.composer.dispose()
      this.composer = null
    }
    if (this.gbufferTarget) {
      this.gbufferTarget.depthTexture?.dispose()
      this.gbufferTarget.dispose()
      this.gbufferTarget = null
    }
  }

  private rebuildComposer(tier: QualitySettings, dpr: number): void {
    this.disposeComposer()

    const lw = Math.max(1, this.width)
    const lh = Math.max(1, this.height)
    let dbW = 1
    let dbH = 1
    if (this.width > 0 && this.height > 0) {
      this.renderer.getDrawingBufferSize(this.drawingSize)
      dbW = Math.max(1, this.drawingSize.x)
      dbH = Math.max(1, this.drawingSize.y)
    }

    const composerTarget = new THREE.WebGLRenderTarget(lw, lh, {
      type: THREE.HalfFloatType,
      samples: tier.antialias ? 4 : 0,
    })
    const composer = new EffectComposer(this.renderer, composerTarget)

    composer.addPass(new RenderPass(this.scene, this.camera))

    if (tier.ao === 'gtao') {
      const depthTexture = new THREE.DepthTexture(dbW, dbH)
      depthTexture.format = THREE.DepthStencilFormat
      depthTexture.type = THREE.UnsignedInt248Type
      const gbufferTarget = new THREE.WebGLRenderTarget(dbW, dbH, {
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        type: THREE.HalfFloatType,
        depthTexture,
      })
      this.gbufferTarget = gbufferTarget

      const gtaoPass = new GTAOPass(this.scene, this.camera, dbW, dbH)
      gtaoPass.setGBuffer(depthTexture, gbufferTarget.texture)
      gtaoPass.updateGtaoMaterial({ radius: tier.aoRadius })
      gtaoPass.blendIntensity = tier.aoIntensity
      composer.addPass(gtaoPass)
    }

    if (tier.bloom.enabled) {
      // One NaN or infinite pixel (seen at phone widths in play view) makes bloom blur
      // black over the whole frame, so zero bad pixels before the bloom pass.
      composer.addPass(new ShaderPass(FINITE_COLOR_SHADER))
      composer.addPass(
        new UnrealBloomPass(
          new THREE.Vector2(dbW, dbH),
          tier.bloom.strength,
          tier.bloom.radius,
          tier.bloom.threshold,
        ),
      )
    }

    composer.addPass(new OutputPass())
    composer.setPixelRatio(dpr)
    composer.setSize(lw, lh)
    this.composer = composer
  }

  private renderGBuffer(): void {
    if (!this.gbufferTarget) return
    const saved: [THREE.Mesh, THREE.Material | THREE.Material[]][] = []
    const hidden: THREE.Object3D[] = []
    this.scene.traverseVisible((obj) => {
      if (obj.userData.noGBuffer === true) {
        hidden.push(obj)
        obj.visible = false
        return
      }
      if (!(obj instanceof THREE.Mesh)) return
      saved.push([obj, obj.material])
      obj.material = this.field && obj === this.field.mesh ? this.field.normalMaterial : this.plainNormalMaterial
    })

    const prevTarget = this.renderer.getRenderTarget()
    const prevFog = this.scene.fog
    const prevBg = this.scene.background
    const prevAutoClear = this.renderer.autoClear
    const prevShadowEnabled = this.renderer.shadowMap.enabled
    this.renderer.getClearColor(this.savedClearColor)
    const prevClearAlpha = this.renderer.getClearAlpha()

    try {
      this.scene.fog = null
      this.scene.background = null
      this.renderer.shadowMap.enabled = false
      this.renderer.setRenderTarget(this.gbufferTarget)
      this.renderer.autoClear = false
      this.renderer.setClearColor(0x7777ff, 1)
      this.renderer.clear()
      this.renderer.render(this.scene, this.camera)
    } finally {
      this.renderer.setRenderTarget(prevTarget)
      this.renderer.autoClear = prevAutoClear
      this.renderer.shadowMap.enabled = prevShadowEnabled
      this.renderer.setClearColor(this.savedClearColor, prevClearAlpha)
      this.scene.fog = prevFog
      this.scene.background = prevBg
      for (const mesh of hidden) {
        mesh.visible = true
      }
      for (const [mesh, mat] of saved) {
        mesh.material = mat
      }
    }
  }

  /** Drop any in-flight or finished shader compile so the next tick starts a fresh one. */
  private invalidateCompile(): void {
    this.compileEpoch += 1
    this.compiling = false
    this.compileDone = false
    if (this.compileTimer !== null) {
      clearTimeout(this.compileTimer)
      this.compileTimer = null
    }
  }

  /**
   * Compile the room's shaders in the background (three.js compileAsync, which uses parallel
   * shader compile where the browser has it) and let rendering resume when they are ready.
   * Programs are keyed by the render target, fog and shadow state they will be drawn with, so each
   * group is compiled in the same state the real render uses: the main pass into the composer
   * target, the GBuffer pass with its normal materials, and the post-processing materials.
   * Falls back to rendering straight away when compileAsync is missing or throws; a stale
   * completion (new room, quality change, dispose) is ignored through compileEpoch.
   */
  private startRoomCompile(): void {
    const composer = this.composer
    if (!composer || !this.stone || typeof this.renderer.compileAsync !== 'function') {
      this.compileDone = true
      return
    }
    const epoch = ++this.compileEpoch
    const pending: Promise<unknown>[] = []
    const prevTarget = this.renderer.getRenderTarget()
    try {
      this.renderer.setRenderTarget(composer.readBuffer)
      pending.push(this.renderer.compileAsync(this.scene, this.camera))
      const post = this.compilePostPasses(composer)
      if (post) pending.push(post)
    } catch {
      // Precompiling is only an optimisation; whatever was not compiled links on the first render.
    } finally {
      this.renderer.setRenderTarget(prevTarget)
    }
    try {
      const gbuffer = this.compileGBufferPass()
      if (gbuffer) pending.push(gbuffer)
    } catch {
      // As above.
    }

    this.compiling = true
    const finish = (): void => {
      if (epoch !== this.compileEpoch || !this.compiling || this.disposed) return
      if (this.compileTimer !== null) {
        clearTimeout(this.compileTimer)
        this.compileTimer = null
      }
      this.compiling = false
      this.compileDone = true
      // The first frame after the wait follows a long pause, so it is not consecutive with the last tick.
      this.continuing = false
      this.requestRender()
    }
    this.compileTimer = setTimeout(finish, COMPILE_TIMEOUT_MS)
    void Promise.all(pending).then(finish, finish)
  }

  /** Compile the GBuffer pass's normal materials in the same state renderGBuffer draws them. */
  private compileGBufferPass(): Promise<unknown> | null {
    const target = this.gbufferTarget
    if (!target) return null

    // Only objects renderGBuffer actually draws: visible, not flagged noGBuffer, with all ancestors the same.
    const drawn = new Set<THREE.Object3D>()
    const swapped: [THREE.Mesh, THREE.Material | THREE.Material[]][] = []
    const collect = (obj: THREE.Object3D): void => {
      if (!obj.visible || obj.userData.noGBuffer === true) return
      if (obj instanceof THREE.Mesh) {
        drawn.add(obj)
        swapped.push([obj, obj.material])
        obj.material = this.field && obj === this.field.mesh ? this.field.normalMaterial : this.plainNormalMaterial
      } else if ('material' in obj) {
        drawn.add(obj)
      }
      for (const child of obj.children) collect(child)
    }
    collect(this.scene)

    // compileAsync visits every object, drawn or not, so blank the material of the rest
    // (a null material is skipped) rather than compile programs the GBuffer pass never uses.
    const blanked: [THREE.Object3D & { material: unknown }, unknown][] = []
    this.scene.traverse((obj) => {
      if (drawn.has(obj) || !('material' in obj)) return
      const holder = obj as THREE.Object3D & { material: unknown }
      blanked.push([holder, holder.material])
      holder.material = null
    })

    const prevTarget = this.renderer.getRenderTarget()
    const prevFog = this.scene.fog
    const prevBg = this.scene.background
    const prevShadowEnabled = this.renderer.shadowMap.enabled
    try {
      this.scene.fog = null
      this.scene.background = null
      this.renderer.shadowMap.enabled = false
      this.renderer.setRenderTarget(target)
      return this.renderer.compileAsync(this.scene, this.camera)
    } finally {
      this.renderer.setRenderTarget(prevTarget)
      this.renderer.shadowMap.enabled = prevShadowEnabled
      this.scene.fog = prevFog
      this.scene.background = prevBg
      for (const [holder, material] of blanked) holder.material = material
      for (const [mesh, material] of swapped) mesh.material = material
    }
  }

  /**
   * Compile the post-processing passes' shader materials by finding them on each pass (this
   * three.js version keeps them as pass fields and on the pass's fullscreen quad). The caller sets
   * the composer's render target first, which is what these materials are drawn into.
   * The OutputPass is skipped: it rewrites its own defines on its first render, which would
   * invalidate a precompiled program, so it still compiles then (it is a small shader).
   */
  private compilePostPasses(composer: EffectComposer): Promise<unknown> | null {
    const found = new Set<THREE.ShaderMaterial>()
    const consider = (value: unknown): void => {
      if (value instanceof THREE.ShaderMaterial) {
        found.add(value)
      } else if (Array.isArray(value)) {
        for (const item of value) consider(item)
      } else if (value !== null && typeof value === 'object' && 'material' in value) {
        const material = (value as { material: unknown }).material
        if (material instanceof THREE.ShaderMaterial) found.add(material)
      }
    }
    for (const pass of composer.passes) {
      if (pass instanceof RenderPass || pass instanceof OutputPass) continue
      for (const value of Object.values(pass as unknown as Record<string, unknown>)) consider(value)
    }
    if (found.size === 0) return null

    const quads = new THREE.Scene()
    const geometry = new THREE.PlaneGeometry(2, 2)
    for (const material of found) quads.add(new THREE.Mesh(geometry, material))
    return this.renderer.compileAsync(quads, this.camera)
  }

  /** Mark the room ready the first time a full frame is drawn after its shaders compiled. */
  private markRoomRendered(): void {
    if (!this.roomPending || !this.stone) return
    this.roomPending = false
    // A frame drawn early (renderNow) makes any compile still in flight pointless.
    this.invalidateCompile()
    const ms = this.roomTimer.finish(performance.now())
    if (ms !== null) this.onRoomReady?.(ms)
  }

  private applyLighting(lightingId: string, floor: number | null = this.floor): void {
    const lighting = lightingFor(lightingId, floor)
    this.lighting = lighting
    this.flickerEase = null
    const mult = flickerMultiplier(lighting, this.round)
    this.currentMultiplier = mult
    this.applyLightingValues(lighting, mult)
  }

  private applyLightingValues(lighting: RoomLighting, mult: number): void {
    this.key.color.setRGB(lighting.keyColor[0], lighting.keyColor[1], lighting.keyColor[2], THREE.SRGBColorSpace)
    this.key.position.set(lighting.keyPosition[0], lighting.keyPosition[1], lighting.keyPosition[2])
    this.key.target.position.set(0, 0, 0)

    this.hemi.color.setRGB(lighting.hemiSky[0], lighting.hemiSky[1], lighting.hemiSky[2], THREE.SRGBColorSpace)
    this.hemi.groundColor.setRGB(
      lighting.hemiGround[0],
      lighting.hemiGround[1],
      lighting.hemiGround[2],
      THREE.SRGBColorSpace,
    )

    this.rim.color.setRGB(lighting.rimColor[0], lighting.rimColor[1], lighting.rimColor[2], THREE.SRGBColorSpace)

    this.stairFill.color.setRGB(
      lighting.stairFillColor[0],
      lighting.stairFillColor[1],
      lighting.stairFillColor[2],
      THREE.SRGBColorSpace,
    )
    if (this.stairFillPos) {
      const [tx, ty, tz] = this.stairFillPos.target
      const [fx, fz] = this.stairFillPos.from
      this.stairFill.position.set(tx + fx * 6, ty + 6 * lighting.stairFillElevation, tz + fz * 6)
      this.stairFill.target.position.set(tx, ty, tz)
    }

    const uplightColor = new THREE.Color().setRGB(
      lighting.uplightColor[0],
      lighting.uplightColor[1],
      lighting.uplightColor[2],
      THREE.SRGBColorSpace,
    )
    this.uniforms.uUplightColor.value.set(uplightColor.r, uplightColor.g, uplightColor.b)
    this.uniforms.uUplightHeight.value = lighting.uplightHeight

    this.renderer.toneMappingExposure = lighting.exposure
    this.applyLightingMultiplier(mult)
  }

  /** Shadows are fainter from straight above, where a long wall shadow with no caster in view reads as an error. */
  private applyShadowIntensity(): void {
    this.key.shadow.intensity = this.shadowFromTop ? Math.min(1, Math.max(0, this.lighting.topShadowIntensity)) : 1
  }

  private applyLightingMultiplier(mult: number): void {
    this.applyShadowIntensity()
    this.key.intensity = this.lighting.keyIntensity * mult
    this.hemi.intensity = this.lighting.hemiIntensity * mult
    this.rim.intensity = this.lighting.rimIntensity * mult
    this.stairFill.intensity = this.stairFillPos ? this.lighting.stairFill * mult : 0
    this.uniforms.uSeam.value = this.lighting.seam * mult
    this.doorways?.setRuneLight((this.lighting.runeGlow ?? 0) * mult)
    this.runeBands?.setRuneLight((this.lighting.runeGlow ?? 0) * mult)
    this.uniforms.uUplight.value = this.lighting.uplight * mult
    this.shafts?.setStrength(this.lighting.shaftStrength * mult)
  }

  private updateFlicker(): void {
    if (!this.flickerEase) return
    const { from, to, startSec, durationSec } = this.flickerEase
    const raw = durationSec > 0 ? Math.min(1, Math.max(0, (this.clockSeconds - startSec) / durationSec)) : 1
    const smooth = raw * raw * (3 - 2 * raw)
    const mult = from + (to - from) * smooth
    this.currentMultiplier = mult
    this.applyLightingMultiplier(mult)
    if (raw >= 1) {
      this.flickerEase = null
    }
  }

  private updateProps(): boolean {
    if (!this.props) {
      this.propsAnimating = false
      return false
    }
    if (prefersReducedMotion()) {
      if (!this.propsReducedApplied) {
        this.props.update(0)
        this.propsReducedApplied = true
      }
      this.propsAnimating = false
      return false
    }
    this.propsAnimating = this.props.update(this.clockSeconds)
    return this.propsAnimating
  }

  private updateStandees(): boolean {
    let animating = false
    if (this.standees?.update(this.clockSeconds)) animating = true
    for (let i = this.leavingStandees.length - 1; i >= 0; i--) {
      const leaving = this.leavingStandees[i]
      leaving.update(this.clockSeconds)
      if (leaving.hasActiveFades()) {
        animating = true
      } else {
        this.scene.remove(leaving.group)
        leaving.dispose()
        this.leavingStandees.splice(i, 1)
      }
    }
    this.standeesAnimating = animating
    return animating
  }

  private updateDecor(): boolean {
    const decor = this.decor
    if (!decor) {
      this.decorFade = null
      this.decorAnimating = false
      return false
    }
    let animating = false
    if (this.decorFade) {
      if (prefersReducedMotion()) {
        decor.setOpacity(1)
        this.decorFade = null
      } else {
        const { startSec, durationSec } = this.decorFade
        if (this.clockSeconds < startSec) {
          decor.setOpacity(0)
          animating = true
        } else {
          const raw = durationSec > 0 ? Math.min(1, (this.clockSeconds - startSec) / durationSec) : 1
          decor.setOpacity(raw * raw * (3 - 2 * raw))
          if (raw >= 1) this.decorFade = null
          else animating = true
        }
      }
    }
    if (decor.update(this.clockSeconds)) animating = true
    this.decorAnimating = animating
    return animating
  }

  private updateTokens(): boolean {
    if (!this.tokens) {
      this.tokensAnimating = false
      return false
    }
    this.tokensAnimating = this.tokens.update(this.clockSeconds)
    return this.tokensAnimating
  }

  private updateField(): boolean {
    if (!this.field || !this.field.busy) {
      if (this.fieldAnimating) {
        this.fieldAnimating = false
        this.tokens?.setGroundOffsets(EMPTY_OFFSETS)
        this.columnRide.reset()
        COLUMN_RIDE_UNIFORMS.uRideOn.value = 0
      }
      return false
    }
    const busy = this.field.update(this.clockSeconds)
    this.fieldAnimating = busy
    if (busy) {
      this.syncTokenGroundOffsets()
      this.syncColumnRide()
    } else {
      this.tokens?.setGroundOffsets(EMPTY_OFFSETS)
      this.columnRide.reset()
      COLUMN_RIDE_UNIFORMS.uRideOn.value = 0
    }
    return busy
  }

  private updateDust(): boolean {
    if (prefersReducedMotion()) {
      if (this.dust.liveCount > 0) {
        this.dust.clear()
      }
      this.dustAnimating = false
      return false
    }
    this.dustAnimating = this.dust.update(this.clockSeconds)
    return this.dustAnimating
  }

  private updateZonesFade(): boolean {
    if (!this.zonesFade || !this.zones) {
      this.zonesFade = null
      return false
    }
    if (prefersReducedMotion()) {
      this.zones.setOpacity(1)
      this.zonesFade = null
      return false
    }
    const { startSec, durationSec } = this.zonesFade
    if (this.clockSeconds < startSec) {
      this.zones.setOpacity(0)
      return true
    }
    const raw = durationSec > 0 ? Math.min(1, (this.clockSeconds - startSec) / durationSec) : 1
    const smooth = raw * raw * (3 - 2 * raw)
    this.zones.setOpacity(smooth)
    if (raw >= 1) {
      this.zonesFade = null
      return false
    }
    return true
  }

  private updateCameraShake(): boolean {
    if (!this.cameraShake) return false
    if (prefersReducedMotion() || this.clockSeconds - this.cameraShake.startSec >= this.cameraShake.durationSec) {
      this.cameraShake = null
      return false
    }
    return true
  }

  private currentShakeOffset(): [number, number, number] | null {
    const shake = this.cameraShake
    if (!shake || prefersReducedMotion()) return null
    const age = this.clockSeconds - shake.startSec
    if (age < 0 || age >= shake.durationSec) return null
    const t = age / shake.durationSec
    const decay = (1 - t) * (1 - t)
    const amp = shake.amplitude * decay
    return [
      Math.sin(age * 37 + shake.phaseX) * amp,
      Math.sin(age * 43 + shake.phaseY) * amp * 0.6,
      Math.sin(age * 29 + shake.phaseZ) * amp,
    ]
  }

  private cellsInTrickFootprint(tile: TrickTileSpec, padSquares = 0): number[] {
    if (!this.stone) return []
    const half = this.stone.plan.n * 0.5
    const xMin = Math.floor(tile.centre[0] + half - tile.footprint[0] * 0.5 + 1e-6) - padSquares
    const xMax = Math.ceil(tile.centre[0] + half + tile.footprint[0] * 0.5 - 1e-6) + padSquares
    const zMin = Math.floor(tile.centre[2] + half - tile.footprint[1] * 0.5 + 1e-6) - padSquares
    const zMax = Math.ceil(tile.centre[2] + half + tile.footprint[1] * 0.5 - 1e-6) + padSquares
    const out: number[] = []
    for (let i = 0; i < this.stone.cells.length; i++) {
      const c = this.stone.cells[i]
      if (c.sx >= xMin && c.sx < xMax && c.sy >= zMin && c.sy < zMax) {
        out.push(i)
      }
    }
    return out
  }

  private buildTrickSpringEvents(
    id: string,
    entries: readonly TrickResultEntry[],
    startSec: number,
  ): TrickSpringEvent[] {
    const events: TrickSpringEvent[] = []
    const shakeCells = (tile: TrickTileSpec, atSec: number, dur: number, padSquares = 0) => {
      if (!this.field || dur <= 0) return
      const cells = this.cellsInTrickFootprint(tile, padSquares)
      if (cells.length > 0) {
        this.field.shake(cells, atSec, dur)
        this.fieldAnimating = this.field.busy
      }
    }
    const burstDust = (pts: [number, number, number][], atSec: number) => {
      if (pts.length === 0 || DUST_CONFIG.maxBursts <= 0) return
      this.dust.burst(pts, atSec)
      this.dustAnimating = this.dust.liveCount > 0
    }

    if (id === 'snap-pillar') {
      const cfg = TRICK_SPRINGS['snap-pillar']
      events.push({
        atSec: startSec,
        fired: false,
        fire: () => {
          for (const entry of entries) {
            shakeCells(entry.tile, startSec, cfg.shudder)
          }
        },
      })
      const landSec = startSec + cfg.shudder + cfg.rise
      events.push({
        atSec: landSec,
        fired: false,
        fire: () => {
          const pts: [number, number, number][] = entries.map((e) => [
            e.tile.centre[0],
            e.tile.centre[1] - TRICK_TILES.lift,
            e.tile.centre[2],
          ])
          burstDust(pts, landSec)
          this.startCameraShake(cfg.shake, false, cfg.shake, landSec)
        },
      })
    } else if (id === 'shatter-step') {
      const cfg = TRICK_SPRINGS['shatter-step']
      events.push({
        atSec: startSec,
        fired: false,
        fire: () => {
          const pts: [number, number, number][] = []
          for (const entry of entries) {
            shakeCells(entry.tile, startSec, cfg.shake)
            const floorY = entry.tile.centre[1] - TRICK_TILES.lift
            const cols = Math.max(1, Math.round(entry.tile.footprint[0]))
            const rows = Math.max(1, Math.round(entry.tile.footprint[1]))
            for (let fy = 0; fy < rows; fy++) {
              for (let fx = 0; fx < cols; fx++) {
                pts.push([
                  entry.tile.centre[0] + (fx + 0.5 - cols * 0.5),
                  floorY,
                  entry.tile.centre[2] + (fy + 0.5 - rows * 0.5),
                ])
              }
            }
          }
          burstDust(pts, startSec)
          this.startCameraShake(cfg.shake, false, cfg.shake, startSec)
        },
      })
    } else if (id === 'crushing-columns') {
      const cfg = TRICK_SPRINGS['crushing-columns']
      const impactSec = startSec + cfg.rise + cfg.slam
      events.push({
        atSec: impactSec,
        fired: false,
        fire: () => {
          const pts: [number, number, number][] = []
          const spots = Math.max(1, Math.round(cfg.perRow))
          for (const entry of entries) {
            shakeCells(entry.tile, impactSec, cfg.shake, 1)
            const floorY = entry.tile.centre[1] - TRICK_TILES.lift
            for (let i = 0; i < spots; i++) {
              const ox = ((i + 0.5) / spots - 0.5) * cfg.rowLength
              // The meeting line plus the outer foot of each row, so the puff shows past the closed columns.
              const foot = cfg.meet + cfg.diameter * 0.5
              for (const dz of [0, -foot, foot]) pts.push([entry.tile.centre[0] + ox, floorY, entry.tile.centre[2] + dz])
            }
          }
          burstDust(pts, impactSec)
          this.startCameraShake(cfg.shake, false, cfg.shake, impactSec)
        },
      })
    } else if (id === 'static-vent') {
      const cfg = TRICK_SPRINGS['static-vent']
      events.push({
        atSec: startSec,
        fired: false,
        fire: () => {
          this.startCameraShake(cfg.shake, false, cfg.shake, startSec)
        },
      })
      const crackleSec = startSec + cfg.open
      events.push({
        atSec: crackleSec,
        fired: false,
        fire: () => {
          if (!this.stone) return
          const fx = this.ensureTrickFx()
          for (let i = 0; i < entries.length; i++) {
            const fxSeed = (this.stone.seed + this.trickFxSeedCounter++ * 1009 + i * 97) >>> 0
            fx.play('static-vent', entries[i].tile, this.stone.plan, crackleSec, fxSeed)
          }
          this.trickFxAnimating = fx.update(this.clockSeconds)
        },
      })
    } else if (id === 'ricochet-monolith') {
      const cfg = TRICK_SPRINGS['ricochet-monolith']
      const fireSec = startSec + cfg.flare
      events.push({
        atSec: fireSec,
        fired: false,
        fire: () => {
          if (!this.stone) return
          const fx = this.ensureTrickFx()
          for (let i = 0; i < entries.length; i++) {
            const fxSeed = (this.stone.seed + this.trickFxSeedCounter++ * 1009 + i * 97) >>> 0
            const bounces = fx.play('ricochet-monolith', entries[i].tile, this.stone.plan, fireSec, fxSeed)
            if (DUST_CONFIG.maxBursts > 0) {
              for (const b of bounces) {
                this.dust.burst([b.point], b.atSec)
              }
              this.dustAnimating = this.dust.liveCount > 0
            }
          }
          this.trickFxAnimating = fx.update(this.clockSeconds)
        },
      })
    } else if (id === 'magnetic-floor') {
      events.push({
        atSec: startSec,
        fired: false,
        fire: () => {
          if (!this.stone) return
          const fx = this.ensureTrickFx()
          for (let i = 0; i < entries.length; i++) {
            const fxSeed = (this.stone.seed + this.trickFxSeedCounter++ * 1009 + i * 97) >>> 0
            fx.play('magnetic-floor', entries[i].tile, this.stone.plan, startSec, fxSeed)
          }
          this.trickFxAnimating = fx.update(this.clockSeconds)
        },
      })
    } else if (id === 'gate-shear') {
      const cfg = TRICK_SPRINGS['gate-shear']
      events.push({
        atSec: startSec,
        fired: false,
        fire: () => {
          if (!this.stone) return
          const { holes, plan } = this.stone
          const n = plan.n
          const half = n * 0.5
          const fx = this.ensureTrickFx()
          const dustPts: [number, number, number][] = []
          for (let i = 0; i < entries.length; i++) {
            const tile = entries[i].tile
            const fxSeed = (this.stone.seed + this.trickFxSeedCounter++ * 1009 + i * 97) >>> 0
            fx.play('gate-shear', tile, plan, startSec, fxSeed, holes)

            const tileSquare = {
              x: Math.floor(tile.centre[0] + half),
              y: Math.floor(tile.centre[2] + half),
            }
            const trench = gateShearTrench(tileSquare, holes, n)
            const floorY = tile.centre[1] - TRICK_TILES.lift
            let perpX = 0.45
            let perpZ = 0
            if (trench.length >= 2) {
              const dx = trench[1].x - trench[0].x
              const dy = trench[1].y - trench[0].y
              const len = Math.hypot(dx, dy) || 1
              perpX = (-dy / len) * 0.45
              perpZ = (dx / len) * 0.45
            }
            for (const sq of trench) {
              const wx = sq.x - half + 0.5
              const wz = sq.y - half + 0.5
              dustPts.push([wx + perpX, floorY, wz + perpZ], [wx - perpX, floorY, wz - perpZ])
            }
          }
          burstDust(dustPts, startSec)
          this.startCameraShake(cfg.shake, false, cfg.shake, startSec)
          this.trickFxAnimating = fx.update(this.clockSeconds)
        },
      })
    } else if (id === 'stride-vent') {
      const cfg = TRICK_SPRINGS['stride-vent']
      events.push({
        atSec: startSec,
        fired: false,
        fire: () => {
          if (!this.stone) return
          const fx = this.ensureTrickFx()
          const pts: [number, number, number][] = []
          for (let i = 0; i < entries.length; i++) {
            const tile = entries[i].tile
            const floorY = tile.centre[1] - TRICK_TILES.lift
            pts.push([tile.centre[0], floorY, tile.centre[2]])
            const fxSeed = (this.stone.seed + this.trickFxSeedCounter++ * 1009 + i * 97) >>> 0
            fx.play('stride-vent', tile, this.stone.plan, startSec, fxSeed)
          }
          burstDust(pts, startSec)
          this.startCameraShake(cfg.shake, false, cfg.shake, startSec)
          this.trickFxAnimating = fx.update(this.clockSeconds)
        },
      })
    } else if (id === 'gravity-inversion-tile') {
      events.push({
        atSec: startSec,
        fired: false,
        fire: () => {
          if (!this.stone) return
          const fx = this.ensureTrickFx()
          for (let i = 0; i < entries.length; i++) {
            const fxSeed = (this.stone.seed + this.trickFxSeedCounter++ * 1009 + i * 97) >>> 0
            fx.play('gravity-inversion-tile', entries[i].tile, this.stone.plan, startSec, fxSeed)
          }
          this.trickFxAnimating = fx.update(this.clockSeconds)
        },
      })
    } else if (id === 'unseen-aperture') {
      const cfg = TRICK_SPRINGS['unseen-aperture']
      events.push({
        atSec: startSec,
        fired: false,
        fire: () => {
          if (!this.stone) return
          const fx = this.ensureTrickFx()
          for (let i = 0; i < entries.length; i++) {
            const fxSeed = (this.stone.seed + this.trickFxSeedCounter++ * 1009 + i * 97) >>> 0
            fx.play('unseen-aperture', entries[i].tile, this.stone.plan, startSec, fxSeed)
          }
          this.trickFxAnimating = fx.update(this.clockSeconds)
        },
      })
      const biteSec = startSec + cfg.open + cfg.bite
      events.push({
        atSec: biteSec,
        fired: false,
        fire: () => {
          if (cfg.shake > 0) {
            this.startCameraShake(cfg.shake, false, cfg.shake, biteSec)
          }
        },
      })
    } else if (id === 'looping-corridor') {
      const cfg = TRICK_SPRINGS['looping-corridor']
      events.push({
        atSec: startSec,
        fired: false,
        fire: () => {
          if (!this.stone) return
          const { plan, cells } = this.stone
          const n = plan.n
          const half = n * 0.5
          const fx = this.ensureTrickFx()
          const shakeSet = new Set<number>()
          for (let i = 0; i < entries.length; i++) {
            const tile = entries[i].tile
            const fxSeed = (this.stone.seed + this.trickFxSeedCounter++ * 1009 + i * 97) >>> 0
            fx.play('looping-corridor', tile, plan, startSec, fxSeed)

            const sx = Math.min(n - 1, Math.max(0, Math.floor(tile.centre[0] + half)))
            const sy = Math.min(n - 1, Math.max(0, Math.floor(tile.centre[2] + half)))
            const side = nearestWallSide(plan, sx, sy)
            const oppSide = side === 'N' ? 'S' : side === 'S' ? 'N' : side === 'E' ? 'W' : 'E'
            const p1 = wallFacePoint(plan, sx, sy, side)
            const p2 = wallFacePoint(plan, sx, sy, oppSide)
            for (let cIdx = 0; cIdx < cells.length; cIdx++) {
              const c = cells[cIdx]
              if (plan.sq[c.sy * n + c.sx]?.kind !== 'wall') continue
              if (
                Math.hypot(c.x - p1.x, c.z - p1.z) <= 1.5 ||
                Math.hypot(c.x - p2.x, c.z - p2.z) <= 1.5
              ) {
                shakeSet.add(cIdx)
              }
            }
          }
          if (this.field && cfg.ripple > 0 && shakeSet.size > 0) {
            this.field.shake([...shakeSet], startSec, cfg.ripple)
            this.fieldAnimating = this.field.busy
          }
          if (cfg.shake > 0) {
            this.startCameraShake(cfg.shake, false, cfg.shake, startSec)
          }
          this.trickFxAnimating = fx.update(this.clockSeconds)
        },
      })
    } else if (id === 'memory-drain') {
      events.push({
        atSec: startSec,
        fired: false,
        fire: () => {
          if (!this.stone) return
          const fx = this.ensureTrickFx()
          for (let i = 0; i < entries.length; i++) {
            const fxSeed = (this.stone.seed + this.trickFxSeedCounter++ * 1009 + i * 97) >>> 0
            fx.play('memory-drain', entries[i].tile, this.stone.plan, startSec, fxSeed)
          }
          this.trickFxAnimating = fx.update(this.clockSeconds)
        },
      })
    }

    return events
  }

  private updateTrickSprings(): boolean {
    const reduced = prefersReducedMotion()
    if (this.trickSpringAnims.size === 0 && !this.trickFxAnimating) return false
    for (const [id, anim] of [...this.trickSpringAnims]) {
      const t = reduced ? anim.durationSec : Math.max(0, this.clockSeconds - anim.startSec)
      if (!reduced) {
        for (const ev of anim.events) {
          if (!ev.fired && this.clockSeconds >= ev.atSec) {
            ev.fired = true
            ev.fire()
          }
        }
      }
      for (const entry of this.trickResults) {
        if (entry.id !== id) continue
        for (const p of entry.parts) {
          const pose = trickSpringPose(id, p.part, p.partIndex, t, p.rest)
          const pivotShift = 1 - pose.scale
          p.mesh.position.set(
            p.basePos[0] + p.pivotOffset[0] * pivotShift,
            p.basePos[1] + p.pivotOffset[1] * pivotShift + pose.dy,
            p.basePos[2] + p.pivotOffset[2] * pivotShift + pose.dz,
          )
          if (pose.scale <= 0) {
            p.mesh.visible = false
            p.mesh.scale.set(p.baseScale[0], p.baseScale[1], p.baseScale[2])
          } else {
            p.mesh.visible = true
            p.mesh.scale.set(
              p.baseScale[0] * pose.scale,
              p.baseScale[1] * pose.scale,
              p.baseScale[2] * pose.scale,
            )
          }
        }
      }
      if (reduced || t >= anim.durationSec) {
        this.trickSpringAnims.delete(id)
      }
    }
    if (this.trickFx) {
      if (reduced) {
        this.trickFx.clear()
        this.trickFxAnimating = false
      } else {
        this.trickFxAnimating = this.trickFx.update(this.clockSeconds)
      }
    } else {
      this.trickFxAnimating = false
    }
    return this.trickSpringAnims.size > 0 || this.trickFxAnimating
  }

  private hasClockAnimation(): boolean {
    if (this.flickerEase !== null || this.fieldAnimating || this.tokensAnimating) return true
    if (
      !prefersReducedMotion() &&
      (this.propsAnimating ||
        this.dustAnimating ||
        this.zonesFade !== null ||
        this.cameraShake !== null ||
        this.trickSpringAnims.size > 0 ||
        this.trickFxAnimating ||
        this.standeesAnimating ||
        this.decorAnimating)
    ) {
      return true
    }
    return false
  }

  private floorPointAtNdc(ndcX: number, ndcY: number): [number, number] | null {
    this.camera.updateMatrixWorld()
    const pt = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(this.camera)
    const origin = this.camera.position
    const dx = pt.x - origin.x
    const dy = pt.y - origin.y
    const dz = pt.z - origin.z
    if (dy >= -1e-6) return null
    const t = -origin.y / dy
    if (t <= 0) return null
    return [origin.x + t * dx, origin.z + t * dz]
  }

  private computePose(mode: CameraMode, stone: Stone): CameraPose {
    const aspect = this.width > 0 && this.height > 0 ? this.width / this.height : 1
    const pose = cameraPose({
      mode,
      n: stone.plan.n,
      aspect,
      entrySide: stone.plan.entrySide,
      isBoss: this.isBoss,
      turn: this.viewTurn,
      zoom: this.viewZoom,
      pan: this.viewPan,
    })
    return {
      pos: new THREE.Vector3(pose.pos[0], pose.pos[1], pose.pos[2]),
      target: new THREE.Vector3(pose.target[0], pose.target[1], pose.target[2]),
      fov: pose.fov,
    }
  }

  private applyDirectPose(pose: StagePose): void {
    this.transition = null
    this.camera.position.set(pose.pos[0], pose.pos[1], pose.pos[2])
    this.cameraTarget.set(pose.target[0], pose.target[1], pose.target[2])
    this.camera.fov = pose.fov
    this.camera.lookAt(this.cameraTarget)
    this.camera.updateProjectionMatrix()
    this.updateFogForDistance()
    this.updateCameraUniforms()
  }

  private applyCameraPose(mode: CameraMode, instant: boolean): void {
    this.shadowFromTop = mode === 'top'
    this.applyShadowIntensity()
    if (this.manualPose) {
      this.applyDirectPose(this.manualPose)
      return
    }
    if (!this.stone) return
    const next = this.computePose(mode, this.stone)

    if (instant) {
      this.transition = null
      this.camera.position.copy(next.pos)
      this.cameraTarget.copy(next.target)
      this.camera.fov = next.fov
      this.camera.lookAt(this.cameraTarget)
      this.camera.updateProjectionMatrix()
      this.updateFogForDistance()
      this.updateCameraUniforms()
      return
    }

    this.transition = {
      fromPos: this.camera.position.clone(),
      toPos: next.pos,
      fromTarget: this.cameraTarget.clone(),
      toTarget: next.target,
      fromFov: this.camera.fov,
      toFov: next.fov,
      startMs: performance.now(),
      durationMs: CAMERA_EASE_MS,
    }
  }

  private updateFogForDistance(): void {
    if (!this.stone) return
    const refDist = this.stone.plan.n * 1.25 + 5
    const camDist = this.camera.position.distanceTo(this.cameraTarget)
    // Keep the room crisp when top view or portrait aspect pulls the camera back.
    this.fog.density = this.baseFogDensity * Math.min(1, refDist / Math.max(1, camDist))
  }

  private updateCameraUniforms(): void {
    const dx = this.camera.position.x - this.cameraTarget.x
    const dz = this.camera.position.z - this.cameraTarget.z
    const horizLen = Math.hypot(dx, dz)
    const dy = this.camera.position.y - this.cameraTarget.y
    const pitch = Math.atan2(dy, horizLen)
    if (horizLen > 1e-4) {
      this.uniforms.uCam.value.set(dx / horizLen, dz / horizLen)
    }
    this.uniforms.uCut.value = pitch > 1.25 ? 0 : 1
    this.doorways?.updateCutaway(this.uniforms.uCam.value, this.uniforms.uCut.value, this.uniforms.uHalfN.value)
    this.runeBands?.updateCutaway(this.uniforms.uCam.value, this.uniforms.uCut.value, this.uniforms.uHalfN.value)
  }

  private handleResize = (): void => {
    if (this.disposed) return
    const w = this.container.clientWidth
    const h = this.container.clientHeight
    if (w <= 0 || h <= 0) return

    this.width = w
    this.height = h
    const dpr = Math.min(window.devicePixelRatio || 1, qualityTier(this.quality).pixelRatio)
    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(w, h, false)
    this.renderer.getDrawingBufferSize(this.drawingSize)
    this.shafts?.setPixelScale(this.drawingSize.y * 0.5)
    this.dust.setPixelScale(this.drawingSize.y * 0.5)
    if (this.composer) {
      this.composer.setPixelRatio(dpr)
      this.composer.setSize(w, h)
    }
    if (this.gbufferTarget) {
      this.gbufferTarget.setSize(Math.max(1, this.drawingSize.x), Math.max(1, this.drawingSize.y))
    }
    this.camera.aspect = w / h
    this.tokens?.setViewportHeight(h)

    if (this.manualPose) {
      this.applyDirectPose(this.manualPose)
    } else if (this.stone) {
      if (this.transition) {
        const next = this.computePose(this.cameraMode, this.stone)
        this.transition.toPos.copy(next.pos)
        this.transition.toTarget.copy(next.target)
        this.transition.toFov = next.fov
        if (this.transition.orbit) {
          this.transition.orbit.toRadius = Math.hypot(next.pos.x - next.target.x, next.pos.z - next.target.z)
          this.transition.orbit.toHeight = next.pos.y - next.target.y
        }
      } else {
        this.applyCameraPose(this.cameraMode, true)
      }
    } else {
      this.camera.updateProjectionMatrix()
    }

    this.requestRender()
  }

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.lastFrameMs = null
      // The next frame spans the hidden pause, so it is not consecutive.
      this.continuing = false
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId)
        this.rafId = null
      }
      return
    }
    if (
      this.live ||
      this.needsRender ||
      this.transition !== null ||
      (this.hasClockAnimation() && this.clockScale > 0)
    ) {
      this.scheduleFrame()
    }
  }

  private requestRender(): void {
    this.needsRender = true
    this.scheduleFrame()
  }

  private scheduleFrame(): void {
    if (this.disposed || this.rafId !== null || document.hidden) return
    this.rafId = requestAnimationFrame(this.tick)
  }

  private renderFrame(): void {
    if (this.width <= 0 || this.height <= 0 || !this.composer) return
    this.needsRender = false
    this.renderer.info.reset()
    const shake = this.currentShakeOffset()
    const savedX = this.camera.position.x
    const savedY = this.camera.position.y
    const savedZ = this.camera.position.z
    if (shake) {
      this.camera.position.set(savedX + shake[0], savedY + shake[1], savedZ + shake[2])
    }
    try {
      this.updateCameraUniforms()
      this.standees?.faceCamera(this.camera)
      for (const leaving of this.leavingStandees) leaving.faceCamera(this.camera)
      this.tokens?.faceCamera(this.camera)
      if (this.gbufferTarget) {
        this.renderGBuffer()
      }
      this.composer.render()
      this.onRender?.()
      this.markRoomRendered()
    } finally {
      if (shake) {
        this.camera.position.set(savedX, savedY, savedZ)
      }
    }
    if (this.stressMs > 0) {
      burnCpu(this.stressMs)
    }
  }

  private tick = (nowMs: number): void => {
    this.rafId = null
    if (this.disposed || document.hidden) return

    const consecutive = this.continuing
    const advancingClock = this.live || (this.hasClockAnimation() && this.clockScale > 0)
    if (advancingClock) {
      if (this.lastFrameMs !== null && this.clockScale !== 0) {
        const dtSec = Math.max(0, (nowMs - this.lastFrameMs) / 1000)
        this.clockSeconds += dtSec * this.clockScale
        this.uniforms.uTime.value = this.clockSeconds
      }
      this.lastFrameMs = nowMs
      if (this.live) {
        this.needsRender = true
      }
    } else {
      this.lastFrameMs = null
    }

    let animating = false
    if (this.flickerEase) {
      this.updateFlicker()
      this.needsRender = true
      if (this.flickerEase !== null && this.clockScale > 0) {
        animating = true
      }
    }
    const wasTricksAnimating = this.trickSpringAnims.size > 0 || this.trickFxAnimating
    if (this.updateTrickSprings() || wasTricksAnimating) {
      this.needsRender = true
      if ((this.trickSpringAnims.size > 0 || this.trickFxAnimating) && this.clockScale > 0) {
        animating = true
      }
    }
    const wasFieldAnimating = this.fieldAnimating
    if (this.updateField() || wasFieldAnimating) {
      this.needsRender = true
      if (this.fieldAnimating && this.clockScale > 0) {
        animating = true
      }
    }
    const wasDustAnimating = this.dustAnimating
    if (this.updateDust() || wasDustAnimating) {
      this.needsRender = true
      if (this.dustAnimating && this.clockScale > 0) {
        animating = true
      }
    }
    const wasZonesFading = this.zonesFade !== null
    if (this.updateZonesFade() || wasZonesFading) {
      this.needsRender = true
      if (this.zonesFade !== null && this.clockScale > 0) {
        animating = true
      }
    }
    const wasShakeAnimating = this.cameraShake !== null
    if (this.updateCameraShake() || wasShakeAnimating) {
      this.needsRender = true
      if (this.cameraShake !== null && this.clockScale > 0) {
        animating = true
      }
    }
    if (this.updateProps()) {
      this.needsRender = true
      if (this.clockScale > 0) {
        animating = true
      }
    }
    const wasStandeesAnimating = this.standeesAnimating
    if (this.updateStandees() || wasStandeesAnimating) {
      this.needsRender = true
      if (this.standeesAnimating && this.clockScale > 0) {
        animating = true
      }
    }
    const wasDecorAnimating = this.decorAnimating
    if (this.updateDecor() || wasDecorAnimating) {
      this.needsRender = true
      if (this.decorAnimating && this.clockScale > 0) {
        animating = true
      }
    }
    const wasTokensAnimating = this.tokensAnimating
    if (this.updateTokens() || wasTokensAnimating) {
      this.needsRender = true
      if (this.tokensAnimating && this.clockScale > 0) {
        animating = true
      }
    }
    if (this.transition) {
      const { fromPos, toPos, fromTarget, toTarget, fromFov, toFov, startMs, durationMs, orbit } = this.transition
      const raw = durationMs > 0 ? Math.min(1, (nowMs - startMs) / durationMs) : 1
      const k = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2
      this.cameraTarget.lerpVectors(fromTarget, toTarget, k)
      if (orbit && raw < 1) {
        const angle = orbit.fromAngle + orbit.deltaAngle * k
        const radius = orbit.fromRadius + (orbit.toRadius - orbit.fromRadius) * k
        const height = orbit.fromHeight + (orbit.toHeight - orbit.fromHeight) * k
        this.camera.position.set(
          this.cameraTarget.x + Math.cos(angle) * radius,
          this.cameraTarget.y + height,
          this.cameraTarget.z + Math.sin(angle) * radius,
        )
      } else {
        this.camera.position.lerpVectors(fromPos, toPos, k)
      }
      this.camera.fov = fromFov + (toFov - fromFov) * k
      this.camera.lookAt(this.cameraTarget)
      this.camera.updateProjectionMatrix()
      this.updateFogForDistance()
      if (raw >= 1) {
        this.transition = null
      } else {
        animating = true
      }
      this.needsRender = true
    }

    // A newly opened room draws nothing until its shaders are compiled in the background, so the
    // first visible frame is complete and the main thread is not stalled by synchronous program links.
    if (this.roomPending && !this.compileDone && !this.compiling) {
      this.startRoomCompile()
    }
    const waitingForCompile = this.roomPending && !this.compileDone

    if (this.needsRender && !waitingForCompile) {
      this.renderFrame()
      this.frameListener?.(nowMs, consecutive)
    }

    if (animating || this.live) {
      this.continuing = true
      this.scheduleFrame()
    } else {
      this.continuing = false
    }
  }
}
