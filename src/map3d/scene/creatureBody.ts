// The shared shape of a code-built creature body on the 3D battle map, so the
// token code can draw the Warden and the Wardstone bodies the same way.
import type * as THREE from 'three'
import { WARDEN, type WardenBody } from './warden'

/** A code-built creature body that stands on a token base (feet at y = 0 in body-local units). */
export interface CreatureBody {
  group: THREE.Group
  /** Body height in body-local units before the token scale (feet at y = 0), used to place the state marker above the head. */
  height: number
  /** Show or clear the Bloodied look (Bloodied and Down both count as bloodied). */
  setBloodied(bloodied: boolean): void
  /** Advance idle motion; returns true while animating. */
  update(nowSec: number, reducedMotion: boolean): boolean
  dispose(): void
}

/** Build limits handed to a creature builder. */
export interface CreatureBuildOptions {
  /** Most hex prisms this body may use (quality tier cap). */
  maxParts: number
}

/** Builds one creature body from a seed (token key hash) and the build limits. */
export type CreatureBuilder = (seed: number, opts: CreatureBuildOptions) => CreatureBody

/** Wrap a Warden body in the shared creature body shape (its raw body stays with the caller for Warden-only motion). */
export function wardenAsCreature(body: WardenBody): CreatureBody {
  return {
    group: body.group,
    height: WARDEN.height,
    setBloodied: (bloodied) => body.lens.setCrackWidth(bloodied ? WARDEN.bloodiedCrackWidth : 1),
    update: (nowSec, reducedMotion) => body.update(nowSec, reducedMotion),
    dispose: () => body.dispose(),
  }
}
