import { describe as group, expect, it } from 'vitest'
import { ACTIVITY_ACTS, actText, matches, placeOf, PLACES, sectionOf, sectionsOf, toRow } from '../src/data/activity'
import { asRole, BUILT_IN, PERM_GROUPS } from '../src/data/team'
import fs from 'fs'

const ts = (ms: number) => ({ toMillis: () => ms })

group('activity rows', () => {
  it('turns a post history line into a row that can open the post', () => {
    const r = toRow('log', 'a1', { postId: 'p9', at: ts(5), by: 'u1', byName: 'Mona', act: 'offer.approved', title: 'Board B' })
    expect(r).toMatchObject({ id: 'log/a1', at: 5, who: 'Mona', kind: 'person', app: 'posters', act: 'offer.approved', what: 'Board B', postId: 'p9' })
    expect(actText(r.act)).toBe('Offer approved')
  })
  it('names the engine and the website', () => {
    expect(toRow('log', 'a', { by: 'system', act: 'fb.scheduled', at: ts(1) })).toMatchObject({ who: 'System', kind: 'system' })
    expect(toRow('log', 'a', { by: 'system', act: 'prices.checked', at: ts(1) }).app).toBe('engine')
    const w = toRow('priceLog', 'b', { by: 'website', byName: 'Website', act: 'edit', name: 'i5', cat: 'cpu', changes: [{ f: 'out', from: 'In stock', to: 'Out of stock' }], at: ts(2) })
    expect(w).toMatchObject({ who: 'Website', kind: 'website', app: 'prices', act: 'price.edit', what: 'i5', changes: [{ f: 'Stock', from: 'In stock', to: 'Out of stock' }] })
    expect(toRow('activity', 'c', { by: 'website', app: 'website', act: 'website.sent', what: 'i5', at: ts(3) })).toMatchObject({ app: 'website', kind: 'website' })
  })
  it('filters by person, kind, app, action and words', () => {
    const r = toRow('activity', 'c', { by: 'u2', byName: 'Ali', app: 'builder', act: 'quote.discount', what: 'Mona', note: '500 EGP', at: ts(3) })
    const f = { who: '', app: '', act: '', search: '' }
    expect(matches(r, f)).toBe(true)
    expect(matches(r, { ...f, who: 'u2' })).toBe(true)
    expect(matches(r, { ...f, who: 'u3' })).toBe(false)
    expect(matches(r, { ...f, who: 'kind:system' })).toBe(false)
    expect(matches(r, { ...f, app: 'prices' })).toBe(false)
    expect(matches(r, { ...f, act: 'quote.discount' })).toBe(true)
    expect(matches(r, { ...f, search: 'ali 500' })).toBe(true)
    expect(matches(r, { ...f, search: 'extra discount mona' })).toBe(true)
    expect(matches(r, { ...f, search: 'ryzen' })).toBe(false)
  })
  it('allows in the database rules every action the app writes', () => {
    const rules = fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8')
    for (const act of Object.values(ACTIVITY_ACTS).flat()) expect(rules).toContain(`'${act}'`)
  })
})

group('activity by place', () => {
  it('splits post lines between Designer, Planner and Website', () => {
    expect(placeOf({ app: 'posters', act: 'offer.approved' })).toBe('designer')
    expect(placeOf({ app: 'posters', act: 'poster.built' })).toBe('designer')
    expect(placeOf({ app: 'posters', act: 'fb.published' })).toBe('planner')
    expect(sectionOf({ app: 'posters', act: 'fb.published' })).toBe('Posting')
    expect(sectionOf({ app: 'posters', act: 'story.ig' })).toBe('Stories')
    expect(placeOf({ app: 'posters', act: 'website.live' })).toBe('website')
  })
  it('puts the competitor price check under Prices and hand-started runs under Engine', () => {
    expect(placeOf({ app: 'engine', act: 'prices.checked' })).toBe('prices')
    expect(sectionOf({ app: 'engine', act: 'prices.checked' })).toBe('Competitor prices')
    expect(placeOf({ app: 'settings', act: 'engine.run' })).toBe('engine')
    expect(sectionOf({ app: 'prices', act: 'price.cat.rename' })).toBe('Categories')
    expect(sectionOf({ app: 'prices', act: 'price.bulk.edit' })).toBe('Changed together')
    expect(sectionOf({ app: 'hr', act: 'hr.penalty_removed' })).toBe('Penalties')
  })
  it('shows website page changes under Prices with their own words', () => {
    for (const act of ['website.page', 'website.page.failed', 'website.photos', 'website.seo', 'website.text']) {
      expect(placeOf({ app: 'prices', act })).toBe('prices')
      expect(sectionOf({ app: 'prices', act })).toBe('Website pages')
      expect(actText(act)).not.toBe(act)
    }
  })
  it('gives every action the app writes a place, and a section where the place has sections', () => {
    for (const [app, acts] of Object.entries(ACTIVITY_ACTS)) for (const act of acts) {
      const place = placeOf({ app: app as never, act })
      expect(PLACES).toContain(place)
      if (sectionsOf(place).length) expect(sectionOf({ app: app as never, act }), act).not.toBe('')
    }
  })
  it('filters by place and section', () => {
    const r = toRow('costLog', 'x', { by: 'u1', byName: 'Ali', name: 'i5', at: ts(1) })
    const f = { who: '', app: '', act: '', search: '' }
    expect(matches(r, { ...f, place: 'prices' })).toBe(true)
    expect(matches(r, { ...f, place: 'prices', section: 'Costs' })).toBe(true)
    expect(matches(r, { ...f, place: 'prices', section: 'Categories' })).toBe(false)
    expect(matches(r, { ...f, place: 'hr' })).toBe(false)
  })
  it('is its own permission, in People and system, given to older roles that could open the log', () => {
    expect(PERM_GROUPS.find((g) => g.id === 'people')?.perms).toContain('activity.where')
    expect(BUILT_IN.find((r) => r.id === 'member')?.perms).not.toContain('activity.where')
    expect(asRole('r1', { name: 'Old', perms: ['activity.view'], v: 20 })?.perms).toContain('activity.where')
    expect(asRole('r2', { name: 'Old', perms: ['offers.view'], v: 20 })?.perms).not.toContain('activity.where')
  })
})
