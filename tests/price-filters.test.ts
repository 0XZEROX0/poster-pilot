import { describe, expect, it } from 'vitest'
import { BUILT_IN, PERM_GROUPS } from '../src/data/team'

describe('Brand and price filters in Prices', () => {
  it('has its own permission in the Prices group, given to members', () => {
    expect(PERM_GROUPS.find((g) => g.id === 'prices')?.perms).toContain('prices.filters')
    expect(BUILT_IN.find((r) => r.id === 'member')?.perms).toContain('prices.filters')
  })
})
