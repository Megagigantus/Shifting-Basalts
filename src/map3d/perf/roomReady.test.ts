import { describe, expect, it } from 'vitest'
import { RoomReadyTimer } from './roomReady'

describe('RoomReadyTimer', () => {
  it('is null until finish, then reports elapsed time once', () => {
    const t = new RoomReadyTimer()
    t.begin(100)
    expect(t.ms()).toBeNull()
    expect(t.finish(350)).toBe(250)
    expect(t.ms()).toBe(250)
    expect(t.finish(900)).toBeNull()
    expect(t.ms()).toBe(250)
  })

  it('ignores finish before any start', () => {
    const t = new RoomReadyTimer()
    expect(t.finish(500)).toBeNull()
    expect(t.ms()).toBeNull()
  })

  it('keeps the armed start for the first room only', () => {
    const t = new RoomReadyTimer()
    t.arm(1000)
    t.begin(1400)
    expect(t.finish(2000)).toBe(1000)

    t.begin(5000)
    expect(t.ms()).toBeNull()
    expect(t.finish(5300)).toBe(300)
  })

  it('restarts the measurement when a new room begins before the old one finished', () => {
    const t = new RoomReadyTimer()
    t.begin(0)
    t.begin(400)
    expect(t.finish(650)).toBe(250)
  })

  it('never reports a negative time', () => {
    const t = new RoomReadyTimer()
    t.begin(500)
    expect(t.finish(400)).toBe(0)
  })
})
