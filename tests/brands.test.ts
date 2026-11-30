import { describe, expect, it } from 'vitest'
import { brandIndex, brandsOf } from '../src/data/logic'

const products = [
  { category: 'Motherboard', name: 'ASUS PRIME B850M-A', price: '9000', company: 'Asus' },
  { category: 'Graphics card', name: 'MSI RTX 5060 Ventus', price: '18000', company: 'MSI' },
  { category: 'Case', name: 'Samurai X1 Case', price: '1500', company: 'samurai' },
  { category: 'Case', name: 'Samurai X2 Case', price: '1700', company: 'Samurai' },
  { category: 'Cooler', name: 'Hyper 212', price: '900', company: 'Cooler Master' },
]
const item = (category: string, name: string) => ({ category, name }) as never

describe('brands from the price list', () => {
  const idx = brandIndex(products)
  it('uses the product company, one spelling per brand', () => {
    expect(brandsOf({ items: [item('Case', 'Samurai X1 Case')] }, idx)).toEqual(['Samurai'])
    expect(brandsOf({ items: [item('Motherboard', 'asus prime b850m-a')] }, idx)).toEqual(['Asus'])
  })
  it('finds a known brand in a name that is not in the list', () => {
    expect(brandsOf({ items: [item('Graphics card', 'MSI RTX 5070 Gaming')] }, idx)).toEqual(['MSI'])
    expect(brandsOf({ items: [item('Cooler', 'Cooler Master ML240')] }, idx)).toEqual(['Cooler Master'])
  })
  it('gives every brand of a bundle, and Other when none fits', () => {
    expect(brandsOf({ items: [item('Case', 'Samurai X2 Case'), item('Mouse', 'Unknown thing')] }, idx)).toEqual(['Samurai', 'Other'])
  })
})

describe('product lines fold into their brand', () => {
  const idx = brandIndex([
    { category: 'MB', name: 'ASUS PRIME B550M-A', price: '1', company: 'Asus Prime' },
    { category: 'MB', name: 'ASUS TUF B650', price: '1', company: 'Asus Tuf' },
    { category: 'Case', name: 'Lian Li O11', price: '1', company: 'Lian Li' },
  ])
  it('Asus Prime and Asus Tuf are Asus; Lian Li stays whole', () => {
    expect(brandsOf({ items: [item('MB', 'ASUS PRIME B550M-A')] }, idx)).toEqual(['Asus'])
    expect(brandsOf({ items: [item('MB', 'ASUS TUF B650')] }, idx)).toEqual(['Asus'])
    expect(brandsOf({ items: [item('VGA', 'ASUS Dual RTX 5060')] }, idx)).toEqual(['Asus'])
    expect(brandsOf({ items: [item('Case', 'Lian Li O11')] }, idx)).toEqual(['Lian Li'])
  })
})
