import { getAuth } from 'firebase/auth'
import { deleteField, doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc, type Firestore } from 'firebase/firestore'
import { firestore } from './firebase'
import { nudgeEngine } from './nudge'
import { myNameFor } from './profiles'

// The competitor shops both price checks compare with (offers, and every product of the price list).
// Kept in catalog/shops:
//   { shops: { [id]: CompetitorShop without id }, at, byName }
// Changed in Prices > Competitor shops by people who may edit prices (the database refuses everyone else).
// The engine (n8n) reads the list on every run. With no document yet, it uses the 8 first shops below.
// `test` is written only by the engine: after a shop is added or "Test" is pressed (testAsk), it finds out how the
// shop's website can be read and looks three of our products up there.

export type ShopTest = {
  at: number
  /** Whether the website answered the searches. */
  ok: boolean
  /** How it is read: builtin, shopify, wooapi, opencart, woo, html, sitemap, blocked or none. */
  kind: string
  found: number
  tried: number
  note: string
  hits: { name: string; price: number; url: string; title: string }[]
}
export type CompetitorShop = {
  id: string
  name: string
  url: string
  /** Off = kept in the list but not asked. */
  on: boolean
  /** Order in the list. */
  n: number
  /** One of the 8 first shops, which have their own reader. */
  builtin?: string
  testAsk?: number
  test?: ShopTest
  at?: number
  byName?: string
}

export const DEFAULT_SHOPS: CompetitorShop[] = [
  ['compumarts', 'Compumarts', 'https://www.compumarts.com'],
  ['elnekhely', 'Elnekhely', 'https://www.elnekhelytechnology.com'],
  ['elbadr', 'Elbadr', 'https://elbadrgroupeg.store'],
  ['sigma', 'Sigma', 'https://sigma-computer.com'],
  ['quantum', 'Quantum', 'https://quantumtechnologyeg.com'],
  ['recovery', 'Recovery', 'https://recoverytrading.org'],
  ['puzzle', 'Puzzle', 'https://www.puzzle-technology.com'],
  ['elyamama', 'Elyamama', 'https://elyamamastore.com'],
].map(([id, name, url], n) => ({ id, name, url, on: true, n, builtin: id }))

/** How the engine reads a shop, in words. */
export const KIND_TEXT: Record<string, string> = {
  builtin: 'Own reader',
  shopify: 'Shopify search',
  wooapi: 'WooCommerce Store API',
  opencart: 'OpenCart search',
  woo: 'WooCommerce search page',
  html: 'Search page',
  sitemap: 'Sitemap and product pages',
  blocked: 'Blocked by a bot check',
  none: 'Could not read',
}

/**
 * A website address typed by a person, made tidy: https:// added, spaces dropped. A search link keeps its {q}.
 * Empty when it is not a public web address (the engine refuses those too).
 */
export function cleanUrl(raw: string): string {
  let s = raw.trim().replace(/\s+/g, '')
  if (!s) return ''
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`
  const m = s.match(/^(https?):\/\/([^/?#]+)(.*)$/i)
  if (!m) return ''
  const host = m[2].toLowerCase()
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) || /(^|\.)(localhost|local|internal|lan|home|ts\.net)$/.test(host)) return ''
  const rest = /\{q\}/i.test(m[3]) ? m[3] : m[3].replace(/[?#].*$/, '').replace(/\/+$/, '')
  return `${m[1].toLowerCase()}://${host}${rest}`
}

/** The shop's home page, for the link in the list (a search link opens the shop itself). */
export const homeOf = (url: string) => url.match(/^https?:\/\/[^/?#]+/i)?.[0] ?? url

/** A name the engine can use as a key: compumarts, 2b, el-badr… */
export const shopId = (name: string, taken: string[]) => {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'shop'
  let id = base
  for (let i = 2; taken.includes(id); i++) id = `${base}-${i}`
  return id
}

export type ShopState = 'off' | 'testing' | 'untested' | 'works' | 'empty' | 'blocked' | 'failed'
/** What the list shows next to a shop. */
export function shopState(s: CompetitorShop): ShopState {
  if (!s.on) return 'off'
  if ((s.testAsk ?? 0) > (s.test?.at ?? 0)) return 'testing'
  if (!s.test) return s.builtin ? 'works' : 'untested'
  if (s.test.kind === 'blocked') return 'blocked'
  if (!s.test.ok) return 'failed'
  return s.test.found ? 'works' : 'empty'
}

const millis = (v: unknown) => (typeof v === 'number' ? v : (v as { toMillis?: () => number } | null)?.toMillis?.() ?? 0)
const testFrom = (v: unknown): ShopTest | undefined => {
  const t = v as Record<string, unknown> | null
  if (!t || typeof t !== 'object') return undefined
  return {
    at: millis(t.at),
    ok: t.ok === true,
    kind: String(t.kind ?? ''),
    found: Number(t.found) || 0,
    tried: Number(t.tried) || 0,
    note: String(t.note ?? ''),
    hits: Array.isArray(t.hits) ? t.hits.map((h: Record<string, unknown>) => ({ name: String(h.name ?? ''), price: Number(h.price) || 0, url: String(h.url ?? ''), title: String(h.title ?? '') })) : [],
  }
}
/** The list as read from the database, in order. No document yet = the 8 first shops. */
export function shopsFrom(data: Record<string, unknown> | undefined): CompetitorShop[] {
  const raw = data?.shops as Record<string, Record<string, unknown>> | undefined
  if (!raw || typeof raw !== 'object') return DEFAULT_SHOPS
  return Object.entries(raw)
    .filter(([, v]) => v && typeof v === 'object')
    .map(([id, v]) => ({
      id,
      name: String(v.name ?? id),
      url: String(v.url ?? ''),
      on: v.on !== false,
      n: typeof v.n === 'number' ? v.n : 99,
      builtin: v.builtin ? String(v.builtin) : undefined,
      testAsk: typeof v.testAsk === 'number' ? v.testAsk : undefined,
      test: testFrom(v.test),
      at: millis(v.at) || undefined,
      byName: v.byName ? String(v.byName) : undefined,
    }))
    .sort((a, b) => a.n - b.n || a.name.localeCompare(b.name))
}

/** What a person can change on a shop. A changed address is a new website, so it loses the first shops' own reader. */
export type ShopPatch = { name?: string; url?: string; on?: boolean }

export interface ShopsBackend {
  watch(onData: (shops: CompetitorShop[]) => void, onError: (message: string) => void): () => void
  add(name: string, url: string, list: CompetitorShop[]): Promise<void>
  change(shop: CompetitorShop, patch: ShopPatch, list: CompetitorShop[]): Promise<void>
  remove(shop: CompetitorShop, list: CompetitorShop[]): Promise<void>
  /** Asks the engine to find out again how the shop is read and look a few products up there. */
  test(shop: CompetitorShop, list: CompetitorShop[]): Promise<void>
}

const plain = (s: CompetitorShop) => {
  const out: Record<string, unknown> = { name: s.name, url: s.url, on: s.on, n: s.n }
  if (s.builtin) out.builtin = s.builtin
  if (s.testAsk) out.testAsk = s.testAsk
  if (s.at) out.at = s.at
  if (s.byName) out.byName = s.byName
  return out
}

function firestoreShops(db: Firestore): ShopsBackend {
  const ref = doc(db, 'catalog', 'shops')
  const me = () => myNameFor(getAuth(db.app).currentUser)
  // The first change writes the whole list (the 8 first shops were only in the code until then).
  const write = async (list: CompetitorShop[], fields: Record<string, unknown>) => {
    const snap = await getDoc(ref)
    if (!snap.exists()) {
      const shops = Object.fromEntries(list.map((s) => [s.id, plain(s)]))
      await setDoc(ref, { shops, at: serverTimestamp(), byName: me() })
    }
    await updateDoc(ref, { ...fields, at: serverTimestamp(), byName: me() })
    // The engine starts the shop test (and the price list check) at once.
    nudgeEngine(getAuth(db.app), ['pricecheck', 'market'])
  }
  return {
    watch(onData, onError) {
      return onSnapshot(ref, (snap) => onData(shopsFrom(snap.data())), (e) => onError(e.message))
    },
    async add(name, url, list) {
      const id = shopId(name, list.map((s) => s.id))
      const n = list.reduce((m, s) => Math.max(m, s.n), -1) + 1
      await write(list, { [`shops.${id}`]: { name, url, on: true, n, testAsk: Date.now(), at: Date.now(), byName: me() } })
    },
    async change(shop, patch, list) {
      const f: Record<string, unknown> = {}
      if (patch.name !== undefined) f[`shops.${shop.id}.name`] = patch.name
      if (patch.on !== undefined) f[`shops.${shop.id}.on`] = patch.on
      if (patch.url !== undefined && patch.url !== shop.url) {
        f[`shops.${shop.id}.url`] = patch.url
        f[`shops.${shop.id}.builtin`] = deleteField()
        f[`shops.${shop.id}.test`] = deleteField()
        f[`shops.${shop.id}.testAsk`] = Date.now()
      }
      f[`shops.${shop.id}.at`] = Date.now()
      f[`shops.${shop.id}.byName`] = me()
      await write(list, f)
    },
    async remove(shop, list) {
      await write(list.filter((s) => s.id !== shop.id), { [`shops.${shop.id}`]: deleteField() })
    },
    async test(shop, list) {
      await write(list, { [`shops.${shop.id}.testAsk`]: Date.now() })
    },
  }
}

/** The demo (no database): the list lives in this page, and a test "answers" a moment later. */
function localShops(): ShopsBackend {
  let list = DEFAULT_SHOPS
  const subs = new Set<(s: CompetitorShop[]) => void>()
  const set = (next: CompetitorShop[]) => { list = next.slice().sort((a, b) => a.n - b.n); subs.forEach((f) => f(list)) }
  const answer = (id: string) => setTimeout(() => set(list.map((s) => (s.id === id ? { ...s, test: { at: Date.now(), ok: true, kind: 'shopify', found: 2, tried: 3, note: '', hits: [] } } : s))), 1500)
  return {
    watch(onData) { subs.add(onData); onData(list); return () => { subs.delete(onData) } },
    async add(name, url) {
      const id = shopId(name, list.map((s) => s.id))
      set([...list, { id, name, url, on: true, n: list.length, testAsk: Date.now() }])
      answer(id)
    },
    async change(shop, patch) {
      const moved = patch.url !== undefined && patch.url !== shop.url
      set(list.map((s) => (s.id === shop.id ? { ...s, ...patch, ...(moved ? { builtin: undefined, test: undefined, testAsk: Date.now() } : {}) } : s)))
      if (moved) answer(shop.id)
    },
    async remove(shop) { set(list.filter((s) => s.id !== shop.id)) },
    async test(shop) { set(list.map((s) => (s.id === shop.id ? { ...s, testAsk: Date.now() } : s))); answer(shop.id) },
  }
}

export const competitorShops: ShopsBackend = firestore ? firestoreShops(firestore) : localShops()
