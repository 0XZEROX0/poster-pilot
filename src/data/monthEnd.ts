import { judgeMonth, shiftOn, type Month, type Penalty, type Shifts, type Totals, type Unit } from './hr'
import { leaveDates, type Leave, type LeaveKind } from './staff'

// The month-end report: one line per employee with everything HR needs to work out pay by hand.
// Nothing here changes a salary; the salary sheet comes later (HR plan item 14).

export type DaysOff = Record<LeaveKind, number>
export type MonthEndRow = {
  uid: string
  name: string
  totals: Totals
  /** Days with no shift (weekly rest days), up to the last day counted. */
  rest: number
  /** Whole days HR excused. */
  excused: number
  /** Accepted days off in this month, by kind (working days only). */
  off: DaysOff
  /** Penalties of the month, oldest first. */
  pens: Penalty[]
  warnings: number
  auto: number
}

const NO_DAYS: DaysOff = { casual: 0, annual: 0, sick: 0, unpaid: 0, other: 0 }

export function monthEndRows(month: string, shifts: Shifts, months: Month[], people: { uid: string; name: string }[], leaves: Leave[], grace: number, now = Date.now()): MonthEndRow[] {
  return people.map((p) => {
    const m = months.find((x) => x.uid === p.uid)
    const { days, totals } = judgeMonth(month, shifts[p.uid], m, grace, now)
    const off: DaysOff = { ...NO_DAYS }
    for (const l of leaves) {
      if (l.uid !== p.uid || l.state !== 'ok') continue
      // Only the days of this month the person had a shift (the same way a request counts its days).
      const dates = leaveDates(l).filter((d) => d.startsWith(month))
      const person = shifts[p.uid]
      const hasShifts = person && (person.plans.length || Object.keys(person.dates).length)
      off[l.kind] += hasShifts ? dates.filter((d) => shiftOn(person, d) !== null).length : dates.length
    }
    const pens = [...(m?.pens ?? [])].sort((a, b) => (a.date === b.date ? a.at - b.at : a.date < b.date ? -1 : 1))
    return {
      uid: p.uid, name: p.name, totals, off, pens,
      rest: days.filter((r) => !r.shift).length,
      excused: days.filter((r) => r.shift && r.day?.excused).length,
      warnings: pens.filter((x) => x.warn).length,
      auto: pens.filter((x) => x.auto).length,
    }
  })
}

export const offTotal = (o: DaysOff) => o.casual + o.annual + o.sick + o.unpaid + o.other

/** "3 days + 2 hours + 100 EGP", or '' when nothing. */
export function pensText(p: Record<Unit, number>, label: (u: Unit) => string = (u) => u): string {
  return (['days', 'hours', 'EGP'] as Unit[]).filter((u) => p[u]).map((u) => `${p[u]} ${label(u)}`).join(' + ')
}

/** The spreadsheet: one line per person (Excel opens it; Arabic names keep their letters). */
export function monthEndCsv(rows: MonthEndRow[]): string {
  const head = ['Name', 'Shift days', 'Days worked', 'Absent', 'Rest days', 'Excused days', 'Casual leave', 'Annual leave', 'Sick leave', 'Unpaid leave', 'Other leave', 'Extra days worked',
    'Late days', 'Late minutes', 'Left early days', 'Early minutes', 'No clock-out', 'Hours worked', 'Overtime hours', 'Overtime days',
    'Penalty days', 'Penalty hours', 'Penalty EGP', 'Warnings', 'Automatic penalties', 'Penalty details']
  const lines = rows.map((r) => [r.name, r.totals.scheduled, r.totals.present, r.totals.absent, r.rest, r.excused, r.off.casual, r.off.annual, r.off.sick, r.off.unpaid, r.off.other, r.totals.extra,
    r.totals.lateDays, r.totals.lateMin, r.totals.earlyDays, r.totals.earlyMin, r.totals.noOut, (r.totals.workedMin / 60).toFixed(1), (r.totals.overtimeMin / 60).toFixed(1), r.totals.otDays,
    r.totals.pens.days, r.totals.pens.hours, r.totals.pens.EGP, r.warnings, r.auto,
    r.pens.map((p) => `${p.date} ${p.warn ? 'warning' : `${p.amount} ${p.unit}`}: ${p.reason}${p.auto ? ' (automatic)' : ''}`).join('; ')])
  return [head, ...lines].map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
}
