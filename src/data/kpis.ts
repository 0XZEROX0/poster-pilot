import { getAuth } from 'firebase/auth'
import { collection, deleteDoc, doc, getDoc, onSnapshot, query, setDoc, where, type DocumentData } from 'firebase/firestore'
import { firestore } from './firebase'
import { myNameFor } from './profiles'

// KPIs and targets. The shop has no POS yet, so nothing is counted by the app: HR sets each person's monthly targets
// (for example sales of 1,000,000 EGP), and at the end of the month types in what each person really did. The app
// works out how much of each target was reached and one score for the month.
//
//   hr/kpis              { measures: Measure[], people: { [uid]: { [measureId]: target } } }
//                        set by 'KPIs and targets': the measures (Sales, Orders...) and each person's usual monthly
//                        targets. Only 'KPIs and targets' (and Manage HR) reads it, so nobody sees another's targets.
//   kpi/{uid}_{YYYY-MM}  { uid, month, measures, rows: { [measureId]: { target, actual? } }, note, at, byName }
//                        one person's month: the targets that month (copied from the usual ones, can be changed for
//                        that month) and the real numbers once typed. 'See my KPIs' reads one's own.
//
// Nothing here touches a salary: a target bonus waits for the salary sheet.

export const UNITS = ['EGP', 'count', 'percent'] as const
export type KpiUnit = (typeof UNITS)[number]
/** weight: how much the measure counts in the month's score, against the others (any numbers; 0 = shown, not scored). */
export type Measure = { id: string; name: string; unit: KpiUnit; weight: number }
export type KpiSetup = { measures: Measure[]; people: Record<string, Record<string, number>> }
export type KpiRow = { target: number; actual?: number }
/** measures: the measures used that month (names, units, weights), kept with the month so the person can read it without the setup. */
export type KpiMonth = { id: string; uid: string; month: string; measures: Measure[]; rows: Record<string, KpiRow>; note: string; at: number; byName: string }

export const MAX_MEASURES = 10
export const DEFAULT_SETUP: KpiSetup = { measures: [{ id: 'sales', name: 'Sales', unit: 'EGP', weight: 100 }], people: {} }

const num = (v: unknown, def = 0, max = 1e10) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : def)
const str = (v: unknown, n = 200) => (typeof v === 'string' ? v.slice(0, n) : '')
export const newMeasureId = () => `m${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`
export const kpiId = (uid: string, month: string) => `${uid}_${month}`

const toMeasures = (v: unknown): Measure[] => (Array.isArray(v) ? v : []).slice(0, MAX_MEASURES).map((m: Record<string, unknown>, i: number) => ({
  id: str(m?.id, 40) || `m${i}`, name: str(m?.name, 80), unit: (UNITS as readonly string[]).includes(str(m?.unit)) ? (m.unit as KpiUnit) : 'count', weight: Math.round(num(m?.weight, 0, 1000)),
}))

export function toSetup(d: DocumentData | undefined): KpiSetup {
  if (!d || !Array.isArray(d.measures)) return JSON.parse(JSON.stringify(DEFAULT_SETUP))
  const measures = toMeasures(d.measures)
  const ids = new Set(measures.map((m) => m.id))
  const people: KpiSetup['people'] = {}
  for (const [uid, t] of Object.entries((d.people ?? {}) as Record<string, Record<string, unknown>>)) {
    const one: Record<string, number> = {}
    for (const [mid, v] of Object.entries(t ?? {})) if (ids.has(mid) && num(v) > 0) one[mid] = num(v)
    if (Object.keys(one).length) people[uid] = one
  }
  return { measures, people }
}

export function toKpiMonth(id: string, d: DocumentData): KpiMonth {
  const rows: Record<string, KpiRow> = {}
  for (const [mid, r] of Object.entries((d.rows ?? {}) as Record<string, Record<string, unknown>>)) {
    if (!r || typeof r !== 'object') continue
    rows[mid] = { target: num(r.target), ...(typeof r.actual === 'number' ? { actual: num(r.actual) } : {}) }
  }
  return { id, uid: str(d.uid, 128), month: str(d.month, 7), measures: toMeasures(d.measures), rows, note: str(d.note, 500), at: num(d.at), byName: str(d.byName) }
}

/** How much of a target was reached, in percent (can pass 100). null when there is no target or no number yet. */
export function reached(r: KpiRow | undefined): number | null {
  if (!r || !(r.target > 0) || typeof r.actual !== 'number') return null
  return Math.round((r.actual / r.target) * 1000) / 10
}

/**
 * The month's score out of 100: each measure's reached percent (at most 100, so one big number cannot hide a missed
 * target), weighted. Measures without a target or a weight do not count. null until every scored measure has its number.
 */
export function monthScore(measures: Measure[], rows: Record<string, KpiRow>): number | null {
  const used = measures.filter((m) => m.weight > 0 && rows[m.id]?.target > 0)
  if (!used.length || used.some((m) => typeof rows[m.id].actual !== 'number')) return null
  const w = used.reduce((a, m) => a + m.weight, 0)
  return Math.round((used.reduce((a, m) => a + m.weight * Math.min(100, reached(rows[m.id]) ?? 0), 0) / w) * 10) / 10
}

/** A person's month as it should start: their usual targets (only measures with one). */
export const startRows = (setup: KpiSetup, uid: string): Record<string, KpiRow> =>
  Object.fromEntries(Object.entries(setup.people[uid] ?? {}).map(([mid, target]) => [mid, { target }]))

export function cleanSetup(s: KpiSetup): KpiSetup {
  const measures = s.measures.filter((m) => m.name.trim()).slice(0, MAX_MEASURES).map((m) => ({ id: m.id, name: m.name.trim().slice(0, 80), unit: m.unit, weight: Math.round(Math.min(1000, Math.max(0, m.weight || 0))) }))
  return toSetup({ measures, people: s.people })
}

export function cleanRows(rows: Record<string, KpiRow>): Record<string, KpiRow> {
  const out: Record<string, KpiRow> = {}
  for (const [mid, r] of Object.entries(rows)) {
    if (!(r.target > 0) && typeof r.actual !== 'number') continue
    out[mid] = { target: num(r.target), ...(typeof r.actual === 'number' && Number.isFinite(r.actual) ? { actual: num(r.actual) } : {}) }
  }
  return out
}

/** "1,000,000 EGP", "35", "92%". */
export function valueText(v: number, unit: KpiUnit, loc = 'en-US'): string {
  const n = v.toLocaleString(loc, { maximumFractionDigits: 1 })
  return unit === 'EGP' ? `${n} EGP` : unit === 'percent' ? `${n}%` : n
}

/** The measures a month uses (those with a target), as they are now. */
export const usedMeasures = (measures: Measure[], rows: Record<string, KpiRow>) => measures.filter((m) => rows[m.id]?.target > 0).map((m) => ({ ...m }))

export function kpiCsv(measures: Measure[], rows: { name: string; m?: KpiMonth }[]): string {
  const head = ['Name', ...measures.flatMap((m) => [`${m.name} target`, `${m.name} actual`, `${m.name} reached %`]), 'Score']
  const lines = rows.map((r) => [r.name, ...measures.flatMap((m) => { const x = r.m?.rows[m.id]; return [x?.target || '', x?.actual ?? '', reached(x) ?? ''] }), (r.m && monthScore(measures, r.m.rows)) ?? ''])
  return [head, ...lines].map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
}

// ---------- Storage ----------

export type KpiBackend = {
  loadSetup(): Promise<KpiSetup>
  saveSetup(s: KpiSetup): Promise<void>
  watchMonth(month: string, on: (list: KpiMonth[]) => void, onError: (e: Error) => void): () => void
  watchMine(month: string, on: (m: KpiMonth | undefined) => void, onError: (e: Error) => void): () => void
  save(uid: string, month: string, measures: Measure[], rows: Record<string, KpiRow>, note: string): Promise<void>
  remove(uid: string, month: string): Promise<void>
}

function firestoreKpis(fs: NonNullable<typeof firestore>): KpiBackend {
  const col = collection(fs, 'kpi')
  const me = () => getAuth().currentUser
  return {
    async loadSetup() { return toSetup((await getDoc(doc(fs, 'hr', 'kpis'))).data()) },
    async saveSetup(s) { const c = cleanSetup(s); await setDoc(doc(fs, 'hr', 'kpis'), { measures: c.measures, people: c.people }) },
    watchMonth(month, on, onError) { return onSnapshot(query(col, where('month', '==', month)), (s) => on(s.docs.map((x) => toKpiMonth(x.id, x.data()))), onError) },
    watchMine(month, on, onError) {
      const u = me()
      if (!u) { on(undefined); return () => {} }
      return onSnapshot(doc(col, kpiId(u.uid, month)), (s) => on(s.exists() ? toKpiMonth(s.id, s.data()) : undefined), onError)
    },
    async save(uid, month, measures, rows, note) {
      const r = cleanRows(rows)
      await setDoc(doc(col, kpiId(uid, month)), { uid, month, measures: usedMeasures(measures, r), rows: r, note: note.trim().slice(0, 500), at: Date.now(), byName: myNameFor(me()).slice(0, 200) })
    },
    async remove(uid, month) { await deleteDoc(doc(col, kpiId(uid, month))) },
  }
}

const SKEY = 'posterpilot.demo.kpiSetup.v1'
const MKEY = 'posterpilot.demo.kpiMonths.v1'
function localKpis(): KpiBackend {
  const subs = new Set<() => void>()
  const months = (): Record<string, DocumentData> => { try { return JSON.parse(localStorage.getItem(MKEY) || '{}') } catch { return {} } }
  const store = (all: Record<string, DocumentData>) => { try { localStorage.setItem(MKEY, JSON.stringify(all)) } catch { /* this visit only */ } subs.forEach((f) => f()) }
  const sub = (f: () => void) => { subs.add(f); f(); return () => { subs.delete(f) } }
  return {
    async loadSetup() { try { const raw = localStorage.getItem(SKEY); if (raw) return toSetup(JSON.parse(raw)) } catch { /* defaults */ } return toSetup(undefined) },
    async saveSetup(s) { try { localStorage.setItem(SKEY, JSON.stringify(cleanSetup(s))) } catch { /* this visit only */ } },
    watchMonth(month, on) { return sub(() => on(Object.entries(months()).filter(([, d]) => d.month === month).map(([id, d]) => toKpiMonth(id, d)))) },
    watchMine(month, on) { return sub(() => { const d = months()[kpiId('demo-you', month)]; on(d ? toKpiMonth(kpiId('demo-you', month), d) : undefined) }) },
    async save(uid, month, measures, rows, note) { const r = cleanRows(rows); store({ ...months(), [kpiId(uid, month)]: { uid, month, measures: usedMeasures(measures, r), rows: r, note, at: Date.now(), byName: 'You' } }) },
    async remove(uid, month) { const all = months(); delete all[kpiId(uid, month)]; store(all) },
  }
}

export const kpis: KpiBackend = firestore ? /* @__PURE__ */ firestoreKpis(firestore) : /* @__PURE__ */ localKpis()
