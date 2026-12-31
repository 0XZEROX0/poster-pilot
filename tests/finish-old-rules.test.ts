// "Finish offer" jumped back (2026-12-31): the live database rules were older than the app and refused `offerWeb`, and
// with it the whole change. The finish is now saved without that note instead.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ oldRules: false, code: 'permission-denied', tries: 0, saved: [] as Record<string, unknown>[] }))
vi.mock('firebase/auth', () => ({ getAuth: () => ({ currentUser: null }) }))
vi.mock('firebase/firestore', () => ({
  collection: () => ({}), doc: () => ({}), serverTimestamp: () => 0, deleteField: () => null,
  getDocs: vi.fn(), limit: vi.fn(), onSnapshot: vi.fn(), query: vi.fn(), setDoc: vi.fn(), where: vi.fn(),
  writeBatch: () => {
    let patch: Record<string, unknown> = {}
    return {
      update: (_: unknown, p: Record<string, unknown>) => { patch = p },
      set: () => {},
      commit: async () => {
        db.tries++
        if (db.oldRules && 'offerWeb' in patch) throw Object.assign(new Error('refused'), { code: db.code })
        db.saved.push(patch)
      },
    }
  },
}))
vi.mock('../src/data/nudge', () => ({ nudgeEngine: vi.fn(), runEngineNow: vi.fn(), engineReachable: () => false }))
vi.mock('../src/data/profiles', () => ({ myNameFor: () => 'A' }))
vi.mock('../src/data/activity', () => ({ track: vi.fn() }))

import { createFirestoreBackend } from '../src/data/firestoreBackend'
const backend = createFirestoreBackend({} as never)
const finish = { offerEnded: 5, offerEndedBy: 'A', webAdd: 'remove', offerWeb: 'yes' } as const

describe('finishing an offer that is on the website', () => {
  beforeEach(() => Object.assign(db, { oldRules: false, code: 'permission-denied', tries: 0, saved: [] }))
  it('is saved as it is with the current rules', async () => {
    await backend.updatePost('p', finish)
    expect(db.saved).toEqual([finish])
  })
  it('is still finished, with its page hidden, when older rules refuse offerWeb', async () => {
    db.oldRules = true
    await backend.updatePost('p', finish)
    expect(db.saved).toEqual([{ offerEnded: 5, offerEndedBy: 'A', webAdd: 'remove' }])
  })
  it('tells about any other problem, and about a put back that is refused', async () => {
    db.oldRules = true
    await expect(backend.updatePost('p', { offerEnded: 0, offerEndedBy: '', webAdd: 'asked', offerWeb: '' })).rejects.toThrow('refused')
    db.code = 'unavailable'
    await expect(backend.updatePost('p', finish)).rejects.toThrow('refused')
    expect(db.saved).toEqual([])
  })
})
