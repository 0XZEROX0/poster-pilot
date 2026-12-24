import { parseMoney, prices, type FieldChange, type PriceChange, type PriceItem } from './prices'

// The history of one price list product (perm 'prices.history'): when it was added, every edit, every price change and
// who made it. Built from priceLog (and costLog for roles that may see cost); nothing new is stored.
//
// Moving a product to another category gives it a new id: it is added there and taken out of the old category. The
// two are joined again here, so its history does not start over with the move.

export type ItemRef = { cat: string; pid: string; name: string }
/** A history line. 'move': the product went to another category. */
export type HistoryLine = Omit<PriceChange, 'act'> & { act: PriceChange['act'] | 'move' }

export type HistoryKind = 'price' | 'stock' | 'website' | 'cost' | 'details'
export const HISTORY_KINDS: HistoryKind[] = ['price', 'stock', 'website', 'cost', 'details']
export const PRICE_FIELDS = ['in', 'alone', 'online', 'onlineSale'] as const
export type PriceField = (typeof PRICE_FIELDS)[number]
/** Shown only with 'See website prices'. */
export const WEB_PRICE_FIELDS = ['online', 'onlineSale']
const isPrice = (f: string) => (PRICE_FIELDS as readonly string[]).includes(f)

export const kindOf = (f: string): HistoryKind =>
  isPrice(f) ? 'price' : f === 'cost' ? 'cost' : f === 'out' || f === 'soon' ? 'stock' : f === 'web' || f === 'webNo' || f === 'onlyBuild' ? 'website' : 'details'

export const isAdd = (l: Pick<HistoryLine, 'act'>) => l.act === 'add' || l.act === 'build.add'
export const isRemove = (l: Pick<HistoryLine, 'act'>) => l.act === 'remove' || l.act === 'bulk.remove'

/** The two halves of a move are written one after the other. */
const MOVE_MS = 2 * 60_000
/** A product moved more often than this shows its last moves only. */
const MAX_MOVES = 10

/** The line that took the product out of its old category, when `first` (its oldest line) put it in a new one. */
export function movedFrom(first: HistoryLine, removed: PriceChange[]): PriceChange | undefined {
  return removed
    .filter((r) => isRemove(r) && !(r.cat === first.cat && r.pid === first.pid) && r.cat !== first.cat && Math.abs(r.at - first.at) <= MOVE_MS)
    .sort((a, b) => Math.abs(a.at - first.at) - Math.abs(b.at - first.at))[0]
}

/** Joins the lines after a move (newest first, ending with the line that added it) to the ones before it. */
export function joinMove(after: HistoryLine[], before: HistoryLine[], removed: PriceChange, catName: (id: string) => string): HistoryLine[] {
  const old = before.filter((l) => l.id !== removed.id)
  const first = after[after.length - 1]
  let line = first
  if (isAdd(first)) {
    // The line lists every field of the product. Only the move and the prices changed together with it are news.
    const last = (f: string) => old.flatMap((l) => l.changes).find((c) => c.f === f)?.to
    const news: FieldChange[] = first.changes.filter((c) => isPrice(c.f)).flatMap((c) => {
      const was = last(c.f)
      return was === undefined || was === c.to ? [] : [{ f: c.f, from: was, to: c.to }]
    })
    line = { ...first, act: 'move', changes: [{ f: 'category', from: catName(removed.cat), to: catName(first.cat) }, ...news] }
  }
  return [...after.slice(0, -1), line, ...old]
}

/**
 * Every line of one product, newest first, also from before it was moved between categories.
 * `costsOf` reads its cost lines, for roles that may see cost (absent for everyone else).
 */
export async function loadItemHistory(ref: ItemRef, costsOf: ((one: { cat: string; pid: string }) => Promise<PriceChange[]>) | undefined, catName: (id: string) => string): Promise<HistoryLine[]> {
  const read = async (one: { cat: string; pid: string }): Promise<HistoryLine[]> => prices.history(Infinity, one)
  const costOf = (one: { cat: string; pid: string }) => costsOf?.(one) ?? Promise.resolve([])
  let [lines, money] = await Promise.all([read(ref), costOf(ref)])
  const seen = new Set([`${ref.cat}/${ref.pid}`])
  for (let i = 0; i < MAX_MOVES; i++) {
    const first = lines[lines.length - 1]
    if (!first || !(isAdd(first) || first.changes.some((c) => c.f === 'category'))) break
    const removed = movedFrom(first, await prices.removedAs(first.name))
    if (!removed || seen.has(`${removed.cat}/${removed.pid}`)) break
    seen.add(`${removed.cat}/${removed.pid}`)
    const old = { cat: removed.cat, pid: removed.pid }
    const [before, more] = await Promise.all([read(old), costOf(old)])
    lines = joinMove(lines, before, removed, catName)
    money = [...money, ...more]
  }
  return [...lines, ...money].sort((a, b) => b.at - a.at)
}

/** The lines without the changes this person may not see. A line with nothing left goes. */
export function visible(lines: HistoryLine[], webPrices: boolean): HistoryLine[] {
  if (webPrices) return lines
  return lines.flatMap((l) => {
    const changes = l.changes.filter((c) => !WEB_PRICE_FIELDS.includes(c.f))
    return changes.length || isAdd(l) || isRemove(l) ? [{ ...l, changes }] : []
  })
}

/** Only the changes of the chosen kinds (all when none is chosen). Added and Deleted always stay: they frame the story. */
export function onlyKinds(lines: HistoryLine[], kinds: string[]): HistoryLine[] {
  if (!kinds.length) return lines
  return lines.flatMap((l) => {
    if (isAdd(l) || isRemove(l)) return [l]
    const changes = l.changes.filter((c) => kinds.includes(kindOf(c.f)))
    return changes.length ? [{ ...l, changes }] : []
  })
}

export type PriceTrail = { f: PriceField; first: number | null; now: number | null; times: number }
export type HistorySummary = {
  /** The line that added it. Absent for products that were in the list before the history started. */
  added?: HistoryLine
  /** The newest change after it was added. */
  edited?: HistoryLine
  edits: number
  /** The newest price change, and how many times a price changed. */
  priced?: HistoryLine
  priceEdits: number
  /** Each price that is set or was once set: the first one known and the one now. */
  trails: PriceTrail[]
}

const amount = (s: string) => parseMoney(s) ?? null

/** The short answer on top: when it was added, last edited, and how its prices went. `item` is absent once it is deleted. */
export function summaryOf(lines: HistoryLine[], item: Pick<PriceItem, PriceField> | undefined): HistorySummary {
  const added = [...lines].reverse().find(isAdd)
  const edits = lines.filter((l) => !isAdd(l) && !isRemove(l))
  const priceEdits = edits.filter((l) => l.changes.some((c) => isPrice(c.f)))
  const trails = PRICE_FIELDS.flatMap((f): PriceTrail[] => {
    const all = lines.flatMap((l) => l.changes.filter((c) => c.f === f).map((c) => ({ c, add: isAdd(l) })))
    const oldest = all[all.length - 1]
    const now = item ? item[f] ?? null : oldest ? amount(all[0].c.to) : null
    // The first price ever known: a price that was set later starts where it was first set.
    const first = !oldest ? now : (oldest.add ? null : amount(oldest.c.from)) ?? amount(oldest.c.to)
    return first === null && now === null ? [] : [{ f, first, now, times: all.filter((x) => !x.add).length }]
  })
  return { added, edited: edits[0], edits: edits.length, priced: priceEdits[0], priceEdits: priceEdits.length, trails }
}

/** How much a price went up or down in one change; null when it was set for the first time or emptied. */
export function stepOf(c: FieldChange): number | null {
  const a = amount(c.from), b = amount(c.to)
  return !isPrice(c.f) || a === null || b === null ? null : b - a
}
