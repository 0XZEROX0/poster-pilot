import { describe, expect, it } from 'vitest'
import { answerPatch, askBody, toAsk } from '../src/data/asks'
import type { Build } from '../src/data/builder'

const build: Build = {
  customer: ' Karim ', sales: 'Ahmed', extra: 200, buildDiscount: false,
  lines: [
    { id: 'a', slot: 'gpu', name: 'RTX 4060', qty: 2, warranty: null, alone: 15000, in: 14000 },
    { id: 'b', slot: 'ram', name: '', qty: 1, warranty: null, alone: null, in: null },
  ],
}

describe('better price requests', () => {
  it('sends the quote as it is, with the discount given from Live quotes in the total', () => {
    const b = askBody(build, 300, { note: '  cheaper at Sigma ', want: 29000.4 })
    expect(b.customer).toBe('Karim')
    expect(b.lines).toEqual([{ n: 'RTX 4060', q: 2, p: 30000 }])
    expect(b.subtotal).toBe(30000)
    expect(b.total).toBe(29500)
    expect(b.want).toBe(29000)
    expect(b.note).toBe('cheaper at Sigma')
  })
  it('answers with a discount or no better price', () => {
    expect(answerPatch(500, ' ok ', { uid: 'u', name: 'Boss' }, 1)).toMatchObject({ open: false, answer: 'given', amount: 500, reply: 'ok', answeredBy: 'u' })
    expect(answerPatch(0, '', { uid: 'u', name: 'Boss' }, 1)).toMatchObject({ answer: 'no', amount: 0 })
  })
  it('reads stored requests safely', () => {
    const a = toAsk('x', { by: 'u', lines: [{ n: 'A', q: 0, p: -5 }, null], total: 10, answer: 'weird', open: true })
    expect(a.lines).toEqual([{ n: 'A', q: 1, p: 0 }])
    expect(a.answer).toBe('')
    expect(a.open).toBe(true)
    expect(a.seen).toBe(false)
  })
})
