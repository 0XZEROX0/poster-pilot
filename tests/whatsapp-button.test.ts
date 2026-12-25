import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import { mayHaveButton, waitsInApp } from '../src/data/logic'
import { asRole } from '../src/data/team'

// "WhatsApp button" on Facebook posts: the n8n code nodes, run here the way n8n runs them.
type J = Record<string, any>
const read = (f: string) => readFileSync(new URL(`../n8n/${f}`, import.meta.url), 'utf8')
const NOW = Date.UTC(2026, 11, 25, 12, 0)

/** The few parts of n8n's DateTime (luxon) these nodes use. The clock stands at 2026-12-25 12:00. */
class DateTime {
  constructor(readonly ms: number, readonly isValid = true) {}
  static now() { return new DateTime(NOW) }
  static fromFormat(s: string, f: string) {
    const m = f === 'yyyy-MM-dd HH:mm' || f === 'yyyy-MM-dd H:mm' ? s.match(/^(\d{4})-(\d\d)-(\d\d) (\d{1,2}):(\d\d)$/) : null
    return m ? new DateTime(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])) : new DateTime(NaN, false)
  }
  setZone() { return this }
  plus(o: J) { return new DateTime(this.ms + ((o.days ?? 0) * 1440 + (o.hours ?? 0) * 60 + (o.minutes ?? 0)) * 60000 + (o.seconds ?? 0) * 1000) }
  minus(o: J) { return new DateTime(2 * this.ms - this.plus(o).ms) }
  toMillis() { return this.ms }
  toISO() { return new Date(this.ms).toISOString() }
  toFormat(f: string) { const s = this.toISO(); return f === 'HH:mm' ? s.slice(11, 16) : f === 'yyyy-MM-dd' ? s.slice(0, 10) : `${s.slice(0, 10)} ${s.slice(11, 16)}` }
  valueOf() { return this.ms }
}
const list = (rows: J[]) => ({ first: () => ({ json: rows[0] }), all: () => rows.map((json) => ({ json })), isExecuted: rows.length > 0 })
const run = (code: string, input: J[], nodes: Record<string, J[]> = {}, runIndex = 0): J[] =>
  new Function('$input', '$', 'DateTime', '$runIndex', code)(list(input), (n: string) => list(nodes[n] ?? []), DateTime, runIndex).map((x: J) => x.json)

const row = (over: J = {}): J => ({
  row_number: 'p1', Feedback: 'Done', 'Image link': 'https://drive.google.com/file/d/IMG1/view', 'Photo status': 'OK', 'Item 1': 'Keyboard', 'Price after': '3,399',
  Caption: 'my own words', 'Post date': '2026-12-27', 'Post time': '17:00', 'WhatsApp button': 'yes', ...over,
})
const queue = (over: J = {}) => run(read('attime/plan-queue.js'), [row(over)])

describe('poster with a WhatsApp button (Plan Queue)', () => {
  it('waits in the app however far away it is', () => {
    expect(queue()).toEqual([{ row_number: 'p1', local: true, waitUntil: '', status: 'Waiting to post at 2026-12-27 17:00 from the app' }])
    expect(waitsInApp({ fbStatus: queue()[0].status, igStatus: '' })).toBe(true)
    expect(queue({ 'FB status': 'Waiting to post at 2026-12-27 17:00 from the app' })).toEqual([])
    expect(queue({ 'FB status': 'Waiting to post at 2026-12-26 17:00 from the app' })).toHaveLength(1)
  })
  it('gets its timer in the last 30 minutes, then goes out at its minute with the button', () => {
    const far = { 'Post date': '2026-12-25', 'FB status': 'Waiting to post at 2026-12-25 12:20 from the app' }
    expect(queue({ ...far, 'Post time': '12:20' })[0]).toMatchObject({ local: true, status: 'Waiting to post at 12:20 from the app', waitUntil: '2026-12-25T12:20:00.000Z' })
    expect(queue({ ...far, 'Post time': '12:00' })[0]).toMatchObject({ postNow: true, waButton: true })
    expect(queue({ ...far, 'Post time': '10:30' })[0]).toMatchObject({ postNow: true })
    expect(queue({ ...far, 'Post time': '09:30' })).toEqual([])
  })
  it('is looked at again 25 minutes before its time, as the queue alone runs only once an hour', () => {
    const timers = (rows: J[]) => run(read('whatsapp/timers.js'), rows)
    expect(timers(queue())).toEqual([{ at: '2026-12-27T16:35:00.000Z', target: 'posters', id: 'p1' }])
    expect(timers(queue({ 'Post date': '2026-12-25', 'Post time': '12:20' }))).toEqual([{ at: '2026-12-25T12:20:00.000Z', target: 'posters', id: 'p1' }])
    expect(timers([{ row_number: 'p2', local: true, status: 'something else' }])).toEqual([])
  })
  it('is on Facebook\'s schedule as before without the button', () => {
    const out = queue({ 'WhatsApp button': '' })[0]
    expect(out).toMatchObject({ waButton: false, slotLocal: '2026-12-27 17:00' })
    expect(out.postNow).toBeUndefined()
  })
})

describe('the button ticked on a scheduled poster (Find Changed Posts)', () => {
  const changed = (over: J) => {
    const r = row({ 'FB post id': '1_2', 'FB status': 'Scheduled', 'Scheduled for': '2026-12-27 17:00', 'Scheduled price': '|3399', 'Scheduled image': 'IMG1', ...over })
    return run(read('attime/find-changed-posts.js'), [{}], { 'Read Posts Sheet (Changes)': [r] })
  }
  it('takes it off Facebook\'s schedule, and leaves the others alone', () => {
    expect(changed({})).toEqual([expect.objectContaining({ cancel: true, why: 'WhatsApp button turned on' })])
    expect(changed({ 'WhatsApp button': '' })).toEqual([])
    expect(changed({ 'FB status': 'Published' })).toEqual([])
  })
})

describe('photo post with a WhatsApp button (custom/plan.js)', () => {
  const lib = read('direct/lib.js').replace(/\nif \(typeof module[^\n]*\n?$/, '\n')
  const enc = (v: any): J => typeof v === 'string' ? { stringValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } }
  const photo = (n: number) => ({ id: String(n).repeat(33), type: 'image' })
  const plan = (over: J = {}) => run(lib + read('custom/plan.js'), [{ document: { name: 'x/posts/c1', fields: enc({ kind: 'image', places: 'fb+ig', caption: 'Hi', feedback: 'Done', postDate: '2026-12-27', postTime: '17:00', media: [photo(1)], waButton: 'yes', ...over }).mapValue.fields } }])
  it('waits in the app until its time', () => {
    expect(plan()[0]).toMatchObject({ action: 'note', patch: { fbStatus: 'Waiting to post at 2026-12-27 17:00 from the app' } })
    expect(plan()[0].wait).toBeUndefined()
    expect(plan({ fbStatus: 'Waiting to post at 2026-12-27 17:00 from the app' })).toEqual([])
    expect(plan({ postDate: '2026-12-25', postTime: '12:00' })[0]).toMatchObject({ action: 'fb', now: true, waButton: true })
  })
  it('has no button with several photos, and is scheduled as before', () => {
    expect(plan({ media: [photo(1), photo(2)] })[0]).toMatchObject({ action: 'fb', now: false, waButton: false })
  })
  it('saves what Facebook did with the button', () => {
    const save = (p: J, a: J) => run(read('whatsapp/custom-write.js'), [{ writes: [{ update: { name: 'd/posts/c1', fields: { ex: enc({ key: '' }) } } }] }], { 'Result (fb)': [{ step: 'fb', p: { name: 'd/posts/c1', ...p }, a }] })[0].writes[0].update.fields.ex
    expect(save({ waButton: true }, { id: '1_2', waSent: 'yes' })).toEqual(enc({ key: '', waSent: 'yes' }))
    expect(save({ waButton: true }, { id: '1_2' })).toEqual(enc({ key: '', waSent: 'refused' }))
    expect(save({ waButton: false }, { id: '1_2' })).toEqual(enc({ key: '' }))
  })
})

describe('making the button post (n8n/whatsapp)', () => {
  const found = (made: J, seen: J, n = 0) => run(read('whatsapp/found.js'), [seen], { 'Make button post': [made] }, n)[0].next
  it('looks again until Facebook has made the post, then gives up', () => {
    expect(found({ id: '9' }, { id: '9' })).toBe('wait')
    expect(found({ id: '9' }, { effective_object_story_id: '1_2' }, 3)).toBe('publish')
    expect(found({ id: '9' }, { id: '9' }, 8)).toBe('normal')
    expect(found({ error: { message: 'no' } }, { error: 'x' })).toBe('normal')
  })
  const answer = (nodes: Record<string, J[]>) => run(read('whatsapp/result.js'), [{}], nodes)[0]
  const made = [{ next: 'publish', id: '1_2' }]
  it('never lets a second post go out unless nothing is public', () => {
    expect(answer({ 'Post made?': [{ next: 'normal' }], 'Make button post': [{ error: { message: '400 - "{\\"error\\":{\\"message\\":\\"Not allowed\\"}}"' } }] })).toEqual({ fallback: true, reason: 'Not allowed' })
    expect(answer({ 'Photo link': [{ error: 'gone' }] })).toEqual({ fallback: true, reason: 'gone' })
    expect(answer({ 'Post made?': made, 'Publish post': [{ success: true }], 'Is it out?': [{ error: 'timeout' }] })).toEqual({ id: '1_2', waSent: 'yes' })
    expect(answer({ 'Post made?': made, 'Publish post': [{ error: 'timeout' }], 'Is it out?': [{ is_published: true }] })).toEqual({ id: '1_2', waSent: 'yes' })
    expect(answer({ 'Post made?': made, 'Publish post': [{ error: 'refused' }], 'Is it out?': [{ is_published: false }], 'Delete hidden post': [{ success: true }] })).toEqual({ fallback: true, reason: 'refused' })
    const unsure = answer({ 'Post made?': made, 'Publish post': [{ error: 'timeout' }], 'Is it out?': [{ error: 'timeout' }], 'Delete hidden post': [{ error: 'timeout' }] })
    expect(unsure.fallback).toBeUndefined()
    expect(unsure.error).toContain('Look at the Page')
  })
})

describe('the two steps in the Posts store', () => {
  it('reads the box and leaves other rows as they are', () => {
    const db = [{ document: { name: 'd/posts/a', fields: { waButton: { stringValue: 'yes' } } } }, { document: { name: 'd/posts/b', fields: {} } }]
    expect(run(read('whatsapp/store-read.js'), [{ row_number: 'a', x: 1 }, { row_number: 'b' }, { Template: 't' }], { 'Ask database': db }))
      .toEqual([{ row_number: 'a', x: 1, 'WhatsApp button': 'yes' }, { row_number: 'b', 'WhatsApp button': '' }, { Template: 't' }])
  })
  it('saves what Facebook did, next to the other notes, and touches nothing else', () => {
    const w = (fields: J, fieldPaths: string[]) => ({ update: { name: 'd/posts/a', fields }, updateMask: { fieldPaths } })
    const log = { update: { name: 'd/log/z', fields: {} } }
    const save = (echo: J, write: J) => run(read('whatsapp/store-write.js'), [{ _op: 'write', _writes: [write, log], _echo: [{ ...echo, row_number: 'a' }] }])[0]._writes
    const ex = { mapValue: { fields: { fbPhotoId: { stringValue: '5' } } } }
    expect(save({ 'WhatsApp sent': 'yes' }, w({ ex }, ['ex']))[0]).toEqual(w({ ex: { mapValue: { fields: { fbPhotoId: { stringValue: '5' }, waSent: { stringValue: 'yes' } } } } }, ['ex']))
    expect(save({ 'WhatsApp sent': 'refused' }, w({}, ['zone']))[0].updateMask.fieldPaths).toEqual(['zone', 'ex.waSent'])
    expect(save({}, w({ ex }, ['ex']))).toEqual([w({ ex }, ['ex']), log])
    expect(save({ 'WhatsApp sent': '' }, w({}, ['zone']))).toEqual([w({}, ['zone']), log])
  })
})

describe('who can use it', () => {
  it('is for posters and posts with one photo', () => {
    const p = { id: 'x', type: 'image' as const }
    expect(mayHaveButton({})).toBe(true)
    expect(mayHaveButton({ kind: 'image', media: [p] })).toBe(true)
    expect(mayHaveButton({ kind: 'image', media: [p, p] })).toBe(false)
    expect(mayHaveButton({ kind: 'text' })).toBe(false)
    expect(mayHaveButton({ kind: 'image', albumOf: ['a', 'b'] })).toBe(false)
  })
  it('goes to roles saved before it that schedule, not to new ones', () => {
    expect(asRole('r', { perms: ['schedule'], v: 38 })!.perms).toContain('schedule.whatsapp')
    expect(asRole('r', { perms: ['fix'], v: 38 })!.perms).not.toContain('schedule.whatsapp')
    expect(asRole('r', { perms: ['schedule'], v: 39 })!.perms).not.toContain('schedule.whatsapp')
  })
})
