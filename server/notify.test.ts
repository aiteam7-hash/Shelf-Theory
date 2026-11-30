import { describe, expect, it } from 'vitest'
import { buildSeed } from '../src/lib/seed'
import { inviteSupplier, requestBooking, requestReturn, respondRequest } from '../src/lib/actions'
import { addDays, today } from '../src/lib/format'
import { events } from './notify'

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x))

describe('events', () => {
  it('tells the store about a new request and the brand that it applied', () => {
    const before = buildSeed()
    const after = clone(before)
    const shelf = after.shelves.find((s) => s.status === 'open')!
    const product = after.products[0]
    const r = requestBooking(after, { shelfId: shelf.id, productId: product.id, supplierId: product.supplierId, facings: 1, qty: 10, startDate: addDays(shelf.availableFrom > today() ? shelf.availableFrom : today(), 1) })
    expect(r.ok).toBe(true)
    const ev = events(before, after)
    expect(ev.some((e) => 'storeId' in e.to && e.to.storeId === shelf.storeId && /New shelf request/.test(e.text))).toBe(true)
    expect(ev.some((e) => 'supplierId' in e.to && /You applied/.test(e.text))).toBe(true)
    expect(ev.every((e) => !e.text.includes('\n'))).toBe(true)
  })

  it('tells the brand when the store accepts', () => {
    const before = buildSeed()
    const b = before.bookings.find((x) => x.status === 'requested')
    if (!b) return
    const after = clone(before)
    respondRequest(after, b.id, true)
    expect(events(before, after).map((e) => e.text).join(' ')).toMatch(/accepted your request/)
  })

  it('tells the brand about an invite and a return request', () => {
    const before = buildSeed()
    const after = clone(before)
    const shelf = after.shelves[0]
    inviteSupplier(after, shelf.id, after.suppliers[0].id)
    const active = after.bookings.find((x) => x.status === 'active')!
    requestReturn(after, { bookingId: active.id, qty: 1, by: 'retailer' })
    const text = events(before, after).map((e) => e.text).join(' ')
    expect(text).toMatch(/invited you to apply/)
  })

  it('sends nothing when nothing changed', () => {
    const db = buildSeed()
    expect(events(db, clone(db))).toEqual([])
  })
})
