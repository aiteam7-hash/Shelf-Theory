// Scores and alerts computed from the recorded data (stock ledger, daily photos, queries, listings). They need no model,
// so they are the same with or without Gemini; only their wording can be rewritten by it (see write() in ./index).
import type { Booking, DB, Shelf } from '../types'
import { byId, dayInfos, matchSuppliers, productOf, stockSummary, storeOf } from '../logic'
import { dateRange, diffDays, fmtDate, today } from '../format'

const clamp = (v: number, lo = 0, hi = 100) => Math.round(Math.min(hi, Math.max(lo, v)))
const footfallOf = (s: string) => Number(s.match(/\d+/)?.[0] ?? 0)

export interface MatchScore {
  score: number
  reasons: string[]
  productId?: string
}

/**
 * How well a shelf suits a brand: the listing match from logic.ts (category, fit, stock, fee, new area) plus where the
 * shelf sits and how busy the store is. For a visitor with no brand, the best match across all brands.
 */
export function matchScore(db: DB, shelf: Shelf, supplierId?: string): MatchScore {
  const store = byId(db.stores, shelf.storeId)
  const all = matchSuppliers(db, shelf)
  const m = supplierId ? all.find((x) => x.supplierId === supplierId) : all[0]
  const reasons = [...(m?.reasons ?? [])]
  let score = m?.score ?? 30
  const where = `${shelf.title} ${shelf.location}`.toLowerCase()
  if (/eye.?level/.test(where)) (score += 8), reasons.unshift('Eye level')
  if (/counter|billing|checkout/.test(where)) (score += 6), reasons.unshift('Next to the billing counter')
  if (/entrance|door|window/.test(where)) (score += 4), reasons.unshift('At the entrance')
  if (/tea/.test(`${where} ${store?.about ?? ''}`.toLowerCase())) reasons.push('Near tea-time buyers')
  const ff = footfallOf(store?.footfall ?? '')
  if (ff >= 350) (score += 6), reasons.push(`Footfall high: ${ff} bills a day`)
  else if (ff >= 250) (score += 3), reasons.push(`Steady footfall: ${ff} bills a day`)
  return { score: clamp(score, 20, 99), reasons: [...new Set(reasons)].slice(0, 6), productId: m?.productId }
}

export interface Health {
  score: number
  label: 'Healthy' | 'Watch' | 'At risk'
  reason: string
}

/** A running trial's health: daily photos kept, sell-through against how far the trial has run, and open disputes. */
export function trialHealth(db: DB, b: Booking, now = today()): Health {
  const days = dayInfos(db, b, now).filter((d) => d.date <= now)
  const s = stockSummary(db, b.id)
  if (!days.length) return { score: 70, label: 'Watch', reason: `Starts ${fmtDate(b.startDate)}; nothing to score yet.` }
  const kept = days.filter((d) => d.state === 'verified' || d.state === 'credited' || d.state === 'extended').length
  const missing = days.filter((d) => d.state === 'missing').length
  const photoPct = kept / days.length
  const elapsed = Math.min(1, days.length / b.durationDays)
  const sellPct = s.delivered ? s.sold / s.delivered : 0
  // on pace = sold at least the share of stock that the elapsed share of the trial suggests
  const pace = elapsed ? Math.min(1.2, sellPct / elapsed) : 1
  const open = db.queries.filter((q) => q.bookingId === b.id && q.status === 'open').length
  const score = clamp(photoPct * 45 + Math.min(1, pace) * 45 + 10 - open * 8 - missing * 4)
  const label = score >= 70 ? 'Healthy' : score >= 50 ? 'Watch' : 'At risk'
  const reason =
    missing > 0
      ? `${missing} ${missing === 1 ? 'day' : 'days'} without a shelf photo; ${s.sold} of ${s.delivered} packs sold.`
      : open > 0
        ? `${open} open ${open === 1 ? 'query' : 'queries'} on the photos; ${s.sold} of ${s.delivered} sold.`
        : pace >= 0.9
          ? `Every photo in and ${s.sold} of ${s.delivered} packs sold, on pace for the trial length.`
          : `Photos are in, but ${s.sold} of ${s.delivered} sold is behind pace for day ${days.length} of ${b.durationDays}.`
  return { score, label, reason }
}

/** Packs sold per day of the trial, from the stock ledger. */
export function dailySales(db: DB, b: Booking, now = today()): { date: string; sold: number }[] {
  const end = b.endDate < now ? b.endDate : now
  if (end < b.startDate) return []
  return dateRange(b.startDate, end).map((date) => ({ date, sold: db.stock.filter((x) => x.bookingId === b.id && x.kind === 'sold' && x.date === date).reduce((a, x) => a + x.qty, 0) }))
}

export interface RenewForecast {
  recommend: boolean
  expected: number
  series: number[]
  facts: string
  reason: string
}

/** Next month at this shelf if the trial is renewed: the recorded daily sales rate carried over 30 days. */
export function renewForecast(db: DB, b: Booking, now = today()): RenewForecast {
  const series = dailySales(db, b, now).map((d) => d.sold)
  const sold = series.reduce((a, n) => a + n, 0)
  const rate = series.length ? sold / series.length : 0
  const expected = Math.round(rate * 30)
  const s = stockSummary(db, b.id)
  const sellPct = s.delivered ? s.sold / s.delivered : 0
  const recommend = sellPct >= 0.45 || rate >= 1.5
  const store = storeOf(db, b)
  const product = productOf(db, b)
  const facts = `${product.name} at ${store.name}, ${store.neighbourhood}. ${s.sold} of ${s.delivered} packs sold in ${series.length} days (${(rate).toFixed(1)} a day). ${diffDays(b.endDate, now)} days left. Carried over 30 days: about ${expected} packs.`
  const reason = recommend
    ? `${s.sold} of ${s.delivered} packs sold at ${rate.toFixed(1)} a day; at that rate a 30-day renewal moves about ${expected} packs.`
    : `Only ${s.sold} of ${s.delivered} sold (${rate.toFixed(1)} a day). Try a different position or a shorter trial before renewing.`
  return { recommend, expected, series, facts, reason }
}

export interface Alert {
  id: string
  kind: 'photo' | 'stock' | 'dispute' | 'ending'
  text: string
  bookingId: string
}

/** What needs attention today across one brand's or one store's running trials. */
export function anomalies(db: DB, who: { supplierId?: string; storeId?: string }, now = today()): Alert[] {
  const mine = db.bookings.filter((b) => b.status === 'active' && (who.supplierId ? b.supplierId === who.supplierId : who.storeId ? b.storeId === who.storeId : true))
  const out: Alert[] = []
  for (const b of mine) {
    const store = storeOf(db, b).name
    const product = productOf(db, b).name
    const days = dayInfos(db, b, now)
    const todayInfo = days.find((d) => d.date === now)
    if (todayInfo?.state === 'due') out.push({ id: `photo-${b.id}`, kind: 'photo', text: `Photo missing today: ${product} at ${store}`, bookingId: b.id })
    const review = days.filter((d) => d.state === 'review' && !d.query)
    if (review.length) out.push({ id: `stock-${b.id}`, kind: 'stock', text: `Stock count does not match the photo on ${fmtDate(review.at(-1)!.date)}: ${product} at ${store}`, bookingId: b.id })
    const missed = days.filter((d) => d.state === 'missing' && !d.query)
    if (missed.length) out.push({ id: `dispute-${b.id}`, kind: 'dispute', text: `Dispute suggested: ${missed.length} ${missed.length === 1 ? 'day' : 'days'} with no photo at ${store}`, bookingId: b.id })
    const left = diffDays(b.endDate, now)
    if (left >= 0 && left <= 2) out.push({ id: `ending-${b.id}`, kind: 'ending', text: `${product} at ${store} ends ${left === 0 ? 'today' : `in ${left} ${left === 1 ? 'day' : 'days'}`}`, bookingId: b.id })
  }
  return out
}

/** Packs left on the shelf on a date (delivered minus sold, damaged, returned up to that day). */
export function packsOnShelf(db: DB, bookingId: string, date: string) {
  let n = 0
  for (const x of db.stock.filter((s) => s.bookingId === bookingId && s.date <= date)) n += x.kind === 'delivered' ? x.qty : x.kind === 'settled' ? 0 : -x.qty
  return Math.max(0, n)
}

/** "4 packs fewer than 26 Nov": the recorded difference between two photo days. */
export function photoDiff(db: DB, bookingId: string, before: string, after: string): string {
  const a = packsOnShelf(db, bookingId, before)
  const b = packsOnShelf(db, bookingId, after)
  const d = b - a
  if (d === 0) return `Same ${b} packs as ${fmtDate(before)}`
  return `${Math.abs(d)} ${Math.abs(d) === 1 ? 'pack' : 'packs'} ${d < 0 ? 'fewer' : 'more'} than ${fmtDate(before)} (${a} → ${b})`
}
