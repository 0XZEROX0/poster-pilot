import { getAuth } from 'firebase/auth'
import { collection, doc, getDoc, onSnapshot, query, setDoc, where, type DocumentData } from 'firebase/firestore'
import { firestore } from './firebase'
import { myNameFor } from './profiles'
import { UNITS, type Totals, type Unit } from './hr'

// Bonuses: the good side of the month, recorded the way penalties are. Nothing is paid from here until the
// salary sheet exists; the month-end report shows them.
//
//   hr/bonus            { att: AttRule }   the perfect-attendance bonus, set by 'Bonuses'
//   bonus/{uid}_{month} { uid, month, list: Bonus[], skipAtt? }
//                       one-time bonuses HR gives with a reason; skipAtt = HR took the attendance bonus back that month.
//
// The perfect-attendance bonus is not stored: it is worked out from the month's attendance, so it always matches it.
// HR chooses how many absences, late arrivals and early leaves still count as perfect ("let it slide").

export type AttRule = { on: boolean; amount: number; unit: Unit; absent: number; late: number; early: number; noOut: number }
export type BonusRules = { att: AttRule }
export type Bonus = { at: number; by: string; byName: string; date: string; amount: number; unit: Unit; reason: string }
export type BonusMonth = { id: string; uid: string; month: string; list: Bonus[]; skipAtt: boolean }

export const DEFAULT_ATT: AttRule = { on: false, amount: 500, unit: 'EGP', absent: 0, late: 0, early: 0, noOut: 0 }
const num = (v: unknown, def: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : def)
const str = (v: unknown, n = 200) => (typeof v === 'string' ? v.slice(0, n) : '')
const unitOf = (v: unknown): Unit => ((UNITS as readonly string[]).includes(str(v)) ? (v as Unit) : 'EGP')
export const bonusId = (uid: string, month: string) => `${uid}_${month}`

export function toAttRule(a: Record<string, unknown> | undefined): AttRule {
  if (!a || typeof a !== 'object') return { ...DEFAULT_ATT }
  const unit = unitOf(a.unit)
  return { on: a.on === true, unit, amount: num(a.amount, DEFAULT_ATT.amount, unit === 'EGP' ? 1e6 : 60), absent: Math.round(num(a.absent, 0, 31)), late: Math.round(num(a.late, 0, 31)), early: Math.round(num(a.early, 0, 31)), noOut: Math.round(num(a.noOut, 0, 31)) }
}
export const toBonusRules = (d: DocumentData | undefined): BonusRules => ({ att: toAttRule(d?.att) })

export function toBonusMonth(id: string, d: DocumentData): BonusMonth {
  const list = (Array.isArray(d.list) ? d.list : []).map((b: Record<string, unknown>) => ({ at: num(b.at, 0, 1e15), by: str(b.by, 128), byName: str(b.byName), date: str(b.date, 10), amount: num(b.amount, 0, 1e6), unit: unitOf(b.unit), reason: str(b.reason, 500) }))
  return { id, uid: str(d.uid, 128), month: str(d.month, 7), list, skipAtt: d.skipAtt === true }
}

export type AttCheck = { ok: boolean; why: string[] }
/**
 * Did the month earn the perfect-attendance bonus? Only a month with shifts can; the counts HR lets slide are
 * allowed. `why` lists what went over (for HR to see).
 */
export function perfectAttendance(totals: Totals, rule: AttRule): AttCheck {
  if (!rule.on) return { ok: false, why: [] }
  if (!totals.scheduled) return { ok: false, why: ['no shifts'] }
  const why: string[] = []
  if (totals.absent > rule.absent) why.push(`absent ${totals.absent}`)
  if (totals.lateDays > rule.late) why.push(`late ${totals.lateDays}`)
  if (totals.earlyDays > rule.early) why.push(`early ${totals.earlyDays}`)
  if (totals.noOut > rule.noOut) why.push(`no clock-out ${totals.noOut}`)
  return { ok: !why.length, why }
}

/** All the month's bonuses as totals by unit: one-time ones, plus the attendance bonus when earned and not taken back. */
export function bonusTotals(list: Bonus[], att: { ok: boolean; rule: AttRule; skip: boolean }): Record<Unit, number> {
  const out: Record<Unit, number> = { EGP: 0, hours: 0, days: 0 }
  for (const b of list) out[b.unit] += b.amount
  if (att.ok && !att.skip) out[att.rule.unit] += att.rule.amount
  return out
}

// ---------- Storage ----------

export type BonusBackend = {
  loadRules(): Promise<BonusRules>
  saveRules(r: BonusRules): Promise<void>
  watchMonth(month: string, on: (list: BonusMonth[]) => void, onError: (e: Error) => void): () => void
  watchMine(month: string, on: (m: BonusMonth | undefined) => void, onError: (e: Error) => void): () => void
  /** Writes the person's whole month (the list after a bonus is given or taken back, and skipAtt). */
  save(uid: string, month: string, list: Bonus[], skipAtt: boolean): Promise<void>
}
const me = () => (firestore ? getAuth().currentUser : null)
export const newBonus = (b: Omit<Bonus, 'at' | 'by' | 'byName'>): Bonus => ({ ...b, at: Date.now(), by: me()?.uid ?? 'demo-you', byName: (me() ? myNameFor(me()) : 'You').slice(0, 200), reason: b.reason.trim().slice(0, 500) })

function firestoreBonus(fs: NonNullable<typeof firestore>): BonusBackend {
  const col = collection(fs, 'bonus')
  return {
    async loadRules() { return toBonusRules((await getDoc(doc(fs, 'hr', 'bonus'))).data()) },
    async saveRules(r) { await setDoc(doc(fs, 'hr', 'bonus'), { att: toAttRule(r.att) }) },
    watchMonth(month, on, onError) { return onSnapshot(query(col, where('month', '==', month)), (s) => on(s.docs.map((x) => toBonusMonth(x.id, x.data()))), onError) },
    watchMine(month, on, onError) {
      const u = me()
      if (!u) { on(undefined); return () => {} }
      return onSnapshot(doc(col, bonusId(u.uid, month)), (s) => on(s.exists() ? toBonusMonth(s.id, s.data()) : undefined), onError)
    },
    async save(uid, month, list, skipAtt) { await setDoc(doc(col, bonusId(uid, month)), { uid, month, list: list.slice(-50), skipAtt }) },
  }
}

const RKEY = 'posterpilot.demo.bonusRules.v1'
const MKEY = 'posterpilot.demo.bonusMonths.v1'
function localBonus(): BonusBackend {
  const subs = new Set<() => void>()
  const all = (): Record<string, DocumentData> => { try { return JSON.parse(localStorage.getItem(MKEY) || '{}') } catch { return {} } }
  const sub = (f: () => void) => { subs.add(f); f(); return () => { subs.delete(f) } }
  return {
    async loadRules() { try { const raw = localStorage.getItem(RKEY); if (raw) return toBonusRules(JSON.parse(raw)) } catch { /* defaults */ } return toBonusRules(undefined) },
    async saveRules(r) { try { localStorage.setItem(RKEY, JSON.stringify({ att: toAttRule(r.att) })) } catch { /* this visit only */ } },
    watchMonth(month, on) { return sub(() => on(Object.entries(all()).filter(([, d]) => d.month === month).map(([id, d]) => toBonusMonth(id, d)))) },
    watchMine(month, on) { return sub(() => { const d = all()[bonusId('demo-you', month)]; on(d ? toBonusMonth(bonusId('demo-you', month), d) : undefined) }) },
    async save(uid, month, list, skipAtt) { try { localStorage.setItem(MKEY, JSON.stringify({ ...all(), [bonusId(uid, month)]: { uid, month, list, skipAtt } })) } catch { /* this visit only */ } subs.forEach((f) => f()) },
  }
}

export const bonus: BonusBackend = firestore ? /* @__PURE__ */ firestoreBonus(firestore) : /* @__PURE__ */ localBonus()
