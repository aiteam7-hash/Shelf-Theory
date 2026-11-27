import { describe, expect, it } from 'vitest'
import { buildSeed } from './seed'
import { DEMO_ACCOUNTS, createBusiness, findAccount, newAccount, validateSignup, type SignupInput } from './auth'

const input = (o: Partial<SignupInput> = {}): SignupInput => ({ role: 'supplier', business: 'Millet Co', neighbourhood: '', ...o })
const google = { email: 'Asha@Millet.test', name: 'Asha' }

describe('sign-up validation', () => {
  it('accepts a complete brand sign-up', () => expect(validateSignup(input())).toEqual({}))
  it('needs a business name', () => expect(validateSignup(input({ business: ' ' })).business).toBeTruthy())
  it('requires a neighbourhood for a store', () => expect(validateSignup(input({ role: 'retailer' })).neighbourhood).toBeTruthy())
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
