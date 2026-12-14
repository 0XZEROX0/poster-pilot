import { describe, expect, it } from 'vitest'
import { canGoTogether, driveIdOf, inAlbum, needsCancel, photosOf, plannerLists, togetherCaption } from '../src/data/together'
import type { Post } from '../src/data/types'

// "Post together": several approved designs as one Facebook album and one Instagram carousel.

const ID = (c: string) => c.repeat(33)
const post = (over: Partial<Post> = {}): Post => ({
  id: 'p', order: 0, items: [{ category: 'Keyboards', name: 'PD98 Jungle', manualPhoto: '', nextPhoto: false }], company: '', priceBefore: '2000', priceAfter: '1600',
  style: '', details: '', posterUrl: `https://drive.google.com/file/d/${ID('A')}/view`, photoStatus: 'OK', feedback: 'Done', postDate: '', postTime: '',
  scheduledFor: '', caption: '', captionStyle: '', fbStatus: '', igStatus: '', fbPostId: '', createdAt: 0, offer: 'Approved', ...over,
})

describe('post together', () => {
  it('reads the Drive id from every poster link form', () => {
    expect(driveIdOf(`https://drive.google.com/file/d/${ID('A')}/view?usp=drivesdk`)).toBe(ID('A'))
    expect(driveIdOf(`https://drive.google.com/uc?export=view&id=${ID('B')}`)).toBe(ID('B'))
    expect(driveIdOf(`https://lh3.googleusercontent.com/d/${ID('C')}=w900`)).toBe(ID('C'))
    expect(driveIdOf('https://example.com/x.jpg')).toBe('')
  })

  it('takes approved designs that are not out yet', () => {
    expect(canGoTogether(post())).toBe(true)
    expect(photosOf(post())).toEqual([{ id: ID('A'), type: 'image' }])
    // Scheduled on Facebook: it can go, after it is taken off the schedule.
    const scheduled = post({ postDate: '2026-12-05', postTime: '18:00', fbStatus: 'Scheduled', fbPostId: '1_2', scheduledFor: '2026-12-05 18:00' })
    expect(canGoTogether(scheduled)).toBe(true)
    expect(needsCancel(scheduled)).toBe(true)
    expect(needsCancel(post())).toBe(false)
    // Not approved, already published, or a post together itself.
    expect(canGoTogether(post({ feedback: '' }))).toBe(false)
    expect(canGoTogether(post({ fbStatus: 'Published', scheduledFor: '2026-12-01 18:00' }))).toBe(false)
    expect(canGoTogether(post({ kind: 'image', media: [{ id: ID('D'), type: 'image' }], albumOf: ['a', 'b'] }))).toBe(false)
    // A photo post brings its photos; a video post cannot go in an album.
    expect(photosOf(post({ kind: 'image', media: [{ id: ID('D'), type: 'image' }, { id: ID('E'), type: 'image' }] }))).toHaveLength(2)
    expect(canGoTogether(post({ kind: 'video', media: [{ id: ID('F'), type: 'video' }] }))).toBe(false)
  })

  it('hides a design only while its post together exists', () => {
    const together = post({ id: 'T', kind: 'image', albumOf: ['a', 'b'] })
    const a = post({ id: 'a', album: 'T' })
    expect(inAlbum(a, [together, a])).toBe(true)
    // The post together was deleted: the design is back.
    expect(inAlbum(a, [a])).toBe(false)
    expect(inAlbum(post(), [together])).toBe(false)
  })

  it('writes one caption: each design, then the shared lines once', () => {
    const footer = 'Static - Mall 10th floor\nwww.static-eg.com'
    const a = post({ caption: `🔵 PD98 Jungle Panda\n🟠 1,600 EGP\n${footer}` })
    const b = post({ caption: `🔵 PD98 Hurricane Panda\n🟠 1,700 EGP\n${footer}` })
    expect(togetherCaption([a, b], [])).toBe(`🔵 PD98 Jungle Panda\n🟠 1,600 EGP\n\n🔵 PD98 Hurricane Panda\n🟠 1,700 EGP\n\n${footer}`)
    // The same caption twice is written once.
    expect(togetherCaption([a, a], [])).toBe(a.caption)
    // A design with no caption yet gets one from the template.
    const c = post({ caption: '' })
    // Same price: the names one under the other, then the price and the shop's lines once.
    expect(togetherCaption([a, c], [{ name: 'Default', text: `🔵 {name}\n🟠 {price} EGP\n${footer}` }])).toBe(`🔵 PD98 Jungle Panda\n🔵 PD98 Jungle\n🟠 1,600 EGP\n${footer}`)
  })
})

describe('planner lists (dashboard Ready to schedule / Scheduled)', () => {
  it('leaves out designs that went out inside a post together album', () => {
    const album = post({ id: 'alb', kind: 'image', albumOf: ['a', 'b'], postDate: '2026-12-05', postTime: '18:00', fbStatus: 'Published', igStatus: 'Published' })
    const a = post({ id: 'a', album: 'alb', fbStatus: 'Waiting for Post date and Post time' })
    const b = post({ id: 'b', album: 'alb', fbStatus: 'Waiting for Post date and Post time' })
    const free = post({ id: 'c', fbStatus: 'Waiting for Post date and Post time' })
    const timed = post({ id: 'd', postDate: '2026-12-20', postTime: '18:00', fbStatus: 'Scheduled' })
    const review = post({ id: 'e', feedback: '' })
    const lists = plannerLists([album, a, b, free, timed, review])
    expect(lists.waiting.map((p) => p.id)).toEqual(['c'])
    expect(lists.coming.map((p) => p.id)).toEqual(['d'])
    // The album post gone: its designs wait for a time again.
    expect(plannerLists([a, b]).waiting.map((p) => p.id)).toEqual(['a', 'b'])
  })
})
