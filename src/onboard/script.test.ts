import { describe, expect, it } from 'vitest'
import { buildSeed } from '../lib/seed'
import { saveProduct, saveShelf } from '../lib/actions'
import { pickMale } from './voice'
import { BRAND, STORE, brandProduct, matchOption, storeShelf } from './script'

describe('matching spoken answers', () => {
  const price = BRAND.find((q) => q.id === 'price')!
  const opts = price.kind === 'choice' ? price.options : []
  it('puts a spoken amount in its range', () => {
    expect(matchOption('around 150 rupees', opts)).toBe('₹100 to ₹200')
    expect(matchOption('30', opts)).toBe('Under ₹50')
    expect(matchOption('500', opts)).toBe('Over ₹200')
  })
  it('matches words', () => expect(matchOption('it is a jar', ['Pouch', 'Box', 'Jar'])).toBe('Jar'))
  it('matches 60 centimetres', () => expect(matchOption('60 centimetres', ['30 cm', '45 cm', '60 cm', '90 cm'])).toBe('60 cm'))
  it('returns null for nothing', () => expect(matchOption('', ['Pouch'])).toBeNull())
})

describe('answers become real records', () => {
  it('a brand gets a product the catalogue accepts', () => {
    const db = buildSeed()
    const p = brandProduct({ product: 'Ragi cookies', category: 'Cookies and biscuits', packaging: 'Box', size: '150 g', price: '₹100 to ₹200', qty: '200' }, 'sup-crumbly')
    expect(p).toMatchObject({ name: 'Ragi cookies', packWidthCm: 15, mrpPaise: 15000, qtyAvailable: 200 })
    expect(saveProduct(db, p).ok).toBe(true)
  })
  it('a store gets a shelf listing the marketplace accepts', () => {
    const db = buildSeed()
    const s = storeShelf({ spot: 'Counter top', width: '45 cm', cats: ['Healthy snacks'], fee: '₹6,500', days: '7 days' }, 'st1')
    expect(s).toMatchObject({ widthCm: 45, feePaise: 650000, durationDays: 7, category: 'Healthy snacks', status: 'open' })
    expect(saveShelf(db, s).ok).toBe(true)
  })
  it('every question has an id', () => expect([...BRAND, ...STORE].every((q) => q.id)).toBe(true))
})

describe('male voice choice', () => {
  it('prefers a named male English voice', () => {
    const v = pickMale([{ name: 'Microsoft Zira', lang: 'en-US' }, { name: 'Google UK English Female', lang: 'en-GB' }, { name: 'Google UK English Male', lang: 'en-GB' }])
    expect(v).toMatchObject({ male: true, voice: { name: 'Google UK English Male' } })
  })
  it('picks Indian male first on Edge', () => {
    const v = pickMale([{ name: 'Microsoft David', lang: 'en-US' }, { name: 'Microsoft Prabhat Online (Natural) - English (India)', lang: 'en-IN' }])
    expect(v.voice?.name).toMatch(/Prabhat/)
  })
  it('never picks a known female voice when a neutral one exists', () => {
    const v = pickMale([{ name: 'Microsoft Zira', lang: 'en-US' }, { name: 'Some English', lang: 'en-US' }])
    expect(v).toMatchObject({ male: false, voice: { name: 'Some English' } })
  })
})
