import { describe, expect, it } from 'vitest'
import { autoHero, postBuildOf, posterParts } from '../src/data/bundles'
import { BUILT_IN, PERM_GROUPS } from '../src/data/team'

const part = (slot: string, name: string, qty = 1) => ({ slot, cat: '', pid: '', name, qty, in: 100, alone: 100, warranty: null })

describe('PC builds sent to Designer', () => {
  it('takes the parts in the Builder order, with clean names', () => {
    const b = postBuildOf({ parts: [part('case', 'Case  X'), part('cpu', 'Ryzen 5'), part('ram', 'RAM 8GB', 2), part('mb', 'B550'), part('extra', '  ')] })
    expect(b.parts).toEqual([{ slot: 'mb', name: 'B550', qty: 1 }, { slot: 'cpu', name: 'Ryzen 5', qty: 1 }, { slot: 'ram', name: 'RAM 8GB', qty: 2 }, { slot: 'case', name: 'Case X', qty: 1 }])
    expect(b.hero).toBe('')
  })
  it('puts the case in the middle, else the motherboard, else the graphics card', () => {
    expect(autoHero([{ slot: 'gpu', name: 'g', qty: 1 }, { slot: 'case', name: 'c', qty: 1 }])).toBe('case')
    expect(autoHero([{ slot: 'gpu', name: 'g', qty: 1 }, { slot: 'mb', name: 'm', qty: 1 }])).toBe('mb')
    expect(autoHero([{ slot: 'gpu', name: 'g', qty: 1 }])).toBe('gpu')
    expect(autoHero([{ slot: 'cpu', name: 'c', qty: 1 }])).toBe('')
  })
  it('has its own permission in the Shop group, which members get', () => {
    expect(PERM_GROUPS.find((g) => g.title === 'Shop')?.perms).toContain('prices.builds.send')
    expect(BUILT_IN.find((r) => r.id === 'member')?.perms).toContain('prices.builds.send')
  })
  it('lists the parts with a photo in the poster builder order, the first of each kind', () => {
    const parts = [{ slot: 'cpu', name: 'Ryzen', qty: 1 }, { slot: 'ram', name: 'RAM A', qty: 1 }, { slot: 'ram', name: 'RAM B', qty: 1 }, { slot: 'case', name: 'Case', qty: 1 }, { slot: 'monitor', name: 'Screen', qty: 1 }]
    expect(posterParts({ parts, hero: '' }).map((p) => p.name)).toEqual(['Case', 'Ryzen', 'RAM A'])
    expect(posterParts({ parts: [parts[0]], hero: '' })).toEqual([])
  })
  it('gives Choose photos of PC build parts its own tick box, which members get', () => {
    expect(PERM_GROUPS.find((g) => g.title === 'Posters')?.perms).toContain('builds.photos')
    expect(BUILT_IN.find((r) => r.id === 'member')?.perms).toContain('builds.photos')
  })
  it('gives See posters being built its own tick box, which members get', () => {
    expect(PERM_GROUPS.find((g) => g.title === 'Posters')?.perms).toContain('designs.building')
    expect(BUILT_IN.find((r) => r.id === 'member')?.perms).toContain('designs.building')
  })
})
