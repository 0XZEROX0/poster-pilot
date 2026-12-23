import { describe, expect, it } from 'vitest'
import { applyStep, cleanFields, followUpDue, matchesLead, quietDays, reachable, safeUrl, toLead, waNumber, type Lead, type Step } from '../src/data/leads'

const step = (kind: Step['kind'], at = 0, more: Partial<Step> = {}): Step => ({ at, by: 'u', byName: 'U', kind, note: '', ...more })
const lead = (over: Partial<Lead> = {}): Lead => toLead('L1', { name: 'Sara', phone: '01001234567', username: '', chatUrl: '', platform: 'whatsapp', seller: 'Mona', category: 'Monitor', product: 'Samsung G5', date: '2026-12-01', status: 'new', nextOn: '', notes: '', createdAt: 1, updatedAt: 1, steps: [step('added', 1)], ...over })

describe('leads', () => {
  it('a status step moves the status, and a closed lead has no follow-up day', () => {
    const l = lead({ nextOn: '2026-12-05' })
    const a = applyStep(l, step('contacted'), '2026-12-07')
    expect(a).toMatchObject({ status: 'new', closed: false, nextOn: '2026-12-07' })
    expect(applyStep(l, step('note'))).toMatchObject({ nextOn: '2026-12-05' })
    const b = applyStep(l, step('status', 2, { status: 'won' }), '2026-12-09')
    expect(b).toMatchObject({ status: 'won', closed: true, nextOn: '' })
    expect(b.steps).toHaveLength(2)
  })
  it('knows when a follow-up is due', () => {
    expect(followUpDue({ nextOn: '2026-12-04', closed: false }, '2026-12-04')).toBe(true)
    expect(followUpDue({ nextOn: '2026-12-03', closed: false }, '2026-12-04')).toBe(true)
    expect(followUpDue({ nextOn: '2026-12-05', closed: false }, '2026-12-04')).toBe(false)
    expect(followUpDue({ nextOn: '', closed: false }, '2026-12-04')).toBe(false)
    expect(followUpDue({ nextOn: '2026-12-01', closed: true }, '2026-12-04')).toBe(false)
  })
  it('counts the quiet days since the last step', () => {
    const at = new Date('2026-12-01T12:00:00+02:00').getTime()
    expect(quietDays({ steps: [step('added', at)], createdAt: at }, '2026-12-04')).toBe(3)
    expect(quietDays({ steps: [step('added', at)], createdAt: at }, '2026-12-01')).toBe(0)
  })
  it('a lead needs a number, a username or a real chat link', () => {
    expect(reachable({ phone: '', username: '', chatUrl: '' })).toBe(false)
    expect(reachable({ phone: '', username: 'sara.m', chatUrl: '' })).toBe(true)
    expect(reachable({ phone: '', username: '', chatUrl: 'https://www.facebook.com/messages/t/1' })).toBe(true)
    expect(reachable({ phone: '', username: '', chatUrl: 'javascript:alert(1)' })).toBe(false)
    expect(safeUrl('javascript:alert(1)')).toBe('')
    expect(safeUrl(' https://m.me/x ')).toBe('https://m.me/x')
  })
  it('searches names, usernames, products, notes and number digits', () => {
    const l = lead({ username: 'sara.m', notes: 'wants black', steps: [step('added'), step('reply', 1, { note: 'after salary' })] })
    expect(matchesLead(l, 'samsung')).toBe(true)
    expect(matchesLead(l, 'sara.m')).toBe(true)
    expect(matchesLead(l, 'salary')).toBe(true)
    expect(matchesLead(l, '1234567')).toBe(true)
    expect(matchesLead(l, 'laptop')).toBe(false)
  })
  it('reads unknown values safely and trims fields', () => {
    const l = toLead('x', { platform: 'fax', status: 'maybe', steps: [{ kind: 'weird' }] })
    expect(l.platform).toBe('other')
    expect(l.status).toBe('new')
    expect(l.steps[0].kind).toBe('note')
    const f = cleanFields({ ...lead(), name: ` ${'a'.repeat(200)} `, status: 'lost', nextOn: '2026-12-09' })
    expect(f.name).toHaveLength(120)
    expect(f.nextOn).toBe('')
    expect(waNumber('0100 123 4567')).toBe('201001234567')
  })
  it('reads what the website saved about an unfinished checkout', () => {
    const d = { name: 'Omar', phone: '01001234567', platform: 'website', status: 'new', email: 'o@x.com', address: 'Alexandria', cart: 'RTX 5060 × 1', total: 24500, delivery: '', orderId: 0, steps: [] }
    const l = toLead('C7', d, true)
    expect(l.checkout).toEqual({ email: 'o@x.com', address: 'Alexandria', cart: 'RTX 5060 × 1', total: 24500, delivery: '', orderId: 0 })
    expect(matchesLead(l, 'rtx 5060')).toBe(true)
    expect(matchesLead(l, 'o@x.com')).toBe(true)
    expect(toLead('L1', d).checkout).toBeNull()
    // Saving the form never writes the website's part back.
    expect(cleanFields(l)).not.toHaveProperty('checkout')
  })
})
