import { describe, expect, it } from 'vitest'
import { PAGES, PERM_GROUPS, PERMS } from '../src/data/team'

describe('roles editor', () => {
  it('shows a tick box for every permission', () => {
    const shown = PERM_GROUPS.flatMap((g) => [...g.perms, ...(g.permPages ?? []).map((x) => x.perm)])
    expect(PERMS.filter((p) => !shown.includes(p))).toEqual([])
  })
  it('shows every page', () => {
    expect(PAGES.filter((p) => !PERM_GROUPS.some((g) => g.pages.includes(p)))).toEqual([])
  })
  it('lets the owner give Delete from Facebook and Instagram', () => {
    expect(PERM_GROUPS.find((g) => g.title === 'Posters')?.perms).toContain('social.delete')
  })
})
