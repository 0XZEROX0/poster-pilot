import type { MarketHit } from './types'
import type { PriceItem } from './prices'

// Competitor prices for each product of the price list. The engine (n8n "Static OS - Price list competitor check")
// looks every product up at the competitor shops every day at 12:00 Cairo time, and right away when someone presses
// Check again, and saves what it found on the product (prices/{cat}.items.<id>.mkt). It uses the same shops and the
// same exact-match rules as the competitor check on offers.
//
// What the app keeps on the product (no history line, no website sync, no new price list version):
//   mktAsk     when someone pressed Check again (ms)
//   mktIgnore  "Ignore": the cheapest competitor price at that moment. The alert stays hidden until a shop goes
//              lower than that (a shop that goes up, or a shop at the same price, keeps it hidden).
// Only people who may edit prices see any of this (see PricesView).

/** What the engine saved for one product. `hits`: the same product at each shop, in stock first, cheapest first. */
export type PriceMkt = { at: number; name: string; ours: number | null; hits: MarketHit[]; shops: string[]; err?: string }
export type MktIgnore = { price: number; at: number; byName: string }

const pos = (v: number | null | undefined) => (typeof v === 'number' && v > 0 ? v : null)

/**
 * The price a customer pays on the website: Price after when it is a real sale, else Price before; the website's own
 * numbers when the price list has none. The engine works it out the same way (n8n/pricecheck/plan.js).
 */
export function webPrice(item: Pick<PriceItem, 'online' | 'onlineSale' | 'web'>): number | null {
  const w = item.web
  const before = pos(item.online) ?? (w?.ok ? pos(w.price) : null)
  const after = pos(item.onlineSale) ?? (w?.ok && !pos(item.online) ? pos(w.sale) : null)
  return after && (!before || after < before) ? after : before
}

export type MktView =
  /** Never checked, or checked under an older name: nothing to show yet. */
  | { state: 'none' }
  /** Check again was pressed and the engine has not answered yet. */
  | { state: 'checking' }
  | { state: 'error'; at: number; error: string }
  /**
   * Checked. `cheaper`: in-stock shops below the website price, cheapest first. `ignored`: the person chose to ignore
   * those. `ours` is null when the product has no website price (nothing to compare with).
   */
  | { state: 'done'; at: number; ours: number | null; hits: MarketHit[]; cheaper: MarketHit[]; ignored: boolean; shops: string[] }

export function mktOf(item: PriceItem): MktView {
  const m = item.mkt
  if ((item.mktAsk ?? 0) > (m?.at ?? 0)) return { state: 'checking' }
  if (!m || m.name !== item.name) return { state: 'none' }
  if (m.err) return { state: 'error', at: m.at, error: m.err }
  const ours = webPrice(item)
  // Only prices you can buy count: an out-of-stock price may be old, so it never makes the card red.
  const cheaper = ours ? m.hits.filter((h) => h.inStock !== false && h.price < ours).sort((a, b) => a.price - b.price) : []
  const ign = item.mktIgnore
  const ignored = Boolean(cheaper.length && ign && cheaper[0].price >= ign.price)
  return { state: 'done', at: m.at, ours, hits: m.hits, cheaper, ignored, shops: m.shops }
}

/** True when the card should be red: a shop sells it cheaper than the website and nobody chose to ignore it. */
export const isCheaperElsewhere = (item: PriceItem) => {
  const v = mktOf(item)
  return v.state === 'done' && v.cheaper.length > 0 && !v.ignored
}

const hitOf = (v: unknown): MarketHit | null => {
  const h = v as Record<string, unknown> | null
  if (!h || typeof h !== 'object' || typeof h.price !== 'number') return null
  return { shop: String(h.shop ?? ''), price: h.price, inStock: typeof h.inStock === 'boolean' ? h.inStock : null, title: String(h.title ?? ''), url: String(h.url ?? ''), note: h.note ? String(h.note) : undefined }
}
const millis = (v: unknown) => (typeof v === 'number' ? v : (v as { toMillis?: () => number } | null)?.toMillis?.() ?? 0)

/** The engine's saved result, as read from the database (anything odd is dropped). */
export function mktFrom(v: unknown): PriceMkt | undefined {
  const m = v as Record<string, unknown> | null
  if (!m || typeof m !== 'object') return undefined
  return {
    at: millis(m.at),
    name: String(m.name ?? ''),
    ours: typeof m.ours === 'number' ? m.ours : null,
    hits: Array.isArray(m.hits) ? m.hits.map(hitOf).filter((h): h is MarketHit => h !== null) : [],
    shops: Array.isArray(m.shops) ? m.shops.map(String) : [],
    err: m.err ? String(m.err) : undefined,
  }
}
export function ignoreFrom(v: unknown): MktIgnore | undefined {
  const m = v as Record<string, unknown> | null
  if (!m || typeof m !== 'object' || typeof m.price !== 'number') return undefined
  return { price: m.price, at: millis(m.at), byName: String(m.byName ?? '') }
}
