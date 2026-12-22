import { describe, expect, it } from 'vitest'
import { changesPoster, followPost, same } from '../src/data/postEdits'
import type { Post } from '../src/data/types'

const post = {
  id: 'a', caption: 'old', priceBefore: '100', photoStatus: 'OK',
  items: [{ category: 'CPU', name: 'Ryzen 5 5500', manualPhoto: '', nextPhoto: false }],
  build: { hero: 'case', parts: [{ slot: 'cpu', name: 'Ryzen 5 5500', qty: 1 }] },
} as unknown as Post
// The same post as the database may send it again: keys in another order.
const again = {
  ...post, items: [{ nextPhoto: false, name: 'Ryzen 5 5500', manualPhoto: '', category: 'CPU' }],
  build: { parts: [{ qty: 1, name: 'Ryzen 5 5500', slot: 'cpu' }], hero: 'case' },
} as unknown as Post

describe('same', () => {
  it('ignores key order and undefined, not values or list order', () => {
    expect(same(post.items, again.items)).toBe(true)
    expect(same(post.build, again.build)).toBe(true)
    expect(same({ a: 1, b: undefined }, { a: 1 })).toBe(true)
    expect(same([1, 2], [2, 1])).toBe(false)
    expect(same([], [undefined])).toBe(false)
    expect(same({ a: '' }, { a: null })).toBe(false)
  })
})

describe('a caption edit while the post changes underneath', () => {
  it('keeps the typed caption, takes everything else from the post', () => {
    const live = { ...again, priceBefore: '120', items: [{ ...again.items[0], nextPhoto: true }] } as Post
    const d = followPost({ ...post, caption: 'mine' }, post, live)
    expect(d.caption).toBe('mine')
    expect(d.priceBefore).toBe('120')
    expect(d.items).toBe(live.items)
    expect(d.build).toBe(live.build)
  })
  it('keeps a product change the person made', () => {
    const items = [{ ...post.items[0], name: 'Ryzen 7 9800X3D' }]
    expect(followPost({ ...post, items }, post, again).items).toBe(items)
  })
})

it('only the fields on the poster make it again', () => {
  expect(changesPoster({ caption: 'x', captionStyle: 'y', postTime: '10:00', firstComment: '' })).toBe(false)
  for (const p of [{ priceAfter: '1' }, { items: [] }, { style: 'x' }]) expect(changesPoster(p)).toBe(true)
})
