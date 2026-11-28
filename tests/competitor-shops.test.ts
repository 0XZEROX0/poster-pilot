import { execFileSync } from 'child_process'
import { describe, expect, it } from 'vitest'
import { cleanUrl, DEFAULT_SHOPS, homeOf, shopId, shopsFrom, shopState, type CompetitorShop } from '../src/data/competitorShops'

describe('competitor shops', () => {
  it('tidies a typed website address and refuses local ones', () => {
    expect(cleanUrl(' 2b.com.eg/ ')).toBe('https://2b.com.eg')
    expect(cleanUrl('https://Shop.com/en/products?x=1')).toBe('https://shop.com/en/products')
    expect(cleanUrl('https://shop.com/search?q={q}')).toBe('https://shop.com/search?q={q}')
    expect(cleanUrl('http://192.168.1.10')).toBe('')
    expect(cleanUrl('localhost:5678')).toBe('')
    expect(cleanUrl('https://static-server.tail0ea3a8.ts.net')).toBe('')
    expect(cleanUrl('')).toBe('')
    expect(homeOf('https://shop.com/search?q={q}')).toBe('https://shop.com')
  })
  it('makes a key from the name that is not taken', () => {
    expect(shopId('2B Egypt', [])).toBe('2b-egypt')
    expect(shopId('Sigma', ['sigma'])).toBe('sigma-2')
    expect(shopId('سيجما', [])).toBe('shop')
  })
  it('uses the 8 first shops until a list is saved', () => {
    expect(shopsFrom(undefined)).toBe(DEFAULT_SHOPS)
    expect(DEFAULT_SHOPS).toHaveLength(8)
    const list = shopsFrom({ shops: { b: { name: 'B', url: 'https://b.com', n: 2 }, a: { name: 'A', url: 'https://a.com', n: 1, on: false } } })
    expect(list.map((s) => [s.id, s.on])).toEqual([['a', false], ['b', true]])
  })
  it('says how a shop is doing', () => {
    const s = (over: Partial<CompetitorShop>): CompetitorShop => ({ id: 'x', name: 'X', url: 'https://x.com', on: true, n: 0, ...over })
    const test = { at: 10, ok: true, kind: 'shopify', found: 2, tried: 3, note: '', hits: [] }
    expect(shopState(s({ on: false }))).toBe('off')
    expect(shopState(s({}))).toBe('untested')
    expect(shopState(s({ builtin: 'sigma' }))).toBe('works')
    expect(shopState(s({ testAsk: 20, test }))).toBe('testing')
    expect(shopState(s({ testAsk: 5, test }))).toBe('works')
    expect(shopState(s({ test: { ...test, found: 0 } }))).toBe('empty')
    expect(shopState(s({ test: { ...test, ok: false } }))).toBe('failed')
    expect(shopState(s({ test: { ...test, ok: false, kind: 'blocked' } }))).toBe('blocked')
  })
  it('engine page readers pass their checks', () => {
    expect(execFileSync(process.execPath, ['n8n/pricecheck/test-shops.cjs']).toString()).toContain('all checks passed')
  })
})
