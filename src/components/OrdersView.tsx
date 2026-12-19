import { useEffect, useMemo, useState } from 'react'
import { getAuth } from 'firebase/auth'
import { track } from '../data/activity'
import { firestore } from '../data/firebase'
import { cairoNow } from '../data/logic'
import { PERIOD_LABEL, PERIODS, periodDays, periodRange, type Period } from '../data/orderStats'
import { nudgeEngine } from '../data/nudge'
import { nameOf } from '../data/profiles'
import {
  applyStep, byTimeToComplete, hasProduct, productsIn, CATEGORIES, contacted, DEFAULT_REPS, inFilter, isManual, LIST_FILTER_LABEL, LIST_FILTERS, progressSteps, quickSteps, saleOf, stepButton, leftOf, matchesOrder, orderNo, orders, paidOf, PAY_METHODS, priceOf, switchDraft, progressOf, SOURCE_LABEL, STATUS_LABEL, stepBy, timeLabel, undoOf, moves, waMessage, waNumber, WEB_LABEL, whereNow,
  type ListFilter, type Order, type Step, type StepKind,
} from '../data/orders'
import { allowed, isOwner } from '../data/store'
import { locale, t, tn } from '../i18n'
import { OrderForm } from './OrderForm'
import { OrderStats } from './OrderStats'
import { Sheet } from './Sheet'
import { useDesktop } from './useDesktop'
import { Empty, FilterBar, FilterDate, FilterPick, Icon, SearchBox, showToast } from './ui'
import { useKept } from '../data/kept'
import { pickAny, picked, picksOf } from '../data/picks'

type Filter = ListFilter
const FILTERS = LIST_FILTERS
const FILTER_LABEL = LIST_FILTER_LABEL
/** Newest placed first (every status mixed), or time to complete: store pickups by the customer's pickup day first. */
type Sort = 'newest' | 'due'

/** Names for each step, in the log and on the buttons that add them. */
const STEP_TITLE: Record<StepKind, string> = {
  placed: 'Order placed on the website', called: 'Called the customer', confirmed: 'Order confirmed', date: 'Date and time set', price: 'Agreed price changed',
  paid: 'Payment received', ready: 'Ready', out: 'Out for delivery', delivered: 'Delivered, order completed', cancelled: 'Order cancelled',
  reopened: 'Order opened again', note: 'Note', website: 'Status changed on the website', edited: 'Order details changed', undone: 'Last step undone',
}
/** A step's name in the log, for this order: pickups are held in the store and picked up, deliveries ship. */
const stepTitle = (k: StepKind, delivery: Order['delivery']) => k === 'ready' ? (delivery === 'delivery' ? 'Ready for shipping' : 'Ready, held in the store for the customer')
  : k === 'delivered' && delivery === 'pickup' ? 'Picked up, order completed' : STEP_TITLE[k]
const STEP_TONE: Partial<Record<StepKind, string>> = { placed: 'b', confirmed: 'b', date: 'b', paid: 'g', ready: 'o', out: 'o', delivered: 'g', cancelled: 'r', called: 'b', website: '' }
const STEP_ICON: Partial<Record<StepKind, string>> = { placed: 'globe', called: 'whatsapp', date: 'calendar', price: 'prices', paid: 'check', note: 'edit', cancelled: 'close', website: 'globe', out: 'send', reopened: 'redo', edited: 'edit', undone: 'redo' }

const money = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} EGP`
const when = (ms: number) => new Date(ms).toLocaleString(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' })
const dayShort = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const whenLabel = (o: Pick<Order, 'date' | 'time'>) => (o.date ? `${dayShort(o.date)}${o.time ? ` · ${timeLabel(o.time)}` : ''}` : '')
const refused = (e: unknown) => {
  console.error(e)
  showToast(/permission/i.test(String(e)) ? t('Your role does not allow this. Make sure the latest rules are published in Firebase.') : t('Could not save. Check the connection and try again.'))
}
/** Orders placed in a period, kept for a few minutes so going back and forth between periods does not read them again. */
const placedCache = new Map<string, { at: number; list: Order[] }>()
const CACHE_MS = 5 * 60_000
async function loadPlacedCached(from: number, to: number): Promise<Order[]> {
  const key = `${from}-${to}`
  const hit = placedCache.get(key)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.list
  const list = await orders.loadPlaced(from, to)
  placedCache.set(key, { at: Date.now(), list })
  return list
}
const SUM_TILES: { f: Filter; label: string; cls: string }[] = [
  { f: 'all', label: 'All orders', cls: '' }, { f: 'new', label: 'New', cls: 'warn' }, { f: 'open', label: 'Open', cls: 'warn' }, { f: 'confirmed', label: 'Confirmed', cls: 'info' },
  { f: 'completed', label: 'Completed', cls: 'good' }, { f: 'cancelled', label: 'Cancelled', cls: 'bad' },
]
/** How many orders each status filter lists, and what they sold (agreed price without delivery). "All" leaves out the cancelled ones' money. */
function filterSums(list: Order[]): Record<Filter, { n: number; sum: number }> {
  const out = Object.fromEntries(FILTERS.map((f) => [f, { n: 0, sum: 0 }])) as Record<Filter, { n: number; sum: number }>
  for (const o of list) {
    const p = saleOf(o)
    for (const f of FILTERS) {
      if (!inFilter(o, f)) continue
      out[f].n++
      if (!(f === 'all' && inFilter(o, 'cancelled'))) out[f].sum += p
    }
  }
  return out
}
const tellEngine = () => { if (firestore) nudgeEngine(getAuth(firestore.app), ['orders']) }

function StatusChip({ o }: { o: Order }) {
  const cls = o.status === 'completed' ? 'chip-good' : o.status === 'new' ? 'chip-warn' : o.status === 'confirmed' ? 'chip-info' : 'chip-bad'
  // A new order someone already spoke to the customer about is "Open" (contacted, waiting for a confirm or cancel).
  return <span className={`chip ${cls}`}>{t(o.status === 'new' && contacted(o) ? 'Open' : STATUS_LABEL[o.status])}</span>
}

/** Whether the website has caught up with the app. */
function SyncChip({ o }: { o: Order }) {
  if (isManual(o)) return <span className="chip">{t(SOURCE_LABEL[o.source])}</span>
  if (o.webError) return <span className="chip chip-bad" title={o.webError}>{t('Website refused')}</span>
  if (o.want) return <span className="chip">{t('Sending to website…')}</span>
  return null
}

export function OrdersView() {
  const desktop = useDesktop()
  const today = cairoNow().date
  const [open, setOpen] = useState<Order[] | null>(null)
  const [closed, setClosed] = useState<Order[] | null>(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useKept<string>('orders.filter', 'all')
  const [sort, setSort] = useKept<Sort>('orders.sort', 'newest')
  const [search, setSearch] = useKept('orders.search', '')
  const [how, setHow] = useKept<'' | 'pickup' | 'delivery'>('orders.delivery', '')
  // Only orders that hold one product (its productKey); '' = any. Needs 'Product filter in Orders'.
  const canProduct = allowed('orders.product')
  const [productKept, setProduct] = useKept('orders.product', '')
  const product = canProduct ? productKept : ''
  const [selected, setSelected] = useState<string | null>(null)
  const [view, setView] = useKept<'list' | 'stats'>('orders.view', 'list')
  const [form, setForm] = useState<{ edit?: Order } | null>(null)
  /** Placed between two days (like the sales page); 'all' = no date filter. */
  const [period, setPeriod] = useKept<Period | 'all'>('orders.period', 'all')
  const [from, setFrom] = useKept('orders.from', today)
  const [to, setTo] = useKept('orders.to', today)
  const days = period === 'all' ? null : periodDays(period, today, from, to)
  const [placed, setPlaced] = useState<Order[] | null>(null)
  const canEdit = allowed('orders.edit')
  /** An order opened from the sales page that is not among the loaded ones. */
  const [extra, setExtra] = useState<Order | null>(null)

  useEffect(() => orders.watchOpen((list) => { setOpen(list); setError('') }, (e) => setError(String(e))), [])
  // Closed orders are read once, only when someone looks for them.
  // The search now keeps the Status choice, so closed orders are only needed when that choice can list them.
  // Status, Pickup or delivery and Product can each hold several choices (data/picks.ts).
  const wantClosed = pickAny(filter, (f) => f === 'all' || f === 'completed' || f === 'cancelled')
  const closedOnly = filter !== 'all' && picksOf(filter).every((f) => f === 'completed' || f === 'cancelled')
  useEffect(() => {
    if (!wantClosed || closed) return
    orders.loadClosed().then(setClosed, (e) => setError(String(e)))
  }, [wantClosed, closed])

  useEffect(() => {
    if (!days) { setPlaced(null); return }
    let live = true
    setPlaced(null)
    const r = periodRange(days)
    loadPlacedCached(r.from, r.to).then((l) => { if (live) setPlaced(l) }, (e) => { if (live) setError(String(e)) })
    return () => { live = false }
  }, [days?.from, days?.to]) // eslint-disable-line react-hooks/exhaustive-deps

  const all = useMemo(() => {
    const byId = new Map<string, Order>()
    if (days) {
      // Only the orders placed in those days; open ones as they are now.
      const range = periodRange(days)
      for (const x of placed ?? []) byId.set(x.id, x)
      for (const x of open ?? []) if (x.placedAt >= range.from && x.placedAt < range.to) byId.set(x.id, x)
      return [...byId.values()]
    }
    for (const x of closed ?? []) byId.set(x.id, x)
    for (const x of open ?? []) byId.set(x.id, x)
    if (extra && !byId.has(extra.id)) byId.set(extra.id, extra)
    return [...byId.values()]
  }, [open, closed, extra, placed, days?.from, days?.to]) // eslint-disable-line react-hooks/exhaustive-deps
  // Every filter works together with the search: an order is listed only when it passes all of them.
  // Each drop-down's numbers follow the OTHER filters and the search, so a number says what picking it would list.
  const q = search.trim()
  const pass = (x: Order, skip: 'how' | 'product' | 'status' | '' = '') =>
    (skip === 'how' || picked(how, x.delivery))
    && (skip === 'product' || pickAny(product, (p) => hasProduct(x, p)))
    && (skip === 'status' || pickAny(filter, (f) => inFilter(x, f as Filter)))
    && (!q || matchesOrder(x, q))
  const counts = useMemo(() => filterSums((open ?? []).filter((x) => pass(x, 'status'))), [open, how, product, q]) // eslint-disable-line react-hooks/exhaustive-deps
  const byStatus = useMemo(() => (days && placed ? filterSums(all.filter((x) => pass(x, 'status'))) : null), [all, days, placed, how, product, q]) // eslint-disable-line react-hooks/exhaustive-deps
  /** Pickup and delivery numbers follow the other choices (no number until the orders they need are loaded). */
  const howCount = (h: '' | 'pickup' | 'delivery') => {
    if (!days && wantClosed && !closed) return undefined
    if (days && !placed) return undefined
    return all.filter((x) => (!h || x.delivery === h) && pass(x, 'how')).length
  }
  /** The products in the orders the other choices list, each with how many orders hold it. The picked one stays listed at 0. */
  const productOptions = useMemo(() => {
    if (!canProduct) return []
    const found = productsIn(all.filter((x) => pass(x, 'product')))
    for (const key of picksOf(product)) if (!found.some((p) => p.value === key)) {
      found.push({ value: key, label: productsIn(all).find((p) => p.value === key)?.label ?? key, count: 0 })
    }
    return found
  }, [all, canProduct, how, product, filter, q]) // eslint-disable-line react-hooks/exhaustive-deps
  /** Totals for the picked days (every status), shown above the list. */
  const summary = useMemo(() => (days && placed ? filterSums(all) : null), [all, days, placed])
  const today2 = (open ?? []).filter((x) => x.date === today).length

  const list = all
    .filter((x) => pass(x))
    // Newest placed first, whatever the status; or time to complete (store pickups by the customer's day, then the rest newest first).
    .sort((a, b) => (sort === 'newest' ? b.placedAt - a.placedAt : byTimeToComplete(a, b)))
  const current = all.find((x) => x.id === selected) ?? (desktop ? list[0] : undefined)

  const detail = current && (
    <OrderDetail
      key={current.id}
      o={current}
      onDeleted={() => setSelected(null)}
      onEdit={() => setForm({ edit: current })}
      onClosed={(o) => setClosed((c) => (c ? [o, ...c.filter((x) => x.id !== o.id)] : c))}
    />
  )

  const formSheet = form && (
    <OrderForm
      edit={form.edit}
      onClose={() => setForm(null)}
      onSaved={(id) => { setForm(null); setView('list'); if (!form.edit) { setFilter('all'); setSearch('') } setSelected(id) }}
    />
  )
  const top = (
    <div className="os-switch">
      <div className="seg">
        <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>{t('Orders')}</button>
        <button className={view === 'stats' ? 'on' : ''} onClick={() => setView('stats')}>{t('Sales')}</button>
      </div>
      {canEdit && <button className="btn btn-primary" onClick={() => setForm({})}><Icon name="plus" size={20} />{t('Add order')}</button>}
    </div>
  )

  if (view === 'stats') {
    return (
      <div className="mt">
        {top}
        <OrderStats onOpen={(o) => { setExtra(o); setSelected(o.id); setView('list') }} />
        {formSheet}
      </div>
    )
  }

  return (
    <div className="mt">
      {top}
      <SearchBox value={search} onChange={setSearch} placeholder={t('Search name, phone, product, order number')} />
      {/* Day, status and pickup/delivery as drop-downs in one row, like every page. Status also follows the tiles below. */}
      <FilterBar>
        <FilterPick label={t('Date')} value={period} onChange={(v) => setPeriod(v as Period | 'all')}
          options={[{ value: 'all', label: t('Any date') }, ...PERIODS.map((p) => ({ value: p, label: t(PERIOD_LABEL[p]) }))]} />
        <FilterPick multi label={t('Status')} value={filter} onChange={setFilter}
          options={FILTERS.map((f) => {
            // With days picked, every status shows how many of those days' orders it has.
            const n = days ? (byStatus ? byStatus[f].n : 0) : (f === 'new' || f === 'open' || f === 'confirmed' || f === 'out') ? counts[f].n : 0
            return { value: f, label: t(FILTER_LABEL[f]), count: n || undefined }
          })} />
        <FilterPick label={t('Pickup or delivery')} value={how} onChange={(v) => setHow(v as '' | 'pickup' | 'delivery')}
          options={[{ value: '', label: t('Both'), count: howCount('') }, { value: 'pickup', label: t('Store pickup'), count: howCount('pickup') }, { value: 'delivery', label: t('Home delivery'), count: howCount('delivery') }]} />
        {canProduct && (
          <FilterPick multi label={t('Product')} value={product} onChange={setProduct}
            options={[{ value: '', label: t('All products') }, ...productOptions]} />
        )}
        <FilterPick label={t('Sort')} value={sort} onChange={(v) => setSort(v as Sort)}
          options={[{ value: 'newest', label: t('Newest first') }, { value: 'due', label: t('Time to complete') }]} />
        {period === 'custom' && (
          <>
            <FilterDate label={t('From')} value={from} max={today} onChange={setFrom} />
            <FilterDate label={t('To')} value={to} max={today} onChange={setTo} />
          </>
        )}
      </FilterBar>
      {days && (
        <div className="or-sum" aria-live="polite">
          {SUM_TILES.map(({ f, label, cls }) => {
            const v = summary?.[f]
            return (
              <button key={f} type="button" className={`or-sum-tile ${cls}${filter === f ? ' on' : ''}`} onClick={() => setFilter(f)}>
                <small>{t(label)}</small>
                <b>{v ? v.n.toLocaleString(locale()) : '…'}</b>
                <span dir="ltr">{v ? money(v.sum) : ''}</span>
              </button>
            )
          })}
          {summary && <p className="small t2 or-sum-note">{t('Money is what was sold, at the agreed price, without delivery. "All orders" leaves out cancelled ones.')}</p>}
        </div>
      )}
      {today2 > 0 && !search.trim() && !closedOnly && <p className="banner mt-late">{tn(today2 === 1 ? '%n order is due today.' : '%n orders are due today.', { n: today2 })}</p>}
      {error && <p className="banner banner-bad mt-late" dir="ltr">{/permission/i.test(error) ? t('Your role does not allow this. Make sure the latest rules are published in Firebase.') : error}</p>}
      <div className={desktop ? 'mt-split' : ''}>
        <div className="mt-list">
          {open === null || (days && placed === null) ? <p className="muted">{t('Loading…')}</p>
            : list.length === 0 ? <Empty icon="cart" text={q ? t('No order matches the search and the filters.') : product ? t('No order here has this product.') : days ? t('No orders here for these days.') : !closedOnly ? t('No open orders. New website orders show up here by themselves.') : t('No orders here.')} />
              : list.map((x) => {
                const now = whereNow(x)
                const left = leftOf(x)
                return (
                  <button key={x.id} className={`mt-card${current?.id === x.id && desktop ? ' sel' : ''}${!x.closed && x.date && x.date < today ? ' late' : ''}`} onClick={() => setSelected(x.id)}>
                    <span className="mt-row">{/* The order number and when the order was placed, as on the order's own page. */}<span className="mt-no" title={t('Ordered on')}><bdi dir="ltr">{orderNo(x)}</bdi> · {when(x.placedAt)}</span><span className="or-chips"><SyncChip o={x} /><StatusChip o={x} /></span></span>
                    <b dir="auto">{x.customer || t('No name')}</b>
                    <span className="t2 or-items" dir="auto">{x.items.map((i) => (i.qty > 1 ? `${i.qty}× ${i.name}` : i.name)).join(' · ')}</span>
                    <span className="mt-row">
                      <span className="chip chip-info">{t(x.delivery === 'pickup' ? 'Store pickup' : 'Home delivery')}{now ? ` · ${t(stepButton(now, x.delivery))}` : ''}</span>
                      <small className="muted mt-when">{x.date ? whenLabel(x) : money(priceOf(x))}{!x.closed && left > 0 && paidOf(x) > 0 ? ` · ${tn('%m left', { m: money(left) })}` : ''}</small>
                    </span>
                  </button>
                )
              })}
          {closedOnly && closed && closed.length >= 1 && <p className="muted small">{t('Showing the latest closed orders.')}</p>}
        </div>
        {desktop && <div className="mt-side">{detail ?? <Empty icon="cart" text={t('Pick an order to see its log.')} />}</div>}
      </div>
      {!desktop && current && <Sheet title={orderNo(current)} onClose={() => setSelected(null)}>{detail}</Sheet>}
      {formSheet}
    </div>
  )
}

function OrderDetail({ o, onDeleted, onClosed, onEdit }: { o: Order; onDeleted: () => void; onClosed: (o: Order) => void; onEdit: () => void }) {
  const [kind, setKind] = useState<StepKind | null>(null)
  const [note, setNote] = useState('')
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('')
  const [date, setDate] = useState(o.date)
  const [time, setTime] = useState(o.time)
  const [busy, setBusy] = useState(false)
  const done = progressOf(o)
  const marks = progressSteps(o)
  const owner = isOwner()
  const canEdit = allowed('orders.edit')
  const canChange = allowed('orders.change')
  const price = priceOf(o)
  const paid = paidOf(o)
  const left = leftOf(o)
  const manual = isManual(o)
  const [tagging, setTagging] = useState(false)
  const [repIn, setRepIn] = useState(o.rep)
  const [catIn, setCatIn] = useState(o.category)
  // Switch between store pickup and home delivery (with the address and delivery fee), straight from the order.
  const [moving, setMoving] = useState(false)
  const [addrIn, setAddrIn] = useState(o.address)
  const [cityIn, setCityIn] = useState(o.city)
  const [feeIn, setFeeIn] = useState(o.shipping ? String(o.shipping) : '')
  const toWhat: Order['delivery'] = o.delivery === 'pickup' ? 'delivery' : 'pickup'
  function startMove() { setAddrIn(o.address); setCityIn(o.city); setFeeIn(o.shipping ? String(o.shipping) : ''); setMoving(true) }
  async function saveMove() {
    const fee = Number(feeIn || 0)
    if (!isFinite(fee) || fee < 0) return
    const d = switchDraft(o, toWhat, { address: addrIn.trim(), city: cityIn.trim(), shipping: fee })
    const what = toWhat === 'pickup' ? t('Changed to store pickup') : [t('Changed to home delivery'), fee > 0 && `${t('Delivery')}: ${money(fee)}`].filter(Boolean).join(' · ')
    setBusy(true)
    try {
      await orders.edit(o, d, stepBy('edited', what))
      if (!manual) tellEngine()
      track('orders', 'order.edited', { what: `${orderNo(o)} · ${o.customer}`, note: what, ref: o.id })
      setMoving(false)
    } catch (e) { refused(e) }
    setBusy(false)
  }
  async function saveTag() {
    setBusy(true)
    try {
      await orders.tag(o, repIn, catIn, stepBy('edited', [repIn.trim() && `${t('Sales rep')}: ${repIn.trim()}`, catIn.trim() && `${t('Category')}: ${catIn.trim()}`].filter(Boolean).join(' · ')))
      track('orders', 'order.edited', { what: `${orderNo(o)} · ${o.customer}`, note: [repIn, catIn].filter((x) => x.trim()).join(' · '), ref: o.id })
      setTagging(false)
    } catch (e) { refused(e) }
    setBusy(false)
  }
  const reopenable = o.status === 'completed' || o.status === 'cancelled'
  // A Complete or Cancel tapped by mistake is taken back with Undo (the order goes back exactly where it was);
  // "Open again" is only offered when there is nothing to undo (for example, completed on the website).
  const undo = undoOf(o)
  const undid = useMemo(() => moves(o).undid, [o])
  const undoneSteps = useMemo(() => new Set([...undid.values()].map((x) => x.step)), [undid])
  const choices: StepKind[] = o.closed ? (undo ? ['paid', 'note'] : reopenable ? ['reopened', 'paid', 'note'] : ['note'])
    : quickSteps(o)

  function pick(k: StepKind) {
    if (kind === k) return setKind(null)
    setKind(k)
    setNote('')
    if (k === 'paid') { setAmount(left > 0 ? String(left) : ''); setMethod((PAY_METHODS as readonly string[]).includes(o.payMethod) ? o.payMethod : 'Cash') }
    if (k === 'price') setAmount(String(price))
    if (k === 'date') { setDate(o.date || cairoNow().date); setTime(o.time) }
  }
  const amountOk = kind !== 'paid' && kind !== 'price' ? true : amount.trim() !== '' && isFinite(Number(amount)) && Number(amount) >= 0 && (kind === 'price' || Number(amount) > 0)
  const dateOk = kind !== 'date' || /^\d{4}-\d{2}-\d{2}$/.test(date)

  async function add() {
    if (!kind || !amountOk || !dateOk) return
    if (kind === 'cancelled' && !confirm(manual ? tn('Cancel order %n?', { n: orderNo(o) }) : tn('Cancel order %n? The website order is cancelled too.', { n: orderNo(o) }))) return
    if (kind === 'delivered' && left > 0 && !confirm(tn('%m is still unpaid. Complete the order anyway?', { m: money(left) }))) return
    setBusy(true)
    const step: Step = stepBy(kind, note, kind === 'paid' ? { amount: Number(amount), method } : kind === 'price' ? { amount: Number(amount) } : kind === 'date' ? { date, time } : {})
    try {
      await orders.addStep(o, step)
      const extra = kind === 'paid' ? `${money(step.amount ?? 0)} · ${method}` : kind === 'price' ? money(step.amount ?? 0) : kind === 'date' ? whenLabel({ date, time }) : ''
      track('orders', 'order.step', { what: `${orderNo(o)} · ${o.customer}`, note: [stepTitle(kind, o.delivery), extra, step.note].filter(Boolean).join(': '), ref: o.id })
      if (!manual && ['confirmed', 'delivered', 'cancelled', 'reopened'].includes(kind)) tellEngine()
      if (kind === 'delivered' || kind === 'cancelled') onClosed({ ...o, steps: [...o.steps, step], status: kind === 'delivered' ? 'completed' : 'cancelled', closed: true, updatedAt: Date.now() })
      setKind(null)
      setNote('')
    } catch (e) { refused(e) }
    setBusy(false)
  }
  async function undoLast() {
    if (!undo) return
    const back = t(STATUS_LABEL[undo.to])
    if (!confirm(manual ? tn('Undo %s? The order goes back to %b, as it was before.', { s: t(stepButton(undo.kind, o.delivery)), b: back })
      : tn('Undo %s? The order goes back to %b, as it was before, and so does the website order.', { s: t(stepButton(undo.kind, o.delivery)), b: back }))) return
    setBusy(true)
    const step = stepBy('undone', '')
    try {
      await orders.addStep(o, step)
      track('orders', 'order.step', { what: `${orderNo(o)} · ${o.customer}`, note: `${t(STEP_TITLE.undone)}: ${t(stepTitle(undo.kind, o.delivery))} → ${back}`, ref: o.id })
      if (!manual) tellEngine()
      onClosed({ ...o, ...applyStep(o, step), updatedAt: Date.now() })
      setKind(null)
    } catch (e) { refused(e) }
    setBusy(false)
  }
  async function takeOut(i: number) {
    if (!confirm(t('Take this step out of the log?'))) return
    try {
      await orders.removeStep(o, i)
      track('orders', 'order.step_removed', { what: `${orderNo(o)} · ${o.customer}`, note: t(stepTitle(o.steps[i].kind, o.delivery)), ref: o.id })
    } catch (e) { refused(e) }
  }
  async function remove() {
    if (!confirm(manual ? tn('Delete order %n? This cannot be undone.', { n: orderNo(o) }) : tn('Remove order %n from the app? It stays on the website.', { n: orderNo(o) }))) return
    try {
      await orders.remove(o)
      track('orders', 'order.deleted', { what: `${orderNo(o)} · ${o.customer}`, ref: o.id })
      onDeleted()
    } catch (e) { refused(e) }
  }

  const wa = waNumber(o.phone)
  const stepExtra = (s: Step, i: number) => s.kind === 'paid' ? `${money(s.amount ?? 0)}${s.method ? ` · ${t(s.method)}` : ''}`
    : s.kind === 'price' ? money(s.amount ?? 0)
      : s.kind === 'date' ? whenLabel({ date: s.date ?? '', time: s.time ?? '' }) || t('No date')
        : s.kind === 'website' && s.web ? t(WEB_LABEL[s.web] ?? s.web)
          : s.kind === 'undone' && undid.get(i) ? `${t(stepTitle(o.steps[undid.get(i)!.step]?.kind ?? 'note', o.delivery))} → ${t(STATUS_LABEL[undid.get(i)!.to])}` : ''
  return (
    <div className="mt-detail">
      {/* Stays at the top while the rest scrolls: who, the buttons, and how far the order got. */}
      <div className="or-pin">
      <div className="mt-head">
        <div>
          <div className="mt-no"><bdi dir="ltr">{orderNo(o)}</bdi> · {when(o.placedAt)}</div>
          <h2 dir="auto">{o.customer || t('No name')}</h2>
        </div>
        <div className="mt-acts">
          {wa && <a className="btn btn-sm mt-wa" href={`https://wa.me/${wa}?text=${encodeURIComponent(waMessage(o))}`} target="_blank" rel="noreferrer"><Icon name="whatsapp" size={18} />WhatsApp</a>}
          {o.phone && <a className="btn btn-sm" href={`tel:${o.phone.replace(/[^\d+]/g, '')}`}><Icon name="user" size={18} />{t('Call')}</a>}
          {canChange && <button className="btn btn-sm" onClick={onEdit}><Icon name="edit" size={18} />{t('Edit')}</button>}
          {(owner || allowed('orders.delete')) && <button className="btn btn-sm mt-del" onClick={remove} aria-label={t('Remove from the app')}><Icon name="trash" size={18} /></button>}
        </div>
      </div>
      <div className="or-status">
        <StatusChip o={o} />
        {manual ? <span className="small t2">{tn('Added in the app · %s', { s: t(SOURCE_LABEL[o.source]) })}</span>
          : <span className="small t2">{tn('Website: %s', { s: t(WEB_LABEL[o.webStatus] ?? o.webStatus ?? '—') })}</span>}
        <SyncChip o={o} />
        {o.local && (o.push
          ? <span className="chip" title={t('The changes are on their way to the website order.')}>{t('Sending changes to the website')}</span>
          : <span className="chip" title={t('Changed in the app and sent to the website. The app keeps these details now.')}>{t('Changed in the app')}</span>)}
      </div>
      <div>
        <div className="mt-bar">{marks.map((p, i) => <span key={p} className={done[i] ? 'on' : ''} />)}</div>
        <div className="mt-stages">{marks.map((p, i) => <span key={p} className={done[i] ? 'on' : ''}>{t(p)}</span>)}</div>
      </div>
      </div>
      {o.webError && <p className="banner banner-bad mt-late" dir="auto">{tn('The website did not take the last change: %e', { e: o.webError })}</p>}
      <dl className="mt-kv">
        <dt>{t('Phone')}</dt><dd dir="ltr">{o.phone || '—'}</dd>
        {o.email && <><dt>{t('Email')}</dt><dd dir="ltr">{o.email}</dd></>}
        <dt>{t(o.delivery === 'pickup' ? 'Store pickup' : 'Home delivery')}</dt>
        <dd dir="auto">{o.date ? whenLabel(o) : t('No date yet')}{canChange && !o.closed && !moving && <button className="link-btn or-tag" onClick={startMove}>{t(toWhat === 'pickup' ? 'Change to store pickup' : 'Change to home delivery')}</button>}</dd>
        {(o.delivery === 'delivery' || o.address) && <><dt>{t('Address')}</dt><dd className="plain" dir="auto">{[o.address, o.city, o.area].filter(Boolean).join(', ') || '—'}</dd></>}
        <dt>{t('Pays by')}</dt><dd dir="auto">{o.payMethod ? t(o.payMethod) : '—'}</dd>
        <dt>{t('Sales rep')}</dt>
        <dd dir="auto">{o.rep || '—'}{o.category ? ` · ${t(o.category)}` : ''}{canEdit && !manual && !tagging && <button className="link-btn or-tag" onClick={() => { setRepIn(o.rep); setCatIn(o.category); setTagging(true) }}>{t('Change')}</button>}</dd>
        {o.label && <><dt>{t('Label used')}</dt><dd dir="auto">{o.label}</dd></>}
        {o.shipState && <><dt>{t('Shipping state')}</dt><dd dir="auto">{o.shipState}</dd></>}
        {o.customerNote && <><dt>{t('Customer note')}</dt><dd className="plain" dir="auto">{o.customerNote}</dd></>}
      </dl>
      {moving && (
        <div className="form or-tagform">
          {toWhat === 'delivery' ? (
            <>
              <label><span>{t('Address')}</span><input value={addrIn} onChange={(e) => setAddrIn(e.target.value)} dir="auto" autoFocus /></label>
              <div className="two">
                <label><span>{t('City')}</span><input value={cityIn} onChange={(e) => setCityIn(e.target.value)} dir="auto" /></label>
                <label><span>{t('Delivery (EGP)')}</span><input value={feeIn} onChange={(e) => setFeeIn(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" dir="ltr" /></label>
              </div>
            </>
          ) : (
            <p className="small t2">{o.shipping > 0 ? tn('The customer picks the order up from the store. The %m delivery fee is taken off.', { m: money(o.shipping) }) : t('The customer picks the order up from the store.')}</p>
          )}
          {!manual && <p className="small t2">{t('The website order changes too.')}</p>}
          <div className="mt-acts end">
            <button className="btn btn-sm" onClick={() => setMoving(false)}>{t('Cancel')}</button>
            <button className="btn btn-sm btn-primary" disabled={busy || (toWhat === 'delivery' && !isFinite(Number(feeIn || 0)))} onClick={saveMove}>{t(toWhat === 'pickup' ? 'Change to store pickup' : 'Change to home delivery')}</button>
          </div>
        </div>
      )}
      {tagging && (
        <div className="form or-tagform">
          <div className="two">
            <label><span>{t('Sales rep')}</span><input value={repIn} onChange={(e) => setRepIn(e.target.value)} list="or-reps2" dir="auto" autoFocus /></label>
            <label><span>{t('Category')}</span><input value={catIn} onChange={(e) => setCatIn(e.target.value)} list="or-cats2" dir="auto" /></label>
          </div>
          <datalist id="or-reps2">{DEFAULT_REPS.map((r) => <option key={r} value={r} />)}</datalist>
          <datalist id="or-cats2">{CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
          <div className="mt-acts end">
            <button className="btn btn-sm" onClick={() => setTagging(false)}>{t('Cancel')}</button>
            <button className="btn btn-sm btn-primary" disabled={busy || (repIn.trim() === o.rep && catIn.trim() === o.category)} onClick={saveTag}>{t('Save')}</button>
          </div>
        </div>
      )}
      <table className="or-items-table">
        <tbody>
          {o.items.map((i, n) => (
            <tr key={n}><td dir="auto">{i.name}</td><td className="num">{i.qty > 1 ? `× ${i.qty}` : ''}</td><td className="num" dir="ltr">{money(i.total)}</td></tr>
          ))}
          {o.shipping > 0 && <tr><td>{t('Delivery')}</td><td /><td className="num" dir="ltr">{money(o.shipping)}</td></tr>}
          <tr className="sum"><td>{t(manual || o.local ? 'Total' : 'Website total')}</td><td /><td className="num" dir="ltr">{money(o.webTotal)}</td></tr>
        </tbody>
      </table>
      <div className="or-money">
        <div><small>{t('Agreed price')}</small><b dir="ltr">{money(price)}</b></div>
        <div><small>{t('Paid')}</small><b dir="ltr" className={paid > 0 ? 'good' : ''}>{money(paid)}</b></div>
        <div><small>{left < 0 ? t('Paid too much') : t('Left to pay')}</small><b dir="ltr" className={left > 0 ? 'bad' : 'good'}>{money(Math.abs(left))}</b></div>
      </div>
      {canEdit && <div className="mt-add">
        {undo && (
          <div className="or-undo">
            <span className="small t2">{tn('Tapped %s by mistake? Undo puts the order back to %b with everything it had.', { s: t(stepButton(undo.kind, o.delivery)), b: t(STATUS_LABEL[undo.to]) })}</span>
            <button className="btn btn-sm" disabled={busy} onClick={undoLast}><Icon name="redo" size={16} />{t(undo.kind === 'delivered' ? 'Undo complete' : 'Undo cancel')}</button>
          </div>
        )}
        <b>{t('Add a step')}</b>
        <div className="mt-quick">
          {choices.map((k) => <button key={k} className={`${kind === k ? 'on' : ''}${k === 'cancelled' ? ' or-cancel' : ''}`} onClick={() => pick(k)}>{t(stepButton(k, o.delivery))}</button>)}
        </div>
        {kind && (
          <div className="form">
            {(kind === 'paid' || kind === 'price') && (
              <div className={`form-row${kind === 'paid' ? ' two' : ''}`}>
                <label><span>{t(kind === 'paid' ? 'Amount paid (EGP)' : 'Agreed price (EGP)')}</span><input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" dir="ltr" autoFocus /></label>
                {kind === 'paid' && <label><span>{t('Paid by')}</span><select value={method} onChange={(e) => setMethod(e.target.value)}>{PAY_METHODS.map((m) => <option key={m} value={m}>{t(m)}</option>)}</select></label>}
              </div>
            )}
            {kind === 'date' && (
              <div className="form-row two">
                <label><span>{t(o.delivery === 'pickup' ? 'Pickup day' : 'Delivery day')}</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
                <label><span>{t('Time (optional)')}</span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
              </div>
            )}
            {!manual && (kind === 'confirmed' || kind === 'delivered' || kind === 'cancelled' || kind === 'reopened') && (
              <p className="small t2">{tn('The website order becomes %s.', { s: t(kind === 'confirmed' || kind === 'reopened' ? 'Processing' : kind === 'delivered' ? 'Completed' : 'Cancelled') })}</p>
            )}
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} dir="auto" placeholder={t(kind === 'paid' ? 'For example: deposit for shipping (optional)' : 'What happened? (optional)')} />
            <div className="mt-acts end">
              <button className="btn btn-sm" onClick={() => setKind(null)}>{t('Cancel')}</button>
              <button className="btn btn-sm btn-primary" disabled={busy || !amountOk || !dateOk} onClick={add}>{t('Add step')}</button>
            </div>
          </div>
        )}
      </div>}
      <div>
        <h3 className="mt-h3">{t('Event log')}</h3>
        <ol className="mt-log">
          {o.steps.map((s, i) => ({ s, i })).reverse().map(({ s, i }) => {
            const extra = stepExtra(s, i)
            return (
              <li key={`${s.at}-${i}`} className={undoneSteps.has(i) ? 'or-undone' : undefined}>
                <span className={`mt-dot ${STEP_TONE[s.kind] ?? ''}`}><Icon name={STEP_ICON[s.kind] ?? 'check'} size={13} /></span>
                <div>
                  <h4>{t(s.kind === 'placed' && manual ? 'Order added in the app' : stepTitle(s.kind, o.delivery))}{extra && <span className="or-extra" dir="auto"> · {extra}</span>}</h4>
                  {s.note && <p dir="auto">{s.note}</p>}
                  <small>{when(s.at)} · {s.by === 'website' ? t('Website') : nameOf(s.by, s.byName) || t('Someone')}</small>
                </div>
                {owner && s.kind !== 'placed' && s.kind !== 'website' && s.kind !== 'edited' && <button className="icon-btn mt-x" onClick={() => takeOut(i)} aria-label={t('Take this step out')}><Icon name="close" size={16} /></button>}
              </li>
            )
          })}
        </ol>
      </div>
    </div>
  )
}
