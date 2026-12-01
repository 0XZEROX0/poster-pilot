import { describe, expect, it } from 'vitest'
import { cleanPenaltyRules, daysOfPens, lateRule, monthsIn, stepFor, timesBefore, toPenaltyRules, DEFAULT_PENALTY_RULES } from '../src/data/penalties'
import type { Penalty } from '../src/data/hr'

const P = (over: Partial<Penalty>): Penalty => ({ at: 1, by: 'h', byName: 'H', date: '2026-12-01', amount: 1, unit: 'days', reason: '', ...over })

describe('Penalty rules', () => {
  it('starts with the owner\'s rule: absent without notice is 3 days every time', () => {
    const r = toPenaltyRules(undefined)
    const absent = r.list.find((x) => x.when === 'absent')!
    expect(stepFor(absent, 0)).toMatchObject({ warn: false, amount: 3, unit: 'days' })
    expect(stepFor(absent, 5)).toMatchObject({ amount: 3 })
    expect(r.window).toBe(180)
    expect(r.cap).toBe(5)
  })
  it('grows on repeats and keeps the last step after that', () => {
    const late = DEFAULT_PENALTY_RULES.list.find((x) => x.id === 'late15')!
    expect(stepFor(late, 0).warn).toBe(true)
    expect(stepFor(late, 1)).toMatchObject({ amount: 1, unit: 'hours' })
    expect(stepFor(late, 9)).toMatchObject({ amount: 0.5, unit: 'days' })
  })
  it('counts earlier times only inside the window and for the same rule', () => {
    const pens = [P({ rule: 'late30', date: '2026-11-20' }), P({ rule: 'late30', date: '2026-04-01' }), P({ rule: 'absent', date: '2026-11-25' }), P({ date: '2026-11-26' })]
    expect(timesBefore(pens, 'late30', '2026-12-01', 180)).toBe(1)
    expect(timesBefore(pens, 'late30', '2026-12-01', 365)).toBe(2)
  })
  it('lists the months a window touches', () => {
    expect(monthsIn('2026-12-01', 90)).toEqual(['2026-12', '2026-11', '2026-10', '2026-09'])
    expect(monthsIn('2026-01-10', 20)).toEqual(['2026-01', '2025-12'])
  })
  it('finds the late rule for the minutes', () => {
    const r = toPenaltyRules(undefined)
    expect(lateRule(r, 10)?.id).toBe('late15')
    expect(lateRule(r, 16)?.id).toBe('late30')
    expect(lateRule(r, 200)?.id).toBe('late61')
  })
  it('cleans what is saved: quarters, limits, no empty names', () => {
    const r = cleanPenaltyRules({ window: 5, cap: 99, list: [{ id: 'a', name: '  X ', when: '', from: 9, to: 9, steps: [{ warn: false, amount: 0.3, unit: 'days' }], on: true }, { id: 'b', name: ' ', when: '', from: 0, to: 0, steps: [], on: true }] })
    expect(r.window).toBe(30)
    expect(r.cap).toBe(31)
    expect(r.list).toHaveLength(1)
    expect(r.list[0]).toMatchObject({ name: 'X', from: 0, to: 0, steps: [{ amount: 0.25 }] })
  })
  it('adds up a month in days of pay, hours as part of a day', () => {
    expect(daysOfPens([P({ amount: 1 }), P({ amount: 4, unit: 'hours' }), P({ amount: 200, unit: 'EGP' }), P({ amount: 0, warn: true })])).toBe(1.5)
  })
})
