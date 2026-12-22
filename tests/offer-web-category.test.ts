import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Runs the "Build" Code node of "Static OS - Offer to website" the way n8n does, with made-up node answers.
const code = readFileSync('n8n/webpage/web_category.js', 'utf8') + readFileSync('n8n/offerweb/build.js', 'utf8')
const CATS = [[665, 'Builds'], [673, 'Bundles'], [35, 'motherboard'], [38, 'processors'], [59, 'CPU Cooling'], [801, 'Air Cooler'], [802, 'Liquide Cooler'], [129, 'Keyboards'], [28, 'Accessories'], [818, 'Stand and Arms'], [900, 'Routers']].map(([id, name]) => ({ id, name }))
const LISTS = [{ found: { name: 'x/prices/keyboard', fields: { items: { mapValue: { fields: { a: { mapValue: { fields: { name: { stringValue: 'Metapanda PD75M White' } } } } } } } } } }]
type Item = [category: string, name: string]
function run(items: Item[], more: object = {}, cats: object[] = CATS) {
  const post = { id: 'p', name: 'n', kind: 'upsert', driveId: 'abcdefghijklmnopqrstuv', posterUrl: 'u', webPoster: 'u', productId: 5, live: true, company: '', title: '', priceBefore: '200', priceAfter: '100', build: false, variants: false, items: items.map(([category, name]) => ({ category, name, label: '' })), ...more }
  const nodes: Record<string, object[]> = { Plan: [{ posts: [post] }], 'Claim posts': [{}], 'Read brands': [], 'Read website categories': cats, 'Read accessory lists': LISTS }
  const $ = (n: string) => ({ first: () => ({ json: nodes[n][0] }), all: () => nodes[n].map((json) => ({ json })) })
  const [out] = new Function('$', 'DateTime', code)($, null) as { json: { category: string; body: { categories?: { id: number }[]; meta_data: { value: string }[] } } }[]
  expect(out.json.body.meta_data[1].value).toBe(String(out.json.body.categories?.[0].id ?? ''))
  return out.json.body.categories?.map((c) => c.id)
}

describe('the website category of an offer', () => {
  it('puts PC builds in Builds and bundles in Bundles', () => {
    expect(run([['CPU', 'Ryzen'], ['MB', 'B850']], { build: true })).toEqual([665])
    expect(run([['Pc', 'PC build: Ryzen 5 5600 + RX 7600']])).toEqual([665])
    expect(run([['CPU', 'Ryzen'], ['MB', 'B850']])).toEqual([673])
    expect(run([['Bundles', 'Bundle: Keyboard + Mouse']])).toEqual([673])
  })
  it('puts one product in its own category', () => {
    expect(run([['MB', 'ASUS B850 MAX']])).toEqual([35])
    expect(run([['MB', 'B850 W'], ['MB', 'B850 B']], { variants: true, title: 'B850' })).toEqual([35])
    expect(run([['Cooler', 'XPG Levante II 360 All-in-One CPU Liquid Cooler']])).toEqual([802])
    expect(run([['Cooler', 'XPG Maestro Plus 62DA CPU Air Cooler']])).toEqual([801])
    expect(run([['Cooler', 'Thermalright Peerless Assassin 120 SE']])).toEqual([59])
    expect(run([['Acc', 'Metapanda PD75M  White']])).toEqual([129])
    expect(run([['Acc', 'Something else']])).toEqual([28])
    expect(run([['Routers', 'TP-Link AX55']])).toEqual([900])
  })
  it('never sends a category the website does not have', () => {
    expect(run([['Bundles', 'Bundle: A']], {}, [{ id: 7, name: 'Bundles' }])).toEqual([7])
    expect(run([['MB', 'B850']], {}, [{ id: 7, name: 'Other' }])).toBeUndefined()
    expect(run([['MB', 'B850']], {}, [])).toEqual([35])
  })
})
