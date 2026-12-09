import soundDesignData from '../data/sound-design.json'
import { bloodiedEffectOf, shiftEffectOf } from '../rules/battleMap'
import { variantCount } from './soundDesign'

/** Structural buffer interface satisfied by Web Audio `AudioBuffer` without importing Web Audio. */
export interface BankBuffer {
  readonly length: number
  readonly numberOfChannels: number
  readonly sampleRate: number
}

export interface BankJob {
  key: string
  variant: number
  flavor?: string
}

export interface BankContext {
  bossId?: string | null
}

export type BankFlavorMode = 'room' | 'all'

export interface BankTier {
  keys: readonly string[]
  flavors?: BankFlavorMode
  variantsPerFlavor?: number
  bossOnly?: string
}

export interface BankConfig {
  enabled?: boolean
  startDelayMs?: number
  maxMB?: number
  maxMBPhone?: number
  tiers: readonly BankTier[]
}

export interface BankStats {
  entries: number
  bytes: number
  pending: number
  done: boolean
}

export interface SoundBankOptions<T extends BankBuffer = BankBuffer> {
  render: (job: BankJob) => Promise<T | null>
  budgetBytes: number
  schedule?: (fn: () => void) => void
  plan?: (ctx: BankContext) => BankJob[]
}

export interface SoundBank<T extends BankBuffer = BankBuffer> {
  prepare(context: BankContext): void
  get(key: string, variant: number, flavor?: string): T | null
  stats(): BankStats
  clear(): void
}

const DEFAULT_BANK_CONFIG: BankConfig = soundDesignData.bank as BankConfig

/** Stable string key identifying a rendered bank job. */
export function jobId(job: BankJob): string {
  return `${job.key}|${job.variant}|${job.flavor ?? ''}`
}

/** Decoded 32-bit float PCM footprint of a rendered buffer in bytes. */
export function bufferBytes(buf: Pick<BankBuffer, 'length' | 'numberOfChannels'>): number {
  const bytes = buf.length * buf.numberOfChannels * 4
  return Number.isFinite(bytes) && bytes > 0 ? bytes : 0
}

function flavorsForKey(key: string): string[] {
  const data = soundDesignData as Record<string, unknown>
  const prop = `${key}Flavors`
  const raw = Object.hasOwn(data, prop) ? data[prop] : undefined
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return []
  return Object.keys(raw).filter((name) => name !== 'default' && !name.startsWith('_'))
}

function roomFlavorsForKey(key: string, bossId: string | null | undefined): string[] {
  if (!bossId) return []
  const available = new Set(flavorsForKey(key))
  if (available.size === 0) return []

  const kinds = [shiftEffectOf(bossId)?.kind, bloodiedEffectOf(bossId)?.kind]
  const result: string[] = []
  const seen = new Set<string>()
  for (const kind of kinds) {
    if (!kind || seen.has(kind) || !available.has(kind)) continue
    seen.add(kind)
    result.push(kind)
  }
  return result
}

function flavorsForTierKey(key: string, mode: BankFlavorMode | undefined, bossId: string | null | undefined): Array<string | undefined> {
  if (mode === 'room') {
    return [undefined, ...roomFlavorsForKey(key, bossId)]
  }
  if (mode === 'all') {
    return [...flavorsForKey(key), undefined]
  }
  return [undefined]
}

/** Build the ordered, deduplicated list of cues to pre-render for `context`. */
export function planBank(
  context: BankContext = {},
  config: BankConfig = DEFAULT_BANK_CONFIG,
): BankJob[] {
  if (config.enabled === false) return []

  const jobs: BankJob[] = []
  const seen = new Set<string>()

  const pushJob = (job: BankJob) => {
    const id = jobId(job)
    if (seen.has(id)) return
    seen.add(id)
    jobs.push(job)
  }

  for (const tier of config.tiers) {
    if (tier.bossOnly !== undefined && context.bossId !== tier.bossOnly) continue

    for (const key of tier.keys) {
      const totalVariants = variantCount(key)
      const count =
        tier.variantsPerFlavor !== undefined
          ? Math.min(totalVariants, Math.max(0, Math.floor(tier.variantsPerFlavor)))
          : totalVariants
      if (count <= 0) continue

      const flavors = flavorsForTierKey(key, tier.flavors, context.bossId)
      for (const flavor of flavors) {
        for (let variant = 0; variant < count; variant++) {
          pushJob(flavor === undefined ? { key, variant } : { key, variant, flavor })
        }
      }
    }
  }

  return jobs
}

const defaultSchedule = (fn: () => void): void => {
  setTimeout(fn, 0)
}

/**
 * Create a background sound bank that plans cues for the current room, renders
 * missing entries one at a time via `schedule`, enforces `budgetBytes`, and
 * evicts stale entries on room changes.
 */
export function createSoundBank<T extends BankBuffer = BankBuffer>(
  options: SoundBankOptions<T>,
): SoundBank<T> {
  const { render } = options
  const budgetBytes = Number.isFinite(options.budgetBytes) ? Math.max(0, options.budgetBytes) : 0
  const schedule = options.schedule ?? defaultSchedule
  const planFn = options.plan ?? ((ctx: BankContext) => planBank(ctx))

  const entries = new Map<string, { buffer: T; bytes: number }>()
  let totalBytes = 0
  let generation = 0
  let currentPlanIds = new Set<string>()
  let queue: BankJob[] = []
  let scheduledGen: number | null = null
  let inFlightGen: number | null = null

  function scheduleNext(gen: number): void {
    if (gen !== generation) return
    if (scheduledGen === gen || inFlightGen === gen) return

    while (queue.length > 0 && entries.has(jobId(queue[0]))) {
      queue.shift()
    }
    if (queue.length === 0) return

    scheduledGen = gen
    schedule(() => {
      if (scheduledGen === gen) {
        scheduledGen = null
      }
      void runNext(gen)
    })
  }

  async function runNext(gen: number): Promise<void> {
    if (gen !== generation) return

    while (queue.length > 0 && entries.has(jobId(queue[0]))) {
      queue.shift()
    }
    const job = queue.shift()
    if (!job) return

    inFlightGen = gen
    let result: T | null = null
    try {
      result = await render(job)
    } catch {
      result = null
    }

    if (inFlightGen === gen) {
      inFlightGen = null
    }

    const id = jobId(job)
    if (result !== null && currentPlanIds.has(id) && !entries.has(id)) {
      const bytes = bufferBytes(result)
      if (totalBytes + bytes > budgetBytes) {
        if (gen === generation) {
          queue = []
        }
        return
      }
      entries.set(id, { buffer: result, bytes })
      totalBytes += bytes
      if (gen !== generation) {
        queue = queue.filter((queued) => jobId(queued) !== id)
      }
    }

    if (gen === generation) {
      scheduleNext(gen)
    }
  }

  return {
    prepare(context: BankContext): void {
      generation += 1
      const gen = generation
      scheduledGen = null
      inFlightGen = null

      const rawJobs = planFn(context)
      const deduped: BankJob[] = []
      const nextPlanIds = new Set<string>()
      for (const job of rawJobs) {
        const id = jobId(job)
        if (nextPlanIds.has(id)) continue
        nextPlanIds.add(id)
        deduped.push(job)
      }

      for (const [id, entry] of entries) {
        if (!nextPlanIds.has(id)) {
          entries.delete(id)
          totalBytes -= entry.bytes
        }
      }

      currentPlanIds = nextPlanIds
      queue = deduped.filter((job) => !entries.has(jobId(job)))
      scheduleNext(gen)
    },

    get(key: string, variant: number, flavor?: string): T | null {
      return entries.get(jobId({ key, variant, flavor }))?.buffer ?? null
    },

    stats(): BankStats {
      const pending = queue.length + (inFlightGen === generation ? 1 : 0)
      return {
        entries: entries.size,
        bytes: totalBytes,
        pending,
        done: pending === 0,
      }
    },

    clear(): void {
      generation += 1
      entries.clear()
      totalBytes = 0
      currentPlanIds = new Set()
      queue = []
      scheduledGen = null
      inFlightGen = null
    },
  }
}
