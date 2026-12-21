import { slotForCat } from './bundles'
import { costKey, type CostMap } from './costMath'
import { MARKET_CLOSE, toNumber } from './logic'
import { sameName, type PriceCategory, type PriceItem } from './prices'
import type { BuildHero, MarketHit, OfferType, Post, PostBuild } from './types'

// The Offers page (in Shop, perm 'offers.page'): someone puts an offer together, the app adds up the items' list
// prices and the cheapest competitor price of each (from the price list's daily competitor check), and shows how the
// offer price compares. Someone who may approve offers decides; an approved offer goes to Designer for its poster.

export const OFFER_TYPES: { id: OfferType; label: string; hint: string }[] = [
  { id: 'single', label: 'One product', hint: 'A lower price on one product.' },
  { id: 'hardware', label: 'Hardware bundle', hint: 'Parts sold together, such as a processor with a motherboard.' },
  { id: 'accessories', label: 'Accessories bundle', hint: 'Keyboard, mouse, headset and the like, sold together.' },
  { id: 'build', label: 'Full PC build', hint: 'A complete PC at one price.' },
  { id: 'gift', label: 'Gift with a purchase', hint: 'Given free with any order above an amount.' },
  { id: 'other', label: 'Other', hint: 'Anything else.' },
]
export const offerTypeLabel = (id: OfferType | undefined) => OFFER_TYPES.find((x) => x.id === id)?.label ?? ''
export const isOfferType = (v: unknown): v is OfferType => OFFER_TYPES.some((x) => x.id === v)

/** One item of an offer: its price on the list (alone), and the cheapest in-stock price at a competitor. */
export type CalcLine = { name: string; ours: number | null; best: MarketHit | null; checkedAt: number | null }
export type OfferCalc = {
  lines: CalcLine[]
  /** The items' list prices added up (null while any item has no price). */
  total: number | null
  /** The cheapest competitor prices added up (null unless every item has one). */
  market: number | null
  found: number
}

/** The price list item with this name (extra spaces do not matter) and its category, the first one found. */
export function findInList(name: string, cats: PriceCategory[]): { cat: PriceCategory; item: PriceItem } | undefined {
  for (const c of cats) {
    const hit = c.items.find((i) => sameName(i.name, name))
    if (hit) return { cat: c, item: hit }
  }
  return undefined
}

/** The price list item with this name (extra spaces do not matter), the first one found. */
export const findItem = (name: string, cats: PriceCategory[]): PriceItem | undefined => findInList(name, cats)?.item

/** A full PC build offer has no limit of 3 products: it holds every part of the PC, up to this many (the database's limit). */
export const BUILD_OFFER_MAX = 20

/**
 * A full PC build offer as a PC build on its post, so its poster gets the PC build layout (the parts around the case,
 * motherboard or graphics card, and every part in the spec list) like a build sent from Prices. Each product's kind of
 * part comes from its price list category; a product not in the list (or in another category) is an extra line.
 */
export function offerBuildOf(products: { name: string }[], cats: PriceCategory[], hero: BuildHero = ''): PostBuild {
  const parts = products.slice(0, BUILD_OFFER_MAX).map((p) => {
    const hit = findInList(p.name, cats)
    return { slot: hit ? slotForCat(hit.cat.id) : 'extra', name: p.name.replace(/\s+/g, ' ').trim().slice(0, 200), qty: 1 }
  })
  return { parts, hero }
}

/**
 * Everything in an offer, for its card: a PC build's every part (with how many), else its products. The engine keeps
 * at most 3 products in `items` for the poster, so a build's full list lives in `build.parts`; this reads the longer one.
 */
export function offerLinesOf(p: Pick<Post, 'items' | 'build'>): { name: string; qty: number }[] {
  const parts = (p.build?.parts ?? []).filter((x) => x.name.trim())
  const items = p.items.filter((x) => x.name.trim())
  return parts.length > items.length
    ? parts.map((x) => ({ name: x.name.trim(), qty: Math.max(1, x.qty || 1) }))
    : items.map((x) => ({ name: x.name.trim(), qty: 1 }))
}

/** What each product of an offer costs the shop (null when it has no cost saved), and their total (null while any is missing). */
export function offerCost(products: { name: string }[], cats: PriceCategory[], costs: CostMap): { lines: (number | null)[]; total: number | null } {
  const lines = products.map((p) => {
    const hit = findInList(p.name, cats)
    const c = hit ? costs[costKey(hit.cat.id, hit.item.id)] : undefined
    return typeof c === 'number' ? c : null
  })
  return { lines, total: lines.length && lines.every((c) => c !== null) ? lines.reduce<number>((s, c) => s + (c ?? 0), 0) : null }
}

/** The cheapest price a customer can buy the item for at a competitor, from the price list's competitor check. */
export function cheapestHit(item: PriceItem | undefined): MarketHit | null {
  const m = item?.mkt
  if (!item || !m || m.err || !sameName(m.name, item.name)) return null
  const live = m.hits.filter((h) => h.inStock !== false && h.price > 0).sort((a, b) => a.price - b.price)
  return live[0] ?? null
}

/** Adds up an offer: each product's list price (`price` from the product list) and its cheapest competitor price. */
export function offerCalc(products: { name: string; price: string }[], cats: PriceCategory[]): OfferCalc {
  const lines = products.map((p): CalcLine => {
    const item = findItem(p.name, cats)
    const listed = toNumber(p.price) || item?.alone || null
    return { name: p.name, ours: listed && listed > 0 ? listed : null, best: cheapestHit(item), checkedAt: item?.mkt?.at || null }
  })
  const found = lines.filter((l) => l.best).length
  return {
    lines,
    total: lines.length && lines.every((l) => l.ours) ? lines.reduce((s, l) => s + (l.ours ?? 0), 0) : null,
    market: lines.length && found === lines.length ? lines.reduce((s, l) => s + (l.best?.price ?? 0), 0) : null,
    found,
  }
}

export type Verdict = {
  /** What the customer saves against the list total (negative: the offer costs more than the items). */
  saving: number | null
  savingPct: number | null
  /** Offer price minus the competitors' total: below 0 is cheaper than them. */
  vsMarket: number | null
  vsMarketPct: number | null
  /** good: at or below the competitors, close: up to 3% above, high: more, unknown: no full competitor total. */
  tone: 'good' | 'close' | 'high' | 'unknown'
}
const pct = (part: number, of: number) => (of ? Math.round((part / of) * 1000) / 10 : 0)

/** How an offer price compares with its items' list total and with the competitors (same 3% line as on offer cards). */
export function verdictOf(offer: number, calc: Pick<OfferCalc, 'total' | 'market'>): Verdict {
  const saving = calc.total !== null && offer > 0 ? calc.total - offer : null
  const vsMarket = calc.market !== null && offer > 0 ? offer - calc.market : null
  const tone = vsMarket === null || !calc.market ? 'unknown' : vsMarket <= 0 ? 'good' : vsMarket / calc.market <= MARKET_CLOSE ? 'close' : 'high'
  return {
    saving, savingPct: saving !== null && calc.total ? pct(saving, calc.total) : null,
    vsMarket, vsMarketPct: vsMarket !== null && calc.market ? pct(vsMarket, calc.market) : null,
    tone,
  }
}

/** The details line a gift offer gets when the person wrote none. */
export const giftLine = (min: number) => `Free with any order above ${min.toLocaleString('en-US')} EGP`

/** Offers on the Offers page: waiting for a decision, or sent back. */
export const onOffersPage = (p: Pick<Post, 'kind'>) => !p.kind
