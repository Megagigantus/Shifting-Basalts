// Stone dust puffs emitted from column seams during room shifts.
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'

export interface DustConfig {
  perColumn: number
  maxBursts: number
  maxParticles: number
  life: number
  rise: number
  spread: number
  size: number
  color: [number, number, number]
  opacity: number
}

export const DUST_CONFIG = map3dData.motion.dust as unknown as DustConfig

const DEFAULT_PIXEL_SCALE = 300

/** Additive rising stone-dust particle pool with a hard cap on live particles. */
export class Dust {
  readonly points: THREE.Points
  private readonly cfg: DustConfig
  private readonly maxParticles: number
  private readonly geometry: THREE.BufferGeometry
  private readonly material: THREE.ShaderMaterial
  private readonly uPixelScale: THREE.IUniform<number>

  private readonly positions: Float32Array
  private readonly alphas: Float32Array
  private readonly sizes: Float32Array
  private readonly posAttr: THREE.BufferAttribute
  private readonly alphaAttr: THREE.BufferAttribute
  private readonly sizeAttr: THREE.BufferAttribute

  private readonly startX: Float32Array
  private readonly startY: Float32Array
  private readonly startZ: Float32Array
  private readonly driftX: Float32Array
  private readonly driftY: Float32Array
  private readonly driftZ: Float32Array
  private readonly born: Float32Array
  private readonly life: Float32Array

  private count = 0
  private disposed = false

  constructor(config: DustConfig = DUST_CONFIG) {
    this.cfg = config
    this.maxParticles = Math.max(1, Math.floor(config.maxParticles))

    this.positions = new Float32Array(this.maxParticles * 3)
    this.alphas = new Float32Array(this.maxParticles)
    this.sizes = new Float32Array(this.maxParticles)

    this.startX = new Float32Array(this.maxParticles)
    this.startY = new Float32Array(this.maxParticles)
    this.startZ = new Float32Array(this.maxParticles)
    this.driftX = new Float32Array(this.maxParticles)
    this.driftY = new Float32Array(this.maxParticles)
    this.driftZ = new Float32Array(this.maxParticles)
    this.born = new Float32Array(this.maxParticles)
    this.life = new Float32Array(this.maxParticles)

    this.posAttr = new THREE.BufferAttribute(this.positions, 3)
    this.alphaAttr = new THREE.BufferAttribute(this.alphas, 1)
    this.sizeAttr = new THREE.BufferAttribute(this.sizes, 1)
    this.posAttr.setUsage(THREE.DynamicDrawUsage)
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage)
    this.sizeAttr.setUsage(THREE.DynamicDrawUsage)

    this.geometry = new THREE.BufferGeometry()
    this.geometry.setAttribute('position', this.posAttr)
    this.geometry.setAttribute('aAlpha', this.alphaAttr)
    this.geometry.setAttribute('aSize', this.sizeAttr)
    this.geometry.setDrawRange(0, 0)

    const col = new THREE.Color().setRGB(config.color[0], config.color[1], config.color[2], THREE.SRGBColorSpace)
    this.uPixelScale = { value: DEFAULT_PIXEL_SCALE }

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      blending: THREE.NormalBlending,
      depthWrite: false,
      fog: false,
      uniforms: {
        uColor: { value: new THREE.Vector3(col.r, col.g, col.b) },
        uOpacity: { value: config.opacity },
        uSize: { value: config.size },
        uPixelScale: this.uPixelScale,
      },
      vertexShader: /* glsl */ `
        uniform float uSize;
        uniform float uPixelScale;
        attribute float aAlpha;
        attribute float aSize;
        varying float vAlpha;

        void main() {
          vAlpha = aAlpha;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          float dist = max(-mvPosition.z, 0.1);
          gl_PointSize = clamp(uSize * aSize * projectionMatrix[1][1] * uPixelScale / dist, 1.5, 48.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vAlpha;

        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float soft = 1.0 - smoothstep(0.05, 0.5, d);
          soft *= soft;
          // Ordinary alpha blending: stone-grey dust that dims what is behind it instead of glowing.
          gl_FragColor = vec4(uColor, uOpacity * vAlpha * soft);
        }
      `,
    })

    this.points = new THREE.Points(this.geometry, this.material)
    this.points.frustumCulled = false
    this.points.visible = false
    this.points.userData.noGBuffer = true
  }

  /** Number of currently live dust particles. */
  get liveCount(): number {
    return this.count
  }

  /** Update viewport height scaling (drawing buffer height * 0.5) for perspective point sizing. */
  setPixelScale(scale: number): void {
    if (this.disposed) return
    if (Number.isFinite(scale) && scale > 0) {
      this.uPixelScale.value = scale
    }
  }

  /** Spawn a burst of dust particles at each `[x, y, z]` world point at time `now` (seconds). */
  burst(points: readonly [number, number, number][], now: number): void {
    if (this.disposed || points.length === 0 || this.count >= this.maxParticles) return
    const perCol = Math.max(1, Math.floor(this.cfg.perColumn))
    const spread = this.cfg.spread
    const rise = this.cfg.rise
    const baseLife = Math.max(1e-4, this.cfg.life)

    outer: for (let p = 0; p < points.length; p++) {
      const [px, py, pz] = points[p]
      for (let k = 0; k < perCol; k++) {
        if (this.count >= this.maxParticles) break outer
        const idx = this.count++
        const angle = Math.random() * Math.PI * 2
        const jitterR = Math.random() * spread * 0.6
        const sx = px + Math.cos(angle) * jitterR
        const sy = py + Math.random() * 0.06
        const sz = pz + Math.sin(angle) * jitterR
        const driftAngle = Math.random() * Math.PI * 2
        const driftDist = (0.2 + Math.random() * 0.8) * spread

        this.startX[idx] = sx
        this.startY[idx] = sy
        this.startZ[idx] = sz
        this.driftX[idx] = Math.cos(driftAngle) * driftDist
        this.driftY[idx] = rise * (0.65 + Math.random() * 0.5)
        this.driftZ[idx] = Math.sin(driftAngle) * driftDist
        this.born[idx] = now
        this.life[idx] = baseLife * (0.7 + Math.random() * 0.3)

        this.positions[idx * 3] = sx
        this.positions[idx * 3 + 1] = sy
        this.positions[idx * 3 + 2] = sz
        this.alphas[idx] = 0
        this.sizes[idx] = 0.75 + Math.random() * 0.5
      }
    }

    this.geometry.setDrawRange(0, this.count)
    this.posAttr.needsUpdate = true
    this.alphaAttr.needsUpdate = true
    this.sizeAttr.needsUpdate = true
    this.points.visible = this.count > 0
  }

  /** Advance live dust particles to `now` seconds. Returns true while any particle remains alive. */
  update(now: number): boolean {
    if (this.disposed || this.count === 0) return false

    let i = 0
    while (i < this.count) {
      const pLife = this.life[i]
      const age = now - this.born[i]
      if (age >= pLife) {
        const last = this.count - 1
        if (i !== last) {
          this.startX[i] = this.startX[last]
          this.startY[i] = this.startY[last]
          this.startZ[i] = this.startZ[last]
          this.driftX[i] = this.driftX[last]
          this.driftY[i] = this.driftY[last]
          this.driftZ[i] = this.driftZ[last]
          this.born[i] = this.born[last]
          this.life[i] = this.life[last]
          this.sizes[i] = this.sizes[last]
        }
        this.count--
        continue
      }

      const t = age <= 0 ? 0 : age / pLife
      const ease = 1 - (1 - t) * (1 - t)
      this.positions[i * 3] = this.startX[i] + this.driftX[i] * ease
      this.positions[i * 3 + 1] = this.startY[i] + this.driftY[i] * ease
      this.positions[i * 3 + 2] = this.startZ[i] + this.driftZ[i] * ease

      const fadeIn = t < 0.12 ? t / 0.12 : 1
      const fadeOut = (1 - t) * (1 - t)
      this.alphas[i] = fadeIn * fadeOut
      i++
    }

    this.geometry.setDrawRange(0, this.count)
    this.posAttr.needsUpdate = true
    this.alphaAttr.needsUpdate = true
    this.sizeAttr.needsUpdate = true
    this.points.visible = this.count > 0
    return this.count > 0
  }

  /** Immediately remove all live dust particles. */
  clear(): void {
    if (this.disposed || this.count === 0) return
    this.count = 0
    this.geometry.setDrawRange(0, 0)
    this.points.visible = false
  }

  /** Free GPU geometry and material. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.count = 0
    this.points.visible = false
    this.geometry.dispose()
    this.material.dispose()
  }
}
