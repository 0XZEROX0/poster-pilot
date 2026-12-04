import { describe, expect, it } from 'vitest'
import { chatIdOf, isUnread, MAX_MSGS, otherOf, toChat, unreadChats, withMsg } from '../src/data/chats'

describe('messages', () => {
  it('gives a pair of people one chat, whoever writes first', () => {
    expect(chatIdOf('b', 'a')).toBe('a_b')
    expect(chatIdOf('a', 'b')).toBe('a_b')
  })
  it('is unread when the other one wrote after this person last looked', () => {
    const c = toChat('a_b', { users: ['a', 'b'], lastFrom: 'b', lastAt: 100, seen: { a: 50 } })
    expect(isUnread(c, 'a')).toBe(true)
    expect(isUnread(c, 'b')).toBe(false)
    expect(isUnread({ ...c, seen: { a: 150 } }, 'a')).toBe(false)
    expect(unreadChats([c, { ...c, lastFrom: 'a' }], 'a')).toBe(1)
    expect(otherOf(c, 'a')).toBe('b')
  })
  it('keeps only the newest messages', () => {
    const many = Array.from({ length: MAX_MSGS }, (_, i) => ({ f: 'a', t: String(i), at: i }))
    const next = withMsg(many, { f: 'b', t: 'new', at: 999 })
    expect(next.length).toBe(MAX_MSGS)
    expect(next[0].t).toBe('1')
    expect(next[next.length - 1].t).toBe('new')
  })
})
