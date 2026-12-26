import { describe, expect, it } from 'vitest'
import { BUILD_OFFER_MAX, cheapestHit, giftLine, offerBuildOf, offerCalc, offerCost, offerLinesOf, verdictOf } from '../src/data/offers'
import { finishPatch, putBackPatch, isCurrentOffer, isFinishedOffer, isOffPlanner, offerPosterDone, postStateOf } from '../src/data/logic'
import { canGoTogether, plannerLists } from '../src/data/together'
import { demoPosts } from '../src/data/demo'
import { describe as historyOf } from '../src/data/history'
import type { PriceCategory, PriceItem } from '../src/data/prices'

const hit = (shop: string, price: number, inStock: boolean | null = true) => ({ shop, price, inStock, title: '', url: 'https://x' })
const item = (name: string, alone: number, hits: ReturnType<typeof hit>[] = []): PriceItem =>
  ({ id: name, name, in: alone, alone, warranty: null, company: '', mkt: { at: 1, name, ours: alone, hits, shops: [] } }) as PriceItem
const cats: PriceCategory[] = [{ id: 'cpu', name: 'CPU', order: 0, items: [
  item('Ryzen 5 7600', 9000, [hit('A', 9200), hit('B', 8800, false), hit('C', 8900)]),
  item('B650M', 7000, [hit('A', 7100)]),
  item('Pad', 300),
] }]

describe('offer calculation', () => {
  it('takes the cheapest in-stock competitor price', () => {
    expect(cheapestHit(cats[0].items[0])?.price).toBe(8900)
    expect(cheapestHit(cats[0].items[2])).toBeNull()
  })
  it('adds up list and competitor prices', () => {
    const c = offerCalc([{ name: 'Ryzen 5 7600', price: '9,000' }, { name: 'B650M ', price: '' }], cats)
    expect(c.total).toBe(16000)
    expect(c.market).toBe(16000)
    expect(c.found).toBe(2)
  })
  it('has no competitor total while an item is not found', () => {
    const c = offerCalc([{ name: 'Ryzen 5 7600', price: '9000' }, { name: 'Pad', price: '300' }], cats)
    expect(c.total).toBe(9300)
    expect(c.market).toBeNull()
    expect(c.found).toBe(1)
  })
  it('compares the offer price', () => {
    expect(verdictOf(15000, { total: 16000, market: 16000 })).toMatchObject({ saving: 1000, savingPct: 6.3, vsMarket: -1000, tone: 'good' })
    expect(verdictOf(16400, { total: 16000, market: 16000 }).tone).toBe('close')
    expect(verdictOf(17000, { total: 16000, market: 16000 }).tone).toBe('high')
    expect(verdictOf(15000, { total: 16000, market: null }).tone).toBe('unknown')
  })
  it('writes the gift line', () => {
    expect(giftLine(1000)).toBe('Free with any order above 1,000 EGP')
  })
})

describe('post state filter', () => {
  it('names where the post of an offer stands', () => {
    const base = { ...demoPosts().find((p) => p.offerType === 'hardware' && p.fbStatus === 'Scheduled')! }
    const free = { ...base, postDate: '', postTime: '', scheduledFor: '', fbPostId: '', fbStatus: 'Waiting for Post date and Post time' }
    expect(postStateOf(base)).toBe('scheduled')
    expect(postStateOf(free)).toBe('time')
    expect(postStateOf({ ...free, postNow: 'yes' })).toBe('scheduled')
    expect(postStateOf({ ...free, feedback: 'Cancel' })).toBe('scheduled')
    expect(postStateOf({ ...free, feedback: '' })).toBe('review')
    expect(postStateOf({ ...free, feedback: 'ignore' })).toBe('skipped')
    expect(postStateOf({ ...base, fbStatus: 'Published' })).toBe('posted')
    expect(postStateOf({ ...base, fbStatus: 'Published', takeDown: 'done' })).toBe('removed')
    expect(postStateOf({ ...free, offer: 'Rejected' })).toBeNull()
    expect(postStateOf({ ...free, offer: '' })).toBe('approval')
  })
})

describe('full PC build offers', () => {
  const pc: PriceCategory[] = [
    { id: 'cpu', name: 'CPU', order: 0, items: [item('Ryzen 5 7600', 9000)] },
    { id: 'case', name: 'Case', order: 1, items: [item('Osiris II', 3000)] },
  ]
  it('turns the products into a PC build with parts by category, more than 3 allowed', () => {
    const names = ['Ryzen 5 7600', 'Osiris II', 'Unknown fan', 'A', 'B']
    const b = offerBuildOf(names.map((name) => ({ name })), pc, 'case')
    expect(b.parts).toHaveLength(5)
    expect(b.parts.slice(0, 3).map((p) => p.slot)).toEqual(['cpu', 'case', 'extra'])
    expect(b.hero).toBe('case')
    expect(offerBuildOf(Array.from({ length: 30 }, (_, i) => ({ name: `x${i}` })), pc).parts).toHaveLength(BUILD_OFFER_MAX)
  })
  it('adds up the cost, and has no total while a cost is missing', () => {
    expect(offerCost([{ name: 'Ryzen 5 7600' }, { name: 'Osiris II' }], pc, { 'cpu/Ryzen 5 7600': 8000, 'case/Osiris II': 2500 })).toEqual({ lines: [8000, 2500], total: 10500 })
    expect(offerCost([{ name: 'Ryzen 5 7600' }, { name: 'Nope' }], pc, { 'cpu/Ryzen 5 7600': 8000 })).toEqual({ lines: [8000, null], total: null })
  })
})

describe('offerLinesOf', () => {
  const item = (name: string) => ({ category: 'x', name, manualPhoto: '', nextPhoto: false })
  it('lists every part of a PC build, not only the first products', () => {
    const parts = ['Case', 'Board', 'CPU', 'RAM', 'SSD'].map((name, i) => ({ slot: `s${i}`, name, qty: name === 'RAM' ? 2 : 1 }))
    const lines = offerLinesOf({ items: [item('Case'), item('Board'), item('CPU')], build: { parts, hero: '' } })
    expect(lines.map((l) => l.name)).toEqual(['Case', 'Board', 'CPU', 'RAM', 'SSD'])
    expect(lines[3].qty).toBe(2)
  })
  it('lists the products when there is no build', () => {
    expect(offerLinesOf({ items: [item('A'), item(' '), item('B')] })).toEqual([{ name: 'A', qty: 1 }, { name: 'B', qty: 1 }])
  })
})

describe('current offers', () => {
  const base = { ...demoPosts()[0], offer: 'Approved' as const, offerType: 'hardware' as const, feedback: '' as const, posterUrl: 'x', photoStatus: 'OK' }
  it('keeps an accepted offer listed at every stage until it is finished', () => {
    for (const p of [base, { ...base, feedback: 'Done' as const }, { ...base, feedback: 'ignore' as const }, { ...base, fbStatus: 'Published' }]) {
      expect(isCurrentOffer(p)).toBe(true)
      expect(isCurrentOffer({ ...p, offerEnded: 5 })).toBe(false)
      expect(isFinishedOffer({ ...p, offerEnded: 5 })).toBe(true)
      expect(isCurrentOffer({ ...p, offerEnded: 0 })).toBe(true)
    }
  })
  it('leaves out offers still waiting or sent back, and plain posters sent from Prices', () => {
    expect(isCurrentOffer({ ...base, offer: '' })).toBe(false)
    expect(isCurrentOffer({ ...base, offer: 'Rejected' })).toBe(false)
    expect(isCurrentOffer({ ...base, offerType: undefined })).toBe(false)
  })
  it('shows the poster once its design is approved', () => {
    expect(offerPosterDone(base)).toBe(false)
    expect(offerPosterDone({ ...base, feedback: 'Done' })).toBe(true)
    expect(offerPosterDone({ ...base, feedback: 'Done', posterUrl: '' })).toBe(false)
    expect(offerPosterDone({ ...base, fbStatus: 'Published' })).toBe(true)
  })
  it('writes finishing and putting back in the history', () => {
    expect(historyOf(base, { offerEnded: 5, offerEndedBy: 'A' })?.act).toBe('offer.finished')
    expect(historyOf(base, { offerEnded: 0, offerEndedBy: '' })?.act).toBe('offer.running')
    const timed = { ...base, feedback: 'Done' as const, postDate: '2026-12-30', postTime: '18:00' }
    expect(historyOf(timed, finishPatch(timed, 'A', 5))).toEqual({ act: 'offer.finished', note: '2026-12-30 18:00 → -' })
  })
  it('takes a post that is not out yet off the schedule when its offer is finished', () => {
    const end = { offerEnded: 5, offerEndedBy: 'A' }
    const done = { ...base, feedback: 'Done' as const, postDate: '', postTime: '', postNow: '' as const, scheduledFor: '', fbStatus: '', igStatus: '', fbPostId: '' }
    const timed = { ...done, postDate: '2026-12-30', postTime: '18:00' }
    // On Facebook's schedule, waiting for its minute in the app, or held back by a Facebook error.
    for (const p of [{ ...timed, fbStatus: 'Scheduled', fbPostId: '1_2', scheduledFor: '2026-12-30 18:00' }, { ...timed, fbStatus: 'Waiting to post at 18:00 from the app' }, { ...timed, fbStatus: 'Facebook error: x' }])
      expect(finishPatch(p, 'A', 5)).toEqual({ ...end, feedback: 'Cancel' })
    // Sent for a new poster while Facebook still holds it.
    expect(finishPatch({ ...timed, feedback: 'Redo', fbStatus: 'Scheduled', fbPostId: '1_2' }, 'A', 5)).toEqual({ ...end, feedback: 'Cancel' })
    // Not approved yet: it is not approved by this, it only loses its time.
    expect(finishPatch({ ...timed, feedback: '' }, 'A', 5)).toEqual({ ...end, postDate: '', postTime: '' })
    // Nothing to take off: no time, already being cancelled, or already out on Facebook or Instagram.
    for (const p of [done, { ...timed, feedback: 'Cancel' as const }, { ...timed, fbStatus: 'Published', fbPostId: '1_2' }, { ...timed, igStatus: 'Posted' }]) expect(finishPatch(p, 'A', 5)).toEqual(end)
  })
  it('hides the website page of a finished offer, and shows it again when put back', () => {
    const out = { ...base, feedback: 'Done' as const, fbStatus: 'Published', fbPostId: '1_2' }
    const end = { offerEnded: 5, offerEndedBy: 'A' }
    for (const webAdd of ['live', 'scheduled', 'waiting', 'asked', 'working', 'failed'] as const) expect(finishPatch({ ...out, webAdd }, 'A', 5)).toEqual({ ...end, webAdd: 'remove', offerWeb: 'yes' })
    // Not on the website, or turned off by someone before: left alone, also when put back.
    for (const webAdd of [undefined, '', 'remove', 'removed'] as const) expect(finishPatch({ ...out, webAdd }, 'A', 5)).toEqual(end)
    // Together with the schedule, in one save.
    expect(finishPatch({ ...out, fbStatus: 'Scheduled', webAdd: 'scheduled' }, 'A', 5)).toEqual({ ...end, webAdd: 'remove', offerWeb: 'yes', feedback: 'Cancel' })
    expect(putBackPatch({ offerWeb: 'yes' })).toEqual({ offerEnded: 0, offerEndedBy: '', webAdd: 'asked', offerWeb: '' })
    expect(putBackPatch({})).toEqual({ offerEnded: 0, offerEndedBy: '' })
  })
  it('leaves the post of a finished offer out of the Planner until the offer is put back', () => {
    const done = { ...base, feedback: 'Done' as const, postDate: '', postTime: '', scheduledFor: '', fbStatus: '', igStatus: '', fbPostId: '', posterUrl: `https://drive.google.com/file/d/${'A'.repeat(33)}/view` }
    const over = { ...done, offerEnded: 5 }
    expect(plannerLists([done]).waiting).toHaveLength(1)
    expect(canGoTogether(done)).toBe(true)
    expect(plannerLists([over])).toEqual({ waiting: [], coming: [] })
    expect(canGoTogether(over)).toBe(false)
    expect(isOffPlanner({ ...over, feedback: 'Cancel', postDate: '2026-12-30', postTime: '18:00', fbStatus: 'Scheduled', fbPostId: '1_2' })).toBe(true)
    expect(plannerLists([{ ...over, offerEnded: 0 }]).waiting).toHaveLength(1)
    // Still on the schedule (finished before this was so): it stays in view, so it does not go out unseen.
    expect(plannerLists([{ ...over, postDate: '2026-12-30', postTime: '18:00', fbStatus: 'Scheduled', fbPostId: '1_2' }]).coming).toHaveLength(1)
    // A post that is out stays where it is.
    expect(isOffPlanner({ ...over, fbStatus: 'Published' })).toBe(false)
  })
})
