import { describe, expect, it } from 'vitest'
import { bulkPatches, categoryOf, diff, movedItem, matches, money, parseMoney, roundTo, stampsFor, tagOf, webPending, type PriceItem } from '../src/data/prices'

const item = (over: Partial<PriceItem> = {}): PriceItem => ({ id: 'a1', name: 'Asus Prime B850M-K', in: 5500, alone: 5700, warranty: 3, company: 'Asus Prime', specs: { socket: 'AM5', memory: 'DDR5' }, ...over })

describe('prices', () => {
  it('reads what people type', () => {
    expect(parseMoney('5,500')).toBe(5500)
    expect(parseMoney(' 7450 ')).toBe(7450)
    expect(parseMoney('٥٥٠٠')).toBe(5500)
    expect(parseMoney('')).toBeNull()
    expect(parseMoney('abc')).toBeUndefined()
    expect(money(5500)).toBe('5,500')
    expect(money(null)).toBe('—')
  })
  it('finds products by any words, in any order', () => {
    expect(matches(item(), 'b850 asus')).toBe(true)
    expect(matches(item(), 'am5')).toBe(true)
    expect(matches(item(), 'b650')).toBe(false)
    expect(matches(item(), '')).toBe(true)
  })
  it('lists only what changed', () => {
    expect(diff(item(), { alone: 5700, in: 5600 })).toEqual([{ f: 'in', from: '5,500', to: '5,600' }])
    expect(diff(item(), { specs: { socket: 'AM5', memory: 'DDR4' } })).toEqual([{ f: 'specs.memory', from: 'DDR5', to: 'DDR4' }])
    expect(diff(null, { name: 'New' })).toEqual([{ f: 'name', from: '', to: 'New' }])
  })
  it('changes a whole category by a percent, rounded', () => {
    expect(roundTo(5665, 50)).toBe(5650)
    const out = bulkPatches([item(), item({ id: 'a2', in: null, alone: 1000 })], 3, 'both', 50)
    expect(out.map((x) => x.patch)).toEqual([{ in: 5650, alone: 5850 }, { alone: 1050 }])
    expect(bulkPatches([item()], 0.1, 'both', 100)).toEqual([])
  })
  it('keeps the sheet order and puts new products last', () => {
    const c = categoryOf('mb', { name: 'Motherboard', order: 2, items: { z: { name: 'New one', at: 5 }, b: { name: 'Second', n: 2 }, a: { name: 'First', n: 1, in: 10, alone: 'x' } } })
    expect(c.items.map((i) => i.name)).toEqual(['First', 'Second', 'New one'])
    expect(c.items[0].alone).toBeNull()
  })
})

describe('stock', () => {
  it('logs in and out of stock in words', () => {
    const item = { id: 'a', name: 'X', in: 1, alone: 1, warranty: null, company: '' }
    expect(diff(item, { out: true })).toEqual([{ f: 'out', from: 'In stock', to: 'Out of stock' }])
    expect(diff({ ...item, out: true }, { out: undefined })).toEqual([{ f: 'out', from: 'Out of stock', to: 'In stock' }])
    expect(diff(item, { out: undefined })).toEqual([])
  })
})

describe('webPending', () => {
  const linked = (x: Partial<PriceItem>, web: Record<string, unknown>) => ({ name: 'X', ...x, web: { id: 1, ok: true, stock: 'instock', ...web } }) as unknown as PriceItem
  it('treats a sale price not below the price as no sale', () => {
    expect(webPending(linked({ online: 9400, onlineSale: 9400 }, { price: 9400, sale: null }))).toEqual([])
    expect(webPending(linked({ onlineSale: 2200 }, { price: 2200, sale: null }))).toEqual([])
  })
  it('still sends a real sale', () => {
    expect(webPending(linked({ online: 8900, onlineSale: 7999 }, { price: 8900, sale: null }))).toEqual(['sale'])
  })
  it('moves a product to another category with everything it has, the change on top', () => {
    const moved = movedItem(item({ at: 5, byName: 'Ali', out: true, hidden: undefined }), { warranty: 2, out: undefined })
    expect(moved).toEqual({ name: 'Asus Prime B850M-K', in: 5500, alone: 5700, warranty: 2, company: 'Asus Prime', specs: { socket: 'AM5', memory: 'DDR5' } })
  })
  it('keeps the first name of a category made in the app', () => {
    expect(categoryOf('c1', { name: 'Chairs 2', tab: 'Chairs', order: 3, items: {} }).tab).toBe('Chairs')
    expect(categoryOf('cpu', { name: 'CPU', order: 1, items: {} }).tab).toBeUndefined()
  })
})

describe('New arrival and Back in stock tags', () => {
  const now = Date.UTC(2026, 11, 4, 12)
  const day = 86400_000
  it('shows each for 3 days, and never on an out-of-stock product or a build', () => {
    expect(tagOf({ newAt: now - 2 * day }, now)).toBe('new')
    expect(tagOf({ newAt: now - 3 * day - 1 }, now)).toBe('')
    expect(tagOf({ backAt: now - day, newAt: now - day }, now)).toBe('back')
    expect(tagOf({ backAt: now - day, out: true }, now)).toBe('')
    expect(tagOf({ newAt: now, kind: 'build' }, now)).toBe('')
    expect(tagOf({}, now)).toBe('')
  })
  it('stamps a new product and one that comes back in stock', () => {
    const item = { id: 'p', name: 'X', in: 1, alone: 1, warranty: 1, company: '' }
    expect(stampsFor(null, { name: 'X' }, now)).toEqual({ newAt: now })
    expect(stampsFor(null, { name: 'B', kind: 'bundle' }, now)).toEqual({})
    expect(stampsFor({ ...item, out: true }, { out: undefined }, now)).toEqual({ backAt: now })
    expect(stampsFor({ ...item, out: true }, { alone: 5 }, now)).toEqual({})
    expect(stampsFor(item, { out: true }, now)).toEqual({})
  })
  it('keeps the marks out of the history lines', () => {
    expect(diff({ id: 'p', name: 'X', in: 1, alone: 1, warranty: 1, company: '' }, { out: undefined, backAt: now } as never)).toEqual([])
  })
})
