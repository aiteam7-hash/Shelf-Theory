import { describe, expect, it } from 'vitest'
import { buildSeed } from '../lib/seed'
import { bookingMoney, stockSummary } from '../lib/logic'
import { addDays, today } from '../lib/format'
import { dailySold, earningsOverTime, trialWindow, weeklyTrend } from './series'

const db = buildSeed()

describe('dailySold', () => {
  it('adds up to the sold packs stockSummary reports', () => {
    const bs = db.bookings.filter((b) => b.status === 'active' || b.status === 'completed')
    const w = trialWindow(bs, 10_000)!
    const rows = dailySold(db, bs, w.from, w.to)
    const total = rows.reduce((a, r) => a + r.total, 0)
    expect(total).toBe(bs.reduce((a, b) => a + stockSummary(db, b.id).sold, 0))
    for (const b of bs) expect(rows.reduce((a, r) => a + (r[b.id] as number), 0)).toBe(stockSummary(db, b.id).sold)
  })
  it('is all zeros for a store with no sales in range', () => {
    const rows = dailySold(db, db.bookings, '2000-01-01', '2000-01-03')
    expect(rows.map((r) => r.total)).toEqual([0, 0, 0])
  })
})

describe('trialWindow', () => {
  it('is null with no bookings', () => expect(trialWindow([])).toBeNull())
  it('never runs past today and keeps the most recent days', () => {
    const b = { ...db.bookings[0], startDate: addDays(today(), -100), endDate: addDays(today(), 5) }
    expect(trialWindow([b], 14)).toEqual({ from: addDays(today(), -13), to: today() })
  })
})

describe('earningsOverTime', () => {
  it('ends on the total the earnings table shows', () => {
    const store = db.bookings.find((b) => b.paymentId)!.storeId
    const mine = db.bookings.filter((b) => b.storeId === store)
    const series = earningsOverTime(db, mine)
    const expected = mine.filter((b) => b.paymentId).reduce((a, b) => a + bookingMoney(db, b).retailerEarnings, 0)
    expect(series.at(-1)!.earned).toBe(expected)
    expect(series.every((r, i) => i === 0 || r.earned >= series[i - 1].earned)).toBe(true)
  })
  it('is empty when nothing is paid', () => expect(earningsOverTime(db, db.bookings.filter((b) => !b.paymentId))).toEqual([]))
})

describe('weeklyTrend', () => {
  it('buckets every recent payment exactly once', () => {
    const rows = weeklyTrend(db, 520)
    expect(rows.reduce((a, r) => a + r.fees, 0)).toBe(db.payments.filter((p) => p.ts.slice(0, 10) <= today()).reduce((a, p) => a + p.amountPaise, 0))
    expect(rows.at(-1)!.week).toBe(addDays(today(), -6))
  })
})
