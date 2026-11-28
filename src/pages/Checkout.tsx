import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { useStore } from '../lib/store'
import { byId, checkoutTotals, productOf, shelfOf, storeOf } from '../lib/logic'
import { fmtDate, fmtDateTime, fmtDay, rupees } from '../lib/format'
import { payBooking } from '../lib/actions'
import { ProductPack } from '../art/art'
import { Planogram } from '../components/Planogram'
import { Photo } from '../components/ShelfCard'
import { Badge, Empty } from '../components/ui'
import { shelfPhoto } from '../lib/photos'
import { HoloCard } from '../fx/HoloCard'
import './market.css'
import './checkout.css'

// only the receipt that has just been paid rolls its total, so the digits load with the payment, not the page
const loadFlow = () => import('@number-flow/react')
const NumberFlow = lazy(loadFlow)

function RollIn({ paise }: { paise: number }) {
  const [v, setV] = useState(0)
  useEffect(() => {
    // two frames: the 0 has to be on screen before the figure can roll from it
    let id = requestAnimationFrame(() => (id = requestAnimationFrame(() => setV(paise))))
    return () => cancelAnimationFrame(id)
  }, [paise])
  const cents = paise % 100 !== 0 ? 2 : 0
  return <NumberFlow value={v / 100} locales="en-IN" format={{ style: 'currency', currency: 'INR', minimumFractionDigits: cents, maximumFractionDigits: cents }} />
}

export default function Checkout() {
  const { id } = useParams()
  const { db, run, session } = useStore()
  const reduce = useReducedMotion()
  const b = byId(db.bookings, id)
  const [busy, setBusy] = useState(false)
  const [justPaid, setJustPaid] = useState(false)
  const lock = useRef(false)
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [id])
  if (!b)
    return (
      <div className="wrap mk">
        <Empty title="Booking not found" action={<Link className="btn" to="/shelves">See open shelves</Link>} />
      </div>
    )
  const store = storeOf(db, b)
  const shelf = shelfOf(db, b)
  const product = productOf(db, b)
  const sup = byId(db.suppliers, b.supplierId)!
  const t = checkoutTotals(b.feePaise, b.commissionBps)
  const pay = byId(db.payments, b.paymentId)
  const paid = !!pay

  const submit = () => {
    if (lock.current || paid) return
    lock.current = true
    setBusy(true)
    void loadFlow().catch(() => {})
    setTimeout(() => {
      run((d) => payBooking(d, b.id), 'Simulated payment recorded. Booking confirmed.')
      setJustPaid(true)
      setBusy(false)
      lock.current = false
    }, 700)
  }

  if (b.status === 'requested' || b.status === 'declined' || b.status === 'cancelled')
    return (
      <div className="wrap mk">
        <Empty
          title={b.status === 'requested' ? 'Waiting for the store' : 'This booking is closed'}
          action={
            <Link className="btn" to="/app/supplier/trials">
              Back to my trials
            </Link>
          }
        >
          {b.status === 'requested' ? `Checkout opens once ${store.owner} approves your request.` : `Status: ${b.status}.`}
        </Empty>
      </div>
    )

  const lines = (
    <dl className="mk-lines">
      <div>
        <dt>Shelf fee, {b.durationDays} days</dt>
        <dd>{rupees(t.fee)}</dd>
      </div>
      <div className="mk-sub-line">
        <dt>Platform commission, {b.commissionBps / 100}% of the fee</dt>
        <dd>{rupees(t.commission)}</dd>
      </div>
      <div className="mk-sub-line">
        <dt>{store.name} receives</dt>
        <dd>{rupees(t.retailerShare)}</dd>
      </div>
      <div className="mk-total">
        <dt>{paid ? 'Paid' : 'Due today'}</dt>
        <dd>
          {paid && justPaid ? (
            <Suspense fallback={rupees(pay!.amountPaise)}>
              <RollIn paise={pay!.amountPaise} />
            </Suspense>
          ) : (
            rupees(paid ? pay!.amountPaise : t.due)
          )}
        </dd>
      </div>
    </dl>
  )

  return (
    <div className="wrap mk">
      <nav className="mk-crumbs" aria-label="Breadcrumb">
        <Link to="/app/supplier/trials">My trials</Link>
        <span aria-hidden>/</span>
        <span aria-current="page">{paid ? 'Receipt' : 'Checkout'}</span>
      </nav>
      <motion.h1 className="mk-title" initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: 'easeOut' }}>
        {paid ? 'Your shelf is booked' : 'Confirm and pay'}
      </motion.h1>
      <p className="mk-sub">{paid ? `Receipt ${pay!.receiptNo} · ${fmtDateTime(pay!.ts)}` : `${store.owner} approved your request. Pay the shelf fee to confirm it.`}</p>

      <div className="mk-detail">
        <Link to={`/shelves/${shelf.id}`} className="mk-listing mk-a-studio">
          <Photo k={shelfPhoto(shelf.id, shelf.storeId)} sizes="200px" />
          <span>
            <b>
              {shelf.title}, {shelf.widthCm}&nbsp;cm
            </b>
            <small>
              {store.name}, {store.neighbourhood}
            </small>
            <small>
              {fmtDay(b.startDate)} to {fmtDay(b.endDate)} · {b.durationDays} days
            </small>
          </span>
        </Link>

        {paid ? (
          <aside className="mk-a-book co-ticket" aria-label="Receipt">
            <HoloCard className="co-face">
              <div className="mk-book-h">
                <h2>Receipt</h2>
                <Badge tone="info">Simulated</Badge>
              </div>
              <dl className="co-facts">
                <div className="co-no">
                  <dt>Receipt number</dt>
                  <dd className="mk-mono">{pay!.receiptNo}</dd>
                </div>
                <div>
                  <dt>Store</dt>
                  <dd>
                    {store.name}, {store.neighbourhood}
                  </dd>
                </div>
                <div>
                  <dt>Shelf</dt>
                  <dd>
                    {shelf.title}, {shelf.widthCm}&nbsp;cm
                  </dd>
                </div>
                <div>
                  <dt>Dates</dt>
                  <dd>
                    {fmtDay(b.startDate)} to {fmtDay(b.endDate)} · {b.durationDays} days
                  </dd>
                </div>
                <div>
                  <dt>Paid by</dt>
                  <dd>
                    {sup.name}, {fmtDateTime(pay!.ts)}
                  </dd>
                </div>
              </dl>
              <motion.span
                className="co-stamp"
                initial={justPaid && !reduce ? { opacity: 0, scale: 1.25, rotate: -14 } : false}
                animate={{ opacity: 1, scale: 1, rotate: -8 }}
                transition={{ duration: 0.3, ease: [0.2, 0.9, 0.3, 1], delay: 0.15 }}
              >
                Booked
              </motion.span>
            </HoloCard>
            <div className="co-stub">
              {lines}
              <p className="mk-fine">Simulated payment: no card was charged and no money moved.</p>
              <Link className="btn accent lg wide" to={`/app/supplier/trials/${b.id}`}>
                Open this trial
              </Link>
              <Link className="btn quiet wide" to="/app/supplier/overview">
                Back to overview
              </Link>
            </div>
          </aside>
        ) : (
          <aside className="mk-book mk-a-book" aria-label="Payment">
            <div className="mk-book-h">
              <h2>Payment</h2>
              <Badge tone="info">Simulated</Badge>
            </div>
            {lines}
            <button className="btn accent lg wide" disabled={busy || session.role !== 'supplier'} onClick={submit}>
              {busy ? 'Recording payment…' : `Pay ${rupees(t.due)} (simulated)`}
            </button>
            {session.role !== 'supplier' && <p className="mk-fine">Log in as the brand to pay.</p>}
            <p className="mk-fine">This is a simulated checkout. No card is charged; it records the same booking, payment and receipt a payment gateway would.</p>
          </aside>
        )}

        <div className="mk-a-info">
          <section className="mk-sec" aria-labelledby="place-h">
            <h2 id="place-h">Agreed placement</h2>
            <div className="mk-studio">
              <div className="mk-board">
                <Planogram widthCm={shelf.widthCm} product={product} facings={b.facings} />
              </div>
              <div className="mk-prod">
                <ProductPack product={product} className="mk-prod-art" />
                <span>
                  <b>
                    {product.name}, {product.packSize}
                  </b>
                  <small>
                    {sup.name} · {b.facings} on show · {b.qty} packs sent for the trial
                  </small>
                </span>
              </div>
            </div>
          </section>

          <section className="mk-sec" aria-labelledby="after-h">
            <h2 id="after-h">After you pay</h2>
            <dl className="mk-facts">
              <div>
                <dt>Stock</dt>
                <dd>
                  Send {b.qty} packs. {store.owner.split(' ')[0]} confirms they arrived; daily photos start on {fmtDate(b.startDate)}.
                </dd>
              </div>
              <div>
                <dt>Sales</dt>
                <dd>You receive {rupees(product.proceedsPaise)} for each pack sold, settled as packs sell.</dd>
              </div>
              <div>
                <dt>Missed photos</dt>
                <dd>Days without a photo can be credited, never more than the fee.</dd>
              </div>
              <div>
                <dt>Unsold packs</dt>
                <dd>{shelf.returnTerms}</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  )
}
