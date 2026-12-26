import { describe, expect, it } from 'vitest'
import { asRole, MENU_PAGES, PAGES, pageState, PERM_GROUPS, PERMS, partsOf } from '../src/data/team'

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
  it('shows Offers (in Shop) and Designer as two pages again', () => {
    const designer = PERM_GROUPS.find((g) => g.id === 'designer')!
    const shop = PERM_GROUPS.find((g) => g.id === 'prices')!
    expect(designer.pages).toEqual(['review', 'fix', 'database'])
    expect(shop.pages).toContain('offers')
    expect(MENU_PAGES).toContain('review')
    expect(partsOf('offers')).toEqual(['offers'])
    expect(pageState(['offers', 'review'], 'offers')).toBe('all')
    expect(pageState(['review'], 'offers')).toBe('none')
    expect(designer.perms).toContain('designs.sendto')
    expect(shop.perms).toEqual(expect.arrayContaining(['offers.page', 'offers.view', 'offers.create', 'offers.approve', 'offers.manage']))
  })
  it('gives Open Offers to older roles that worked with offers', () => {
    expect(asRole('r', { perms: ['offers.approve'], v: 24 })!.perms).toContain('offers.page')
    expect(asRole('r', { perms: ['prices.edit'], v: 24 })!.perms).not.toContain('offers.page')
    expect(asRole('r', { perms: ['offers.approve'], v: 25 })!.perms).not.toContain('offers.page')
    expect(asRole('r', { perms: ['cost'], v: 25 })!.perms).toContain('offers.cost')
    expect(asRole('r', { perms: ['offers.approve'], v: 25 })!.perms).not.toContain('offers.cost')
    expect(asRole('r', { perms: ['offers.approve'], v: 26 })!.perms).toContain('offers.style')
    expect(asRole('r', { perms: ['offers.approve'], v: 27 })!.perms).not.toContain('offers.style')
    expect(asRole('r', { perms: ['offers.manage'], v: 30 })!.perms).toContain('offers.finish')
    expect(asRole('r', { perms: ['offers.create'], v: 30 })!.perms).not.toContain('offers.finish')
    expect(asRole('r', { perms: ['offers.approve'], v: 31 })!.perms).not.toContain('offers.finish')
    expect(asRole('r', { perms: ['offers.view'], v: 39 })!.perms).toContain('offers.state')
    expect(asRole('r', { perms: ['orders'], v: 39 })!.perms).not.toContain('offers.state')
    expect(asRole('r', { perms: ['offers.view'], v: 40 })!.perms).not.toContain('offers.state')
    expect(asRole('r', { perms: ['schedule'], v: 31 })!.perms).toContain('schedule.webname')
    expect(asRole('r', { perms: ['schedule'], v: 32 })!.perms).not.toContain('schedule.webname')
    expect(asRole('r', { perms: ['schedule'], v: 33 })!.perms).toContain('web.cats')
    expect(asRole('r', { perms: ['prices.webpage'], v: 33 })!.perms).not.toContain('web.cats')
    expect(asRole('r', { perms: ['schedule'], v: 34 })!.perms).not.toContain('web.cats')
    expect(asRole('r', { perms: ['leads'], v: 32 })!.perms).toContain('leads.checkout')
    expect(asRole('r', { perms: ['leads'], v: 33 })!.perms).not.toContain('leads.checkout')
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
