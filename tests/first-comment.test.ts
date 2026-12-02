import { describe, expect, it } from 'vitest'
import { describe as describeChange } from '../src/data/history'
import { commentDueFor, commentLinkOk, commentPatch, commentStateOf } from '../src/data/logic'
import type { Post } from '../src/data/types'

describe('Website link in the first comment', () => {
  it('takes only full web links', () => {
    expect(commentLinkOk('https://static-eg.com/product/ryzen-5-7600x/')).toBe(true)
    expect(commentLinkOk('http://static-eg.com')).toBe(true)
    expect(commentLinkOk('static-eg.com/product/x')).toBe(false)
    expect(commentLinkOk('https://static-eg.com/a b')).toBe(false)
    expect(commentLinkOk('')).toBe(false)
  })
  it('asks the engine when the link is set or changed', () => {
    expect(commentPatch({}, 'https://static-eg.com/p', false)).toEqual({ firstComment: 'https://static-eg.com/p', commentIg: false, commentState: 'asked', commentDue: 0 })
    expect(commentPatch({ firstComment: 'https://a.com', commentState: 'done', commentId: '1' }, 'https://a.com', true)).toEqual({ firstComment: 'https://a.com', commentIg: true, commentState: 'asked', commentDue: 0 })
    expect(commentPatch({ firstComment: 'https://a.com', commentState: 'done' }, ' https://a.com ', false)).toEqual({})
  })
  it('removes a posted comment, and just forgets one that never went out', () => {
    expect(commentPatch({ firstComment: 'https://a.com', commentId: '1_2_3', commentState: 'done' }, '', false).commentState).toBe('remove')
    expect(commentPatch({ firstComment: 'https://a.com', commentState: 'waiting' }, '', false).commentState).toBe('')
  })
  it('looks again when a post with a waiting comment gets a new time', () => {
    expect(commentDueFor({ commentState: 'waiting' }, { postDate: '2026-12-05' })).toBe(0)
    expect(commentDueFor({ commentState: 'waiting' }, { postNow: 'yes' })).toBe(0)
    expect(commentDueFor({ commentState: 'done' }, { postTime: '18:00' })).toBeUndefined()
    expect(commentDueFor({ commentState: 'waiting' }, { caption: 'x' })).toBeUndefined()
  })
  it('says where it stands and logs the change', () => {
    expect(commentStateOf({ commentState: 'waiting' })?.text).toBe('Goes out after the post is published')
    expect(commentStateOf({})).toBeNull()
    const before = { id: 'p', items: [], firstComment: 'https://a.com' } as unknown as Post
    expect(describeChange(before, { firstComment: 'https://b.com', commentState: 'asked', commentDue: 0 })?.act).toBe('comment.set')
    expect(describeChange(before, { firstComment: '', commentState: 'remove', commentDue: 0 })?.act).toBe('comment.remove')
  })
})
