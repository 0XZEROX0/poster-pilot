import { describe, expect, it } from 'vitest'
import { emptyLine, type Line } from '../src/data/builder'
import { bundleTotals, extraFor, isBuildCategory, kindCategory, linesOf, partCats, partsDrift, partsOf, slotForCat, startLines, suggestName } from '../src/data/bundles'
import { categoryOf, diff, type PriceCategory, type PriceItem } from '../src/data/prices'

const L = (over: Partial<Line>): Line => ({ ...emptyLine('extra'), name: 'x', ...over })
const item = (id: string, alone: number, inb = alone, over: Partial<PriceItem> = {}): PriceItem => ({ id, name: id, in: inb, alone, warranty: 1, company: '', ...over })

describe('bundle sums', () => {
  const lines = [L({ slot: 'cpu', cat: 'cpu', pid: 'c', alone: 8000, in: 7800 }), L({ slot: 'gpu', cat: 'vga', pid: 'g', alone: 30000, in: 29000 }), L({ slot: 'ram', name: '', alone: 99 })]
  it('starts like the Builder: parts price, build discount, then the extra discount', () => {
    expect(bundleTotals(lines, 0, true)).toEqual({ subtotal: 38000, saved: 1200, extra: 0, price: 36800, discount: 1200 })
    expect(bundleTotals(lines, 800, true).price).toBe(36000)
    expect(bundleTotals(lines, 800, false).price).toBe(37200)
  })
  it('works out the discount from a typed final price, also above the parts price', () => {
    expect(bundleTotals(lines, extraFor(lines, true, 35000), true).price).toBe(35000)
    const up = bundleTotals(lines, extraFor(lines, false, 39000), false)
    expect(up.price).toBe(39000)
    expect(up.discount).toBe(-1000)
  })
  it('never goes below zero', () => {
    expect(bundleTotals(lines, 999999, true).price).toBe(0)
  })
})

describe('parts kept with the product', () => {
  it('round-trips rows, and a build gets its empty rows back', () => {
    const rows = [L({ slot: 'cpu', cat: 'cpu', pid: 'c', name: 'Ryzen', alone: 9000, in: 8000, warranty: 1 }), L({ slot: 'ram', cat: 'ram', pid: 'r', name: 'DDR5 16GB', qty: 2, alone: 3000, in: 2900, warranty: 3 }), L({ slot: 'gpu', name: '' })]
    const parts = partsOf(rows)
    expect(parts).toEqual([
      { slot: 'cpu', cat: 'cpu', pid: 'c', name: 'Ryzen', qty: 1, in: 8000, alone: 9000, warranty: 1 },
      { slot: 'ram', cat: 'ram', pid: 'r', name: 'DDR5 16GB', qty: 2, in: 2900, alone: 3000, warranty: 3 },
    ])
    expect(linesOf('bundle', parts).map((l) => l.slot)).toEqual(['cpu', 'ram'])
    const build = linesOf('build', parts)
    expect(build.length).toBe(startLines('build').length)
    expect(build.find((l) => l.slot === 'ram')?.qty).toBe(2)
    expect(startLines('bundle')).toEqual([])
  })
  it('reads them back from the database and leaves normal products alone', () => {
    const c = categoryOf('builds', { name: 'PC builds', order: 30, items: { b1: { name: 'PC build', in: 50000, alone: 50000, kind: 'build', parts: [{ slot: 'cpu', cat: 'cpu', pid: 'c', name: 'Ryzen', qty: 1, in: 8000, alone: 9000 }] }, p1: { name: 'Mouse', alone: 500 } } })
    const b = c.items.find((i) => i.id === 'b1')!
    expect(b.kind).toBe('build')
    expect(b.parts?.[0]).toEqual({ slot: 'cpu', cat: 'cpu', pid: 'c', name: 'Ryzen', qty: 1, in: 8000, alone: 9000, warranty: null })
    const p = c.items.find((i) => i.id === 'p1')!
    expect(p.kind).toBeUndefined()
    expect(p.parts).toBeUndefined()
  })
  it('writes the parts in the history as one readable line', () => {
    const ch = diff(null, { name: 'B', kind: 'bundle', parts: [{ slot: 'keyboard', cat: 'keyboard', pid: 'k', name: 'Keyboard', qty: 1, in: 1, alone: 1, warranty: null }, { slot: 'mouse', cat: 'mouse', pid: 'm', name: 'Mouse', qty: 2, in: 1, alone: 1, warranty: null }] })
    expect(ch).toContainEqual({ f: 'parts', from: '', to: 'Keyboard + 2x Mouse' })
    expect(ch).toContainEqual({ f: 'kind', from: '', to: 'Bundle' })
  })
})

describe('fixed price', () => {
  it('shows how far the parts have moved since it was saved, without touching the price', () => {
    const cats: PriceCategory[] = [{ id: 'cpu', name: 'CPU', order: 1, items: [item('c', 9500)] }]
    const parts = [{ slot: 'cpu', cat: 'cpu', pid: 'c', name: 'c', qty: 1, in: 8000, alone: 9000, warranty: null }, { slot: 'extra', cat: 'x', pid: 'gone', name: 'gone', qty: 2, in: 100, alone: 100, warranty: null }]
    expect(partsDrift(parts, cats)).toEqual({ then: 9200, now: 9700, gone: 1 })
  })
})

describe('helpers', () => {
  it('puts a product in its Builder row', () => {
    expect(slotForCat('vga')).toBe('gpu')
    expect(slotForCat('laptop')).toBe('extra')
  })
  it('suggests a name from the main parts', () => {
    const rows = [L({ slot: 'mb', name: 'Asus Prime B850M-K' }), L({ slot: 'cpu', name: 'AMD Ryzen 5 7600X Tray' }), L({ slot: 'gpu', name: 'ASUS Dual RTX 5060 OC Edition 8GB' })]
    expect(suggestName('build', rows)).toBe('PC build: AMD Ryzen 5 7600X + ASUS Dual RTX 5060')
    expect(suggestName('bundle', rows)).toBe('Bundle: Asus Prime B850M-K + AMD Ryzen 5 7600X + ASUS Dual RTX 5060')
    expect(suggestName('build', [])).toBe('')
  })
  it('puts PC builds and bundles in their own categories', () => {
    const C = (id: string, name: string) => ({ id, name, order: 1, items: [] })
    const both = C('both', 'PC builds & bundles'), pc = C('pc', 'PC'), bun = C('bun', 'Bundles'), cases = C('case', 'PC cases')
    expect(kindCategory('build', [both, cases, bun])).toBeNull()
    expect(kindCategory('build', [both, cases, pc, bun])?.id).toBe('pc')
    expect(kindCategory('build', [C('x', 'PC build')])?.id).toBe('x')
    expect(kindCategory('build', [C('a', 'تجميعات')])?.id).toBe('a')
    expect(kindCategory('bundle', [both, pc, bun])?.id).toBe('bun')
    expect(kindCategory('bundle', [both, pc])).toBeNull()
  })
  it('finds the builds category and keeps builds out of the parts to pick', () => {
    expect(isBuildCategory({ id: 'c1', name: 'PC builds & bundles', order: 1, items: [] })).toBe(true)
    expect(isBuildCategory({ id: 'cpu', name: 'CPU', order: 1, items: [] })).toBe(false)
    const cats = partCats([{ id: 'c1', name: 'Builds', order: 1, items: [item('b', 1, 1, { kind: 'build' }), item('p', 1)] }])
    expect(cats[0].items.map((i) => i.id)).toEqual(['p'])
  })
})

describe('builds and bundles in the wrong category', () => {
  it('finds PC builds in Bundles and bundles in PC build, and leaves the rest', async () => {
    const { misplaced } = await import('../src/data/bundles')
    const I = (id: string, kind?: 'build' | 'bundle') => ({ id, name: id, in: 1, alone: 1, ...(kind ? { kind, parts: [] } : {}) })
    const cats = [
      { id: 'bun', name: 'Bundles', order: 1, items: [I('b1', 'build'), I('n1', 'bundle'), I('p1')] },
      { id: 'pc', name: 'PC build', order: 2, items: [I('b2', 'build'), I('n2', 'bundle')] },
      { id: 'both', name: 'PC builds & bundles', order: 3, items: [I('b3', 'build'), I('n3', 'bundle')] },
      { id: 'off', name: 'Offers', order: 4, items: [I('b4', 'build')] },
    ] as never
    expect(misplaced(cats).map((x) => x.item.id)).toEqual(['b1', 'n2', 'b3', 'n3'])
  })
})

describe('Before and After of a build or bundle', () => {
  it('adds up the parts alone at today\'s prices', async () => {
    const { bundleBefore } = await import('../src/data/bundles')
    const cats = [{ id: 'cpu', name: 'CPU', order: 1, items: [{ id: 'a', name: 'A', in: 900, alone: 1000 }] }] as never
    const P = (pid: string, qty: number, alone: number) => ({ slot: 'cpu', cat: 'cpu', pid, name: pid, qty, in: alone, alone, warranty: null })
    const item = { id: 'b', name: 'B', in: 2500, alone: 2500, kind: 'bundle', parts: [P('a', 2, 800), P('gone', 1, 700)] } as never
    expect(bundleBefore(item, cats)).toBe(2 * 1000 + 700)
  })
})
