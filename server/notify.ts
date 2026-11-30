// What changed between two versions of the marketplace, as WhatsApp messages for the brand and the store involved.
// `events` is pure (tested in notify.test.ts); `deliver` sends them to the linked numbers.
import type { Booking, DB } from '../src/lib/types.js'
import { byId } from '../src/lib/logic.js'
import { fmtDate } from '../src/lib/format.js'
import { notify, phonesFor, TEMPLATES, waReady } from './wa.js'

export interface Event {
  to: { supplierId: string } | { storeId: string }
  // one line: template parameters may not contain line breaks
  text: string
}

const names = (db: DB, b: Booking) => ({
  brand: byId(db.suppliers, b.supplierId)?.name ?? 'A brand',
  store: byId(db.stores, b.storeId)?.name ?? 'the store',
  shelf: byId(db.shelves, b.shelfId)?.location ?? 'a shelf',
  product: byId(db.products, b.productId)?.name ?? 'the product',
})

export function events(before: DB | null, after: DB): Event[] {
  const out: Event[] = []
  const prev = new Map((before?.bookings ?? []).map((b) => [b.id, b]))
  for (const b of after.bookings) {
    const old = prev.get(b.id)
    if (old?.status === b.status) continue
    const n = names(after, b)
    const brand = { supplierId: b.supplierId }
    const store = { storeId: b.storeId }
    if (!old && b.status === 'requested') {
      out.push({ to: store, text: `New shelf request: ${n.brand} wants your ${n.shelf} for ${n.product}, ${b.durationDays} days from ${fmtDate(b.startDate)}. Open Shelf Theory to approve or decline.` })
      out.push({ to: brand, text: `You applied for the ${n.shelf} at ${n.store} with ${n.product}. We will message you here as soon as the store replies.` })
    } else if (old && b.status === 'approved') {
      out.push({ to: brand, text: `${n.store} accepted your request for the ${n.shelf}. Pay the trial fee in Shelf Theory to confirm it.` })
    } else if (old && b.status === 'declined' && old.status === 'requested') {
      out.push({ to: brand, text: `${n.store} could not take ${n.product} on the ${n.shelf} this time. Other open shelves are waiting in Shelf Theory.` })
    } else if (old && b.status === 'confirmed') {
      out.push({ to: store, text: `${n.brand} paid for the ${n.shelf}. Expect ${b.qty} packs of ${n.product}; confirm them in Shelf Theory when they arrive.` })
    } else if (old && b.status === 'active') {
      out.push({ to: store, text: `The trial of ${n.product} has started. Send a shelf photo here every evening until ${fmtDate(b.endDate)}; a day without a verified photo adds a day to the trial.` })
      out.push({ to: brand, text: `Your trial of ${n.product} at ${n.store} has started. You will see a shelf photo every evening until ${fmtDate(b.endDate)}.` })
    } else if (old && b.status === 'completed') {
      out.push({ to: brand, text: `The trial of ${n.product} at ${n.store} is complete. The sales and photo report are in Shelf Theory.` })
    }
  }
  const prevInv = new Set((before?.invites ?? []).map((i) => i.id))
  for (const i of after.invites) {
    if (prevInv.has(i.id)) continue
    const shelf = byId(after.shelves, i.shelfId)
    const store = shelf && byId(after.stores, shelf.storeId)
    out.push({ to: { supplierId: i.supplierId }, text: `${store?.name ?? 'A store'} invited you to apply for their ${shelf?.location ?? 'shelf'}. Open Shelf Theory to send a request.` })
  }
  const prevRet = new Map((before?.returns ?? []).map((r) => [r.id, r]))
  for (const r of after.returns) {
    const old = prevRet.get(r.id)
    if (old?.status === r.status) continue
    const b = byId(after.bookings, r.bookingId)
    if (!b) continue
    const n = names(after, b)
    if (!old) out.push({ to: { supplierId: b.supplierId }, text: `${n.store} asked to ${r.mode === 'settle' ? 'settle' : 'return'} ${r.qty} packs of ${n.product}. Check the day-by-day photo report in Shelf Theory, then accept or dispute.` })
    else if (r.status === 'acknowledged') out.push({ to: { storeId: b.storeId }, text: `${n.brand} accepted your return of ${r.qty} packs of ${n.product}. Hand them over and confirm in Shelf Theory.` })
    else if (r.status === 'completed') out.push({ to: { supplierId: b.supplierId }, text: `The return of ${r.confirmedQty ?? r.qty} packs of ${n.product} from ${n.store} is complete.` })
  }
  return out
}

/** Sends each event to every number linked to that brand or store. Never throws: a failed message must not fail a save. */
export async function deliver(list: Event[]) {
  if (!list.length || !waReady()) return
  await Promise.allSettled(
    list.map(async (e) => {
      for (const phone of await phonesFor(e.to)) await notify(phone, TEMPLATES.update, [e.text], e.text)
    }),
  )
}
