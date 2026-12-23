import { getAuth } from 'firebase/auth'
import { addDoc, collection, deleteDoc, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where, type DocumentData } from 'firebase/firestore'
import { firestore } from './firebase'
import { addDays, cairoNow } from './logic'
import { myNameFor } from './profiles'

// Leads: people who asked about a product online (WhatsApp, Facebook, Instagram...) and have not bought yet,
// with a log of every follow-up, so the online team sees who to message again and what each customer said.
//
//   leads/{auto id}  { name, phone, username, chatUrl, platform, seller, sellerId, category, product, productId, date,
//                      status, nextOn, notes, closed, createdAt, createdBy, createdByName, updatedAt, steps: Step[] }
//
//   checkoutLeads/C<row id>  the same document plus { email, address, cart, total, delivery, orderId }: a customer who
//                      filled in the checkout on static-eg.com and did not order. n8n "Static OS - Checkout leads" adds
//                      them from the website's Checkout follow-up list (n8n/checkout/) and marks them bought when the
//                      customer orders after all. A collection of its own, so only 'leads.checkout' can read them.
//
// The page listens only to open leads (not bought, not lost). Closed ones are read once, when someone looks for them.

export const PLATFORMS = ['whatsapp', 'facebook', 'instagram', 'tiktok', 'phone', 'website', 'store', 'other'] as const
export type Platform = (typeof PLATFORMS)[number]
export const PLATFORM_LABEL: Record<Platform, string> = {
  whatsapp: 'WhatsApp', facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', phone: 'Phone call', website: 'Website', store: 'In the shop', other: 'Other',
}

export const STATUSES = ['new', 'talking', 'followup', 'won', 'lost'] as const
export type LeadStatus = (typeof STATUSES)[number]
export const STATUS_LABEL: Record<LeadStatus, string> = { new: 'New', talking: 'Talking', followup: 'Follow up', won: 'Bought', lost: 'Did not buy' }
export const isClosed = (s: LeadStatus) => s === 'won' || s === 'lost'

export const STEP_KINDS = ['added', 'contacted', 'reply', 'status', 'note'] as const
export type StepKind = (typeof STEP_KINDS)[number]
export const STEP_TITLE: Record<StepKind, string> = { added: 'Lead added', contacted: 'We followed up', reply: 'Customer said', status: 'Status changed', note: 'Note' }

export type Step = { at: number; by: string; byName: string; kind: StepKind; note: string; status?: LeadStatus }

/** What the website saved about a customer who did not finish the checkout. */
export type Checkout = {
  email: string
  address: string
  /** One product a line, "name × 2". */
  cart: string
  /** The products in EGP, without shipping. */
  total: number
  /** The delivery or pickup choice, or empty when they left before choosing. */
  delivery: string
  /** The website order they made later, or 0. */
  orderId: number
}

export type Lead = {
  id: string
  /** Set on leads that came from an unfinished website checkout. */
  checkout: Checkout | null
  name: string
  /** Phone or WhatsApp number. WhatsApp sometimes shows only a username, then `username` holds it. */
  phone: string
  username: string
  /** The link to the chat (Facebook or Instagram). */
  chatUrl: string
  platform: Platform
  /** Who on the online team handles this customer. */
  seller: string
  sellerId: string
  /** The price list category the customer was looking at. */
  category: string
  product: string
  /** The product in the price list, when it was picked from there. */
  productId: string
  /** The day the customer asked (YYYY-MM-DD, Cairo). */
  date: string
  status: LeadStatus
  /** When to message them again (YYYY-MM-DD), or empty. */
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

export type LeadFields = Pick<Lead, 'name' | 'phone' | 'username' | 'chatUrl' | 'platform' | 'seller' | 'sellerId' | 'category' | 'product' | 'productId' | 'date' | 'status' | 'nextOn' | 'notes'>

/** Only a real web link is opened from the app. */
export const safeUrl = (url: string) => (/^https?:\/\/\S+$/i.test(url.trim()) ? url.trim() : '')

/** An Egyptian mobile (01xxxxxxxxx) as WhatsApp wants it (201xxxxxxxxx). */
export function waNumber(phone: string): string {
  const d = phone.replace(/\D/g, '')
  if (d.startsWith('00')) return d.slice(2)
  if (d.startsWith('0') && d.length === 11) return `2${d}`
  return d
}

/** A lead whose follow-up day has come (or passed) and is still open. */
export const followUpDue = (l: Pick<Lead, 'nextOn' | 'closed'>, today: string) => !l.closed && l.nextOn !== '' && l.nextOn <= today

/** The days since the last thing that happened with this lead (the newest step). */
export function quietDays(l: { steps: { at: number }[]; createdAt: number }, today: string): number {
  const last = l.steps.length ? l.steps[l.steps.length - 1].at : l.createdAt
  const day = new Date(last + 2 * 3600_000).toISOString().slice(0, 10)
  let n = 0
  for (let d = day; d < today && n < 999; d = addDays(d, 1)) n++
  return n
}

export function matchesLead(l: Lead, search: string): boolean {
  const q = search.trim().toLowerCase()
  if (!q) return true
  const digits = q.replace(/\D/g, '')
  const hay = [l.name, l.username, l.product, l.category, l.seller, l.notes, l.chatUrl, l.checkout?.email ?? '', l.checkout?.address ?? '', l.checkout?.cart ?? '', ...l.steps.map((s) => s.note)].join(' ').toLowerCase()
  return q.split(/\s+/).every((w) => hay.includes(w)) || (digits.length >= 3 && l.phone.replace(/\D/g, '').includes(digits))
}

/** The lead after a step: a status step also moves the status, and any step can set the next follow-up day. */
export function applyStep(l: Pick<Lead, 'steps' | 'status' | 'nextOn'>, step: Step, nextOn?: string) {
  const status = step.kind === 'status' && step.status ? step.status : l.status
  // A closed lead needs no more follow-ups.
  const next = isClosed(status) ? '' : nextOn !== undefined ? nextOn : l.nextOn
  return { steps: [...l.steps, step], status, closed: isClosed(status), nextOn: next }
}

// ---------- Reading and writing ----------

const millis = (v: unknown) => (typeof v === 'number' ? v : (v as { toMillis?: () => number } | null)?.toMillis?.() ?? Date.now())
const str = (v: unknown, n = 2000) => (typeof v === 'string' ? v.slice(0, n) : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const oneOf = <T extends string>(list: readonly T[], v: unknown, dflt: T): T => ((list as readonly string[]).includes(str(v)) ? (v as T) : dflt)

export function toLead(id: string, d: DocumentData, fromCheckout = Boolean(d.checkout)): Lead {
  const steps = Array.isArray(d.steps)
    ? d.steps.filter((s: unknown) => s && typeof s === 'object').map((s: Record<string, unknown>): Step => ({
      at: typeof s.at === 'number' ? s.at : 0, by: str(s.by, 128), byName: str(s.byName, 200), kind: oneOf(STEP_KINDS, s.kind, 'note'), note: str(s.note),
      ...(s.status ? { status: oneOf(STATUSES, s.status, 'new') } : {}),
    }))
    : []
  const status = oneOf(STATUSES, d.status, 'new')
  // The demo keeps these fields under `checkout`, the database beside the others.
  const c = (d.checkout && typeof d.checkout === 'object' ? d.checkout : d) as Record<string, unknown>
  const checkout = fromCheckout
    ? { email: str(c.email, 200), address: str(c.address), cart: str(c.cart), total: num(c.total), delivery: str(c.delivery, 200), orderId: num(c.orderId) }
    : null
  return {
    id, checkout, name: str(d.name), phone: str(d.phone), username: str(d.username), chatUrl: str(d.chatUrl), platform: oneOf(PLATFORMS, d.platform, 'other'),
    seller: str(d.seller), sellerId: str(d.sellerId), category: str(d.category), product: str(d.product), productId: str(d.productId), date: str(d.date),
    status, nextOn: str(d.nextOn), notes: str(d.notes), closed: isClosed(status), createdAt: millis(d.createdAt), createdBy: str(d.createdBy),
    createdByName: str(d.createdByName), updatedAt: millis(d.updatedAt), steps,
  }
}

/** Trims every field to what the database accepts. */
export function cleanFields(f: LeadFields): LeadFields {
  const cut = (s: string, n: number) => s.trim().slice(0, n)
  return {
    name: cut(f.name, 120), phone: cut(f.phone, 40), username: cut(f.username, 120), chatUrl: cut(f.chatUrl, 500), platform: f.platform,
    seller: cut(f.seller, 120), sellerId: cut(f.sellerId, 128), category: cut(f.category, 80), product: cut(f.product, 300), productId: cut(f.productId, 40),
    date: cut(f.date, 10), status: f.status, nextOn: isClosed(f.status) ? '' : cut(f.nextOn, 10), notes: cut(f.notes, 2000),
  }
}

/** Who n8n signs as on the leads it adds from the website checkout. */
export const CHECKOUT_BY = 'website-checkout'

/** Enough to reach the customer again: a number, a username, or a chat link. */
export const reachable = (f: Pick<LeadFields, 'phone' | 'username' | 'chatUrl'>) => Boolean(f.phone.trim() || f.username.trim() || safeUrl(f.chatUrl))

type Me = { uid: string; name: string }
export function me(): Me {
  if (!firestore) return { uid: 'demo-you', name: 'You' }
  const u = getAuth(firestore.app).currentUser
  return { uid: u?.uid ?? '', name: myNameFor(u) }
}
export const stepBy = (kind: StepKind, note: string, status?: LeadStatus): Step => {
  const m = me()
  return { at: Date.now(), by: m.uid, byName: m.name, kind, note: note.trim().slice(0, 1000), ...(status ? { status } : {}) }
}

export interface LeadBackend {
  /** `withCheckout`: also the customers who did not finish the website checkout ('leads.checkout'). */
  watchOpen(onData: (list: Lead[]) => void, onError: (e: Error) => void, withCheckout: boolean): () => void
  loadClosed(withCheckout: boolean): Promise<Lead[]>
  create(fields: LeadFields): Promise<Lead>
  edit(l: Lead, fields: LeadFields): Promise<void>
  addStep(l: Lead, step: Step, nextOn?: string): Promise<void>
  remove(l: Lead): Promise<void>
}

function firstSteps(f: LeadFields): Step[] {
  const first = stepBy('added', '')
  return f.status !== 'new' ? [first, { ...stepBy('status', '', f.status), at: first.at + 1 }] : [first]
}

function firestoreLeads(fs: NonNullable<typeof firestore>): LeadBackend {
  const col = collection(fs, 'leads')
  const web = collection(fs, 'checkoutLeads')
  const at = (l: Lead) => doc(l.checkout ? web : col, l.id)
  return {
    watchOpen(onData, onError, withCheckout) {
      const open = where('closed', '==', false)
      if (!withCheckout) return onSnapshot(query(col, open), (snap) => onData(snap.docs.map((x) => toLead(x.id, x.data()))), onError)
      // Two lists shown as one. The team's own leads still show when the checkout list cannot be read
      // (the latest database rules not published yet), with the reason above them.
      let mine: Lead[] | null = null
      let theirs: Lead[] | null = null
      let failed: Error | null = null
      const send = () => {
        if (!mine || !theirs) return
        onData([...mine, ...theirs])
        if (failed) onError(failed)
      }
      const stops = [
        onSnapshot(query(col, open), (snap) => { mine = snap.docs.map((x) => toLead(x.id, x.data())); send() }, onError),
        onSnapshot(query(web, open), (snap) => { theirs = snap.docs.map((x) => toLead(x.id, x.data(), true)); failed = null; send() },
          (e) => { theirs = []; failed = e; send() }),
      ]
      return () => stops.forEach((stop) => stop())
    },
    async loadClosed(withCheckout) {
      // Newest first, without a special index: the latest changed leads, keeping the closed ones.
      const latest = [orderBy('updatedAt', 'desc'), limit(200)] as const
      const [mine, theirs] = await Promise.all([getDocs(query(col, ...latest)), withCheckout ? getDocs(query(web, ...latest)) : null])
      return [...mine.docs.map((x) => toLead(x.id, x.data())), ...(theirs?.docs ?? []).map((x) => toLead(x.id, x.data(), true))].filter((x) => x.closed)
    },
    async create(fields) {
      const m = me()
      const f = cleanFields(fields)
      const steps = firstSteps(f)
      const ref = await addDoc(col, { ...f, closed: isClosed(f.status), createdAt: serverTimestamp(), createdBy: m.uid, createdByName: m.name, updatedAt: serverTimestamp(), steps })
      return { id: ref.id, checkout: null, ...f, closed: isClosed(f.status), createdAt: Date.now(), createdBy: m.uid, createdByName: m.name, updatedAt: Date.now(), steps }
    },
    async edit(l, fields) {
      const f = cleanFields(fields)
      // A status changed in the form is logged like one changed on the page.
      const extra = f.status !== l.status ? applyStep(l, stepBy('status', '', f.status), f.nextOn) : { closed: isClosed(f.status) }
      await updateDoc(at(l), { ...f, ...extra, updatedAt: serverTimestamp() })
    },
    async addStep(l, step, nextOn) {
      await updateDoc(at(l), { ...applyStep(l, step, nextOn), updatedAt: serverTimestamp() })
    },
    async remove(l) {
      await deleteDoc(at(l))
    },
  }
}

// ---------- Demo mode: kept in this browser ----------

const LOCAL_KEY = 'posterpilot.demo.leads.v2'
const localListeners = new Set<() => void>()

function demoLeads(): Lead[] {
  const today = cairoNow().date
  const day = (n: number) => addDays(today, n)
  const at = (n: number, h: number) => new Date(`${day(n)}T${String(h).padStart(2, '0')}:00:00+02:00`).getTime()
  const s = (kind: StepKind, n: number, h: number, byName: string, note = '', status?: LeadStatus): Step => ({ at: at(n, h), by: byName, byName, kind, note, ...(status ? { status } : {}) })
  const base = { username: '', chatUrl: '', productId: '', sellerId: '', notes: '', nextOn: '', createdBy: 'demo' }
  const mk = (id: string, x: Omit<Lead, 'id' | 'createdAt' | 'updatedAt' | 'createdByName' | 'closed' | 'checkout' | keyof typeof base> & Partial<Lead>): Lead =>
    ({ ...base, checkout: null, id, createdAt: x.steps[0].at, updatedAt: x.steps[x.steps.length - 1].at, createdByName: x.steps[0].byName, ...x, closed: isClosed(x.status) })
  return [
    mk('L1', { name: 'Ahmed Samy', phone: '01001234567', platform: 'whatsapp', seller: 'Mona', category: 'VGA', product: 'Gigabyte GeForce RTX 4060 Eagle OC 8G', date: day(-3), status: 'followup', nextOn: day(0), notes: 'Wants it with a 650W power supply.', steps: [s('added', -3, 13, 'Mona'), s('reply', -3, 13, 'Mona', 'Asked if the price includes installation.'), s('status', -3, 14, 'Mona', '', 'followup')] }),
    mk('L2', { name: 'Sara Mohamed', phone: '', username: 'sara.m', platform: 'whatsapp', seller: 'Mona', category: 'Monitor', product: 'Samsung Odyssey G5 27" 165Hz', date: day(-1), status: 'talking', nextOn: day(1), steps: [s('added', -1, 17, 'Mona'), s('contacted', -1, 18, 'Mona', 'Sent the price and the warranty.'), s('status', -1, 18, 'Mona', '', 'talking')] }),
    mk('L3', { name: 'Omar Khaled', phone: '', chatUrl: 'https://www.facebook.com/messages/t/1000000000', platform: 'facebook', seller: 'Yousef', category: 'Laptop', product: 'Lenovo LOQ 15 i5 RTX 4050', date: day(-6), status: 'followup', nextOn: day(-2), steps: [s('added', -6, 12, 'Yousef'), s('reply', -5, 15, 'Yousef', 'Will decide after his salary on the 1st.'), s('status', -5, 15, 'Yousef', '', 'followup')] }),
    mk('L4', { name: 'Mariam Adel', phone: '01122233344', platform: 'instagram', seller: 'Yousef', category: 'Acc', product: 'Redragon K552 Kumara', date: day(0), status: 'new', steps: [s('added', 0, 11, 'Yousef')] }),
    mk('L5', { name: 'Hassan Ali', phone: '01234567890', platform: 'phone', seller: 'Mona', category: 'CPU', product: 'AMD Ryzen 5 7600', date: day(-10), status: 'won', steps: [s('added', -10, 12, 'Mona'), s('contacted', -8, 12, 'Mona', 'Gave him 300 EGP off.'), s('status', -7, 16, 'Mona', 'Ordered on the website.', 'won')] }),
    mk('C6', { name: 'Youssef Tarek', phone: '01098765432', platform: 'website', seller: '', category: '', product: 'MSI GeForce RTX 5060 Ventus 2X 8GB + 1 more', date: day(0), status: 'new', createdBy: CHECKOUT_BY, checkout: { email: 'youssef@example.com', address: '12 El Horreya St, Alexandria', cart: 'MSI GeForce RTX 5060 Ventus 2X 8GB × 1\nCorsair CX650 650W × 1', total: 24500, delivery: 'Home delivery', orderId: 0 }, steps: [s('added', 0, 12, 'Website checkout', 'Filled in the checkout and left without ordering.')] }),
  ]
}

function localAll(): Lead[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEY)
    if (raw) return (JSON.parse(raw) as Lead[]).map((x) => toLead(x.id, x))
  } catch { /* fall through to the samples */ }
  return demoLeads()
}
let localMem: Lead[] | null = null
const localGet = () => (localMem ??= localAll())
const localPut = (list: Lead[]) => {
  localMem = list
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(list)) } catch { /* the demo then lasts for this visit */ }
  localListeners.forEach((l) => l())
}
const localChange = (id: string, patch: Partial<Lead>) => localPut(localGet().map((x) => (x.id === id ? { ...x, ...patch, updatedAt: Date.now() } : x)))

function localLeads(): LeadBackend {
  return {
    watchOpen(onData, _, withCheckout) {
      const send = () => onData(localGet().filter((x) => !x.closed && (!x.checkout || withCheckout)))
      send()
      localListeners.add(send)
      return () => localListeners.delete(send)
    },
    async loadClosed(withCheckout) { return localGet().filter((x) => x.closed && (!x.checkout || withCheckout)) },
    async create(fields) {
      const f = cleanFields(fields)
      const l: Lead = { id: `L${Date.now()}`, checkout: null, ...f, closed: isClosed(f.status), createdAt: Date.now(), createdBy: 'demo-you', createdByName: 'You', updatedAt: Date.now(), steps: firstSteps(f) }
      localPut([...localGet(), l])
      return l
    },
    async edit(l, fields) {
      const f = cleanFields(fields)
      localChange(l.id, { ...f, ...(f.status !== l.status ? applyStep(l, stepBy('status', '', f.status), f.nextOn) : { closed: isClosed(f.status) }) })
    },
    async addStep(l, step, nextOn) { localChange(l.id, applyStep(l, step, nextOn)) },
    async remove(l) { localPut(localGet().filter((x) => x.id !== l.id)) },
  }
}

export const leads: LeadBackend = firestore ? firestoreLeads(firestore) : localLeads()
