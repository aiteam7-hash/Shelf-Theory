/*
  The public landing page (route /). Photo-led, every figure from useStore().db.
  kind software (a marketplace web app) · hero: product (head row, then the shelf photograph edge to edge)
  effect: the hero photograph develops through a vgpu shader in step with the words (src/fx), still without WebGPU
  moment: #fit, the planogram fills pack by pack as the section scrolls in (data-scroll-moment)
  sections: hero · #shelves · #fit · #trial · #stores · #pricing · footer.closing (App.tsx)
*/
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { useStore } from '../lib/store'
import { HOME } from '../lib/auth'
import { MAX_VISIBLE, bookingMoney, bookingPhase, byId, dayInfos, evidenceLabel, maxFronts, perDayCredit, stockSummary } from '../lib/logic'
import { dateRange, fmtDate, fmtDay, rupees, today } from '../lib/format'
import { PHOTOS, photoSet, photoSrc, shelfPhoto, type PhotoKey } from '../lib/photos'
import type { Booking, DB, Product, Shelf } from '../lib/types'
import { Planogram } from '../components/Planogram'
import { ProductPack } from '../art/art'
import { HeroPhoto } from '../fx/HeroPhoto'
import './landing.css'

const HERO_PHOTO: PhotoKey = 'biscuit-aisle'
const STORES_PHOTO: PhotoKey = 'sweet-shop'
// a shopfront whose own name is readable on its sign: never under another store's name
const NOT_IN_CARDS: PhotoKey[] = ['provisions-front']
const EASE = [0.22, 1, 0.36, 1] as const

export default function Landing() {
  const { db } = useStore()
  const loc = useLocation()

  // header links to /#id arrive through the router, which does not scroll
  useEffect(() => {
    if (!loc.hash) return
    document.getElementById(decodeURIComponent(loc.hash.slice(1)))?.scrollIntoView()
  }, [loc.hash, loc.key])

  const open = useMemo(() => db.shelves.filter((s) => s.status === 'open'), [db])
  const fitShelf = open.find((s) => s.widthCm === 60 && /cookie|biscuit/i.test(s.category)) ?? [...open].sort((a, b) => b.widthCm - a.widthCm)[0]
  const cards = useMemo(() => pickCards(open, fitShelf), [open, fitShelf])
  const days = open.map((s) => s.durationDays)

  return (
    <>
      <Hero minDays={Math.min(...days)} maxDays={Math.max(...days)} />
      <Shelves db={db} shelves={cards} total={open.length} />
      {fitShelf && <Fit db={db} shelf={fitShelf} />}
      <Trial db={db} />
      <Stores />
      <Pricing db={db} />
    </>
  )
}

/** Three open shelves from different stores, none with a photograph used elsewhere on the page. */
function pickCards(open: Shelf[], fit?: Shelf): Shelf[] {
  const used = new Set<PhotoKey>([HERO_PHOTO, STORES_PHOTO, ...NOT_IN_CARDS])
  if (fit) used.add(shelfPhoto(fit.id, fit.storeId))
  const stores = new Set<string>()
  const out: Shelf[] = []
  for (const s of [...open].sort((a, b) => a.availableFrom.localeCompare(b.availableFrom) || a.feePaise - b.feePaise)) {
    const k = shelfPhoto(s.id, s.storeId)
    if (s === fit || used.has(k) || stores.has(s.storeId)) continue
    used.add(k)
    stores.add(s.storeId)
    out.push(s)
    if (out.length === 3) break
  }
  return out
}

/* ---------- hero: the words enter while the shelf photograph develops ---------- */
function Hero({ minDays, maxDays }: { minDays: number; maxDays: number }) {
  const { user } = useStore()
  const reduce = useReducedMotion()
  const [start, setStart] = useState<number | null>(null)
  const go = useCallback(() => setStart((t) => t ?? performance.now()), [])
  // the words wait for the first developed frame, 300 ms at most
  useEffect(() => {
    const id = window.setTimeout(go, reduce ? 0 : 300)
    return () => window.clearTimeout(id)
  }, [go, reduce])
  const on = start !== null
  const up = (i: number) => ({
    initial: reduce ? (false as const) : { opacity: 0, y: 12 },
    animate: on ? { opacity: 1, y: 0 } : undefined,
    transition: { duration: 0.52, ease: EASE, delay: 0.36 + i * 0.06 },
  })
  const range = minDays === maxDays ? `${minDays}` : `${minDays} to ${maxDays}`

  return (
    <section className="lp-hero" data-enter aria-labelledby="hero-h">
      {/* the photograph is the whole first screen; the words sit on its shaded floor */}
      <HeroPhoto className="lp-hero__stage" photo={HERO_PHOTO} focus={[0.5, 0.55]} start={start} onReady={go} />
      <div className="wrap">
        <div className="hero-text">
        <div className="lp-hero__head">
          <h1 id="hero-h" className="lp-h1">
            <span className="lp-mask">
              <motion.span className="lp-rise" initial={reduce ? false : { y: '108%' }} animate={on ? { y: '0%' } : undefined} transition={{ duration: 0.7, ease: EASE }}>
                Kirana shelf trials for food brands
              </motion.span>
            </span>
          </h1>
          <motion.p className="lp-hero__lead" {...up(0)}>
            Book {range} days on a measured shelf in a Bengaluru kirana. The store sends a shelf photo every day, records each sale and returns unsold packs.
          </motion.p>
          <div className="lp-hero__actions">
            <motion.span {...up(1)}>
              {user ? (
                <Link className="lp-btn lp-btn--primary" to={HOME[user.role]}>Open workspace</Link>
              ) : (
                <Link className="lp-btn lp-btn--primary" to="/signup?role=supplier">Start a shelf trial</Link>
              )}
            </motion.span>
            <motion.span {...up(2)}>
              <Link className="lp-btn lp-btn--quiet" to="/shelves">See open shelves</Link>
            </motion.span>
          </div>
        </div>
        </div>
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

/* ---------- what fits: the shelf's photograph beside its planogram (the page's scroll moment) ---------- */
function Fit({ db, shelf }: { db: DB; shelf: Shelf }) {
  const store = byId(db.stores, shelf.storeId)
  const k = shelfPhoto(shelf.id, shelf.storeId)
  const first = db.products.find((p) => shelf.category.toLowerCase().includes(p.category.toLowerCase())) ?? db.products[0]
  const [pid, setPid] = useState(first?.id)
  const product = byId(db.products, pid) ?? first
  const fit = product ? Math.min(MAX_VISIBLE, maxFronts(shelf.widthCm, product.packWidthCm)) : 0
  // six packs at most, the shelf's own category first
  const picks = [...db.products].sort((a, b) => +(b.id === first?.id) - +(a.id === first?.id)).slice(0, 6)
  const plan = useRef<HTMLDivElement>(null)
  const shown = usePlaced(plan, fit)

  return (
    <section className="lp-s lp-g2m" id="fit" data-scroll-moment aria-labelledby="fit-h">
      <div className="wrap lp-fit">
        <div className="lp-fit__a">
          <div className="lp-head">
            <h2 id="fit-h" className="lp-h2">What fits on a shelf</h2>
            <p className="lp-intro">Pick a pack. The shelf plan stands it at true width on this {shelf.widthCm} cm shelf and shows the space left free.</p>
          </div>
          <span className="lp-photo lp-fit__photo">
            <img src={photoSrc(k)} srcSet={photoSet(k)} sizes="(min-width: 1024px) 55vw, 140vw" alt={PHOTOS[k].alt} loading="lazy" decoding="async" />
          </span>
        </div>
        <div className="lp-panel lp-fit__panel" ref={plan} data-ui>
          <div className="lp-fit__top">
            <p>
              <b>{store?.name}</b>
              <span>{store?.neighbourhood} · {shelf.location} · <span className="lp-num">{rupees(shelf.feePaise)}</span> for {shelf.durationDays} days</span>
            </p>
            <Link className="lp-btn lp-btn--quiet lp-btn--sm" to={`/shelves/${shelf.id}`}>Book this shelf</Link>
          </div>
          {product && <Planogram widthCm={shelf.widthCm} product={product} facings={shown} clearanceCm={22} />}
          <fieldset className="lp-picker">
            <legend>Your pack</legend>
            {picks.map((p) => (
              <button key={p.id} type="button" aria-pressed={p.id === product?.id} onClick={() => setPid(p.id)}>
                <ProductPack product={p} className="lp-picker__pack" />
                <span>
                  {p.name}
                  <small>{p.packWidthCm} cm wide</small>
                </span>
              </button>
            ))}
          </fieldset>
        </div>
      </div>
    </section>
  )
}

/** Packs placed so far: none while the planogram is below the screen, all of them once it is well in view. */
function usePlaced(ref: React.RefObject<HTMLElement | null>, fit: number) {
  const reduce = useReducedMotion()
  const [n, setN] = useState(reduce ? fit : 0)
  useEffect(() => {
    if (reduce) return setN(fit)
    let raf = 0
    const read = () => {
      raf = 0
      const el = ref.current
      if (!el) return
      const vh = window.innerHeight
      const p = (vh - el.getBoundingClientRect().top) / (vh * 0.5)
      setN(Math.round(Math.min(1, Math.max(0, p)) * fit))
    }
    const on = () => {
      if (!raf) raf = requestAnimationFrame(read)
    }
    read()
    window.addEventListener('scroll', on, { passive: true })
    window.addEventListener('resize', on)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', on)
      window.removeEventListener('resize', on)
    }
  }, [ref, fit, reduce])
  return n
}

/* ---------- the brand's trial page: a real booking, day by day ---------- */
function Trial({ db }: { db: DB }) {
  const b = [...db.bookings].filter((x) => x.status === 'active').sort((x, y) => y.startDate.localeCompare(x.startDate))[0]
  return (
    <section className="lp-s" id="trial" aria-labelledby="trial-h">
      <div className="wrap">
        <div className="lp-head">
          <h2 id="trial-h" className="lp-h2">A shelf photo for every day of the trial</h2>
          <p className="lp-intro">The store uploads one photo each evening and records sales as they happen. A day without a photo is credited at the daily rate.</p>
        </div>
        {b && <TrialFrame db={db} b={b} />}
      </div>
    </section>
  )
}

function TrialFrame({ db, b }: { db: DB; b: Booking }) {
  const store = byId(db.stores, b.storeId)
  const shelf = byId(db.shelves, b.shelfId)
  const product = byId(db.products, b.productId)
  const supplier = byId(db.suppliers, b.supplierId)
  const stock = stockSummary(db, b.id)
  const days = dayInfos(db, b)
  const past = days.filter((d) => d.date <= today())
  const checked = past.filter((d) => d.state === 'verified').length
  const sold = new Map<string, number>()
  for (const s of db.stock) if (s.bookingId === b.id && s.kind === 'sold') sold.set(s.date, (sold.get(s.date) ?? 0) + s.qty)
  const cutoff = store?.terms.split('.')[0]

  return (
    <div className="lp-app" data-ui>
      <div className="lp-app__bar">
        <span className="lp-app__crumb">
          {supplier?.name} <i>/</i> Trials <i>/</i> <b>{store?.name}</b>
        </span>
        <span className="lp-chip" data-tone="info">{bookingPhase(db, b)}</span>
      </div>
      <div className="lp-app__head">
        {product && <ProductPack product={product} className="lp-app__pack" />}
        <div className="lp-app__what">
          <b>{product?.name}, {product?.packSize}</b>
          <span>{store?.name}, {store?.neighbourhood} · {shelf?.location}</span>
        </div>
        <dl className="lp-app__stats">
          <div><dt>Delivered</dt><dd>{stock.delivered}</dd></div>
          <div><dt>Sold</dt><dd>{stock.sold}</dd></div>
          <div><dt>On the shelf</dt><dd>{stock.remaining}</dd></div>
          <div><dt>Photos checked</dt><dd>{checked} of {past.length}</dd></div>
          <div><dt>Shelf fee</dt><dd>{rupees(b.feePaise)}</dd></div>
        </dl>
      </div>
      <ol className="lp-days">
        {days.map((d) => (
          <li key={d.date} className="lp-day" data-state={d.state}>
            <span className="lp-day__date">{fmtDay(d.date)}</span>
            <span className="lp-day__state">{evidenceLabel[d.state]}</span>
            <span className="lp-day__sold">{sold.get(d.date) ? `${sold.get(d.date)} sold` : ''}</span>
          </li>
        ))}
      </ol>
      <div className="lp-app__foot">
        <span>{cutoff}</span>
        <span>Credit for a missed day: {rupees(perDayCredit(b.feePaise, b.durationDays))}</span>
      </div>
    </div>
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
        {b && m && product && (
          <div className="lp-pay" data-ui>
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
            <div className="lp-panel">
              <h3>The brand</h3>
              <dl className="lp-rows lp-rows--money">
                <div><dt>Shelf fee for {b.durationDays} days</dt><dd>{rupees(m.fee)}</dd></div>
                <div><dt>Credit for a day without a photo</dt><dd>{rupees(perDayCredit(b.feePaise, b.durationDays))}</dd></div>
                <div><dt>Unsold packs</dt><dd className="lp-text">Returned, or paid at your price</dd></div>
                <div className="is-total"><dt>Paid to you for {m.sold} packs sold</dt><dd>{rupees(m.proceedsOwed)}</dd></div>
              </dl>
            </div>
            <div className="lp-panel">
              <h3>The store</h3>
              <dl className="lp-rows lp-rows--money">
                <div><dt>Shelf fee</dt><dd>{rupees(m.netFee)}</dd></div>
                <div><dt>Shelf Theory’s {b.commissionBps / 100}%</dt><dd>−{rupees(m.commission)}</dd></div>
                <div><dt>Margin on {m.sold} packs at {rupees(product.mrpPaise - product.proceedsPaise)} each</dt><dd>{rupees(m.retailerMargin)}</dd></div>
                <div className="is-total"><dt>Paid to the store</dt><dd>{rupees(m.retailerEarnings)}</dd></div>
              </dl>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
