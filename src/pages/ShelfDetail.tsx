import { useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { useStore } from '../lib/store'
import { MAX_VISIBLE, byId, checkoutTotals, maxFronts, productOf, shelfWindowOk, stockSummary, supplierOf } from '../lib/logic'
import { addDays, fmtDate, fmtDay, num, pct, rupees, today } from '../lib/format'
import { requestBooking } from '../lib/actions'
import { ProductPack } from '../art/art'
import { Planogram } from '../components/Planogram'
import { PitchCard } from '../components/PitchCard'
import { Badge, Empty, Stepper, bookingLabel } from '../components/ui'
import { Photo, ShelfCard, locationKind, nextFree } from '../components/ShelfCard'
import { shelfPhoto, storePhoto, type PhotoKey } from '../lib/photos'
import { isViewTransitioning, shelfPhotoName } from '../lib/viewTransition'
import type { Product, Shelf, Store } from '../lib/types'
import './market.css'

// the rate requestBooking writes on every new booking
const COMMISSION_BPS = 1000
const CONTEXT: PhotoKey[] = ['market-vendor', 'namkeen-bowls', 'sweet-shop', 'market-stall', 'snack-counter']

/** Shelf photo, store photo, then a neighbourhood photo; never the same picture twice. */
function galleryKeys(shelf: Shelf): PhotoKey[] {
  const n = (Number(shelf.id.replace(/\D/g, '')) || 0) % CONTEXT.length
  return [...new Set([shelfPhoto(shelf.id, shelf.storeId), storePhoto(shelf.storeId), ...CONTEXT.slice(n), ...CONTEXT.slice(0, n)])].slice(0, 3)
}

/** "12th Main, Indiranagar": the street and district, never the full address. */
export const streetAndArea = (s: Store) => `${s.address.split(',')[0]}, ${s.neighbourhood}`

/** Pick a product and see it on the measured shelf at true width, with the packs on show. */
export function PlacementStudio({
  shelf,
  products,
  value,
  onChange,
  locked,
  idPrefix = 'ps',
  extra,
}: {
  store?: Store
  shelf: Shelf
  products: Product[]
  value: { productId: string; facings: number }
  onChange: (v: { productId: string; facings: number }) => void
  locked?: boolean
  initiallyZoomed?: boolean
  initiallyPlaced?: boolean
  idPrefix?: string
  extra?: React.ReactNode
}) {
  const product = products.find((p) => p.id === value.productId) ?? null
  // each press replays the fall into the shelf's real slots (this product, these facings)
  const [drop, setDrop] = useState(0)
  const fitOf = (p: Product) => Math.min(MAX_VISIBLE, maxFronts(shelf.widthCm, p.packWidthCm))
  const fit = product ? fitOf(product) : 0
  const facings = Math.min(value.facings, fit || 1)

  const pick = (id: string) => {
    const p = byId(products, id)!
    onChange({ productId: id, facings: Math.max(1, Math.min(value.facings, fitOf(p))) })
  }
  const onRadioKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!d) return
    e.preventDefault()
    const n = products[(i + d + products.length) % products.length]
    pick(n.id)
    document.getElementById(`${idPrefix}-${n.id}`)?.focus()
  }

  return (
    <div className="mk-studio">
      <div className="mk-board">
        <Planogram widthCm={shelf.widthCm} product={product} facings={facings} drop={drop || undefined} />
      </div>
      {product && fit > 0 && (
        <button type="button" className="btn accent mk-preview" onClick={() => setDrop((d) => d + 1)}>
          {locked ? 'Replay the placement' : 'Preview on shelf'}
        </button>
      )}
      {locked ? (
        <p className="mk-fine">{product ? `${facings} packs of ${product.name} on show. This placement is saved with the booking.` : 'This placement is saved with the booking.'}</p>
      ) : products.length === 0 ? (
        <p className="mk-fine">
          Your catalogue is empty. <Link className="mk-link" to="/app/supplier/products">Add a product</Link> to see it on this shelf.
        </p>
      ) : (
        <>
          <div className="mk-picks" role="radiogroup" aria-label="Product to place">
            {products.map((p, i) => (
              <button
                key={p.id}
                id={`${idPrefix}-${p.id}`}
                type="button"
                role="radio"
                aria-checked={p.id === value.productId}
                tabIndex={p.id === value.productId || (!product && i === 0) ? 0 : -1}
                className="mk-pick"
                onClick={() => pick(p.id)}
                onKeyDown={(e) => onRadioKey(e, i)}
              >
                <ProductPack product={p} className="mk-pick-art" />
                <span>
                  <b>{p.name}</b>
                  <small>
                    {p.packWidthCm} cm wide · {fitOf(p) ? `${fitOf(p)} fit` : 'too wide'}
                  </small>
                </span>
              </button>
            ))}
          </div>
          <div className="mk-row">
            <div>
              <b>Packs on show</b>
              <p className="mk-fine">
                {!product ? 'Choose a product first.' : fit ? `${fit} fit across ${shelf.widthCm} cm (a store shows up to ${MAX_VISIBLE}).` : `A ${product.packWidthCm} cm pack is too wide for this shelf.`}
              </p>
            </div>
            <Stepper label="packs on show" value={facings} min={1} max={Math.max(1, fit)} onChange={(n) => onChange({ ...value, facings: n })} />
          </div>
        </>
      )}
      {extra}
    </div>
  )
}

/** Completed trials at a store, with sell-through from the stock ledger. */
export function PastTrials({ storeId }: { storeId: string }) {
  const { db } = useStore()
  const done = db.bookings.filter((b) => b.storeId === storeId && b.status === 'completed')
  if (!done.length) return <p className="mk-fine">No completed trials here yet. Sell-through appears once a trial closes.</p>
  return (
    <div className="mk-table">
      <table>
        <thead>
          <tr>
            <th>Product</th>
            <th>Dates</th>
            <th className="num">Sent</th>
            <th className="num">Sold</th>
            <th className="num">Sell-through</th>
          </tr>
        </thead>
        <tbody>
          {done.map((b) => {
            const s = stockSummary(db, b.id)
            const p = productOf(db, b)
            const r = s.delivered ? s.sold / s.delivered : 0
            return (
              <tr key={b.id}>
                <td>
                  <span className="mk-prod">
                    <ProductPack product={p} className="mk-prod-art" />
                    <span>
                      <b>{p.name}</b>
                      <small>{supplierOf(db, b).name}</small>
                    </span>
                  </span>
                </td>
                <td className="mk-nowrap">
                  {fmtDate(b.startDate)} – {fmtDate(b.endDate)}
                </td>
                <td className="num">{s.delivered}</td>
                <td className="num">{s.sold}</td>
                <td className="num">
                  <span className="mk-st" aria-hidden>
                    <i style={{ width: pct(r) }} />
                  </span>
                  {pct(r)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// keyed by id so moving to another shelf starts with a fresh selection and booking state
export default function ShelfDetail() {
  const { id } = useParams()
  return <ShelfPage key={id} id={id} />
}

function ShelfPage({ id }: { id?: string }) {
  const [sp] = useSearchParams()
  const { db, session, run, user } = useStore()
  const reduce = useReducedMotion()
  const shelf = byId(db.shelves, id)
  const store = shelf && byId(db.stores, shelf.storeId)
  const isSupplier = user?.role === 'supplier'
  // signed-out visitors and stores can still try any product on the shelf; requesting needs a brand account
  const viewer = (isSupplier && db.suppliers.find((s) => s.id === session.supplierId)) || null
  const products = useMemo(() => (viewer ? db.products.filter((p) => p.supplierId === viewer.id) : db.products), [db.products, viewer?.id])
  const existing = viewer && db.bookings.find((b) => b.shelfId === id && b.supplierId === viewer.id && ['requested', 'approved', 'confirmed', 'active'].includes(b.status))

  const startPid = existing?.productId ?? sp.get('product') ?? ''
  const [sel, setSel] = useState({ productId: startPid, facings: existing?.facings ?? 5 })
  const [qty, setQty] = useState(Number(sp.get('qty')) || 50)
  const [start, setStart] = useState('')
  const [note, setNote] = useState('')
  const [sent, setSent] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (shelf) setStart(existing?.startDate ?? (shelf.availableFrom > today() ? shelf.availableFrom : today()))
    window.scrollTo(0, 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])
  useEffect(() => {
    if (!products.some((p) => p.id === sel.productId) && !existing) setSel((s) => ({ ...s, productId: '' }))
  }, [viewer?.id])

  if (!shelf || !store)
    return (
      <div className="wrap mk">
        <Empty
          title="That shelf is no longer listed"
          action={
            <Link className="btn" to="/shelves">
              See open shelves
            </Link>
          }
        />
      </div>
    )

  const product = products.find((p) => p.id === sel.productId)
  const fitMax = product ? Math.min(MAX_VISIBLE, maxFronts(shelf.widthCm, product.packWidthCm)) : 0
  const facings = Math.min(sel.facings, fitMax || 1)
  const qtyMax = product?.qtyAvailable ?? 0
  const winOk = start ? shelfWindowOk(shelf, start) : false
  const endDate = addDays(start || today(), shelf.durationDays - 1)
  const minStart = shelf.availableFrom > today() ? shelf.availableFrom : today()
  const t = checkoutTotals(shelf.feePaise, COMMISSION_BPS)
  const pos = shelf.title || locationKind(shelf)
  const other = db.shelves.filter((s) => s.storeId === store.id && s.id !== shelf.id && s.status === 'open')
  const hasHistory = db.bookings.some((b) => b.storeId === store.id && b.status === 'completed')
  const booking = existing ?? db.bookings.find((b) => b.id === sent)
  const editable = !booking && shelf.status === 'open' && (isSupplier || !user)

  const submit = () => {
    if (!product || busy) return
    setBusy(true)
    const r = run((d) => requestBooking(d, { shelfId: shelf.id, supplierId: viewer!.id, productId: product.id, facings, qty: Math.max(qty, facings), startDate: start, note }), 'Request sent to the store.')
    if (r.ok && r.data) setSent(r.data)
    setBusy(false)
  }

  let cta: React.ReactNode
  if (!isSupplier)
    cta = user ? (
      <p className="mk-callout">
        You are signed in as {user.role === 'retailer' ? 'a store' : 'the Shelf Theory team'}. Brands request shelves from a brand account.
      </p>
    ) : (
      <>
        <Link className="btn accent lg wide" to={`/signup?role=supplier&next=${encodeURIComponent(`/shelves/${shelf.id}`)}`}>
          Create a brand account to request
        </Link>
        <p className="mk-fine mk-center">
          Already on Shelf Theory?{' '}
          <Link className="mk-link" to={`/login?next=${encodeURIComponent(`/shelves/${shelf.id}`)}`}>
            Log in
          </Link>
        </p>
      </>
    )
  else if (booking?.status === 'requested')
    cta = (
      <>
        <p className="mk-callout ok">
          Request sent. {store.owner} at {store.name} will approve or decline it. You pay only after approval.
        </p>
        <Link className="btn quiet wide" to="/app/supplier/trials">
          See my requests
        </Link>
      </>
    )
  else if (booking?.status === 'approved')
    cta = (
      <>
        <p className="mk-callout ok">Approved by {store.owner}. Pay the fee to confirm the booking.</p>
        <Link className="btn accent lg wide" to={`/checkout/${booking.id}`}>
          Pay {rupees(booking.feePaise)} to confirm
        </Link>
      </>
    )
  else if (booking)
    cta = (
      <Link className="btn wide" to={`/app/supplier/trials/${booking.id}`}>
        View trial · {bookingLabel[booking.status]}
      </Link>
    )
  else if (shelf.status !== 'open') cta = <p className="mk-callout bad">This shelf is booked for the current period.</p>
  else
    cta = (
      <>
        <button className="btn accent lg wide" disabled={!product || !fitMax || !winOk || busy || qty < 1 || qty > qtyMax} onClick={submit}>
          Request this shelf
        </button>
        {!product ? (
          <p className="mk-fine mk-center">Choose a product to request this shelf.</p>
        ) : !winOk ? (
          <p className="err">
            Start between {fmtDate(minStart)} and {fmtDate(addDays(shelf.availableUntil, 1 - shelf.durationDays))}.
          </p>
        ) : qty > qtyMax ? (
          <p className="err">You have {num(qtyMax)} packs available.</p>
        ) : (
          <p className="mk-fine mk-center">The store approves first. Nothing is charged until then.</p>
        )}
      </>
    )

  return (
    <div className="wrap mk">
      <nav className="mk-crumbs" aria-label="Breadcrumb">
        <Link to="/shelves">Shelves</Link>
        <span aria-hidden>/</span>
        <Link to={`/stores/${store.id}`}>{store.name}</Link>
        <span aria-hidden>/</span>
        <span aria-current="page">{pos}</span>
      </nav>
      {/* during a shared-photo page transition the photo already carries the motion */}
      <motion.div initial={reduce || isViewTransitioning() ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: 'easeOut' }}>
        <h1 className="mk-title">
          {pos}, {shelf.widthCm}&nbsp;cm, {store.neighbourhood}
        </h1>
        <p className="mk-sub">
          {store.name} · {shelf.category} · {shelf.durationDays}-day trials{' '}
          <Badge tone={shelf.status === 'open' ? 'ok' : 'neutral'}>{shelf.status === 'open' ? 'Open' : 'Booked'}</Badge>
        </p>
        <div className="mk-gallery">
          {galleryKeys(shelf).map((k, i) => (
            <Photo
              key={k}
              k={k}
              eager={i === 0}
              sizes={i === 0 ? '(max-width: 1000px) 100vw, 760px' : '(max-width: 1000px) 50vw, 420px'}
              className={`mk-photo mk-g${i}`}
              vtName={i === 0 ? shelfPhotoName(shelf.id) : undefined}
            />
          ))}
        </div>
      </motion.div>

      <div className="mk-detail">
        <section className="mk-sec mk-a-studio" aria-labelledby="fit-h">
          <h2 id="fit-h">{booking ? 'Your agreed placement' : 'What fits on this shelf'}</h2>
          <p className="mk-fine">
            {shelf.location}. Packs are drawn at their true width on the {shelf.widthCm}&nbsp;cm board.
            {!user && ' Signed out, you can try any brand’s pack; your own catalogue appears when you log in.'}
          </p>
          <PlacementStudio
            store={store}
            shelf={shelf}
            products={products}
            value={sel}
            onChange={setSel}
            locked={!!booking}
            extra={
              product &&
              !booking && (
                <p className="mk-fine">
                  {qty} packs sent for the trial, {facings} on show at a time.
                </p>
              )
            }
          />
        </section>

        <aside className="mk-book mk-a-book" aria-label="Book this shelf">
          <p className="mk-book-price">
            <b>{rupees(shelf.feePaise)}</b> for {shelf.durationDays} days
          </p>
          <p className="mk-fine">
            {nextFree(shelf)}, open until {fmtDate(shelf.availableUntil)}
          </p>
          {editable ? (
            <div className="mk-fields">
              <label className="mk-seg">
                <span>Start</span>
                <input type="date" value={start} min={minStart} max={shelf.availableUntil} onChange={(e) => setStart(e.target.value)} />
              </label>
              <div className="mk-f">
                <span>End</span>
                <output>{fmtDay(endDate)}</output>
              </div>
              <div className="mk-f mk-f-wide">
                <span>Trial stock</span>
                <div className="mk-row">
                  <small>{product ? `${num(qtyMax)} packs available` : 'Packs you send'}</small>
                  <Stepper label="trial stock" value={qty} min={Math.max(facings, 5)} max={Math.max(qtyMax, 5)} step={5} onChange={setQty} />
                </div>
              </div>
            </div>
          ) : booking ? (
            <dl className="mk-fields">
              <div className="mk-f">
                <dt>Start</dt>
                <dd>{fmtDay(booking.startDate)}</dd>
              </div>
              <div className="mk-f">
                <dt>End</dt>
                <dd>{fmtDay(booking.endDate)}</dd>
              </div>
              <div className="mk-f mk-f-wide">
                <dt>Trial stock</dt>
                <dd>
                  {booking.qty} packs, {booking.facings} on show
                </dd>
              </div>
            </dl>
          ) : null}
          {editable && isSupplier && (
            <label className="field">
              <span>Note to the store (optional)</span>
              <input type="text" value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} placeholder="I can restock mid-trial" />
            </label>
          )}
          {cta}
          {isSupplier && viewer && !booking && <PitchCard shelf={shelf} store={store} brand={viewer} product={product ?? null} />}
          <dl className="mk-lines">
            <div>
              <dt>Shelf fee, {shelf.durationDays} days</dt>
              <dd>{rupees(t.fee)}</dd>
            </div>
            <div className="mk-sub-line">
              <dt>Platform commission, {COMMISSION_BPS / 100}% of the fee</dt>
              <dd>{rupees(t.commission)}</dd>
            </div>
            <div className="mk-sub-line">
              <dt>Store receives</dt>
              <dd>{rupees(t.retailerShare)}</dd>
            </div>
            <div className="mk-total">
              <dt>{!booking || booking.status === 'requested' ? 'You pay once approved' : booking.paymentId ? 'Paid' : 'Due to confirm'}</dt>
              <dd>{rupees(t.due)}</dd>
            </div>
          </dl>
          {product && (
            <p className="mk-fine">
              Each {product.name} pack sold pays you {rupees(product.proceedsPaise)}; the store keeps {rupees(product.mrpPaise - product.proceedsPaise)} of the {rupees(product.mrpPaise)} MRP.
            </p>
          )}
        </aside>

        <div className="mk-a-info">
          <section className="mk-sec" aria-labelledby="store-h">
            <h2 id="store-h">About {store.name}</h2>
            <p className="mk-fine">
              Run by {store.owner} · {streetAndArea(store)}
            </p>
            <p className="mk-prose">{store.about}</p>
            <dl className="mk-facts">
              <div>
                <dt>Footfall</dt>
                <dd>{store.footfall}</dd>
              </div>
              <div>
                <dt>Sells most</dt>
                <dd>{store.interests.join(', ')}</dd>
              </div>
              <div>
                <dt>This shelf</dt>
                <dd>
                  {shelf.widthCm} × {shelf.heightCm} × {shelf.depthCm} cm (width, height, depth)
                </dd>
              </div>
              <div>
                <dt>Looking for</dt>
                <dd>{shelf.wanted}</dd>
              </div>
            </dl>
            <Link className="mk-link mk-more" to={`/stores/${store.id}`}>
              See the store’s profile
            </Link>
          </section>

          <section className="mk-sec" aria-labelledby="terms-h">
            <h2 id="terms-h">Terms</h2>
            <dl className="mk-facts">
              <div>
                <dt>Store’s terms</dt>
                <dd>{store.terms}</dd>
              </div>
              <div>
                <dt>Unsold packs</dt>
                <dd>{shelf.returnTerms}</dd>
              </div>
              <div>
                <dt>Stock</dt>
                <dd>Consignment: you own the packs until they sell. Days without a photo can be credited, never more than the fee.</dd>
              </div>
              <div>
                <dt>Dates</dt>
                <dd>
                  Open {fmtDate(shelf.availableFrom)} to {fmtDate(shelf.availableUntil)}, in trials of {shelf.durationDays} days
                </dd>
              </div>
            </dl>
          </section>

          {hasHistory && (
            <section className="mk-sec" aria-labelledby="past-h">
              <h2 id="past-h">Past trials at this store</h2>
              <PastTrials storeId={store.id} />
            </section>
          )}
        </div>
      </div>

      {other.length > 0 && (
        <section className="mk-sec" aria-labelledby="more-h">
          <h2 id="more-h">More shelves at {store.name}</h2>
          <div className="mk-grid">
            {other.map((s) => (
              <ShelfCard key={s.id} shelf={s} store={store} />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

export function StoreThumb({ store }: { store: Store }) {
  return <Photo k={storePhoto(store.id)} sizes="320px" />
}
