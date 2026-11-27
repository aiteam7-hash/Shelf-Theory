import { useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { useStore } from '../lib/store'
import { Photo, ShelfCard } from '../components/ShelfCard'
import { PastTrials, streetAndArea } from './ShelfDetail'
import { ProductPack } from '../art/art'
import { Badge, Empty } from '../components/ui'
import { bookingMoney, byId, productOf, shelfOf, storeOf, supplierOf } from '../lib/logic'
import { rupees } from '../lib/format'
import { inviteSupplier } from '../lib/actions'
import { productPhoto, storePhoto } from '../lib/photos'
import './market.css'

const useEnter = () => {
  const reduce = useReducedMotion()
  return { initial: reduce ? false : { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.25, ease: 'easeOut' } } as const
}

export function StoreProfile() {
  const { id } = useParams()
  const { db } = useStore()
  const enter = useEnter()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [id])
  const store = byId(db.stores, id)
  if (!store)
    return (
      <div className="wrap mk">
        <Empty
          title="Store not found"
          action={
            <Link className="btn" to="/shelves">
              See open shelves
            </Link>
          }
        />
      </div>
    )
  const shelves = db.shelves.filter((s) => s.storeId === store.id && s.status === 'open')
  const done = db.bookings.filter((b) => b.storeId === store.id && b.status === 'completed').length
  return (
    <div className="wrap mk">
      <nav className="mk-crumbs" aria-label="Breadcrumb">
        <Link to="/shelves">Shelves</Link>
        <span aria-hidden>/</span>
        <span aria-current="page">{store.name}</span>
      </nav>
      <motion.div {...enter}>
        <Photo k={storePhoto(store.id)} eager sizes="(max-width: 1240px) 100vw, 1240px" className="mk-photo mk-banner" />
        <h1 className="mk-title">{store.name}</h1>
        <p className="mk-sub">
          {store.neighbourhood} · run by {store.owner}
        </p>
        <p className="mk-prose mk-lede">{store.about}</p>
      </motion.div>
      <dl className="mk-facts mk-facts-4">
        <div>
          <dt>Sells most</dt>
          <dd>{store.interests.join(', ')}</dd>
        </div>
        <div>
          <dt>Footfall</dt>
          <dd>{store.footfall}</dd>
        </div>
        <div>
          <dt>Address</dt>
          <dd>{streetAndArea(store)}</dd>
        </div>
        <div>
          <dt>Trial terms</dt>
          <dd>{store.terms}</dd>
        </div>
      </dl>
      <section className="mk-sec" aria-labelledby="open-h">
        <h2 id="open-h">
          Open shelves <span className="mk-n">{shelves.length}</span>
        </h2>
        {shelves.length ? (
          <div className="mk-grid">
            {shelves.map((s) => (
              <ShelfCard key={s.id} shelf={s} store={store} />
            ))}
          </div>
        ) : (
          <Empty
            title="No open shelves right now"
            action={
              <Link className="btn" to="/shelves">
                See shelves in other stores
              </Link>
            }
          />
        )}
      </section>
      <section className="mk-sec" aria-labelledby="past-h">
        <h2 id="past-h">
          Past trials <span className="mk-n">{done}</span>
        </h2>
        <PastTrials storeId={store.id} />
      </section>
    </div>
  )
}

export function SupplierProfile() {
  const { id } = useParams()
  const { db, session, run, user } = useStore()
  const enter = useEnter()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [id])
  const sup = byId(db.suppliers, id)
  if (!sup)
    return (
      <div className="wrap mk">
        <Empty title="Brand not found" action={<Link className="btn" to="/shelves">See open shelves</Link>} />
      </div>
    )
  const prods = db.products.filter((p) => p.supplierId === sup.id)
  const isRetailer = user?.role === 'retailer'
  const myShelves = isRetailer ? db.shelves.filter((s) => s.storeId === session.storeId && s.status === 'open') : []
  const trials = db.bookings.filter((b) => b.supplierId === sup.id && ['active', 'completed'].includes(b.status))
  const areas = [...new Set(trials.map((b) => storeOf(db, b).neighbourhood))]
  return (
    <div className="wrap mk">
      <motion.div className="mk-head" {...enter}>
        <h1>{sup.name}</h1>
        <p className="mk-sub">{sup.tagline}</p>
        <p className="mk-prose mk-lede">{sup.about}</p>
        {areas.length > 0 && <p className="mk-fine">Trials so far in {areas.join(', ')}.</p>}
      </motion.div>
      <section className="mk-sec" aria-labelledby="prod-h">
        <h2 id="prod-h">
          Products <span className="mk-n">{prods.length}</span>
        </h2>
        {prods.length ? (
          <div className="mk-grid">
            {prods.map((p) => (
              <article key={p.id} className="mk-product">
                <Photo k={productPhoto(p.id, p.art.kind)} sizes="(max-width: 600px) 100vw, (max-width: 1000px) 50vw, 320px" />
                <div className="mk-product-body">
                  <ProductPack product={p} className="mk-product-art" />
                  <div className="mk-card-body">
                    <h3>{p.name}</h3>
                    <p>
                      {p.variant} · {p.packSize}
                    </p>
                    <p>
                      {p.packWidthCm} × {p.packHeightCm} cm pack · {p.category}
                    </p>
                    <p className="mk-card-price">
                      <b>{rupees(p.mrpPaise)}</b> MRP · store keeps {rupees(p.mrpPaise - p.proceedsPaise)}
                    </p>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="mk-fine">No products listed yet.</p>
        )}
      </section>
      {isRetailer && (
        <section className="mk-sec" aria-labelledby="inv-h">
          <h2 id="inv-h">Invite {sup.name} to one of your shelves</h2>
          {myShelves.length ? (
            <ul className="mk-list">
              {myShelves.map((s) => {
                const invited = db.invites.some((i) => i.shelfId === s.id && i.supplierId === sup.id)
                return (
                  <li key={s.id}>
                    <span>
                      <b>
                        {s.title}, {s.widthCm}&nbsp;cm
                      </b>
                      <small>
                        {rupees(s.feePaise)} for {s.durationDays} days · {s.category}
                      </small>
                    </span>
                    {invited ? (
                      <Badge tone="info">Invited</Badge>
                    ) : (
                      <button className="btn sm" onClick={() => run((d) => inviteSupplier(d, s.id, sup.id), `${sup.name} invited to apply.`)}>
                        Invite to apply
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="mk-fine">
              You have no open shelves.{' '}
              <Link className="mk-link" to="/app/retailer/shelves">
                List a shelf
              </Link>
            </p>
          )}
        </section>
      )}
    </div>
  )
}

export function ForRetailers() {
  const { db, user } = useStore()
  const enter = useEnter()
  const listTo = user?.role === 'retailer' ? '/app/retailer/shelves' : '/signup?role=retailer'
  const fees = db.shelves.map((s) => s.feePaise)
  const days = db.shelves.map((s) => s.durationDays)
  const listed = db.stores.filter((st) => db.shelves.some((s) => s.storeId === st.id))
  const rate = (db.bookings[0]?.commissionBps ?? 1000) / 100
  const rows = db.bookings
    .filter((b) => b.status === 'active' || b.status === 'completed')
    .map((b) => ({ b, m: bookingMoney(db, b), store: storeOf(db, b), p: productOf(db, b) }))
    .sort((x, y) => y.m.retailerEarnings - x.m.retailerEarnings)
  const best = rows.find((r) => r.b.status === 'completed') ?? rows[0]
  return (
    <div className="wrap mk">
      <motion.div className="mk-hero" {...enter}>
        <div className="mk-hero-copy">
          <h1>Earn from the shelf you already have</h1>
          <p className="mk-prose mk-lede">
            List a section of your store and approve the brands you want on it. You get the shelf fee and keep the margin on every pack that sells; unsold packs go back to the brand.
          </p>
          <div className="mk-actions">
            <Link className="btn accent lg" to={listTo}>
              List a shelf
            </Link>
            <Link className="btn quiet lg" to="/shelves">
              See what stores charge
            </Link>
          </div>
        </div>
        <Photo k="provisions-front" eager sizes="(max-width: 1000px) 100vw, 560px" className="mk-photo mk-hero-photo" />
      </motion.div>

      {fees.length > 0 && (
        <dl className="mk-facts mk-facts-4">
          <div>
            <dt>Shelf fees on Shelf Theory</dt>
            <dd>
              {rupees(Math.min(...fees))} to {rupees(Math.max(...fees))} a trial
            </dd>
          </div>
          <div>
            <dt>Trial length</dt>
            <dd>
              {Math.min(...days)} to {Math.max(...days)} days
            </dd>
          </div>
          <div>
            <dt>Platform commission</dt>
            <dd>{rate}% of the fee, nothing on sales</dd>
          </div>
          <div>
            <dt>Stores with listed shelves</dt>
            <dd>
              {listed.length} in {new Set(listed.map((s) => s.neighbourhood)).size} neighbourhoods
            </dd>
          </div>
        </dl>
      )}

      {best && (
        <section className="mk-sec mk-split" aria-labelledby="pay-h">
          <div>
            <h2 id="pay-h">What a trial paid {best.store.name}</h2>
            <p className="mk-prose">
              {best.p.name} by {supplierOf(db, best.b).name}, {best.b.durationDays} days on the {shelfOf(db, best.b).title.toLowerCase()} in {best.store.neighbourhood}
              {best.b.status === 'active' ? ', still running' : ''}.
            </p>
            <dl className="mk-lines">
              <div>
                <dt>Shelf fee{best.m.credits ? ' after credits' : ''}</dt>
                <dd>{rupees(best.m.netFee)}</dd>
              </div>
              <div className="mk-sub-line">
                <dt>Platform commission, {best.b.commissionBps / 100}%</dt>
                <dd>−{rupees(best.m.commission)}</dd>
              </div>
              <div>
                <dt>
                  Margin on {best.m.sold} packs sold at {rupees(best.p.mrpPaise - best.p.proceedsPaise)} each
                </dt>
                <dd>{rupees(best.m.retailerMargin)}</dd>
              </div>
              <div className="mk-total">
                <dt>The store earned</dt>
                <dd>{rupees(best.m.retailerEarnings)}</dd>
              </div>
            </dl>
          </div>
          <Photo k={storePhoto(best.store.id)} sizes="(max-width: 1000px) 100vw, 520px" className="mk-photo mk-split-photo" />
        </section>
      )}

      {rows.length > 1 && (
        <section className="mk-sec" aria-labelledby="all-h">
          <h2 id="all-h">Every trial so far</h2>
          <div className="mk-table">
            <table>
              <thead>
                <tr>
                  <th>Store</th>
                  <th>Product</th>
                  <th className="num">Fee to store</th>
                  <th className="num">Margin on sales</th>
                  <th className="num">Total</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ b, m, store, p }) => (
                  <tr key={b.id}>
                    <td>
                      <b>{store.name}</b>
                      <small className="mk-block">
                        {store.neighbourhood} · {b.status === 'active' ? 'running' : 'completed'}
                      </small>
                    </td>
                    <td>
                      {p.name}
                      <small className="mk-block">{m.sold} sold</small>
                    </td>
                    <td className="num">{rupees(m.retailerFeeShare)}</td>
                    <td className="num">{rupees(m.retailerMargin)}</td>
                    <td className="num">
                      <b>{rupees(m.retailerEarnings)}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="mk-sec mk-split mk-split-rev" aria-labelledby="how-h">
        <Photo k="grocery-aisle" sizes="(max-width: 1000px) 100vw, 520px" className="mk-photo mk-split-photo" />
        <div>
          <h2 id="how-h">What you do</h2>
          <dl className="mk-facts mk-facts-1">
            <div>
              <dt>List a shelf</dt>
              <dd>Measure the section, take a photo, and set the fee and the dates it is free.</dd>
            </div>
            <div>
              <dt>Approve a brand</dt>
              <dd>Brands send a request with their pack, how many show on the shelf and the stock they will send. You approve or decline.</dd>
            </div>
            <div>
              <dt>Photograph the shelf daily</dt>
              <dd>One photo a day from your phone shows the brand their packs are in place.</dd>
            </div>
            <div>
              <dt>Record sales, return the rest</dt>
              <dd>Note packs sold as they go. At the end, unsold packs go back or are settled at the supplier price.</dd>
            </div>
          </dl>
          <div className="mk-actions">
            <Link className="btn accent lg" to={listTo}>
              List a shelf
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
