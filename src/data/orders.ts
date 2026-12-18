import { getAuth } from 'firebase/auth'
import { myNameFor } from './profiles'
import { collection, deleteDoc, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, type DocumentData } from 'firebase/firestore'
import { firestore } from './firebase'
import { addDays, cairoNow } from './logic'
import { paperDate, waNumber } from './tickets'

// Orders: the orders customers place on static-eg.com (WooCommerce), followed in the app.
//
//   orders/W<website order id>   one order, with its whole event log inside (one read per order)
//
// The engine (n8n "Static OS - Website orders") makes each document and keeps the website part up to date.
// The app only changes what happens in the shop: the status, the agreed price, the pickup or delivery date
// and time, the payments and the steps. A status changed here is put in `want` (the WooCommerce status to
// send); the engine sends it to the website and empties `want`. A status changed on the website comes back
// as a "website" step, unless the app has a change of its own still waiting to be sent (the app wins then).
//
//   orders/M<random>             an order added by hand in the app (WhatsApp, phone, in the shop): same shape,
//                                `source` says where it came from, no website part (wooId 0), never sent anywhere.
//
// The page listens only to open orders. Closed ones are read once, when someone looks at them.

/** Where an order came from. Website orders have no `source` field. */
export const SOURCES = ['website', 'whatsapp', 'phone', 'callcenter', 'facebook', 'instagram', 'store', 'site', 'other'] as const
export type Source = (typeof SOURCES)[number]
/** 'site' = a website order known only from the old sales sheet (not linked to a website order). */
export const MANUAL_SOURCES: Source[] = ['whatsapp', 'phone', 'callcenter', 'facebook', 'instagram', 'store', 'site', 'other']
export const SOURCE_LABEL: Record<Source, string> = {
  website: 'Website', whatsapp: 'WhatsApp', phone: 'Phone call', callcenter: 'Call center', facebook: 'Facebook', instagram: 'Instagram', store: 'In the shop', site: 'Website (old sheet)', other: 'Other',
}
/** What the order is, for the sales page. Free text in the database; these are offered first. */
export const CATEGORIES = ['Monitor', 'Hardware part', 'PC', 'Accessories'] as const
/** The sales people in the old sheet, offered first; anyone can be typed. */
export const DEFAULT_REPS = ['Octo', 'JR', 'AHMED'] as const
export const isManual = (o: Pick<Order, 'source'>) => o.source !== 'website'

/** Where an order is, in the app. */
export const STATUSES = ['new', 'confirmed', 'completed', 'cancelled', 'refunded', 'failed'] as const
export type Status = (typeof STATUSES)[number]
export const STATUS_LABEL: Record<Status, string> = { new: 'New', confirmed: 'Confirmed', completed: 'Completed', cancelled: 'Cancelled', refunded: 'Refunded', failed: 'Failed' }
export const OPEN: Status[] = ['new', 'confirmed']

/** WooCommerce status -> the app's status. */
export function fromWeb(web: string): Status {
  if (web === 'processing') return 'confirmed'
  if (web === 'completed' || web === 'cancelled' || web === 'refunded' || web === 'failed') return web
  return 'new' // pending, on-hold, checkout-draft and anything a plugin adds
}
/** The app's status -> the WooCommerce status to send. Refunded and failed only ever come from the website. */
export const TO_WEB: Partial<Record<Status, string>> = { new: 'on-hold', confirmed: 'processing', completed: 'completed', cancelled: 'cancelled' }
export const WEB_LABEL: Record<string, string> = {
  pending: 'Pending payment', 'on-hold': 'On hold', processing: 'Processing', completed: 'Completed', cancelled: 'Cancelled', refunded: 'Refunded', failed: 'Failed', 'checkout-draft': 'Draft',
}

export const STEP_KINDS = ['placed', 'called', 'confirmed', 'date', 'price', 'paid', 'ready', 'out', 'delivered', 'cancelled', 'reopened', 'note', 'website', 'edited', 'undone'] as const
export type StepKind = (typeof STEP_KINDS)[number]
/** What a person can add. "placed" and "website" are written by the engine (or when an order is added by hand), "edited" by the edit form. */
export const ADDABLE: StepKind[] = ['called', 'confirmed', 'date', 'paid', 'price', 'ready', 'out', 'delivered', 'cancelled', 'note']

export type Step = {
  at: number
  by: string
  byName: string
  kind: StepKind
  note: string
  /** paid: the amount paid; price: the new agreed price. */
  amount?: number
  /** paid: how (Cash, Instapay, E-wallet, Card, Other). */
  method?: string
  /** date: the day and time it was set to. */
  date?: string
  time?: string
  /** website: the WooCommerce status it moved to. */
  web?: string
}

export const PAY_METHODS = ['Cash', 'Instapay', 'E-wallet', 'Card', 'Bank transfer', 'Other'] as const

/**
 * One line of an order. Website lines carry the website product (pid) and option (vid); lines added in the app carry
 * the price list product instead (cat, ref). `total` is the line's price for all of qty.
 */
export type Item = { name: string; qty: number; total: number; pid: number; vid: number; cat?: string; ref?: string }

export type Order = {
  id: string
  source: Source
  /** The website's order id and number (usually the same). */
  wooId: number
  number: string
  /** The last status read from or sent to the website. */
  webStatus: string
  /** A WooCommerce status the app wants sent; empty when nothing is waiting. */
  want: string
  status: Status
  closed: boolean
  placedAt: number
  customer: string
  phone: string
  email: string
  address: string
  city: string
  area: string
  delivery: 'pickup' | 'delivery'
  /** What the website charged for delivery. */
  shipping: number
  /** How the customer chose to pay on the website (Instapay, E-wallet, Cash). */
  payMethod: string
  items: Item[]
  /** The website's total (with delivery). */
  webTotal: number
  /** The price agreed with the customer; null = the website total. */
  agreed: number | null
  customerNote: string
  /** Pickup or delivery day (YYYY-MM-DD, Cairo) and time (HH:MM). The website's choice until someone sets one. */
  date: string
  time: string
  /** What the website last answered when a status was sent. */
  webError: string
  updatedAt: number
  /** Oldest first. */
  steps: Step[]
  /** Who sold it, what kind of order it is, the shipping label used and the shipping state (from the old sheet). Empty when not set. */
  rep: string
  category: string
  label: string
  shipState: string
  /** A website order whose details were changed in the app: the app's details win, the engine no longer brings the website's over them. */
  local: boolean
  /** The app's changed details are waiting to be sent to the website order (the engine sends them, then empties this). */
  push: boolean
}

export const orderNo = (o: Pick<Order, 'number' | 'wooId'>) => `#${o.number || o.wooId}`
export const itemsTotal = (items: Pick<Item, 'total'>[]) => Math.round(items.reduce((n, x) => n + (x.total || 0), 0) * 100) / 100
export const priceOf = (o: Pick<Order, 'agreed' | 'webTotal'>) => (o.agreed ?? o.webTotal)
/** What the shop sold: the order's price without delivery. Delivery is the courier's money, so it is never counted as a sale. */
export const saleOf = (o: Pick<Order, 'agreed' | 'webTotal' | 'shipping'>) => Math.max(0, Math.round((priceOf(o) - (o.shipping || 0)) * 100) / 100)
export const paidOf = (o: Pick<Order, 'steps'>) => o.steps.reduce((n, s) => n + (s.kind === 'paid' && typeof s.amount === 'number' ? s.amount : 0), 0)
export const leftOf = (o: Pick<Order, 'steps' | 'agreed' | 'webTotal'>) => Math.round((priceOf(o) - paidOf(o)) * 100) / 100

/** The marks on the progress bar, which differ by how the order reaches the customer.
 * Store pickup: placed, confirmed (deposit taken), ready (checked in the store and held for the customer), completed.
 * Home delivery: placed, confirmed, ready for shipping, out for delivery, delivered. */
export const PROGRESS_PICKUP = ['Placed', 'Confirmed', 'Ready', 'Completed'] as const
export const PROGRESS_DELIVERY = ['Placed', 'Confirmed', 'Ready for shipping', 'Out for delivery', 'Delivered'] as const
export const progressSteps = (o: Pick<Order, 'delivery'>): readonly string[] => (o.delivery === 'delivery' ? PROGRESS_DELIVERY : PROGRESS_PICKUP)

/** Steps after the order was last opened again (a reopened order starts its ready / out marks over). */
function sinceReopen(steps: Step[]): Step[] {
  let i = -1
  steps.forEach((s, n) => { if (s.kind === 'reopened') i = n })
  return steps.slice(i + 1)
}

/** Each mark of progressSteps(o), on or off. */
export function progressOf(o: Pick<Order, 'steps' | 'status' | 'delivery'>): boolean[] {
  const recent = sinceReopen(o.steps)
  const has = (k: StepKind) => recent.some((x) => x.kind === k)
  const done = o.status === 'completed'
  const confirmed = done || o.status === 'confirmed' || has('confirmed')
  if (o.delivery === 'delivery') return [true, confirmed, done || has('ready') || has('out'), done || has('out'), done]
  return [true, confirmed, done || has('ready'), done]
}

/** The name of a step's button, for this order: "ready" means held in the store for a pickup and ready for shipping for a delivery. */
export function stepButton(k: StepKind, delivery: Order['delivery']): string {
  if (k === 'ready') return delivery === 'delivery' ? 'Ready for shipping' : 'Ready (held in store)'
  if (k === 'delivered') return delivery === 'delivery' ? 'Delivered (complete)' : 'Picked up (complete)'
  if (k === 'confirmed') return 'Confirm (deposit or fee paid)'
  return STEP_BUTTON[k]
}
export const STEP_BUTTON: Record<StepKind, string> = {
  placed: 'Placed', called: 'Called', confirmed: 'Confirm order', date: 'Date and time', price: 'Agreed price', paid: 'Payment', ready: 'Ready for pickup',
  out: 'Out for delivery', delivered: 'Delivered (complete)', cancelled: 'Cancel order', reopened: 'Open again', note: 'Note', website: 'Website', edited: 'Edit', undone: 'Undo',
}
/** The quick step buttons an open order offers, in the order the work happens: the ready / out steps that fit how it
 * reaches the customer, each only until it is done; Confirm only while the order is not confirmed yet. */
export function quickSteps(o: Pick<Order, 'steps' | 'status' | 'delivery'>): StepKind[] {
  const recent = sinceReopen(o.steps)
  const has = (k: StepKind) => recent.some((x) => x.kind === k)
  return ADDABLE.filter((k) => {
    if (k === 'confirmed') return o.status !== 'confirmed'
    if (k === 'ready') return !has('ready') && !has('out')
    if (k === 'out') return o.delivery === 'delivery' && !has('out')
    return true
  })
}

/** The order list's status filter. New: just arrived, nobody has spoken to the customer yet. Open: the customer was
 * contacted, but nothing is confirmed or cancelled yet. Confirmed: a deposit or the delivery fee was paid (the website's
 * Processing). Out for delivery: confirmed orders going to the customer's address (not store pickups). */
export const LIST_FILTERS = ['all', 'new', 'open', 'confirmed', 'out', 'completed', 'cancelled'] as const
export type ListFilter = (typeof LIST_FILTERS)[number]
export const LIST_FILTER_LABEL: Record<ListFilter, string> = {
  all: 'All', new: 'New (just arrived)', open: 'Open (contacted, waiting)', confirmed: 'Confirmed (deposit paid)', out: 'Out for delivery', completed: 'Completed', cancelled: 'Cancelled',
}
/** Someone from the shop already did something with a new order (called, set a date, a note…), so it is no longer just arrived. */
export function contacted(o: Pick<Order, 'steps'>): boolean {
  return sinceReopen(o.steps).some((s) => s.kind !== 'placed' && s.kind !== 'website' && s.kind !== 'undone')
}
export function inFilter(o: Pick<Order, 'steps' | 'status' | 'delivery'>, f: ListFilter): boolean {
  switch (f) {
    case 'all': return true
    case 'new': return o.status === 'new' && !contacted(o)
    case 'open': return o.status === 'new' && contacted(o)
    case 'confirmed': return o.status === 'confirmed'
    case 'out': return o.status === 'confirmed' && o.delivery === 'delivery'
    default: return groupOf(o.status) === f
  }
}
/** Time to complete: store pickups by the day (and time) the customer said they will come, soonest first; then every
 * other order, newest placed first (a delivery day is not known in advance). */
export function byTimeToComplete(a: Pick<Order, 'delivery' | 'date' | 'time' | 'placedAt'>, b: Pick<Order, 'delivery' | 'date' | 'time' | 'placedAt'>): number {
  const ka = a.delivery === 'pickup' && a.date ? `${a.date} ${a.time || '99'}` : '~', kb = b.delivery === 'pickup' && b.date ? `${b.date} ${b.time || '99'}` : '~'
  return ka !== kb ? (ka < kb ? -1 : 1) : b.placedAt - a.placedAt
}

/** What the order is doing now, in a few words: the last shop step that says where it is. */
export function whereNow(o: Pick<Order, 'steps' | 'status'>): StepKind | null {
  if (o.status !== 'new' && o.status !== 'confirmed') return null
  let last: StepKind | null = null
  for (const s of o.steps) if (s.kind === 'ready' || s.kind === 'out' || s.kind === 'reopened') last = s.kind === 'reopened' ? null : s.kind
  return last
}

/** The status a step moves the order to, if it moves it. */
const MOVES: Partial<Record<StepKind, Status>> = { confirmed: 'confirmed', delivered: 'completed', cancelled: 'cancelled', reopened: 'confirmed' }

type MoveOrder = Pick<Order, 'steps'> & { source?: Source; payMethod?: string }

/** Where an order stood before anyone moved it: website orders as they arrived (Cash ones come in Processing, the rest
 * On hold), orders added by hand as confirmed (the form does not log which one was picked). */
function startStatus(o: MoveOrder): Status {
  if (o.source && o.source !== 'website') return 'confirmed'
  return /cash/i.test(o.payMethod ?? '') ? 'confirmed' : 'new'
}

/** Plays the log back: every status the order went through (the step that moved it there, -1 for the start), with
 * each "undone" step taking the last move back. Also, for each undone step, the step it took back and where it went. */
export function moves(o: MoveOrder) {
  const stack: { status: Status; index: number }[] = [{ status: startStatus(o), index: -1 }]
  const undid = new Map<number, { step: number; to: Status }>()
  o.steps.forEach((s, i) => {
    if (s.kind === 'undone') {
      if (stack.length > 1) { const top = stack.pop()!; undid.set(i, { step: top.index, to: stack[stack.length - 1].status }) }
      return
    }
    const to = s.kind === 'website' ? (s.web ? fromWeb(s.web) : null) : MOVES[s.kind]
    if (to) stack.push({ status: to, index: i })
  })
  return { stack, undid }
}

/** What "Undo" would take back on a closed order: the Complete (or Cancel) tapped in the app, and the status the order
 * had just before it (with its payments, date, ready / out steps all kept). Null when the last move was not that. */
export function undoOf(o: MoveOrder & Pick<Order, 'status'>): { step: number; kind: 'delivered' | 'cancelled'; to: Status } | null {
  if (o.status !== 'completed' && o.status !== 'cancelled') return null
  const { stack } = moves(o)
  if (stack.length < 2) return null
  const top = stack[stack.length - 1], kind = o.steps[top.index]?.kind
  if ((kind !== 'delivered' && kind !== 'cancelled') || top.status !== o.status) return null
  const to = stack[stack.length - 2].status
  return OPEN.includes(to) ? { step: top.index, kind, to } : null
}

/** The order after a step: its status, what to send to the website, the agreed price and the date. */
export function applyStep(o: Pick<Order, 'steps' | 'status' | 'webStatus' | 'want' | 'agreed' | 'date' | 'time' | 'closed'> & { source?: Source; payMethod?: string }, step: Step) {
  const steps = [...o.steps, step]
  const status = step.kind === 'undone' ? undoOf(o)?.to ?? o.status : MOVES[step.kind] ?? o.status
  const closed = !OPEN.includes(status)
  // Send the new status unless the website already has it. Moving back to where the website is cancels a waiting send.
  const target = TO_WEB[status] ?? ''
  const want = o.source && o.source !== 'website' ? '' : status === o.status ? o.want : target && fromWeb(o.webStatus) !== status ? target : ''
  const agreed = step.kind === 'price' && typeof step.amount === 'number' ? step.amount : o.agreed
  const date = step.kind === 'date' ? step.date ?? '' : o.date
  const time = step.kind === 'date' ? step.time ?? '' : o.time
  return { steps, status, closed, want, agreed, date, time }
}

/** After taking a step out (owner only). The status and what to send stay as they are. */
export function withoutStep(o: Pick<Order, 'steps' | 'agreed'>, index: number) {
  const steps = o.steps.filter((_, i) => i !== index)
  // The agreed price follows the last price step that is left.
  const lastPrice = [...steps].reverse().find((x) => x.kind === 'price' && typeof x.amount === 'number')
  return { steps, agreed: o.steps[index]?.kind === 'price' ? lastPrice?.amount ?? null : o.agreed }
}

export function matchesOrder(o: Order, search: string): boolean {
  const q = search.trim().toLowerCase()
  if (!q) return true
  const digits = q.replace(/\D/g, '')
  const hay = [o.customer, o.email, o.address, o.city, o.area, o.number, String(o.wooId), ...o.items.map((x) => x.name)].join(' ').toLowerCase()
  return q.replace(/^#/, '').split(/\s+/).every((w) => hay.includes(w)) || (digits.length >= 4 && o.phone.replace(/\D/g, '').includes(digits))
}

/** One name per product, so the same product written with other spacing or capitals counts once (for the Product filters). */
export const productKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()
const productLabel = (name: string) => name.trim().replace(/\s+/g, ' ')
/** Does the order hold this product (a productKey)? An empty key means any product. */
export const hasProduct = (o: Pick<Order, 'items'>, key: string) => !key || o.items.some((i) => productKey(i.name) === key)
/** Every product in these orders with how many of the orders hold it, most ordered first, then by name. */
export function productsIn(list: Pick<Order, 'items'>[]): { value: string; label: string; count: number }[] {
  const m = new Map<string, { label: string; count: number }>()
  for (const o of list) {
    const seen = new Set<string>()
    for (const it of o.items) {
      const k = productKey(it.name)
      if (!k || seen.has(k)) continue
      seen.add(k)
      const e = m.get(k)
      if (e) e.count++
      else m.set(k, { label: productLabel(it.name), count: 1 })
    }
  }
  return [...m].map(([value, e]) => ({ value, ...e })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
}

export { waNumber, paperDate }

/** 5:00 PM style, from 17:00. */
export function timeLabel(time: string): string {
  if (!/^\d{1,2}:\d{2}$/.test(time)) return time
  const [h, m] = time.split(':').map(Number)
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

/** The message the WhatsApp button types in for the customer, in Arabic, by where the order is. */
export function waMessage(o: Order): string {
  const hi = `أهلاً ${o.customer.trim() || 'بحضرتك'}، معاك Static.`
  const ref = isManual(o) ? `طلبك رقم ${orderNo(o)}` : `طلبك رقم ${orderNo(o)} من موقع static-eg.com`
  const when = o.date ? ` يوم ${paperDate(o.date)}${o.time ? ` الساعة ${timeLabel(o.time).replace('AM', 'ص').replace('PM', 'م')}` : ''}` : ''
  const left = leftOf(o)
  const money = left > 0 ? `\nالمبلغ المتبقي: ${left.toLocaleString('en-US')} جنيه.` : ''
  if (o.status === 'completed') return `${hi}\nشكراً لك، تم تسليم ${ref}.`
  if (o.status === 'cancelled') return `${hi}\nبخصوص ${ref}: تم إلغاء الطلب.`
  const now = whereNow(o)
  if (now === 'ready' && o.delivery === 'delivery') return `${hi}\n${ref} جاهز للشحن وهيخرج للتوصيل قريب.${money}`
  if (now === 'ready') return `${hi}\n${ref} جاهز للاستلام من المحل${when}.${money}`
  if (now === 'out') return `${hi}\n${ref} خرج للتوصيل${when}.${money}`
  if (o.status === 'confirmed') return `${hi}\nتم تأكيد ${ref}.${o.delivery === 'pickup' ? ` الاستلام من المحل${when}.` : ` التوصيل${when}.`}${money}`
  return `${hi}\nبخصوص ${ref}، نود تأكيد الطلب معك.`
}

// ---------- Reading and writing ----------

const millis = (v: unknown) => (typeof v === 'number' ? v : (v as { toMillis?: () => number } | null)?.toMillis?.() ?? 0)
const str = (v: unknown, n = 2000) => (typeof v === 'string' ? v.slice(0, n) : '')
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : typeof v === 'string' && v.trim() && isFinite(Number(v)) ? Number(v) : 0)

export function toOrder(id: string, d: DocumentData): Order {
  const steps: Step[] = Array.isArray(d.steps)
    ? d.steps.filter((s: unknown) => s && typeof s === 'object').map((s: Record<string, unknown>) => {
      const step: Step = {
        at: typeof s.at === 'number' ? s.at : 0, by: str(s.by, 128), byName: str(s.byName, 200),
        kind: (STEP_KINDS as readonly string[]).includes(str(s.kind)) ? (s.kind as StepKind) : 'note', note: str(s.note),
      }
      if (typeof s.amount === 'number') step.amount = s.amount
      if (typeof s.method === 'string') step.method = s.method.slice(0, 40)
      if (typeof s.date === 'string') step.date = s.date.slice(0, 10)
      if (typeof s.time === 'string') step.time = s.time.slice(0, 5)
      if (typeof s.web === 'string') step.web = s.web.slice(0, 40)
      return step
    })
    : []
  const items: Item[] = Array.isArray(d.items)
    ? d.items.filter((x: unknown) => x && typeof x === 'object').map((x: Record<string, unknown>) => {
      const it: Item = { name: str(x.name, 400), qty: num(x.qty) || 1, total: num(x.total), pid: num(x.pid), vid: num(x.vid) }
      if (typeof x.cat === 'string' && x.cat) it.cat = x.cat.slice(0, 80)
      if (typeof x.ref === 'string' && x.ref) it.ref = x.ref.slice(0, 80)
      return it
    })
    : []
  const status = (STATUSES as readonly string[]).includes(str(d.status)) ? (d.status as Status) : fromWeb(str(d.webStatus))
  const source = (SOURCES as readonly string[]).includes(str(d.source)) ? (d.source as Source) : 'website'
  return {
    id, source, wooId: num(d.wooId), number: str(d.number, 40), webStatus: str(d.webStatus, 40), want: str(d.want, 40), status, closed: d.closed === true || !OPEN.includes(status),
    placedAt: millis(d.placedAt), customer: str(d.customer, 200), phone: str(d.phone, 40), email: str(d.email, 200), address: str(d.address, 500), city: str(d.city, 120), area: str(d.area, 120),
    delivery: d.delivery === 'delivery' ? 'delivery' : 'pickup', shipping: num(d.shipping), payMethod: str(d.payMethod, 80), items, webTotal: num(d.webTotal),
    agreed: typeof d.agreed === 'number' ? d.agreed : null, customerNote: str(d.customerNote), date: str(d.date, 10), time: str(d.time, 5),
    webError: str(d.webError, 500), updatedAt: millis(d.updatedAt), steps,
    rep: str(d.rep, 80), category: str(d.category, 80), label: str(d.label, 120), shipState: str(d.shipState, 120), local: d.local === true, push: d.push === true,
  }
}

type Me = { uid: string; name: string }
function me(): Me {
  if (!firestore) return { uid: 'demo-you', name: 'You' }
  const u = getAuth(firestore.app).currentUser
  return { uid: u?.uid ?? '', name: myNameFor(u) }
}
/** A step by the person using the app. Extra fields that are empty are left out (the database refuses undefined). */
export function stepBy(kind: StepKind, note: string, extra: Partial<Pick<Step, 'amount' | 'method' | 'date' | 'time'>> = {}): Step {
  const m = me()
  const step: Step = { at: Date.now(), by: m.uid, byName: m.name, kind, note: note.trim().slice(0, 1000) }
  if (typeof extra.amount === 'number' && isFinite(extra.amount)) step.amount = Math.round(extra.amount * 100) / 100
  if (extra.method) step.method = extra.method.slice(0, 40)
  if (extra.date) step.date = extra.date.slice(0, 10)
  if (extra.time) step.time = extra.time.slice(0, 5)
  return step
}

/** What the add / edit form fills in: a new order added by hand, or new details for any order. */
export type Draft = Pick<Order, 'customer' | 'phone' | 'email' | 'address' | 'city' | 'area' | 'delivery' | 'shipping' | 'payMethod' | 'items' | 'customerNote' | 'date' | 'time' | 'rep' | 'category'> & {
  /** 'website' only when changing a website order. */
  source: Source
  status: 'new' | 'confirmed'
  /** The price agreed with the customer when it differs from the lines + delivery; null = the same. */
  agreed: number | null
}

/** The agreed price after the delivery fee changes from `before` to `after`: an agreed price includes delivery, so it
 * moves by the same amount (never below 0). null stays null (the total follows the lines + delivery by itself). */
export function agreedAfterShipping(agreed: number | null, before: number, after: number): number | null {
  if (agreed === null || before === after) return agreed
  return Math.max(0, Math.round((agreed - before + after) * 100) / 100)
}

/** An order switched to store pickup or home delivery, as a form draft: everything else stays as it is. */
export function switchDraft(o: Order, to: Order['delivery'], place: { address: string; city: string; shipping: number } = { address: o.address, city: o.city, shipping: o.shipping }): Draft {
  const shipping = to === 'delivery' ? Math.max(0, Math.round((place.shipping || 0) * 100) / 100) : 0
  return {
    source: o.source, customer: o.customer, phone: o.phone, email: o.email, address: to === 'delivery' ? place.address : '', city: to === 'delivery' ? place.city : '', area: o.area,
    delivery: to, shipping, payMethod: o.payMethod, items: o.items, customerNote: o.customerNote, date: o.date, time: o.time, rep: o.rep, category: o.category,
    status: o.status === 'confirmed' ? 'confirmed' : 'new', agreed: agreedAfterShipping(o.agreed, o.shipping, shipping),
  }
}

/** The details part of an order added by hand, cleaned, with its total. */
export function draftFields(d: Draft) {
  const items = d.items.filter((x) => x.name.trim()).slice(0, 100).map((x) => {
    // pid / vid: the website product, kept when a website order's line is changed (the sales page finds its cost by it).
    const it: Item = { name: x.name.trim().slice(0, 400), qty: Math.max(1, Math.round(x.qty || 1)), total: Math.max(0, Math.round((x.total || 0) * 100) / 100), pid: Math.max(0, Math.round(x.pid || 0)), vid: Math.max(0, Math.round(x.vid || 0)) }
    if (x.cat) it.cat = x.cat
    if (x.ref) it.ref = x.ref
    return it
  })
  const shipping = d.delivery === 'delivery' ? Math.max(0, Math.round((d.shipping || 0) * 100) / 100) : 0
  return {
    source: d.source, customer: d.customer.trim().slice(0, 200), phone: d.phone.trim().slice(0, 40), email: d.email.trim().slice(0, 200), address: d.address.trim().slice(0, 500),
    city: d.city.trim().slice(0, 120), area: d.area.trim().slice(0, 120), delivery: d.delivery, shipping, payMethod: d.payMethod.slice(0, 80), items,
    webTotal: Math.round((itemsTotal(items) + shipping) * 100) / 100, customerNote: d.customerNote.trim().slice(0, 2000),
    rep: d.rep.trim().slice(0, 80), category: d.category.trim().slice(0, 80),
  }
}

/** A new hand-made order's id and number: M + a random tail (no counter to read), number M-<day><month>-<4 letters>. */
export function newManualId(now = Date.now()) {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const tail = Array.from({ length: 4 }, () => abc[Math.floor(Math.random() * abc.length)]).join('')
  const d = new Date(now + 2 * 3600_000) // Cairo day, near enough for a label
  const number = `M-${String(d.getUTCDate()).padStart(2, '0')}${String(d.getUTCMonth() + 1).padStart(2, '0')}-${tail}`
  return { id: `M${now.toString(36)}${tail}`, number }
}

/** What changing an order's details writes. A website order keeps its source, is marked local (the engine no longer
 * brings the website's details over it) and push (the engine sends the new details to the website order). */
export function editFields(o: Pick<Order, 'source'>, d: Draft) {
  const { source, ...f } = draftFields(d)
  return { ...(o.source === 'website' ? { local: true, push: true } : { source }), ...f, agreed: d.agreed, date: d.date, time: d.time }
}

/** A whole new order from the form, with its first step. */
export function manualOrder(d: Draft, step: Step, now = Date.now()): Omit<Order, 'id' | 'updatedAt' | 'placedAt'> & { id: string } {
  const { id, number } = newManualId(now)
  const f = draftFields(d)
  return {
    id, ...f, wooId: 0, number, webStatus: '', want: '', status: d.status, closed: false, agreed: d.agreed, date: d.date, time: d.time, webError: '', steps: [step], label: '', shipState: '', local: false, push: false,
  }
}

/** The fields a new hand order may be written with (firestore.rules 'manualOrderKeys' + rep and category). label and
 * shipState come only from the old sheet import, local and push only on website orders, so a new order leaves them out. */
export const NEW_ORDER_KEYS = ['source', 'wooId', 'number', 'webStatus', 'want', 'status', 'closed', 'placedAt', 'customer', 'phone', 'email', 'address', 'city', 'area',
  'delivery', 'shipping', 'payMethod', 'items', 'webTotal', 'agreed', 'customerNote', 'date', 'time', 'webError', 'updatedAt', 'steps', 'rep', 'category'] as const
export function newOrderDoc(o: ReturnType<typeof manualOrder>): [string, Record<string, unknown>] {
  const { id, ...rest } = o
  return [id, Object.fromEntries(Object.entries(rest).filter(([k]) => (NEW_ORDER_KEYS as readonly string[]).includes(k)))]
}

export interface OrderBackend {
  watchOpen(onData: (list: Order[]) => void, onError: (e: Error) => void): () => void
  loadClosed(): Promise<Order[]>
  /** Orders placed between two moments (ms), for the sales page. */
  loadPlaced(from: number, to: number): Promise<Order[]>
  /** A new order added by hand. Returns its id. */
  add(d: Draft): Promise<string>
  /** New lines for an order added in the app or from the old sheet (needs 'Change order details'), with an "edited"
   * step: used to rename a line to the price list product it is. Never for website orders (that would change the website order). */
  relink(o: Order, items: Item[], step: Step): Promise<void>
  /** New details for any order (needs 'Change order details'), with an "edited" step. Website orders change in the app only. */
  edit(o: Order, d: Draft, step: Step): Promise<void>
  /** The sales rep and category of any order (website ones too), with an "edited" step. */
  tag(o: Order, rep: string, category: string, step: Step): Promise<void>
  addStep(o: Order, step: Step): Promise<void>
  removeStep(o: Order, index: number): Promise<void>
  remove(o: Order): Promise<void>
}

function firestoreOrders(fs: NonNullable<typeof firestore>): OrderBackend {
  const col = collection(fs, 'orders')
  return {
    watchOpen(onData, onError) {
      return onSnapshot(query(col, where('closed', '==', false)), (snap) => onData(snap.docs.map((x) => toOrder(x.id, x.data()))), onError)
    },
    async loadClosed() {
      // The newest placed 300 (open ones come live from watchOpen); older ones through a date filter.
      const snap = await getDocs(query(col, orderBy('placedAt', 'desc'), limit(300)))
      return snap.docs.map((x) => toOrder(x.id, x.data())).filter((x) => x.closed)
    },
    async loadPlaced(from, to) {
      const snap = await getDocs(query(col, where('placedAt', '>=', Timestamp.fromMillis(from)), where('placedAt', '<', Timestamp.fromMillis(to)), limit(2000)))
      return snap.docs.map((x) => toOrder(x.id, x.data()))
    },
    async add(d) {
      const [id, data] = newOrderDoc(manualOrder(d, stepBy('placed', '')))
      await setDoc(doc(col, id), { ...data, placedAt: serverTimestamp(), updatedAt: serverTimestamp() })
      return id
    },
    async edit(o, d, step) {
      await updateDoc(doc(col, o.id), { ...editFields(o, d), steps: [...o.steps, step], updatedAt: serverTimestamp() })
    },
    async relink(o, items, step) {
      if (!isManual(o)) throw new Error('Website orders keep their lines')
      await updateDoc(doc(col, o.id), { items, steps: [...o.steps, step], updatedAt: serverTimestamp() })
    },
    async tag(o, rep, category, step) {
      await updateDoc(doc(col, o.id), { rep: rep.trim().slice(0, 80), category: category.trim().slice(0, 80), steps: [...o.steps, step], updatedAt: serverTimestamp() })
    },
    async addStep(o, step) {
      await updateDoc(doc(col, o.id), { ...applyStep(o, step), updatedAt: serverTimestamp() })
    },
    async removeStep(o, index) {
      await updateDoc(doc(col, o.id), { ...withoutStep(o, index), updatedAt: serverTimestamp() })
    },
    async remove(o) {
      await deleteDoc(doc(col, o.id))
    },
  }
}

// ---------- Demo mode: kept in this browser ----------

const LOCAL_KEY = 'posterpilot.demo.orders.v1'
const localListeners = new Set<() => void>()

function demoOrders(): Order[] {
  const today = cairoNow().date
  const at = (n: number, h: number) => new Date(`${addDays(today, n)}T${String(h).padStart(2, '0')}:00:00+02:00`).getTime()
  const s = (kind: StepKind, n: number, h: number, byName: string, note = '', extra: Partial<Step> = {}): Step => ({ at: at(n, h), by: byName, byName, kind, note, ...extra })
  const base = { email: '', want: '', webError: '', customerNote: '', agreed: null, date: '', time: '', closed: false, rep: '', category: '', label: '', shipState: '', local: false, push: false }
  const mk = (wooId: number, webStatus: string, o: Partial<Order> & Pick<Order, 'customer' | 'phone' | 'items' | 'steps'>): Order => {
    const shipping = o.shipping ?? 0
    const webTotal = o.items.reduce((n, x) => n + x.total, 0) + shipping
    const status = o.status ?? fromWeb(webStatus)
    return {
      ...base, id: `W${wooId}`, source: 'website', wooId, number: String(wooId), webStatus, status, placedAt: o.steps[0].at, address: '', city: 'Cairo', area: 'Cairo', delivery: 'pickup',
      shipping, payMethod: 'Cash', webTotal, updatedAt: o.steps[o.steps.length - 1].at, ...o, closed: !OPEN.includes(status),
    }
  }
  const item = (name: string, total: number, qty = 1): Item => ({ name, qty, total, pid: 0, vid: 0 })
  return [
    mk(12915, 'on-hold', { customer: 'Karim Adel', phone: '01002223344', payMethod: 'Instapay', items: [item('Xigmatek Cubi II 7 Fan ARGB Mid Tower Case', 4999)], date: addDays(today, 1), time: '17:00', steps: [s('placed', 0, 14, 'Website', 'Store pickup · Instapay')] }),
    mk(12914, 'on-hold', { customer: 'Omar Hassan', phone: '01012345678', delivery: 'delivery', shipping: 300, address: '12 Gamal Abdel Nasser St, Haram', city: 'Giza', area: 'Giza', payMethod: 'Instapay', items: [item('ID-COOLING AS-120-ARGB - White', 597, 3)], steps: [s('placed', 0, 13, 'Website', 'Home delivery · Instapay'), s('called', 0, 15, 'Mona', 'Will pay the shipping by Instapay first.')] }),
    mk(12910, 'processing', { customer: 'Mostafa Ali', phone: '01129987766', items: [item('Xigmatek Odin II 750W 80 Plus White - White', 1799)], agreed: 1750, date: today, time: '19:00', steps: [s('placed', -1, 20, 'Website', 'Store pickup · Cash'), s('called', 0, 12, 'Ahmed'), s('price', 0, 12, 'Ahmed', 'Small discount for coming today.', { amount: 1750 }), s('confirmed', 0, 12, 'Ahmed'), s('date', 0, 12, 'Ahmed', '', { date: today, time: '19:00' }), s('ready', 0, 13, 'Yousef', 'Packed, on the shelf behind the counter.')] }),
    mk(12902, 'processing', { customer: 'Nour Ibrahim', phone: '01550102030', delivery: 'delivery', shipping: 350, address: 'El Gomhoreya St', city: 'Port Said', area: 'Port Said', items: [item('Gigabyte GeForce RTX 4060 Eagle OC 8G', 6199)], date: addDays(today, 1), steps: [s('placed', -1, 16, 'Website', 'Home delivery · Cash'), s('confirmed', -1, 18, 'Mona'), s('paid', -1, 18, 'Mona', 'Shipping paid first.', { amount: 350, method: 'Instapay' }), s('out', 0, 11, 'Yousef', 'Bosta, tracking 4471209')] }),
    mk(12824, 'completed', { customer: 'Hany Fathy', phone: '01001112223', items: [item('AeroCool P500C ARGB', 2999)], steps: [s('placed', -3, 17, 'Website', 'Store pickup · Cash'), s('confirmed', -3, 18, 'Mona'), s('paid', -1, 15, 'Mona', '', { amount: 2999, method: 'Cash' }), s('delivered', -1, 15, 'Mona')] }),
  ]
}

function localAll(): Order[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEY)
    if (raw) return (JSON.parse(raw) as Order[]).map((x) => toOrder(x.id, x))
  } catch { /* fall through to the samples */ }
  return demoOrders()
}
function localSave(list: Order[]) {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(list)) } catch { /* the demo then lasts for this visit */ }
  localListeners.forEach((l) => l())
}
let localMem: Order[] | null = null
const localGet = () => (localMem ??= localAll())
const localPut = (list: Order[]) => { localMem = list; localSave(list) }
const localChange = (id: string, patch: Partial<Order>) => localPut(localGet().map((x) => (x.id === id ? { ...x, ...patch, updatedAt: Date.now() } : x)))

function localOrders(): OrderBackend {
  return {
    watchOpen(onData) {
      const send = () => onData(localGet().filter((x) => !x.closed))
      send()
      localListeners.add(send)
      return () => localListeners.delete(send)
    },
    async loadClosed() { return localGet().filter((x) => x.closed) },
    async loadPlaced(from, to) { return localGet().filter((x) => x.placedAt >= from && x.placedAt < to) },
    async add(d) {
      const now = Date.now()
      const o = { ...manualOrder(d, stepBy('placed', ''), now), placedAt: now, updatedAt: now }
      localPut([o, ...localGet()])
      return o.id
    },
    async relink(o, items, step) { localChange(o.id, { items, steps: [...o.steps, step] }) },
    async tag(o, rep, category, step) { localChange(o.id, { rep, category, steps: [...o.steps, step] }) },
    async edit(o, d, step) { localChange(o.id, { ...editFields(o, d), steps: [...o.steps, step] } as Partial<Order>) },
    async addStep(o, step) { localChange(o.id, applyStep(o, step)) },
    async removeStep(o, index) { localChange(o.id, withoutStep(o, index)) },
    async remove(o) { localPut(localGet().filter((x) => x.id !== o.id)) },
  }
}

export const orders: OrderBackend = firestore ? firestoreOrders(firestore) : localOrders()

/** The groups the Orders page counts for a period: refunded and failed go with cancelled. */
export const SUM_GROUPS = ['new', 'confirmed', 'completed', 'cancelled'] as const
export type SumGroup = (typeof SUM_GROUPS)[number]
export const groupOf = (s: Status): SumGroup => (s === 'refunded' || s === 'failed' ? 'cancelled' : s)

/** How many orders (and how much they sold, at the agreed price without delivery) per status; "all" leaves out the cancelled ones' money. */
export function periodSummary(list: Order[]): Record<SumGroup | 'all', { n: number; sum: number }> {
  const out = { all: { n: 0, sum: 0 }, new: { n: 0, sum: 0 }, confirmed: { n: 0, sum: 0 }, completed: { n: 0, sum: 0 }, cancelled: { n: 0, sum: 0 } }
  for (const o of list) {
    const g = groupOf(o.status)
    const p = saleOf(o)
    out[g].n++
    out[g].sum += p
    out.all.n++
    if (g !== 'cancelled') out.all.sum += p
  }
  return out
}
