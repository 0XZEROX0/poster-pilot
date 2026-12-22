import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { commentDueNow, defaultLinkOf, productLinks } from '../src/data/commentLink'
import { buildCaption } from '../src/data/logic'
import { togetherCaption } from '../src/data/together'
import type { PriceCategory } from '../src/data/prices'
import type { Post } from '../src/data/types'

const item = (name: string) => ({ category: 'X', name, manualPhoto: '', nextPhoto: false })
const post = (over: Partial<Post>): Post => ({ id: 'p', order: 1, items: [item('CPU A')], company: '', priceBefore: '50,000', priceAfter: '', style: '', details: '', posterUrl: 'x', photoStatus: 'OK', feedback: '', postDate: '', postTime: '', scheduledFor: '', caption: '', captionStyle: '', fbStatus: '', igStatus: '', fbPostId: '', createdAt: 0, ...over })
const templates = [{ name: 'Default', text: '🔵 {name}\n🟠 {price} EGP\nwww.static-eg.com' }]
const parts = ['CPU A', 'Board B', 'RAM C', '650W PSU', 'Case E'].map((name, i) => ({ slot: `s${i}`, name, qty: name === 'RAM C' ? 2 : 1 }))
const build = post({ items: parts.slice(0, 3).map((p) => item(p.name)), build: { parts, hero: '' } })
const wanted = '🔵 CPU A\n🟠 Board B\n🔵 2x RAM C\n🟠 650W PSU\n🔵 Case E\n🟠 50,000 EGP\nwww.static-eg.com'

const row = (p: Post, over: object = {}) => ({ row_number: p.id, 'Item 1': p.items[0]?.name, 'Item 2': p.items[1]?.name, 'Item 3': p.items[2]?.name, 'Build parts': p.build ? JSON.stringify(p.build.parts) : '', 'Price before': p.priceBefore, Caption: p.caption, ...over })
const DateTime = { now: () => ({ setZone: () => ({ plus: () => 0, minus: () => 0 }) }), fromFormat: () => ({ isValid: true, valueOf: () => 1, toFormat: () => '2099-01-01 10:00' }) }
/** Runs a scheduler Code node on these rows. */
const run = (file: string, rows: object[]) => new Function('$', '$input', 'DateTime', fs.readFileSync(file, 'utf8'))(
  () => ({ all: () => rows.map((json) => ({ json })) }), { all: () => templates.map((t) => ({ json: { Template: t.name, 'Caption text': t.text } })) }, DateTime) as { json: Record<string, any> }[]

describe('captions with more than one product', () => {
  it('lists every part of a build, one per line with the balls in turn', () => {
    expect(buildCaption(build, templates)).toBe(wanted)
    expect(buildCaption(post({ items: [item('A'), item('B')] }), [{ name: 'Default', text: 'Offer {name}' }])).toBe('Offer 🔵 A\n🟠 B')
    expect(buildCaption(post({}), templates)).toBe('🔵 CPU A\n🟠 50,000 EGP\nwww.static-eg.com')
  })
  it('the engine writes the same caption, and replaces its own old one', () => {
    const f = 'n8n/captions/build-missing-captions.js'
    expect(run(f, [row(build)])[0].json.caption).toBe(wanted)
    expect(run(f, [row(build, { Caption: '🔵 CPU A + Board B + RAM C\n🟠 50,000 EGP\nwww.static-eg.com' })])[0].json.caption).toBe(wanted)
    expect(run(f, [row(build, { Caption: wanted }), row(build, { Caption: 'My own words' })])).toEqual([])
  })
  it('the change check leaves a good caption, and a scheduled post with the old one, alone', () => {
    const f = 'n8n/attime/find-changed-posts.js'
    const r = { 'Image link': 'https://drive.google.com/file/d/A/view', 'Photo status': 'OK' }
    const old = '🔵 CPU A + Board B + RAM C\n🟠 50,000 EGP\nwww.static-eg.com'
    expect(run(f, [row(build, { ...r, Caption: wanted })])).toEqual([])
    const onFb = { ...r, 'FB post id': '1', 'Scheduled for': '2099-01-01 10:00', 'Scheduled price': '|50000', 'Scheduled image': 'A', Feedback: 'Done' }
    expect(run(f, [row(build, { ...onFb, Caption: old })])).toEqual([])
    expect(run(f, [row(build, { ...onFb, Caption: old.replace('50,000', '49,000') })])).toHaveLength(1)
    expect(run(f, [row(build, { ...r, Caption: old })])[0].json.upd?.Caption ?? '').toBe(wanted)
  })
  it('posted together, two builds with the same last part both keep it', () => {
    const b = { ...build, id: 'q', build: { hero: '' as const, parts: parts.map((p, i) => (i ? p : { ...p, name: 'CPU Z' })) } }
    const text = togetherCaption([build, b], templates)
    expect(text.match(/Case E/g)).toHaveLength(2)
    expect(text.match(/www\.static-eg\.com/g)).toHaveLength(1)
  })
})

describe('the first comment by default', () => {
  const cats = [{ id: 'cpu', name: 'CPU', items: [
    { id: '1', name: 'CPU  A', web: { id: 5, ok: true, url: 'https://static-eg.com/a' } }, { id: '2', name: 'Board B', web: { id: 6, ok: true, url: 'https://static-eg.com/b' } }, { id: '3', name: 'RAM C', web: { id: 7, ok: false, url: 'x' } },
  ] }] as unknown as PriceCategory[]
  it('takes the only product page, or the offer page', () => {
    expect(defaultLinkOf(post({}), productLinks(post({}), cats).own)).toBe('https://static-eg.com/a')
    const two = post({ items: [item('CPU A'), item('Board B')] })
    expect(defaultLinkOf(two, productLinks(two, cats).own)).toBe('')
    expect(defaultLinkOf({ ...two, webAdd: 'live', webLink: 'https://static-eg.com/offer' }, productLinks(two, cats).own)).toBe('https://static-eg.com/offer')
    expect(productLinks(post({ items: [item('PC build')], build: build.build }), cats).parts.map((l) => l.id)).toEqual([5, 6])
  })
  it('is added once the post is approved with its time, unless someone decided', () => {
    const done = post({ feedback: 'Done' })
    const time = { postDate: '2099-01-01', postTime: '10:00' }
    expect(commentDueNow(done, time)).toBe(true)
    expect(commentDueNow(post(time), { feedback: 'Done' })).toBe(true)
    expect(commentDueNow(post({}), time)).toBe(false)
    expect(commentDueNow({ ...done, firstComment: '' }, time)).toBe(false)
    expect(commentDueNow(done, { ...time, firstComment: '' })).toBe(false)
    expect(commentDueNow({ ...done, ...time }, { caption: 'x' })).toBe(false)
  })
})
