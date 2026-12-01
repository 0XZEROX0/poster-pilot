import { describe, expect, it } from 'vitest'
import { monthEndCsv, monthEndRows, offTotal, pensText } from '../src/data/monthEnd'
import type { Month, Shifts } from '../src/data/hr'
import type { Leave } from '../src/data/staff'

// Sunday to Thursday 10:00-18:00, Friday and Saturday off.
const plan = { from: '2026-01-01', days: { '0': { s: '10:00', e: '18:00' }, '1': { s: '10:00', e: '18:00' }, '2': { s: '10:00', e: '18:00' }, '3': { s: '10:00', e: '18:00' }, '4': { s: '10:00', e: '18:00' }, '5': null, '6': null } }
const shifts: Shifts = { a: { name: 'Amr', plans: [plan], dates: {} } }
const pen = (date: string, extra = {}) => ({ at: Date.parse(`${date}T10:00:00Z`), by: 'auto', byName: 'Automatic', date, amount: 3, unit: 'days' as const, reason: 'Absent without notice', auto: true, ...extra })
const m: Month = { id: 'a_2026-11', uid: 'a', month: '2026-11', days: {}, pens: [pen('2026-11-10'), pen('2026-11-03', { amount: 0, warn: true, auto: false, by: 'h', byName: 'Hoda', reason: 'Phone' })], replies: {} }
const leave = (kind: Leave['kind'], from: string, to: string, state: Leave['state'] = 'ok'): Leave => ({ id: from, uid: 'a', name: 'Amr', from, to, kind, why: '', state, at: 1 })

describe('month-end report', () => {
  const now = Date.parse('2026-12-01T08:00:00Z')
  // 26 to 29 Nov is Thu-Sun: Thu and Sun are shift days, Fri and Sat are not.
  const leaves = [leave('annual', '2026-11-26', '2026-11-29'), leave('sick', '2026-11-02', '2026-11-02'), leave('casual', '2026-11-04', '2026-11-04', 'no'), leave('annual', '2026-10-29', '2026-11-01')]
  const [r] = monthEndRows('2026-11', shifts, [m], [{ uid: 'a', name: 'Amr' }], leaves, 10, now)
  it('counts only accepted days off, on shift days, inside the month', () => {
    expect(r.off).toMatchObject({ annual: 3, sick: 1, casual: 0 })
    expect(offTotal(r.off)).toBe(4)
  })
  it('counts rest days and lists penalties oldest first', () => {
    expect(r.rest).toBe(8)
    expect(r.pens.map((p) => p.date)).toEqual(['2026-11-03', '2026-11-10'])
    expect(r.warnings).toBe(1)
    expect(r.auto).toBe(1)
    expect(pensText(r.totals.pens)).toBe('3 days')
  })
  it('writes one spreadsheet line per person', () => {
    const csv = monthEndCsv([r]).split('\n')
    expect(csv).toHaveLength(2)
    expect(csv[1]).toContain('"Amr"')
    expect(csv[1]).toContain('2026-11-10 3 days: Absent without notice (automatic)')
    expect(csv[1]).toContain('2026-11-03 warning: Phone')
  })
})
