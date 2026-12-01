import { describe, expect, it } from 'vitest'
import { cleanRows, kpiCsv, monthScore, reached, startRows, toKpiMonth, toSetup, usedMeasures, valueText, type Measure } from '../src/data/kpis'

const sales: Measure = { id: 'sales', name: 'Sales', unit: 'EGP', weight: 70 }
const builds: Measure = { id: 'b', name: 'PC builds', unit: 'count', weight: 30 }

describe('KPIs and targets', () => {
  it('works out how much of a target was reached', () => {
    expect(reached({ target: 1_000_000, actual: 850_000 })).toBe(85)
    expect(reached({ target: 1_000_000, actual: 1_200_000 })).toBe(120)
    expect(reached({ target: 1_000_000 })).toBeNull()
    expect(reached({ target: 0, actual: 5 })).toBeNull()
  })
  it('scores the month by weight, each target at most 100', () => {
    expect(monthScore([sales, builds], { sales: { target: 1_000_000, actual: 1_500_000 }, b: { target: 10, actual: 5 } })).toBe(85)
    // Not every number typed yet: no score.
    expect(monthScore([sales, builds], { sales: { target: 1_000_000, actual: 900_000 }, b: { target: 10 } })).toBeNull()
    // A measure without a target for this person does not count.
    expect(monthScore([sales, builds], { sales: { target: 1_000_000, actual: 900_000 } })).toBe(90)
    expect(monthScore([sales], {})).toBeNull()
  })
  it('starts a month from the usual targets and keeps only real numbers', () => {
    const setup = toSetup({ measures: [sales, builds], people: { a: { sales: 1_000_000, gone: 5, b: 0 } } })
    expect(setup.people).toEqual({ a: { sales: 1_000_000 } })
    expect(startRows(setup, 'a')).toEqual({ sales: { target: 1_000_000 } })
    expect(startRows(setup, 'nobody')).toEqual({})
    expect(cleanRows({ sales: { target: 1000, actual: 50 }, b: { target: 0 } })).toEqual({ sales: { target: 1000, actual: 50 } })
    expect(usedMeasures([sales, builds], { sales: { target: 1 } })).toEqual([sales])
  })
  it('starts with Sales when nothing is set up', () => {
    expect(toSetup(undefined).measures.map((m) => m.name)).toEqual(['Sales'])
  })
  it('reads a month with its own measures and writes the spreadsheet', () => {
    const m = toKpiMonth('a_2026-12', { uid: 'a', month: '2026-12', measures: [sales], rows: { sales: { target: 1_000_000, actual: 750_000 } }, note: '', at: 1, byName: 'HR' })
    expect(m.measures[0].name).toBe('Sales')
    const csv = kpiCsv([sales], [{ name: 'Amr', m }]).split('\n')
    expect(csv[0]).toBe('"Name","Sales target","Sales actual","Sales reached %","Score","Commission EGP"')
    expect(csv[1]).toBe('"Amr","1000000","750000","75","75",""')
    expect(valueText(1_000_000, 'EGP')).toBe('1,000,000 EGP')
  })
})
