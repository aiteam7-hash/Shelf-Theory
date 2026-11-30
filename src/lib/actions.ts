import type { Assessment, Booking, DB, Product, Result, Role, Shelf, StockKind } from './types.js'
import { addDays, nowIso, rupees, today, uid, diffDays } from './format.js'
import {
  MAX_VISIBLE,
  byId,
  creditedPaise,
  dayInfos,
  maxFronts,
  openReturnFor,
  perDayCredit,
  productOf,
  returnBlocked,
  shelfWindowOk,
  stockSummary,
} from './logic.js'

const fail = (error: string): Result<any> => ({ ok: false, error })
const ok = <T,>(data?: T): Result<T> => ({ ok: true, data })

export function log(db: DB, text: string, bookingId?: string) {
  db.activity.unshift({ id: uid('act'), ts: nowIso(), text, bookingId })
  db.activity = db.activity.slice(0, 200)
}

/* ---------- booking lifecycle ---------- */
export interface RequestArgs {
  shelfId: string
  supplierId: string
  productId: string
  facings: number
  qty: number
  startDate: string
  note?: string
}
export function requestBooking(db: DB, a: RequestArgs): Result<string> {
  const shelf = byId(db.shelves, a.shelfId)
  const product = byId(db.products, a.productId)
  if (!shelf || shelf.status !== 'open') return fail('This shelf is no longer open for requests.')
  if (!product || product.supplierId !== a.supplierId) return fail('Choose one of your own products.')
  const fit = Math.min(MAX_VISIBLE, maxFronts(shelf.widthCm, product.packWidthCm))
  if (!Number.isInteger(a.facings) || a.facings < 1 || a.facings > fit) return fail(`Only ${fit} packs fit across this shelf.`)
  if (!Number.isInteger(a.qty) || a.qty < a.facings) return fail('Trial quantity must be at least the number of visible packs.')
  if (a.qty > product.qtyAvailable) return fail(`You only have ${product.qtyAvailable} packs available.`)
  if (!shelfWindowOk(shelf, a.startDate)) return fail('Pick a start date inside the shelf’s available window.')
  const dup = db.bookings.find((b) => b.shelfId === a.shelfId && b.supplierId === a.supplierId && ['requested', 'approved'].includes(b.status))
  if (dup) return { ok: true, data: dup.id, error: 'You already have an open request for this shelf.' }
  const b: Booking = {
    id: uid('bk'),
    shelfId: shelf.id,
    storeId: shelf.storeId,
    supplierId: a.supplierId,
    productId: product.id,
    facings: a.facings,
    qty: a.qty,
    startDate: a.startDate,
    endDate: addDays(a.startDate, shelf.durationDays - 1),
    durationDays: shelf.durationDays,
    status: 'requested',
    feePaise: shelf.feePaise,
    commissionBps: 1000,
    createdAt: nowIso(),
    note: a.note,
  }
  db.bookings.unshift(b)
  log(db, `${byId(db.suppliers, a.supplierId)?.name} requested ${shelf.location} at ${byId(db.stores, shelf.storeId)?.name}`, b.id)
  return ok(b.id)
}

export function respondRequest(db: DB, bookingId: string, approve: boolean): Result {
  const b = byId(db.bookings, bookingId)
  if (!b) return fail('Booking not found.')
  if (b.status !== 'requested') return fail('This request has already been answered.')
  const shelf = byId(db.shelves, b.shelfId)!
  if (approve && shelf.status !== 'open') return fail('This shelf is already booked.')
  b.status = approve ? 'approved' : 'declined'
  log(db, `${byId(db.stores, b.storeId)?.name} ${approve ? 'approved' : 'declined'} the request from ${byId(db.suppliers, b.supplierId)?.name}`, b.id)
  return ok()
}

export function payBooking(db: DB, bookingId: string): Result<string> {
  const b = byId(db.bookings, bookingId)
  if (!b) return fail('Booking not found.')
  if (b.paymentId) return { ok: true, data: b.paymentId } // idempotent: refresh or double click
  if (b.status !== 'approved') return fail('This booking is not waiting for payment.')
  const p = byId(db.products, b.productId)!
  if (b.qty > p.qtyAvailable) return fail('Not enough packs available. Edit the product quantity first.')
  const shelf = byId(db.shelves, b.shelfId)!
  if (shelf.status !== 'open') return fail('This shelf was booked by someone else.')
  const id = uid('pay')
  db.payments.push({ id, bookingId, amountPaise: b.feePaise, method: 'simulated', status: 'succeeded', receiptNo: 'SL-' + id.slice(-6).toUpperCase(), ts: nowIso() })
  b.paymentId = id
  b.status = 'confirmed'
  p.qtyAvailable -= b.qty
  shelf.status = 'booked'
  for (const o of db.bookings) if (o.id !== b.id && o.shelfId === b.shelfId && ['requested', 'approved'].includes(o.status)) o.status = 'declined'
  log(db, `Booking confirmed: ${p.name} at ${byId(db.stores, b.storeId)?.name} (demo payment ${rupees(b.feePaise)})`, b.id)
  return ok(id)
}

export function confirmStock(db: DB, bookingId: string, qty: number): Result {
  const b = byId(db.bookings, bookingId)
  if (!b) return fail('Booking not found.')
  if (b.status !== 'confirmed') return fail('Stock can only be confirmed for a paid booking.')
  if (!Number.isInteger(qty) || qty <= 0 || qty > b.qty) return fail(`Enter a quantity between 1 and ${b.qty}.`)
  b.status = 'active'
  db.stock.push({ id: uid('st'), bookingId, date: today(), kind: 'delivered', qty, by: 'retailer', ts: nowIso() })
  const p = byId(db.products, b.productId)!
  p.qtyAvailable += b.qty - qty
  // trial runs from the day stock arrived if it was late
  if (today() > b.startDate) {
    b.startDate = today()
    b.endDate = addDays(b.startDate, b.durationDays - 1)
  }
  log(db, `${byId(db.stores, b.storeId)?.name} confirmed ${qty} packs of ${p.name} received`, b.id)
  return ok()
}

/* ---------- stock movements ---------- */
function addStock(db: DB, bookingId: string, kind: StockKind, qty: number, date: string, by: any, extra: { reason?: string; note?: string } = {}): Result {
  const b = byId(db.bookings, bookingId)
  if (!b || b.status !== 'active') return fail('Stock can only be recorded against an active trial.')
  if (!Number.isInteger(qty) || qty <= 0) return fail('Enter a whole number greater than zero.')
  const s = stockSummary(db, bookingId)
  if (qty > s.sellable) return fail(s.held ? `Only ${s.sellable} packs are available; ${s.held} are held for a return.` : `Only ${s.sellable} packs remain. Stock cannot go negative.`)
  if (date > today()) return fail('You cannot record movements for a future date.')
  if (date < b.startDate) return fail('That date is before the trial started.')
  db.stock.push({ id: uid('st'), bookingId, date, kind, qty, by, ts: nowIso(), ...extra })
  return ok()
}
export function recordSale(db: DB, bookingId: string, qty: number, date = today(), by: any = 'retailer'): Result {
  const r = addStock(db, bookingId, 'sold', qty, date, by)
  if (r.ok) {
    const b = byId(db.bookings, bookingId)!
    log(db, `${qty} × ${productOf(db, b).name} sold at ${byId(db.stores, b.storeId)?.name}`, bookingId)
  }
  return r
}
export function recordDamage(db: DB, bookingId: string, qty: number, reason: string, date = today(), by: any = 'retailer'): Result {
  if (!reason.trim()) return fail('Say what happened to the damaged packs.')
  const r = addStock(db, bookingId, 'damaged', qty, date, by, { reason: reason.trim() })
  if (r.ok) {
    const b = byId(db.bookings, bookingId)!
    log(db, `${qty} × ${productOf(db, b).name} recorded damaged: ${reason.trim()}`, bookingId)
  }
  return r
}

/* ---------- photo evidence ---------- */
export function addPhoto(db: DB, a: { bookingId: string; imageUrl: string; hash: string; date?: string; assessment: Assessment }): Result<string> {
  const b = byId(db.bookings, a.bookingId)
  if (!b || b.status !== 'active') return fail('Photos can only be added to an active trial.')
  const date = a.date ?? today()
  if (date < b.startDate || date > b.endDate) return fail('That date is outside the trial.')
  const id = uid('ph')
  db.photos.push({ id, bookingId: b.id, productId: b.productId, date, ts: nowIso(), imageUrl: a.imageUrl, hash: a.hash, assessment: a.assessment })
  log(db, `Shelf photo for ${date} added at ${byId(db.stores, b.storeId)?.name}`, b.id)
  return ok(id)
}
export function reviewPhoto(db: DB, photoId: string, outcome: Assessment['outcome'], reason: string): Result {
  const p = byId(db.photos, photoId)
  if (!p) return fail('Photo not found.')
  if (!reason.trim()) return fail('Add a one-sentence reason.')
  p.assessment = { outcome, reason: reason.trim(), origin: 'manual' }
  log(db, `Admin reviewed the ${p.date} photo: ${outcome.replace('_', ' ')}`, p.bookingId)
  return ok()
}

/* ---------- queries / disputes ---------- */
export function openQuery(db: DB, a: { bookingId: string; date: string; text: string; by: Role }): Result<string> {
  const b = byId(db.bookings, a.bookingId)
  if (!b) return fail('Booking not found.')
  const day = dayInfos(db, b).find((d) => d.date === a.date)
  if (!day || day.state !== 'missing') return fail('Queries can be raised on days with missing evidence.')
  if (db.queries.some((q) => q.bookingId === b.id && q.date === a.date && q.status === 'open')) return fail('A query is already open for this day.')
  if (!a.text.trim()) return fail('Write a short message.')
  const id = uid('qr')
  db.queries.push({ id, bookingId: b.id, date: a.date, status: 'open', createdAt: nowIso(), messages: [{ by: a.by, text: a.text.trim(), ts: nowIso() }] })
  log(db, `Query opened for ${a.date} at ${byId(db.stores, b.storeId)?.name}`, b.id)
  return ok(id)
}
export function replyQuery(db: DB, a: { queryId: string; by: Role; text: string; photoId?: string }): Result {
  const q = byId(db.queries, a.queryId)
  if (!q) return fail('Query not found.')
  if (q.status !== 'open') return fail('This query is closed.')
  if (!a.text.trim() && !a.photoId) return fail('Write a reply or attach a photo.')
  q.messages.push({ by: a.by, text: a.text.trim(), ts: nowIso(), photoId: a.photoId })
  return ok()
}
export function resolveQuery(db: DB, a: { queryId: string; action: 'credit' | 'extend' | 'dismiss'; reason: string }): Result {
  const q = byId(db.queries, a.queryId)
  if (!q) return fail('Query not found.')
  if (q.status !== 'open') return fail('Already resolved.')
  if (!a.reason.trim()) return fail('Add a reason for the record.')
  const b = byId(db.bookings, q.bookingId)!
  const sameDay = db.queries.find((o) => o.id !== q.id && o.bookingId === q.bookingId && o.date === q.date && o.resolution && o.resolution.action !== 'dismiss')
  if (a.action !== 'dismiss' && sameDay) return fail(`This day already has a ${sameDay.resolution!.action}. A day cannot be both credited and extended.`)
  if (a.action === 'credit') {
    const per = perDayCredit(b.feePaise, b.durationDays)
    const room = b.feePaise - creditedPaise(db, b.id)
    const amount = Math.min(per, room)
    if (amount <= 0) return fail('The booking fee is already fully credited.')
    q.resolution = { action: 'credit', reason: a.reason.trim(), amountPaise: amount, ts: nowIso() }
  } else if (a.action === 'extend') {
    q.resolution = { action: 'extend', reason: a.reason.trim(), ts: nowIso() }
    b.endDate = addDays(b.endDate, 1)
  } else q.resolution = { action: 'dismiss', reason: a.reason.trim(), ts: nowIso() }
  q.status = 'resolved'
  q.messages.push({ by: 'admin', text: `Admin ${a.action === 'dismiss' ? 'dismissed the query' : a.action === 'credit' ? `credited ${rupees(q.resolution!.amountPaise!)}` : 'extended the trial by a day'}: ${a.reason.trim()}`, ts: nowIso() })
  log(db, `Query for ${q.date} resolved: ${a.action}`, b.id)
  return ok()
}

/* ---------- returns ---------- */
export function requestReturn(db: DB, a: { bookingId: string; qty: number; mode?: 'return' | 'settle'; by: Role }): Result<string> {
  const b = byId(db.bookings, a.bookingId)
  if (!b || b.status !== 'active') return fail('Returns can only be started on an active trial.')
  if (openReturnFor(db, b.id)) return fail('A return is already open for this trial.')
  // the store hands packs back only after the trial, plus a day for every day without a verified photo
  if (a.by === 'retailer') {
    const blocked = returnBlocked(db, b)
    if (blocked) return fail(blocked)
  }
  const s = stockSummary(db, b.id)
  if (!Number.isInteger(a.qty) || a.qty <= 0 || a.qty > s.sellable) return fail(`You can return between 1 and ${s.sellable} packs.`)
  const mode = a.mode ?? 'return'
  const p = productOf(db, b)
  const id = uid('rt')
  db.returns.push({ id, bookingId: b.id, qty: a.qty, mode, status: 'requested', requestedBy: a.by, createdAt: nowIso(), settleAmountPaise: mode === 'settle' ? a.qty * p.proceedsPaise : undefined })
  log(db, `${byId(db.stores, b.storeId)?.name} started a ${mode === 'settle' ? 'settlement' : 'return'} of ${a.qty} × ${p.name}`, b.id)
  return ok(id)
}
export function ackReturn(db: DB, id: string): Result {
  const r = byId(db.returns, id)
  if (!r) return fail('Return not found.')
  if (r.status !== 'requested' && r.status !== 'disputed') return fail('Already accepted.')
  r.status = 'acknowledged'
  log(db, 'The brand accepted the return after checking the photo report', r.bookingId)
  return ok()
}
/** The brand does not accept the return as asked; the marketplace team decides with the photo report. */
export function disputeReturn(db: DB, id: string, text: string): Result {
  const r = byId(db.returns, id)
  if (!r) return fail('Return not found.')
  if (r.status !== 'requested') return fail('Only a new return request can be disputed.')
  if (!text.trim()) return fail('Say what is wrong, in a sentence.')
  r.status = 'disputed'
  r.dispute = { text: text.trim(), ts: nowIso() }
  log(db, `The brand disputed the return: ${text.trim()}`, r.bookingId)
  return ok()
}
export function confirmReturn(db: DB, id: string, qty: number): Result {
  const r = byId(db.returns, id)
  if (!r) return fail('Return not found.')
  if (r.status === 'completed') return fail('Already completed. Units are only closed once.')
  if (!Number.isInteger(qty) || qty <= 0 || qty > r.qty) return fail(`Confirm between 1 and ${r.qty} packs.`)
  const b = byId(db.bookings, r.bookingId)!
  const kind: StockKind = r.mode === 'settle' ? 'settled' : 'returned'
  db.stock.push({ id: uid('st'), bookingId: b.id, date: today(), kind, qty, by: 'supplier', ts: nowIso(), note: r.mode === 'settle' ? `Settled at ${rupees(byId(db.products, b.productId)!.proceedsPaise)} each` : undefined })
  r.status = 'completed'
  r.confirmedQty = qty
  r.completedAt = nowIso()
  if (r.mode === 'settle') r.settleAmountPaise = qty * byId(db.products, b.productId)!.proceedsPaise
  if (stockSummary(db, b.id).remaining === 0) {
    b.status = 'completed'
    const shelf = byId(db.shelves, b.shelfId)!
    shelf.status = 'open'
    shelf.availableFrom = addDays(today() > b.endDate ? today() : b.endDate, 1)
    shelf.availableUntil = addDays(shelf.availableFrom, 60)
  }
  log(db, `${qty} packs ${r.mode === 'settle' ? 'settled' : 'returned'} and closed`, b.id)
  return ok()
}

/* ---------- catalogue ---------- */
export function saveProduct(db: DB, p: Product): Result {
  if (!p.name.trim()) return fail('Product name is required.')
  if (!(p.mrpPaise > 0) || !(p.proceedsPaise > 0)) return fail('Prices must be greater than zero.')
  if (p.proceedsPaise >= p.mrpPaise) return fail('Supplier proceeds must be lower than MRP; the retailer keeps the difference.')
  if (!(p.packWidthCm >= 4 && p.packWidthCm <= 40)) return fail('Pack width should be between 4 and 40 cm.')
  if (!(p.qtyAvailable >= 0)) return fail('Quantity cannot be negative.')
  const i = db.products.findIndex((x) => x.id === p.id)
  if (i >= 0) db.products[i] = p
  else db.products.push(p)
  return ok()
}
export function saveShelf(db: DB, s: Shelf): Result {
  if (!s.title.trim() || !s.location.trim()) return fail('Add a title and shelf location.')
  if (!(s.widthCm >= 20) || !(s.feePaise > 0) || !(s.durationDays >= 3)) return fail('Check width (≥ 20 cm), fee and duration (≥ 3 days).')
  if (s.availableUntil < addDays(s.availableFrom, s.durationDays - 1)) return fail('Available window is shorter than the trial.')
  const i = db.shelves.findIndex((x) => x.id === s.id)
  if (i >= 0) db.shelves[i] = s
  else db.shelves.unshift(s)
  return ok()
}
export function inviteSupplier(db: DB, shelfId: string, supplierId: string): Result {
  if (db.invites.some((i) => i.shelfId === shelfId && i.supplierId === supplierId && i.status === 'sent')) return fail('Already invited.')
  db.invites.push({ id: uid('inv'), shelfId, supplierId, ts: nowIso(), status: 'sent' })
  const sh = byId(db.shelves, shelfId)!
  log(db, `${byId(db.stores, sh.storeId)?.name} invited ${byId(db.suppliers, supplierId)?.name} to apply`)
  return ok()
}
export function requestRestock(db: DB, bookingId: string, qty: number): Result {
  const b = byId(db.bookings, bookingId)
  if (!b || b.status !== 'active') return fail('Restock applies to active trials.')
  if (!(qty > 0)) return fail('Enter a quantity.')
  log(db, `Supplier requested a restock of ${qty} × ${productOf(db, b).name}`, b.id)
  return ok()
}
export const daysUntilEnd = (b: Booking) => diffDays(b.endDate, today())
