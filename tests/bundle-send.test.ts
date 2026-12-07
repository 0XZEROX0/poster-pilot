import { describe, expect, it } from 'vitest'
import { bundleProducts, type PriceCategory, type PriceItem } from '../src/data/prices'

const item = (id: string, name: string, alone: number): PriceItem => ({ id, name, in: alone, alone, warranty: 1, company: '' })
const part = (cat: string, pid: string, name: string, qty = 1) => ({ slot: 'extra', cat, pid, name, qty, in: 100, alone: 100, warranty: 1 })
const cats = [
  { id: 'mice', name: 'Mice', items: [item('m1', 'Logitech G102', 900)] },
  { id: 'keyboards', name: 'Keyboards', items: [item('k1', 'Redragon K552', 1500)] },
] as unknown as PriceCategory[]

describe('bundleProducts', () => {
  it('makes one item per product of the bundle, in order, each with its own name', () => {
    const got = bundleProducts({ parts: [part('keyboards', 'k1', 'Redragon K552'), part('mice', 'm1', 'Logitech G102', 2), part('gone', 'x', 'Old pad')] }, cats, [])
    expect(got.map((p) => p.name)).toEqual(['Redragon K552', 'Logitech G102', 'Old pad'])
    expect(got[0].category).toBeTruthy()
  })
  it('keeps the same product once and skips empty lines', () => {
    const got = bundleProducts({ parts: [part('mice', 'm1', 'Logitech G102'), part('mice', 'm1', 'Logitech G102'), part('mice', 'z', ' ')] }, cats, [])
    expect(got).toHaveLength(1)
  })
})
