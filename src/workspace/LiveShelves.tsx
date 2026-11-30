import { Link } from 'react-router-dom'
import { useStore } from '../lib/store'
import type { Booking, Shelf } from '../lib/types'
import { bookingPhase, productOf, stockSummary, storeOf, supplierOf } from '../lib/logic'
import { fmtDate, rupees } from '../lib/format'
import { TrialCycle } from '../components/TrialCycle'
import { Planogram } from '../components/Planogram'
import { Badge, bookingLabel, bookingTone } from '../components/ui'
import { HealthRing } from './Insights'
import { ShelfPhoto } from './shared'

export const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

function StockLine({ bookingId }: { bookingId: string }) {
  const { db } = useStore()
  const s = stockSummary(db, bookingId)
  if (!s.delivered) return <p className="hint">Stock not delivered yet.</p>
  const pct = (n: number) => `${(n / s.delivered) * 100}%`
  return (
    <div className="stockline" aria-label={`${s.sold} sold, ${s.remaining} left of ${s.delivered} delivered`}>
      <div className="stockline-bar">
        <i className="sold" style={{ width: pct(s.sold) }} />
        <i className="gone" style={{ width: pct(s.damaged + s.returned + s.settled) }} />
      </div>
      <span className="mono">
        {s.sold} sold · {s.remaining} left of {s.delivered}
      </span>
    </div>
  )
}

/** A brand's placement: the shelf's photograph, the agreed space, where the trial is and how stock is moving. */
export function PlacementCard({ booking, to }: { booking: Booking; to: string }) {
  const { db } = useStore()
  const store = storeOf(db, booking)
  const product = productOf(db, booking)
  const shelf = db.shelves.find((s) => s.id === booking.shelfId)!
  return (
    <article className="wcard">
      <Link to={to} className="wcard-ph" tabIndex={-1} aria-hidden>
        <ShelfPhoto shelf={shelf} ratio="2 / 1" sizes="(max-width: 960px) 100vw, 480px" />
      </Link>
      <div className="wcard-body">
        <div className="wcard-h">
          <div>
            <h3><Link to={to}>{product.name}</Link></h3>
            <p className="hint">{store.name}, {store.neighbourhood}</p>
          </div>
          {booking.status === 'active' ? <HealthRing booking={booking} size={48} /> : <Badge tone={bookingTone(booking.status)}>{bookingLabel[booking.status]}</Badge>}
        </div>
        <Planogram widthCm={shelf.widthCm} product={product} facings={booking.facings} />
        <TrialCycle db={db} booking={booking} compact />
        <StockLine bookingId={booking.id} />
        <p className="small muted"><span className="mono">{fmtDate(booking.startDate)} – {fmtDate(booking.endDate)}</span> · {bookingPhase(db, booking)}</p>
      </div>
    </article>
  )
}

/** A store's shelf: who is on it now, or how much space is free and who wants it. */
export function StoreShelfCard({ shelf }: { shelf: Shelf }) {
  const { db } = useStore()
  const live = db.bookings.find((b) => b.shelfId === shelf.id && ['active', 'confirmed'].includes(b.status))
  const product = live ? productOf(db, live) : null
  const requests = db.bookings.filter((b) => b.shelfId === shelf.id && b.status === 'requested').length
  return (
    <article className="wcard">
      <div className="wcard-ph">
        <ShelfPhoto shelf={shelf} ratio="2 / 1" sizes="(max-width: 960px) 100vw, 480px" />
      </div>
      <div className="wcard-body">
        <div className="wcard-h">
          <div>
            <h3>{shelf.title || shelf.location}</h3>
            <p className="hint"><span className="mono">{shelf.widthCm} cm</span> · <span className="mono">{rupees(shelf.feePaise)}</span> for {shelf.durationDays} days</p>
          </div>
          {live?.status === 'active' ? <HealthRing booking={live} size={48} /> : live ? <Badge tone="info">Awaiting stock</Badge> : <Badge tone={shelf.status === 'paused' ? 'neutral' : 'info'}>{shelf.status === 'paused' ? 'Paused' : 'Open'}</Badge>}
        </div>
        <Planogram widthCm={shelf.widthCm} product={product} facings={live?.facings ?? 0} />
        {live && product ? (
          <>
            <p className="small">
              <b>{product.name}</b> by {supplierOf(db, live).name} · ends <span className="mono">{fmtDate(live.endDate)}</span>
            </p>
            <TrialCycle db={db} booking={live} compact />
            <StockLine bookingId={live.id} />
            <Link className="btn sm quiet" to={`/app/retailer/trial/${live.id}`}>
              Open trial
            </Link>
          </>
        ) : (
          <>
            <p className="small">{shelf.status === 'paused' ? 'Paused. Brands cannot request it.' : <>All <span className="mono">{shelf.widthCm} cm</span> free from <span className="mono">{fmtDate(shelf.availableFrom)}</span>.</>}</p>
            <Link className="btn sm quiet" to={requests ? '/app/retailer/requests' : '/app/retailer/shelves'}>
              {requests ? `Review ${requests} request${requests > 1 ? 's' : ''}` : 'See suggested brands'}
            </Link>
          </>
        )}
      </div>
    </article>
  )
}
