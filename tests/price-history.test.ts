import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { joinMove, loadItemHistory, movedFrom, onlyKinds, summaryOf, visible, type HistoryLine } from '../src/data/priceHistory'
import { prices, type FieldChange, type PriceChange } from '../src/data/prices'
import { asRole, BUILT_IN, PERM_GROUPS } from '../src/data/team'

const T = Date.UTC(2026, 11, 1)
const line = (id: string, act: PriceChange['act'], changes: FieldChange[], day: number, over: Partial<PriceChange> = {}): PriceChange => ({ id, cat: 'cpu', pid: 'p1', name: 'i5', act, changes, at: T + day * 86400_000, by: 'u', byName: 'Noor', ...over })
const ch = (f: string, from: string, to: string) => ({ f, from, to })
const names = (id: string) => ({ cpu: 'CPU', old: 'Old' })[id] ?? id

const LINES: HistoryLine[] = [
  line('4', 'edit', [ch('out', 'In stock', 'Out of stock')], 4),
  line('3', 'edit', [ch('online', '', '5,900')], 3),
  line('2', 'edit', [ch('alone', '5,000', '5,400'), ch('company', 'Intl', 'Intel')], 2),
  line('1', 'add', [ch('name', '', 'i5'), ch('alone', '', '5,000')], 1),
]

describe('Item history', () => {
  it('says when it was added, last edited and how the prices went', () => {
    const s = summaryOf(LINES, { in: null, alone: 5400, online: 5900 })
    expect([s.added?.id, s.edited?.id, s.edits, s.priced?.id, s.priceEdits]).toEqual(['1', '4', 3, '3', 2])
    expect(s.trails).toEqual([{ f: 'alone', first: 5000, now: 5400, times: 1 }, { f: 'online', first: 5900, now: 5900, times: 1 }])
  })
  it('works for products from before the history, and deleted ones', () => {
    const s = summaryOf([line('9', 'remove', [ch('name', 'i5', '')], 9), LINES[2]], undefined)
    expect(s.added).toBeUndefined()
    expect(s.edits).toBe(1)
    expect(s.trails).toEqual([{ f: 'alone', first: 5000, now: 5400, times: 1 }])
  })
  it('hides website prices from roles that may not see them', () => {
    expect(visible(LINES, false).map((l) => l.id)).toEqual(['4', '2', '1'])
    expect(visible(LINES, true)).toHaveLength(4)
  })
  it('filters by kind and keeps when it was added', () => {
    const l = onlyKinds(LINES, ['price'])
    expect(l.map((x) => x.id)).toEqual(['3', '2', '1'])
    expect(l[1].changes.map((c) => c.f)).toEqual(['alone'])
    expect(onlyKinds(LINES, [])).toBe(LINES)
  })
  it('joins the history from before a move to another category', () => {
    const at = T + 5 * 86400_000
    const added = line('6', 'add', [ch('name', '', 'i5'), ch('in', '', '5,000'), ch('alone', '', '5,600')], 5, { pid: 'p2', cat: 'cpu' })
    const out = line('5', 'remove', [ch('name', 'i5', '')], 0, { cat: 'old', at: at + 900 })
    const other = line('x', 'remove', [], 0, { cat: 'old', at: at + 3600_000 })
    expect(movedFrom(added, [other, out])).toBe(out)
    expect(movedFrom(added, [other])).toBeUndefined()
    const all = joinMove([added], [out, ...LINES], out, names)
    expect(all.map((l) => l.id)).toEqual(['6', '4', '3', '2', '1'])
    expect(all[0].act).toBe('move')
    expect(all[0].changes).toEqual([ch('category', 'Old', 'CPU'), ch('alone', '5,400', '5,600')])
  })
  it('follows a real move in the price list', async () => {
    const item = { id: 'h1', name: 'History test', in: 100, alone: 120, warranty: 1, company: 'X' }
    const { id: _id, ...fields } = item
    void _id
    await prices.save('cpu', 'h1', fields, null)
    await prices.save('cpu', 'h1', { alone: 150 }, item)
    await prices.many([{ cat: 'cpu', item: { ...item, alone: 150 }, move: { cat: 'mb', catName: 'Motherboard', fromName: 'CPU', id: 'h2' } }])
    const all = await loadItemHistory({ cat: 'mb', pid: 'h2', name: 'History test' }, undefined, names)
    expect(all.map((l) => l.act).sort()).toEqual(['add', 'bulk.edit', 'edit'])
    expect(summaryOf(all, { in: 100, alone: 150 }).trails.find((x) => x.f === 'alone')).toMatchObject({ first: 120, now: 150 })
  })
})

describe("'See item history'", () => {
  it('is a tick box in the Shop group, in the rules, and goes to roles that could see it before', () => {
    expect(PERM_GROUPS.find((g) => g.id === 'prices')?.perms).toContain('prices.history')
    expect(BUILT_IN.find((r) => r.id === 'member')?.perms).toContain('prices.history')
    expect(readFileSync('firestore.rules', 'utf8').match(/'prices\.history'/g)).toHaveLength(2)
    expect(asRole('r', { perms: ['prices.edit'], v: 35 })!.perms).toContain('prices.history')
    expect(asRole('r', { perms: ['orders'], v: 35 })!.perms).not.toContain('prices.history')
    expect(asRole('r', { perms: ['prices.edit'], v: 36 })!.perms).not.toContain('prices.history')
  })
})
