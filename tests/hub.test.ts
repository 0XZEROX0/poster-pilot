import { describe, expect, it, vi } from 'vitest'

vi.mock('../src/data/store', () => ({ allowed: () => false, myId: () => 'me' }))
import { cleanLevels, HUB_LEVEL_HINT, HUB_LEVEL_LABEL, HUB_LEVELS, levelFromRole } from '../src/data/hub'

describe('Hub members', () => {
  it('keeps only known levels', () => {
    expect(cleanLevels({ a: 'admin', b: 'send', c: 'receive', d: 'out', e: 'boss', f: 3 })).toEqual({ a: 'admin', b: 'send', c: 'receive', d: 'out' })
    expect(cleanLevels(undefined)).toEqual({})
  })
  it('someone not set goes by their role', () => {
    expect(levelFromRole({ hub: true, task: true, chat: true, admin: true })).toBe('admin')
    expect(levelFromRole({ hub: true, task: true, chat: true, admin: false })).toBe('send')
    expect(levelFromRole({ hub: true, task: false, chat: true, admin: false })).toBe('receive')
    expect(levelFromRole({ hub: false, task: false, chat: true, admin: false })).toBe('receive')
    expect(levelFromRole({ hub: false, task: false, chat: false, admin: false })).toBe('out')
  })
  it('every level has a name and a hint', () => {
    for (const l of HUB_LEVELS) { expect(HUB_LEVEL_LABEL[l]).toBeTruthy(); expect(HUB_LEVEL_HINT[l]).toBeTruthy() }
  })
})
