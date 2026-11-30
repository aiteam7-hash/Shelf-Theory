/*
  The public landing page (route /). Every figure comes from useStore().db.
  sections: intro film (scroll-scrubbed, src/components/IntroScrub) · #plan Shelf AI prompt · #shelves · #trial · #stores · #pricing
  Anchor links (/#trial) are scrolled by PublicLayout in App.tsx, through Lenis when it runs.
*/
import { useMemo, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../lib/store'
import { bookingMoney, byId, checkoutTotals, perDayCredit, stockSummary } from '../lib/logic'
import { dateRange, fmtDate, rupees, today } from '../lib/format'
import { PHOTOS, photoSet, photoSrc, shelfPhoto, type PhotoKey } from '../lib/photos'
import type { DB, Product, Shelf } from '../lib/types'
import { PlanBuilder } from '../components/ShelfAI'
import { IntroScrub } from '../components/IntroScrub'
import './landing.css'

const STORES_PHOTO: PhotoKey = 'sweet-shop'
// a shopfront whose own name is readable on its sign: never under another store's name
const NOT_IN_CARDS: PhotoKey[] = ['provisions-front']

export default function Landing() {
  const { db } = useStore()
  const open = useMemo(() => db.shelves.filter((sh) => sh.status === 'open'), [db])
  const cards = useMemo(() => pickCards(open), [open])
  return (
    <>
      <IntroScrub />
      <Ask />
      <Shelves db={db} shelves={cards} total={open.length} />
      <How db={db} />
      <Stores />
      <Pricing db={db} />
    </>
  )
}

/** Three open shelves from different stores, none with a photograph used elsewhere on the page. */
function pickCards(open: Shelf[]): Shelf[] {
  const used = new Set<PhotoKey>([STORES_PHOTO, ...NOT_IN_CARDS])
  const stores = new Set<string>()
  const out: Shelf[] = []
  for (const s of [...open].sort((a, b) => a.availableFrom.localeCompare(b.availableFrom) || a.feePaise - b.feePaise)) {
    const k = shelfPhoto(s.id, s.storeId)
    if (used.has(k) || stores.has(s.storeId)) continue
    used.add(k)
    stores.add(s.storeId)
    out.push(s)
    if (out.length === 3) break
  }
  return out
}

/* ---------- Shelf AI: one sentence in, a trial plan out ---------- */
function Ask() {
  return (
    <section className="lp-ask" id="plan" aria-labelledby="ask-h">
      <div className="wrap lp-ask__in">
        <div className="lp-ask__head">
          <h2 id="ask-h" className="lp-h2">Describe your product. Get a trial plan.</h2>
          <p className="lp-intro">Product, budget and area in one line. Shelf AI ranks the open shelves, prices the trial and estimates sales from past trials.</p>
        </div>
        <PlanBuilder />
      </div>
    </section>
  )
}

/* ---------- open shelves: three real listings ---------- */
function Shelves({ db, shelves, total }: { db: DB; shelves: Shelf[]; total: number }) {
  const t = today()
  return (
    <section className="lp-s" id="shelves" aria-labelledby="shelves-h">
      <div className="wrap">
        <div className="lp-head">
          <h2 id="shelves-h" className="lp-h2">{total} open shelves in Bengaluru kiranas</h2>
          <p className="lp-intro">Each store sets its own fee, dates and the category it wants. Every shelf is measured in centimetres.</p>
        </div>
        <ul className="lp-cards" role="list">
          {shelves.map((s) => {
            const st = byId(db.stores, s.storeId)
            const k = shelfPhoto(s.id, s.storeId)
            return (
              <li key={s.id}>
                <Link className="lp-card" to={`/shelves/${s.id}`}>
                  <span className="lp-photo lp-card__photo">
                    <img src={photoSrc(k, true)} srcSet={photoSet(k)} sizes="(min-width: 640px) 34vw, 180px" alt={PHOTOS[k].alt} loading="lazy" decoding="async" />
                  </span>
                  <span className="lp-card__body">
                    <span className="lp-card__store">{st?.name}</span>
                    <span className="lp-card__meta">{st?.neighbourhood} · {s.title}, {s.widthCm} cm</span>
                    <span className="lp-card__price">
                      <b>{rupees(s.feePaise)}</b> for {s.durationDays} days · from {fmtDate(s.availableFrom > t ? s.availableFrom : t)}
                    </span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
        <p className="lp-more">
          <Link className="lp-btn lp-btn--quiet" to="/shelves">See open shelves</Link>
        </p>
      </div>
    </section>
  )
}

/* ---------- how a trial works: four steps, each with a figure from the running trial ---------- */
function How({ db }: { db: DB }) {
  const b = [...db.bookings].filter((x) => x.status === 'active').sort((x, y) => y.startDate.localeCompare(x.startDate))[0]
  const store = b && byId(db.stores, b.storeId)
  const product = b && byId(db.products, b.productId)
  const s = b ? stockSummary(db, b.id) : null
  const m = b ? bookingMoney(db, b) : null
  const photos = b ? new Set(db.photos.filter((x) => x.bookingId === b.id).map((x) => x.date)).size : 0
  const steps = [
    { h: 'Book a measured shelf', p: 'Pick a shelf by width, position and area. The store accepts and you pay once.', n: b ? rupees(b.feePaise) : '', k: b ? `for ${b.durationDays} days` : '' },
    { h: 'Send the packs', p: 'They go on the agreed board at true width, as many as fit.', n: s ? String(s.delivered) : '', k: 'packs delivered' },
    { h: 'A photo every evening', p: 'The store photographs the shelf daily. A missed day is credited back.', n: String(photos), k: 'daily photos so far' },
    { h: 'Decide with the numbers', p: 'Sales are recorded as they happen. Renew, move or take unsold packs back.', n: s ? String(s.sold) : '', k: m ? `sold · ${rupees(m.retailerEarnings)} to the store` : 'sold' },
  ]
  return (
    <section className="lp-s lp-how" id="trial" aria-labelledby="trial-h">
      <div className="wrap">
        <div className="lp-head">
          <h2 id="trial-h" className="lp-h2">How a shelf trial works</h2>
          <p className="lp-intro">{b && store && product ? `Figures from a trial running now: ${product.name} at ${store.name}, ${store.neighbourhood}.` : 'Four steps from booking to decision.'}</p>
        </div>
        <ol className="lp-how__steps">
          {steps.map((x) => (
            <li key={x.h}>
              <p className="lp-how__n lp-num">{x.n}</p>
              <p className="lp-how__k">{x.k}</p>
              <h3>{x.h}</h3>
              <p>{x.p}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

/* ---------- store owners ---------- */
function Stores() {
  return (
    <section className="lp-s lp-surface" id="stores" aria-labelledby="stores-h">
      <div className="wrap">
        <div className="lp-split lp-split--text">
          <div className="lp-stores__text">
            <h2 id="stores-h" className="lp-h2">Earn from shelf space you already have</h2>
            <p className="lp-intro">List a measured section of a shelf, set your fee and dates, and approve the brands you want to stock.</p>
            <dl className="lp-rows">
              <div><dt>Shelf fee</dt><dd>Yours, less Shelf Theory’s 10%</dd></div>
              <div><dt>Each pack sold</dt><dd>Your margin: MRP less the brand’s price</dd></div>
              <div><dt>Every evening</dt><dd>One shelf photo and the day’s sales</dd></div>
              <div><dt>At the end</dt><dd>Unsold packs go back to the brand</dd></div>
            </dl>
            <p>
              <Link className="lp-btn lp-btn--quiet" to="/signup?role=retailer">List your shelf</Link>
            </p>
          </div>
          <span className="lp-photo lp-stores__photo">
            <img src={photoSrc(STORES_PHOTO)} srcSet={`${photoSrc(STORES_PHOTO, true)} 683w, ${photoSrc(STORES_PHOTO)} 1365w`} sizes="(min-width: 1024px) 50vw, 100vw" alt={PHOTOS[STORES_PHOTO].alt} loading="lazy" decoding="async" />
          </span>
        </div>
      </div>
    </section>
  )
}

/* ---------- prices: one real trial's money, both sides ---------- */
function Pricing({ db }: { db: DB }) {
  const b = [...db.bookings]
    .filter((x) => x.status === 'active' && stockSummary(db, x.id).sold > 0)
    .sort((x, y) => y.feePaise - x.feePaise)[0]
  const store = b && byId(db.stores, b.storeId)
  const product: Product | undefined = b && byId(db.products, b.productId)
  const m = b && bookingMoney(db, b)
  // packs sold on each day of the trial, from the store's own sales records
  const perDay = b ? dateRange(b.startDate, b.endDate).map((date) => ({ date, n: db.stock.filter((x) => x.bookingId === b.id && x.kind === 'sold' && x.date === date).reduce((a, x) => a + x.qty, 0) })) : []
  const top = Math.max(1, ...perDay.map((d) => d.n))
  const t = today()
  return (
    <section className="lp-s lp-surface" id="pricing" aria-labelledby="pricing-h">
      <div className="wrap">
        <div className="lp-head">
          <h2 id="pricing-h" className="lp-h2">Fees and payouts on one trial</h2>
          {b && store && product && (
            <p className="lp-intro">
              A {b.durationDays}-day trial of {product.name} at {store.name}, {store.neighbourhood}, as both sides see it today. The shelf fee is paid once, when the store accepts.
            </p>
          )}
        </div>
        {b && m && product && store && (
          <div className="lp-pay" data-ui>
            <div className="lp-panel">
              <p className="lp-pay__who">The brand, {byId(db.suppliers, b.supplierId)?.name}</p>
              <p className="lp-pay__big">{rupees(m.proceedsOwed)}<span>paid for {m.sold} packs so far</span></p>
              <Split
                title={`Each pack sold at ${rupees(product.mrpPaise)} MRP`}
                parts={[
                  { who: 'The brand', v: product.proceedsPaise, tone: 'brand' },
                  { who: 'The store', v: product.mrpPaise - product.proceedsPaise, tone: 'store' },
                ]}
              />
              <dl className="lp-rows lp-rows--money">
                <div><dt>Shelf fee, paid once</dt><dd>{rupees(m.fee)}</dd></div>
                <div><dt>A day without a photo, credited back</dt><dd>{rupees(perDayCredit(b.feePaise, b.durationDays))}</dd></div>
              </dl>
            </div>
            <div className="lp-panel">
              <p className="lp-pay__who">The store, {store.name}</p>
              <p className="lp-pay__big">{rupees(m.retailerEarnings)}<span>earned so far</span></p>
              <Split
                title={`The ${b.durationDays}-day shelf fee, ${rupees(b.feePaise)}`}
                parts={[
                  { who: 'The store', v: checkoutTotals(b.feePaise, b.commissionBps).retailerShare, tone: 'store' },
                  { who: `Shelf Theory, ${b.commissionBps / 100}%`, v: checkoutTotals(b.feePaise, b.commissionBps).commission, tone: 'us' },
                ]}
              />
              <dl className="lp-rows lp-rows--money">
                <div><dt>Margin on {m.sold} packs sold</dt><dd>{rupees(m.retailerMargin)}</dd></div>
                <div><dt>Stock bought up front</dt><dd className="lp-text">None, it is on consignment</dd></div>
              </dl>
            </div>
            <div className="lp-panel lp-pay__chart">
              <div className="lp-pay__charthead">
                <h3>Packs sold each day</h3>
                <span className="lp-num">{m.sold} of {stockSummary(db, b.id).delivered} delivered</span>
              </div>
              <ol className="lp-bars" aria-label={`Packs of ${product.name} sold each day: ${perDay.filter((d) => d.date <= t).map((d) => `${fmtDate(d.date)} ${d.n}`).join(', ')}`}>
                {perDay.map((d) => (
                  <li key={d.date} className={d.date > t ? 'is-later' : undefined} style={{ '--v': d.n / top } as React.CSSProperties}>
                    <span className="lp-bars__n">{d.date <= t ? d.n : ''}</span>
                    <i />
                    <span className="lp-bars__d">{fmtDate(d.date).split(' ')[0]}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

// one amount split between the people it goes to, as a bar to scale
function Split({ title, parts }: { title: string; parts: { who: string; v: number; tone: 'brand' | 'store' | 'us' }[] }) {
  const total = parts.reduce((a, p) => a + p.v, 0)
  return (
    <figure className="lp-money" aria-label={`${title}: ${parts.map((p) => `${p.who} ${rupees(p.v)}`).join(', ')}`}>
      <figcaption>{title}</figcaption>
      <div className="lp-money__bar" aria-hidden="true">
        {parts.map((p) => (
          <i key={p.who} className={`is-${p.tone}`} style={{ flexGrow: p.v / total }} />
        ))}
      </div>
      <dl>
        {parts.map((p) => (
          <div key={p.who}>
            <dt><i className={`is-${p.tone}`} />{p.who}</dt>
            <dd>{rupees(p.v)} <span>{Math.round((p.v / total) * 100)}%</span></dd>
          </div>
        ))}
      </dl>
    </figure>
  )
}
