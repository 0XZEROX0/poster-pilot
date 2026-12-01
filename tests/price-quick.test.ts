import { describe, expect, it } from 'vitest'
import { quickText } from '../src/data/bundles'
import { BUILT_IN, PERM_GROUPS } from '../src/data/team'
import type { PriceItem } from '../src/data/prices'

const part = (name: string, qty = 1) => ({ slot: 'extra', cat: '', pid: '', name, qty, in: 100, alone: 100, warranty: null })

describe('Quick view of builds and bundles', () => {
  it('copies the name, every part and the price', () => {
    const item = { id: 'b1', name: 'Gaming bundle', in: 900, alone: 1000, kind: 'bundle', parts: [part('Mouse'), part('Pad', 2)] } as unknown as PriceItem
    expect(quickText(item, false, (n) => `Price: ${n}`).split('\n')).toEqual(['Gaming bundle', '- Mouse', '- 2 x Pad', 'Price: 1000'])
  })
  it('is a tick box in the Shop group that members get', () => {
    expect(PERM_GROUPS.find((g) => g.title === 'Shop')?.perms).toContain('prices.quick')
    expect(BUILT_IN.find((r) => r.id === 'member')?.perms).toContain('prices.quick')
  })
})

it('uses the website price when it is shown', () => {
  const item = { id: 'b2', name: 'PC', in: 900, alone: 1000, onlineSale: 950, kind: 'build', parts: [] } as unknown as PriceItem
  expect(quickText(item, true, String).split('\n')).toEqual(['PC', '950'])
})

describe('Bundles in Designer and parts out of stock', () => {
  it('finds the parts that are out of stock today', async () => {
    const { partsOut } = await import('../src/data/bundles')
    const cats = [{ id: 'cpu', name: 'CPU', order: 1, items: [{ id: 'a', name: 'A', in: 1, alone: 1, out: true }, { id: 'b', name: 'B', in: 1, alone: 1 }] }] as never
    const parts = [{ ...part('A'), cat: 'cpu', pid: 'a' }, { ...part('B'), cat: 'cpu', pid: 'b' }, { ...part('Gone'), cat: 'cpu', pid: 'x' }]
    expect(partsOut(parts, cats)).toEqual([0])
    expect(partsOut(undefined, cats)).toEqual([])
  })
  it('gives Send bundles to Designer to members and the Shop group', () => {
    expect(PERM_GROUPS.find((g) => g.title === 'Shop')?.perms).toContain('prices.bundles.send')
    expect(BUILT_IN.find((r) => r.id === 'member')?.perms).toContain('prices.bundles.send')
  })
})
