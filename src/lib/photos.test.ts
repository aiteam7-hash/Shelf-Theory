import { describe, expect, it } from 'vitest'
import { PHOTOS, photoPlaceholder } from './photos'

describe('photoPlaceholder', () => {
  it('has a baked ThumbHash for every photo, decoded once', () => {
    for (const k of Object.keys(PHOTOS)) expect(photoPlaceholder(k)).toMatch(/^data:image\/png;base64,/)
    expect(photoPlaceholder('chips-bowl')).toBe(photoPlaceholder('chips-bowl'))
  })
  it('is empty for an unknown key', () => expect(photoPlaceholder('nope')).toBe(''))
})
