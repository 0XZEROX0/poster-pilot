import { describe, expect, it } from 'vitest'
import { cleanTask, isLate, isNews, itemsTitle, newestFirst, penNews, statusOf, toTask, unreadCount } from '../src/data/tasks'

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
  it('says where a task stands', () => {
    const x = (over: Record<string, unknown>) => toTask('t', { app: 'hub', ref: '', title: 'Count RAM', to: 'a', from: 'b', ...over })
    expect([x({}), x({ read: true }), x({ read: true, doing: true }), x({ read: true, doing: true, done: true })].map(statusOf)).toEqual(['new', 'seen', 'doing', 'done'])
    expect(x({}).app).toBe('hub')
  })
  it('is late only when open and its day has passed', () => {
    const x = (due: string, done = false) => toTask('t', { app: 'hub', due, done })
    expect([isLate(x('2026-12-03'), '2026-12-04'), isLate(x('2026-12-04'), '2026-12-04'), isLate(x('2026-12-03', true), '2026-12-04'), isLate(x(''), '2026-12-04')]).toEqual([true, false, false, false])
    expect(toTask('t', { due: 'soon' }).due).toBe('')
  })
  it('keeps a due day only when it is a day', () => {
    const base = { app: 'hub' as const, ref: '', title: 'x', note: '', to: 'u', toName: 'U' }
    expect(cleanTask({ ...base, due: '2026-12-10' }).due).toBe('2026-12-10')
    expect(cleanTask({ ...base, due: 'tomorrow' }).due).toBe('')
    expect(cleanTask(base).due).toBe('')
  })
  it('carries what to do and the products only for a task from Prices', () => {
    const items = [{ c: 'vga', p: 'd1', n: 'RTX 5060' }, { c: 'vga', p: 'd2', n: 'RTX 5070' }]
    const c = cleanTask({ app: 'prices', ref: 'vga/d1', title: itemsTitle(items), note: '', to: 'u', toName: 'U', ask: 'design', items })
    expect([c.ask, c.items?.length, c.title]).toEqual(['design', 2, 'RTX 5060 +1'])
    expect('ask' in cleanTask({ app: 'hub', ref: '', title: 'x', note: '', to: 'u', toName: 'U', ask: 'design', items })).toBe(false)
    expect(toTask('t', { app: 'prices', ask: 'dance', items: [{ c: 'a', p: 'b', n: 'c' }, null] })).toMatchObject({ ask: '', items: [{ c: 'a', p: 'b', n: 'c' }] })
  })
  it('tells a person about a penalty or a warning, and keeps it out of the task lists', () => {
    const n = cleanTask(penNews({ amount: 0.5, unit: 'days', date: '2026-12-03', reason: ' Came late ', auto: false }, 'u1', '2026-12', 'Mona'))
    expect(n).toMatchObject({ app: 'hr', ref: 'u1_2026-12', title: 'Penalty', note: 'Came late', to: 'u1', toName: 'Mona', due: '', pen: { amount: 0.5, unit: 'days', warn: false, date: '2026-12-03', auto: false } })
    expect('ask' in n).toBe(false)
    expect(penNews({ amount: 0, unit: 'days', warn: true, date: '2026-12-03', reason: '' }, 'u1', '2026-12', 'M').title).toBe('Warning')
    const back = toTask('t', { ...n, pen: { amount: 1, unit: 'weeks', warn: 'yes', date: 'x' } })
    expect([back.pen, isNews(back)]).toEqual([{ amount: 1, unit: 'EGP', warn: false, date: '', auto: false }, true])
    expect(cleanTask({ app: 'hub', ref: '', title: 'x', note: '', to: 'u', toName: 'U', pen: n.pen }).pen).toBeUndefined()
    expect(toTask('t', { app: 'hub' }).pen).toBeNull()
  })
})
