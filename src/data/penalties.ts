import { doc, getDoc, setDoc, type DocumentData } from 'firebase/firestore'
import { firestore } from './firebase'
import { addDays } from './logic'
import { UNITS, type Penalty, type Unit } from './hr'

// Penalty rules: the shop's list of violations and what each one costs the 1st, 2nd, 3rd and 4th time.
//
//   hr/penalties   { window, cap, list: Rule[] }
//                  set by 'Penalty rules'; everyone who clocks in reads it (one read) and sees the list, the way
//                  Egyptian law asks for the penalty list to be shown to the staff.
//
// window: repeats are counted inside this many days (a violation older than that starts again from the 1st time).
// cap: the most days' pay penalties may take in one month (used by the salary sheet).
// A rule with `when` set is found from attendance (absence, lateness, early leave, no clock-out); the rest are
// given by hand. Each penalty given from a rule keeps the rule's id and which time it was (`rule`, `step`).

/** What a rule is found from. '' = given by hand. */
export const TRIGGERS = ['', 'absent', 'late', 'early', 'noOut', 'lateTimes'] as const
export type Trigger = (typeof TRIGGERS)[number]
/** One step: a written warning, or an amount taken off. */
export type Step = { warn: boolean; amount: number; unit: Unit }
/**
 * from/to: for 'late' and 'early', the minutes this rule covers (to 0 = no upper end); for 'lateTimes', from = which
 * late arrival in the month it fires on (3 = the 3rd). Several rules may share a trigger (one per minute range).
 */
export type Rule = { id: string; name: string; when: Trigger; from: number; to: number; steps: Step[]; on: boolean }
/**
 * Automatic penalties (n8n 'Static OS - Automatic penalties', every morning): on, from which day, and people left out.
 * Each day is judged once, the morning after; HR takes back any penalty that should not stand.
 */
export type AutoSettings = { on: boolean; from: string; skip: string[] }
export type PenaltyRules = { window: number; cap: number; list: Rule[]; auto: AutoSettings }

export const MAX_RULES = 40
export const MAX_STEPS = 4
export const WINDOWS = [90, 180, 365] as const

export const DEFAULT_AUTO: AutoSettings = { on: false, from: '', skip: [] }
const W: Step = { warn: true, amount: 0, unit: 'days' }
const d = (amount: number): Step => ({ warn: false, amount, unit: 'days' })
const h = (amount: number): Step => ({ warn: false, amount, unit: 'hours' })
const R = (id: string, name: string, when: Trigger, steps: Step[], from = 0, to = 0): Rule => ({ id, name, when, from, to, steps, on: true })

/**
 * The starting list, shaped on the model penalty list Egyptian shops use under the labour law (warning first,
 * then a part of a day's pay, growing on each repeat), rounded to hours, quarter and half days so it reads easily.
 * Absence without notice is the owner's own rule: 3 days' pay every time. HR can change every line.
 */
export const DEFAULT_PENALTY_RULES: PenaltyRules = {
  window: 180,
  cap: 5,
  auto: DEFAULT_AUTO,
  list: [
    R('absent', 'Absent without notice', 'absent', [d(3)]),
    R('late15', 'Late up to 15 minutes', 'late', [W, h(1), h(2), d(0.5)], 1, 15),
    R('late30', 'Late 15 to 30 minutes', 'late', [d(0.25), d(0.5), d(1)], 16, 30),
    R('late60', 'Late 30 to 60 minutes', 'late', [d(0.5), d(1), d(2)], 31, 60),
    R('late61', 'Late more than an hour', 'late', [d(1), d(2), d(3)], 61, 0),
    R('early', 'Left early without permission', 'early', [W, d(0.25), d(0.5), d(1)]),
    R('noout', 'Did not clock out', 'noOut', [W, d(0.25), d(0.5), d(1)]),
    R('counter', 'Left the shop or the counter without permission', '', [W, d(0.5), d(1), d(2)]),
    R('phone', 'Personal phone use in front of customers', '', [W, d(0.25), d(0.5), d(1)]),
    R('customer', 'Treated a customer badly', '', [W, d(1), d(2), d(3)]),
    R('order', 'Refused a manager\'s instruction', '', [W, d(1), d(2), d(3)]),
    R('care', 'Damaged or lost shop items through carelessness', '', [W, d(1), d(2), d(3)]),
    R('smoke', 'Smoking inside the shop', '', [W, d(0.5), d(1), d(2)]),
  ],
}

const num = (v: unknown, def: number, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def)
const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '')
/** Amounts in quarters (¼ day, ¼ hour), EGP in whole pounds. */
const amountOf = (v: unknown, unit: Unit) => {
  const n = num(v, 0, 0, unit === 'EGP' ? 100000 : 60)
  return unit === 'EGP' ? Math.round(n) : Math.round(n * 4) / 4
}

function toStep(s: Record<string, unknown> | undefined): Step {
  const unit = (UNITS as readonly string[]).includes(str(s?.unit)) ? (s!.unit as Unit) : 'days'
  const warn = s?.warn === true
  return { warn, unit, amount: warn ? 0 : amountOf(s?.amount, unit) }
}

function toRule(r: Record<string, unknown>, i: number): Rule {
  const when = (TRIGGERS as readonly string[]).includes(str(r.when)) ? (r.when as Trigger) : ''
  const steps = (Array.isArray(r.steps) ? r.steps : []).slice(0, MAX_STEPS).map((s) => toStep(s as Record<string, unknown>))
  return {
    id: str(r.id, 40) || `r${i}`,
    name: str(r.name, 200),
    when,
    from: when === 'late' ? Math.round(num(r.from, 1, 0, 1440)) : when === 'early' ? Math.round(num(r.from, 0, 0, 1440)) : when === 'lateTimes' ? Math.round(num(r.from, 3, 1, 31)) : 0,
    to: when === 'late' || when === 'early' ? Math.round(num(r.to, 0, 0, 1440)) : 0,
    steps: steps.length ? steps : [W],
    on: r.on !== false,
  }
}

function toAuto(a: Record<string, unknown> | undefined): AutoSettings {
  if (!a || typeof a !== 'object') return { ...DEFAULT_AUTO, skip: [] }
  return {
    on: a.on === true,
    from: typeof a.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a.from) ? a.from : '',
    skip: Array.isArray(a.skip) ? a.skip.filter((x): x is string => typeof x === 'string').slice(0, 300) : [],
  }
}

export function toPenaltyRules(d: DocumentData | undefined): PenaltyRules {
  // A JSON copy, not structuredClone: the n8n code node (which runs this too) has no structuredClone.
  if (!d || !Array.isArray(d.list)) return { ...(JSON.parse(JSON.stringify(DEFAULT_PENALTY_RULES)) as PenaltyRules), auto: toAuto(d?.auto) }
  return {
    window: Math.round(num(d.window, DEFAULT_PENALTY_RULES.window, 30, 730)),
    cap: num(d.cap, DEFAULT_PENALTY_RULES.cap, 0, 31),
    list: d.list.slice(0, MAX_RULES).map((r: Record<string, unknown>, i: number) => toRule(r ?? {}, i)),
    auto: toAuto(d.auto),
  }
}

/** What gets saved: the same shape the rules check. */
export const cleanPenaltyRules = (r: PenaltyRules): PenaltyRules => toPenaltyRules({ ...r, list: r.list.filter((x) => x.name.trim()).map((x) => ({ ...x, name: x.name.trim() })) })

/** The step for the n-th time (0 = first). The last step repeats for every time after it. */
export const stepFor = (rule: Rule, times: number): Step => rule.steps[Math.min(Math.max(0, times), rule.steps.length - 1)]

/** How many times this rule was already given to the person in the window before `date` (penalties from several months). */
export function timesBefore(pens: Penalty[], ruleId: string, date: string, window: number): number {
  const from = addDays(date, -window)
  return pens.filter((p) => p.rule === ruleId && p.date > from && p.date <= date).length
}

/** The months (YYYY-MM) a window ending on `date` touches, newest first. */
export function monthsIn(date: string, window: number): string[] {
  const out: string[] = []
  let m = date.slice(0, 7)
  const first = addDays(date, -window).slice(0, 7)
  while (m >= first && out.length < 26) {
    out.push(m)
    const [y, mo] = m.split('-').map(Number)
    m = mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`
  }
  return out
}

/** The rule 'late' minutes fall under, if any. */
export const lateRule = (r: PenaltyRules, minutes: number) => r.list.find((x) => x.on && x.when === 'late' && minutes >= x.from && (x.to === 0 || minutes <= x.to))
/** The rule leaving 'minutes' early falls under, if any. */
export const earlyRule = (r: PenaltyRules, minutes: number) => r.list.find((x) => x.on && x.when === 'early' && minutes >= x.from && (x.to === 0 || minutes <= x.to))

/** Days' pay a month's penalties add up to (hours count as a part of an 8-hour day; EGP are kept apart). */
export function daysOfPens(pens: Penalty[], hoursPerDay = 8): number {
  return pens.reduce((a, p) => a + (p.unit === 'days' ? p.amount : p.unit === 'hours' ? p.amount / hoursPerDay : 0), 0)
}

export const newRuleId = () => `r${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`

// ---------- Storage ----------

/** save: the list, window and cap ('Penalty rules'); saveAuto: only the automatic part ('Automatic penalties'). */
export type PenaltyRulesBackend = { load(): Promise<PenaltyRules>; save(r: PenaltyRules): Promise<void>; saveAuto(a: AutoSettings): Promise<void>; autoRun(): Promise<AutoRun | null> }
/** hr/autopen, written by the workflow after each run. */
export type AutoRun = { last: string; at: number; added: number; people: number; dry?: boolean }
const toRun = (d: DocumentData | undefined): AutoRun | null => (d && typeof d.last === 'string' ? { last: d.last, at: typeof d.at === 'number' ? d.at : 0, added: typeof d.added === 'number' ? d.added : 0, people: typeof d.people === 'number' ? d.people : 0, ...(d.dry === true ? { dry: true } : {}) } : null)

const KEY = 'posterpilot.demo.penaltyRules.v1'
export const penaltyRules: PenaltyRulesBackend = firestore
  ? {
      async load() { return toPenaltyRules((await getDoc(doc(firestore!, 'hr', 'penalties'))).data()) },
      async save(r) { const { window, cap, list } = cleanPenaltyRules(r); await setDoc(doc(firestore!, 'hr', 'penalties'), { window, cap, list }, { merge: true }) },
      async saveAuto(a) { await setDoc(doc(firestore!, 'hr', 'penalties'), { auto: toAuto(a) }, { merge: true }) },
      async autoRun() { return toRun((await getDoc(doc(firestore!, 'hr', 'autopen'))).data()) },
    }
  : {
      async load() { try { const raw = localStorage.getItem(KEY); if (raw) return toPenaltyRules(JSON.parse(raw)) } catch { /* defaults */ } return toPenaltyRules(undefined) },
      async save(r) { try { const now = await this.load(); localStorage.setItem(KEY, JSON.stringify({ ...cleanPenaltyRules(r), auto: now.auto })) } catch { /* this visit only */ } },
      async saveAuto(a) { try { const now = await this.load(); localStorage.setItem(KEY, JSON.stringify({ ...now, auto: toAuto(a) })) } catch { /* this visit only */ } },
      async autoRun() { return null },
    }
