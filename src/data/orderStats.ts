import { addDays } from './logic'
import { costAt, costKey, type CostHist, type CostMap } from './costMath'
import type { CostLinks, SavedCosts } from './orderCosts'
import { plainName } from './nameMatch'
import { isManual, productKey, saleOf, type Order } from './orders'

// Sales and profit of orders (website and added by hand), for a period. Pure sums; the page reads the orders.
//
// Orders count by the day they were placed (Cairo). Sales are the completed orders' agreed price (the website total
// when none was agreed) WITHOUT delivery: delivery is the courier's money, not a sale. Profit = sales - what the items cost.
// An order whose items do not all have a known cost is left out of the profit (and counted, so the page can say so):
// counting it would show the whole sale as profit. A line's cost is the one saved on the order, else the price list
// cost the product had on the day the order was placed (see lineCosts).

export const PERIODS = ['today', 'yesterday', 'week', 'month', 'lastmonth', 'quarter', 'year', 'custom'] as const
export type Period = (typeof PERIODS)[number]
export const PERIOD_LABEL: Record<Period, string> = { today: 'Today', yesterday: 'Yesterday', week: 'Last 7 days', month: 'This month', lastmonth: 'Last month', quarter: 'Last 3 months', year: 'This year', custom: 'Pick dates' }

/** Minutes Cairo is ahead of UTC at a moment (2 or 3 hours, with summer time). */
function cairoOffset(ms: number): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(ms)).map((x) => [x.type, x.value]))
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - Math.floor(ms / 60000) * 60000) / 60000)
}
/** The moment a Cairo day (YYYY-MM-DD) starts. */
export function cairoStart(date: string): number {
  const guess = Date.parse(`${date}T00:00:00Z`)
  return guess - cairoOffset(guess - 3 * 3600_000) * 60000
}

/** The days a period covers: from (inclusive) to (inclusive), Cairo dates. */
export function periodDays(p: Period, today: string, from = '', to = ''): { from: string; to: string } {
  const month = today.slice(0, 7)
  if (p === 'today') return { from: today, to: today }
  if (p === 'yesterday') { const y = addDays(today, -1); return { from: y, to: y } }
  if (p === 'week') return { from: addDays(today, -6), to: today }
  if (p === 'month') return { from: `${month}-01`, to: today }
  // The last three months: this month and the two before it, from their first day.
  if (p === 'quarter') { const m = addMonths(`${month}-01`, -2); return { from: m, to: today } }
  if (p === 'year') return { from: `${today.slice(0, 4)}-01-01`, to: today }
  if (p === 'lastmonth') {
    const last = addDays(`${month}-01`, -1)
    return { from: `${last.slice(0, 7)}-01`, to: last }
  }
  const ok = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d)
  const a = ok(from) ? from : today
  const b = ok(to) ? to : a
  return a <= b ? { from: a, to: b } : { from: b, to: a }
}
/** The first day of the month n months away from a month's first day (YYYY-MM-01). */
function addMonths(first: string, n: number): string {
  const d = new Date(`${first}T12:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() + n, 1)
  return d.toISOString().slice(0, 10)
}

/** The same days as moments: [start, end). */
export const periodRange = (days: { from: string; to: string }) => ({ from: cairoStart(days.from), to: cairoStart(addDays(days.to, 1)) })

/** Website product (and option) -> price list product, from the confirmed website links: `${websiteId}:${optionId}` -> `${cat}/${pid}`. */
export function webIndex(cats: { id: string; items: { id: string; web?: { id: number; ok: boolean; variation?: number } }[] }[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const c of cats) for (const it of c.items) if (it.web?.ok && it.web.id) {
    out[`${it.web.id}:${it.web.variation ?? 0}`] = costKey(c.id, it.id)
    // Any option of the same website product: only a suggestion (another colour usually costs about the same).
    if (!out[`${it.web.id}:*`]) out[`${it.web.id}:*`] = costKey(c.id, it.id)
  }
  return out
}

/** Everything needed to say what an order cost: price list costs with their history, website links, and costs saved on orders. */
export type CostCtx = { costs: CostMap; hist: CostHist; web: Record<string, string>; saved: SavedCosts; links?: CostLinks }

/**
 * What one line cost (for one), and where that came from:
 *  - 'order': typed in (or accepted) for this order: exact;
 *  - 'list': the price list cost the product had on the day the order was placed;
 *  - null: not known. `suggest` is then a cost to offer: today's price list cost of the same product (its cost
 *    was typed in after the order) or of another option of the same website product.
 */
export type LineCost = {
  unit: number | null
  from: 'order' | 'list' | null
  suggest: number | null
  /** The price list product the line is (`cat/pid`), and how that is known: picked for this one line ('line'), from
   * the order itself or a confirmed website link ('own'), or picked for every line of this website product or name ('all'). */
  key?: string
  via?: LinkVia
  /** The price list cost is already kept with the order (it no longer changes with the price list). */
  kept?: boolean
}

/**
 * Completed orders whose price list costs are not kept with the order yet: what to save so each holds the cost it
 * was sold with, even when the price list cost changes later or the product is removed. Typed costs stay as they are.
 */
export function toKeep(lines: OrderLine[], saved: SavedCosts): { id: string; placedAt: number; lines: { n: string; c: number | null; k?: string; a?: string }[] }[] {
  const out = []
  for (const l of lines) {
    if (!l.lines || !l.lines.some((c) => c.from === 'list' && !c.kept)) continue
    const cur = saved[l.o.id]
    out.push({ id: l.o.id, placedAt: l.o.placedAt, lines: l.o.items.map((it, i) => {
      const was = cur?.[i]?.n === it.name ? cur[i] : undefined
      const c = l.lines![i]
      if (c.from === 'list' && c.unit !== null && c.key) return was?.k ? { n: it.name, c: c.unit, k: was.k, a: c.key } : { n: it.name, c: c.unit, a: c.key }
      return was ? { ...was } : { n: it.name, c: null }
    }) })
  }
  return out
}

/** The price list product a line is, if known. */
export type LinkVia = 'line' | 'own' | 'all'
/** The price list product a line is, if known. A product picked for that one line wins (it corrects a wrong match). */
export function lineKey(o: Pick<Order, 'id'>, it: Order['items'][number], i: number, ctx: Pick<CostCtx, 'web' | 'saved' | 'links'>): { key: string; via: LinkVia } | null {
  const s = ctx.saved[o.id]?.[i]
  if (s && s.n === it.name && s.k) return { key: s.k, via: 'line' }
  const own = it.cat && it.ref ? costKey(it.cat, it.ref) : it.pid ? ctx.web[`${it.pid}:${it.vid}`] : undefined
  if (own) return { key: own, via: 'own' }
  const all = (it.pid ? ctx.links?.web[`${it.pid}:${it.vid}`] : undefined) || ctx.links?.names[plainName(it.name)]
  return all ? { key: all, via: 'all' } : null
}

export function lineCosts(o: Pick<Order, 'id' | 'items' | 'placedAt'>, ctx: CostCtx): LineCost[] {
  const saved = ctx.saved[o.id]
  return o.items.map((it, i) => {
    const s = saved?.[i]
    const k = lineKey(o, it, i, ctx)
    const link = k ? { key: k.key, via: k.via } : {}
    if (s && s.c !== null && s.n === it.name) {
      if (!s.a) return { unit: s.c, from: 'order', suggest: null, ...link }
      // Kept automatically from the price list: holds while the line is still that product.
      if (s.a === k?.key) return { unit: s.c, from: 'list', suggest: null, kept: true, ...link }
    }
    const exact = k?.key
    if (exact && ctx.costs[exact] !== undefined) {
      // Without a history (the demo) the cost counts for every day.
      const steps = ctx.hist[exact]
      const then = steps ? costAt(steps, o.placedAt) : ctx.costs[exact]
      return then !== null ? { unit: then, from: 'list', suggest: null, ...link } : { unit: null, from: null, suggest: ctx.costs[exact], ...link }
    }
    const near = !exact && it.pid ? ctx.web[`${it.pid}:*`] : undefined
    return { unit: null, from: null, suggest: near && ctx.costs[near] !== undefined ? ctx.costs[near] : null, ...link }
  })
}

/** What an order's items cost the shop, and how many lines have no known cost. */
export function orderCost(o: Pick<Order, 'id' | 'items' | 'placedAt'>, ctx: CostCtx): { cost: number; missing: number; lines: LineCost[] } {
  const lines = lineCosts(o, ctx)
  let cost = 0
  let missing = 0
  lines.forEach((l, i) => {
    if (l.unit === null) missing++
    else cost += l.unit * (o.items[i].qty || 1)
  })
  return { cost: Math.round(cost * 100) / 100, missing, lines }
}

export type Sums = {
  /** Orders placed in the period. */
  orders: number
  completed: number
  cancelled: number
  /** Still new or confirmed, and what they are worth. */
  open: number
  openValue: number
  /** Completed orders: what was sold (items only), the delivery paid on top (not a sale), and the average order. */
  sales: number
  delivery: number
  average: number
  /** Profit of the completed orders whose items all have a cost, how many those are, and how many were left out. */
  profit: number
  costed: number
  uncosted: number
  /** By product only: how many pieces of it the completed orders sold. */
  units?: number
}
const zero = (): Sums => ({ orders: 0, completed: 0, cancelled: 0, open: 0, openValue: 0, sales: 0, delivery: 0, average: 0, profit: 0, costed: 0, uncosted: 0 })
const r2 = (n: number) => Math.round(n * 100) / 100

export type OrderLine = { o: Order; sale: number; profit: number | null; cost: number | null; lines: LineCost[] | null; missing: number }

type Row = OrderLine & { open: boolean; done: boolean }
function rowsOf(list: Order[], ctx: CostCtx | null): Row[] {
  return list.map((o) => {
    const open = o.status === 'new' || o.status === 'confirmed'
    const done = o.status === 'completed'
    const sale = saleOf(o)
    const c = done && ctx ? orderCost(o, ctx) : null
    const whole = c && !c.missing && o.items.length > 0
    return { o, open, done, sale, profit: whole ? r2(sale - c.cost) : null, cost: whole ? c.cost : null, lines: c?.lines ?? null, missing: c ? (o.items.length ? c.missing : 1) : 0 }
  })
}
function add(s: Sums, r: Row) {
  s.orders++
  if (r.open) { s.open++; s.openValue += r.sale; return }
  if (!r.done) { s.cancelled++; return }
  s.completed++
  s.sales += r.sale
  s.delivery += r.o.shipping
  if (r.profit === null) s.uncosted++
  else { s.costed++; s.profit += r.profit }
}
function finish(s: Sums) {
  s.sales = r2(s.sales); s.delivery = r2(s.delivery); s.openValue = r2(s.openValue); s.profit = r2(s.profit)
  s.average = s.completed ? Math.round(s.sales / s.completed) : 0
  return s
}

/** Sums for all orders, website ones and ones added by hand; plus each completed order with its profit. */
export function statsOf(list: Order[], ctx: CostCtx | null) {
  const all = zero(), website = zero(), manual = zero()
  const rows = rowsOf(list, ctx)
  for (const r of rows) { add(all, r); add(isManual(r.o) ? manual : website, r) }
  const lines: OrderLine[] = rows.filter((r) => r.done).map(({ o, sale, profit, cost, lines: l, missing }) => ({ o, sale, profit, cost, lines: l, missing }))
  lines.sort((a, b) => b.o.placedAt - a.o.placedAt)
  return { all: finish(all), website: finish(website), manual: finish(manual), lines }
}

/** Sums by any key (sales rep, category, where the order came from), biggest sales first. Empty keys count as "". */
export function sumsBy(list: Order[], ctx: CostCtx | null, key: (o: Order) => string): [string, Sums][] {
  const m = new Map<string, Sums>()
  for (const r of rowsOf(list, ctx)) {
    const k = key(r.o).trim()
    if (!m.has(k)) m.set(k, zero())
    add(m.get(k)!, r)
  }
  return [...m.entries()].map(([k, s]) => [k, finish(s)] as [string, Sums]).sort((a, b) => b[1].sales - a[1].sales || b[1].orders - a[1].orders)
}

/**
 * Sums per product (by productKey), biggest sales first. An order counts once for each product it holds. Its sale (the
 * agreed price) is shared out over its items by their website totals (evenly when there are none), so the products add
 * up to the same sales as the orders. Profit counts the items whose cost is known.
 */
export function sumsByProduct(list: Order[], ctx: CostCtx | null): [string, Sums][] {
  const m = new Map<string, { label: string; s: Sums }>()
  for (const r of rowsOf(list, ctx)) {
    const items = r.o.items
    const whole = items.reduce((n, x) => n + (x.total || 0), 0)
    const seen = new Set<string>()
    items.forEach((it, i) => {
      const k = productKey(it.name)
      if (!k) return
      let e = m.get(k)
      if (!e) { e = { label: it.name.trim().replace(/\s+/g, ' '), s: zero() }; m.set(k, e) }
      const s = e.s
      const first = !seen.has(k)
      seen.add(k)
      const sale = r.sale * (whole > 0 ? (it.total || 0) / whole : 1 / items.length)
      const qty = it.qty || 1
      if (first) s.orders++
      if (r.open) { if (first) s.open++; s.openValue += sale; return }
      if (!r.done) { if (first) s.cancelled++; return }
      if (first) s.completed++
      s.units = (s.units ?? 0) + qty
      s.sales += sale
      const unit = r.lines?.[i]?.unit ?? null
      if (unit === null) { if (first) s.uncosted++ } else { if (first) s.costed++; s.profit += sale - unit * qty }
    })
  }
  return [...m.values()].map(({ label, s }) => [label, finish(s)] as [string, Sums]).sort((a, b) => b[1].sales - a[1].sales || b[1].orders - a[1].orders)
}

// ---------- what kind of order it is ----------

/** Price list categories an order can be put in by its items, by id: their names come from the price list. */
const BUILD_PARTS = ['cpu', 'mb', 'ram', 'vga', 'ssd', 'case', 'psu', 'cooler']
export const PC_BUILD = 'PC build'
export const BUNDLE = 'Bundle'
export const OTHER = 'Other'

/**
 * What an order is, for the Sales filter and charts: a PC build (marked PC, or it has a CPU and a motherboard, or
 * three build parts), one price list category (Monitor, CPU...) when its known items are all of one, a Bundle when they
 * are of several, else the category typed on the order (from the old sheet), else Other. An item is known when it was
 * picked from the price list or is a website product linked to one (`web`, see webIndex).
 */
export function orderCategory(o: Pick<Order, 'items' | 'category'>, web: Record<string, string>, names: Record<string, string>): string {
  const cats = new Set<string>()
  for (const it of o.items) {
    const key = it.cat || (it.pid ? web[`${it.pid}:${it.vid}`] || web[`${it.pid}:*`] || '' : '')
    const cat = it.cat || key.split('/')[0]
    if (cat) cats.add(cat)
  }
  const typed = o.category.trim()
  const parts = BUILD_PARTS.filter((c) => cats.has(c))
  if (/^pc$/i.test(typed) || (cats.has('cpu') && cats.has('mb')) || parts.length >= 3) return PC_BUILD
  if (cats.size === 1) { const id = [...cats][0]; return names[id] || id }
  if (cats.size > 1) return BUNDLE
  if (/^acc$/i.test(typed)) return 'Accessories'
  return typed || OTHER
}

// ---------- sums over time ----------

export type Bucket = { from: string; to: string; sums: Sums }
export type Step = 'day' | 'week' | 'month'

/** How a period is cut for the chart: by day up to a month, by week up to about four months, else by month. */
export function stepOf(days: { from: string; to: string }): Step {
  const n = Math.round((Date.parse(`${days.to}T12:00:00Z`) - Date.parse(`${days.from}T12:00:00Z`)) / 86400_000) + 1
  return n <= 31 ? 'day' : n <= 120 ? 'week' : 'month'
}

/** The Cairo day an order was placed (YYYY-MM-DD). */
const placedDay = (ms: number) => new Date(ms + cairoOffset(ms) * 60000).toISOString().slice(0, 10)

/** Sums per day, week (7 days from the first day) or month of the period, every slot shown even when empty. */
export function timeline(list: Order[], ctx: CostCtx | null, days: { from: string; to: string }): { step: Step; buckets: Bucket[] } {
  const step = stepOf(days)
  const buckets: Bucket[] = []
  for (let d = days.from; d <= days.to;) {
    const next = step === 'day' ? addDays(d, 1) : step === 'week' ? addDays(d, 7) : addMonths(`${d.slice(0, 7)}-01`, 1)
    const last = addDays(next, -1)
    buckets.push({ from: d, to: last < days.to ? last : days.to, sums: zero() })
    d = next
  }
  for (const r of rowsOf(list, ctx)) {
    const day = placedDay(r.o.placedAt)
    const b = buckets.find((x) => day >= x.from && day <= x.to)
    if (b) add(b.sums, r)
  }
  for (const b of buckets) finish(b.sums)
  return { step, buckets }
}
