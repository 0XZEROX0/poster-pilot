import { describe, expect, it } from 'vitest'
import { byGroup, categoryMove, categoryOf, groupKey, type PriceCategory, type PriceItem } from '../src/data/prices'
import { BUILT_IN, PERM_GROUPS, asRole } from '../src/data/team'

const P = (id: string, name: string, group?: string): PriceItem => ({ id, name, in: 1, alone: 1, warranty: 1, company: 'X', ...(group ? { group } : {}) })

describe('cooler groups', () => {
  it('treats spellings of one group as the same', () => {
    expect(groupKey('AIR')).toBe('air')
    expect(groupKey(' Air  Cooler ')).toBe('air')
    expect(groupKey('air coolers')).toBe('air')
    expect(groupKey('Liquid')).toBe('liquid')
    expect(groupKey('LIQUID COOLING')).toBe('liquid')
    expect(groupKey('AIO')).toBe('liquid')
    expect(groupKey(undefined)).toBe('')
  })
  it('puts each group together, once, in the order groups first appear', () => {
    const out = byGroup([P('1', 'Assassin', 'AIR'), P('2', 'Liquid 360', 'Liquid'), P('3', 'Peerless', 'Air cooler'), P('4', 'AIO 240', 'LIQUID'), P('5', 'Tower 2', 'AIR')])
    expect(out.map((i) => i.id)).toEqual(['1', '3', '5', '2', '4'])
    expect(out.map((i) => i.groupShown)).toEqual(['AIR', 'AIR', 'AIR', 'Liquid', 'Liquid'])
  })
  it('places coolers with no group by their name, and unknown ones first', () => {
    const out = byGroup([P('1', 'Assassin X 120', 'AIR'), P('2', 'Frozen 360', 'Liquid'), P('3', 'Darkflash DX360 ARGB'), P('4', 'Single tower 4 heat pipes'), P('5', 'Thermal paste')])
    expect(out.map((i) => i.id)).toEqual(['5', '1', '4', '2', '3'])
    expect(out.find((i) => i.id === '5')?.groupShown).toBeUndefined()
  })
  it('leaves lists without groups alone', () => {
    const items = [P('1', 'a'), P('2', 'b')]
    expect(byGroup(items)).toBe(items)
  })
  it('categoryOf keeps the saved data untouched, only the order changes', () => {
    const c = categoryOf('cooler', { name: 'Cooler', order: 8, items: { a: { name: 'A', group: 'AIR', n: 1 }, b: { name: 'B', group: 'Liquid', n: 2 }, c: { name: 'C', group: 'Air', n: 3 } } })
    expect(c.items.map((i) => i.id)).toEqual(['a', 'c', 'b'])
    expect(c.items[1].group).toBe('Air')
    expect(c.items[1].groupShown).toBe('AIR')
  })
})

describe('category order', () => {
  const cats: PriceCategory[] = [
    { id: 'cpu', name: 'CPU', order: 1, items: [] },
    { id: 'mb', name: 'MB', order: 2, items: [] },
    { id: 'x', name: 'Chairs', order: 99, items: [] },
    { id: 'y', name: 'Desks', order: 99, items: [] },
  ]
  it('moves and numbers everything again', () => {
    const plan = categoryMove(cats, 'mb', 0)!
    expect(plan.orders).toEqual([['mb', 1], ['cpu', 2], ['x', 3], ['y', 4]])
    expect(plan.change).toEqual({ f: 'order', from: '2', to: '1' })
  })
  it('writes only what changed', () => {
    const plan = categoryMove(cats.map((c, i) => ({ ...c, order: i + 1 })), 'x', 3)!
    expect(plan.orders).toEqual([['y', 3], ['x', 4]])
  })
  it('cannot move past the ends', () => {
    expect(categoryMove(cats, 'cpu', -1)).toBeNull()
    expect(categoryMove(cats, 'y', 4)).toBeNull()
    expect(categoryMove(cats, 'cpu', 0)).toBeNull()
    expect(categoryMove(cats, 'nope', 1)).toBeNull()
  })
  it('drags a category several places at once', () => {
    const plan = categoryMove(cats, 'y', 0)!
    expect(plan.orders).toEqual([['y', 1], ['cpu', 2], ['mb', 3], ['x', 4]])
    expect(plan.change).toEqual({ f: 'order', from: '4', to: '1' })
  })
  it('has its own permission, for admins, not plain members, and old roles that manage categories', () => {
    expect(PERM_GROUPS.find((g) => g.id === 'prices')?.perms).toContain('prices.order')
    expect(BUILT_IN.find((r) => r.id === 'member')?.perms).not.toContain('prices.order')
    expect(BUILT_IN.find((r) => r.id === 'admin')?.perms).toContain('prices.order')
    expect(asRole('r', { perms: ['prices.categories'], v: 22 })?.perms).toContain('prices.order')
    expect(asRole('r', { perms: ['prices.edit'], v: 22 })?.perms).not.toContain('prices.order')
    expect(asRole('r', { perms: ['prices.categories'], v: 23 })?.perms).not.toContain('prices.order')
  })
})
