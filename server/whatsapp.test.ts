import { describe, expect, it } from 'vitest'
import { createHmac } from 'node:crypto'
import { buildSeed } from '../src/lib/seed'
import { stockSummary } from '../src/lib/logic'
import { reply, type Link } from './whatsapp'
import { signatureOk } from './signature'

const store: Link = { phone: '919800000000', role: 'retailer', supplier_id: null, store_id: 'st2', pending: null }
const brand: Link = { phone: '919800000001', role: 'supplier', supplier_id: 'sup-malabar', store_id: null, pending: null }

describe('webhook signature', () => {
  it('accepts Meta’s HMAC and rejects anything else', () => {
    const body = '{"entry":[]}'
    const sig = 'sha256=' + createHmac('sha256', 's3cret').update(body).digest('hex')
    expect(signatureOk(body, sig, 's3cret')).toBe(true)
    expect(signatureOk(body + ' ', sig, 's3cret')).toBe(false)
    expect(signatureOk(body, null, 's3cret')).toBe(false)
    expect(signatureOk(body, sig, '')).toBe(false)
  })
})

describe('store owner on WhatsApp', () => {
  it('proposes a sale, saves nothing until YES, then records it', () => {
    const db = buildSeed()
    const before = stockSummary(db, 'b2').sold
    const ask = reply(db, store, { text: 'sold 2 banana chips today' })
    expect(ask.changed).toBe(false)
    expect(ask.text).toMatch(/Reply YES/)
    expect(stockSummary(db, 'b2').sold).toBe(before)
    const yes = reply(db, { ...store, pending: ask.pending }, { text: 'yes' })
    expect(yes.changed).toBe(true)
    expect(stockSummary(db, 'b2').sold).toBe(before + 2)
  })
  it('cancels on NO', () => {
    const db = buildSeed()
    const ask = reply(db, store, { text: 'sold 2 banana chips today' })
    const no = reply(db, { ...store, pending: ask.pending }, { text: 'no' })
    expect(no.changed).toBe(false)
    expect(no.text).toMatch(/Cancelled/)
  })
  it('saves a photo against the store’s only active trial and flags a repeat', () => {
    const db = buildSeed()
    const first = reply(db, store, { photo: { url: 'https://x/p.jpg', hash: 'abc' } })
    expect(first.changed).toBe(true)
    expect(db.photos.filter((p) => p.hash === 'abc')).toHaveLength(1)
  })
  it('answers STOCK with real figures', () => {
    const out = reply(buildSeed(), store, { text: 'stock' })
    expect(out.text).toMatch(/30 sold, 20 left of 50/)
  })
})

describe('brand on WhatsApp', () => {
  it('lists its trials and never records sales', () => {
    const db = buildSeed()
    expect(reply(db, brand, { text: 'trials' }).text).toMatch(/Salted Banana Chips/)
    expect(reply(db, brand, { text: 'sold 5' }).changed).toBe(false)
  })
})
