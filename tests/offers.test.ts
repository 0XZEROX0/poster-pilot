import { describe, expect, it } from 'vitest'
import { cheapestHit, giftLine, offerCalc, verdictOf } from '../src/data/offers'
import type { PriceCategory, PriceItem } from '../src/data/prices'

const hit = (shop: string, price: number, inStock: boolean | null = true) => ({ shop, price, inStock, title: '', url: 'https://x' })
const item = (name: string, alone: number, hits: ReturnType<typeof hit>[] = []): PriceItem =>
  ({ id: name, name, in: alone, alone, warranty: null, company: '', mkt: { at: 1, name, ours: alone, hits, shops: [] } }) as PriceItem
const cats: PriceCategory[] = [{ id: 'cpu', name: 'CPU', order: 0, items: [
  item('Ryzen 5 7600', 9000, [hit('A', 9200), hit('B', 8800, false), hit('C', 8900)]),
  item('B650M', 7000, [hit('A', 7100)]),
  item('Pad', 300),
] }]

describe('offer calculation', () => {
  it('takes the cheapest in-stock competitor price', () => {
    expect(cheapestHit(cats[0].items[0])?.price).toBe(8900)
    expect(cheapestHit(cats[0].items[2])).toBeNull()
  })
  it('adds up list and competitor prices', () => {
    const c = offerCalc([{ name: 'Ryzen 5 7600', price: '9,000' }, { name: 'B650M ', price: '' }], cats)
    expect(c.total).toBe(16000)
    expect(c.market).toBe(16000)
    expect(c.found).toBe(2)
  })
  it('has no competitor total while an item is not found', () => {
    const c = offerCalc([{ name: 'Ryzen 5 7600', price: '9000' }, { name: 'Pad', price: '300' }], cats)
    expect(c.total).toBe(9300)
    expect(c.market).toBeNull()
    expect(c.found).toBe(1)
  })
  it('compares the offer price', () => {
    expect(verdictOf(15000, { total: 16000, market: 16000 })).toMatchObject({ saving: 1000, savingPct: 6.3, vsMarket: -1000, tone: 'good' })
    expect(verdictOf(16400, { total: 16000, market: 16000 }).tone).toBe('close')
    expect(verdictOf(17000, { total: 16000, market: 16000 }).tone).toBe('high')
    expect(verdictOf(15000, { total: 16000, market: null }).tone).toBe('unknown')
  })
  it('writes the gift line', () => {
    expect(giftLine(1000)).toBe('Free with any order above 1,000 EGP')
  })
})
