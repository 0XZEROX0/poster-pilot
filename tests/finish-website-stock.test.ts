// Finishing an offer marks its public website page out of stock instead of hiding it (asked 2026-12-31). Runs the real
// Code nodes of "Static OS - Offer to website": plan -> build -> the website's answer -> result.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { webAskFor, webOn, webStateOf } from '../src/data/logic'

const rd = (f: string) => readFileSync(`n8n/offerweb/${f}`, 'utf8')
const at = (iso: string) => ({ isValid: true, toMillis: () => Date.parse(iso), toUTC: () => ({ toFormat: () => iso }), toFormat: () => iso })
const DateTime = { fromFormat: (s: string) => at(`${s.replace(' ', 'T')}:00Z`), now: () => at('2026-12-31T00:00:00Z') }
const enc = (v: unknown): object => typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'boolean' ? { booleanValue: v }
  : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : v && typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } } : { stringValue: v }
const LIVE = { webProductId: 9, webLive: true, webAt: '2026-12-01 10:00', fbStatus: 'Published', feedback: 'Done', items: [{ name: 'A', category: 'CPU' }], priceAfter: '100', posterUrl: 'https://drive.google.com/file/d/abcdefghijklmnopqrstuvwx/view' }

type Job = { kind: string; call: boolean; body: Record<string, unknown> }
function run(post: Record<string, unknown>, answer: Record<string, unknown>) {
  const input = [{ json: { document: { name: 'x/posts/p1', updateTime: 't', fields: Object.fromEntries(Object.entries({ ...LIVE, ...post }).map(([k, v]) => [k, enc(v)])) } } }]
  const planned = new Function('$input', 'DateTime', rd('plan.js'))({ all: () => input }, DateTime) as { json: { posts: object[] } }[]
  if (!planned.length) return null
  const nodes: Record<string, object[]> = { Plan: [planned[0].json], 'Claim posts': [{}], 'Read brands': [] }
  const $ = (n: string) => { const r = nodes[n] ?? []; return { first: () => ({ json: r[0] }), all: () => r.map((json) => ({ json })) } }
  const job = (new Function('$', 'DateTime', readFileSync('n8n/webpage/web_category.js', 'utf8') + rd('build.js'))($, DateTime) as { json: Job }[])[0].json
  const done = new Function('$json', '$now', rd('result.js'))({ ...job, answer }, { setZone: () => ({ toFormat: () => 'now' }) }) as { json: { state: string } }
  return { job, state: done.json.state }
}
const OUT = { id: 9, status: 'publish', stock_status: 'outofstock' }, IN = { id: 9, status: 'publish', stock_status: 'instock' }, DRAFT = { id: 9, status: 'draft', stock_status: 'instock' }

describe('finishing an offer on the website', () => {
  it('marks a public page out of stock and leaves it public', () => {
    const r = run({ webAdd: 'remove', offerEnded: 5 }, OUT)!
    expect(r.job.body).toEqual({ manage_stock: false, stock_status: 'outofstock' })
    expect(r.state).toBe('soldout')
  })
  it('does so too when the page went live by itself and the engine has not noted it yet', () => {
    expect(run({ webAdd: 'remove', offerEnded: 5, webLive: false }, OUT)!.job.kind).toBe('soldout')
  })
  it('tries again when a run stopped half way', () => {
    expect(run({ webAdd: 'working', webJob: 'soldout', webTry: 1, offerEnded: 5 }, OUT)!.job.kind).toBe('soldout')
  })
  it('hides a page that is not public yet', () => {
    const r = run({ webAdd: 'remove', offerEnded: 5, webLive: false, fbStatus: 'Scheduled', webAt: '2099-01-01 10:00' }, DRAFT)!
    expect(r.job.body).toEqual({ status: 'draft' })
    expect(r.state).toBe('removed')
  })
  it('still hides the page when the website option is turned off', () => {
    expect(run({ webAdd: 'remove' }, DRAFT)!.job.body).toEqual({ status: 'draft' })
  })
  it('puts it back in stock with the offer, and never while the offer is finished', () => {
    const back = run({ webAdd: 'asked', offerEnded: 0 }, IN)!
    expect(back.job.body.stock_status).toBe('instock')
    expect(back.state).toBe('live')
    const over = run({ webAdd: 'asked', offerEnded: 5 }, OUT)!
    expect(over.job.body.stock_status).toBe('outofstock')
    expect(over.state).toBe('soldout')
  })
  it('is left alone by later edits, and says where it stands', () => {
    expect(webOn({ webAdd: 'soldout' })).toBe(false)
    expect(webAskFor({ webAdd: 'soldout' }, { priceAfter: '1' })).toBeUndefined()
    expect(webStateOf({ webAdd: 'soldout' })?.text).toBe('Out of stock on the website')
  })
})
