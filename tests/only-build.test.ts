import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { diff, onlyBuildPending, webPending, type PriceItem } from '../src/data/prices'
import { PERM_GROUPS, PERMS } from '../src/data/team'

const web = { id: 11032, name: 'GIGABYTE GeForce RTX 3050 WINDFORCE OC V2 6G', ok: true, price: 16500, sale: null, stock: 'instock' } as NonNullable<PriceItem['web']>
const item = (over: Partial<PriceItem> = {}): PriceItem => ({ id: 'g1', name: 'Gigabyte RTX 3050 Windforce OC V2 6G', in: 16000, alone: 16500, online: 16500, warranty: 3, company: 'Gigabyte', web, ...over })

// Runs one n8n Code node file with the nodes it reads ($('Name')) given as lists of json.
const run = (file: string, nodes: Record<string, unknown[]>, input: unknown[] = [], sd: Record<string, unknown> = {}) => {
  const code = fs.readFileSync('n8n/website/' + file, 'utf8')
  const $ = (name: string) => ({ all: () => (nodes[name] ?? []).map((json) => ({ json })), first: () => ({ json: (nodes[name] ?? [])[0] }), isExecuted: true })
  const fn = new Function('$', '$input', '$execution', '$getWorkflowStaticData', '$json', code)
  return (fn($, { all: () => input.map((json, i) => ({ json, pairedItem: { item: i } })) }, { mode: 'manual' }, () => sd, {}) as { json: Record<string, unknown> }[]).map((x) => x.json)
}
const fsv = (v: unknown): unknown => {
  if (v === null || v === undefined) return { nullValue: null }
  if (typeof v === 'string') return { stringValue: v }
  if (typeof v === 'boolean') return { booleanValue: v }
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }
  return { mapValue: { fields: Object.fromEntries(Object.entries(v as object).map(([k, x]) => [k, fsv(x)])) } }
}
const listOf = (items: Record<string, unknown>) => ({ documents: [{ name: 'x/prices/gpu', fields: { items: fsv(items) } }] })

describe('Only build', () => {
  it('waits to be sent only when it differs from the website, and never for an untouched product', () => {
    expect(onlyBuildPending(item())).toBe(false)
    expect(onlyBuildPending(item({ onlyBuild: true }))).toBe(true)
    expect(onlyBuildPending(item({ onlyBuild: true, web: { ...web, onlyBuild: true } }))).toBe(false)
    expect(onlyBuildPending(item({ web: { ...web, onlyBuild: true } }))).toBe(true)
    expect(webPending(item({ onlyBuild: true }))).toEqual(['onlyBuild'])
    expect(webPending(item({ web: { ...web, onlyBuild: false } }))).toEqual([])
  })

  it('writes a history line', () => {
    expect(diff(item(), { onlyBuild: true })).toEqual([{ f: 'onlyBuild', from: 'No', to: 'Yes' }])
    expect(diff(item({ onlyBuild: true }), { onlyBuild: undefined })).toEqual([{ f: 'onlyBuild', from: 'Yes', to: 'No' }])
  })

  it('has its own permission in the Website section and in firestore.rules', () => {
    expect(PERMS).toContain('prices.onlybuild')
    expect(PERM_GROUPS.flatMap((g) => g.sections.flatMap((s) => s.perms))).toContain('prices.onlybuild')
    expect(fs.readFileSync('firestore.rules', 'utf8')).toContain("'prices.onlybuild'")
  })

  it('n8n sync: sends _is_only_build on the product (and on the main product of a page with options)', () => {
    const settings = [{ projectId: 'p', dryRun: false, testNames: '' }]
    const version = [{ fields: { version: { integerValue: '5' } } }]
    const items = {
      a: { name: 'Gigabyte RTX 3050 Windforce OC V2 6G', online: 16500, onlyBuild: true, web: { id: 11032, name: 'x', ok: true, type: 'simple', price: 16500, sale: null, stock: 'instock' } },
      b: { name: 'Untouched product', online: 100, web: { id: 7, name: 'y', ok: true, type: 'simple', price: 100, sale: null, stock: 'instock' } },
      c: { name: 'Ryzen 5 7600 Tray', online: 9000, web: { id: 3, name: 'z', ok: true, type: 'variable', variation: 32, price: 9000, sale: null, stock: 'instock', onlyBuild: true } },
    }
    const plan = run('plan.js', { Settings: settings, 'Read version': version, 'Read price list': [listOf(items)] })
    expect(plan.map((p) => p.pid)).toEqual(['a', 'c'])
    expect(plan[0].want).toMatchObject({ onlyBuild: true })
    expect(plan[1].want).toMatchObject({ onlyBuild: false })
    const read = [
      { id: 11032, type: 'simple', manage_stock: false },
      { id: 31, parent_id: 3, attributes: [{ name: 'Type', option: 'Box' }] },
      { id: 32, parent_id: 3, attributes: [{ name: 'Type', option: 'Tray' }] },
    ]
    const reqs = [{ parent: null }, { parent: 3 }, { parent: 3 }]
    const changes = run('prepare.js', { 'What to send': plan, 'Website reads': reqs, Settings: settings }, read)
    const simple = changes.find((c) => c.pid === 'a')!
    expect(simple.body).toMatchObject({ meta_data: [{ key: '_is_only_build', value: 'yes' }] })
    const meta = changes.find((c) => c.part === 'meta')!
    expect(meta.url).toBe('https://static-eg.com/wp-json/wc/v3/products/3')
    expect(meta.body).toEqual({ meta_data: [{ key: '_is_only_build', value: 'no' }] })
    const batches = run('batch.js', {}, changes)
    expect(batches.find((b) => b.url === 'https://static-eg.com/wp-json/wc/v3/products/batch')!.body).toMatchObject({ update: expect.arrayContaining([expect.objectContaining({ id: 3, meta_data: [{ key: '_is_only_build', value: 'no' }] })]) })
  })

  it('n8n batch: keeps both product fields when warranty and Only build go to the same product', () => {
    const W = 'https://static-eg.com/wp-json/wc/v3/products/3'
    const out = run('batch.js', {}, [
      { method: 'PUT', url: W, body: { meta_data: [{ key: '_warranty', value: '3 Years Warranty' }] } },
      { method: 'PUT', url: W, body: { name: 'New', meta_data: [{ key: '_is_only_build', value: 'yes' }] } },
    ])
    expect(out[0].body).toEqual({ update: [{ id: 3, name: 'New', meta_data: [{ key: '_warranty', value: '3 Years Warranty' }, { key: '_is_only_build', value: 'yes' }] }] })
  })

  it('n8n website to app: reads the website mark, and the app wins while its change is unsent', () => {
    const f = fs.readFileSync('n8n/website/pull-find.js', 'utf8')
    expect(f).toContain("'_is_only_build'")
    const d = fs.readFileSync('n8n/website/pull-decide.js', 'utf8')
    expect(d).toContain('set.onlyBuild = true')
    expect(fs.readFileSync('n8n/website/pull-links.js', 'utf8')).toContain('only: it.onlyBuild === true')
  })
})
