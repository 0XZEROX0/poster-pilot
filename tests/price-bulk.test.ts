import { describe, expect, it } from 'vitest'
import { productOf } from '../src/data/prices'
import type { PriceCategory, PriceItem } from '../src/data/prices'

const item: PriceItem = { id: 'p1', name: ' Asus  TUF B650 ', in: 9000, alone: 9500, warranty: 3, company: 'Asus TUF' }
const cat = (over: Partial<PriceCategory> = {}): PriceCategory => ({ id: 'mb', name: 'Motherboards', order: 1, items: [item], ...over })

describe('send to Designer', () => {
  it('uses the product list entry when there is one', () => {
    const products = [{ category: 'MB', name: 'Asus TUF B650', price: '9,400', company: 'Asus' }]
    expect(productOf(cat(), item, products)).toBe(products[0])
  })
  it('makes the entry like the engine does when the list has not caught up', () => {
    expect(productOf(cat(), item, [])).toEqual({ category: 'MB', name: 'Asus TUF B650', price: '9,500', company: 'Asus TUF' })
    expect(productOf(cat({ id: 'c9', name: 'Gaming chairs', tab: 'Chairs' }), item, []).category).toBe('Chairs')
    expect(productOf(cat({ id: 'c9', name: 'Gaming chairs' }), { ...item, alone: null }, []).price).toBe('')
  })
})
