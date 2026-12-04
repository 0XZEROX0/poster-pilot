import { describe, expect, it } from 'vitest'
import { cleanTask, newestFirst, toTask, unreadCount } from '../src/data/tasks'

describe('notifications', () => {
  const T = (id: string, at: number, read: boolean, done = false) => toTask(id, { app: 'designs', ref: 'p1', title: 'X', note: '', to: 'a', from: 'b', at, read, done })
  it('counts only unread open ones', () => {
    expect(unreadCount([T('1', 1, false), T('2', 2, true), T('3', 3, false, true)])).toBe(1)
  })
  it('lists newest first', () => {
    expect(newestFirst([T('1', 1, false), T('2', 5, false), T('3', 3, false)]).map((x) => x.id)).toEqual(['2', '3', '1'])
  })
  it('reads an unknown app as a design and trims what is sent', () => {
    expect(toTask('x', { app: 'weird' }).app).toBe('designs')
    const c = cleanTask({ app: 'designs', ref: 'p', title: '  t  ', note: 'n'.repeat(1200), to: 'u', toName: ' A ' })
    expect([c.title, c.note.length, c.toName]).toEqual(['t', 1000, 'A'])
  })
})
