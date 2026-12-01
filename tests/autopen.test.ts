import { describe, expect, it } from 'vitest'
import { brokenOn, datesToJudge, fromDocs, monthsToRead, planAuto, type AutoInput } from '../src/data/autopen'
import { cairoMs, judgeDay, weekOf, type Day, type Month, type Shifts } from '../src/data/hr'
import { toPenaltyRules } from '../src/data/penalties'

const hours = { s: '11:00', e: '19:00' }
const shifts: Shifts = {
  ali: { name: 'Ali', plans: [{ from: '2026-01-01', days: weekOf(hours, [5]) }], dates: {} },
  mona: { name: 'Mona', plans: [{ from: '2026-01-01', days: weekOf(hours, [5]) }], dates: {} },
}
const at = (date: string, time: string) => cairoMs(date, time)
const rulesOn = (over: Record<string, unknown> = {}) => {
  const r = toPenaltyRules(undefined)
  r.auto = { on: true, from: '2026-12-01', skip: [], ...over }
  return r
}
const month = (uid: string, days: Record<string, Day>, pens: Month['pens'] = []): Month => ({ id: `${uid}_2026-12`, uid, month: '2026-12', days, pens })
const run = (over: Partial<AutoInput>) => planAuto({ today: '2026-12-02', now: at('2026-12-02', '06:00'), rules: rulesOn(), grace: 10, shifts, months: [], waiting: [], last: '', ...over })

describe('Automatic penalties', () => {
  it('judges each day once: from the start day, after the last judged day, up to yesterday, at most 7 days', () => {
    expect(datesToJudge('2026-12-05', '2026-12-01', '')).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'])
    expect(datesToJudge('2026-12-05', '2026-12-01', '2026-12-03')).toEqual(['2026-12-04'])
    expect(datesToJudge('2026-12-05', '', '2026-12-04')).toEqual([])
    expect(datesToJudge('2026-12-20', '', '')).toHaveLength(7)
  })
  it('does nothing while switched off', () => {
    const r = toPenaltyRules(undefined)
    expect(planAuto({ today: '2026-12-02', now: 0, rules: r, grace: 10, shifts, months: [], waiting: [], last: '' }).adds).toEqual([])
  })
  it('gives 3 days for an absence without notice, but not while a leave request waits for HR', () => {
    const p = run({ months: [month('mona', { '01': { in: at('2026-12-01', '11:00'), out: at('2026-12-01', '19:00') } })] })
    expect(p.adds).toHaveLength(1)
    expect(p.adds[0]).toMatchObject({ uid: 'ali', month: '2026-12', pen: { amount: 3, unit: 'days', rule: 'absent', auto: true, when: 'absent', by: 'auto', date: '2026-12-01' } })
    expect(p.last).toBe('2026-12-01')
    const waiting = run({ months: [month('mona', { '01': { in: at('2026-12-01', '11:00'), out: at('2026-12-01', '19:00') } })], waiting: [{ uid: 'ali', from: '2026-12-01', to: '2026-12-02' }] })
    expect(waiting.adds).toEqual([])
  })
  it('never counts days off or excused days', () => {
    const fri = { ...shifts, ali: { ...shifts.ali, dates: { '2026-12-01': null } } }
    const p = run({ shifts: fri, rules: rulesOn({ skip: ['mona'] }), months: [] })
    expect(p.adds).toEqual([])
    const ex = run({ rules: rulesOn({ skip: ['mona'] }), months: [month('ali', { '01': { excused: true } })] })
    expect(ex.adds).toEqual([])
  })
  it('uses the late rule for the minutes and grows on repeats, counting this run too', () => {
    const late = (d: string, min: number): Day => ({ in: at(`2026-12-${d}`, '11:00') + min * 60_000, out: at(`2026-12-${d}`, '19:00') })
    const p = planAuto({
      today: '2026-12-04', now: at('2026-12-04', '06:00'), rules: rulesOn({ skip: ['mona'] }), grace: 10, shifts, waiting: [], last: '',
      months: [month('ali', { '01': late('01', 12), '02': late('02', 14), '03': late('03', 25) }, [{ at: 1, by: 'h', byName: 'H', date: '2026-11-20', amount: 0, unit: 'days', reason: '', rule: 'late15', step: 0, warn: true }])],
    })
    expect(p.adds.map((a) => [a.pen.rule, a.pen.step, a.pen.amount, a.pen.unit, Boolean(a.pen.warn)])).toEqual([
      ['late15', 1, 1, 'hours', false],
      ['late15', 2, 2, 'hours', false],
      ['late30', 0, 0.25, 'days', false],
    ])
    expect(p.adds[0].pen.reason).toBe('Late up to 15 minutes · 12 min')
  })
  it('leaves grace minutes, excused lateness and switched-off rules alone', () => {
    const r = rulesOn({ skip: ['mona'] })
    r.list = r.list.map((x) => (x.id === 'late30' ? { ...x, on: false } : x))
    const p = run({ rules: r, months: [month('ali', { '01': { in: at('2026-12-01', '11:25'), out: at('2026-12-01', '19:00') } })] })
    expect(p.adds).toEqual([])
    const g = run({ rules: rulesOn({ skip: ['mona'] }), months: [month('ali', { '01': { in: at('2026-12-01', '11:08'), out: at('2026-12-01', '19:00') } })] })
    expect(g.adds).toEqual([])
    const ex = run({ rules: rulesOn({ skip: ['mona'] }), months: [month('ali', { '01': { in: at('2026-12-01', '11:40'), out: at('2026-12-01', '19:00'), exLate: true } })] })
    expect(ex.adds).toEqual([])
  })
  it('early leave counts only without a reason sent to HR; a missed clock-out counts as no clock-out', () => {
    const now = at('2026-12-02', '06:00')
    const early = judgeDay('2026-12-01', hours, { in: at('2026-12-01', '11:00'), out: at('2026-12-01', '18:00') }, 10, now)
    expect(brokenOn(early, rulesOn(), false).map((b) => b.when)).toEqual(['early'])
    const small = judgeDay('2026-12-01', hours, { in: at('2026-12-01', '11:00'), out: at('2026-12-01', '18:52') }, 10, now)
    expect(brokenOn(small, rulesOn(), false, 10)).toEqual([])
    const asked = judgeDay('2026-12-01', hours, { in: at('2026-12-01', '11:00'), out: at('2026-12-01', '18:00'), leaveWhy: 'Doctor' }, 10, now)
    expect(brokenOn(asked, rulesOn(), false)).toEqual([])
    const noOut = judgeDay('2026-12-01', hours, { in: at('2026-12-01', '11:00') }, 10, now)
    expect(brokenOn(noOut, rulesOn(), false).map((b) => [b.when, b.rule.id])).toEqual([['noOut', 'noout']])
  })
  it('reads the months the repeat window touches, and plans from plain documents', () => {
    const r = rulesOn({ skip: ['mona'] })
    r.window = 30
    expect(monthsToRead('2026-12-02', r, shifts, '')).toEqual(['attendance/ali_2026-12', 'attendance/ali_2026-11', 'attendance/ali_2026-10'])
    expect(monthsToRead('2026-12-02', r, shifts, '2026-12-01')).toEqual([])
    const out = fromDocs({
      today: '2026-12-02', now: at('2026-12-02', '06:00'),
      penalties: { ...structuredClone(r), list: r.list }, shifts: { people: { ali: { name: 'Ali', plans: [{ from: '2026-01-01', days: weekOf(hours, [5]) }] } } },
      settings: { grace: 10 }, months: { 'attendance/ali_2026-12': { uid: 'ali', month: '2026-12', days: {} } }, waiting: [],
    })
    expect(out.plan.adds.map((a) => a.pen.rule)).toEqual(['absent'])
  })
  it('uses HR\'s own automatic rules: early-leave ranges and late N times in a month', () => {
    const r = rulesOn({ skip: ['mona'] })
    r.list = [
      ...r.list.filter((x) => x.when !== 'early'),
      { id: 'e30', name: 'Left early up to 30 minutes', when: 'early', from: 0, to: 30, steps: [{ warn: true, amount: 0, unit: 'days' }], on: true },
      { id: 'e31', name: 'Left early more than 30 minutes', when: 'early', from: 31, to: 0, steps: [{ warn: false, amount: 1, unit: 'days' }], on: true },
      { id: 'lt3', name: 'Late 3 times', when: 'lateTimes', from: 3, to: 0, steps: [{ warn: false, amount: 1, unit: 'days' }], on: true },
    ]
    const day = (d: string, inMin: number, outEarly: number): Day => ({ in: at(`2026-12-${d}`, '11:00') + inMin * 60_000, out: at(`2026-12-${d}`, '19:00') - outEarly * 60_000 })
    const p = planAuto({
      today: '2026-12-07', now: at('2026-12-07', '06:00'), rules: r, grace: 10, shifts, waiting: [], last: '',
      months: [month('ali', { '01': day('01', 12, 0), '02': day('02', 0, 20), '03': day('03', 14, 45), '06': day('06', 20, 0) })],
    })
    expect(p.adds.map((a) => [a.pen.date, a.pen.rule])).toEqual([
      ['2026-12-01', 'late15'], ['2026-12-02', 'e30'], ['2026-12-03', 'late15'], ['2026-12-03', 'e31'], ['2026-12-05', 'absent'], ['2026-12-06', 'late30'], ['2026-12-06', 'lt3'],
    ])
    expect(p.adds.find((a) => a.pen.rule === 'lt3')!.pen.reason).toBe('Late 3 times · #3')
  })
})
