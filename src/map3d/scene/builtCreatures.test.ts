import { describe, expect, it } from 'vitest'
import { artUrl, type ArtKind } from '../../art'
import map3dData from '../../data/map-3d.json'
import { wardenAsCreature } from './creatureBody'
import { parseBuiltCreatures, pickBuiltCreature, type BuiltCreatureConfig } from './tokens'
import { buildWarden, WARDEN } from './warden'
import { WARDSTONE_BUILDERS } from './wardstones'

const knownBuilder = (name: string) => name === 'warden' || name === 'hexling'
const fakeUrl = (artKey: string) => (artKey.startsWith('nope:') ? null : `/art/${artKey}.webp`)

describe('parseBuiltCreatures', () => {
  it('keeps a valid entry with topViewBody false and playScale 1 by default', () => {
    const map = parseBuiltCreatures(
      { 'bosses:thing': { builder: 'warden', enabled: true, minQuality: 'medium' } },
      knownBuilder,
      fakeUrl,
    )
    expect([...map.keys()]).toEqual(['/art/bosses:thing.webp'])
    expect(map.get('/art/bosses:thing.webp')).toEqual({
      builder: 'warden',
      minQuality: 'medium',
      bossId: 'thing',
      playScale: 1,
      topViewBody: false,
    })
  })

  it('reads playScale and topViewBody, and gives non-boss art no bossId', () => {
    const map = parseBuiltCreatures(
      { 'enemies:imp': { builder: 'hexling', enabled: true, minQuality: 'low', playScale: 1.4, topViewBody: true } },
      knownBuilder,
      fakeUrl,
    )
    expect(map.get('/art/enemies:imp.webp')).toMatchObject({
      builder: 'hexling',
      bossId: null,
      playScale: 1.4,
      topViewBody: true,
    })
  })

  it('skips _note, disabled entries, unknown builders and missing art', () => {
    const map = parseBuiltCreatures(
      {
        _note: 'just a note',
        'bosses:off': { builder: 'warden', enabled: false, minQuality: 'low' },
        'bosses:unset': { builder: 'warden', minQuality: 'low' },
        'bosses:odd': { builder: 'mystery', enabled: true, minQuality: 'low' },
        'nope:gone': { builder: 'warden', enabled: true, minQuality: 'low' },
        'bosses:ok': { builder: 'warden', enabled: true, minQuality: 'low' },
      },
      knownBuilder,
      fakeUrl,
    )
    expect([...map.keys()]).toEqual(['/art/bosses:ok.webp'])
  })

  it('still yields the Warden entry from the production builtCreatures data', () => {
    const map = parseBuiltCreatures(
      map3dData.builtCreatures,
      (name) => name === 'warden' || typeof (WARDSTONE_BUILDERS as Record<string, unknown>)[name] === 'function',
      (artKey) => {
        const sep = artKey.indexOf(':')
        return sep <= 0 ? null : artUrl(artKey.slice(0, sep) as ArtKind, artKey.slice(sep + 1))
      },
    )
    const wardenUrl = artUrl('bosses', 'tessellated-warden')
    expect(wardenUrl).toBeTruthy()
    const cfg = map.get(wardenUrl as string)
    expect(cfg?.builder).toBe('warden')
    expect(cfg?.bossId).toBe('tessellated-warden')
    expect(cfg?.topViewBody).toBe(false)
  })
})

describe('pickBuiltCreature', () => {
  const cfg: BuiltCreatureConfig = {
    builder: 'warden',
    minQuality: 'medium',
    bossId: null,
    playScale: 1,
    topViewBody: false,
  }

  it('returns null with no config', () => {
    expect(pickBuiltCreature(null, 'high', false, false)).toBeNull()
    expect(pickBuiltCreature(undefined, 'high', false, false)).toBeNull()
  })

  it('returns null below minQuality and the config at or above it', () => {
    expect(pickBuiltCreature(cfg, 'low', false, false)).toBeNull()
    expect(pickBuiltCreature(cfg, 'medium', false, false)).toBe(cfg)
    expect(pickBuiltCreature(cfg, 'high', false, false)).toBe(cfg)
  })

  it('returns null in top view unless topViewBody is set', () => {
    expect(pickBuiltCreature(cfg, 'high', true, false)).toBeNull()
    const topOk = { ...cfg, topViewBody: true }
    expect(pickBuiltCreature(topOk, 'high', true, false)).toBe(topOk)
  })

  it('returns null when bodies are suppressed', () => {
    expect(pickBuiltCreature(cfg, 'high', false, true)).toBeNull()
  })
})

describe('wardenAsCreature', () => {
  it('reports the Warden height and accepts Bloodied on and off', () => {
    const warden = buildWarden(1)
    const body = wardenAsCreature(warden)
    expect(body.height).toBe(WARDEN.height)
    expect(body.group).toBe(warden.group)
    expect(() => body.setBloodied(true)).not.toThrow()
    expect(() => body.setBloodied(false)).not.toThrow()
    expect(typeof body.update(0, true)).toBe('boolean')
    body.dispose()
  })
})
