import { beforeEach, describe, expect, it } from 'vitest'
import { forgetKept, readKept, writeKept } from '../src/data/kept'

describe('kept filters', () => {
  beforeEach(() => forgetKept())

  it('gives back what was kept', () => {
    writeKept('prices.stock', 'out')
    writeKept('prices.hidden', true)
    expect(readKept('prices.stock', '')).toBe('out')
    expect(readKept('prices.hidden', false)).toBe(true)
  })

  it('starts from the default when nothing or the wrong kind was kept', () => {
    expect(readKept('prices.search', '')).toBe('')
    writeKept('orders.sort', 5)
    expect(readKept('orders.sort', 'newest')).toBe('newest')
  })

  it('throws out a value the page no longer knows', () => {
    writeKept('orders.filter', 'gone')
    expect(readKept('orders.filter', 'all', (v) => ['all', 'open'].includes(v as string))).toBe('all')
  })

  it('forgets everything on sign out', () => {
    writeKept('offers.search', 'rtx')
    forgetKept()
    expect(readKept('offers.search', '')).toBe('')
  })
})
