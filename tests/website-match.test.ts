import fs from 'fs'
import { describe, expect, it } from 'vitest'
import { webNeedsReview } from '../src/data/prices'

// The n8n "Match website products" node is match.js + link.js (see n8n/website/build.cjs); run here the same way.
const dir = new URL('../n8n/website/', import.meta.url).pathname
const code = fs.readFileSync(dir + 'match.js', 'utf8') + '\n' + fs.readFileSync(dir + 'link.js', 'utf8')
const M = new Function(fs.readFileSync(dir + 'match.js', 'utf8') + '\nreturn WEBMATCH')() as {
  best: (name: string, live: unknown[]) => { w: { id: number }; option: { name: string } | null; sure: boolean; doubts: string[] } | null
  conflict: (name: string, w: { name: string }, option?: string) => string
}

type Web = { id: number; name: string; type?: string; status?: string; price?: string; sale?: string; stock?: string; options?: { id: number; name: string; price?: string; stock?: string }[] }
const page = (w: Web) => ({ id: w.id, name: w.name, type: w.type ?? 'simple', status: w.status ?? 'publish', options: (w.options ?? []).map((o) => ({ ...o, price: Number(o.price ?? 0) || null, sale: null, stock: o.stock ?? 'instock' })) })

describe('Name rules', () => {
  const cpu = [
    page({ id: 1, name: 'AMD Ryzen 7 7700', type: 'variable', options: [{ id: 11, name: 'Box' }, { id: 12, name: 'Tray' }] }),
    page({ id: 2, name: 'Intel Core i5-14400F Box' }),
    page({ id: 3, name: 'Intel Core i5-14400F Tray' }),
    page({ id: 4, name: 'AMD Ryzen 7 7700X' }),
  ]
  it('picks Box or Tray from the name, never mixes them', () => {
    const a = M.best('AMD Ryzen 7 7700 Tray', cpu)!
    expect([a.w.id, a.option?.name, a.sure]).toEqual([1, 'Tray', true])
    expect(M.best('Intel Core i5-14400F Tray', cpu)!.w.id).toBe(3)
    expect(M.best('Intel Core i5-14400F MPK', cpu)!.w.id).toBe(3)
    expect(M.best('Intel Core i5-14400F Box', cpu)!.w.id).toBe(2)
  })
  it('asks a person when the name does not say Box or Tray', () => {
    const a = M.best('AMD Ryzen 7 7700', cpu)!
    expect(a.sure).toBe(false)
    expect(a.doubts.join(' ')).toMatch(/Box or Tray|which option/)
  })
  it('treats 7700 and 7700X, 5060 and 5060 Ti, II and III as different products', () => {
    expect(M.best('AMD Ryzen 7 7700X Box', cpu)!.w.id).toBe(4)
    const gpu = [page({ id: 5, name: 'ASUS Dual GeForce RTX 5060 8GB GDDR7 OC Edition' })]
    expect(M.best('ASUS Dual RTX 5060 Ti 8GB OC', gpu)).toBeNull()
    const ram = [page({ id: 6, name: 'Netac Shadow III 16GB (2x8) 3200Mhz CL16 Black' })]
    expect(M.best('Netac Shadow II 16GB (2x8) 3200Mhz CL16 Black', ram)).toBeNull()
  })
  it('keeps sizes and colours apart and picks the option that names them', () => {
    const ssd = [page({ id: 7, name: 'WD Blue SN5000 NVMe SSD', type: 'variable', options: [{ id: 71, name: '1TB' }, { id: 72, name: '2TB' }] })]
    expect(M.best('WD Blue SN5000 NVMe 2TB', ssd)!.option?.name).toBe('2TB')
    const fans = [page({ id: 8, name: 'Xigmatek Starz ARGB Fan White' })]
    expect(M.best('Xigmatek Starz ARGB Fan Black', fans)).toBeNull()
  })
  it('does not link a case + power supply combo to the power supply alone', () => {
    const psu = [page({ id: 9, name: 'Xigmatek Blast ARGB + Valkyrie 750W ATX3.1 80+ Bronze' })]
    expect(M.best('Xigmatek Valkyrie 750W 80+ Bronze ATX 3.1', psu)).toBeNull()
  })
  it('links when only filler words differ', () => {
    const ssd = [page({ id: 10, name: 'Crucial P310 1TB PCIe Gen4 NVMe 2280 M.2 SSD' }), page({ id: 11, name: 'Crucial P310 2TB PCIe Gen4 NVMe 2280 M.2 SSD' })]
    const a = M.best('Crucial P310 NVMe Gen4 1TB', ssd)!
    expect([a.w.id, a.sure]).toEqual([10, true])
  })
  it('says when a confirmed link has another model number', () => {
    expect(M.conflict('AMD Ryzen 7 9850X3D Tray', { name: 'AMD Ryzen 7 9800X3D' }, 'Tray')).toMatch(/9850x3d/)
    expect(M.conflict('AMD Ryzen 7 9800X3D Tray', { name: 'AMD Ryzen 7 9800X3D' }, 'Box')).toMatch(/Box and Tray/)
    expect(M.conflict('AMD Ryzen 7 9800X3D Tray', { name: 'AMD Ryzen 7 9800X3D' }, 'Tray')).toBe('')
  })
})

// ---------- the whole node ----------
const enc = (x: unknown): unknown => typeof x === 'string' ? { stringValue: x } : typeof x === 'boolean' ? { booleanValue: x } : typeof x === 'number' ? (Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x })
  : Array.isArray(x) ? { arrayValue: { values: x.map(enc) } } : x === null ? { nullValue: null } : { mapValue: { fields: Object.fromEntries(Object.entries(x as object).map(([k, v]) => [k, enc(v)])) } }
const base = 'projects/p/databases/(default)/documents'
type Item = Record<string, unknown>
function run(items: Record<string, Item>, web: Web[], settings: Record<string, unknown> = {}) {
  // 100 filler products so the safety checks pass.
  const filler = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`f${i}`, { name: `Zzfiller Thing ${i}qq`, webNo: true }]))
  const fillWeb = Array.from({ length: 20 }, (_, i) => ({ id: 9000 + i, name: `Other Brand Gizmo ${i}zz`, type: 'simple', status: 'publish' }))
  const wp = [...web, ...fillWeb].map((w) => ({ id: w.id, name: w.name, type: w.type ?? 'simple', status: w.status ?? 'publish', permalink: `https://x/${w.id}`, regular_price: w.price ?? '', sale_price: w.sale ?? '', stock_status: w.stock ?? 'instock', attributes: [] }))
  const variable = web.filter((w) => w.type === 'variable')
  const opts = variable.flatMap((w, i) => (w.options ?? []).map((o) => ({ json: { id: o.id, regular_price: o.price ?? '', sale_price: '', stock_status: o.stock ?? 'instock', attributes: [{ option: o.name }] }, pairedItem: { item: i } })))
  const docs = [{ name: `${base}/prices/cpu`, fields: { name: enc('CPU'), items: enc({ ...items, ...filler }) } }]
  const nodes: Record<string, { json: unknown; pairedItem?: unknown }[]> = {
    Settings: [{ json: { projectId: 'p', dryRun: false, pullStock: false, renames: '', ...settings } }],
    'Read website products': wp.map((json) => ({ json })),
    'Products with options': variable.map((w) => ({ json: { id: w.id } })),
    'Read options': opts,
    'Read price list': [{ json: { documents: docs } }],
  }
  const $ = (n: string) => ({ first: () => nodes[n][0], all: () => nodes[n] })
  const out = new Function('$', '$execution', code)($, { mode: 'trigger' }) as { json: { report: Record<string, unknown>; writes: { update: { name: string; fields: Record<string, any> }; updateMask?: { fieldPaths: string[] } }[] } }[]
  const { writes, report } = out[0].json
  const cat = writes.find((w) => w.update.name.endsWith('/prices/cpu'))
  const fields = (pid: string) => cat?.update.fields.items.mapValue.fields[pid]?.mapValue.fields
  const logs = writes.filter((w) => w.update.name.includes('/priceLog/'))
  return { report, cat, fields, logs }
}

describe('Website link node', () => {
  const web: Web[] = [
    { id: 1, name: 'AMD Ryzen 7 7700', type: 'variable', options: [{ id: 11, name: 'Box', price: '12000', stock: 'outofstock' }, { id: 12, name: 'Tray', price: '11000' }] },
    { id: 2, name: 'Crucial P310 1TB PCIe Gen4 NVMe 2280 M.2 SSD', price: '4000' },
    { id: 3, name: 'AMD Ryzen 7 9800X3D', type: 'variable', options: [{ id: 31, name: 'Tray', price: '22000' }] },
  ]
  it('links sure matches on its own, fills empty website prices and writes a history line', () => {
    const r = run({ a: { name: 'AMD Ryzen 7 7700 Tray' } }, web)
    const w = r.fields('a')!.web.mapValue.fields
    expect(w.ok.booleanValue).toBe(true)
    expect(w.auto.booleanValue).toBe(true)
    expect(w.variation.integerValue).toBe('12')
    expect(r.fields('a')!.online.integerValue).toBe('11000')
    expect(r.logs).toHaveLength(1)
    expect(r.cat!.updateMask!.fieldPaths).toEqual(expect.arrayContaining(['items.a.web', 'items.a.online']))
  })
  it('leaves it for a person when the price list has other prices or stock than the website', () => {
    const r = run({ a: { name: 'Crucial P310 NVMe Gen4 1TB', online: 4500 }, b: { name: 'AMD Ryzen 7 7700 Box' } }, web)
    const a = r.fields('a')!.web.mapValue.fields, b = r.fields('b')!.web.mapValue.fields
    expect(a.ok.booleanValue).toBe(false)
    expect(a.check.stringValue).toMatch(/other prices or stock/)
    expect(r.fields('a')!.online).toBeUndefined()
    expect(b.ok.booleanValue).toBe(false) // in stock in the price list, out of stock on the website
    expect(r.logs).toHaveLength(0)
  })
  it('skips products marked not on the website, builds, and links that did not change', () => {
    const same = { id: 2, name: 'Crucial P310 1TB PCIe Gen4 NVMe 2280 M.2 SSD', ok: true, auto: true, score: 94, price: 4000, sale: null, stock: 'instock', type: 'simple', url: 'https://x/2' }
    const r = run({ a: { name: 'AMD Ryzen 7 7700 Tray', webNo: true }, b: { name: 'PC build: AMD Ryzen 7 7700', kind: 'build' }, c: { name: 'Crucial P310 NVMe Gen4 1TB', web: same } }, web)
    expect(r.cat).toBeUndefined()
  })
  it('marks a confirmed link to another model for review, unless someone kept it', () => {
    const link = { id: 3, name: 'AMD Ryzen 7 9800X3D', ok: true, type: 'variable', variation: 31, option: 'Tray' }
    const r = run({ a: { name: 'AMD Ryzen 7 9850X3D Tray', web: link } }, web)
    expect(r.fields('a')!.web.mapValue.fields.check.stringValue).toMatch(/9850x3d/)
    expect(r.cat!.updateMask!.fieldPaths).toContain('items.a.web.check')
    const kept = run({ a: { name: 'AMD Ryzen 7 9850X3D Tray', web: { ...link, keep: true } } }, web)
    expect(kept.cat).toBeUndefined()
  })
  it('only suggests when autoLink is off', () => {
    const r = run({ a: { name: 'AMD Ryzen 7 7700 Tray' } }, web, { autoLink: false })
    expect(r.fields('a')!.web.mapValue.fields.ok.booleanValue).toBe(false)
  })
})

describe('Needs review in the app', () => {
  it('shows suggestions and confirmed links that look wrong, not kept ones', () => {
    expect(webNeedsReview({ web: { id: 1, name: 'x', ok: false } })).toBe(true)
    expect(webNeedsReview({ web: { id: 1, name: 'x', ok: true, check: 'Box and Tray differ' } })).toBe(true)
    expect(webNeedsReview({ web: { id: 1, name: 'x', ok: true, check: 'Box and Tray differ', keep: true } })).toBe(false)
    expect(webNeedsReview({ web: { id: 1, name: 'x', ok: true } })).toBe(false)
    expect(webNeedsReview({})).toBe(false)
  })
})
