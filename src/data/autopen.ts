import { addDays } from './logic'
import { judgeDay, monthOf, shiftOn, toMonth, toSettings, toShifts, type DayResult, type Month, type Penalty, type Shifts } from './hr'
import { earlyRule, lateRule, monthsIn, stepFor, timesBefore, toPenaltyRules, type PenaltyRules, type Rule, type Trigger } from './penalties'

// Automatic penalties: what the n8n workflow 'Static OS - Automatic penalties' adds each morning.
// This file is the whole judgement; n8n/penalties/build.cjs bundles it into the workflow's code node, so the app,
// the tests and the workflow use the same code.
//
//   hr/autopen   { last: 'YYYY-MM-DD', at, added, people }   written by the workflow: the last day judged
//
// Each day is judged once, the morning after it (day start 06:00 Cairo, after night shifts end). A day already
// judged is never judged again, so a penalty HR takes back stays taken back. Days off, accepted leave, excused days
// and excused late/early minutes never count. An absence with a leave request still waiting for HR is left alone.

export type Waiting = { uid: string; from: string; to: string }
export type AutoInput = {
  /** Today in Cairo (the run's day): days up to yesterday are judged. */
  today: string
  now: number
  rules: PenaltyRules
  grace: number
  shifts: Shifts
  /** Every attendance month the window touches, for the people checked (repeats count across months). */
  months: Month[]
  /** Leave requests still waiting for HR. */
  waiting: Waiting[]
  /** The last day already judged ('' = none yet). */
  last: string
}
export type AutoAdd = { uid: string; month: string; pen: Penalty }
export type AutoPlan = { dates: string[]; adds: AutoAdd[]; people: number; last: string }

/** At most this many days are caught up in one run (the workflow was off, the server was down). */
export const CATCH_UP = 7

/** The days to judge: after the last judged day and from the start day, up to yesterday, at most CATCH_UP of them. */
export function datesToJudge(today: string, from: string, last: string): string[] {
  const end = addDays(today, -1)
  let start = addDays(today, -CATCH_UP)
  if (from && from > start) start = from
  if (last && addDays(last, 1) > start) start = addDays(last, 1)
  const out: string[] = []
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d)
  return out
}

/**
 * What a judged day breaks, if anything: the trigger, the rule, and the words for the reason.
 * lateCount: which late arrival of the month this day is (1 = the first), for 'lateTimes' rules.
 */
export function brokenOn(r: DayResult, rules: PenaltyRules, leaveWaiting: boolean, grace = 0, lateCount = 0): { when: Trigger; rule: Rule; detail: string }[] {
  const on = (when: Trigger) => rules.list.find((x) => x.on && x.when === when)
  const out: { when: Trigger; rule: Rule; detail: string }[] = []
  if (r.state === 'absent' && !leaveWaiting) {
    const rule = on('absent')
    if (rule) out.push({ when: 'absent', rule, detail: '' })
    return out
  }
  if (!r.shift || !r.day?.in) return out
  if (r.late > 0) {
    const rule = lateRule(rules, r.late)
    if (rule) out.push({ when: 'late', rule, detail: `${r.late} min` })
    // 'Late N times in a month': fires on the Nth late arrival (once a month for each rule).
    for (const x of rules.list) if (x.on && x.when === 'lateTimes' && lateCount === x.from) out.push({ when: 'lateTimes', rule: x, detail: `#${lateCount}` })
  }
  // Left early without asking: a reason typed when clocking out goes to HR instead (accept, or decline with a penalty).
  // The grace minutes count here too, so leaving 2 minutes early is not a penalty.
  if (r.early > grace && !r.auto && !r.day.leaveWhy) {
    const rule = earlyRule(rules, r.early)
    if (rule) out.push({ when: 'early', rule, detail: `${r.early} min` })
  }
  if (r.auto) {
    const rule = on('noOut')
    if (rule) out.push({ when: 'noOut', rule, detail: '' })
  }
  return out
}

export function planAuto(x: AutoInput): AutoPlan {
  const a = x.rules.auto
  // Switched on always with a first day (the app sets it), so turning it on never reaches back into old days.
  if (!a.on || !a.from) return { dates: [], adds: [], people: 0, last: x.last }
  const dates = datesToJudge(x.today, a.from, x.last)
  const uids = Object.keys(x.shifts).filter((uid) => !a.skip.includes(uid))
  const byId = new Map(x.months.map((m) => [`${m.uid}_${m.month}`, m]))
  // Everyone's penalties in the window, growing as this run adds, so a 2nd time in the same run counts as the 2nd.
  const pens = new Map<string, Penalty[]>(uids.map((uid) => [uid, x.months.filter((m) => m.uid === uid).flatMap((m) => m.pens)]))
  const adds: AutoAdd[] = []
  let n = 0
  for (const date of dates) {
    for (const uid of uids) {
      const m = byId.get(`${uid}_${monthOf(date)}`)
      const r = judgeDay(date, shiftOn(x.shifts[uid], date), m?.days[date.slice(8, 10)], x.grace, x.now)
      const waiting = x.waiting.some((w) => w.uid === uid && w.from <= date && w.to >= date)
      // Which late arrival of the month this is: the late days (not excused) from the 1st up to this day.
      const lateCount = r.late > 0 && m ? Object.keys(m.days).filter((dd) => `${m.month}-${dd}` <= date && judgeDay(`${m.month}-${dd}`, shiftOn(x.shifts[uid], `${m.month}-${dd}`), m.days[dd], x.grace, x.now).late > 0).length : 0
      for (const b of brokenOn(r, x.rules, waiting, x.grace, lateCount)) {
        const had = pens.get(uid) ?? []
        const times = timesBefore(had, b.rule.id, date, x.rules.window)
        const step = stepFor(b.rule, times)
        const pen: Penalty = {
          at: x.now + n++, by: 'auto', byName: 'Automatic', date, amount: step.warn ? 0 : step.amount, unit: step.unit,
          reason: [b.rule.name, b.detail].filter(Boolean).join(' · '), rule: b.rule.id, step: times, auto: true, when: b.when,
          ...(step.warn ? { warn: true } : {}),
        }
        had.push(pen)
        pens.set(uid, had)
        adds.push({ uid, month: monthOf(date), pen })
      }
    }
  }
  return { dates, adds, people: uids.length, last: dates.length ? dates[dates.length - 1] : x.last }
}

/** For the workflow: the attendance documents to read (every month the repeat window touches, for everyone checked). */
export function monthsToRead(today: string, rules: PenaltyRules, shifts: Shifts, last: string): string[] {
  const a = rules.auto
  if (!a.on || !a.from) return []
  const dates = datesToJudge(today, a.from, last)
  if (!dates.length) return []
  const months = monthsIn(dates[dates.length - 1], rules.window + dates.length)
  const uids = Object.keys(shifts).filter((uid) => !a.skip.includes(uid))
  return uids.flatMap((uid) => months.map((m) => `attendance/${uid}_${m}`))
}

/** The workflow's whole step, from plain documents (Firestore values already turned into JS). */
export function fromDocs(d: { today: string; now: number; penalties?: Record<string, unknown>; settings?: Record<string, unknown>; shifts?: Record<string, unknown>; autopen?: Record<string, unknown>; months: Record<string, Record<string, unknown>>; waiting: Waiting[] }) {
  const rules = toPenaltyRules(d.penalties)
  const shifts = toShifts(d.shifts)
  const months = Object.entries(d.months).map(([id, m]) => toMonth(id.replace(/^attendance\//, ''), m))
  const last = typeof d.autopen?.last === 'string' ? d.autopen.last : ''
  return { rules, shifts, months, last, plan: planAuto({ today: d.today, now: d.now, rules, grace: toSettings(d.settings).grace, shifts, months, waiting: d.waiting, last }) }
}
