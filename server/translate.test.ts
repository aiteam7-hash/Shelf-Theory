import { describe, expect, it } from 'vitest'
import { rightScript } from './translate'

describe('rightScript', () => {
  const kn = { code: 'kn-IN', name: 'Kannada' }
  it('keeps Kannada written in Kannada letters, with numbers and names', () => expect(rightScript('{0} ಪ್ಯಾಕ್‌ಗಳು Malabar', kn)).toBe(true))
  it('rejects Kannada answered in Hindi letters', () => {
    expect(rightScript('अवलोकन', kn)).toBe(false)
    expect(rightScript('उत्पादಗಳು', kn)).toBe(false)
  })
  it('lets a language without a known script through', () => expect(rightScript('Bonjour', { code: 'fr-FR', name: 'French' })).toBe(true))
})
