import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'

// The name helpers of the n8n node "Multi Item Layout" (the code runs inside n8n, so the part under test is cut out of the file).
const src = readFileSync('n8n/poster/multi-item-layout.js', 'utf8')
const part = src.slice(src.indexOf('const SPEC_WORD'), src.indexOf('// Versions of one product: the shared'))
const { shorten, fitWords } = new Function(`${part}; return { shorten, fitWords }`)() as { shorten: (s: string) => string; fitWords: (w: string[], max: number) => string[] }

describe('graphics card names on posters', () => {
  it('keeps the memory size of a long name and drops GDDR first', () => {
    expect(shorten('ASUS Dual Radeon RX 7600 OC Edition 8GB GDDR6')).toBe('ASUS Dual Radeon RX 7600 OC 8GB')
    expect(shorten('GIGABYTE GeForce RTX 5060 Ti WINDFORCE OC 8G')).toBe('GIGABYTE GeForce RTX 5060 Ti WINDFORCE 8G')
    expect(shorten('MSI GeForce RTX 5060 Ti Gaming Trio OC White 16 GB GDDR7')).toBe('MSI GeForce RTX 5060 Ti Gaming 16GB')
  })
  it('never drops Ti or XT, which would name another card', () => {
    expect(shorten('Sapphire Pulse AMD Radeon RX 9060 XT Gaming OC 16GB GDDR6')).toBe('Sapphire Pulse AMD RX 9060 XT 16GB')
    expect(shorten('ASUS TUF Gaming GeForce RTX 5070 Ti OC Edition Graphics Card 16GB GDDR7')).toBe('ASUS TUF Gaming RTX 5070 Ti 16GB')
  })
  it('leaves short card names and other products as they were', () => {
    expect(shorten('Gigabyte RTX 5070 12GB GDDR7')).toBe('Gigabyte RTX 5070 12GB GDDR7')
    expect(fitWords('Xigmatek Crystal Storm V2 Arctic 4 fan PWM Argb'.split(' '), 7).join(' ')).toBe('Xigmatek Crystal Storm V2 Arctic 4 fan')
  })
})
