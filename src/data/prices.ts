import type { Product } from './types'
import { getAuth } from 'firebase/auth'
import { myNameFor } from './profiles'
import { collection, deleteField, doc, getDoc, getDocs, increment, limit, onSnapshot, orderBy, query, serverTimestamp, startAfter, updateDoc, where, writeBatch, type DocumentData, type Firestore, type QueryDocumentSnapshot } from 'firebase/firestore'
import { useEffect, useSyncExternalStore } from 'react'
import { firestore } from './firebase'
import { nudgeEngine } from './nudge'
import { ignoreFrom, mktFrom, type MktIgnore, type PriceMkt } from './priceMarket'

// The price list, kept in the app's database only (no sheet). Firestore layout:
//   prices/{category}  { name, order, items: { [productId]: PriceItem without id }, tab? }   one document per category
//                      The id never changes. `name` is what people see and can be renamed (perm 'prices.categories').
//                      `tab` is the name a category made in the app was given at first: the engine keeps using it in
//                      the product list, so offers made before a rename still find their prices.
//   prices/_meta       { version, at }   version goes up with every change, so the engine (n8n) reads one
//                                        document to know whether anything changed
//   priceLog/{auto}    { cat, pid, name, changes: [{ f, from, to }], act, at, by, byName }   never changed or removed
//
// One document per category keeps the whole list at about 15 reads, and a change to one product touches only
// that product's fields, so two people editing the same category do not overwrite each other.

export type PriceItem = {
  id: string
  name: string
  /** The price when the part goes into a build (sheet: In / داخل تجميعة). */
  in: number | null
  /** The price when it is sold on its own (sheet: Out / Alone / خارج تجميعة). Posters and offers use this one. */
  alone: number | null
  /** The price on the website (static-eg.com). Separate from the shop prices; empty means not set yet. */
  online?: number | null
  /** The sale price on the website. Empty means the product is not on sale there. */
  onlineSale?: number | null
  /** Years. */
  warranty: number | null
  company: string
  /** A heading in the sheet the product was listed under, such as "AIR" for coolers. */
  group?: string
  /** App only, never saved: the group heading the list shows (same spelling for "AIR" and "Air cooler", guessed for coolers with none). */
  groupShown?: string
  /** What the builder checks: socket (CPU, MB), memory (MB, RAM: DDR4/DDR5), size (SSD). */
  specs?: Record<string, string>
  /** Not shown in the builder or the pickers. */
  hidden?: boolean
  /** Out of stock. Information for now; the builder, offers and a website can use it later. Absent means in stock. */
  out?: boolean
  /** Coming soon: not in the shop yet but expected. Always saved together with `out` (so everything that skips out-of-stock
   *  products skips it too). The website shows it with its own stock status "coming_soon" (red "Coming Soon", cannot be bought; perm 'prices.soon' to mark it). */
  soon?: boolean
  /** Only build: on static-eg.com it can be bought only inside a PC build (the website's "Only Build" mark, product field
   *  `_is_only_build`). Perm 'prices.onlybuild'. Kept in step both ways for a confirmed link; absent = not set. */
  onlyBuild?: boolean
  /** The product on static-eg.com this one is linked to. Only a confirmed link (ok) is kept in step with the website. */
  web?: WebLink
  /** Someone said this product is not on the website (or unlinked it): the engine stops suggesting a link for it. */
  webNo?: boolean
  /** Making its page on static-eg.com (perm 'prices.webpage'): asked by the app, then the engine's progress. */
  webPage?: WebPage
  /** When the product was first added to the price list (ms). Products from before this existed have none. */
  newAt?: number
  /** When it last came back in stock after being out of stock (ms), in the app or from the website. */
  backAt?: number
  /** Last change: when, and by whom. */
  at?: number
  byName?: string
  /** Engine only: what the competitor shops sell this product for (see priceMarket.ts). */
  mkt?: PriceMkt
  /** When someone pressed Check again on the competitor prices (ms). */
  mktAsk?: number
  /** The competitor price someone chose to ignore. */
  mktIgnore?: MktIgnore
  /** A PC build or a bundle made of other products (perm 'prices.builds'). Its prices are fixed: they never follow its parts. */
  kind?: BundleKind
  /** The products in a build or bundle, with their prices when it was last saved (to show what changed since). */
  parts?: BundlePart[]
}

export type BundleKind = 'build' | 'bundle'
/** One product in a build or bundle. `slot` is the Builder row it sits in (CPU, RAM, Extra...). */
export type BundlePart = { slot: string; cat: string; pid: string; name: string; qty: number; in: number | null; alone: number | null; warranty: number | null }

/**
 * A link to a website product. The engine suggests links (ok: false) by name; a person confirms or changes them.
 * price, sale and stock are what the website had when the engine last looked or sent a change.
 */
export type WebLink = {
  id: number
  name: string
  ok: boolean
  url?: string
  /** simple, or variable for a product with options (colour, Tray/Box). */
  type?: string
  /** How sure the name match was, 0-100 (suggested links only). */
  score?: number
  price?: number | null
  sale?: number | null
  stock?: string
  /** Set by the engine: when the last change reached the website, and the last error. */
  sentAt?: string
  error?: string
  /** A name the website product should get (chosen in the app). Sent like a price change; gone once the website has it. */
  rename?: string
  /** For a website product with options (Box/Tray, colours): the option this app product is, by id and by name. */
  variation?: number
  option?: string
  /** Set by the engine: when it last tried to send. */
  triedAt?: string
  /** The product's photo on the website (optional; normally looked up in web/products by id). */
  img?: string
  /** Made by the engine from the name (confirmed on its own when ok, otherwise waiting for a person). */
  auto?: boolean
  /** Needs review: why the engine is not sure (suggested link), or why a confirmed link looks wrong. */
  check?: string
  /** Other close website products a person can pick instead (suggested links). */
  alts?: WebAlt[]
  /** A person kept this confirmed link although the engine thought it looked wrong. */
  keep?: boolean
  /** Only build on the website (its `_is_only_build`) when the engine last read or sent it. Absent = not known yet. */
  onlyBuild?: boolean
}

/**
 * A website page made for a price list product that is not on static-eg.com yet (perm 'prices.webpage').
 * The app writes 'asked' (a new product, or Make a website page); the engine (n8n "Static OS - New product pages")
 * first looks for it on the website: 'onsite' (found, suggested as its link) or 'maybe' (a close product is there,
 * a person decides), else 'working' while "Static OS - Make product pages" writes the text and photos, then 'done'
 * (a draft page, linked to this product; 'live' once someone published it), 'failed' or 'nospecs' (the official specs
 * were not found).
 * `force`: make the page even if a close product is on the website.
 * `link`: the product's page to read the specs and photos from (perm 'prices.webpage.link'), when they were not found.
 * `vis`: the page's status on the website as the engine last saw it (draft, pending, private, publish): published on
 * the website -> 'live', back to draft there -> 'done' again (both ways, every 15 minutes).
 * `publish`: someone pressed Make it public (perm 'prices.webpage.publish'): the engine publishes the page.
 */
export type WebPageState = 'asked' | 'working' | 'done' | 'live' | 'failed' | 'nospecs' | 'onsite' | 'maybe'
export type WebPage = { state: WebPageState; note?: string; draft?: number; url?: string; name?: string; at?: number; byName?: string; force?: boolean; near?: string; link?: string; vis?: string; publish?: boolean; publishBy?: string }
const PAGE_STATES: WebPageState[] = ['asked', 'working', 'done', 'live', 'failed', 'nospecs', 'onsite', 'maybe']
export const webPageOf = (v: unknown): WebPage | undefined => {
  const o = v as Record<string, unknown> | null | undefined
  if (!o || typeof o !== 'object' || !PAGE_STATES.includes(o.state as WebPageState)) return undefined
  const str = (x: unknown) => (typeof x === 'string' && x ? x : undefined)
  return { state: o.state as WebPageState, note: str(o.note), draft: typeof o.draft === 'number' ? o.draft : undefined, url: str(o.url), name: str(o.name), at: millis(o.at) || undefined, byName: str(o.byName), force: o.force === true || undefined, near: str(o.near), link: str(o.link), vis: str(o.vis), publish: o.publish === true || undefined, publishBy: str(o.publishBy) }
}
/** The page is being looked for or made: no second request until it ends (or has waited this long). */
export const WEB_PAGE_STUCK_MS = 45 * 60_000
export function webPageBusy(page: WebPage | undefined, now = Date.now()): boolean {
  return !!page && (page.state === 'asked' || page.state === 'working') && (!page.at || now - page.at < WEB_PAGE_STUCK_MS)
}
/** Whether a new product gets its website page made by itself: not a build or bundle, not already linked. */
export const wantsWebPage = (item: Pick<PriceItem, 'kind' | 'web' | 'name'>) => !item.kind && !item.web && item.name.trim().length > 0
/** Where a person opens the draft page on the website to check and publish it. */
export const draftEditUrl = (id: number) => `https://static-eg.com/wp-admin/post.php?post=${id}&action=edit`

/** Another close website product the engine found, to pick with one tap. */
export type WebAlt = { id: number; name: string; score?: number; variation?: number; option?: string }

/** The link waits for a person: a suggestion not confirmed yet, or a confirmed link that looks wrong. */
export const webNeedsReview = (item: Pick<PriceItem, 'web'>) => Boolean(item.web && (!item.web.ok || (item.web.check && !item.web.keep)))

/** Website photos by website product id, from web/products (one read, at most every 30 minutes, only where photos show). */
let photoMap = new Map<number, string>()
let photoAt = 0
let photoBusy = false
const photoSubs = new Set<() => void>()
function loadPhotos() {
  // A list with photos is read again after 30 minutes; an empty one (photos not read yet) after 3 minutes.
  if (!firestore || photoBusy || Date.now() - photoAt < (photoMap.size ? 30 : 3) * 60_000) return
  photoBusy = true
  getDoc(doc(firestore, 'web', 'products')).then((snap) => {
    const items = (snap.data()?.items ?? {}) as Record<string, Record<string, unknown>>
    const m = new Map<number, string>()
    for (const [id, v] of Object.entries(items)) if (typeof v.i === 'string' && /^https:\/\//.test(v.i)) m.set(Number(id), v.i)
    photoMap = m
    photoAt = Date.now()
    photoSubs.forEach((f) => f())
  }, () => { photoAt = Date.now() }).finally(() => { photoBusy = false })
}
/** Loads the website photos (once) and redraws when they arrive. */
export function useWebPhotos() {
  useEffect(() => { const t = setInterval(loadPhotos, 60_000); return () => clearInterval(t) }, [])
  return useSyncExternalStore((f) => { photoSubs.add(f); loadPhotos(); return () => { photoSubs.delete(f) } }, () => photoMap)
}
/** The website photo of a product: from its confirmed (or strong, 80%+) link to a website product that has one. */
export const photoOf = (item: PriceItem | undefined) => {
  const w = item?.web
  if (!w) return ''
  if (w.img) return w.img
  return w.ok || (w.score ?? 0) >= 80 ? photoMap.get(Number(w.id)) || '' : ''
}

/** One product of static-eg.com, from web/products (refreshed by the engine). */
export type WebOption = { id: number; name: string; price: number | null; sale: number | null; stock: string }
export type WebProduct = { id: number; name: string; price: number | null; sale: number | null; stock: string; type: string; url: string; options?: WebOption[] }

/** In stock, out of stock or coming soon. `soon` always comes with `out`. */
export type StockState = 'in' | 'out' | 'soon'
export const stockOf = (item: Pick<PriceItem, 'out' | 'soon'>): StockState => (item.soon ? 'soon' : item.out ? 'out' : 'in')
export const STOCK_LABEL: Record<StockState, string> = { in: 'In stock', out: 'Out of stock', soon: 'Coming soon' }
/** The fields to save for a stock state (absent = removed). */
export const stockPatch = (s: StockState): Pick<ItemPatch, 'out' | 'soon'> => ({ out: s === 'in' ? undefined : true, soon: s === 'soon' ? true : undefined })
/** WooCommerce stock_status for a product: static-eg.com has its own status "coming_soon" (never pre-order). */
export const webStockOf = (item: Pick<PriceItem, 'out' | 'soon'>) => (item.soon ? 'coming_soon' : item.out ? 'outofstock' : 'instock')
/** What the website has, as the sync compares it. Pre-order (onbackorder) counts as in stock. */
export const webStockNorm = (s: string) => (s === 'outofstock' || s === 'coming_soon' ? s : 'instock')
/** The words for a website stock status. */
export const webStockLabel = (s: string | undefined) => (s === 'outofstock' ? 'Out of stock' : s === 'coming_soon' ? 'Coming soon' : s === 'onbackorder' ? 'Pre-order' : 'In stock')

/** A linked website product with options whose option is not chosen yet (nothing can be sent for it). */
export const webNeedsOption = (item: PriceItem) => Boolean(item.web && item.web.type === 'variable' && !item.web.variation)

/**
 * Only build waits to be sent when the app's choice differs from what the website had. While the website's value is not
 * known yet (never read), only turning it on is sent: an untouched product never changes the website.
 */
export const onlyBuildPending = (item: Pick<PriceItem, 'onlyBuild' | 'web'>) => {
  const want = item.onlyBuild === true
  const has = item.web?.onlyBuild
  return typeof has === 'boolean' ? want !== has : want
}

/** What a linked product still has to send to the website. Empty when it is in step (or not confirmed). */
export function webPending(item: PriceItem, evenIfNotConfirmed = false): string[] {
  const w = item.web
  if (!w || (!w.ok && !evenIfNotConfirmed)) return []
  const out: string[] = []
  if (item.online !== undefined && item.online !== null && item.online !== (w.price ?? null)) out.push('price')
  // A sale price that is not below the price is no sale: the website ignores it, so it is never "waiting".
  const ref = item.online ?? w.price ?? null
  const sale = item.onlineSale !== undefined && item.onlineSale !== null && (ref === null || item.onlineSale < ref) ? item.onlineSale : null
  if (sale !== (w.sale ?? null)) out.push('sale')
  if (w.stock && webStockOf(item) !== webStockNorm(w.stock)) out.push('stock')
  if (w.rename && !sameName(w.rename, w.name)) out.push('name')
  if (onlyBuildPending(item)) out.push('onlyBuild')
  return out
}

const normName = (s: string) => s.replace(/\s+/g, ' ').trim()
/** Two product names are the same when only spaces differ. */
export const sameName = (a: string, b: string) => normName(a) === normName(b)

/**
 * The name the linked website product has (or will have, once a chosen name is sent), when it is not the app's name.
 * Not for a website product with options: its name is shared by several app products ("… Tray", "… Box").
 */
export function webNameDiff(item: PriceItem): string | null {
  const w = item.web
  if (!w || w.type === 'variable') return null
  const there = w.rename || w.name
  return there && !sameName(there, item.name) ? there : null
}

/** tab: the first name of a category made in the app; offers keep using it as the product category (see engine-lists.js). */
export type PriceCategory = { id: string; name: string; order: number; items: PriceItem[]; tab?: string }

export type FieldChange = { f: string; from: string; to: string }
export type PriceChange = { id: string; cat: string; pid: string; name: string; act: 'edit' | 'add' | 'remove' | 'bulk' | 'bulk.edit' | 'bulk.remove' | 'cost' | 'cat.add' | 'cat.rename' | 'cat.remove' | 'cat.order' | 'build.add' | 'build.edit'; changes: FieldChange[]; at: number; by: string; byName: string }

/** What can be changed on a product. */
export type ItemPatch = Partial<Omit<PriceItem, 'id' | 'at' | 'byName'>>

/** Which spec fields each category has. The builder uses socket and memory to check that parts fit. */
export const SPEC_FIELDS: Record<string, string[]> = { cpu: ['socket'], mb: ['socket', 'memory'], ram: ['memory'], ssd: ['size'], case: ['psu'] }
export const SPEC_LABEL: Record<string, string> = { socket: 'Socket', memory: 'Memory', size: 'Size', psu: 'Power supply in the box' }

const NO = /^(no|none|-|—|لا)$/i

/**
 * The power supply a case comes with, such as "750W" (or "Yes" when the wattage is unknown), or '' when it has none.
 * "Power supply in the box" on the Prices page wins ("No" means none); when it is empty, the name tells:
 * "Xigmatek Osiris II + Valkyrie 750W" or "Darkflash K430 + GS750 ... PSU".
 */
export function casePsu(item: PriceItem | undefined): string {
  if (!item) return ''
  const set = (item.specs?.psu ?? '').trim()
  if (set) return NO.test(set) ? '' : set
  const name = item.name
  const watt = name.match(/\+.*?\b(\d{3,4})\s*W\b/i)?.[1] ?? (/\bPSU\b/i.test(name) ? name.match(/\+\s*[A-Za-z]{0,4}(\d{3,4})\b/)?.[1] : undefined)
  if (watt) return `${watt}W`
  return /\+.*\bPSU\b/i.test(name) ? 'Yes' : ''
}

/** The specs to show as chips: "AM5", "DDR5", "PSU 750W". */
export const specChips = (item: PriceItem): string[] =>
  Object.entries(item.specs ?? {}).flatMap(([k, v]) => (!v ? [] : k === 'psu' ? (NO.test(v) ? [] : [`PSU ${v}`]) : [v]))

const FIELD_LABEL: Record<string, string> = { category: 'Category', cost: 'Cost', in: 'In build', alone: 'Alone', online: 'Price before', onlineSale: 'Price after', web: 'Website product', webNo: 'Not on the website', warranty: 'Warranty', name: 'Name', company: 'Company', group: 'Group', order: 'Position', hidden: 'Hidden', out: 'Stock', soon: 'Stock', onlyBuild: 'Only build', specs: 'Specs', parts: 'Parts', kind: 'Type' }
export const fieldLabel = (f: string) => FIELD_LABEL[f] ?? SPEC_LABEL[f.replace(/^specs\./, '')] ?? f

/** "5,500", or a dash when there is no price. Western digits in both languages, like the price list. */
export const money = (n: number | null | undefined) => (n === null || n === undefined || Number.isNaN(n) ? '—' : n.toLocaleString('en-US'))

/** A number typed by a person: "5,500", "5500 ", "٥٥٠٠" all work. Empty means no price. Undefined means not a number. */
export function parseMoney(text: string): number | null | undefined {
  const s = text.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[,\s]/g, '')
  if (s === '') return null
  if (!/^\d+(\.\d+)?$/.test(s)) return undefined
  return Number(s)
}

const fold = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()

/** Every word typed must be in the name, company or specs, in any order: "b850 asus" finds "Asus Prime B850M-K". */
export function matches(item: PriceItem, search: string): boolean {
  const words = fold(search).split(' ').filter(Boolean)
  if (!words.length) return true
  const hay = fold([item.name, item.company, item.group ?? '', ...Object.values(item.specs ?? {})].join(' '))
  return words.every((w) => hay.includes(w))
}

const show = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'number' ? money(v) : String(v))

/** The fields that really change, as history lines. */
export function diff(before: PriceItem | null, patch: ItemPatch): FieldChange[] {
  const out: FieldChange[] = []
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'newAt' || k === 'backAt' || k === 'webPage') continue
    if (k === 'specs') {
      const was = before?.specs ?? {}
      for (const [sk, sv] of Object.entries((v as Record<string, string>) ?? {})) if ((was[sk] ?? '') !== sv) out.push({ f: `specs.${sk}`, from: was[sk] ?? '', to: sv })
      continue
    }
    const was = before ? (before as Record<string, unknown>)[k] : undefined
    if (k === 'web') {
      const a = was as WebLink | undefined, b = v as WebLink | undefined
      const label = (w?: WebLink) => (w ? `${w.rename || w.name}${w.option ? ` (${w.option})` : ''}${w.ok ? ' ✓' : ''}` : '')
      if (label(a) !== label(b)) out.push({ f: k, from: label(a), to: label(b) })
      continue
    }
    if (k === 'parts') {
      const label = (p: unknown) => (Array.isArray(p) && p.length ? (p as BundlePart[]).map((x) => (x.qty > 1 ? `${x.qty}x ${x.name}` : x.name)).join(' + ').slice(0, 300) : '')
      if (label(was) !== label(v)) out.push({ f: k, from: label(was), to: label(v) })
      continue
    }
    if (k === 'kind') {
      const label = (x: unknown) => (x === 'build' ? 'PC build' : x === 'bundle' ? 'Bundle' : '')
      if (label(was) !== label(v)) out.push({ f: k, from: label(was), to: label(v) })
      continue
    }
    if (k === 'onlyBuild') {
      if (Boolean(was) !== Boolean(v)) out.push({ f: k, from: was ? 'Yes' : 'No', to: v ? 'Yes' : 'No' })
      continue
    }
    if (k === 'webNo') {
      if (Boolean(was) !== Boolean(v)) out.push({ f: k, from: was ? 'Yes' : '', to: v ? 'Yes' : '' })
      continue
    }
    if (k === 'out' || k === 'soon') {
      // One "Stock" line for both fields: In stock, Out of stock or Coming soon.
      if (k === 'soon' && 'out' in patch) continue
      const a = stockOf(before ?? {}), b = stockOf({ out: 'out' in patch ? patch.out : before?.out, soon: 'soon' in patch ? patch.soon : before?.soon })
      if (a !== b) out.push({ f: 'out', from: STOCK_LABEL[a], to: STOCK_LABEL[b] })
      continue
    }
    if (show(was) !== show(v)) out.push({ f: k, from: show(was), to: show(v) })
  }
  return out
}

/** How many days a product shows "New arrival" after it is added, or "Back in stock" after it comes back. */
export const TAG_DAYS = 3
export type PriceTag = 'new' | 'back'
/** The tag a product shows now, if any. Back in stock wins when both are fresh (it is the newer news). */
export function tagOf(item: Pick<PriceItem, 'newAt' | 'backAt' | 'out' | 'kind'>, now = Date.now()): PriceTag | '' {
  const fresh = (ms?: number) => typeof ms === 'number' && ms > 0 && now - ms < TAG_DAYS * 86400_000
  if (item.out) return ''
  if (fresh(item.backAt)) return 'back'
  if (fresh(item.newAt) && !item.kind) return 'new'
  return ''
}
export const TAG_LABEL: Record<PriceTag, string> = { new: 'New arrival', back: 'Back in stock' }
/**
 * The marks a change adds: a new product gets `newAt`, and one that was out of stock and is now in stock gets
 * `backAt` (`newAt` when it was coming soon). Builds and bundles are not new arrivals. Kept out of the history lines.
 */
export function stampsFor(before: PriceItem | null, patch: ItemPatch, now = Date.now()): ItemPatch {
  if (!before) return patch.kind ? {} : { newAt: now }
  // Coming soon that arrives is a new arrival (not "back" in stock: it was never in the shop).
  if (before.out && 'out' in patch && !patch.out) return before.soon && !before.kind ? { newAt: now } : { backAt: now }
  return {}
}

/** Rounds to the nearest step (1, 10, 50, 100). */
export const roundTo = (n: number, step: number) => Math.round(n / step) * step

/** A bulk change: every product of a category up or down by a percent, rounded. Products without that price are left alone. */
export function bulkPatches(items: PriceItem[], percent: number, which: 'both' | 'in' | 'alone', step: number): { item: PriceItem; patch: ItemPatch }[] {
  const out: { item: PriceItem; patch: ItemPatch }[] = []
  const f = 1 + percent / 100
  for (const item of items) {
    const patch: ItemPatch = {}
    if (which !== 'alone' && item.in !== null) patch.in = roundTo(item.in * f, step)
    if (which !== 'in' && item.alone !== null) patch.alone = roundTo(item.alone * f, step)
    if (diff(item, patch).length) out.push({ item, patch })
  }
  return out
}

/** A short id for a new product: safe as a Firestore field name. */
export const newProductId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`

const num = (v: unknown) => (typeof v === 'number' && !Number.isNaN(v) ? v : null)
const altsOf = (v: unknown): WebAlt[] | undefined => {
  if (!Array.isArray(v)) return undefined
  const out = (v as Record<string, unknown>[]).filter((a) => a && typeof a === 'object' && typeof a.id === 'number').slice(0, 5)
    .map((a) => ({ id: a.id as number, name: String(a.name ?? ''), score: typeof a.score === 'number' ? a.score : undefined, variation: typeof a.variation === 'number' ? a.variation : undefined, option: a.option ? String(a.option) : undefined }))
  return out.length ? out : undefined
}
const webOf = (v: unknown): WebLink | undefined => {
  const w = v as Record<string, unknown> | null | undefined
  if (!w || typeof w !== 'object' || typeof w.id !== 'number') return undefined
  return { id: w.id, name: String(w.name ?? ''), ok: w.ok === true, url: w.url ? String(w.url) : undefined, type: w.type ? String(w.type) : undefined, score: typeof w.score === 'number' ? w.score : undefined, price: num(w.price), sale: num(w.sale), stock: w.stock ? String(w.stock) : undefined, sentAt: w.sentAt ? String(w.sentAt) : undefined, error: w.error ? String(w.error) : undefined, rename: w.rename ? String(w.rename) : undefined, variation: typeof w.variation === 'number' ? w.variation : undefined, option: w.option ? String(w.option) : undefined, triedAt: w.triedAt ? String(w.triedAt) : undefined, img: w.img ? String(w.img) : undefined, auto: w.auto === true || undefined, check: w.check ? String(w.check) : undefined, alts: altsOf(w.alts), keep: w.keep === true || undefined, onlyBuild: typeof w.onlyBuild === 'boolean' ? w.onlyBuild : undefined }
}

/** Every product on the website, for picking a link by hand. Read once when asked (one document). */
export async function loadWebProducts(): Promise<WebProduct[]> {
  if (!firestore) return [
    { id: 1, name: 'Intel Core i5-14400F Box', price: 8500, sale: 7999, stock: 'instock', type: 'simple', url: '' },
    { id: 2, name: 'AMD Ryzen 5 7600X Tray', price: 9500, sale: null, stock: 'outofstock', type: 'simple', url: '' },
    { id: 3, name: 'AMD Ryzen 5 7600X Box', price: null, sale: null, stock: 'instock', type: 'variable', url: '', options: [{ id: 31, name: 'Box', price: 9500, sale: null, stock: 'outofstock' }, { id: 32, name: 'Tray', price: 9500, sale: 8999, stock: 'instock' }] },
  ]
  const snap = await getDoc(doc(firestore, 'web', 'products'))
  const items = (snap.data()?.items ?? {}) as Record<string, Record<string, unknown>>
  const optionsOf = (o: unknown): WebOption[] | undefined => (Array.isArray(o) ? o.map((x: Record<string, unknown>) => ({ id: Number(x.i), name: String(x.n ?? ''), price: num(x.p), sale: num(x.s), stock: String(x.st ?? '') })) : undefined)
  return Object.entries(items).map(([id, v]) => ({ id: Number(id), name: String(v.n ?? ''), price: num(v.p), sale: num(v.s), stock: String(v.st ?? ''), type: String(v.t ?? 'simple'), url: String(v.u ?? ''), options: optionsOf(v.o) })).sort((a, b) => a.name.localeCompare(b.name))
}

const millis = (v: unknown) => (typeof v === 'number' ? v : (v as { toMillis?: () => number } | null)?.toMillis?.() ?? 0)

const partsOf = (v: unknown): BundlePart[] | undefined => {
  if (!Array.isArray(v) || !v.length) return undefined
  return v.filter((x) => x && typeof x === 'object').map((x: Record<string, unknown>) => ({ slot: String(x.slot ?? 'extra'), cat: String(x.cat ?? ''), pid: String(x.pid ?? ''), name: String(x.name ?? ''), qty: Number(x.qty) || 1, in: num(x.in), alone: num(x.alone), warranty: num(x.warranty) }))
}

/** A category document as the app uses it. Products keep the order they had in the sheet (`n`), new ones go last. */
export function categoryOf(id: string, d: DocumentData): PriceCategory {
  const raw = (d.items ?? {}) as Record<string, DocumentData>
  const items = Object.entries(raw)
    .filter(([, v]) => v && typeof v === 'object')
    .map(([pid, v]) => ({ n: typeof v.n === 'number' ? v.n : Number.MAX_SAFE_INTEGER, at: millis(v.at), item: { id: pid, name: String(v.name ?? ''), in: num(v.in), alone: num(v.alone), online: num(v.online) ?? undefined, onlineSale: num(v.onlineSale) ?? undefined, web: webOf(v.web), webNo: v.webNo === true || undefined, webPage: webPageOf(v.webPage), warranty: num(v.warranty), company: String(v.company ?? ''), group: v.group ? String(v.group) : undefined, specs: v.specs ?? undefined, hidden: v.hidden === true || undefined, out: v.out === true || v.soon === true || undefined, soon: v.soon === true || undefined, onlyBuild: v.onlyBuild === true || undefined, at: millis(v.at) || undefined, byName: v.byName || undefined, newAt: millis(v.newAt) || undefined, backAt: millis(v.backAt) || undefined, mkt: mktFrom(v.mkt), mktAsk: typeof v.mktAsk === 'number' ? v.mktAsk : undefined, mktIgnore: ignoreFrom(v.mktIgnore), kind: v.kind === 'build' || v.kind === 'bundle' ? v.kind : undefined, parts: partsOf(v.parts) } as PriceItem }))
    .sort((a, b) => a.n - b.n || a.at - b.at || a.item.name.localeCompare(b.item.name))
    .map((x) => x.item)
  return { id, name: String(d.name ?? id), order: typeof d.order === 'number' ? d.order : 99, items: byGroup(items), ...(d.tab ? { tab: String(d.tab) } : {}) }
}

/** One key per product group, whatever the spelling: "AIR", "Air", "Air cooler" and "air coolers" are one group; AIO and water are Liquid. */
export function groupKey(group: string | undefined): string {
  const k = (group ?? '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/\s*\b(coolers?|cooling)$/, '').trim()
  return /^(liquid|aio|water)\b/.test(k) ? 'liquid' : /^air\b/.test(k) ? 'air' : k
}
const LIQUID_NAME = /liquid|\baio\b|water|(?:^|\D)(240|280|360|420)(?!\d)/i
const AIR_NAME = /\bair\b|tower|heat ?pipes?/i

/**
 * Products of one group together, so each group (AIR, Liquid…) shows one heading instead of one every time a newer
 * product of another group comes in between. Groups keep the order they first appear in; products with no group come
 * first. Where a category has both Air and Liquid groups, a product with none is put under the one its name says.
 * Only the order on screen changes: nothing is written back.
 */
export function byGroup(items: PriceItem[]): PriceItem[] {
  if (!items.some((i) => i.group)) return items
  const label = new Map<string, string>()
  for (const i of items) { const k = groupKey(i.group); if (k && !label.has(k)) label.set(k, i.group!.replace(/\s+/g, ' ').trim()) }
  const guess = label.has('air') && label.has('liquid')
  const keyOf = (i: PriceItem) => groupKey(i.group) || (guess ? (LIQUID_NAME.test(i.name) ? 'liquid' : AIR_NAME.test(i.name) ? 'air' : '') : '')
  const rank = new Map<string, number>([['', -1]])
  for (const i of items) { const k = groupKey(i.group); if (k && !rank.has(k)) rank.set(k, rank.size) }
  return items
    .map((item, at) => ({ item, at, k: keyOf(item) }))
    .sort((a, b) => rank.get(a.k)! - rank.get(b.k)! || a.at - b.at)
    .map(({ item, k }) => (k ? { ...item, groupShown: label.get(k) } : item))
}

/**
 * Moving a category to another place in the list (`to` counts from 0, as dragged): the new number of every category whose number changes (all are numbered
 * again 1, 2, 3…, so old lists with equal numbers sort out too), and the history line. Null when it cannot move.
 */
export function categoryMove(cats: PriceCategory[], id: string, to: number): { name: string; orders: [string, number][]; change: FieldChange } | null {
  const list = [...cats].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
  const from = list.findIndex((c) => c.id === id)
  if (from < 0 || to === from || to < 0 || to >= list.length) return null
  const [moved] = list.splice(from, 1)
  list.splice(to, 0, moved)
  const orders = list.map((c, i) => [c.id, i + 1] as [string, number]).filter(([cid, n]) => cats.find((c) => c.id === cid)?.order !== n)
  return { name: moved.name, orders, change: { f: 'order', from: String(from + 1), to: String(to + 1) } }
}

/** A category name as typed: spaces tidied, at most 40 letters. */
export const cleanCategoryName = (name: string) => name.replace(/\s+/g, ' ').trim().slice(0, 40)

/** Why a category name cannot be used, or '' when it can. Names are compared without case or extra spaces. */
export function categoryNameProblem(name: string, cats: PriceCategory[], self?: string): string {
  const n = cleanCategoryName(name)
  if (!n) return 'Give the category a name.'
  if (cats.some((c) => c.id !== self && fold(c.name) === fold(n))) return 'There is already a category with this name.'
  return ''
}

/** An id for a new category: never changes, safe as a document id, and never one of the old sheet ids. */
export const newCategoryId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 4)}`

/**
 * One ticked product in a "change many" step. `patch`: what changes. `move`: into another category (under a new id,
 * like moving it in the product window). `remove`: deleted.
 */
export type ManyStep = { cat: string; item: PriceItem; patch?: ItemPatch; move?: { cat: string; catName: string; fromName: string; id: string }; remove?: boolean }

/** The product as it is saved in another category: everything it has, with the patch on top, without its id and stamp. */
export function movedItem(item: PriceItem, patch: ItemPatch = {}): Record<string, unknown> {
  const { id: _id, at: _at, byName: _by, groupShown: _shown, ...rest } = item
  void _id; void _at; void _by; void _shown
  const out = JSON.parse(JSON.stringify({ ...rest, ...patch })) as Record<string, unknown>
  for (const [k, v] of Object.entries(patch)) if (v === undefined) delete out[k]
  return out
}

export interface PriceBackend {
  /** Categories (perm 'prices.categories'). A category can only be deleted when it has no products. */
  addCategory(name: string, order: number): Promise<string>
  renameCategory(cat: PriceCategory, name: string): Promise<void>
  removeCategory(cat: PriceCategory): Promise<void>
  /** Moves a category to place `to` (from 0) in the list, as dragged (perm 'prices.order'). Every category is numbered again 1, 2, 3… */
  moveCategory(cats: PriceCategory[], id: string, to: number): Promise<void>
  watch(onData: (cats: PriceCategory[]) => void, onError: (message: string) => void): () => void
  /** A new product when `before` is null. `build`: a build or bundle made in its own window (history says so). */
  save(cat: string, id: string, patch: ItemPatch, before: PriceItem | null, build?: boolean): Promise<void>
  remove(cat: string, item: PriceItem): Promise<void>
  bulk(cat: string, list: { item: PriceItem; patch: ItemPatch }[]): Promise<void>
  /** Several ticked products at once (perm 'prices.bulk'): change, move to another category, or delete. */
  many(list: ManyStep[]): Promise<void>
  /**
   * Competitor price marks on a product: Check again (mktAsk) or Ignore (mktIgnore, undefined = stop ignoring).
   * Not a price change: no history line, no new version, the website is not touched.
   */
  mark(cat: string, id: string, patch: { mktAsk?: number; mktIgnore?: MktIgnore | null }): Promise<void>
  /**
   * Asks the engine to make the product's page on static-eg.com (perm 'prices.webpage'). Not a price change: no history
   * line. The version goes up so the engine sees the request at its next check (every 2 minutes).
   */
  askWebPage(cat: string, id: string, force?: boolean, link?: string): Promise<void>
  /** Asks the engine to publish the product's draft page on static-eg.com (perm 'prices.webpage.publish'). */
  publishWebPage(cat: string, id: string): Promise<void>
  /** The latest changes, newest first: all of them, or one product's. */
  history(max: number, product?: { cat: string; pid: string }): Promise<PriceChange[]>
  /** The lines that took a product with this name out of a category (deleted, or moved to another one). */
  removedAs(name: string): Promise<PriceChange[]>
}

const LINES_PER_READ = 300

function firestorePrices(db: Firestore): PriceBackend {
  const me = () => getAuth(db.app).currentUser
  const who = () => ({ by: me()?.uid ?? '', byName: myNameFor(me()) })
  const fieldsFor = (id: string, patch: ItemPatch, byName: string): Record<string, unknown> => {
    const out: Record<string, unknown> = { [`items.${id}.at`]: serverTimestamp(), [`items.${id}.byName`]: byName }
    for (const [k, v] of Object.entries(patch)) {
      if (k === 'specs') for (const [sk, sv] of Object.entries((v as Record<string, string>) ?? {})) out[`items.${id}.specs.${sk}`] = sv
      else out[`items.${id}.${k}`] = v === undefined ? deleteField() : v
    }
    return out
  }
  /** Writes the changes, a history line for each product and the new version number, all or nothing. Big lists go in parts. */
  const commit = async (cat: string, rows: { id: string; name: string; act: PriceChange['act']; changes: FieldChange[]; fields: Record<string, unknown> }[]) => {
    const { by, byName } = who()
    for (let i = 0; i < rows.length; i += 200) {
      const part = rows.slice(i, i + 200)
      const batch = writeBatch(db)
      batch.update(doc(db, 'prices', cat), Object.assign({}, ...part.map((r) => r.fields)))
      for (const r of part) batch.set(doc(collection(db, 'priceLog')), { cat, pid: r.id, name: r.name, act: r.act, changes: r.changes.slice(0, 12), at: serverTimestamp(), by, byName })
      batch.set(doc(db, 'prices', '_meta'), { version: increment(1), at: serverTimestamp() }, { merge: true })
      await batch.commit()
    }
    // The product list, the prices of open posts and the website follow at once, not at their next timed check.
    nudgeEngine(getAuth(db.app), ['lists', 'website'])
  }
  /** A category change with its history line and a new version, in one step. */
  const categoryStep = async (cat: string, act: 'cat.add' | 'cat.rename' | 'cat.remove' | 'cat.order', name: string, change: FieldChange, write: (b: ReturnType<typeof writeBatch>) => void) => {
    const { by, byName } = who()
    const batch = writeBatch(db)
    write(batch)
    batch.set(doc(collection(db, 'priceLog')), { cat, pid: '', name, act, changes: [change], at: serverTimestamp(), by, byName })
    batch.set(doc(db, 'prices', '_meta'), { version: increment(1), at: serverTimestamp() }, { merge: true })
    await batch.commit()
    nudgeEngine(getAuth(db.app), ['lists'])
  }
  return {
    async addCategory(name, order) {
      const id = newCategoryId()
      const n = cleanCategoryName(name)
      await categoryStep(id, 'cat.add', n, { f: 'category', from: '', to: n }, (b) => b.set(doc(db, 'prices', id), { name: n, tab: n, order, items: {} }))
      return id
    },
    async renameCategory(cat, name) {
      const n = cleanCategoryName(name)
      if (n === cat.name) return
      await categoryStep(cat.id, 'cat.rename', n, { f: 'category', from: cat.name, to: n }, (b) => b.update(doc(db, 'prices', cat.id), { name: n }))
    },
    async removeCategory(cat) {
      if (cat.items.length) throw new Error('not-empty')
      await categoryStep(cat.id, 'cat.remove', cat.name, { f: 'category', from: cat.name, to: '' }, (b) => b.delete(doc(db, 'prices', cat.id)))
    },
    async moveCategory(cats, id, to) {
      const plan = categoryMove(cats, id, to)
      if (!plan) return
      await categoryStep(id, 'cat.order', plan.name, plan.change, (b) => { for (const [cid, order] of plan.orders) b.update(doc(db, 'prices', cid), { order }) })
    },
    watch(onData, onError) {
      return onSnapshot(
        collection(db, 'prices'),
        (snap) => onData(snap.docs.filter((d) => d.id !== '_meta').map((d) => categoryOf(d.id, d.data())).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))),
        (e) => onError(e.message),
      )
    },
    async save(cat, id, patch, before, build) {
      const changes = diff(before, patch)
      if (!changes.length) return
      const { byName } = who()
      const act = build ? (before ? 'build.edit' : 'build.add') : before ? 'edit' : 'add'
      const full = { ...patch, ...stampsFor(before, patch) }
      const fields = before
        ? fieldsFor(id, full, byName)
        : { [`items.${id}`]: { ...Object.fromEntries(Object.entries(full).filter(([, v]) => v !== undefined)), at: serverTimestamp(), byName } }
      await commit(cat, [{ id, name: patch.name ?? before?.name ?? '', act, changes, fields }])
    },
    async remove(cat, item) {
      await commit(cat, [{ id: item.id, name: item.name, act: 'remove', changes: [{ f: 'name', from: item.name, to: '' }], fields: { [`items.${item.id}`]: deleteField() } }])
    },
    async bulk(cat, list) {
      const { byName } = who()
      await commit(cat, list.map(({ item, patch }) => ({ id: item.id, name: item.name, act: 'bulk' as const, changes: diff(item, patch), fields: fieldsFor(item.id, { ...patch, ...stampsFor(item, patch) }, byName) })))
    },
    async many(list) {
      const { byName } = who()
      type Row = Parameters<typeof commit>[1][number]
      const adds = new Map<string, Row[]>()
      const drops = new Map<string, Row[]>()
      const put = (m: Map<string, Row[]>, cat: string, r: Row) => m.set(cat, [...(m.get(cat) ?? []), r])
      for (const x of list) {
        const name = x.patch?.name ?? x.item.name
        if (x.remove) put(drops, x.cat, { id: x.item.id, name: x.item.name, act: 'bulk.remove', changes: [{ f: 'name', from: x.item.name, to: '' }], fields: { [`items.${x.item.id}`]: deleteField() } })
        else if (x.move) {
          const moved = { f: 'category', from: x.move.fromName, to: x.move.catName }
          put(adds, x.move.cat, { id: x.move.id, name, act: 'bulk.edit', changes: [moved, ...diff(x.item, x.patch ?? {})], fields: { [`items.${x.move.id}`]: { ...movedItem(x.item, { ...x.patch, ...stampsFor(x.item, x.patch ?? {}) }), at: serverTimestamp(), byName } } })
          put(drops, x.cat, { id: x.item.id, name: x.item.name, act: 'bulk.remove', changes: [moved], fields: { [`items.${x.item.id}`]: deleteField() } })
        } else if (x.patch) {
          const changes = diff(x.item, x.patch)
          if (changes.length) put(adds, x.cat, { id: x.item.id, name, act: 'bulk.edit', changes, fields: fieldsFor(x.item.id, { ...x.patch, ...stampsFor(x.item, x.patch) }, byName) })
        }
      }
      // Moved products are added to their new category before they leave the old one, so nothing is lost on a bad connection.
      for (const [cat, rows] of adds) await commit(cat, rows)
      for (const [cat, rows] of drops) await commit(cat, rows)
    },
    async mark(cat, id, patch) {
      const fields: Record<string, unknown> = {}
      if (patch.mktAsk !== undefined) fields[`items.${id}.mktAsk`] = patch.mktAsk
      if (patch.mktIgnore !== undefined) fields[`items.${id}.mktIgnore`] = patch.mktIgnore === null ? deleteField() : patch.mktIgnore
      await updateDoc(doc(db, 'prices', cat), fields)
      // Check again starts the competitor check at once instead of at its daily run.
      if (patch.mktAsk !== undefined) nudgeEngine(getAuth(db.app), ['pricecheck'])
    },
    async askWebPage(cat, id, force, link) {
      const { byName } = who()
      const page: WebPage = { state: 'asked', at: Date.now(), byName, ...(force || link ? { force: true } : {}), ...(link ? { link } : {}) }
      const batch = writeBatch(db)
      batch.update(doc(db, 'prices', cat), { [`items.${id}.webPage`]: page })
      batch.set(doc(db, 'prices', '_meta'), { version: increment(1), at: serverTimestamp() }, { merge: true })
      await batch.commit()
    },
    async publishWebPage(cat, id) {
      const { byName } = who()
      const batch = writeBatch(db)
      batch.update(doc(db, 'prices', cat), { [`items.${id}.webPage.publish`]: true, [`items.${id}.webPage.publishBy`]: byName })
      batch.set(doc(db, 'prices', '_meta'), { version: increment(1), at: serverTimestamp() }, { merge: true })
      await batch.commit()
    },
    async history(max, product) {
      const lineOf = (d: QueryDocumentSnapshot): PriceChange => ({ ...(d.data() as Omit<PriceChange, 'id' | 'at'>), id: d.id, at: millis(d.data({ serverTimestamps: 'estimate' }).at) || Date.now() })
      if (!product) return (await getDocs(query(collection(db, 'priceLog'), orderBy('at', 'desc'), limit(max)))).docs.map(lineOf)
      // One product's lines are few: they are all read without an order (asking for one needs an extra index) and sorted here.
      const out: PriceChange[] = []
      for (let last: QueryDocumentSnapshot | undefined; ;) {
        const snap = await getDocs(query(collection(db, 'priceLog'), where('cat', '==', product.cat), where('pid', '==', product.pid), ...(last ? [startAfter(last)] : []), limit(LINES_PER_READ)))
        out.push(...snap.docs.map(lineOf))
        if (snap.docs.length < LINES_PER_READ) break
        last = snap.docs[snap.docs.length - 1]
      }
      return out.sort((a, b) => b.at - a.at).slice(0, max)
    },
    async removedAs(name) {
      const snap = await getDocs(query(collection(db, 'priceLog'), where('name', '==', name), where('act', 'in', ['remove', 'bulk.remove']), limit(50)))
      return snap.docs.map((d) => ({ ...(d.data() as Omit<PriceChange, 'id' | 'at'>), id: d.id, at: millis(d.data().at) }))
    },
  }
}

const DEMO_KEY = 'posterpilot.demo.prices.v3'
const DEMO_LOG_KEY = 'posterpilot.demo.priceLog.v1'

/** A few products from each kind, so the demo shows how the page works. */
export function demoPrices(): PriceCategory[] {
  let n = 0
  const P = (name: string, inb: number | null, alone: number | null, warranty: number | null, company: string, specs?: Record<string, string>, group?: string): PriceItem => ({ id: `d${++n}`, name, in: inb, alone, warranty, company, specs, group })
  const at = Date.now() - 2 * 3600_000
  const hit = (shop: string, price: number, title: string, inStock: boolean | null = true) => ({ shop, price, inStock, title, url: 'https://example.com' })
  // A few products with competitor prices, so the demo shows a red card, a fine one and a not-found one.
  const withMkt = (item: PriceItem, online: number, hits: ReturnType<typeof hit>[]): PriceItem => ({ ...item, online, mkt: { at, name: item.name, ours: online, hits, shops: ['Compumarts', 'Elnekhely', 'Elbadr', 'Sigma', 'Quantum', 'Recovery', 'Puzzle', 'Elyamama'] } })
  const cats = demoList(P)
  const cpu = cats[0].items
  cpu[0] = withMkt(cpu[0], 8200, [hit('Elbadr', 7500, 'Intel Core i5-14400F Tray'), hit('Elnekhely', 7850, 'Intel Core i5-14400F Tray Processor'), hit('Quantum', 7950, 'Intel Core i5-14400F (Tray)'), hit('Puzzle', 7699, 'Intel i5-14400F Tray', false)])
  cpu[1] = withMkt(cpu[1], 7000, [hit('Compumarts', 7850, 'Intel Core i5-12400F Box'), hit('Elnekhely', 8000, 'Intel Core i5-12400F Boxed'), hit('Recovery', 6499, 'Intel Core i5-12400F', false)])
  cpu[2] = withMkt(cpu[2], 8500, [])
  // Tags: two graphics cards just added, a power supply back in stock this morning.
  const vga = cats.find((c) => c.id === 'vga')!.items
  vga[1] = { ...vga[1], newAt: Date.now() - 20 * 3600_000 }
  vga[2] = { ...vga[2], newAt: Date.now() - 44 * 3600_000 }
  // One card sold on the website only inside a PC build.
  vga[0] = { ...vga[0], onlyBuild: true }
  const psu = cats.find((c) => c.id === 'psu')!.items
  psu[0] = { ...psu[0], backAt: Date.now() - 5 * 3600_000 }
  return cats
}

function demoList(P: (name: string, inb: number | null, alone: number | null, warranty: number | null, company: string, specs?: Record<string, string>, group?: string) => PriceItem): PriceCategory[] {
  return [
    { id: 'cpu', name: 'CPU', order: 1, items: [P('Intel Core I5-14400F tray', 7800, 8000, 1, 'Intel', { socket: 'LGA1700' }), P('Intel Core I5-12400F Box', 7400, 7400, 1, 'Intel', { socket: 'LGA1700' }), P('Intel Core Ultra 5 225F Box', 8000, 8000, 3, 'Intel', { socket: 'LGA1851' }), P('AMD Ryzen 5 7600X Tray', 8000, 9000, 1, 'AMD', { socket: 'AM5' }), P('AMD Ryzen 7 7800X3D tray', 17500, 18000, 1, 'AMD', { socket: 'AM5' }), P('AMD Ryzen 5 5600 Tray', 4300, 4500, 1, 'AMD', { socket: 'AM4' })] },
    { id: 'mb', name: 'Motherboard', order: 2, items: [P('ASUS PRIME B550M-A', 4900, 4900, 3, 'Asus Prime', { socket: 'AM4', memory: 'DDR4' }), P('Asus Prime B850M-F', 5500, 5700, 3, 'Asus Prime', { socket: 'AM5', memory: 'DDR5' }), P('Asus Prime B850M-K', 5500, 5500, 3, 'Asus Prime', { socket: 'AM5', memory: 'DDR5' }), P('Gigabyte B760M DS3H DDR4', 5200, 5400, 3, 'Gigabyte', { socket: 'LGA1700', memory: 'DDR4' })] },
    { id: 'ram', name: 'RAM', order: 3, items: [P('Lexar DDR4 8GB 3200Mhz CL22', 3000, 3500, 1, 'Lexar', { memory: 'DDR4' }), P('Patriot Viper Steel 16GB 3200Mhz CL16', 7000, 8000, 3, 'Patriot', { memory: 'DDR4' }), P('Twinmos Volt X 16GB 6000Mhz CL36 Black', 14500, 14500, 1, 'Twinmos', { memory: 'DDR5' })] },
    { id: 'vga', name: 'Graphics card', order: 4, items: [P('ASUS Dual RX 7600 8GB OC', 21000, 21000, 3, 'Asus'), P('ASUS Dual RTX 5060 OC Edition 8GB', 29000, 30000, 3, 'Asus'), P('Gigabyte GeForce RTX 5070 GAMING OC 12G', 47500, 49500, 3, 'Gigabyte')] },
    { id: 'ssd', name: 'SSD / HDD', order: 5, items: [P('Hiksemi NVMe 256GB', 2500, 2800, 1, 'HikSemi', { size: '256GB' }), P('HIKSEMI Wave 512GB NVMe M.2 SSD', 3800, 4100, 1, 'HikSemi', { size: '512GB' }), P('WD Blue SN5000 NVMe 1TB Gen4', 7450, 7500, 3, 'Western Digital', { size: '1TB' })] },
    { id: 'case', name: 'Case', order: 6, items: [P('Xigmatek Osiris II 4 Fan ARGB', 3000, 3000, 1, 'Xigmatek'), P('Xigmatek Osiris II 4 Fan ARGB + Valkyrie 750W ATX3.1 80+ Bronze', 4500, 4500, 1, 'Xigmatek'), P('AeroCool P500C ARGB + 600W 80+', 4500, 4500, 1, 'AeroCool')] },
    { id: 'psu', name: 'Power supply', order: 7, items: [P('Xigmatek Valkyrie 750W 80+ Bronze', 2600, 2700, 3, 'Xigmatek'), P('MSI MAG A650BN 650W 80+ Bronze', 2400, 2500, 3, 'MSI')] },
    { id: 'cooler', name: 'Cooler', order: 8, items: [P('Thermalright Assassin X 120 Refined SE ARGB Black', 1250, 1250, 3, 'Thermalright', undefined, 'AIR'), P('Darkflash C400 ARGB, Single Tower, 4 Heat Pipes - Black', 800, 800, 1, 'Darkflash', undefined, 'AIR')] },
    { id: 'monitor', name: 'Monitor', order: 10, items: [P('MSI PRO MP276E18 27″ FHD IPS 180Hz 1ms', 6000, 6000, 2, 'MSI'), P('MSI MAG 276QE27 27" WQHD IPS 275Hz 0.5MS', 11500, 11500, 3, 'MSI')] },
  ]
}

function localPrices(): PriceBackend {
  const load = <T,>(key: string, fallback: () => T): T => {
    try {
      const raw = localStorage.getItem(key)
      return raw ? (JSON.parse(raw) as T) : fallback()
    } catch {
      return fallback()
    }
  }
  let cats = load(DEMO_KEY, demoPrices)
  let log = load<PriceChange[]>(DEMO_LOG_KEY, () => [])
  const listeners = new Set<(c: PriceCategory[]) => void>()
  // The same group order on screen as the cloud list.
  const shown = () => cats.map((c) => ({ ...c, items: byGroup(c.items) }))
  const persist = () => {
    try {
      localStorage.setItem(DEMO_KEY, JSON.stringify(cats))
      localStorage.setItem(DEMO_LOG_KEY, JSON.stringify(log))
    } catch {
      // The demo then lasts until the page is closed.
    }
    listeners.forEach((l) => l(shown()))
  }
  const note = (cat: string, item: PriceItem, act: PriceChange['act'], changes: FieldChange[]) => {
    log = [{ id: `l${Date.now()}${Math.random().toString(36).slice(2, 6)}`, cat, pid: item.id, name: item.name, act, changes, at: Date.now(), by: 'demo-you', byName: 'You' }, ...log].slice(0, 300)
  }
  const apply = (item: PriceItem, patch: ItemPatch): PriceItem => ({ ...item, ...patch, specs: patch.specs ? { ...item.specs, ...patch.specs } : item.specs, at: Date.now(), byName: 'You' })
  const edit = (cat: string, fn: (items: PriceItem[]) => PriceItem[]) => {
    cats = cats.map((c) => (c.id === cat ? { ...c, items: fn(c.items) } : c))
  }
  const catNote = (cat: string, act: PriceChange['act'], name: string, change: FieldChange) => {
    log = [{ id: `l${Date.now()}${Math.random().toString(36).slice(2, 6)}`, cat, pid: '', name, act, changes: [change], at: Date.now(), by: 'demo-you', byName: 'You' }, ...log].slice(0, 300)
  }
  return {
    async addCategory(name, order) {
      const id = newCategoryId()
      const n = cleanCategoryName(name)
      cats = [...cats, { id, name: n, order, items: [] }]
      catNote(id, 'cat.add', n, { f: 'category', from: '', to: n })
      persist()
      return id
    },
    async renameCategory(cat, name) {
      const n = cleanCategoryName(name)
      if (n === cat.name) return
      cats = cats.map((c) => (c.id === cat.id ? { ...c, name: n } : c))
      catNote(cat.id, 'cat.rename', n, { f: 'category', from: cat.name, to: n })
      persist()
    },
    async removeCategory(cat) {
      if (cats.find((c) => c.id === cat.id)?.items.length) throw new Error('not-empty')
      cats = cats.filter((c) => c.id !== cat.id)
      catNote(cat.id, 'cat.remove', cat.name, { f: 'category', from: cat.name, to: '' })
      persist()
    },
    async moveCategory(list, id, to) {
      const plan = categoryMove(list, id, to)
      if (!plan) return
      const next = new Map(plan.orders)
      cats = cats.map((c) => (next.has(c.id) ? { ...c, order: next.get(c.id)! } : c)).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
      catNote(id, 'cat.order', plan.name, plan.change)
      persist()
    },
    watch(onData) {
      listeners.add(onData)
      onData(shown())
      return () => listeners.delete(onData)
    },
    async save(cat, id, patch, before, build) {
      const changes = diff(before, patch)
      if (!changes.length) return
      const full = { ...patch, ...stampsFor(before, patch) }
      if (before) edit(cat, (items) => items.map((i) => (i.id === id ? apply(i, full) : i)))
      else edit(cat, (items) => [...items, apply({ id, name: '', in: null, alone: null, warranty: null, company: '' }, full)])
      note(cat, { ...(before ?? ({ id } as PriceItem)), name: patch.name ?? before?.name ?? '' }, build ? (before ? 'build.edit' : 'build.add') : before ? 'edit' : 'add', changes)
      persist()
    },
    async remove(cat, item) {
      edit(cat, (items) => items.filter((i) => i.id !== item.id))
      note(cat, item, 'remove', [{ f: 'name', from: item.name, to: '' }])
      persist()
    },
    async bulk(cat, list) {
      const byId = new Map(list.map((x) => [x.item.id, x.patch]))
      edit(cat, (items) => items.map((i) => (byId.has(i.id) ? apply(i, byId.get(i.id)!) : i)))
      for (const { item, patch } of list) note(cat, item, 'bulk', diff(item, patch))
      persist()
    },
    async many(list) {
      for (const x of list) {
        if (x.remove) {
          edit(x.cat, (items) => items.filter((i) => i.id !== x.item.id))
          note(x.cat, x.item, 'bulk.remove', [{ f: 'name', from: x.item.name, to: '' }])
        } else if (x.move) {
          const to = x.move
          const next = { ...(movedItem(x.item, x.patch) as Omit<PriceItem, 'id'>), id: to.id }
          edit(to.cat, (items) => [...items, next])
          edit(x.cat, (items) => items.filter((i) => i.id !== x.item.id))
          const moved = { f: 'category', from: to.fromName, to: to.catName }
          note(to.cat, next, 'bulk.edit', [moved, ...diff(x.item, x.patch ?? {})])
          note(x.cat, { ...x.item, name: next.name }, 'bulk.remove', [moved])
        } else if (x.patch) {
          const changes = diff(x.item, x.patch)
          if (!changes.length) continue
          const patch = x.patch
          edit(x.cat, (items) => items.map((i) => (i.id === x.item.id ? apply(i, patch) : i)))
          note(x.cat, x.item, 'bulk.edit', changes)
        }
      }
      persist()
    },
    async mark(cat, id, patch) {
      edit(cat, (items) => items.map((i) => {
        if (i.id !== id) return i
        const next = { ...i }
        if (patch.mktIgnore !== undefined) next.mktIgnore = patch.mktIgnore ?? undefined
        if (patch.mktAsk !== undefined) {
          // The demo has no engine: the check "answers" with what it found before, a moment later.
          next.mktAsk = patch.mktAsk
          setTimeout(() => { edit(cat, (list) => list.map((x) => (x.id === id && x.mkt ? { ...x, mkt: { ...x.mkt, at: Date.now() } } : x))); persist() }, 1500)
        }
        return next
      }))
      persist()
    },
    async askWebPage(cat, id, force, link) {
      // The demo has no engine: the page "is made" a moment later.
      edit(cat, (items) => items.map((i) => (i.id === id ? { ...i, webPage: { state: 'asked', at: Date.now(), byName: 'Demo', force: force || !!link || undefined, link: link || undefined } } : i)))
      persist()
      setTimeout(() => {
        edit(cat, (items) => items.map((i) => (i.id === id ? { ...i, webPage: { state: 'done', at: Date.now(), draft: 1, note: 'Draft page made on the website. Check it and publish it there.' } } : i)))
        persist()
      }, 2500)
    },
    async publishWebPage(cat, id) {
      edit(cat, (items) => items.map((i) => (i.id === id && i.webPage ? { ...i, webPage: { ...i.webPage, state: 'live', vis: 'publish', publish: undefined, note: 'The page is published on the website.' } } : i)))
      persist()
    },
    async history(max, product) {
      return log.filter((l) => !product || (l.cat === product.cat && l.pid === product.pid)).slice(0, max)
    },
    async removedAs(name) {
      return log.filter((l) => l.name === name && (l.act === 'remove' || l.act === 'bulk.remove'))
    },
  }
}

export const prices: PriceBackend = firestore ? firestorePrices(firestore) : localPrices()


// One live listener for the whole app, kept while any screen that shows prices is open.
type PriceState = { loaded: boolean; cats: PriceCategory[]; error: string }
let state: PriceState = { loaded: false, cats: [], error: '' }
const listeners = new Set<() => void>()
let users = 0
let stop: (() => void) | null = null
let stopTimer: ReturnType<typeof setTimeout> | undefined
const set = (patch: Partial<PriceState>) => {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

function hold() {
  users++
  clearTimeout(stopTimer)
  if (!stop) stop = prices.watch((cats) => set({ cats, loaded: true, error: '' }), (error) => set({ error, loaded: true }))
  return () => {
    users--
    // Switching between pages should not start the listener again (that would read every category again).
    if (users === 0) stopTimer = setTimeout(() => { stop?.(); stop = null }, 5 * 60_000)
  }
}

/** The price list once, for work outside a screen: what is loaded already, else after a short wait (empty when it does not come). */
export function pricesOnce(waitMs = 10_000): Promise<PriceCategory[]> {
  if (state.loaded && stop) return Promise.resolve(state.cats)
  return new Promise((resolve) => {
    const release = hold()
    const done = () => { clearTimeout(timer); listeners.delete(check); release(); resolve(state.cats) }
    const check = () => { if (state.loaded) done() }
    const timer = setTimeout(done, waitMs)
    listeners.add(check)
    check()
  })
}

/** The price list, live, while the calling screen is open. */
export function usePrices(): PriceState {
  useEffect(hold, [])
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => state)
}

// Category ids of the first price list (the sheet's tabs): offers keep using those names. Same table as engine-lists.js.
const TAB_OF: Record<string, string> = { mb: 'MB', cpu: 'CPU', vga: 'VGA', ssd: 'SSD', ram: 'RAM', cooler: 'Cooler', fans: 'Case Fans', psu: 'PSU', monitor: 'Monitor', case: 'Case', acc: 'Acc', keyboard: 'Acc', mouse: 'Acc', pad: 'Acc', gamepad: 'Acc', stand: 'Acc', speaker: 'Acc', headset: 'Acc', laptop: 'Laptop', accfan: 'ACC FAN', paste: 'Thermalpaste' }
const cleanName = (s: string) => s.replace(/\s+/g, ' ').trim()

/** A price list product as the offer form's product: the engine's product list entry when there is one, else made the same way. */
/**
 * A bundle sent to Designer: every product in it becomes its own offer item (own photo, name and place on the poster),
 * like a design made by adding the products one by one. The same product twice (qty 2) is one item.
 */
export function bundleProducts(item: Pick<PriceItem, 'parts'>, cats: PriceCategory[], products: Product[]): Product[] {
  const out: Product[] = []
  for (const part of item.parts ?? []) {
    if (!part.name.trim() || part.qty === 0) continue
    const cat = cats.find((c) => c.id === part.cat)
    const own = cat?.items.find((i) => i.id === part.pid)
    const p = cat
      ? productOf(cat, own ?? ({ id: part.pid, name: part.name, in: part.in, alone: part.alone } as PriceItem), products)
      : (products.find((x) => x.name === cleanName(part.name)) ?? { category: '', name: cleanName(part.name), price: part.alone == null ? '' : part.alone.toLocaleString('en-US'), company: '' })
    if (!out.some((x) => x.name === p.name)) out.push(p)
  }
  return out
}

export function productOf(cat: PriceCategory, item: PriceItem, products: Product[]): Product {
  const name = cleanName(item.name)
  const category = TAB_OF[cat.id] || cleanName(cat.tab ?? '') || cleanName(cat.name) || cat.id
  const found = products.find((p) => p.name === name && p.category === category) ?? products.find((p) => p.name === name)
  if (found) return found
  return { category, name, price: item.alone === null || item.alone === undefined ? '' : item.alone.toLocaleString('en-US'), company: cleanName(item.company) }
}
