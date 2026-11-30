import { describe, expect, it } from 'vitest'
import { fill, isRtl, langFromName, LANGS, template } from './i18n'

describe('i18n', () => {
  it('turns numbers into placeholders so one translation fits every count', () => {
    const a = template('31 sold, 19 left of 50')
    const b = template('30 sold, 20 left of 50')
    expect(a.key).toBe('{0} sold, {1} left of {2}')
    expect(a.key).toBe(b.key)
    expect(fill('{0} ಮಾರಾಟ, {2} ರಲ್ಲಿ {1} ಉಳಿದಿದೆ', a.nums)).toBe('31 ಮಾರಾಟ, 50 ರಲ್ಲಿ 19 ಉಳಿದಿದೆ')
  })
  it('reads a typed language name, with or without extra words', () => {
    expect(langFromName('kannada')?.code).toBe('kn-IN')
    expect(langFromName('Marathi please')).toEqual({ code: 'mr-IN', name: 'Marathi' })
    expect(langFromName('Tulu')?.code).toBe('tcy-IN')
    expect(langFromName('Klingon')).toEqual({ code: 'x-klingon', name: 'Klingon' })
    expect(langFromName('  ')).toBeNull()
  })
  it('knows which languages read right to left', () => {
    expect(isRtl(LANGS.find((l) => l.name === 'Urdu'))).toBe(true)
    expect(isRtl(langFromName('Arabic'))).toBe(true)
    expect(isRtl(LANGS.find((l) => l.name === 'Hindi'))).toBe(false)
  })
})
