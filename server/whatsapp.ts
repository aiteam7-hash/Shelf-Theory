// The Shelf Theory WhatsApp bot (Meta WhatsApp Cloud API). `reply` is pure: a message in, the marketplace changes and the
// answer out, so it is tested without Meta or Supabase (server/whatsapp.test.ts). api/whatsapp.ts does the I/O.
import { createHmac, timingSafeEqual } from 'node:crypto'
import type { DB } from '../src/lib/types.js'
import { byId, parseAssistant, penaltyDays, productOf, returnOpensOn, stockSummary, storeOf, dayInfos } from '../src/lib/logic.js'
import { addPhoto, recordDamage, recordSale, requestReturn } from '../src/lib/actions.js'
import { fmtDate, today } from '../src/lib/format.js'

export interface Link {
  phone: string
  role: 'supplier' | 'retailer'
  supplier_id: string | null
  store_id: string | null
  pending: string | null
}
/** What a number is waiting to answer: YES to a sale proposal, or which trial a photo or message belongs to. */
/** Shelf AI's check of a WhatsApp photo (server/ai.ts verifyShelfPhoto), made before `reply` runs. */
export interface Verdict {
  genuine: boolean
  duplicateOfDate?: string
  packsVisible: number
  reason: string
}
export type PhotoIn = { url: string; hash: string; verdict?: Verdict | null }
type Pending = { kind: 'proposal'; text: string; bookingId: string } | { kind: 'pick'; text?: string; photo?: PhotoIn; options: string[] }
export type Incoming = { text: string } | { photo: PhotoIn }
export interface Outcome {
  text: string
  pending: string | null
  changed: boolean
}

/** Meta signs every webhook body with the app secret (X-Hub-Signature-256: sha256=<hex>). */
export function signatureOk(raw: string, header: string | null, secret: string): boolean {
  if (!header?.startsWith('sha256=') || !secret) return false
  const want = Buffer.from(createHmac('sha256', secret).update(raw, 'utf8').digest('hex'))
  const got = Buffer.from(header.slice(7))
  return want.length === got.length && timingSafeEqual(want, got)
}

export const HELP_STORE = [
  'Shelf Theory assistant for your store.',
  '• Send a photo of the shelf every evening before 9 pm. Each day without a verified photo adds one day you keep the packs.',
  '• Tell me what sold, e.g. "sold 5 banana chips today". I check the numbers, then you reply YES.',
  '• Send STOCK to see sold, left and photo days for each trial.',
  'Do: keep the packs on the measured shelf, facing out. Don’t: move them, mix brands on that shelf, or send an old photo again.',
  'New shelf requests and returns are announced here too.',
].join('\n')
export const HELP_BRAND = [
  'Shelf Theory assistant for your brand.',
  '• Send TRIALS to see sales, stock and verified photo days for each shelf.',
  '• You hear here when a store accepts your request, when a trial starts, and when a store asks to return packs.',
  'Do: check the evening photos and answer return requests within 2 days. Don’t: send packs before the store confirms the trial.',
].join('\n')

/** Sent once, when a number is linked; it stays linked from then on. */
export const connectedText = (role: string, name?: string | null) => `Your WhatsApp is now connected to Shelf Theory${name ? ` for ${name}` : ''}, permanently. You will not be asked for a code again.\n\n${role === 'retailer' ? HELP_STORE : HELP_BRAND}`

const done = (text: string, changed = false, pending: Pending | null = null): Outcome => ({ text, changed, pending: pending ? JSON.stringify(pending) : null })
const active = (db: DB, link: Link) => db.bookings.filter((b) => b.status === 'active' && (link.role === 'retailer' ? b.storeId === link.store_id : b.supplierId === link.supplier_id))
const label = (db: DB, id: string) => {
  const b = byId(db.bookings, id)!
  return `${productOf(db, b).name} at ${storeOf(db, b).name}`
}

function stockText(db: DB, link: Link): string {
  const list = active(db, link)
  if (!list.length) return 'No active trials right now.'
  return list
    .map((b) => {
      const s = stockSummary(db, b.id)
      const days = dayInfos(db, b).filter((d) => d.date <= today())
      const verified = days.filter((d) => d.state === 'verified').length
      const late = penaltyDays(db, b).length
      const extra = late ? ` ${late} ${late === 1 ? 'day' : 'days'} without a verified photo, so the packs stay until ${fmtDate(returnOpensOn(db, b))}.` : ''
      return `${label(db, b.id)}: ${s.sold} sold, ${s.remaining} left of ${s.delivered}. Photos verified ${verified} of ${days.length} days. Ends ${fmtDate(b.endDate)}.${extra}`
    })
    .join('\n')
}

/** The day's verdict: a byte-identical repeat is caught by its hash; otherwise Shelf AI's check decides, or a person reviews it. */
export function assess(db: DB, bookingId: string, photo: PhotoIn): { outcome: 'visible' | 'needs_review' | 'needs_clearer' | 'awaiting'; reason: string; origin: 'checks' | 'ai' } {
  const dup = db.photos.find((p) => p.bookingId === bookingId && p.hash === photo.hash)
  if (dup) return { outcome: 'needs_review', reason: `This exact photo was already sent for ${fmtDate(dup.date)}.`, origin: 'checks' }
  const v = photo.verdict
  if (!v) return { outcome: 'awaiting', reason: 'Sent on WhatsApp; waiting for a placement check.', origin: 'checks' }
  if (v.duplicateOfDate) return { outcome: 'needs_review', reason: `This looks like the photo already sent for ${fmtDate(v.duplicateOfDate)}. ${v.reason}`, origin: 'ai' }
  if (!v.genuine) return { outcome: 'needs_review', reason: v.reason, origin: 'ai' }
  if (v.packsVisible < 1) return { outcome: 'needs_clearer', reason: v.reason, origin: 'ai' }
  return { outcome: 'visible', reason: `${v.packsVisible} ${v.packsVisible === 1 ? 'pack' : 'packs'} visible. ${v.reason}`, origin: 'ai' }
}

function savePhoto(db: DB, bookingId: string, photo: PhotoIn): Outcome {
  const assessment = assess(db, bookingId, photo)
  const r = addPhoto(db, { bookingId, imageUrl: photo.url, hash: photo.hash, assessment })
  if (!r.ok) return done(r.error ?? 'Could not save the photo.')
  const name = label(db, bookingId)
  if (assessment.outcome === 'visible') return done(`Verified ✓ Today’s shelf photo for ${name} is saved. ${assessment.reason} The brand can see it now.`, true)
  if (assessment.outcome === 'awaiting') return done(`Saved as today’s shelf photo for ${name}. It will be checked shortly; the brand can see it now.`, true)
  return done(`Saved, but not verified: ${assessment.reason} Send a new, clear photo of the shelf today, or this day counts as a day without a verified photo and adds a day to the trial.`, true)
}

/** Records a checked proposal, the same steps the website's assistant runs after "Confirm changes". */
function applyProposal(db: DB, link: Link, text: string, bookingId: string): Outcome {
  const fresh = parseAssistant(db, link.store_id!, text, bookingId)
  if (fresh.kind !== 'proposal' || fresh.blocked) return done(fresh.blocked ?? 'The numbers changed since you asked. Send the message again.')
  for (const s of fresh.steps ?? []) {
    const r = s.type === 'sale' ? recordSale(db, bookingId, s.qty, s.date, 'assistant') : s.type === 'damage' ? recordDamage(db, bookingId, s.qty, s.reason, today(), 'assistant') : requestReturn(db, { bookingId, qty: s.qty, by: 'retailer' })
    if (!r.ok) return done(r.error ?? 'Could not save that.')
  }
  const st = stockSummary(db, bookingId)
  return done(`Saved. ${label(db, bookingId)}: ${st.sold} sold, ${st.remaining} left.`, true)
}

function propose(db: DB, link: Link, text: string, chosen?: string): Outcome {
  const plan = parseAssistant(db, link.store_id!, text, chosen)
  if (plan.kind === 'error') return done(plan.message)
  if (plan.kind === 'ask') {
    const options = plan.options!.map((o) => o.bookingId)
    return done(`${plan.message}\n${plan.options!.map((o, i) => `${i + 1}. ${o.label}`).join('\n')}\nReply with the number.`, false, { kind: 'pick', text, options })
  }
  if (plan.blocked) return done(plan.blocked)
  const steps = plan.steps!.map((s) => (s.type === 'sale' ? `record ${s.qty} sold today` : s.type === 'damage' ? `record ${s.qty} damaged` : `start a return of ${s.qty} packs`)).join(', ')
  return done(`${label(db, plan.bookingId!)}: I will ${steps}. Reply YES to save or NO to cancel.`, false, { kind: 'proposal', text, bookingId: plan.bookingId! })
}

/** One incoming message from a linked number. Mutates `db` when it records something (then `changed` is true). */
export function reply(db: DB, link: Link, msg: Incoming): Outcome {
  const pending: Pending | null = link.pending ? JSON.parse(link.pending) : null
  if (link.role === 'supplier') {
    if ('photo' in msg) return done('Photos come from the store. Send TRIALS to see yours.')
    return /^\s*(trials?|stock|status)\b/i.test(msg.text) ? done(stockText(db, link)) : done(HELP_BRAND)  }

  // ---- store owner ----
  if ('photo' in msg) {
    const list = active(db, link)
    if (!list.length) return done('There is no active trial at your store to add a photo to.')
    if (list.length === 1) return savePhoto(db, list[0].id, msg.photo)
    return done(`Which trial is this photo for?\n${list.map((b, i) => `${i + 1}. ${label(db, b.id)}`).join('\n')}\nReply with the number.`, false, { kind: 'pick', photo: msg.photo, options: list.map((b) => b.id) })
  }
  const t = msg.text.trim()
  if (pending?.kind === 'proposal') {
    if (/^(yes|y|haan|ha|ok|confirm)$/i.test(t)) return applyProposal(db, link, pending.text, pending.bookingId)
    if (/^(no|n|cancel|nahi)$/i.test(t)) return done('Cancelled. Nothing was saved.')
  }
  if (pending?.kind === 'pick' && /^\d+$/.test(t)) {
    const id = pending.options[Number(t) - 1]
    if (!id) return done(`Reply with a number from 1 to ${pending.options.length}.`, false, pending)
    return pending.photo ? savePhoto(db, id, pending.photo) : propose(db, link, pending.text!, id)
  }
  if (/^(help|hi+|hello|hey|menu|rules|namaste|namaskara)$/i.test(t)) return done(HELP_STORE)
  if (/^(stock|status|trials?)$/i.test(t)) return done(stockText(db, link))
  return propose(db, link, t)
}

/** A WhatsApp number as Meta sends it (digits, country code first) for a phone a person types. */
export const cleanPhone = (s: string) => s.replace(/\D/g, '')
