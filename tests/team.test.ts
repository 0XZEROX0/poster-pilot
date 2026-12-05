import { describe, expect, it } from 'vitest'
import { MENU_PAGES, MERGED, PAGES, pageState, PERM_GROUPS, PERMS, partsOf, permsOfSaved } from '../src/data/team'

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
    expect(designer.perms).toContain('offers.approve')
  })
  it('puts the Hub permissions in their own group', () => {
    expect(PERM_GROUPS.find((g) => g.id === 'hub')?.perms).toEqual(['hub', 'hub.task', 'hub.admin'])
  })
  it('lets the owner give Delete from Facebook and Instagram', () => {
    expect(PERM_GROUPS.find((g) => g.id === 'planner')?.perms).toContain('social.delete')
  })
})

describe('merged permissions (version 17)', () => {
  it('points every merged id at a permission that exists', () => {
    for (const [old, now] of Object.entries(MERGED)) {
      expect(PERMS).toContain(now)
      expect(PERMS).not.toContain(old as never)
    }
  })
  it('gives an older role the permissions its old ones were merged into', () => {
    const v16 = { name: 'Sales', perms: ['leads.delete', 'orders.change', 'hr.device', 'quotes.discount', 'comment.templates', 'fix.items'], v: 16 }
    expect(permsOfSaved(v16)).toEqual(['fix', 'templates.edit', 'quotes.edit', 'orders.edit', 'hr', 'leads'])
  })
  it('keeps what an older role got later, in the new form', () => {
    // A role saved at version 1 with only Approve offers got the bell, the Hub, messages and choosing who gets a sent-back design.
    expect(permsOfSaved({ perms: ['offers.approve'] })).toEqual(['offers.approve', 'fix', 'prices.web', 'hub'])
  })
  it('drops ids that only worked with another one, without giving that one', () => {
    expect(permsOfSaved({ perms: ['prices.bulk', 'prices.builds', 'designs.sendto', 'hr.mykpi'], v: 16 })).toEqual([])
  })
  it('reads a new role as it is, ignoring old ids', () => {
    expect(permsOfSaved({ perms: ['leads', 'leads.delete', 'hub'], v: 17 })).toEqual(['leads', 'hub'])
  })
})
