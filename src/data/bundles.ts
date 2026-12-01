import { emptyLine, lineId, SLOTS, slotOf, START_SLOTS, totals, type Line } from './builder'
import { type BundleKind, type BundlePart, type PriceCategory, type PriceItem } from './prices'
import type { BuildHero, PostBuild, PostBuildPart } from './types'

// Builds and bundles in the price list (Prices > "Build / bundle", perm 'prices.builds').
// A build or bundle is a normal price-list product with `kind` and `parts`. Its In build and Alone prices are
// typed (or worked out from a discount) when it is saved, and nothing changes them afterwards: not a part's new
// price, not the engine. Only someone saving it again, or editing its price by hand, does. `parts` keeps each
// part's prices from the moment it was saved, so the window can say how far today's prices have moved.

/** The rows a new one starts with: a PC build gets the Builder's rows, a bundle starts empty. */
export const startLines = (kind: BundleKind): Line[] => (kind === 'build' ? START_SLOTS.map(emptyLine) : [])

/** The Builder row a product of this category goes in (Extra when no row takes it). */
export const slotForCat = (cat: string) => (SLOTS.find((s) => s.cats.includes(cat)) ?? slotOf('extra')).key

/** The saved parts as Builder rows (with the prices they had when saved). A build gets its empty rows back. */
export function linesOf(kind: BundleKind, parts: BundlePart[] | undefined): Line[] {
  const lines: Line[] = (parts ?? []).map((p) => ({ id: lineId(), slot: p.slot, cat: p.cat || undefined, pid: p.pid || undefined, name: p.name, qty: p.qty, warranty: p.warranty, alone: p.alone, in: p.in }))
  if (kind !== 'build') return lines
  const rank = (slot: string) => SLOTS.findIndex((s) => s.key === slot)
  const missing = START_SLOTS.filter((k) => !lines.some((l) => l.slot === k)).map(emptyLine)
  return [...lines, ...missing].map((l, i) => ({ l, i })).sort((a, b) => rank(a.l.slot) - rank(b.l.slot) || a.i - b.i).map((x) => x.l)
}

/** The rows with a product, as they are stored. */
export const partsOf = (lines: Line[]): BundlePart[] =>
  lines.filter((l) => l.name).slice(0, 40).map((l) => ({ slot: l.slot, cat: l.cat ?? '', pid: l.pid ?? '', name: l.name, qty: l.qty, in: l.in, alone: l.alone, warranty: l.warranty }))

/**
 * The sums. `extra` is the discount on top of the build discount (it can be below zero when the price is set above
 * the parts). The price is never below zero.
 */
export function bundleTotals(lines: Line[], extra: number, buildDiscount: boolean) {
  const s = totals(lines, 0, buildDiscount)
  const price = Math.max(0, s.subtotal - s.saved - extra)
  return { subtotal: s.subtotal, saved: s.saved, extra, price, discount: s.subtotal - price }
}

/** The extra discount that makes the price come to `price` with these parts. */
export const extraFor = (lines: Line[], buildDiscount: boolean, price: number) => {
  const s = totals(lines, 0, buildDiscount)
  return s.subtotal - s.saved - price
}

/** What the parts were worth when it was saved and what they are worth now (Alone prices), to show the gap. */
export function partsDrift(parts: BundlePart[] | undefined, cats: PriceCategory[]) {
  let then = 0
  let now = 0
  let gone = 0
  for (const p of parts ?? []) {
    const was = (p.alone ?? p.in ?? 0) * p.qty
    then += was
    const item = cats.find((c) => c.id === p.cat)?.items.find((i) => i.id === p.pid)
    if (!item) { gone++; now += was; continue }
    now += (item.alone ?? item.in ?? 0) * p.qty
  }
  return { then, now, gone }
}

const short = (name: string) => name.replace(/\s+/g, ' ').trim().split(' ').slice(0, 4).join(' ')

/** A name to start from: "PC build: Intel Core I5-14400F + ASUS Dual RTX 5060", or the first parts of a bundle. */
export function suggestName(kind: BundleKind, lines: Line[]): string {
  const filled = lines.filter((l) => l.name)
  if (!filled.length) return ''
  if (kind === 'build') {
    const main = ['cpu', 'gpu', 'ram', 'ssd'].map((k) => filled.find((l) => l.slot === k)).filter((l): l is Line => Boolean(l)).slice(0, 2)
    return `PC build: ${(main.length ? main : filled.slice(0, 2)).map((l) => short(l.name)).join(' + ')}`
  }
  return `Bundle: ${filled.slice(0, 3).map((l) => short(l.name)).join(' + ')}`
}

/** A category for builds or bundles of any kind (also an older one for both, such as "PC builds & bundles"). */
export const isBuildCategory = (c: PriceCategory) => /build|bundle|تجميع|باقة|عرض/i.test(c.name)

// PC builds and bundles go in separate categories: builds in "PC build" (or a category called "PC"),
// bundles in "Bundles". A category whose name says both no longer counts for either.
const BUILDS = /^\s*pcs?\s*$|build|تجميع/i
const BUNDLES = /bundle|باقة|عرض/i
/** The name of the category made for a kind when there is none yet. */
export const KIND_CAT_NAME: Record<BundleKind, string> = { build: 'PC build', bundle: 'Bundles' }
/** Whether this category is where this kind goes. */
export const isKindCategory = (kind: BundleKind, c: PriceCategory) =>
  kind === 'build' ? BUILDS.test(c.name) && !BUNDLES.test(c.name) : BUNDLES.test(c.name) && !BUILDS.test(c.name)
/** The category a new build or bundle goes in by default, or null when there is none yet. Exact names first. */
export const kindCategory = (kind: BundleKind, cats: PriceCategory[]): PriceCategory | null =>
  cats.find((c) => c.name.trim().toLowerCase() === KIND_CAT_NAME[kind].toLowerCase()) ?? cats.find((c) => isKindCategory(kind, c)) ?? null

/** Products that can go into a build or bundle: not other builds or bundles. */
export const partCats = (cats: PriceCategory[]): PriceCategory[] => cats.map((c) => ({ ...c, items: c.items.filter((i: PriceItem) => !i.kind) }))

/** A build or bundle as plain text for Quick view's "Copy list": its name, one line per part, then `priceLine` of its price. */
export function quickText(item: PriceItem, web: boolean, priceLine: (price: number) => string): string {
  const lines = [item.name]
  for (const p of item.parts ?? []) lines.push(`- ${p.qty > 1 ? `${p.qty} x ` : ''}${p.name}`)
  const price = (web && item.onlineSale) || item.alone || item.in
  if (price) lines.push(priceLine(price))
  return lines.join('\n')
}

/** The indexes of the parts that are out of stock in the price list today (a part no longer in the list does not count). */
export function partsOut(parts: BundlePart[] | undefined, cats: PriceCategory[]): number[] {
  const out: number[] = []
  ;(parts ?? []).forEach((p, i) => { if (cats.find((c) => c.id === p.cat)?.items.find((x) => x.id === p.pid)?.out) out.push(i) })
  return out
}

/**
 * Builds and bundles saved in the other kind's category: a PC build in "Bundles" (or an old "PC builds & bundles"),
 * a bundle in "PC build". A build or bundle that someone put in an ordinary category (CPU, Offers…) is left alone.
 */
export function misplaced(cats: PriceCategory[]): { cat: PriceCategory; item: PriceItem; kind: BundleKind }[] {
  const out: { cat: PriceCategory; item: PriceItem; kind: BundleKind }[] = []
  for (const c of cats) for (const item of c.items) {
    if (!item.kind || isKindCategory(item.kind, c) || !isBuildCategory(c)) continue
    out.push({ cat: c, item, kind: item.kind })
  }
  return out
}

/**
 * "Before" for a build or bundle: what its parts cost bought alone, at today's Alone prices (a part no longer in the
 * price list counts at the price it had when saved). The build's own fixed price is its "After".
 */
export const bundleBefore = (item: PriceItem, cats: PriceCategory[]): number => (item.kind ? partsDrift(item.parts, cats).now : 0)

/** The part kinds that get a photo on a PC build poster. Everything else (monitor, keyboard...) is only in the spec list. */
export const POSTER_SLOTS = ['case', 'mb', 'gpu', 'cpu', 'cooler', 'ram', 'ssd', 'psu'] as const

/**
 * The parts that get a photo on a PC build poster, in the poster builder's order: the first part of each kind in
 * POSTER_SLOTS. The poster builder reads the photo links (ex.productImage) one line per part in this same order.
 */
export function posterParts(build: PostBuild | undefined): PostBuildPart[] {
  const out: PostBuildPart[] = []
  for (const k of POSTER_SLOTS) { const p = build?.parts.find((x) => x.slot === k && x.name.trim()); if (p) out.push(p) }
  return out.length >= 2 ? out : []
}

/** The part in the middle of the poster when the person leaves it to the poster: the case, else the motherboard, else the graphics card. */
export function autoHero(parts: PostBuildPart[]): BuildHero {
  for (const k of ['case', 'mb', 'gpu'] as const) if (parts.some((p) => p.slot === k)) return k
  return ''
}

/** A PC build from the price list as it goes on a post: its parts (slot, name, how many), in the Builder's order. */
export function postBuildOf(item: Pick<PriceItem, 'parts'>, hero: BuildHero = ''): PostBuild {
  const rank = (slot: string) => { const i = SLOTS.findIndex((s) => s.key === slot); return i < 0 ? 99 : i }
  const parts = (item.parts ?? [])
    .filter((p) => p.name.trim() && p.qty !== 0)
    .map((p, i) => ({ p, i }))
    .sort((a, b) => rank(a.p.slot) - rank(b.p.slot) || a.i - b.i)
    .slice(0, 20)
    .map(({ p }) => ({ slot: p.slot, name: p.name.replace(/\s+/g, ' ').trim().slice(0, 200), qty: Math.max(1, Math.min(99, Math.round(p.qty) || 1)) }))
  return { parts, hero }
}
