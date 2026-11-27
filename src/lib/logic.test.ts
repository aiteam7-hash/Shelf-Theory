import { describe, expect, it } from 'vitest'
import { buildSeed } from './seed'
import { today } from './format'
import { bookingMoney, creditedPaise, maxFronts, parseAssistant, perDayCredit, stockSummary, dayInfos, openReturnFor } from './logic'
import { confirmReturn, openQuery, payBooking, recordSale, requestBooking, requestReturn, resolveQuery, respondRequest, addPhoto } from './actions'

const fresh = () => buildSeed()

describe('capacity', () => {
  it('fits five 12 cm packs across 60 cm', () => expect(maxFronts(60, 12)).toBe(5))
  it('fits 4 across 14 cm packs on 60 cm', () => expect(maxFronts(60, 14)).toBe(4))
})

describe('credits', () => {
  it('daily credit on ₹10,000 / 14 days is ₹714.29', () => expect(perDayCredit(1_000_000, 14)).toBe(71429))
  it('total credits never exceed the fee and a day is never credited and extended', () => {
    const db = fresh()
    const b = db.bookings.find((x) => x.id === 'b2')!
    // credit every missing day possible, repeatedly, via fabricated queries
    for (let i = 0; i < 20; i++) {
      const date = `2020-01-${String(i + 1).padStart(2, '0')}`
      db.queries.push({ id: 'z' + i, bookingId: b.id, date, status: 'open', createdAt: '', messages: [] })
      resolveQuery(db, { queryId: 'z' + i, action: 'credit', reason: 'x' })
    }
    expect(creditedPaise(db, b.id)).toBeLessThanOrEqual(b.feePaise)
    // q1 open for seeded missing day: extend then ensure no credit on same day
    const q1 = db.queries.find((q) => q.id === 'q1')!
    expect(resolveQuery(db, { queryId: 'q1', action: 'extend', reason: 'ok' }).ok).toBe(true)
    expect(q1.status).toBe('resolved')
    expect(dayInfos(db, b).find((d) => d.date === q1.date)!.state).toBe('extended')
  })
})

describe('booking lifecycle', () => {
  it('request → approve → pay once → idempotent', () => {
    const db = fresh()
    const shelf = db.shelves.find((s) => s.id === 'sh2')!
    const r = requestBooking(db, { shelfId: shelf.id, supplierId: 'sup-crumbly', productId: 'p1', facings: 3, qty: 50, startDate: shelf.availableFrom })
    expect(r.ok).toBe(true)
    const dup = requestBooking(db, { shelfId: shelf.id, supplierId: 'sup-crumbly', productId: 'p1', facings: 3, qty: 50, startDate: shelf.availableFrom })
    expect(dup.data).toBe(r.data)
    expect(db.bookings.filter((b) => b.shelfId === shelf.id).length).toBe(1)
    expect(payBooking(db, r.data!).ok).toBe(false)
    respondRequest(db, r.data!, true)
    const before = db.products.find((p) => p.id === 'p1')!.qtyAvailable
    const p1 = payBooking(db, r.data!)
    const p2 = payBooking(db, r.data!)
    expect(p1.data).toBe(p2.data)
    expect(db.payments.filter((p) => p.bookingId === r.data).length).toBe(1)
    expect(db.products.find((p) => p.id === 'p1')!.qtyAvailable).toBe(before - 50)
  })
  it('rejects too many facings for the shelf width', () => {
    const db = fresh()
    const sh = db.shelves.find((s) => s.id === 'sh6')! // 40 cm
    const r = requestBooking(db, { shelfId: sh.id, supplierId: 'sup-crumbly', productId: 'p1', facings: 4, qty: 50, startDate: sh.availableFrom })
    expect(r.ok).toBe(false)
  })
})

describe('stock', () => {
  it('banana chips seed: 50 delivered, 30 sold, ends today', () => {
    const db = fresh()
    const b = db.bookings.find((x) => x.id === 'b2')!
    const s = stockSummary(db, b.id)
    expect(s.delivered).toBe(50)
    expect(s.sold).toBe(30)
    expect(b.endDate).toBe(today())
  })
  it('prevents negative stock', () => {
    const db = fresh()
    expect(recordSale(db, 'b2', 21).ok).toBe(false)
    expect(recordSale(db, 'b2', 20).ok).toBe(true)
    expect(recordSale(db, 'b2', 1).ok).toBe(false)
  })
  it('returned units cannot be sold', () => {
    const db = fresh()
    expect(requestReturn(db, { bookingId: 'b2', qty: 20, by: 'retailer' }).ok).toBe(true)
    expect(recordSale(db, 'b2', 1).ok).toBe(false)
    const r = openReturnFor(db, 'b2')!
    expect(confirmReturn(db, r.id, 20).ok).toBe(true)
    expect(confirmReturn(db, r.id, 20).ok).toBe(false)
    expect(stockSummary(db, 'b2').remaining).toBe(0)
    expect(db.bookings.find((b) => b.id === 'b2')!.status).toBe('completed')
  })
})

describe('assistant', () => {
  const text = 'My banana chips trial ends today. I sold 32 packets in total and have 18 left. Start a return.'
  it('proposes 2 additional sales and a return of 18', () => {
    const db = fresh()
    const p = parseAssistant(db, 'st2', text)
    expect(p.kind).toBe('proposal')
    expect(p.blocked).toBeUndefined()
    expect(p.steps).toEqual([{ type: 'sale', qty: 2, date: today() }, { type: 'return', qty: 18 }])
  })
  it('blocks when numbers do not add up', () => {
    const db = fresh()
    const p = parseAssistant(db, 'st2', 'banana chips trial ends today. sold 32 in total and have 17 left. start a return')
    expect(p.blocked).toBeTruthy()
  })
  it('asks which trial when two banana chips trials match', () => {
    const db = fresh()
    const b = structuredClone(db.bookings.find((x) => x.id === 'b2')!)
    b.id = 'b2x'
    db.bookings.push(b)
    expect(parseAssistant(db, 'st2', text).kind).toBe('ask')
  })
})

describe('money', () => {
  it('fee, commission, retailer share reconcile', () => {
    const db = fresh()
    for (const b of db.bookings.filter((x) => x.paymentId)) {
      const m = bookingMoney(db, b)
      expect(m.commission + m.retailerFeeShare).toBe(m.netFee)
      expect(m.netFee + m.credits).toBe(m.fee)
    }
  })
})

describe('evidence', () => {
  it('seed has a missing day without a query, plus an open dispute', () => {
    const db = fresh()
    const b1 = db.bookings.find((b) => b.id === 'b1')!
    expect(dayInfos(db, b1).some((d) => d.state === 'missing' && !d.query)).toBe(true)
    expect(db.queries.some((q) => q.status === 'open')).toBe(true)
  })
  it('supplier can open a query only on a missing day', () => {
    const db = fresh()
    const b1 = db.bookings.find((b) => b.id === 'b1')!
    const miss = dayInfos(db, b1).find((d) => d.state === 'missing' && !d.query)!
    expect(openQuery(db, { bookingId: 'b1', date: miss.date, text: 'hello', by: 'supplier' }).ok).toBe(true)
    expect(openQuery(db, { bookingId: 'b1', date: miss.date, text: 'again', by: 'supplier' }).ok).toBe(false)
    expect(openQuery(db, { bookingId: 'b1', date: today(), text: 'x', by: 'supplier' }).ok).toBe(false)
  })
  it('stores an uploaded photo against the exact booking/date', () => {
    const db = fresh()
    const r = addPhoto(db, { bookingId: 'b1', imageUrl: 'data:image/jpeg;base64,AA', hash: 'h', assessment: { outcome: 'awaiting', reason: 'x', origin: 'checks' } })
    expect(r.ok).toBe(true)
    const p = db.photos.find((x) => x.id === r.data)!
    expect(p.date).toBe(today())
    expect(p.productId).toBe('p1')
  })
})
