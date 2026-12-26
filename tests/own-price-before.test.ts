import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain js shared with the engine
import lib from '../n8n/direct/lib.js'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any
const read = (f: string) => readFileSync(new URL(`../n8n/direct/${f}`, import.meta.url), 'utf8')
const libCode = read('lib.js').replace(/\nif \(typeof module[^\n]*\n?$/, '\n')

/** Runs an engine node's own code the way n8n does, with the given data for the nodes it reads. */
function run(file: string, data: Record<string, Any[]>) {
  const $ = (n: string) => ({ first: () => ({ json: (data[n] ?? [{}])[0] }), all: () => (data[n] ?? []).map((json) => ({ json })) })
  return new Function('$', `${libCode}\n${read(file)}`)($)[0].json
}
const post = (id: string, f: object) => ({ document: { name: `p/posts/${id}`, updateTime: 't', fields: lib.fieldsOf(f) } })
const list = (price: string) => [{ category: 'Case', name: 'Case A', price, company: 'Aero' }]
const lists = (price: string) => [{ found: { name: 'x/catalog/products', fields: lib.fieldsOf({ items: list(price) }) } }]
const items = [{ category: 'Case', name: 'Case A' }]
const written = (out: Any) => { const w = out.writes[0]; return w ? lib.dec({ mapValue: { fields: w.update.fields } }) : null }

describe('Price before typed by a person', () => {
  const reprice = (f: object, from = '3,700', to = '3,900') => written(run('engine-reprice.js', {
    'Plan lists': [{ products: list(to), writes: [] }], 'Read lists': lists(from), 'Read open posts': [post('a', { items, company: 'Aero', ...f })],
  }))
  it('stays when the price list changes', () => {
    expect(reprice({ priceBefore: '4500', ownBefore: true })).toBeNull()
    expect(reprice({ priceBefore: '3700', ownBefore: true })).toBeNull()
    // Typed before the mark existed.
    expect(reprice({ priceBefore: '4500' })).toBeNull()
    // Typed for a product the price list does not have.
    expect(reprice({ priceBefore: '4500', company: '', items: [{ category: 'Case', name: 'Not listed' }] })).toBeNull()
  })
  it('one from the list still follows the list', () => {
    expect(reprice({ priceBefore: '3,700' })?.priceBefore).toBe('3,900')
    expect(reprice({ priceBefore: '3700' })?.priceBefore).toBe('3,900')
    expect(reprice({ priceBefore: '' })?.priceBefore).toBe('3,900')
    expect(reprice({ priceBefore: 'Check item' })?.priceBefore).toBe('3,900')
  })

  const app = (f: object) => written(run('engine-app.js', { 'Find app changes': [post('a', { items, appDirty: true, ...f })], 'Read product list': lists('3,700'), 'Last post': [] }))
  it('is kept and marked by the engine', () => {
    expect(app({ priceBefore: '4500', appEdits: { priceBefore: '4500' } })?.ownBefore).toBe(true)
    const fresh = app({ priceBefore: '4500', appNew: true })
    expect(fresh?.priceBefore ?? '4500').toBe('4500')
    expect(fresh?.ownBefore).toBe(true)
  })
  it('is not lost when only a photo is chosen', () => {
    expect(app({ priceBefore: '4500', ownBefore: true, appEdits: { items } })).not.toHaveProperty('priceBefore')
  })
  it('going back to the list price takes the mark off', () => {
    expect(app({ priceBefore: '3700', ownBefore: true, appEdits: { priceBefore: '3700' } })?.ownBefore).toBe(false)
    expect(app({ priceBefore: '3700', appNew: true })).not.toHaveProperty('ownBefore')
    expect(app({ priceBefore: '', appNew: true })?.priceBefore).toBe('3,700')
  })
})
