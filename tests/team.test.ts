import { describe, expect, it } from 'vitest'
import { PAGES, PERM_GROUPS, PERMS } from '../src/data/team'

describe('roles editor', () => {
  it('shows a tick box for every permission', () => {
    const shown = PERM_GROUPS.flatMap((g) => g.perms)
    expect(PERMS.filter((p) => !shown.includes(p))).toEqual([])
    // each one once, so a role cannot show the same box in two places
    expect(shown.length).toBe(new Set(shown).size)
  })
  it('shows every page', () => {
    expect(PAGES.filter((p) => !PERM_GROUPS.some((g) => g.pages.includes(p)))).toEqual([])
  })
  it('lets the owner give Delete from Facebook and Instagram', () => {
    expect(PERM_GROUPS.find((g) => g.id === 'planner')?.perms).toContain('social.delete')
  })
})
