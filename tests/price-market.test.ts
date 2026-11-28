import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { categoryOf, type PriceItem } from '../src/data/prices'
import { isCheaperElsewhere, mktOf, webPrice } from '../src/data/priceMarket'

const hit = (shop: string, price: number, inStock: boolean | null = true) => ({ shop, price, inStock, title: shop, url: '' })
const item = (over: Partial<PriceItem> = {}): PriceItem => ({
  id: 'p1', name: 'Intel Core i5-14400F Tray', in: 7600, alone: 7800, warranty: 1, company: 'Intel', online: 8200,
  mkt: { at: 1000, name: 'Intel Core i5-14400F Tray', ours: 8200, hits: [hit('Elbadr', 7500), hit('Puzzle', 7000, false), hit('Sigma', 8300)], shops: ['Elbadr', 'Puzzle', 'Sigma'] },
  ...over,
})

describe('competitor prices on the price list', () => {
  it('uses the price a customer pays on the website', () => {
    expect(webPrice({ online: 8200 })).toBe(8200)
    expect(webPrice({ online: 8200, onlineSale: 7999 })).toBe(7999)
    // A "sale" that is not below the price is no sale.
    expect(webPrice({ online: 8200, onlineSale: 8500 })).toBe(8200)
    expect(webPrice({ web: { id: 1, name: '', ok: true, price: 9000, sale: 8800 } })).toBe(8800)
    expect(webPrice({ web: { id: 1, name: '', ok: false, price: 9000 } })).toBeNull()
    expect(webPrice({})).toBeNull()
  })
  it('turns red only for in-stock shops below the website price', () => {
    const v = mktOf(item())
    expect(v.state).toBe('done')
    if (v.state !== 'done') return
    expect(v.cheaper.map((h) => h.shop)).toEqual(['Elbadr'])
    expect(isCheaperElsewhere(item())).toBe(true)
    // A new website price at or below the cheapest shop clears it at once, before the next check.
    expect(isCheaperElsewhere(item({ online: 7500 }))).toBe(false)
    expect(isCheaperElsewhere(item({ online: 8200, onlineSale: 7400 }))).toBe(false)
  })
  it('Ignore hides it until a shop goes lower than the ignored price', () => {
    const ign = { price: 7500, at: 2000, byName: 'Static' }
    expect(isCheaperElsewhere(item({ mktIgnore: ign }))).toBe(false)
    const lower = item({ mktIgnore: ign })
    lower.mkt = { ...lower.mkt!, hits: [hit('Elbadr', 7400)] }
    expect(isCheaperElsewhere(lower)).toBe(true)
  })
  it('shows checking after Check again, and nothing for an old name', () => {
    expect(mktOf(item({ mktAsk: 5000 })).state).toBe('checking')
    expect(mktOf(item({ name: 'Intel Core i5-14400F Box' })).state).toBe('none')
    expect(mktOf(item({ mkt: undefined })).state).toBe('none')
  })
  it('reads what the engine saved', () => {
    const c = categoryOf('cpu', { name: 'CPU', items: { p1: { name: 'X', in: 1, alone: 2, mkt: { at: 5, name: 'X', ours: 10, hits: [{ shop: 'A', price: 9, inStock: true, title: 't', url: 'u' }, { bad: 1 }], shops: ['A'] }, mktAsk: 3, mktIgnore: { price: 9, at: 4, byName: 'S' } } } })
    const it0 = c.items[0]
    expect(it0.mkt?.hits).toHaveLength(1)
    expect(it0.mktAsk).toBe(3)
    expect(it0.mktIgnore?.price).toBe(9)
  })
  it('the engine picks the same website price and the right products', () => {
    const code = readFileSync(new URL('../n8n/pricecheck/plan.js', import.meta.url), 'utf8')
    const f = (v: unknown): unknown => typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v } : { mapValue: { fields: Object.fromEntries(Object.entries(v as object).map(([k, x]) => [k, f(x)])) } }
    const items = {
      a: { name: 'Sale', online: 8200, onlineSale: 7999 },
      b: { name: 'Linked', web: { ok: true, price: 9000, sale: 8800 } },
      c: { name: 'No web price', alone: 5000 },
      d: { name: 'Hidden', online: 100, hidden: true },
      e: { name: 'Asked', mktAsk: 50, mkt: { at: 10, name: 'Asked' } },
      g: { name: 'Fresh', online: 100, mkt: { at: Date.now(), name: 'Fresh' } },
    }
    const run = (fromApp: boolean, shopDoc: unknown = { error: 'not found' }) => new Function('$', '$input', code)(
      (n: string) => (n === 'Settings' ? { first: () => ({ json: { limit: 0 } }) } : n === 'Read shop list' ? { first: () => ({ json: shopDoc }) } : { isExecuted: fromApp }),
      { first: () => ({ json: { documents: [{ name: 'x/prices/cpu', fields: { order: f(1), items: f(items) } }, { name: 'x/prices/_meta', fields: {} }] } }) },
    ) as { json: { pid: string; ours: number | null; test?: boolean; shop?: string; samples?: string[] } }[]
    expect(run(false).map((r) => [r.json.pid, r.json.ours])).toEqual([['e', null], ['a', 7999], ['b', 8800]])
    expect(run(true).map((r) => r.json.pid)).toEqual(['e'])
    // A shop added or tested in the app comes first, with products to look up there.
    const shops = { name: 'x/catalog/shops', fields: { shops: f({ twob: { name: '2B', url: 'https://2b.com.eg', testAsk: 20 }, sigma: { name: 'Sigma', testAsk: 5, test: { at: 9 } } }) } }
    const withTest = run(true, shops)
    expect(withTest.map((r) => r.json.shop ?? r.json.pid)).toEqual(['twob', 'e'])
    expect(withTest[0].json.samples).toEqual(['Sale'])
  })
})

describe('competitor matching rules (n8n/pricecheck/match.js)', () => {
  const src = readFileSync(new URL('../n8n/pricecheck/match.js', import.meta.url), 'utf8')
  const judge = new Function('sd', src + '\nreturn judge')({}) as (ours: string, title: string) => { ok: boolean; similar?: boolean; why: string }
  const same = (ours: string, title: string) => { const j = judge(ours, title); return j.ok && !j.similar }
  it('never matches a Wi-Fi board with the same board without Wi-Fi', () => {
    expect(same('GIGABYTE B760M AORUS ELITE WIFI6E GEN5', 'GIGABYTE B760M AORUS ELITE GEN5 DDR5 Motherboard')).toBe(false)
    expect(same('GIGABYTE B850 EAGLE WIFI7 ICE', 'Gigabyte B850 EAGLE ICE AM5 Motherboard')).toBe(false)
    expect(same('GIGABYTE B650M DS3H', 'GIGABYTE B650M DS3H AX AM5 Motherboard')).toBe(false)
    expect(same('GIGABYTE B760M AORUS ELITE GEN5', 'GIGABYTE B760M AORUS ELITE WIFI6E GEN5')).toBe(false)
  })
  it('still matches the same Wi-Fi board', () => {
    expect(same('GIGABYTE B760M AORUS ELITE WIFI6E GEN5', 'Gigabyte B760M AORUS ELITE WIFI 6E GEN5 DDR5 LGA 1700')).toBe(true)
    expect(same('GIGABYTE B850 EAGLE WIFI7 ICE', 'GIGABYTE AMD B850 EAGLE WIFI7 ICE AM5 Motherboard')).toBe(true)
  })
})

describe('competitor matching rules (n8n/pricecheck/match.js)', () => {
  const src = readFileSync(new URL('../n8n/pricecheck/match.js', import.meta.url), 'utf8')
  const judge = new Function('sd', src + '\nreturn judge')({}) as (ours: string, title: string) => { ok: boolean; similar?: boolean; why: string }
  const same = (ours: string, title: string) => { const j = judge(ours, title); return j.ok && !j.similar }
  it('never matches a Wi-Fi board with the same board without Wi-Fi', () => {
    expect(same('GIGABYTE B760M AORUS ELITE WIFI6E GEN5', 'GIGABYTE B760M AORUS ELITE GEN5 DDR5 Motherboard')).toBe(false)
    expect(same('GIGABYTE B850 EAGLE WIFI7 ICE', 'Gigabyte B850 EAGLE ICE AM5 Motherboard')).toBe(false)
    expect(same('GIGABYTE B650M DS3H', 'GIGABYTE B650M DS3H AX AM5 Motherboard')).toBe(false)
    expect(same('GIGABYTE B760M AORUS ELITE GEN5', 'GIGABYTE B760M AORUS ELITE WIFI6E GEN5')).toBe(false)
  })
  it('still matches the same Wi-Fi board', () => {
    expect(same('GIGABYTE B760M AORUS ELITE WIFI6E GEN5', 'Gigabyte B760M AORUS ELITE WIFI 6E GEN5 DDR5 LGA 1700')).toBe(true)
    expect(same('GIGABYTE B850 EAGLE WIFI7 ICE', 'GIGABYTE AMD B850 EAGLE WIFI7 ICE AM5 Motherboard')).toBe(true)
  })
})
