import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import { describe as historyOf } from '../src/data/history'
import { changesPoster } from '../src/data/postEdits'
import { autoPosterName, cleanPosterNames, monitorName, posterNameOf, setPosterName, shorten } from '../src/data/posterNames'
import { asRole, BUILT_IN } from '../src/data/team'
import type { Post, PostItem } from '../src/data/types'

const ARM = 'CTRL CTRL002MA Monitor Arm – Up to 32″ Black'
const MON = 'MSI PRO MP276 E18 27″ FHD IPS 180Hz 0.5ms'
const MON_HTML = 'MSI PRO MP276 E18 <span class="mon">27&quot; FHD IPS 180Hz 0.5ms</span>'
const item = (name: string, category = 'Monitor'): PostItem => ({ category, name, manualPhoto: '', nextPhoto: false })
const two = { items: [item(MON), item(ARM, 'Acc')] }

// The code of the workflow's nodes, run here the way n8n runs it.
const file = (f: string) => readFileSync(`n8n/${f}`, 'utf8')
const run = (code: string, nodes: Record<string, unknown[]>, input: unknown = {}) =>
  new Function('$', '$input', code)((n: string) => {
    if (!(n in nodes)) throw new Error(`no node ${n}`)
    return { first: () => ({ json: nodes[n][0] }), all: () => nodes[n].map((json) => ({ json })) }
  }, { first: () => ({ json: input }) })
const nameIn = (out: unknown) => {
  const json = (Array.isArray(out) ? out[0] : out).json
  return /<div class="name">([\s\S]*?)<\/div>/.exec(json.screenshot_request.html)?.[1]
}

describe('names on posters', () => {
  it('works out the same automatic name as the poster workflow', () => {
    const src = file('poster/multi-item-layout.js')
    const theirs = new Function(`${src.slice(src.indexOf('const SPEC_WORD'), src.indexOf('// Versions of one product: the shared'))}; return shorten`)() as (s: string) => string
    const fixed = file('poster/apply-fixed-layout.js')
    const tidy = new Function(`${fixed.slice(fixed.indexOf('const tidy'), fixed.indexOf('const count'))}; return tidy`)() as (s: string) => string
    for (const n of [ARM, MON, 'ASUS Dual Radeon RX 7600 OC Edition 8GB GDDR6', 'MSI GeForce RTX 5060 Ti Gaming Trio OC White 16 GB GDDR7', 'Xigmatek Crystal Storm V2 Arctic 4 fan PWM Argb', 'Samsung Odyssey G5 27" Fast IPS QHD', 'Logitech G102', 'Kit A, B - C / D and E with F'])
      expect(shorten(n)).toBe(tidy(theirs(n)))
  })
  it('never ends on half a phrase, and keeps the whole name of a product alone', () => {
    expect(autoPosterName(two.items, 1)).toBe('CTRL CTRL002MA Monitor Arm')
    expect(autoPosterName([item(ARM)], 0)).toBe(ARM)
    expect(autoPosterName([item('Bundle: Mouse + Pad')], 0)).toBe('Mouse + Pad')
  })
  it('keeps a typed name with its product, and forgets it when it is emptied, automatic again or swapped', () => {
    const p = { ...two, posterNames: setPosterName(two, 1, 'CTRL Monitor Arm ') }
    expect(posterNameOf(p, 1)).toBe('CTRL Monitor Arm ')
    expect(posterNameOf(p, 0)).toBe('MSI PRO MP276 E18 27" FHD IPS 180Hz 0.5ms')
    expect(cleanPosterNames(p)).toEqual([{ for: ARM, name: 'CTRL Monitor Arm' }])
    expect(cleanPosterNames({ ...p, items: [...p.items].reverse() })).toEqual([{ for: ARM, name: 'CTRL Monitor Arm' }])
    expect(posterNameOf({ ...two, posterNames: setPosterName(p, 1, '') }, 1)).toBe('')
    expect(cleanPosterNames({ ...two, posterNames: setPosterName(p, 1, '') })).toEqual([])
    expect(cleanPosterNames({ ...two, posterNames: setPosterName(p, 1, 'CTRL CTRL002MA Monitor Arm') })).toEqual([])
    expect(cleanPosterNames({ ...p, items: [item(MON), item('Other arm')] })).toEqual([])
    expect(setPosterName(p, 1, null)).toEqual([])
  })
  it('makes the poster again and writes a history line', () => {
    expect(changesPoster({ posterNames: [] })).toBe(true)
    expect(historyOf({ items: two.items } as Post, { posterNames: [{ for: ARM, name: 'CTRL Arm' }], feedback: 'Redo' })?.changes).toEqual([{ f: 'posterNames', from: 'automatic', to: 'CTRL Arm' }])
  })
  it('has its own permission, which older roles that change posts have', () => {
    expect(asRole('r', { perms: ['fix'], v: 34 })!.perms).toContain('posters.names')
    expect(asRole('r', { perms: ['fix'], v: 35 })!.perms).not.toContain('posters.names')
    expect(asRole('r', { perms: ['schedule'], v: 34 })!.perms).not.toContain('posters.names')
    expect(BUILT_IN.find((r) => r.id === 'member')?.perms).toContain('posters.names')
  })
})

describe('typed names in the poster workflow', () => {
  const html = (name: string) => `<html><head><style></style></head><body><div class="poster"><div class="stage"></div><div class="tint"></div><div class="name">${name}</div></div></body></html>`
  const names = JSON.stringify([{ for: ARM, name: 'CTRL <Arm> up to' }])
  it('the Posts store hands them over', () => {
    const doc = (id: string, fields: object) => ({ document: { name: `x/posts/${id}`, fields } })
    const s = (v: string) => ({ stringValue: v })
    const out = run(file('direct/store-out.js'), {
      Apply: [{ row_number: 'a' }, { row_number: 'b' }],
      'Ask database': [doc('a', { posterNames: { arrayValue: { values: [{ mapValue: { fields: { for: s(ARM), name: s('CTRL Arm') } } }] } } }), doc('b', {})],
    }) as { json: Record<string, string> }[]
    expect(JSON.parse(out[0].json['Poster names'])).toEqual([{ for: ARM, name: 'CTRL Arm' }])
    expect(out[1].json['Poster names']).toBeUndefined()
  })
  it('uses it exactly as typed with several products, and leaves the others automatic', () => {
    const row = { row_number: 'a', 'Item 1': MON, 'Category 1': 'Monitor', 'Item 2': ARM, 'Category 2': 'Acc', 'Poster names': names }
    const products = [{ name: MON, url: 'https://x/1.png' }, { name: ARM, url: 'https://x/2.png' }]
    const fixed = file('poster/apply-fixed-layout.js')
    const box = ['Red', 8, 25, 92, 67, 10, 12, 90, 24, 28, 77, 72, 90, 13, 69, 87, 74]
    const names2 = (r: object, layout: object) => {
      const base = { 'Build Poster Page': [{ screenshot_request: { html: html('x') } }], 'Merge Photo Paths': [{ row_number: 'a', products, item_count: 2, style_used: 'Red' }], 'Read Posts Rows': [r] }
      const out = run(file('poster/multi-item-layout.js'), base) as { json: unknown }
      return nameIn(run(fixed, { ...base, 'Place Text Smartly': [out.json] }, layout))
    }
    for (const values of [[], [['Other', ...box.slice(1)]], [box]]) {
      expect(names2(row, { values })).toBe(`${MON_HTML}<br>CTRL &lt;Arm> up to`)
      expect(names2({ ...row, 'Poster names': '' }, { values })).toBe(`${MON_HTML}<br>CTRL CTRL002MA Monitor Arm`)
    }
    expect(names2({ ...row, Title: 'MSI', Options: 'A / B' }, { values: [] })).toMatch(/^MSI<span/)
  })
  it('uses it for a product alone, on every kind of background', () => {
    const fixed = file('poster/apply-fixed-layout.js')
    const one = (row: object, layout: object) => nameIn(run(fixed, {
      'Place Text Smartly': [{ screenshot_request: { html: html('cut') } }], 'Merge Photo Paths': [{ row_number: 'a', style_used: 'Red', item_count: 1, item_name: ARM }], 'Read Posts Rows': [{ row_number: 'a', ...row }],
    }, layout))
    const box = ['Red', 8, 25, 92, 67, 10, 12, 90, 24, 28, 77, 72, 90]
    const typed = { 'Poster names': names }
    for (const values of [[], [['Other', ...box.slice(1)]], [box], [[...box, 13, 69, 87, 74]]]) expect(one(typed, { values })).toBe('CTRL &lt;Arm> up to')
    expect(one({}, { values: [box] })).toBe(ARM)
    expect(one({}, { values: [[...box, 13, 69, 87, 74]] })).toBe('cut')
  })

  // Monitors (user, 2026-12-26): the model on top, the specs under it.
  it('writes a monitor as its model with the specs under it', () => {
    const fixed = file('poster/apply-fixed-layout.js')
    const box = ['Red', 8, 25, 92, 67, 10, 12, 90, 24, 28, 77, 72, 90]
    const one = (row: object, layout: object, name = MON) => run(fixed, {
      'Place Text Smartly': [{ screenshot_request: { html: html('cut') } }], 'Merge Photo Paths': [{ row_number: 'a', style_used: 'Red', item_count: 1, item_name: name }], 'Read Posts Rows': [{ row_number: 'a', 'Item 1': name, 'Category 1': 'Monitor', ...row }],
    }, layout)
    for (const values of [[], [['Other', ...box.slice(1)]], [box], [[...box, 13, 69, 87, 74]]]) {
      expect(nameIn(one({}, { values }))).toBe(MON_HTML)
      expect(nameIn(one({ 'Poster names': JSON.stringify([{ for: MON, name: 'MSI <27> 27" IPS' }]) }, { values }))).toBe('MSI &lt;27> <span class="mon">27&quot; IPS</span>')
      expect(nameIn(one({ 'Poster names': JSON.stringify([{ for: MON, name: 'MSI MP276' }]) }, { values }))).toBe('MSI MP276')
    }
    expect(nameIn(one({ 'Category 1': 'Laptop' }, { values: [box] }))).toBe(MON)
  })
  it('splits monitor names the same way in the app and in the workflow', () => {
    const src = file('poster/apply-fixed-layout.js')
    const theirs = new Function(`${src.slice(src.indexOf('function monSplit'), src.indexOf('function monLine'))}; return monSplit`)() as typeof monitorName
    const cases: [string, string, string][] = [
      ['Lenovo Legion 25-1P 25" FHD IPS 320Hz 0.5ms', 'Lenovo Legion 25-1P', '25" FHD IPS 320Hz 0.5ms'],
      ['MSI MAG 276QE27 27″ QHD IPS 275Hz 0.5MS', 'MSI MAG 276QE27', '27" QHD IPS 275Hz 0.5ms'],
      ['Gigabyte GS25F2A Gaming Monitor IPS 240HZ 1MS 1080P FHD', 'Gigabyte GS25F2A Gaming Monitor', 'FHD IPS 240Hz 1ms'],
      ['AOC Q27G40ZDF 27″ QHD QD OLED 240Hz 0.03ms', 'AOC Q27G40ZDF', '27" QHD QD-OLED 240Hz 0.03ms'],
      ['GIGABYTE GS27F2-EK 27″ FHD SS IPS 240Hz 1ms White', 'GIGABYTE GS27F2-EK White', '27" FHD SS IPS 240Hz 1ms'],
      ['Philips 34M2C5500 34″ WQHD Fast VA 180Hz 0.5ms', 'Philips 34M2C5500', '34" WQHD Fast VA 180Hz 0.5ms'],
      ['LG 24.5 inch (1920x1080) 144 Hz - VA', 'LG', '24.5" 1920x1080 VA 144Hz'],
      ['Samsung Odyssey G5', 'Samsung Odyssey G5', ''],
    ]
    for (const [raw, model, specs] of cases) {
      expect(monitorName(raw)).toEqual({ model, specs })
      expect(theirs(raw)).toEqual({ model, specs })
    }
  })
})
