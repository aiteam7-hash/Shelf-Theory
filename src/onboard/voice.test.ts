import { describe, expect, it } from 'vitest'
import { visemes, wordAt } from './voice'

describe('mouth shapes for lip-sync', () => {
  it('closes the lips on m, b and p and opens on vowels', () => {
    expect(visemes('map')).toEqual(['closed', 'open', 'closed'])
    expect(visemes('Hey')).toEqual(['small', 'wide'])
    expect(visemes('you')).toEqual(['wide', 'round'])
  })
  it('merges repeated shapes', () => expect(visemes('shelf')).toEqual(['small', 'wide', 'small']))
  it('gives numbers a syllable per digit', () => expect(visemes('6,500')).toEqual(['open', 'small', 'open', 'small', 'open', 'small', 'open', 'small']))
  it('finds the word at a boundary', () => {
    const t = 'Hey Ravi, ₹6,500 for 14 days.'
    expect(wordAt(t, 4)).toBe('Ravi')
    expect(wordAt(t, 8)).toBe('6,500')
    expect(wordAt(t, t.length)).toBe('')
  })
})
