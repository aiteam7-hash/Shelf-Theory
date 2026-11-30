import type { Booking, DB, Photo, Product, Query, ReturnReq, Shelf, Store, StockKind } from './types.js'
import { addDays, dateRange, diffDays, fmtDate, rupees, today } from './format.js'

/* ---------- lookups ---------- */
export const byId = <T extends { id: string }>(list: T[], id: string | undefined) => list.find((x) => x.id === id)
export const storeOf = (db: DB, b: { storeId: string }) => byId(db.stores, b.storeId)!
export const productOf = (db: DB, b: { productId: string }) => byId(db.products, b.productId)!
export const shelfOf = (db: DB, b: { shelfId: string }) => byId(db.shelves, b.shelfId)!
export const supplierOf = (db: DB, b: { supplierId: string }) => byId(db.suppliers, b.supplierId)!

/* ---------- shelf capacity (shelf space vs packet inventory are distinct) ---------- */
export function maxFronts(shelfWidthCm: number, packWidthCm: number): number {
  if (packWidthCm <= 0) return 0
  return Math.max(0, Math.floor((shelfWidthCm + 1e-6) / packWidthCm))
}
export const MAX_VISIBLE = 5

/* ---------- stock (packet inventory) ---------- */
export interface StockSummary {
  delivered: number
  sold: number
  damaged: number
  returned: number
  settled: number
  remaining: number
  held: number
  sellable: number
}
export function openReturnFor(db: DB, bookingId: string): ReturnReq | undefined {
  return db.returns.find((r) => r.bookingId === bookingId && r.status !== 'completed')
}
export function stockSummary(db: DB, bookingId: string): StockSummary {
  const sum = (k: StockKind) => db.stock.filter((s) => s.bookingId === bookingId && s.kind === k).reduce((a, s) => a + s.qty, 0)
  const delivered = sum('delivered')
  const sold = sum('sold')
  const damaged = sum('damaged')
  const returned = sum('returned')
  const settled = sum('settled')
  const remaining = delivered - sold - damaged - returned - settled
  const held = db.returns.filter((r) => r.bookingId === bookingId && r.status !== 'completed').reduce((a, r) => a + r.qty, 0)
  return { delivered, sold, damaged, returned, settled, remaining, held, sellable: Math.max(0, remaining - held) }
}

/* ---------- money (integer paise) ---------- */
export function perDayCredit(feePaise: number, days: number): number {
  return Math.round(feePaise / Math.max(1, days))
}
export function creditedPaise(db: DB, bookingId: string): number {
  return db.queries.reduce((a, q) => (q.bookingId === bookingId && q.resolution?.action === 'credit' ? a + (q.resolution.amountPaise ?? 0) : a), 0)
}
export interface BookingMoney {
  fee: number
  credits: number
  netFee: number
  commission: number
  retailerFeeShare: number
  sold: number
  proceedsOwed: number
  retailerMargin: number
  retailerEarnings: number
}
export function bookingMoney(db: DB, b: Booking): BookingMoney {
  const p = productOf(db, b)
  const sold = stockSummary(db, b.id).sold
  const credits = creditedPaise(db, b.id)
  const netFee = b.feePaise - credits
  const commission = Math.round((netFee * b.commissionBps) / 10000)
  const retailerFeeShare = netFee - commission
  const proceedsOwed = sold * p.proceedsPaise
  const retailerMargin = sold * (p.mrpPaise - p.proceedsPaise)
  return { fee: b.feePaise, credits, netFee, commission, retailerFeeShare, sold, proceedsOwed, retailerMargin, retailerEarnings: retailerFeeShare + retailerMargin }
}
export function checkoutTotals(feePaise: number, commissionBps: number) {
  const commission = Math.round((feePaise * commissionBps) / 10000)
  return { fee: feePaise, commission, retailerShare: feePaise - commission, due: feePaise }
}

/* ---------- daily evidence ---------- */
export type DayState = 'verified' | 'review' | 'missing' | 'due' | 'credited' | 'extended' | 'upcoming'
export interface DayInfo {
  date: string
  state: DayState
  photo?: Photo
  query?: Query
}
export function photoFor(db: DB, bookingId: string, date: string): Photo | undefined {
  const list = db.photos.filter((p) => p.bookingId === bookingId && p.date === date)
  return list.sort((a, b) => a.ts.localeCompare(b.ts)).at(-1)
}
export function dayInfos(db: DB, b: Booking, now = today()): DayInfo[] {
  return dateRange(b.startDate, b.endDate).map((date) => {
    const query = db.queries.filter((q) => q.bookingId === b.id && q.date === date).at(-1)
    const photo = photoFor(db, b.id, date)
    let state: DayState
    if (query?.resolution?.action === 'credit') state = 'credited'
    else if (query?.resolution?.action === 'extend') state = 'extended'
    else if (photo) state = photo.assessment.outcome === 'visible' ? 'verified' : 'review'
    else if (date > now) state = 'upcoming'
    else if (date === now) state = 'due'
    else state = 'missing'
    return { date, state, photo, query }
  })
}
export const evidenceLabel: Record<DayState, string> = {
  verified: 'Verified',
  review: 'Under review',
  missing: 'Evidence missing',
  due: 'Photo due today',
  credited: 'Credited',
  extended: 'Day extended',
  upcoming: 'Upcoming',
}
export function evidenceSummary(db: DB, b: Booking) {
  const days = dayInfos(db, b).filter((d) => d.date <= today())
  const c = (s: DayState) => days.filter((d) => d.state === s).length
  return { verified: c('verified'), review: c('review'), missing: c('missing'), credited: c('credited'), extended: c('extended'), due: c('due'), total: days.length }
}

/* ---------- penalty days ---------- */
/**
 * The store keeps the packs one extra day for every trial day that has passed without a genuine, verified photo.
 * A day the marketplace team credited or extended is settled already and does not count; today can still be sent.
 */
export function penaltyDays(db: DB, b: Booking, now = today()): DayInfo[] {
  return dayInfos(db, b, now).filter((d) => d.date < now && d.state !== 'verified' && d.state !== 'credited' && d.state !== 'extended')
}
/** First day the store may hand unsold packs back: the last trial day, pushed back by the penalty days. */
export const returnOpensOn = (db: DB, b: Booking, now = today()) => addDays(b.endDate, penaltyDays(db, b, now).length)
/** Why a store cannot start a return yet, or null when it can. */
export function returnBlocked(db: DB, b: Booking, now = today()): string | null {
  const opens = returnOpensOn(db, b, now)
  if (now >= opens) return null
  const missed = penaltyDays(db, b, now)
  const wait = diffDays(opens, now)
  const why = missed.length ? ` ${missed.length} ${missed.length === 1 ? 'day has' : 'days have'} no verified shelf photo (${missed.map((d) => fmtDate(d.date)).join(', ')}), so the trial runs ${missed.length} ${missed.length === 1 ? 'day' : 'days'} longer.` : ''
  return `Returns open on ${fmtDate(opens)}, after the trial${why} Keep the packs on the shelf ${wait} more ${wait === 1 ? 'day' : 'days'}.`
}

/* ---------- booking helpers ---------- */
export const isLive = (b: Booking) => b.status === 'active'
export function bookingPhase(db: DB, b: Booking): string {
  const t = today()
  switch (b.status) {
    case 'requested': return 'Awaiting retailer'
    case 'approved': return 'Approved · awaiting payment'
    case 'confirmed': return b.startDate > t ? `Confirmed · starts ${fmtDate(b.startDate)}` : 'Confirmed · awaiting stock'
    case 'active': {
      const open = openReturnFor(db, b.id)
      if (open) return 'Return in progress'
      if (b.endDate < t) return 'Ended · reconcile stock'
      if (b.endDate === t) return 'Ends today'
      return `${diffDays(b.endDate, t)} days left`
    }
    case 'completed': return 'Completed'
    case 'declined': return 'Declined'
    default: return 'Cancelled'
  }
}
export function daysLeft(b: Booking): number {
  return diffDays(b.endDate, today())
}
export function shelfWindowOk(s: Shelf, start: string): boolean {
  const end = addDays(start, s.durationDays - 1)
  return start >= s.availableFrom && end <= s.availableUntil && start >= today()
}
export function shelfTitle(db: DB, s: Shelf) {
  return `${byId(db.stores, s.storeId)?.name ?? ''} · ${s.location}`
}

/* ---------- supplier ↔ shelf matching (deterministic, explained) ---------- */
export interface Match {
  supplierId: string
  productId: string
  score: number
  reasons: string[]
}
const words = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3)
export function matchSuppliers(db: DB, shelf: Shelf): Match[] {
  const store = byId(db.stores, shelf.storeId)!
  const out: Match[] = []
  for (const sup of db.suppliers) {
    let best: Match | undefined
    for (const p of db.products.filter((x) => x.supplierId === sup.id)) {
      let score = 0
      const reasons: string[] = []
      const wanted = new Set([...words(shelf.category), ...words(shelf.wanted)])
      const cat = words(p.category)
      if (cat.some((w) => wanted.has(w))) {
        score += 45
        reasons.push(`${p.category} is what this shelf asks for`)
      }
      const fits = maxFronts(shelf.widthCm, p.packWidthCm)
      if (fits >= 3) {
        score += 15
        reasons.push(`${p.packWidthCm} cm packs fit ${Math.min(fits, MAX_VISIBLE)} across ${shelf.widthCm} cm`)
      }
      if (p.qtyAvailable >= 30) {
        score += 15
        reasons.push(`${p.qtyAvailable} packs in stock for the trial`)
      }
      const past = db.bookings.filter((b) => b.supplierId === sup.id && ['active', 'completed', 'confirmed'].includes(b.status))
      const avg = past.length ? past.reduce((a, b) => a + b.feePaise, 0) / past.length : 0
      if (avg && shelf.feePaise <= avg * 1.3) {
        score += 15
        reasons.push(`Fee is in line with the ${rupees(Math.round(avg))} average they pay`)
      }
      const here = past.some((b) => byId(db.stores, b.storeId)?.neighbourhood === store.neighbourhood)
      if (!here) {
        score += 10
        reasons.push(`New neighbourhood for them: ${store.neighbourhood}`)
      }
      if (!best || score > best.score) best = { supplierId: sup.id, productId: p.id, score: Math.min(100, score), reasons }
    }
    if (best && best.score >= 25) out.push(best)
  }
  return out.sort((a, b) => b.score - a.score)
}

/* ---------- performance ---------- */
export interface PerfRow {
  bookingId: string
  storeId: string
  store: string
  neighbourhood: string
  status: Booking['status']
  delivered: number
  sold: number
  sellThrough: number
  soldVerified: number
  netFee: number
  costPerUnit: number | null
  contribution: number | null
  daysElapsed: number
  early: boolean
}
export function perfRows(db: DB, productId: string): PerfRow[] {
  const p = byId(db.products, productId)
  if (!p) return []
  return db.bookings
    .filter((b) => b.productId === productId && (b.status === 'active' || b.status === 'completed'))
    .map((b) => {
      const st = storeOf(db, b)
      const s = stockSummary(db, b.id)
      const m = bookingMoney(db, b)
      const verified = new Set(dayInfos(db, b).filter((d) => d.state === 'verified').map((d) => d.date))
      const soldVerified = db.stock.filter((e) => e.bookingId === b.id && e.kind === 'sold' && verified.has(e.date)).reduce((a, e) => a + e.qty, 0)
      const daysElapsed = Math.max(1, Math.min(diffDays(today(), b.startDate) + 1, diffDays(b.endDate, b.startDate) + 1))
      return {
        bookingId: b.id,
        storeId: st.id,
        store: st.name,
        neighbourhood: st.neighbourhood,
        status: b.status,
        delivered: s.delivered,
        sold: s.sold,
        sellThrough: s.delivered ? s.sold / s.delivered : 0,
        soldVerified,
        netFee: m.netFee,
        costPerUnit: s.sold ? Math.round(m.netFee / s.sold) : null,
        contribution: p.costPaise != null ? s.sold * (p.proceedsPaise - p.costPaise) - m.netFee : null,
        daysElapsed,
        early: b.status === 'active' && (daysElapsed < 7 || s.sold < 20),
      }
    })
}
export interface Insight {
  id: string
  text: string
  bookingIds: string[]
  early: boolean
}
export function insightsFor(rows: PerfRow[], productName: string): Insight[] {
  const out: Insight[] = []
  if (rows.length < 2) {
    if (rows.length === 1) out.push({ id: 'one', text: `Only ${rows[0].neighbourhood} has run ${productName} so far. Run it in a second neighbourhood before comparing.`, bookingIds: [rows[0].bookingId], early: true })
    return out
  }
  const most = [...rows].sort((a, b) => b.sold - a.sold)[0]
  const cheapest = [...rows].filter((r) => r.costPerUnit != null).sort((a, b) => a.costPerUnit! - b.costPerUnit!)[0]
  const best = [...rows].sort((a, b) => b.sellThrough - a.sellThrough)[0]
  const tag = (r: PerfRow) => (r.early ? ' This is an early signal; the trial is still running.' : '')
  out.push({ id: 'most', text: `${most.neighbourhood} sold the most packets (${most.sold}).${tag(most)}`, bookingIds: [most.bookingId], early: most.early })
  if (cheapest) out.push({ id: 'cost', text: `${cheapest.neighbourhood} had the lowest shelf cost per packet sold (${rupees(cheapest.costPerUnit!)}).${tag(cheapest)}`, bookingIds: [cheapest.bookingId], early: cheapest.early })
  if (best.bookingId !== most.bookingId)
    out.push({ id: 'st', text: `${best.neighbourhood} sold through ${(best.sellThrough * 100).toFixed(0)}% of its stock, the highest rate.${tag(best)}`, bookingIds: [best.bookingId], early: best.early })
  const done = rows.filter((r) => r.status === 'completed' && r.sellThrough >= 0.8)
  for (const r of done) {
    const c = r.contribution
    const tail = c == null ? '' : c > 0 ? ` and ${rupees(c)} contribution after the shelf fee` : `, though the shelf fee still exceeds the margin on those sales by ${rupees(-c)}`
    out.push({ id: 'renew-' + r.bookingId, text: `${r.neighbourhood} is a renewal candidate: ${r.sold} of ${r.delivered} packs sold (${(r.sellThrough * 100).toFixed(0)}%)${tail}. ${c != null && c <= 0 ? 'Renew if repeat demand matters more than this trial’s margin, or ask for a shorter trial.' : 'Renew to keep the position.'}`, bookingIds: [r.bookingId], early: false })
  }
  const weak = rows.filter((r) => r.status === 'completed' && r.sellThrough < 0.6)
  for (const r of weak) out.push({ id: 'weak-' + r.bookingId, text: `${r.neighbourhood} sold ${r.sold} of ${r.delivered}. Consider a different shelf position before renewing. This describes the store, not individual shoppers.`, bookingIds: [r.bookingId], early: false })
  return out
}

/* ---------- retailer assistant (rule-based, validated against recorded data) ---------- */
export type Step = { type: 'sale'; qty: number; date: string } | { type: 'return'; qty: number } | { type: 'damage'; qty: number; reason: string }
export interface Check {
  label: string
  recorded: string
  stated: string
  ok: boolean
}
export interface Plan {
  kind: 'error' | 'ask' | 'proposal'
  message: string
  options?: { bookingId: string; label: string }[]
  bookingId?: string
  steps?: Step[]
  checks?: Check[]
  blocked?: string
}
export function parseAssistant(db: DB, storeId: string, text: string, chosen?: string): Plan {
  const lower = text.toLowerCase().replace(/,/g, '')
  if (!lower.trim()) return { kind: 'error', message: 'Type what happened, for example “I sold 5 packets of banana chips today”.' }
  const active = db.bookings.filter((b) => b.storeId === storeId && b.status === 'active')
  let cands = active
  if (chosen) cands = active.filter((b) => b.id === chosen)
  else {
    const named = active.filter((b) => {
      const p = productOf(db, b)
      const keys = [p.category, p.name, p.variant, ...words(p.name)].map((k) => k.toLowerCase()).filter(Boolean)
      return keys.some((k) => k.length > 3 && lower.includes(k)) || (lower.includes('banana') && p.category.toLowerCase().includes('banana')) || (lower.includes('cookie') && p.category.toLowerCase().includes('cookie'))
    })
    const mentions = /banana|chips|cookie|choco|velvet|crumbly|malabar|packet|pack|trial/.test(lower)
    if (named.length) cands = named
    else if (mentions && /banana|cookie|choco|velvet/.test(lower)) return { kind: 'error', message: 'I could not find an active trial for that product at this store.' }
    if (/ends? today|ending today/.test(lower)) {
      const t = cands.filter((b) => b.endDate === today())
      if (t.length) cands = t
    }
  }
  if (!cands.length) return { kind: 'error', message: 'There is no active trial at this store to update.' }
  if (cands.length > 1)
    return {
      kind: 'ask',
      message: 'Two trials match. Which one do you mean?',
      options: cands.map((b) => ({ bookingId: b.id, label: `${productOf(db, b).name} · ${supplierOf(db, b).name} · ends ${fmtDate(b.endDate)}` })),
    }
  const b = cands[0]
  const s = stockSummary(db, b.id)
  const wantsReturn = /\breturn/.test(lower)
  const total = lower.match(/sold\s+(\d+)\s*(?:[a-z]+\s+){0,2}(?:in total|total|altogether|overall)/) ?? lower.match(/(?:in total|total|altogether)\D{0,12}(\d+)/)
  const addToday = total ? null : lower.match(/sold\s+(\d+)/)
  const left = lower.match(/(\d+)\s*(?:[a-z]+\s+){0,2}(?:left|remaining|remain|in stock|unsold)/)
  const dmg = lower.match(/(\d+)\s*(?:[a-z]+\s+){0,2}(?:damaged|broken|crushed|spoilt|spoiled)/)
  const steps: Step[] = []
  const checks: Check[] = []
  let blocked: string | undefined
  let sold = s.sold
  let damaged = s.damaged
  if (openReturnFor(db, b.id)) blocked = 'A return is already open for this trial. Finish it before recording more changes.'
  if (wantsReturn) blocked ??= returnBlocked(db, b) ?? undefined
  if (total) {
    const stated = Number(total[1])
    const delta = stated - s.sold
    checks.push({ label: 'Units sold', recorded: String(s.sold), stated: String(stated), ok: delta >= 0 })
    if (delta < 0) blocked ??= `You said ${stated} sold in total but ${s.sold} are already recorded. Sales cannot be reduced here.`
    if (delta > 0) {
      steps.push({ type: 'sale', qty: delta, date: today() })
      sold += delta
    }
  } else if (addToday) {
    const q = Number(addToday[1])
    steps.push({ type: 'sale', qty: q, date: today() })
    sold += q
  }
  if (dmg) {
    const q = Number(dmg[1])
    steps.push({ type: 'damage', qty: q, reason: 'Damaged (reported through assistant)' })
    damaged += q
  }
  const remainingAfter = s.delivered - sold - damaged - s.returned - s.settled
  if (remainingAfter < 0) blocked ??= `That would sell or damage more than was delivered (${s.delivered}). Check the numbers.`
  if (left) {
    const stated = Number(left[1])
    checks.push({ label: 'Units remaining', recorded: String(remainingAfter), stated: String(stated), ok: stated === remainingAfter })
    if (stated !== remainingAfter) blocked ??= `Delivered ${s.delivered} − sold ${sold} − damaged ${damaged} leaves ${remainingAfter}, not ${stated}. Correct the message or record damaged stock first.`
  }
  checks.unshift({ label: 'Units delivered', recorded: String(s.delivered), stated: '—', ok: true })
  if (wantsReturn) {
    if (remainingAfter <= 0) blocked ??= 'There is no stock left to return.'
    else steps.push({ type: 'return', qty: remainingAfter })
  }
  if (!steps.length && !blocked) return { kind: 'error', message: `Nothing to change. ${productOf(db, b).name} has ${s.sold} sold and ${s.remaining} remaining on record.` }
  return { kind: 'proposal', message: 'Check this before I change anything.', bookingId: b.id, steps, checks, blocked }
}

export function storeLabel(st: Store) {
  return `${st.name}, ${st.neighbourhood}`
}
export function productLabel(p: Product) {
  return `${p.name}${p.variant ? ' — ' + p.variant : ''} · ${p.packSize}`
}
