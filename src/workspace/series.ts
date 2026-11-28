// Chart series for the workspaces. Pure functions over the db, built on the same records and helpers the tables use.
import type { Booking, DB } from '../lib/types'
import { bookingMoney, productOf, storeOf } from '../lib/logic'
import { addDays, dateRange, diffDays, today } from '../lib/format'

export type DayRow = { date: string; total: number } & Record<string, number | string>

/** Packs sold per day for these bookings, one key per booking id plus `total`. */
export function dailySold(db: DB, bookings: Booking[], from: string, to: string): DayRow[] {
  const ids = new Set(bookings.map((b) => b.id))
  const rows = new Map<string, DayRow>()
  for (const d of dateRange(from, to)) {
    const r: DayRow = { date: d, total: 0 }
    for (const id of ids) r[id] = 0
    rows.set(d, r)
  }
  for (const e of db.stock) {
    if (e.kind !== 'sold' || !ids.has(e.bookingId)) continue
    const r = rows.get(e.date)
    if (!r) continue
    r[e.bookingId] = (r[e.bookingId] as number) + e.qty
    r.total += e.qty
  }
  return [...rows.values()]
}

/** The days these trials were on the shelf, up to today, at most `maxDays` long (the most recent ones). */
export function trialWindow(bookings: Booking[], maxDays = 42, now = today()): { from: string; to: string } | null {
  if (!bookings.length) return null
  const start = bookings.reduce((a, b) => (b.startDate < a ? b.startDate : a), bookings[0].startDate)
  const end = bookings.reduce((a, b) => (b.endDate > a ? b.endDate : a), bookings[0].endDate)
  const to = end < now ? end : now
  if (to < start) return null
  const from = diffDays(to, start) + 1 > maxDays ? addDays(to, -(maxDays - 1)) : start
  return { from, to }
}

/** Fee share and sales margin per paid trial, in paise (bookingMoney). */
export function earningsByTrial(db: DB, bookings: Booking[]) {
  return bookings
    .filter((b) => b.paymentId)
    .map((b) => {
      const m = bookingMoney(db, b)
      return { id: b.id, label: `${productOf(db, b).name}`, sub: storeOf(db, b).neighbourhood, fee: m.retailerFeeShare, margin: m.retailerMargin, total: m.retailerEarnings }
    })
}

/**
 * Running total of a store's earnings by day, in paise: the fee share lands on the payment date, the margin on each sale's date.
 * shortcut: credits are netted into the fee on the payment date, not on the day the credit was granted; fine while credits are small.
 */
export function earningsOverTime(db: DB, bookings: Booking[], now = today()): { date: string; earned: number }[] {
  const paid = bookings.filter((b) => b.paymentId)
  if (!paid.length) return []
  const add = new Map<string, number>()
  const bump = (d: string, v: number) => add.set(d, (add.get(d) ?? 0) + v)
  for (const b of paid) {
    const pay = db.payments.find((p) => p.id === b.paymentId)
    bump((pay?.ts ?? b.createdAt).slice(0, 10), bookingMoney(db, b).retailerFeeShare)
    const p = productOf(db, b)
    for (const e of db.stock) if (e.bookingId === b.id && e.kind === 'sold') bump(e.date, e.qty * (p.mrpPaise - p.proceedsPaise))
  }
  const dates = [...add.keys()].sort()
  const to = dates[dates.length - 1] > now ? dates[dates.length - 1] : now
  let run = 0
  return dateRange(dates[0], to).map((date) => ({ date, earned: (run += add.get(date) ?? 0) }))
}

/** Bookings requested and shelf fees paid per week (weeks end on `now`), oldest first. */
export function weeklyTrend(db: DB, weeks = 8, now = today()): { week: string; bookings: number; fees: number }[] {
  const out = Array.from({ length: weeks }, (_, i) => ({ week: addDays(now, -7 * (weeks - i) + 1), bookings: 0, fees: 0 }))
  const slot = (d: string) => {
    const back = diffDays(now, d)
    return back < 0 || back >= weeks * 7 ? -1 : weeks - 1 - Math.floor(back / 7)
  }
  for (const b of db.bookings) {
    const i = slot(b.createdAt.slice(0, 10))
    if (i >= 0) out[i].bookings++
  }
  for (const p of db.payments) {
    const i = slot(p.ts.slice(0, 10))
    if (i >= 0) out[i].fees += p.amountPaise
  }
  return out
}
