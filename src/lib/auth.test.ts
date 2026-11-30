import { describe, expect, it } from 'vitest'
import { buildSeed } from './seed'
import { DEMO_ACCOUNTS, createBusiness, findAccount, newAccount, validateSignup, waNumber, type SignupInput } from './auth'

const input = (o: Partial<SignupInput> = {}): SignupInput => ({ role: 'supplier', business: 'Millet Co', neighbourhood: '', phone: '98450 12345', ...o })
const google = { email: 'Asha@Millet.test', name: 'Asha' }

describe('sign-up validation', () => {
  it('accepts a complete brand sign-up', () => expect(validateSignup(input())).toEqual({}))
  it('needs a business name', () => expect(validateSignup(input({ business: ' ' })).business).toBeTruthy())
  it('requires a neighbourhood for a store', () => expect(validateSignup(input({ role: 'retailer' })).neighbourhood).toBeTruthy())
  it('requires a WhatsApp number', () => expect(validateSignup(input({ phone: '12345' })).phone).toBeTruthy())
})

describe('waNumber', () => {
  it('adds 91 to a 10-digit Indian mobile', () => expect(waNumber('098450 12345')).toBe('919845012345'))
  it('keeps a number that already has a country code', () => expect(waNumber('+91 98450-12345')).toBe('919845012345'))
  it('rejects what cannot be a WhatsApp number', () => {
    expect(waNumber('12345')).toBe('')
    expect(waNumber('5845012345')).toBe('')
  })
})

describe('accounts', () => {
  it('creates the brand or store the account owns', () => {
    const db = buildSeed()
    const sup = createBusiness(db, input(), 'Asha')
    const st = createBusiness(db, input({ role: 'retailer', business: 'Corner Shop', neighbourhood: 'Whitefield' }), 'Asha')
    expect(db.suppliers.find((s) => s.id === sup)?.name).toBe('Millet Co')
    expect(db.stores.find((s) => s.id === st)).toMatchObject({ name: 'Corner Shop', neighbourhood: 'Whitefield', owner: 'Asha' })
  })
  it('finds a Google account by email, ignoring case', () => {
    const a = newAccount(input(), google, 'sup-x')
    expect(a.email).toBe('asha@millet.test')
    expect(findAccount([...DEMO_ACCOUNTS, a], ' ASHA@millet.test')?.id).toBe(a.id)
    expect(findAccount(DEMO_ACCOUNTS, 'nobody@x.test')).toBeUndefined()
  })
})
