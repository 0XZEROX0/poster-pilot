import { describe, expect, it } from 'vitest'
import { asMain, fitSize, moveBy } from '../src/data/webEdit'
import { PERM_GROUPS, PERMS, BUILT_IN } from '../src/data/team'

describe('fix website page', () => {
  it('moves photos', () => {
    expect(asMain([1, 2, 3], 3)).toEqual([3, 1, 2])
    expect(moveBy([1, 2, 3], 2, -1)).toEqual([2, 1, 3])
    expect(moveBy([1, 2, 3], 3, 1)).toEqual([1, 2, 3])
    expect(moveBy([1, 2, 3], 9, 1)).toEqual([1, 2, 3])
  })
  it('fits a photo in 2000 px', () => {
    expect(fitSize(4000, 3000)).toEqual({ w: 2000, h: 1500 })
    expect(fitSize(800, 600)).toEqual({ w: 800, h: 600 })
  })
  it('has three permissions in the Website section, not given to members', () => {
    const fix = ['prices.webpage.photos', 'prices.webpage.seo', 'prices.webpage.text'] as const
    for (const p of fix) expect(PERMS).toContain(p)
    const web = PERM_GROUPS.flatMap((g) => g.sections ?? []).find((s) => s.title === 'Website')
    if (web) expect(web.perms).toEqual(expect.arrayContaining([...fix]))
    const member = BUILT_IN.find((r) => r.id === 'member')!
    for (const p of fix) expect(member.perms).not.toContain(p)
  })
})
