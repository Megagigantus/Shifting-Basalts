import { describe, expect, it } from 'vitest'
import { DUST_CONFIG, Dust } from './dust'

describe('Dust', () => {
  it('stays alive after burst until life elapses, then dies', () => {
    const dust = new Dust(DUST_CONFIG)
    expect(dust.liveCount).toBe(0)
    expect(dust.update(1)).toBe(false)

    dust.burst(
      [
        [0, 0.5, 0],
        [1, 1.0, -1],
      ],
      10,
    )
    expect(dust.liveCount).toBe(2 * DUST_CONFIG.perColumn)
    expect(dust.update(10 + DUST_CONFIG.life * 0.25)).toBe(true)
    expect(dust.liveCount).toBeGreaterThan(0)
    expect(dust.points.visible).toBe(true)

    expect(dust.update(10 + DUST_CONFIG.life + 0.01)).toBe(false)
    expect(dust.liveCount).toBe(0)
    expect(dust.points.visible).toBe(false)

    dust.dispose()
  })

  it('never exceeds maxParticles regardless of burst size', () => {
    const dust = new Dust({ ...DUST_CONFIG, perColumn: 5, maxParticles: 24 })
    const many: [number, number, number][] = Array.from({ length: 50 }, (_, i) => [i * 0.1, 0, 0])

    dust.burst(many, 0)
    expect(dust.liveCount).toBe(24)

    dust.burst(many, 0.1)
    expect(dust.liveCount).toBe(24)

    expect(dust.update(0.2)).toBe(true)
    expect(dust.liveCount).toBeLessThanOrEqual(24)

    dust.dispose()
  })
})
