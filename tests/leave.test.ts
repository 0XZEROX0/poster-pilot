import { describe, expect, it } from 'vitest'
import { askProblem, balanceOf, banksOf, earliestFor, leaveYear, toRules, workDays, DEFAULT_RULES } from '../src/data/leave'
import type { Leave } from '../src/data/staff'
import type { Person } from '../src/data/hr'

const L = (over: Partial<Leave>): Leave => ({ id: Math.random().toString(36), uid: 'a', name: 'A', from: '2026-12-01', to: '2026-12-01', kind: 'annual', days: 1, why: '', state: 'ok', at: 1, ...over })
const R = { ...DEFAULT_RULES, people: {} }

describe('Leave balances', () => {
  it('takes casual days out of annual too, so both together never pass annual', () => {
    const list = [L({ kind: 'casual', days: 3 }), L({ kind: 'annual', days: 5 }), L({ kind: 'sick', days: 2 })]
    const b = balanceOf(list, 'a', R, '2026-12-10')
    expect(b.used).toEqual({ annual: 5, casual: 3, sick: 2 })
    expect(b.left).toEqual({ annual: 13, casual: 7, sick: 13 })
  })
  it('limits casual by what is left of annual', () => {
    const b = balanceOf([L({ kind: 'annual', days: 18 })], 'a', R, '2026-12-10')
    expect(b.left.annual).toBe(3)
    expect(b.left.casual).toBe(3)
    const all = balanceOf([L({ kind: 'casual', days: 10 }), L({ kind: 'annual', days: 11 })], 'a', R, '2026-12-10')
    expect(all.left).toMatchObject({ annual: 0, casual: 0 })
  })
  it('counts waiting requests apart, and only this leave year', () => {
    const list = [L({ kind: 'casual', days: 2, state: 'pending' }), L({ kind: 'annual', days: 4, from: '2025-12-30', to: '2026-01-02' }), L({ kind: 'annual', days: 3, state: 'no' }), L({ uid: 'b', days: 9 })]
    const b = balanceOf(list, 'a', R, '2026-06-01')
    expect(b.used.annual).toBe(0)
    expect(b.waiting.casual).toBe(2)
    expect(b.free).toMatchObject({ annual: 19, casual: 8 })
  })
  it('uses one person\'s own numbers when set', () => {
    const r = toRules({ annual: 21, casual: 10, sick: 15, people: { a: { annual: 30 }, b: { casual: 40 } } })
    expect(banksOf(r, 'a')).toEqual({ annual: 30, casual: 10, sick: 15 })
    expect(banksOf(r, 'b').casual).toBe(21)
  })
  it('works out the leave year from its start day', () => {
    expect(leaveYear('01-01', '2026-11-30')).toEqual({ from: '2026-01-01', to: '2027-01-01' })
    expect(leaveYear('07-01', '2026-03-10')).toEqual({ from: '2025-07-01', to: '2026-07-01' })
    expect(leaveYear('07-01', '2026-07-01')).toEqual({ from: '2026-07-01', to: '2027-07-01' })
  })
  it('needs notice: casual 1 day, annual 1 week, sick none', () => {
    const b = balanceOf([], 'a', R, '2026-12-01')
    expect(earliestFor(R, 'casual', '2026-12-01')).toBe('2026-12-02')
    expect(askProblem(R, b, 'casual', '2026-12-01', 1, '2026-12-01')).toBe('notice')
    expect(askProblem(R, b, 'casual', '2026-12-02', 1, '2026-12-01')).toBeNull()
    expect(askProblem(R, b, 'annual', '2026-12-07', 1, '2026-12-01')).toBe('notice')
    expect(askProblem(R, b, 'annual', '2026-12-08', 5, '2026-12-01')).toBeNull()
    expect(askProblem(R, b, 'sick', '2026-11-25', 1, '2026-12-01')).toBeNull()
    expect(askProblem(R, b, 'sick', '2026-11-23', 1, '2026-12-01')).toBe('notice')
    expect(askProblem(R, b, 'casual', '2026-12-02', 11, '2026-12-01')).toBe('over')
    expect(askProblem(R, b, 'unpaid', '2026-12-02', 40, '2026-12-01')).toBeNull()
  })
  it('counts only working days of a request', () => {
    const p: Person = { name: 'A', plans: [{ from: '2026-01-01', days: { 0: { s: '10:00', e: '18:00' }, 1: { s: '10:00', e: '18:00' }, 2: { s: '10:00', e: '18:00' }, 3: { s: '10:00', e: '18:00' }, 4: { s: '10:00', e: '18:00' }, 5: null, 6: { s: '10:00', e: '18:00' } } }], dates: {} }
    // Thu 3 Dec to Sat 5 Dec 2026: Friday is a day off.
    expect(workDays(p, '2026-12-03', '2026-12-05')).toBe(2)
    expect(workDays(undefined, '2026-12-03', '2026-12-05')).toBe(3)
  })
  it('reads stored rules safely', () => {
    expect(toRules(undefined)).toMatchObject({ annual: 21, casual: 10, casualNotice: 1, annualNotice: 7, yearStart: '01-01' })
    expect(toRules({ annual: 'x', yearStart: '13-40', people: { a: { sick: 'no' } } })).toMatchObject({ annual: 21, yearStart: '01-01', people: {} })
  })
})
