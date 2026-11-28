import { describe, expect, it } from 'vitest'
import { isPlainClick, shelfPhotoName } from './viewTransition'

const click = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false }

describe('isPlainClick', () => {
  it('accepts a plain left click', () => expect(isPlainClick(click)).toBe(true))
  it('leaves modified, middle and handled clicks to the browser', () => {
    for (const e of [{ button: 1 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { defaultPrevented: true }])
      expect(isPlainClick({ ...click, ...e })).toBe(false)
  })
})

describe('shelfPhotoName', () => {
  it('is a valid, per-shelf CSS ident', () => {
    expect(shelfPhotoName('sh3')).toBe('shelf-photo-sh3')
    expect(shelfPhotoName('sh 3/x')).toBe('shelf-photo-sh_3_x')
    expect(shelfPhotoName('sh1')).not.toBe(shelfPhotoName('sh10'))
  })
})
