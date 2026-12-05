import { describe, expect, it } from 'vitest'
import { applyStep, asksPrice, lostPatch, cleanReason, followUpDue, matchesFollowUp, newBody, phoneOk, priceGap, reasonText, toFollowUp, type Step } from '../src/data/followups'
import { newBuild, type Line } from '../src/data/builder'

const step = (kind: Step['kind'], at = 0, more: Partial<Step> = {}): Step => ({ at, by: 'u', byName: 'U', kind, note: '', ...more })
const line: Line = { id: 'a', slot: 'gpu', name: 'RTX 4060', qty: 1, warranty: 3, alone: 16500, in: 16500 }
const fu = (over: Record<string, unknown> = {}) => toFollowUp('F1', { name: 'Karim', phone: '01001234567', sales: 'Ahmed', lines: [line], total: 16500, date: '2026-12-05', status: 'new', createdAt: 1, updatedAt: 1, steps: [step('saved', 1)], ...over })

describe('store follow-up', () => {
  it('a new follow-up is made from the builder quote, to call the next day', () => {
    const b = { ...newBuild('Ahmed'), customer: 'x', lines: [line, { ...line, id: 'b', name: '' }] }
    const body = newBody(b, 16500.4, { name: ' Karim ', phone: ' 0100 123 4567 ', note: ' thinking ' }, '2026-12-05')
    expect(body).toMatchObject({ name: 'Karim', phone: '0100 123 4567', sales: 'Ahmed', total: 16500, status: 'new', reason: '', otherPrice: 0, nextOn: '2026-12-06', notes: 'thinking', closed: false, date: '2026-12-05' })
    expect(body.lines).toHaveLength(1)
    expect(body.steps).toHaveLength(1)
    expect(body.steps[0]).toMatchObject({ kind: 'saved', note: 'thinking' })
  })
  it('a status step moves the status, and a closed one has no call day', () => {
    const f = fu({ nextOn: '2026-12-06' })
    expect(applyStep(f, step('called'), '2026-12-08')).toMatchObject({ status: 'new', nextOn: '2026-12-08', closed: false })
    expect(applyStep(f, step('status', 2, { status: 'lost' }), '2026-12-09')).toMatchObject({ status: 'lost', closed: true, nextOn: '' })
    expect(followUpDue({ nextOn: '2026-12-05', closed: false }, '2026-12-05')).toBe(true)
    expect(followUpDue({ nextOn: '2026-12-05', closed: true }, '2026-12-05')).toBe(false)
  })
  it('the price found counts only for a better price or another shop', () => {
    expect(asksPrice('price')).toBe(true)
    expect(asksPrice('store')).toBe(false)
    expect(cleanReason({ reason: 'store', otherPrice: 500, otherShop: 'X' })).toEqual({ reason: 'store', otherPrice: 0, otherShop: '' })
    expect(cleanReason({ reason: 'price', otherPrice: 15000.6, otherShop: ' Sigma ' })).toEqual({ reason: 'price', otherPrice: 15001, otherShop: 'Sigma' })
    expect(reasonText({ reason: 'price', otherPrice: 15000, otherShop: 'Sigma' })).toBe('Found a better price: 15,000 EGP @ Sigma')
    expect(reasonText({ reason: '', otherPrice: 0, otherShop: '' })).toBe('Not known yet')
    expect(priceGap({ total: 16500, otherPrice: 15000 })).toBe(1500)
    expect(priceGap({ total: 16500, otherPrice: 0 })).toBeNull()
  })
  it('Did not buy saves the reason, what they said and the status together', () => {
    const p = lostPatch(fu({ nextOn: '2026-12-06' }), { reason: 'product', otherPrice: 900, otherShop: 'X' }, 'wanted a white case')
    expect(p).toMatchObject({ status: 'lost', closed: true, nextOn: '', reason: 'product', otherPrice: 0, otherShop: '' })
    expect(p.steps.map((s) => s.kind)).toEqual(['saved', 'reply', 'reason', 'status'])
    expect(p.steps[2].note).toBe('Did not find the product they wanted')
    expect(lostPatch(fu(), { reason: 'price', otherPrice: 15000, otherShop: 'Sigma' }, '').steps.map((s) => s.kind)).toEqual(['saved', 'reason', 'status'])
  })
  it('searches names, products, notes and phone digits; reads odd values safely', () => {
    const f = fu({ steps: [step('saved'), step('reply', 1, { note: 'after salary' })] })
    expect(matchesFollowUp(f, 'rtx')).toBe(true)
    expect(matchesFollowUp(f, 'salary')).toBe(true)
    expect(matchesFollowUp(f, '1234567')).toBe(true)
    expect(matchesFollowUp(f, 'laptop')).toBe(false)
    const odd = toFollowUp('x', { status: 'maybe', reason: 'moon', otherPrice: 'a', steps: [{ kind: 'weird' }] })
    expect(odd).toMatchObject({ status: 'new', reason: '', otherPrice: 0 })
    expect(odd.steps[0].kind).toBe('note')
    expect(phoneOk('0100 123 4567')).toBe(true)
    expect(phoneOk('0100')).toBe(false)
  })
})
