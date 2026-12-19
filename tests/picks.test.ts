import { describe, expect, it } from 'vitest'
import { keepPicks, onlyPick, pickAny, picked, picksOf, picksValue, togglePick } from '../src/data/picks'

describe('filters with several choices', () => {
  it('keeps one choice as the plain value it always was', () => {
    expect(togglePick('', 'Asus')).toBe('Asus')
    expect(picksOf('Asus')).toEqual(['Asus'])
    expect(onlyPick('Asus')).toBe('Asus')
  })
  it('adds and takes away choices', () => {
    const two = togglePick(togglePick('', 'Asus'), 'MSI')
    expect(picksOf(two)).toEqual(['Asus', 'MSI'])
    expect(onlyPick(two)).toBe('')
    expect(togglePick(two, 'Asus')).toBe('MSI')
    expect(togglePick('MSI', 'MSI')).toBe('')
    expect(togglePick(two, '')).toBe('')
  })
  it('passes what matches any choice, and everything with none', () => {
    const v = picksValue(['in', 'soon'])
    expect(picked(v, 'in')).toBe(true)
    expect(picked(v, 'out')).toBe(false)
    expect(picked('', 'out')).toBe(true)
    expect(pickAny(v, (x) => x === 'soon')).toBe(true)
    expect(pickAny('', () => false)).toBe(true)
  })
  it('drops choices that no longer exist', () => {
    expect(keepPicks(picksValue(['a', 'gone', 'b']), (x) => x !== 'gone')).toBe(picksValue(['a', 'b']))
    expect(keepPicks('gone', () => false)).toBe('')
  })
})
