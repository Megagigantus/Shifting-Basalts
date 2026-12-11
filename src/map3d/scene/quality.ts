// Render quality tier types and data lookup from src/data/map-3d.json.
import map3dData from '../../data/map-3d.json'

/** Supported render quality tier names. */
export type QualityLevel = 'high' | 'medium' | 'low'

/** Ordered list of render quality tiers from highest to lowest. */
export const QUALITY_LEVELS: QualityLevel[] = ['high', 'medium', 'low']

/** Per-tier rendering, AO, bloom, and shader detail settings. */
export interface QualitySettings {
  pixelRatio: number
  antialias: boolean
  shadows: boolean
  shadowMapSize: number
  ao: 'gtao' | 'baked'
  aoRadius: number
  aoIntensity: number
  bloom: {
    enabled: boolean
    strength: number
    radius: number
    threshold: number
  }
  detail: {
    surface: boolean
    chips: boolean
    grout: boolean
    gold: boolean
    paverTints: boolean
    maxDrums: number
    /** Most hex prisms one code-built creature body may use at this tier (the Warden ignores it). */
    maxCreatureParts: number
  }
}

const qualityData = map3dData.quality as unknown as {
  default: QualityLevel
  tiers: Record<QualityLevel, QualitySettings>
}

/** Narrow an unknown value to a valid QualityLevel. */
export function isQualityLevel(v: unknown): v is QualityLevel {
  return typeof v === 'string' && (QUALITY_LEVELS as readonly string[]).includes(v)
}

/** Default render quality level configured in map-3d.json. */
export function defaultQuality(): QualityLevel {
  return qualityData.default
}

/** Return the render settings for the given quality tier from map-3d.json. */
export function qualityTier(level: QualityLevel): QualitySettings {
  return qualityData.tiers[level]
}
