// What Shelf AI knows inside a workspace: the account's own trials, photos, stock and penalty days, as plain facts for
// Gemini, plus answers it can give without Gemini for the common questions. Pure, so it is tested (workspace.test.ts).
import type { DB } from '../types'
import { byId, dayInfos, penaltyDays, productOf, returnBlocked, returnOpensOn, stockSummary, storeOf, supplierOf } from '../logic'
import { fmtDate, rupees, today } from '../format'

export type WsRole = 'supplier' | 'retailer'

const mine = (db: DB, role: WsRole, id: string) => db.bookings.filter((b) => (role === 'supplier' ? b.supplierId === id : b.storeId === id))

function trialLine(db: DB, b: DB['bookings'][number], role: WsRole) {
  const s = stockSummary(db, b.id)
  const days = dayInfos(db, b).filter((d) => d.date <= today())
  const verified = days.filter((d) => d.state === 'verified').length
  const late = penaltyDays(db, b).length
  const who = role === 'supplier' ? storeOf(db, b).name : supplierOf(db, b).name
  const todayState = days.find((d) => d.date === today())?.state
  return `${productOf(db, b).name} with ${who} (${b.status}, ${fmtDate(b.startDate)} to ${fmtDate(b.endDate)}): ${s.sold} sold, ${s.remaining} left of ${s.delivered}; verified photos ${verified} of ${days.length} days${todayState ? `, today's photo ${todayState}` : ''}${late ? `; ${late} penalty days, packs stay until ${fmtDate(returnOpensOn(db, b))}` : ''}.`
}

/** Everything Shelf AI may use to answer, for one brand or store. */
export function workspaceFacts(db: DB, role: WsRole, id: string): string {
  const list = mine(db, role, id)
  const live = list.filter((b) => b.status === 'active')
  const lines: string[] = [`Today is ${fmtDate(today())}.`]
  if (role === 'supplier') {
    const name = byId(db.suppliers, id)?.name ?? 'This brand'
    lines.push(`${name} is a brand. Products: ${db.products.filter((p) => p.supplierId === id).map((p) => `${p.name} (${p.qtyAvailable} packs in hand)`).join(', ') || 'none yet'}.`)
  } else {
    const st = byId(db.stores, id)
    lines.push(`${st?.name ?? 'This store'} is a kirana store in ${st?.neighbourhood ?? 'Bengaluru'}. Shelves: ${db.shelves.filter((x) => x.storeId === id).map((x) => `${x.location} (${x.status}, ${rupees(x.feePaise)} for ${x.durationDays} days)`).join(', ') || 'none listed yet'}.`)
  }
  lines.push(`Waiting requests: ${list.filter((b) => b.status === 'requested').length}. Live trials: ${live.length}. Completed trials: ${list.filter((b) => b.status === 'completed').length}.`)
  for (const b of list.filter((x) => ['active', 'completed', 'confirmed'].includes(x.status)).slice(0, 12)) lines.push(trialLine(db, b, role))
  const rets = db.returns.filter((r) => list.some((b) => b.id === r.bookingId) && r.status !== 'completed')
  if (rets.length) lines.push(`Open returns: ${rets.map((r) => `${r.qty} packs, ${r.status}`).join('; ')}.`)
  lines.push('Rules: the store sends a shelf photo every evening; each past day without a verified photo adds a day the store keeps the packs; returns open after the trial plus those days; the brand checks the photo report, then accepts or disputes.')
  return lines.join('\n')
}

/** An answer without Gemini for the common questions; null when Gemini (or the fallback list) should answer. */
export function quickAnswer(db: DB, role: WsRole, id: string, q: string): string | null {
  const t = q.toLowerCase()
  const live = mine(db, role, id).filter((b) => b.status === 'active')
  if (/photo|picture|evidence|verified|penalt|extra day|added day/.test(t)) {
    if (!live.length) return 'No live trials right now, so no shelf photos are due.'
    return live
      .map((b) => {
        const day = dayInfos(db, b).find((d) => d.date === today())
        const late = penaltyDays(db, b)
        const name = `${productOf(db, b).name} ${role === 'supplier' ? `at ${storeOf(db, b).name}` : `from ${supplierOf(db, b).name}`}`
        const now = day ? (day.state === 'verified' ? 'today’s photo is verified' : day.state === 'review' ? 'today’s photo is being checked' : 'today’s photo is still due') : 'the trial days are over'
        return `${name}: ${now}. ${late.length ? `${late.length} ${late.length === 1 ? 'day' : 'days'} without a verified photo (${late.map((d) => fmtDate(d.date)).join(', ')}), so the packs stay until ${fmtDate(returnOpensOn(db, b))}.` : 'Every past day has a verified photo.'}`
      })
      .join(' ')
  }
  if (/return|give back|unsold/.test(t) && role === 'retailer') {
    if (!live.length) return 'No live trials, so there is nothing to return.'
    return live.map((b) => `${productOf(db, b).name}: ${returnBlocked(db, b) ?? 'returns are open; start one from Returns.'}`).join(' ')
  }
  if (/sold|sale|stock|left|remaining/.test(t)) {
    if (!live.length) return 'No live trials right now.'
    return live.map((b) => { const s = stockSummary(db, b.id); return `${productOf(db, b).name} ${role === 'supplier' ? `at ${storeOf(db, b).name}` : ''}: ${s.sold} sold, ${s.remaining} left of ${s.delivered}.` }).join(' ')
  }
  if (/request|waiting|pending|approve/.test(t)) {
    const req = mine(db, role, id).filter((b) => b.status === 'requested')
    return req.length ? `${req.length} ${req.length === 1 ? 'request is' : 'requests are'} waiting: ${req.map((b) => `${productOf(db, b).name} ${role === 'supplier' ? `at ${storeOf(db, b).name}` : `from ${supplierOf(db, b).name}`}`).join(', ')}.` : 'No requests are waiting.'
  }
  return null
}

export const SUGGEST: Record<WsRole, string[]> = {
  supplier: ['Which store should I reorder from?', 'How are today’s shelf photos?', 'How do I connect WhatsApp?', 'Where do I add a product?'],
  retailer: ['Is today’s photo done?', 'When can I return the packs?', 'How do I connect WhatsApp?', 'Where do I list a shelf?'],
}
