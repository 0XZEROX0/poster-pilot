import { describe, expect, it } from 'vitest'
import { BUILD_OFFER_MAX, cheapestHit, giftLine, offerBuildOf, offerCalc, offerCost, offerLinesOf, verdictOf } from '../src/data/offers'
import { isCurrentOffer, isFinishedOffer, offerPosterDone } from '../src/data/logic'
import { demoPosts } from '../src/data/demo'
import { describe as historyOf } from '../src/data/history'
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

describe('full PC build offers', () => {
  const pc: PriceCategory[] = [
    { id: 'cpu', name: 'CPU', order: 0, items: [item('Ryzen 5 7600', 9000)] },
    { id: 'case', name: 'Case', order: 1, items: [item('Osiris II', 3000)] },
  ]
  it('turns the products into a PC build with parts by category, more than 3 allowed', () => {
    const names = ['Ryzen 5 7600', 'Osiris II', 'Unknown fan', 'A', 'B']
    const b = offerBuildOf(names.map((name) => ({ name })), pc, 'case')
    expect(b.parts).toHaveLength(5)
    expect(b.parts.slice(0, 3).map((p) => p.slot)).toEqual(['cpu', 'case', 'extra'])
    expect(b.hero).toBe('case')
    expect(offerBuildOf(Array.from({ length: 30 }, (_, i) => ({ name: `x${i}` })), pc).parts).toHaveLength(BUILD_OFFER_MAX)
  })
  it('adds up the cost, and has no total while a cost is missing', () => {
    expect(offerCost([{ name: 'Ryzen 5 7600' }, { name: 'Osiris II' }], pc, { 'cpu/Ryzen 5 7600': 8000, 'case/Osiris II': 2500 })).toEqual({ lines: [8000, 2500], total: 10500 })
    expect(offerCost([{ name: 'Ryzen 5 7600' }, { name: 'Nope' }], pc, { 'cpu/Ryzen 5 7600': 8000 })).toEqual({ lines: [8000, null], total: null })
  })
})

describe('offerLinesOf', () => {
  const item = (name: string) => ({ category: 'x', name, manualPhoto: '', nextPhoto: false })
  it('lists every part of a PC build, not only the first products', () => {
    const parts = ['Case', 'Board', 'CPU', 'RAM', 'SSD'].map((name, i) => ({ slot: `s${i}`, name, qty: name === 'RAM' ? 2 : 1 }))
    const lines = offerLinesOf({ items: [item('Case'), item('Board'), item('CPU')], build: { parts, hero: '' } })
    expect(lines.map((l) => l.name)).toEqual(['Case', 'Board', 'CPU', 'RAM', 'SSD'])
    expect(lines[3].qty).toBe(2)
  })
  it('lists the products when there is no build', () => {
    expect(offerLinesOf({ items: [item('A'), item(' '), item('B')] })).toEqual([{ name: 'A', qty: 1 }, { name: 'B', qty: 1 }])
  })
})

describe('current offers', () => {
  const base = { ...demoPosts()[0], offer: 'Approved' as const, offerType: 'hardware' as const, feedback: '' as const, posterUrl: 'x', photoStatus: 'OK' }
  it('keeps an accepted offer listed at every stage until it is finished', () => {
    for (const p of [base, { ...base, feedback: 'Done' as const }, { ...base, feedback: 'ignore' as const }, { ...base, fbStatus: 'Published' }]) {
      expect(isCurrentOffer(p)).toBe(true)
      expect(isCurrentOffer({ ...p, offerEnded: 5 })).toBe(false)
      expect(isFinishedOffer({ ...p, offerEnded: 5 })).toBe(true)
      expect(isCurrentOffer({ ...p, offerEnded: 0 })).toBe(true)
    }
  })
  it('leaves out offers still waiting or sent back, and plain posters sent from Prices', () => {
    expect(isCurrentOffer({ ...base, offer: '' })).toBe(false)
    expect(isCurrentOffer({ ...base, offer: 'Rejected' })).toBe(false)
    expect(isCurrentOffer({ ...base, offerType: undefined })).toBe(false)
  })
  it('shows the poster once its design is approved', () => {
    expect(offerPosterDone(base)).toBe(false)
    expect(offerPosterDone({ ...base, feedback: 'Done' })).toBe(true)
    expect(offerPosterDone({ ...base, feedback: 'Done', posterUrl: '' })).toBe(false)
    expect(offerPosterDone({ ...base, fbStatus: 'Published' })).toBe(true)
  })
  it('writes finishing and putting back in the history', () => {
    expect(historyOf(base, { offerEnded: 5, offerEndedBy: 'A' })?.act).toBe('offer.finished')
    expect(historyOf(base, { offerEnded: 0, offerEndedBy: '' })?.act).toBe('offer.running')
  })
})
