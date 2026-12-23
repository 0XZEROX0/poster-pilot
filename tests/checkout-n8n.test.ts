import fs from 'fs'
import { describe, expect, it } from 'vitest'
import { cleanFields, toLead } from '../src/data/leads'

// The code nodes of n8n "Static OS - Checkout leads", run here the way n8n runs them, against a small pretend database.
const read = (f: string) => fs.readFileSync(new URL(`../n8n/checkout/${f}`, import.meta.url), 'utf8')
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
type J = Record<string, any>
async function runNode(file: string, input: J[], nodes: Record<string, J[]>): Promise<J[]> {
  const wrap = (list: J[]) => ({ first: () => ({ json: list[0] }), all: () => list.map((json) => ({ json })) })
  return (await new AsyncFunction('$', '$input', read(file))((n: string) => wrap(nodes[n]), wrap(input))).map((x: J) => x.json)
}
const plainOf = (v: J): any => 'stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'booleanValue' in v ? v.booleanValue : 'timestampValue' in v ? Date.parse(v.timestampValue)
  : 'arrayValue' in v ? (v.arrayValue.values ?? []).map(plainOf) : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields).map(([k, x]) => [k, plainOf(x as J)])) : null

function shop() {
  const table = new Map<string, J>()
  const db = new Map<string, { fields: J; updateTime: string }>()
  let n = 0
  let refuse = false
  const lead = (id: string) => { const d = [...db].find(([k]) => k.endsWith(`/${id}`)); return d ? toLead(id, plainOf({ mapValue: { fields: d[1].fields } }), true) : null }
  return {
    db, table, lead,
    refuseNext() { refuse = true },
    remove(id: string) { for (const k of db.keys()) if (k.endsWith(`/${id}`)) db.delete(k) },
    set(id: string, fields: J) { for (const [k, v] of db) if (k.endsWith(`/${id}`)) db.set(k, { fields: { ...v.fields, ...fields }, updateTime: `t${++n}` }) },
    async run(open: J[], ordered: J[] = [], hash = `h${++n}`) {
      const nodes: Record<string, J[]> = { 'What we know': table.size ? [...table.values()] : [{}], 'Read the website list': [{ same: false, hash, open, ordered }] }
      const plan = await runNode('plan.js', [{}], nodes)
      if (!plan.length) return 0
      nodes['What changed'] = plan
      const got = plan[0].docs.map((name: string) => (db.has(name) ? { found: { name, ...db.get(name) } } : { missing: name }))
      const [d] = await runNode('decide.js', got, nodes)
      nodes['Decide leads'] = [d]
      const status = d.writes.map((w: J) => {
        const old = db.get(w.update.name)
        if (refuse || (w.currentDocument.exists === false ? old : old?.updateTime !== w.currentDocument.updateTime)) return { code: 9 }
        db.set(w.update.name, { fields: { ...old?.fields, ...w.update.fields }, updateTime: `t${++n}` })
        return {}
      })
      refuse = false
      for (const r of await runNode('remember.js', [d.save ? { status } : d], nodes)) table.set(r.rowId, r)
      return d.writes.length as number
    },
  }
}
const row = (id: number, over: J = {}) => ({ id: String(id), last_seen: '2026-12-22 22:30:00', name: 'Omar Ali', email: 'o@x.com', phone: '01001234567', phone_key: '1001234567', address: 'Alexandria', method: '', items: 'MSI RTX 5060 × 1\nCorsair CX650 × 2', total: '24500.0000', followed_up: '0', ...over })

describe('Checkout leads workflow', () => {
  it('adds a new lead once', async () => {
    const s = shop()
    expect(await s.run([row(7)])).toBe(1)
    const l = s.lead('C7')!
    expect(l).toMatchObject({ name: 'Omar Ali', phone: '01001234567', platform: 'website', product: 'MSI RTX 5060 + 1 more', status: 'new', closed: false, date: '2026-12-23', createdByName: 'Website checkout' })
    expect(l.checkout).toEqual({ email: 'o@x.com', address: 'Alexandria', cart: 'MSI RTX 5060 × 1\nCorsair CX650 × 2', total: 24500, delivery: '', orderId: 0 })
    expect(l.steps.map((x) => x.kind)).toEqual(['added'])
    expect(await s.run([row(7)])).toBe(0)
  })
  it('stops at once when the website says nothing changed', async () => {
    expect(await runNode('plan.js', [{}], { 'What we know': [{}], 'Read the website list': [{ same: true, hash: 'h' }] })).toEqual([])
    await expect(runNode('plan.js', [{}], { 'What we know': [{}], 'Read the website list': [{ code: 'x' }] })).rejects.toThrow()
  })
  it('keeps one lead per customer who comes back, on the same or another visit', async () => {
    const s = shop()
    await s.run([row(7)])
    await s.run([row(7, { last_seen: '2026-12-23 09:00:00', method: 'Store pickup' })])
    await s.run([row(7, { last_seen: '2026-12-23 09:00:00' }), row(9, { last_seen: '2026-12-23 11:00:00', items: 'AMD Ryzen 5 7600 × 1' })])
    expect(s.db.size).toBe(1)
    const l = s.lead('C7')!
    expect(l.steps.map((x) => x.kind)).toEqual(['added', 'note', 'note'])
    expect(l.product).toBe('AMD Ryzen 5 7600')
  })
  it('two visits of one customer in the first import make one lead', async () => {
    const s = shop()
    await s.run([row(1), row(2, { last_seen: '2026-12-22 23:30:00' })])
    expect(s.db.size).toBe(1)
    expect(s.lead('C1')!.steps).toHaveLength(2)
  })
  it('marks the lead bought when the customer orders, and starts a new one for a later visit', async () => {
    const s = shop()
    await s.run([row(7)])
    await s.run([], [{ id: '7', order_id: '15001' }])
    expect(s.lead('C7')).toMatchObject({ status: 'won', closed: true, checkout: { orderId: 15001 } })
    expect(await s.run([], [{ id: '7', order_id: '15001' }])).toBe(0)
    await s.run([row(12, { last_seen: '2026-12-25 10:00:00' })], [{ id: '7', order_id: '15001' }])
    expect(s.lead('C12')).toMatchObject({ status: 'new' })
    expect(s.lead('C7')!.status).toBe('won')
  })
  it('someone who ordered before we saw them never becomes a lead', async () => {
    const s = shop()
    expect(await s.run([], [{ id: '3', order_id: '15000' }])).toBe(0)
    expect(s.db.size).toBe(0)
  })
  it('opens a given-up lead again, and leaves a deleted one deleted', async () => {
    const s = shop()
    await s.run([row(7), row(8, { phone: '01222222222', phone_key: '1222222222', email: 'b@x.com' })])
    s.set('C7', { status: { stringValue: 'lost' }, closed: { booleanValue: true } })
    s.remove('C8')
    await s.run([row(7, { last_seen: '2026-12-24 10:00:00' }), row(8, { phone: '01222222222', phone_key: '1222222222', email: 'b@x.com', last_seen: '2026-12-24 10:00:00' })])
    expect(s.lead('C7')).toMatchObject({ status: 'new', closed: false })
    expect(s.lead('C8')).toBeNull()
  })
  it('tries again when someone changed the lead at that moment', async () => {
    const s = shop()
    s.refuseNext()
    await s.run([row(7)])
    expect(s.db.size).toBe(0)
    expect(s.table.size).toBe(0)
    await s.run([row(7)])
    expect(s.lead('C7')).not.toBeNull()
  })
  it('keeps every field inside what the database rules accept', async () => {
    const s = shop()
    await s.run([row(7, { name: 'x'.repeat(200), phone: '0'.repeat(50), items: `${'y'.repeat(400)} × 1\nz × 1`, followed_up: '1' })])
    const l = s.lead('C7')!
    expect(cleanFields(l)).toMatchObject({ name: l.name, phone: l.phone, product: l.product })
    expect(l.product.endsWith(' + 1 more')).toBe(true)
    expect(l.status).toBe('talking')
  })
})
