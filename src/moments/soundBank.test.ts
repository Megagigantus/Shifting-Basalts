import { describe, expect, it } from 'vitest'
import {
  bufferBytes,
  createSoundBank,
  jobId,
  planBank,
  type BankBuffer,
  type BankContext,
  type BankJob,
} from './soundBank'

function fakeBuffer(length = 1000, numberOfChannels = 2, sampleRate = 48000): BankBuffer {
  return { length, numberOfChannels, sampleRate }
}

function createStepper() {
  const callbacks: Array<() => void> = []
  const schedule = (fn: () => void): void => {
    callbacks.push(fn)
  }
  const flushOne = async (): Promise<boolean> => {
    const fn = callbacks.shift()
    if (!fn) return false
    fn()
    await Promise.resolve()
    await Promise.resolve()
    return true
  }
  const flushAll = async (): Promise<void> => {
    while (callbacks.length > 0) {
      await flushOne()
    }
  }
  return {
    schedule,
    flushOne,
    flushAll,
    queuedCount: () => callbacks.length,
  }
}

function createDeferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('jobId and bufferBytes', () => {
  it('formats stable ids with and without flavors', () => {
    expect(jobId({ key: 'tokenStep', variant: 0 })).toBe('tokenStep|0|')
    expect(jobId({ key: 'shift', variant: 2, flavor: 'sections' })).toBe('shift|2|sections')
    expect(jobId({ key: 'shift', variant: 2 })).not.toBe(
      jobId({ key: 'shift', variant: 2, flavor: 'sections' }),
    )
  })

  it('computes 32-bit float PCM byte size', () => {
    expect(bufferBytes({ length: 48000, numberOfChannels: 2 })).toBe(384000)
    expect(bufferBytes({ length: 1200, numberOfChannels: 1 })).toBe(4800)
  })
})

describe('planBank', () => {
  it('orders tiers, skips Warden cues without the Warden, and expands enemyReveal once per family plus no-flavor', () => {
    const jobs = planBank({})
    const ids = jobs.map(jobId)

    expect(new Set(ids).size).toBe(ids.length)
    expect(jobs.length).toBe(71)

    // Tier 1 first: tokenStep (4), trap (3), columnRise (4), columnSink (4), stoneStep (3), doorReveal (3)
    expect(jobs.slice(0, 4)).toEqual([
      { key: 'tokenStep', variant: 0 },
      { key: 'tokenStep', variant: 1 },
      { key: 'tokenStep', variant: 2 },
      { key: 'tokenStep', variant: 3 },
    ])
    expect(jobs.slice(4, 7)).toEqual([
      { key: 'trap', variant: 0 },
      { key: 'trap', variant: 1 },
      { key: 'trap', variant: 2 },
    ])
    expect(jobs[20]).toEqual({ key: 'doorReveal', variant: 2 })

    // Tier 2: shift with no boss -> only the 4 no-flavor variants
    const shiftJobs = jobs.filter((j) => j.key === 'shift')
    expect(shiftJobs).toEqual([
      { key: 'shift', variant: 0 },
      { key: 'shift', variant: 1 },
      { key: 'shift', variant: 2 },
      { key: 'shift', variant: 3 },
    ])

    // Tier 3 (Warden) excluded when not fighting the Warden
    expect(jobs.some((j) => j.key === 'wardenPiston')).toBe(false)
    expect(jobs.some((j) => j.key === 'wardenSlam')).toBe(false)
    expect(jobs.some((j) => j.key === 'wardenBloodied')).toBe(false)

    // Tier order across the plan
    const idxDoor = ids.indexOf('doorReveal|2|')
    const idxShift = ids.indexOf('shift|0|')
    const idxSnap = ids.indexOf('snapPillar|0|')
    const idxMemory = ids.indexOf('memoryDrain|2|')
    const idxEnemy = ids.indexOf('enemyReveal|0|wardstones')
    const idxRoomOpen = ids.indexOf('roomOpen|0|')
    expect(idxDoor).toBeLessThan(idxShift)
    expect(idxShift).toBeLessThan(idxSnap)
    expect(idxSnap).toBeLessThan(idxMemory)
    expect(idxMemory).toBeLessThan(idxEnemy)
    expect(idxEnemy).toBeLessThan(idxRoomOpen)

    // Tier 5: enemyReveal has 1 variant per family (6) plus no-flavor (1)
    const enemyJobs = jobs.filter((j) => j.key === 'enemyReveal')
    expect(enemyJobs).toEqual([
      { key: 'enemyReveal', variant: 0, flavor: 'wardstones' },
      { key: 'enemyReveal', variant: 0, flavor: 'mazework' },
      { key: 'enemyReveal', variant: 0, flavor: 'the-lost' },
      { key: 'enemyReveal', variant: 0, flavor: 'absorbed-echoes' },
      { key: 'enemyReveal', variant: 0, flavor: 'gate-born' },
      { key: 'enemyReveal', variant: 0, flavor: 'inverted-paradise' },
      { key: 'enemyReveal', variant: 0 },
    ])

    // Tier 6: roomOpen, bossReveal, bossPhase2
    expect(jobs.slice(-3)).toEqual([
      { key: 'roomOpen', variant: 0 },
      { key: 'bossReveal', variant: 0 },
      { key: 'bossPhase2', variant: 0 },
    ])
  })

  it('includes Warden cues and sections shift flavor only for tessellated-warden', () => {
    const jobs = planBank({ bossId: 'tessellated-warden' })
    expect(jobs.length).toBe(84)

    const shiftJobs = jobs.filter((j) => j.key === 'shift')
    expect(shiftJobs).toEqual([
      { key: 'shift', variant: 0 },
      { key: 'shift', variant: 1 },
      { key: 'shift', variant: 2 },
      { key: 'shift', variant: 3 },
      { key: 'shift', variant: 0, flavor: 'sections' },
      { key: 'shift', variant: 1, flavor: 'sections' },
      { key: 'shift', variant: 2, flavor: 'sections' },
      { key: 'shift', variant: 3, flavor: 'sections' },
    ])

    const wardenJobs = jobs.filter((j) => j.key.startsWith('warden'))
    expect(wardenJobs).toHaveLength(9)
    expect(wardenJobs.map((j) => `${j.key}:${j.variant}`)).toEqual([
      'wardenPiston:0',
      'wardenPiston:1',
      'wardenPiston:2',
      'wardenSlam:0',
      'wardenSlam:1',
      'wardenSlam:2',
      'wardenBloodied:0',
      'wardenBloodied:1',
      'wardenBloodied:2',
    ])

    const ids = jobs.map(jobId)
    expect(ids.indexOf('shift|3|sections')).toBeLessThan(ids.indexOf('wardenPiston|0|'))
    expect(ids.indexOf('wardenBloodied|2|')).toBeLessThan(ids.indexOf('snapPillar|0|'))
  })

  it('includes both shiftEffect and bloodiedEffect kinds for bosses that have both', () => {
    const strideJobs = planBank({ bossId: 'stride-core' })
    expect(strideJobs.some((j) => j.key === 'wardenPiston')).toBe(false)
    expect(strideJobs.filter((j) => j.key === 'shift')).toEqual([
      { key: 'shift', variant: 0 },
      { key: 'shift', variant: 1 },
      { key: 'shift', variant: 2 },
      { key: 'shift', variant: 3 },
      { key: 'shift', variant: 0, flavor: 'tilt' },
      { key: 'shift', variant: 1, flavor: 'tilt' },
      { key: 'shift', variant: 2, flavor: 'tilt' },
      { key: 'shift', variant: 3, flavor: 'tilt' },
      { key: 'shift', variant: 0, flavor: 'place' },
      { key: 'shift', variant: 1, flavor: 'place' },
      { key: 'shift', variant: 2, flavor: 'place' },
      { key: 'shift', variant: 3, flavor: 'place' },
    ])

    const huskJobs = planBank({ bossId: 'sun-eaters-husk' })
    const huskShiftFlavors = new Set(huskJobs.filter((j) => j.key === 'shift').map((j) => j.flavor))
    expect(huskShiftFlavors).toEqual(new Set([undefined, 'eclipse', 'push']))
  })

  it('returns no jobs when disabled in config', () => {
    expect(planBank({}, { enabled: false, tiers: [{ keys: ['tokenStep'] }] })).toEqual([])
  })
})

describe('createSoundBank', () => {
  const customPlan = (ctx: BankContext): BankJob[] => {
    if (ctx.bossId === 'b') {
      return [
        { key: 'trap', variant: 0 },
        { key: 'shift', variant: 0, flavor: 'tilt' },
      ]
    }
    return [
      { key: 'tokenStep', variant: 0 },
      { key: 'trap', variant: 0 },
      { key: 'doorReveal', variant: 0 },
    ]
  }

  it('renders one job at a time through schedule, stores results, and serves via get', async () => {
    const stepper = createStepper()
    const rendered: string[] = []
    const buffers = new Map<string, BankBuffer>()

    const bank = createSoundBank({
      budgetBytes: 100_000,
      schedule: stepper.schedule,
      plan: customPlan,
      render: async (job) => {
        const id = jobId(job)
        rendered.push(id)
        const buf = fakeBuffer(1000)
        buffers.set(id, buf)
        return buf
      },
    })

    expect(bank.stats()).toEqual({ entries: 0, bytes: 0, pending: 0, done: true })

    bank.prepare({})
    expect(rendered).toEqual([])
    expect(stepper.queuedCount()).toBe(1)
    expect(bank.stats()).toEqual({ entries: 0, bytes: 0, pending: 3, done: false })

    await stepper.flushOne()
    expect(rendered).toEqual(['tokenStep|0|'])
    expect(bank.get('tokenStep', 0)).toBe(buffers.get('tokenStep|0|'))
    expect(bank.get('trap', 0)).toBeNull()
    expect(bank.stats()).toEqual({ entries: 1, bytes: 8000, pending: 2, done: false })

    await stepper.flushAll()
    expect(rendered).toEqual(['tokenStep|0|', 'trap|0|', 'doorReveal|0|'])
    expect(bank.get('trap', 0)).toBe(buffers.get('trap|0|'))
    expect(bank.get('doorReveal', 0)).toBe(buffers.get('doorReveal|0|'))
    expect(bank.get('missing', 0)).toBeNull()
    expect(bank.stats()).toEqual({ entries: 3, bytes: 24000, pending: 0, done: true })
  })

  it('stops rendering when the next buffer would exceed budgetBytes and keeps bytes at or under budget', async () => {
    const stepper = createStepper()
    const rendered: string[] = []
    const bufBytes = bufferBytes(fakeBuffer(1000)) // 8000 bytes

    const bank = createSoundBank({
      budgetBytes: 20_000, // fits 2 buffers (16000), rejects 3rd (24000)
      schedule: stepper.schedule,
      plan: () => [
        { key: 'a', variant: 0 },
        { key: 'b', variant: 0 },
        { key: 'c', variant: 0 },
        { key: 'd', variant: 0 },
      ],
      render: async (job) => {
        rendered.push(job.key)
        return fakeBuffer(1000)
      },
    })

    bank.prepare({})
    await stepper.flushAll()

    expect(rendered).toEqual(['a', 'b', 'c'])
    expect(bank.get('a', 0)).not.toBeNull()
    expect(bank.get('b', 0)).not.toBeNull()
    expect(bank.get('c', 0)).toBeNull()
    expect(bank.get('d', 0)).toBeNull()
    expect(bank.stats()).toEqual({
      entries: 2,
      bytes: bufBytes * 2,
      pending: 0,
      done: true,
    })
    expect(bank.stats().bytes).toBeLessThanOrEqual(20_000)
  })

  it('evicts entries missing from a new prepare and keeps shared ones without re-rendering them', async () => {
    const stepper = createStepper()
    const rendered: string[] = []

    const bank = createSoundBank({
      budgetBytes: 100_000,
      schedule: stepper.schedule,
      plan: customPlan,
      render: async (job) => {
        rendered.push(jobId(job))
        return fakeBuffer(500) // 4000 bytes
      },
    })

    bank.prepare({})
    await stepper.flushAll()
    const sharedTrap = bank.get('trap', 0)
    expect(sharedTrap).not.toBeNull()
    expect(rendered).toEqual(['tokenStep|0|', 'trap|0|', 'doorReveal|0|'])

    bank.prepare({ bossId: 'b' })
    expect(bank.get('tokenStep', 0)).toBeNull()
    expect(bank.get('doorReveal', 0)).toBeNull()
    expect(bank.get('trap', 0)).toBe(sharedTrap)
    expect(bank.stats()).toEqual({ entries: 1, bytes: 4000, pending: 1, done: false })

    await stepper.flushAll()
    expect(rendered).toEqual(['tokenStep|0|', 'trap|0|', 'doorReveal|0|', 'shift|0|tilt'])
    expect(bank.get('trap', 0)).toBe(sharedTrap)
    expect(bank.get('shift', 0, 'tilt')).not.toBeNull()
    expect(bank.stats()).toEqual({ entries: 2, bytes: 8000, pending: 0, done: true })
  })

  it('cancels queued work and ignores stale in-flight results not in the new plan', async () => {
    const stepper = createStepper()
    const staleDeferred = createDeferred<BankBuffer | null>()
    const rendered: string[] = []

    const bank = createSoundBank({
      budgetBytes: 100_000,
      schedule: stepper.schedule,
      plan: customPlan,
      render: (job) => {
        const id = jobId(job)
        rendered.push(id)
        if (id === 'tokenStep|0|') return staleDeferred.promise
        return Promise.resolve(fakeBuffer(500))
      },
    })

    bank.prepare({})
    await stepper.flushOne()
    expect(rendered).toEqual(['tokenStep|0|'])
    expect(bank.stats()).toEqual({ entries: 0, bytes: 0, pending: 3, done: false })

    // Switch room before tokenStep finishes; doorReveal was queued, never started.
    bank.prepare({ bossId: 'b' })
    await stepper.flushAll()
    expect(rendered).toEqual(['tokenStep|0|', 'trap|0|', 'shift|0|tilt'])
    expect(bank.stats()).toEqual({ entries: 2, bytes: 8000, pending: 0, done: true })

    // Stale in-flight result resolves later and is ignored.
    staleDeferred.resolve(fakeBuffer(500))
    await Promise.resolve()
    await Promise.resolve()

    expect(bank.get('tokenStep', 0)).toBeNull()
    expect(bank.stats()).toEqual({ entries: 2, bytes: 8000, pending: 0, done: true })
  })

  it('keeps an in-flight result when its job remains in the new plan', async () => {
    const stepper = createStepper()
    const sharedDeferred = createDeferred<BankBuffer | null>()
    let sharedCalls = 0

    const bank = createSoundBank({
      budgetBytes: 100_000,
      schedule: stepper.schedule,
      plan: (ctx) =>
        ctx.bossId === 'next'
          ? [
              { key: 'trap', variant: 0 },
              { key: 'shift', variant: 0, flavor: 'sections' },
            ]
          : [
              { key: 'trap', variant: 0 },
              { key: 'doorReveal', variant: 0 },
            ],
      render: (job) => {
        if (job.key === 'trap') {
          sharedCalls += 1
          return sharedDeferred.promise
        }
        return Promise.resolve(fakeBuffer(500))
      },
    })

    bank.prepare({})
    await stepper.flushOne()
    expect(sharedCalls).toBe(1)

    bank.prepare({ bossId: 'next' })
    const sharedBuf = fakeBuffer(750) // 6000 bytes
    sharedDeferred.resolve(sharedBuf)
    await Promise.resolve()
    await Promise.resolve()

    await stepper.flushAll()
    expect(sharedCalls).toBe(1)
    expect(bank.get('trap', 0)).toBe(sharedBuf)
    expect(bank.get('shift', 0, 'sections')).not.toBeNull()
    expect(bank.get('doorReveal', 0)).toBeNull()
    expect(bank.stats()).toEqual({ entries: 2, bytes: 10000, pending: 0, done: true })
  })

  it('skips null and rejected renders and continues the queue', async () => {
    const stepper = createStepper()
    const bank = createSoundBank({
      budgetBytes: 100_000,
      schedule: stepper.schedule,
      plan: () => [
        { key: 'ok1', variant: 0 },
        { key: 'nullRender', variant: 0 },
        { key: 'throwRender', variant: 0 },
        { key: 'ok2', variant: 0 },
      ],
      render: async (job) => {
        if (job.key === 'nullRender') return null
        if (job.key === 'throwRender') throw new Error('render failed')
        return fakeBuffer(250) // 2000 bytes
      },
    })

    bank.prepare({})
    await stepper.flushAll()

    expect(bank.get('ok1', 0)).not.toBeNull()
    expect(bank.get('nullRender', 0)).toBeNull()
    expect(bank.get('throwRender', 0)).toBeNull()
    expect(bank.get('ok2', 0)).not.toBeNull()
    expect(bank.stats()).toEqual({ entries: 2, bytes: 4000, pending: 0, done: true })
  })

  it('empties entries, resets bytes, and cancels pending work on clear', async () => {
    const stepper = createStepper()
    const inFlight = createDeferred<BankBuffer | null>()

    const bank = createSoundBank({
      budgetBytes: 100_000,
      schedule: stepper.schedule,
      plan: () => [
        { key: 'a', variant: 0 },
        { key: 'b', variant: 0 },
        { key: 'c', variant: 0 },
      ],
      render: (job) => {
        if (job.key === 'b') return inFlight.promise
        return Promise.resolve(fakeBuffer(500))
      },
    })

    bank.prepare({})
    await stepper.flushOne() // renders 'a'
    await stepper.flushOne() // starts 'b' (in-flight)
    expect(bank.stats()).toEqual({ entries: 1, bytes: 4000, pending: 2, done: false })

    bank.clear()
    expect(bank.stats()).toEqual({ entries: 0, bytes: 0, pending: 0, done: true })
    expect(bank.get('a', 0)).toBeNull()

    inFlight.resolve(fakeBuffer(500))
    await stepper.flushAll()
    expect(bank.stats()).toEqual({ entries: 0, bytes: 0, pending: 0, done: true })
    expect(bank.get('b', 0)).toBeNull()
    expect(bank.get('c', 0)).toBeNull()
  })

  it('works with a synchronous schedule', async () => {
    const rendered: string[] = []
    const bank = createSoundBank({
      budgetBytes: 100_000,
      schedule: (fn) => fn(),
      plan: () => [
        { key: 'first', variant: 0 },
        { key: 'second', variant: 0 },
      ],
      render: async (job) => {
        rendered.push(job.key)
        return fakeBuffer(250) // 2000 bytes
      },
    })

    bank.prepare({})
    for (let i = 0; i < 6; i++) {
      await Promise.resolve()
    }

    expect(rendered).toEqual(['first', 'second'])
    expect(bank.stats()).toEqual({ entries: 2, bytes: 4000, pending: 0, done: true })
  })
})
