import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { webNameOf } from '../src/data/logic'
import type { Post } from '../src/data/types'

// Runs the "Build" Code node of "Static OS - Offer to website" the way n8n does, with made-up node answers.
const code = readFileSync('n8n/webpage/web_category.js', 'utf8') + readFileSync('n8n/offerweb/build.js', 'utf8')
const CATS = [[665, 'Builds'], [673, 'Bundles'], [35, 'motherboard'], [38, 'processors'], [59, 'CPU Cooling'], [801, 'Air Cooler'], [802, 'Liquide Cooler'], [129, 'Keyboards'], [28, 'Accessories'], [818, 'Stand and Arms'], [900, 'Routers']].map(([id, name]) => ({ id, name }))
const LISTS = [{ found: { name: 'x/prices/keyboard', fields: { items: { mapValue: { fields: { a: { mapValue: { fields: { name: { stringValue: 'Metapanda PD75M White' } } } } } } } } } }]
type Item = [category: string, name: string]
type Out = { category: string; body: { name: string; description: string; brands: { id: number }[]; categories?: { id: number }[]; meta_data: { value: string }[] } }
function product(items: Item[], more: object = {}, cats: object[] = CATS): Out {
  const post = { id: 'p', name: 'n', kind: 'upsert', driveId: 'abcdefghijklmnopqrstuv', posterUrl: 'u', webPoster: 'u', productId: 5, live: true, company: '', title: '', priceBefore: '200', priceAfter: '100', build: false, parts: [], webName: '', variants: false, items: items.map(([category, name]) => ({ category, name, label: '' })), ...more }
  const nodes: Record<string, object[]> = { Plan: [{ posts: [post] }], 'Claim posts': [{}], 'Read brands': [{ id: 9, name: 'Hiksemi', slug: 'hiksemi' }], 'Read website categories': cats, 'Read accessory lists': LISTS }
  const $ = (n: string) => ({ first: () => ({ json: nodes[n][0] }), all: () => nodes[n].map((json) => ({ json })) })
  return (new Function('$', 'DateTime', code)($, null) as { json: Out }[])[0].json
}
function run(items: Item[], more: object = {}, cats: object[] = CATS) {
  const { body } = product(items, more, cats)
  expect(body.meta_data[1].value).toBe(String(body.categories?.[0].id ?? ''))
  return body.categories?.map((c) => c.id)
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
  it('uses the categories chosen in the app, the first one as the main one', () => {
    expect(run([['MB', 'ASUS B850 MAX']], { webCats: [673, 35] })).toEqual([673, 35])
    expect(run([['MB', 'ASUS B850 MAX']], { webCats: [12345, 38] })).toEqual([38])
    expect(run([['MB', 'ASUS B850 MAX']], { webCats: [12345] })).toEqual([35])
    expect(run([['MB', 'ASUS B850 MAX']], { webCats: [] })).toEqual([35])
    expect(product([['MB', 'ASUS B850 MAX']], { webCats: [673, 35] }).category).toBe('Bundles, motherboard')
  })
  it('never sends a category the website does not have', () => {
    expect(run([['Bundles', 'Bundle: A']], {}, [{ id: 7, name: 'Bundles' }])).toEqual([7])
    expect(run([['MB', 'B850']], {}, [{ id: 7, name: 'Other' }])).toBeUndefined()
    expect(run([['MB', 'B850']], {}, [])).toEqual([35])
  })
})

describe('the website name and description of a PC build or bundle', () => {
  const PARTS = [['mb', 'Asus Prime A520M-K', 1], ['gpu', 'RX 7600 8GB', 1], ['ram', 'Netac 8GB', 2], ['ssd', 'Hiksemi Wave 256GB', 1], ['case', 'Xigmatek <Amun> & 650W', 1]].map(([slot, name, qty]) => ({ slot, name, qty })) as { slot: string; name: string; qty: number }[]
  const three: Item[] = [['MB', 'Asus Prime A520M-K'], ['VGA', 'RX 7600 8GB'], ['RAM', 'Netac 8GB']]
  // The app shows, in the empty name box, the same name the website gets.
  const appName = (items: Item[], more: object = {}) => webNameOf({ items: items.map(([category, name], i) => ({ slot: i + 1, category, name })), ...more } as unknown as Post)
  it('uses the typed name and lists every part on its own line', () => {
    const { body } = product(three, { build: true, parts: PARTS, webName: 'Static Titan' })
    expect(body.name).toBe('Static Titan')
    expect(body.description).toBe('<h4 style="text-align: center">Static Titan</h4>\n<ul>\n<li>Asus Prime A520M-K</li>\n<li>RX 7600 8GB</li>\n<li>2x Netac 8GB</li>\n<li>Hiksemi Wave 256GB</li>\n<li>Xigmatek &lt;Amun&gt; &amp; 650W</li>\n</ul>')
    expect(body.brands).toEqual([{ id: 9 }])
  })
  it('names a bundle after its main product', () => {
    const named = (items: Item[], name: string) => {
      expect(product(items).body.name).toBe(name)
      expect(appName(items)).toBe(name)
    }
    named([['MB', 'Gigabyte B860M D3HP'], ['CPU', 'Intel Core Ultra 7 265F Tray']], 'Static Bundle | Intel Core Ultra 7 265F Tray')
    named([['PSU', 'SeaSonic CORE GX 850W'], ['VGA', 'PNY GeForce RTX 5070 Ti']], 'Static Bundle | PNY GeForce RTX 5070 Ti')
    named([['Case', 'Antec C3 ARGB White'], ['Cooler', 'MASTERLIQUID 360L']], 'Static Bundle | Antec C3 ARGB White')
    named([['Bundles', 'Bundle: Keyboard X + Mouse Y']], 'Static Bundle | Keyboard X')
    named([['Bundles', 'Ramadan Desk Set']], 'Ramadan Desk Set')
    expect(product([['CPU', 'A'], ['MB', 'B']], { webName: 'My name' }).body.name).toBe('My name')
  })
  it('takes the CPU, motherboard and graphics card of a PC build in that order', () => {
    const items: Item[] = [['MB', 'B850'], ['CPU', 'Ryzen 7'], ['VGA', 'RTX 5070']]
    const name = 'Static PC Build | Ryzen 7 + B850 + RTX 5070'
    const parts = [...PARTS.filter((x) => x.slot === 'ram'), { slot: 'gpu', name: 'RTX 5070', qty: 1 }, { slot: 'mb', name: 'B850', qty: 1 }, { slot: 'cpu', name: 'Ryzen 7', qty: 1 }]
    const auto: Item[] = [['PC build', 'PC build: Ryzen 7 + RTX 5070']]
    expect(product(auto, { build: true, parts }).body.name).toBe(name)
    expect(appName(auto, { build: { parts } })).toBe(name)
    expect(product(items, { build: true }).body.name).toBe(name)
    expect(appName(items, { offerType: 'build' })).toBe(name)
    expect(product(auto).body.name).toBe('Static PC Build | Ryzen 7 + RTX 5070')
    expect(appName(auto)).toBe('Static PC Build | Ryzen 7 + RTX 5070')
    const ssd = [{ slot: 'ssd', name: 'Hiksemi', qty: 1 }]
    expect(product([['SSD', 'Hiksemi']], { build: true, parts: ssd }).body.name).toBe('Static PC Build')
    expect(appName([['SSD', 'Hiksemi']], { build: { parts: ssd } })).toBe('Static PC Build')
  })
  it('lists the products under it, and names a PC build after its CPU, motherboard and graphics card', () => {
    expect(product(three, { build: true, parts: PARTS }).body.name).toBe('Static PC Build | Asus Prime A520M-K + RX 7600 8GB')
    expect(appName(three, { build: { parts: PARTS } })).toBe('Static PC Build | Asus Prime A520M-K + RX 7600 8GB')
    expect(product(three).body.name).toBe('Static Bundle | RX 7600 8GB')
    expect(appName(three)).toBe('Static Bundle | RX 7600 8GB')
    expect(product(three).body.description).toContain('<li>Asus Prime A520M-K</li>\n<li>RX 7600 8GB</li>\n<li>Netac 8GB</li>')
    const auto: Item[] = [['PC build', 'PC build: Ryzen 5 + RX 7600']]
    expect(product(auto, { build: true, parts: PARTS }).body.name).toBe('Static PC Build | Asus Prime A520M-K + RX 7600 8GB')
    expect(appName(auto, { build: { parts: PARTS } })).toBe('Static PC Build | Asus Prime A520M-K + RX 7600 8GB')
  })
  it('keeps the name a build has in the price list', () => {
    const own: Item[] = [['PC build', 'Static Titan']]
    const { body } = product(own, { build: true, parts: PARTS })
    expect(body.name).toBe('Static Titan')
    expect(appName(own, { build: { parts: PARTS } })).toBe('Static Titan')
    expect(body.description.match(/<li>/g)).toHaveLength(5)
  })
  it('leaves one product and versions of one as they were', () => {
    const { body } = product([['MB', 'ASUS B850 MAX']], { webName: 'x' })
    expect(body.name).toBe('ASUS B850 MAX')
    expect(body.description).toBe('<h4 style="text-align: center">ASUS B850 MAX</h4>')
    expect(product([['MB', 'B850 W'], ['MB', 'B850 B']], { variants: true, title: 'B850' }).body.name).toBe('B850')
  })
})
