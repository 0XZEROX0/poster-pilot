import { doc, getDoc, setDoc, type DocumentData } from 'firebase/firestore'
import { firestore } from './firebase'
import { addDays } from './logic'
import { shiftOn, type Person } from './hr'
import { leaveDates, type Leave, type LeaveKind } from './staff'

// Leave balances: how many days of each kind a person gets a year, and how much notice each kind needs.
//
//   hr/leave   { annual, casual, sick, casualNotice, annualNotice, yearStart, people: { [uid]: { annual?, casual?, sick? } } }
//              set by 'Leave balances and rules'; everyone who clocks in reads it (one read) to see their own balance.
//
// Annual and casual share one bank: a casual day is also an annual day, so annual + casual together never pass
// the annual number. Casual is the short-notice kind (default 1 day before), annual needs a week. Sick leave has
// its own bank and no notice. Only accepted requests use a balance; the days of a request are its working days
// (days the person has a shift), worked out when it is sent and kept on the request.

export type Banks = { annual: number; casual: number; sick: number }
export type LeaveRules = Banks & { casualNotice: number; annualNotice: number; yearStart: string; people: Record<string, Partial<Banks>> }
export const DEFAULT_RULES: LeaveRules = { annual: 21, casual: 10, sick: 15, casualNotice: 1, annualNotice: 7, yearStart: '01-01', people: {} }
export const BANKS: (keyof Banks)[] = ['annual', 'casual', 'sick']
/** Kinds an employee can ask for. 'other' is only for requests from before balances. */
export const ASK_KINDS: LeaveKind[] = ['casual', 'annual', 'sick', 'unpaid']

const int = (v: unknown, def: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.round(v))) : def)
const dayMonth = (v: unknown) => (typeof v === 'string' && /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v) ? v : '01-01')

export function toRules(d: DocumentData | undefined): LeaveRules {
  if (!d) return { ...DEFAULT_RULES, people: {} }
  const people: Record<string, Partial<Banks>> = {}
  if (d.people && typeof d.people === 'object') {
    for (const [uid, p] of Object.entries(d.people as Record<string, Record<string, unknown>>)) {
      if (!p || typeof p !== 'object') continue
      const one: Partial<Banks> = {}
      for (const b of BANKS) if (typeof p[b] === 'number') one[b] = int(p[b], 0, 365)
      if (Object.keys(one).length) people[uid] = one
    }
  }
  return {
    annual: int(d.annual, DEFAULT_RULES.annual, 365), casual: int(d.casual, DEFAULT_RULES.casual, 365), sick: int(d.sick, DEFAULT_RULES.sick, 365),
    casualNotice: int(d.casualNotice, DEFAULT_RULES.casualNotice, 60), annualNotice: int(d.annualNotice, DEFAULT_RULES.annualNotice, 60),
    yearStart: dayMonth(d.yearStart), people,
  }
}

/** One person's yearly days: their own numbers where HR set them, the shop's otherwise. Casual never passes annual. */
export function banksOf(r: LeaveRules, uid: string): Banks {
  const p = r.people[uid] ?? {}
  const annual = p.annual ?? r.annual
  return { annual, casual: Math.min(annual, p.casual ?? r.casual), sick: p.sick ?? r.sick }
}

/** Days of notice a kind needs (0 = can be today or a day already gone, like sick leave). */
export const noticeFor = (r: LeaveRules, kind: LeaveKind) => (kind === 'sick' ? 0 : kind === 'annual' ? r.annualNotice : r.casualNotice)
/** The first day a request of this kind can start, sent today. Sick leave can cover the last 7 days. */
export const earliestFor = (r: LeaveRules, kind: LeaveKind, today: string) => (kind === 'sick' ? addDays(today, -7) : addDays(today, noticeFor(r, kind)))

/** The leave year a date is in: [from, to), from the shop's start day (01-01 = the calendar year). */
export function leaveYear(yearStart: string, date: string): { from: string; to: string } {
  const y = Number(date.slice(0, 4))
  const start = `${y}-${yearStart}`
  const from = date >= start ? start : `${y - 1}-${yearStart}`
  return { from, to: `${Number(from.slice(0, 4)) + 1}-${yearStart}` }
}

/** Working days between two dates: days the person has a shift. Someone with no shifts yet counts every day. */
export function workDays(p: Person | undefined, from: string, to: string): number {
  const dates = leaveDates({ from, to })
  if (!p || (!p.plans.length && !Object.keys(p.dates).length)) return dates.length
  return dates.filter((d) => shiftOn(p, d) !== null).length
}
/** A request's days: the number kept on it, or every date for requests from before balances. */
export const daysOf = (l: Pick<Leave, 'from' | 'to' | 'days'>) => (typeof l.days === 'number' ? l.days : leaveDates(l).length)

export type Balance = Banks & {
  /** Days used (accepted) and waiting (pending) this leave year, by kind. */
  used: Banks; waiting: Banks
  /** What is left now. Casual left is also limited by what is left of annual. */
  left: Banks
  /** What would be left if every waiting request were accepted. */
  free: Banks
}

/** A person's balance in the leave year that `date` is in. A request belongs to the year it starts in. */
export function balanceOf(list: Leave[], uid: string, rules: LeaveRules, date: string, skip?: string): Balance {
  const yr = leaveYear(rules.yearStart, date)
  const banks = banksOf(rules, uid)
  const used: Banks = { annual: 0, casual: 0, sick: 0 }
  const waiting: Banks = { annual: 0, casual: 0, sick: 0 }
  for (const l of list) {
    if (l.uid !== uid || l.id === skip || l.from < yr.from || l.from >= yr.to) continue
    if (l.kind !== 'annual' && l.kind !== 'casual' && l.kind !== 'sick') continue
    if (l.state === 'ok') used[l.kind] += daysOf(l)
    else if (l.state === 'pending') waiting[l.kind] += daysOf(l)
  }
  const leftOf = (u: Banks): Banks => {
    const annual = banks.annual - u.annual - u.casual
    return { annual, casual: Math.max(0, Math.min(banks.casual - u.casual, annual)), sick: banks.sick - u.sick }
  }
  const sum = (a: Banks, b: Banks): Banks => ({ annual: a.annual + b.annual, casual: a.casual + b.casual, sick: a.sick + b.sick })
  return { ...banks, used, waiting, left: leftOf(used), free: leftOf(sum(used, waiting)) }
}

export type AskProblem = 'notice' | 'noDays' | 'tooMany' | 'over'
/** Why a request cannot be sent, or null. Unpaid leave has no bank but needs the casual notice. */
export function askProblem(rules: LeaveRules, bal: Balance, kind: LeaveKind, from: string, days: number, today: string): AskProblem | null {
  if (from < earliestFor(rules, kind, today)) return 'notice'
  if (days < 1) return 'noDays'
  if (days > 60) return 'tooMany'
  if ((kind === 'annual' || kind === 'casual' || kind === 'sick') && days > Math.max(0, bal.free[kind])) return 'over'
  return null
}

// ---------- Storage ----------

export type LeaveRulesBackend = { load(): Promise<LeaveRules>; save(r: LeaveRules): Promise<void> }

const clean = (r: LeaveRules) => {
  const people: Record<string, Partial<Banks>> = {}
  for (const [uid, p] of Object.entries(r.people).slice(0, 300)) {
    const one: Partial<Banks> = {}
    for (const b of BANKS) if (typeof p[b] === 'number') one[b] = int(p[b], 0, 365)
    if (Object.keys(one).length) people[uid] = one
  }
  return {
    annual: int(r.annual, 21, 365), casual: int(r.casual, 10, 365), sick: int(r.sick, 15, 365),
    casualNotice: int(r.casualNotice, 1, 60), annualNotice: int(r.annualNotice, 7, 60), yearStart: dayMonth(r.yearStart), people,
  }
}

const KEY = 'posterpilot.demo.leaveRules.v1'
export const leaveRules: LeaveRulesBackend = firestore
  ? {
      async load() { return toRules((await getDoc(doc(firestore!, 'hr', 'leave'))).data()) },
      async save(r) { await setDoc(doc(firestore!, 'hr', 'leave'), clean(r)) },
    }
  : {
      async load() { try { const raw = localStorage.getItem(KEY); if (raw) return toRules(JSON.parse(raw)) } catch { /* defaults */ } return toRules(undefined) },
      async save(r) { try { localStorage.setItem(KEY, JSON.stringify(clean(r))) } catch { /* this visit only */ } },
    }
