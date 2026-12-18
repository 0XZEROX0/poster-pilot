import { describe, expect, it } from 'vitest'
import { hasProduct, productKey, productsIn, toOrder } from '../src/data/orders'
import { sumsByProduct } from '../src/data/orderStats'

const mk = (id: string, status: string, items: { name: string; qty: number; total: number }[], more: Record<string, unknown> = {}) =>
  toOrder(id, { status, closed: status === 'completed' || status === 'cancelled', webStatus: status, steps: [], webTotal: items.reduce((n, x) => n + x.total, 0), items, ...more })

describe('product filters', () => {
  const a = mk('A', 'completed', [{ name: 'MSI  Monitor 27', qty: 1, total: 6000 }, { name: 'Mouse', qty: 2, total: 1000 }])
  const b = mk('B', 'completed', [{ name: 'msi monitor 27', qty: 1, total: 6000 }])
  const c = mk('C', 'new', [{ name: 'Mouse', qty: 1, total: 500 }])

  it('counts a product once per order, whatever the spacing or capitals', () => {
    expect(productKey(' MSI  Monitor 27 ')).toBe('msi monitor 27')
    expect(productsIn([a, b, c]).map((p) => [p.value, p.count])).toEqual([['mouse', 2], ['msi monitor 27', 2]])
    expect(hasProduct(b, 'msi monitor 27')).toBe(true)
    expect(hasProduct(c, 'msi monitor 27')).toBe(false)
    expect(hasProduct(c, '')).toBe(true)
  })

  it('shares each sale over its products and adds the pieces sold', () => {
    const rows = Object.fromEntries(sumsByProduct([a, b, c], null))
    expect(rows['MSI Monitor 27'].orders).toBe(2)
    expect(rows['MSI Monitor 27'].units).toBe(2)
    expect(rows['MSI Monitor 27'].sales).toBeCloseTo(12000)
    expect(rows['Mouse'].orders).toBe(2)
    expect(rows['Mouse'].completed).toBe(1)
    expect(rows['Mouse'].open).toBe(1)
    expect(rows['Mouse'].units).toBe(2)
    expect(rows['Mouse'].sales).toBeCloseTo(1000)
  })
})
