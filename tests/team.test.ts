import { describe, expect, it } from 'vitest'
import { MENU_PAGES, PAGES, pageState, PERM_GROUPS, PERMS, partsOf } from '../src/data/team'

describe('roles editor', () => {
  it('shows a tick box for every permission', () => {
    const shown = PERM_GROUPS.flatMap((g) => g.perms)
    expect(PERMS.filter((p) => !shown.includes(p))).toEqual([])
    // each one once, so a role cannot show the same box in two places
    expect(shown.length).toBe(new Set(shown).size)
  })
  it('shows every page', () => {
    expect(PAGES.filter((p) => !PERM_GROUPS.some((g) => g.pages.some((x) => partsOf(x).includes(p))))).toEqual([])
  })
  it('shows Designer as one page that holds Offers and Designs', () => {
    const designer = PERM_GROUPS.find((g) => g.id === 'designer')!
    expect(designer.pages).toEqual(['offers', 'fix', 'database'])
    expect(MENU_PAGES).not.toContain('review')
    expect(partsOf('offers')).toEqual(['offers', 'review'])
    expect(pageState(['offers', 'review'], 'offers')).toBe('all')
    expect(pageState(['review'], 'offers')).toBe('some')
    expect(pageState(['fix'], 'offers')).toBe('none')
    expect(designer.perms).toContain('designs.sendto')
  })
  it('puts Send products to a member with Prices', () => {
    expect(PERM_GROUPS.find((g) => g.id === 'prices')?.perms).toEqual(expect.arrayContaining(['prices.sendto', 'prices.tags']))
  })
  it('puts the Hub permissions in their own group', () => {
    expect(PERM_GROUPS.find((g) => g.id === 'hub')?.perms).toEqual(['hub', 'hub.chat', 'hub.task', 'hub.all', 'hub.progress', 'hub.edit', 'hub.delete', 'hub.admin'])
  })
  it('lets the owner give Delete from Facebook and Instagram', () => {
    expect(PERM_GROUPS.find((g) => g.id === 'planner')?.perms).toContain('social.delete')
  })
})
