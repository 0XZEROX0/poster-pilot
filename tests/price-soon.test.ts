import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { diff, stampsFor, stockOf, stockPatch, tagOf, webPending, webStockLabel, webStockOf, type PriceItem } from '../src/data/prices'
import { asRole } from '../src/data/team'

const item = (over: Partial<PriceItem> = {}): PriceItem => ({ id: 'a1', name: 'Asus Prime B850M-K', in: 5500, alone: 5700, warranty: 3, company: 'Asus', ...over })

describe('Coming soon', () => {
  it('is a third stock state saved together with out', () => {
    expect(stockOf(item())).toBe('in')
    expect(stockOf(item({ out: true }))).toBe('out')
    expect(stockOf(item({ out: true, soon: true }))).toBe('soon')
    expect(stockPatch('soon')).toEqual({ out: true, soon: true })
    expect(stockPatch('out')).toEqual({ out: true, soon: undefined })
    expect(stockPatch('in')).toEqual({ out: undefined, soon: undefined })
  })

  it('writes one Stock history line', () => {
    expect(diff(item(), stockPatch('soon'))).toEqual([{ f: 'out', from: 'In stock', to: 'Coming soon' }])
    expect(diff(item({ out: true }), stockPatch('soon'))).toEqual([{ f: 'out', from: 'Out of stock', to: 'Coming soon' }])
    expect(diff(item({ out: true, soon: true }), stockPatch('in'))).toEqual([{ f: 'out', from: 'Coming soon', to: 'In stock' }])
    expect(diff(item({ out: true, soon: true }), stockPatch('soon'))).toEqual([])
  })

  it('turns into a New arrival when it comes in, and has no tag while coming soon', () => {
    const now = 1_800_000_000_000
    expect(stampsFor(item({ out: true, soon: true }), stockPatch('in'), now)).toEqual({ newAt: now })
    expect(stampsFor(item({ out: true }), stockPatch('in'), now)).toEqual({ backAt: now })
    expect(tagOf(item({ out: true, soon: true, newAt: now }), now)).toBe('')
  })

  it('goes to the website as its own stock status coming_soon, never pre-order', () => {
    expect(webStockOf(item({ out: true, soon: true }))).toBe('coming_soon')
    expect(webStockOf(item({ out: true }))).toBe('outofstock')
    const web = { id: 5, name: 'x', ok: true, stock: 'outofstock' } as PriceItem['web']
    expect(webPending(item({ out: true, soon: true, web }))).toEqual(['stock'])
    expect(webPending(item({ out: true, soon: true, web: { ...web!, stock: 'coming_soon' } }))).toEqual([])
    expect(webPending(item({ out: true, web: { ...web!, stock: 'coming_soon' } }))).toEqual(['stock'])
    expect(webPending(item({ web: { ...web!, stock: 'coming_soon' } }))).toEqual(['stock'])
    expect(webPending(item({ web: { ...web!, stock: 'onbackorder' } }))).toEqual([]) // a pre-order product on the site is left alone
    expect(webStockLabel('coming_soon')).toBe('Coming soon')
  })

  it('is given to roles saved before it that edit prices', () => {
    expect(asRole('r', { perms: ['prices.edit'], v: 23 })!.perms).toContain('prices.soon')
    expect(asRole('r', { perms: ['offers.view'], v: 23 })!.perms).not.toContain('prices.soon')
    expect(asRole('r', { perms: ['prices.edit'], v: 24 })!.perms).not.toContain('prices.soon')
  })

  it('n8n: sends stock_status coming_soon, no tag, and reads it back', () => {
    const rd = (f: string) => fs.readFileSync('n8n/website/' + f, 'utf8')
    const prep = rd('prepare.js')
    expect(prep).not.toContain("'notify'")
    expect(prep).not.toContain('tags')
    expect(rd('plan.js')).toContain("it.soon === true ? 'coming_soon'")
    expect(rd('pull-find.js')).toContain("'coming_soon'")
    expect(rd('pull-decide.js')).toContain("set.soon = true")
    expect(rd('results.js')).toContain("'coming_soon'")
    expect(rd('link.js')).toContain("'coming_soon'")
  })
})
