import { describe, expect, it } from 'vitest'
import { bonusTotals, perfectAttendance, toAttRule, toBonusMonth } from '../src/data/bonus'
import { bandFor, commissionOf, commissionTotal, startRows, toBands, toSetup, type Measure } from '../src/data/kpis'
import type { Totals } from '../src/data/hr'

const T = (over: Partial<Totals> = {}): Totals => ({ scheduled: 22, present: 22, absent: 0, lateDays: 0, lateMin: 0, earlyDays: 0, earlyMin: 0, noOut: 0, workedMin: 0, shiftMin: 0, missingMin: 0, excusedMin: 0, overtimeMin: 0, otDays: 0, extra: 0, pens: { EGP: 0, hours: 0, days: 0 }, ...over })

describe('perfect-attendance bonus', () => {
  const rule = toAttRule({ on: true, amount: 500, unit: 'EGP', absent: 0, late: 2, early: 0, noOut: 1 })
  it('lets the allowed number slide', () => {
    expect(perfectAttendance(T({ lateDays: 2, noOut: 1 }), rule)).toEqual({ ok: true, why: [] })
    expect(perfectAttendance(T({ lateDays: 3, absent: 1 }), rule)).toEqual({ ok: false, why: ['absent 1', 'late 3'] })
  })
  it('needs shifts and the switch on', () => {
    expect(perfectAttendance(T({ scheduled: 0 }), rule).ok).toBe(false)
    expect(perfectAttendance(T(), { ...rule, on: false }).ok).toBe(false)
  })
  it('adds it to the one-time bonuses unless taken back', () => {
    const list = toBonusMonth('a_2026-12', { uid: 'a', month: '2026-12', list: [{ at: 1, by: 'h', byName: 'H', date: '2026-12-05', amount: 1, unit: 'days', reason: 'Big order' }] }).list
    expect(bonusTotals(list, { ok: true, rule, skip: false })).toEqual({ EGP: 500, hours: 0, days: 1 })
    expect(bonusTotals(list, { ok: true, rule, skip: true })).toEqual({ EGP: 0, hours: 0, days: 1 })
  })
})

describe('commission levels', () => {
  const bands = toBands([{ from: 100, rate: 120 }, { from: 80, rate: 100 }, { from: 90, rate: 110 }])
  const sales: Measure = { id: 's', name: 'Sales', unit: 'EGP', weight: 100, bands }
  it('sorts the levels and finds the highest one reached', () => {
    expect(bands.map((b) => b.from)).toEqual([80, 90, 100])
    expect(bandFor(bands, 79.9)).toBeNull()
    expect(bandFor(bands, 85)).toEqual({ from: 80, rate: 100 })
    expect(bandFor(bands, 130)).toEqual({ from: 100, rate: 120 })
  })
  it('pays the level times the full commission', () => {
    // Target 1,000,000; sold 800,000 = 80% -> full commission.
    expect(commissionOf(sales, { target: 1_000_000, actual: 800_000, base: 10_000 })).toEqual({ rate: 100, amount: 10_000 })
    expect(commissionOf(sales, { target: 1_000_000, actual: 900_000, base: 10_000 })).toEqual({ rate: 110, amount: 11_000 })
    expect(commissionOf(sales, { target: 1_000_000, actual: 1_000_000, base: 10_000 })).toEqual({ rate: 120, amount: 12_000 })
    expect(commissionOf(sales, { target: 1_000_000, actual: 500_000, base: 10_000 })).toEqual({ rate: 0, amount: 0 })
    expect(commissionOf(sales, { target: 1_000_000, base: 10_000 })).toBeNull()
    expect(commissionTotal([sales], { s: { target: 100, actual: 95, base: 1000 } })).toBe(1100)
  })
  it('starts a month with the usual full commission', () => {
    const setup = toSetup({ measures: [sales], people: { a: { s: 1_000_000 } }, pay: { a: { s: 10_000 } } })
    expect(setup.measures[0].bands).toEqual(bands)
    expect(startRows(setup, 'a')).toEqual({ s: { target: 1_000_000, base: 10_000 } })
  })
})
