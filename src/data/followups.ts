import { addDoc, collection, deleteDoc, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where, type DocumentData } from 'firebase/firestore'
import { firestore } from './firebase'
import { asLines, clean, type Build, type Line } from './builder'
import { me, quietDays, waNumber } from './leads'
import { addDays, cairoNow } from './logic'

export { quietDays, waNumber }

// Store follow-up: quotations made in the shop for a customer who did not buy, saved from the Builder with the
// customer's name and phone, so the online team can call them later and learn why (a better price somewhere else,
// a problem in the shop...) and how much the other price was.
//
//   followups/{auto id}  { name, phone, sales, lines, extra, buildDiscount, vat (only when on), total, quoteId, date,
//                          status, reason, otherPrice, otherShop, nextOn, notes, closed,
//                          createdAt, createdBy, createdByName, updatedAt, steps: Step[] }
//
// The page listens only to open ones. Bought and did-not-buy ones are read once, when someone looks for them.

export const STATUSES = ['new', 'contacted', 'followup', 'won', 'lost'] as const
export type FollowStatus = (typeof STATUSES)[number]
export const STATUS_LABEL: Record<FollowStatus, string> = { new: 'Not called yet', contacted: 'Called', followup: 'Call again', won: 'Bought', lost: 'Did not buy' }
export const isClosed = (s: FollowStatus) => s === 'won' || s === 'lost'

/** Why the customer did not buy. '' = not known yet. */
export const REASONS = ['', 'price', 'budget', 'thinking', 'stock', 'product', 'store', 'elsewhere', 'noanswer', 'other'] as const
export type Reason = (typeof REASONS)[number]
export const REASON_LABEL: Record<Reason, string> = {
  '': 'Not known yet', price: 'Found a better price', budget: 'Over their budget', thinking: 'Still thinking', stock: 'A part was not available', product: 'Did not find the product they wanted',
  store: 'A problem in the store', elsewhere: 'Bought from another shop', noanswer: 'Did not answer', other: 'Other reason',
}
/** Reasons where the other shop's price is worth writing down. */
export const asksPrice = (r: Reason) => r === 'price' || r === 'elsewhere'

export const STEP_KINDS = ['saved', 'called', 'reply', 'status', 'reason', 'note'] as const
export type StepKind = (typeof STEP_KINDS)[number]
export const STEP_TITLE: Record<StepKind, string> = { saved: 'Saved from the Builder', called: 'We called', reply: 'Customer said', status: 'Status changed', reason: 'Reason', note: 'Note' }

export type Step = { at: number; by: string; byName: string; kind: StepKind; note: string; status?: FollowStatus }

export type FollowUp = {
  id: string
  name: string
  phone: string
  /** The sales man on the quotation. */
  sales: string
  lines: Line[]
  extra: number
  buildDiscount: boolean
  /** 14% VAT was added; `total` has it in. */
  vat?: boolean
  /** The quotation's total, in EGP. */
  total: number
  /** The saved quote it came from, if it was saved too. */
  quoteId: string
  /** The day of the quotation (YYYY-MM-DD, Cairo). */
  date: string
  status: FollowStatus
  reason: Reason
  /** The price the customer found somewhere else (EGP), 0 when none. */
  otherPrice: number
  otherShop: string
  /** When to call them again (YYYY-MM-DD), or empty. */
  nextOn: string
  notes: string
  closed: boolean
  createdAt: number
  createdBy: string
  createdByName: string
  updatedAt: number
  /** Oldest first. */
  steps: Step[]
}

/** What the follow-up team fills in about why the customer did not buy. */
export type ReasonFields = Pick<FollowUp, 'reason' | 'otherPrice' | 'otherShop'>
/** The details someone with 'Edit store follow-ups' may change. */
export type DetailFields = Pick<FollowUp, 'name' | 'phone' | 'notes'>

export const followUpDue = (f: Pick<FollowUp, 'nextOn' | 'closed'>, today: string) => !f.closed && f.nextOn !== '' && f.nextOn <= today

/** How much more (or, below 0, less) our quotation was than the price they found. Null when no price was written. */
export const priceGap = (f: Pick<FollowUp, 'total' | 'otherPrice'>) => (f.otherPrice > 0 ? Math.round(f.total - f.otherPrice) : null)

export function matchesFollowUp(f: FollowUp, search: string): boolean {
  const q = search.trim().toLowerCase()
  if (!q) return true
  const digits = q.replace(/\D/g, '')
  const hay = [f.name, f.sales, f.notes, f.otherShop, f.createdByName, ...f.lines.map((l) => l.name), ...f.steps.map((s) => s.note)].join(' ').toLowerCase()
  return q.split(/\s+/).every((w) => hay.includes(w)) || (digits.length >= 3 && f.phone.replace(/\D/g, '').includes(digits))
}

/** After a step: a status step moves the status, and any step can set the next call day. */
export function applyStep(f: Pick<FollowUp, 'steps' | 'status' | 'nextOn'>, step: Step, nextOn?: string) {
  const status = step.kind === 'status' && step.status ? step.status : f.status
  const next = isClosed(status) ? '' : nextOn !== undefined ? nextOn : f.nextOn
  return { steps: [...f.steps, step], status, closed: isClosed(status), nextOn: next }
}

/** The reason in one line for the log: "Found a better price: 41,500 EGP at Sigma". */
export function reasonText(r: ReasonFields): string {
  const bits = [r.otherPrice > 0 ? `${r.otherPrice.toLocaleString('en-US')} EGP` : '', r.otherShop.trim() ? `@ ${r.otherShop.trim()}` : ''].filter(Boolean).join(' ')
  return [REASON_LABEL[r.reason], asksPrice(r.reason) ? bits : ''].filter(Boolean).join(': ')
}

export const cleanReason = (r: ReasonFields): ReasonFields => ({
  reason: r.reason,
  otherPrice: asksPrice(r.reason) ? Math.max(0, Math.min(10_000_000, Math.round(Number(r.otherPrice) || 0))) : 0,
  otherShop: asksPrice(r.reason) ? r.otherShop.trim().slice(0, 120) : '',
})
export const cleanDetails = (d: DetailFields): DetailFields => ({ name: d.name.trim().slice(0, 120), phone: d.phone.trim().slice(0, 40), notes: d.notes.trim().slice(0, 2000) })

/** A phone number good enough to call: at least 8 digits. */
export const phoneOk = (phone: string) => phone.replace(/\D/g, '').length >= 8

export const stepBy = (kind: StepKind, note: string, status?: FollowStatus): Step => {
  const m = me()
  return { at: Date.now(), by: m.uid, byName: m.name, kind, note: note.trim().slice(0, 1000), ...(status ? { status } : {}) }
}

// ---------- Reading and writing ----------

const millis = (v: unknown) => (typeof v === 'number' ? v : (v as { toMillis?: () => number } | null)?.toMillis?.() ?? Date.now())
const str = (v: unknown, n = 2000) => (typeof v === 'string' ? v.slice(0, n) : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const oneOf = <T extends string>(list: readonly T[], v: unknown, dflt: T): T => ((list as readonly string[]).includes(str(v)) ? (v as T) : dflt)

export function toFollowUp(id: string, d: DocumentData): FollowUp {
  const steps = Array.isArray(d.steps)
    ? d.steps.filter((s: unknown) => s && typeof s === 'object').map((s: Record<string, unknown>): Step => ({
      at: typeof s.at === 'number' ? s.at : 0, by: str(s.by, 128), byName: str(s.byName, 200), kind: oneOf(STEP_KINDS, s.kind, 'note'), note: str(s.note),
      ...(s.status ? { status: oneOf(STATUSES, s.status, 'new') } : {}),
    }))
    : []
  const status = oneOf(STATUSES, d.status, 'new')
  return {
    id, name: str(d.name), phone: str(d.phone), sales: str(d.sales), lines: asLines(d.lines), extra: num(d.extra), buildDiscount: d.buildDiscount !== false, vat: d.vat === true,
    total: num(d.total), quoteId: str(d.quoteId), date: str(d.date), status, reason: oneOf(REASONS, d.reason, ''), otherPrice: num(d.otherPrice),
    otherShop: str(d.otherShop), nextOn: str(d.nextOn), notes: str(d.notes), closed: isClosed(status), createdAt: millis(d.createdAt),
    createdBy: str(d.createdBy), createdByName: str(d.createdByName), updatedAt: millis(d.updatedAt), steps,
  }
}

/** What goes into the database for a quotation saved for follow-up. */
export function newBody(b: Build, total: number, who: { name: string; phone: string; note: string }, date = cairoNow().date) {
  const q = clean(b)
  const note = who.note.trim().slice(0, 1000)
  const m = me()
  return {
    name: who.name.trim().slice(0, 120), phone: who.phone.trim().slice(0, 40), sales: q.sales, lines: q.lines, extra: q.extra, buildDiscount: q.buildDiscount, ...(b.vat ? { vat: true } : {}),
    total: Math.round(Number(total) || 0), quoteId: (b.id ?? '').slice(0, 60), date, status: 'new' as FollowStatus, reason: '' as Reason, otherPrice: 0, otherShop: '',
    nextOn: addDays(date, 1), notes: note, closed: false, createdBy: m.uid, createdByName: m.name,
    steps: [{ ...stepBy('saved', note), by: m.uid, byName: m.name }],
  }
}

export interface FollowUpBackend {
  watchOpen(onData: (list: FollowUp[]) => void, onError: (e: Error) => void): () => void
  loadClosed(): Promise<FollowUp[]>
  /** Saves a quotation from the Builder. Returns the new id. */
  create(b: Build, total: number, who: { name: string; phone: string; note: string }): Promise<string>
  addStep(f: FollowUp, step: Step, nextOn?: string): Promise<void>
  setReason(f: FollowUp, r: ReasonFields): Promise<void>
  /** Marks it Did not buy together with why, in one change (and what the customer said, if written). */
  notBought(f: FollowUp, r: ReasonFields, note: string): Promise<void>
  editDetails(f: FollowUp, d: DetailFields): Promise<void>
  remove(f: FollowUp): Promise<void>
}

function reasonPatch(f: FollowUp, r: ReasonFields) {
  const c = cleanReason(r)
  return { ...c, steps: [...f.steps, stepBy('reason', reasonText(c))] }
}

/** Did not buy, with the reason: the log gets what they said, the reason and the status, oldest first. */
export function lostPatch(f: Pick<FollowUp, 'steps' | 'status' | 'nextOn'>, r: ReasonFields, note: string) {
  const c = cleanReason(r)
  const said = note.trim() ? [stepBy('reply', note)] : []
  const why = { ...stepBy('reason', reasonText(c)), at: Date.now() + 1 }
  const moved = applyStep({ ...f, steps: [...f.steps, ...said, why] }, { ...stepBy('status', '', 'lost'), at: Date.now() + 2 })
  return { ...c, ...moved }
}

function firestoreFollowUps(fs: NonNullable<typeof firestore>): FollowUpBackend {
  const col = collection(fs, 'followups')
  return {
    watchOpen(onData, onError) {
      return onSnapshot(query(col, where('closed', '==', false)), (snap) => onData(snap.docs.map((x) => toFollowUp(x.id, x.data()))), onError)
    },
    async loadClosed() {
      const snap = await getDocs(query(col, orderBy('updatedAt', 'desc'), limit(200)))
      return snap.docs.map((x) => toFollowUp(x.id, x.data())).filter((x) => x.closed)
    },
    async create(b, total, who) {
      const ref = await addDoc(col, { ...newBody(b, total, who), createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
      return ref.id
    },
    async addStep(f, step, nextOn) {
      await updateDoc(doc(col, f.id), { ...applyStep(f, step, nextOn), updatedAt: serverTimestamp() })
    },
    async setReason(f, r) {
      await updateDoc(doc(col, f.id), { ...reasonPatch(f, r), updatedAt: serverTimestamp() })
    },
    async notBought(f, r, note) {
      await updateDoc(doc(col, f.id), { ...lostPatch(f, r, note), updatedAt: serverTimestamp() })
    },
    async editDetails(f, d) {
      await updateDoc(doc(col, f.id), { ...cleanDetails(d), updatedAt: serverTimestamp() })
    },
    async remove(f) {
      await deleteDoc(doc(col, f.id))
    },
  }
}

// ---------- Demo mode: kept in this browser ----------

const LOCAL_KEY = 'posterpilot.demo.followups.v1'
const localListeners = new Set<() => void>()

function demoFollowUps(): FollowUp[] {
  const today = cairoNow().date
  const day = (n: number) => addDays(today, n)
  const at = (n: number, h: number) => new Date(`${day(n)}T${String(h).padStart(2, '0')}:00:00+02:00`).getTime()
  const s = (kind: StepKind, n: number, h: number, byName: string, note = '', status?: FollowStatus): Step => ({ at: at(n, h), by: byName, byName, kind, note, ...(status ? { status } : {}) })
  const line = (slot: string, name: string, price: number, qty = 1): Line => ({ id: `${slot}${price}`, slot, name, qty, warranty: 3, alone: price, in: price })
  const mk = (id: string, x: Partial<FollowUp> & Pick<FollowUp, 'name' | 'phone' | 'sales' | 'total' | 'date' | 'status' | 'steps' | 'lines'>): FollowUp => ({
    id, extra: 0, buildDiscount: true, quoteId: '', reason: '', otherPrice: 0, otherShop: '', nextOn: '', notes: '', createdBy: 'demo',
    createdAt: x.steps[0].at, updatedAt: x.steps[x.steps.length - 1].at, createdByName: x.steps[0].byName, closed: isClosed(x.status), ...x,
  })
  const pc = [line('cpu', 'AMD Ryzen 5 7600', 9800), line('mb', 'MSI B650M Gaming Plus WiFi', 8200), line('ram', 'Kingston Fury Beast 16GB DDR5 5600', 2900, 2), line('gpu', 'Gigabyte GeForce RTX 4060 Eagle OC 8G', 16500), line('ssd', 'Lexar NM790 1TB', 4100)]
  return [
    mk('F1', { name: 'Karim Fathy', phone: '01001234567', sales: 'Ahmed', lines: pc, total: 44400, date: day(-1), status: 'new', nextOn: day(0), notes: 'Wants to check with his brother first.', steps: [s('saved', -1, 18, 'Ahmed', 'Wants to check with his brother first.')] }),
    mk('F2', { name: 'Nour Hassan', phone: '01122233344', sales: 'Omar', lines: pc.slice(0, 3), total: 23800, date: day(-4), status: 'followup', nextOn: day(2), reason: 'thinking', steps: [s('saved', -4, 16, 'Omar'), s('called', -2, 13, 'Mona', 'Waiting for his salary.'), s('status', -2, 13, 'Mona', '', 'followup'), s('reason', -2, 13, 'Mona', 'Still thinking')] }),
    mk('F3', { name: 'Youssef Adel', phone: '01234567890', sales: 'Ahmed', lines: pc, total: 44400, date: day(-6), status: 'lost', reason: 'price', otherPrice: 42900, otherShop: 'Sigma', steps: [s('saved', -6, 20, 'Ahmed'), s('called', -4, 12, 'Mona', 'Found the same build cheaper.'), s('reason', -4, 12, 'Mona', 'Found a better price: 42,900 EGP @ Sigma'), s('status', -4, 12, 'Mona', '', 'lost')] }),
    mk('F4', { name: 'Hady Samir', phone: '01011112222', sales: 'Omar', lines: pc.slice(3), total: 20600, date: day(-3), status: 'contacted', reason: 'store', steps: [s('saved', -3, 15, 'Omar'), s('called', -2, 11, 'Mona', 'Waited too long in the shop, nobody helped him at first.'), s('status', -2, 11, 'Mona', '', 'contacted'), s('reason', -2, 11, 'Mona', 'A problem in the store')] }),
  ]
}

function localAll(): FollowUp[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEY)
    if (raw) return (JSON.parse(raw) as FollowUp[]).map((x) => toFollowUp(x.id, x))
  } catch { /* fall through to the samples */ }
  return demoFollowUps()
}
let localMem: FollowUp[] | null = null
const localGet = () => (localMem ??= localAll())
const localPut = (list: FollowUp[]) => {
  localMem = list
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(list)) } catch { /* the demo then lasts for this visit */ }
  localListeners.forEach((l) => l())
}
const localChange = (id: string, patch: Partial<FollowUp>) => localPut(localGet().map((x) => (x.id === id ? { ...x, ...patch, updatedAt: Date.now() } : x)))

function localFollowUps(): FollowUpBackend {
  return {
    watchOpen(onData) {
      const send = () => onData(localGet().filter((x) => !x.closed))
      send()
      localListeners.add(send)
      return () => localListeners.delete(send)
    },
    async loadClosed() { return localGet().filter((x) => x.closed) },
    async create(b, total, who) {
      const id = `F${Date.now()}`
      localPut([...localGet(), toFollowUp(id, { ...newBody(b, total, who), createdAt: Date.now(), updatedAt: Date.now() })])
      return id
    },
    async addStep(f, step, nextOn) { localChange(f.id, applyStep(f, step, nextOn)) },
    async setReason(f, r) { localChange(f.id, reasonPatch(f, r)) },
    async notBought(f, r, note) { localChange(f.id, lostPatch(f, r, note)) },
    async editDetails(f, d) { localChange(f.id, cleanDetails(d)) },
    async remove(f) { localPut(localGet().filter((x) => x.id !== f.id)) },
  }
}

export const followups: FollowUpBackend = firestore ? firestoreFollowUps(firestore) : localFollowUps()
