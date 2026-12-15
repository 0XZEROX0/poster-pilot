import { describe, expect, it } from 'vitest'
import { webPageOf, webPageBusy, wantsWebPage, draftEditUrl, WEB_PAGE_STUCK_MS } from '../src/data/prices'

describe('website pages for new products', () => {
  it('reads a saved page state and drops junk', () => {
    expect(webPageOf({ state: 'done', draft: 812, note: 'ok', at: 5 })).toMatchObject({ state: 'done', draft: 812, note: 'ok', at: 5 })
    expect(webPageOf({ state: 'weird' })).toBeUndefined()
    expect(webPageOf(null)).toBeUndefined()
    expect(webPageOf({ state: 'maybe', near: 'AOC 24G4X', force: 'yes' })).toEqual(expect.objectContaining({ state: 'maybe', near: 'AOC 24G4X', force: undefined }))
  })
  it('is busy only while asked or working and not stuck', () => {
    const now = 10 * WEB_PAGE_STUCK_MS
    expect(webPageBusy({ state: 'asked', at: now - 1000 }, now)).toBe(true)
    expect(webPageBusy({ state: 'working', at: now - WEB_PAGE_STUCK_MS - 1 }, now)).toBe(false)
    expect(webPageBusy({ state: 'failed', at: now }, now)).toBe(false)
    expect(webPageBusy(undefined, now)).toBe(false)
  })
  it('asks for a page only for plain, unlinked products with a name', () => {
    expect(wantsWebPage({ name: 'AOC 24G4XE' })).toBe(true)
    expect(wantsWebPage({ name: ' ' })).toBe(false)
    expect(wantsWebPage({ name: 'Gaming PC', kind: 'build' })).toBe(false)
    expect(wantsWebPage({ name: 'AOC', web: { id: 1, name: 'AOC', ok: true } as never })).toBe(false)
  })
  it('keeps the product page link a person gave', () => {
    expect(webPageOf({ state: 'asked', force: true, link: 'https://shop.example/p/1' })).toMatchObject({ state: 'asked', force: true, link: 'https://shop.example/p/1' })
    expect(webPageOf({ state: 'nospecs', link: '' })?.link).toBeUndefined()
  })
  it('links to the draft editor', () => {
    expect(draftEditUrl(812)).toBe('https://static-eg.com/wp-admin/post.php?post=812&action=edit')
  })
})

describe('webPageOf: website status and publish ask', () => {
  it('reads vis, publish and publishBy', () => {
    expect(webPageOf({ state: 'done', draft: 5, vis: 'private', publish: true, publishBy: 'Sara' })).toMatchObject({ state: 'done', draft: 5, vis: 'private', publish: true, publishBy: 'Sara' })
    expect(webPageOf({ state: 'live', publish: 'yes' })?.publish).toBeUndefined()
  })
})
