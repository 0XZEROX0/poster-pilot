import { describe, expect, it } from 'vitest'
import { buildCaption, canCancelSchedule, hasOffer, marketKey, marketOf, nextFreeSlot, previewUrl, problemOf, stageOf, whenOf, duplicatesOf, matchesSearch, matchesOffer, priceQuery, choicesFor, categoryOf } from '../src/data/logic'
import type { Post } from '../src/data/types'

const post = (over: Partial<Post> = {}): Post => ({
  id: 'p', order: 0, items: [{ category: 'MB', name: 'Asus Prime B650M-A II CSM', manualPhoto: '', nextPhoto: false }],
  company: 'Asus Prime', priceBefore: '6,500', priceAfter: '5,899', style: 'Static', details: '', posterUrl: 'https://x/poster.png',
  photoStatus: 'OK', feedback: '', postDate: '', postTime: '', scheduledFor: '', caption: '', captionStyle: '', fbStatus: '', igStatus: '', fbPostId: '', createdAt: 0, ...over,
})

describe('stageOf', () => {
  it('walks a post through its life', () => {
    expect(stageOf(post({ posterUrl: '', photoStatus: '' }))).toBe('building')
    expect(stageOf(post())).toBe('review')
    expect(stageOf(post({ feedback: 'Redo' }))).toBe('building')
    expect(stageOf(post({ feedback: 'Done' }))).toBe('scheduled')
    expect(stageOf(post({ feedback: 'Done', fbStatus: 'Scheduled' }))).toBe('scheduled')
    expect(stageOf(post({ feedback: 'Done', fbStatus: 'Published' }))).toBe('posted')
    expect(stageOf(post({ feedback: 'ignore' }))).toBe('skipped')
  })
  it('sends problems to Fix', () => {
    expect(stageOf(post({ photoStatus: 'MISSING' }))).toBe('fix')
    expect(problemOf(post({ photoStatus: 'MISSING' }))?.kind).toBe('photo')
    expect(problemOf(post({ photoStatus: 'BACKGROUND NOT FOUND - ADD Summer' }))?.kind).toBe('background')
    expect(problemOf(post({ photoStatus: 'AI ERROR' }))?.kind).toBe('ai')
    expect(problemOf(post({ feedback: 'Done', fbStatus: 'Time must be 15 minutes ahead' }))?.kind).toBe('facebook')
    expect(problemOf(post())).toBeNull()
  })
})

describe('buildCaption', () => {
  const templates = [
    { name: 'Default', text: '🔵 {name}\n🟠 {price} EGP\n{details}\nwww.static-eg.com' },
    { name: 'black friday', text: '🔵 {name}\n❌ قبل: {before} EGP\n✅ دلوقتي: {price} EGP' },
  ]
  it('fills the default template and drops empty lines', () => {
    expect(buildCaption(post(), templates)).toBe('🔵 Asus Prime B650M-A II CSM\n🟠 5,899 EGP\nwww.static-eg.com')
  })
  it('joins items and matches the style without caring about case', () => {
    const p = post({ captionStyle: 'Black Friday', items: [...post().items, { category: 'CPU', name: 'AMD Ryzen 5 7500F Tray', manualPhoto: '', nextPhoto: false }] })
    expect(buildCaption(p, templates)).toBe('🔵 Asus Prime B650M-A II CSM\n🟠 AMD Ryzen 5 7500F Tray\n❌ قبل: 6,500 EGP\n✅ دلوقتي: 5,899 EGP')
  })
  it('drops the before line when there is no real offer', () => {
    expect(buildCaption(post({ captionStyle: 'black friday', priceAfter: '' }), templates)).toBe('🔵 Asus Prime B650M-A II CSM\n✅ دلوقتي: 6,500 EGP')
    expect(hasOffer(post({ priceBefore: '8,900', priceAfter: '9,000' }))).toBe(false)
  })
})

describe('slots', () => {
  it('reads the scheduled time first', () => {
    expect(whenOf(post({ scheduledFor: '2026-11-10 12:00', postDate: '2026-11-11', postTime: '09:00' }))).toEqual({ date: '2026-11-11', time: '09:00' })
    expect(whenOf(post({ scheduledFor: '2026-11-10 12:00', postDate: '2026-11-11', postTime: '09:00', fbStatus: 'Published' }))).toEqual({ date: '2026-11-10', time: '12:00' })
    expect(whenOf(post({ scheduledFor: '2026-11-10 12:00' }))).toEqual({ date: '2026-11-10', time: '12:00' })
    expect(whenOf(post())).toBeNull()
  })
  it('gives the next free slot of five a day from 17:00', () => {
    const now = { date: '2026-11-12', time: '10:00' }
    expect(nextFreeSlot([], now)).toEqual({ date: '2026-11-12', time: '17:00' })
    const taken = ['17:00', '17:15', '17:30', '17:45', '18:00'].map((t) => post({ scheduledFor: `2026-11-12 ${t}` }))
    expect(nextFreeSlot(taken.slice(0, 2), now)).toEqual({ date: '2026-11-12', time: '17:30' })
    expect(nextFreeSlot(taken, now)).toEqual({ date: '2026-11-13', time: '17:00' })
    expect(nextFreeSlot([], { date: '2026-11-12', time: '16:50' })).toEqual({ date: '2026-11-12', time: '17:15' })
  })
})

describe('previewUrl', () => {
  it('turns a Drive link into an image link', () => {
    expect(previewUrl('https://drive.google.com/file/d/1XhnKc3qCu8Aw/view')).toBe('https://lh3.googleusercontent.com/d/1XhnKc3qCu8Aw=w900')
    expect(previewUrl('https://static-eg.com/a.png')).toBe('https://static-eg.com/a.png')
  })
})

describe('sheet status words', () => {
  const base = { id: 'x', order: 1, items: [{ category: 'MB', name: 'Board', manualPhoto: '', nextPhoto: false }], company: '', priceBefore: '100', priceAfter: '', style: 'Static', details: '', posterUrl: 'https://drive.google.com/file/d/A/view', photoStatus: 'OK', feedback: '' as const, postDate: '', postTime: '', scheduledFor: '', caption: '', captionStyle: '', fbStatus: '', igStatus: '', fbPostId: '', createdAt: 0 }
  it('treats a row the engine is working on as building, not as a problem', () => {
    expect(stageOf({ ...base, photoStatus: 'WORKING 2026-11-13T08:00:00.000Z' })).toBe('building')
    expect(stageOf({ ...base, photoStatus: 'PHOTO FOUND' })).toBe('building')
  })
  it('treats a pending redo as building even when the old error is still shown', () => {
    expect(stageOf({ ...base, photoStatus: 'AI ERROR - SEE RUN', feedback: 'Redo', retriedAt: Date.now() })).toBe('building')
    expect(stageOf({ ...base, feedback: 'Redo next image' })).toBe('building')
  })
  it('keeps real problems in Fix', () => {
    expect(stageOf({ ...base, posterUrl: '', photoStatus: 'MISSING' })).toBe('fix')
    expect(stageOf({ ...base, feedback: 'Done', fbStatus: 'Error: 400 - bad' })).toBe('fix')
  })
})

describe('ignoring an error', () => {
  it('hides the problem until its text changes', () => {
    const p = post({ feedback: 'Done', fbStatus: 'Error: 400 - bad', ignoredProblem: 'Error: 400 - bad' })
    expect(problemOf(p)).toBeNull()
    expect(stageOf(p)).toBe('scheduled')
    expect(stageOf({ ...p, fbStatus: 'Error: 500 - other' })).toBe('fix')
  })
  it('parks a post that has no poster', () => {
    expect(stageOf(post({ posterUrl: '', photoStatus: 'MISSING', ignoredProblem: 'MISSING' }))).toBe('skipped')
  })
})

describe('search and duplicates', () => {
  const a = post({ id: 'a', items: [{ category: 'MB', name: 'Board B', manualPhoto: '', nextPhoto: false }] })
  const b = post({ id: 'b', items: [{ category: 'MB', name: 'board  b', manualPhoto: '', nextPhoto: false }, { category: 'CPU', name: 'Chip C', manualPhoto: '', nextPhoto: false }] })
  it('finds posts by words of the item name', () => {
    expect(matchesSearch(b, 'chip board')).toBe(true)
    expect(matchesSearch(a, 'chip')).toBe(false)
    expect(matchesSearch(a, '  ')).toBe(true)
  })
  it('tells an exact repeat from a shared item', () => {
    expect(duplicatesOf(['Board B'], [a, b])).toEqual({ same: [a], partly: [b] })
    expect(duplicatesOf(['Chip C', 'Board B'], [a, b])).toEqual({ same: [b], partly: [a] })
    expect(duplicatesOf(['Other'], [a, b])).toEqual({ same: [], partly: [] })
  })
})

describe('a redo that fails again', () => {
  const stuck = post({ posterUrl: '', photoStatus: 'MISSING', feedback: 'Redo' })
  it('goes back to Fix once the retry has had its time', () => {
    expect(stageOf(stuck)).toBe('fix')
    expect(stageOf({ ...stuck, retriedAt: Date.now() })).toBe('building')
    expect(stageOf({ ...stuck, photoStatus: 'WORKING 2026-11-13T09:00:00Z' })).toBe('building')
  })
  it('leaves a redo of a good poster as building', () => {
    expect(stageOf(post({ feedback: 'Redo' }))).toBe('building')
  })
})

describe('waiting and cancelled posts', () => {
  it('are not problems', () => {
    expect(stageOf(post({ feedback: 'Done', fbStatus: 'Waiting for Post date and Post time' }))).toBe('scheduled')
    expect(stageOf(post({ feedback: '', fbStatus: 'Cancelled' }))).toBe('review')
    const cancelling = post({ feedback: 'Cancel', fbStatus: 'Scheduled', scheduledFor: '2026-11-20 17:00', postDate: '2026-11-20', postTime: '17:00' })
    expect(stageOf(cancelling)).toBe('scheduled')
    expect(whenOf(cancelling)).toBeNull()
  })
})

describe('offers', () => {
  it('holds a post until its offer is approved', () => {
    expect(stageOf(post({ offer: '' }))).toBe('offer')
    expect(stageOf(post({ offer: 'Rejected' }))).toBe('offer')
    expect(stageOf(post({ offer: undefined, appNew: true, posterUrl: '' }))).toBe('offer')
    expect(stageOf(post({ offer: 'Approved', posterUrl: '', photoStatus: '' }))).toBe('building')
  })
  it('treats a post from before offers existed as approved', () => {
    expect(stageOf(post({ offer: undefined }))).not.toBe('offer')
  })
  it('never hides a published post', () => {
    expect(stageOf(post({ offer: '', fbStatus: 'Published' }))).toBe('posted')
  })
})

describe('competitor prices', () => {
  const hit = (price: number) => ({ shop: 'Shop', price, inStock: true, title: 'x', url: 'https://x' })
  const offer = (priceAfter: string, prices: (number | null)[], over: Partial<Post> = {}) => {
    const p = post({ items: prices.map((_, i) => ({ category: '', name: 'Item ' + i, manualPhoto: '', nextPhoto: false })), priceBefore: '50000', priceAfter, offer: '', ...over })
    return { ...p, market: { checkedAt: 1000, key: marketKey(p), shops: ['Shop'], items: prices.map((n, i) => ({ name: 'Item ' + i, best: n === null ? null : hit(n), others: [], similar: [] })) }, ...over }
  }
  it('adds up a bundle and compares it with the offer', () => {
    const v = marketOf(offer('19000', [10000, 10000]))
    expect(v).toMatchObject({ state: 'done', total: 20000, ours: 19000, tone: 'good' })
  })
  it('is amber within 3% above and red beyond', () => {
    expect(marketOf(offer('20500', [10000, 10000]))).toMatchObject({ tone: 'close' })
    expect(marketOf(offer('21000', [10000, 10000]))).toMatchObject({ tone: 'high' })
  })
  it('gives no total when an item was not found', () => {
    expect(marketOf(offer('19000', [10000, null]))).toMatchObject({ state: 'done', tone: 'partial', found: 1, count: 2 })
  })
  it('never counts an out-of-stock price, so an old price cannot turn the offer red', () => {
    const p = offer('24999', [6499, 16250])
    p.market!.items[1].best!.inStock = false
    expect(marketOf(p)).toMatchObject({ state: 'done', tone: 'partial', found: 1, count: 2 })
    p.market!.items[1].best!.inStock = null
    expect(marketOf(p)).toMatchObject({ tone: 'high', total: 22749 })
  })
  it('checks again when the price changes or someone asks', () => {
    const p = offer('19000', [10000, 10000])
    expect(marketOf({ ...p, priceAfter: '18000' }).state).toBe('checking')
    expect(marketOf({ ...p, marketAsk: 2000 }).state).toBe('checking')
    expect(marketOf({ ...p, market: undefined }).state).toBe('checking')
  })
})

describe('offer search by price', () => {
  it('reads typed prices', () => {
    expect(priceQuery('22,000')).toBe(22000)
    expect(priceQuery('22000 EGP')).toBe(22000)
    expect(priceQuery('21.5')).toBe(21500)
    expect(priceQuery('21.5k')).toBe(21500)
    expect(priceQuery('22')).toBe(22000)
    expect(priceQuery('rtx 5060')).toBeNull()
  })
  it('finds offers within 500 EGP, and items as before', () => {
    const p = post({ priceAfter: '21,999' })
    expect(matchesOffer(p, '22,000')).toBe(true)
    expect(matchesOffer(p, '21.5')).toBe(true)
    expect(matchesOffer(p, '22.4')).toBe(true)
    expect(matchesOffer(p, '22.6')).toBe(false)
    expect(matchesOffer(p, '20000')).toBe(false)
    expect(matchesOffer(p, 'prime b650')).toBe(true)
    expect(matchesOffer(post({ items: [{ category: 'GPU', name: 'RTX 5060', manualPhoto: '', nextPhoto: false }], priceAfter: '30,000' }), '5060')).toBe(true)
  })
})

describe('choicesFor', () => {
  const photos = [{ src: 'https://s/a.png', thumb: 'https://s/a-300.png' }]
  const choices = (at: number, name = 'asus prime b650m-a ii csm') => ({ checkedAt: at, asked: at - 1000, items: [{ name, product: 'ASUS PRIME B650M-A II', page: '', photos }] })
  it('gives the website photos found for the same item', () => {
    expect(choicesFor(post({ photoChoices: choices(1_000_000) }), 0, 1_000_000 + 60_000)?.photos).toEqual(photos)
  })
  it('ignores photos found for another name, for a missing item, or more than 6 hours ago', () => {
    expect(choicesFor(post({ photoChoices: choices(1_000_000, 'Other board') }), 0, 1_000_000)).toBeNull()
    expect(choicesFor(post({ photoChoices: choices(1_000_000) }), 1, 1_000_000)).toBeNull()
    expect(choicesFor(post({ photoChoices: choices(1_000_000) }), 0, 1_000_000 + 7 * 3600_000)).toBeNull()
    expect(choicesFor(post(), 0)).toBeNull()
  })
})

describe('versions of one product', () => {
  const names = ['Metaphyuni Metapanda PD98 Jungle Panda', 'Metaphyuni Metapanda PD98 Hurricane Panda']
  const items = names.map((name) => ({ category: 'Acc', name, manualPhoto: '', nextPhoto: false }))
  it('versions picked from website photos keep the price list name and add their own', async () => {
    const { itemName, variantsName } = await import('../src/data/logic')
    const base = 'Metaphyuni Metapanda PD98 Pro'
    const vs = ['Jungle Panda', 'Hurricane Panda', ''].map((label) => ({ category: 'Acc', name: base, manualPhoto: 'x', nextPhoto: false, ...(label ? { label } : {}) }))
    expect(itemName(vs[0])).toBe('Metaphyuni Metapanda PD98 Pro Jungle Panda')
    expect(itemName(vs[2])).toBe(base)
    expect(variantsName({ items: vs, title: base })).toBe('Metaphyuni Metapanda PD98 Pro (Jungle Panda / Hurricane Panda)')
    expect(variantsName({ items: vs, title: '' })).toBe('Metaphyuni Metapanda PD98 Pro (Jungle Panda / Hurricane Panda)')
  })
  it('finds the shared name and what tells the versions apart', async () => {
    const { commonTitle, variantsName } = await import('../src/data/logic')
    expect(commonTitle(names)).toBe('Metaphyuni Metapanda PD98')
    expect(variantsName({ items, title: '' })).toBe('Metaphyuni Metapanda PD98 (Jungle Panda / Hurricane Panda)')
    expect(variantsName({ items, title: 'Metapanda PD98' })).toBe('Metapanda PD98 (Metaphyuni Jungle Panda / Metaphyuni Hurricane Panda)')
  })
  it('uses the versions name in the caption', () => {
    const p = post({ items, variants: true, title: 'Metaphyuni Metapanda PD98 Panda' })
    expect(buildCaption(p, [{ name: 'Default', text: '{name}' }])).toBe('Metaphyuni Metapanda PD98 Panda (Jungle / Hurricane)')
  })
})

describe('categoryOf', () => {
  const item = (category: string, name: string) => ({ slot: 1, category, name, manualPhoto: '', nextPhoto: false })
  it('uses the item category, Bundle for several products, and the product category for versions of one product', () => {
    expect(categoryOf({ items: [item('Monitors', 'MSI G27')] })).toBe('Monitors')
    expect(categoryOf({ items: [item('CPUs', 'Ryzen 5'), item('Motherboards', 'B650')] })).toBe('Bundle')
    expect(categoryOf({ items: [item('Keyboards', 'PD98 Red'), item('Keyboards', 'PD98 Blue')], variants: true })).toBe('Keyboards')
    expect(categoryOf({ items: [item(' ', 'Something')] })).toBe('Other')
  })
})

describe('canCancelSchedule', () => {
  const held = { fbStatus: 'Scheduled', fbPostId: '1_2', postDate: '2026-12-26', postTime: '17:00' }
  it('is possible at every stage while Facebook holds the post', () => {
    for (const over of [{ feedback: 'Done' }, { feedback: 'Redo' }, { feedback: '' }, { feedback: 'ignore' }, { feedback: '', photoStatus: 'WORKING 12:00' }] as Partial<Post>[])
      expect(canCancelSchedule(post({ ...held, ...over }))).toBe(true)
  })
  it('is not offered when there is nothing to cancel', () => {
    expect(canCancelSchedule(post({ ...held, feedback: 'Cancel' }))).toBe(false)
    expect(canCancelSchedule(post({ ...held, feedback: 'Done', fbStatus: 'Published' }))).toBe(false)
    expect(canCancelSchedule(post({ feedback: '', postDate: '2026-12-26', postTime: '17:00' }))).toBe(false)
    expect(canCancelSchedule(post({ feedback: 'Done' }))).toBe(false)
    expect(canCancelSchedule(post({ feedback: 'Done', postDate: '2026-12-26', postTime: '17:00' }))).toBe(true)
  })
})
