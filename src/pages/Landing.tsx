/*
  The public landing page (route /). Photo-led, every figure from useStore().db.
  kind software (a marketplace web app) · hero: product (head row, then the shelf photograph edge to edge)
  effect: the hero photograph develops through a vgpu shader in step with the words (src/fx), still without WebGPU
  moments: #fit, the planogram fills pack by pack as the section scrolls in (usePlaced);
           #trial, a pinned, scrubbed GSAP story of one running booking (stacked on phones and under reduced motion)
  sections: hero · #shelves · #fit · #trial · #map · #stores · #pricing · footer.closing (App.tsx)
  Anchor links (/#trial) are scrolled by PublicLayout in App.tsx, through Lenis when it runs.
*/
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { useStore } from '../lib/store'
import { HOME } from '../lib/auth'
import { MAX_VISIBLE, bookingMoney, bookingPhase, byId, evidenceLabel, maxFronts, perDayCredit, stockSummary } from '../lib/logic'
import { dateRange, fmtDate, fmtDay, rupees, today } from '../lib/format'
import { PHOTOS, photoSet, photoSrc, shelfPhoto, type PhotoKey } from '../lib/photos'
import type { Booking, DB, Product, Shelf, Store } from '../lib/types'
import { Planogram } from '../components/Planogram'
import { PhotoView, ProductPack } from '../art/art'
import { HeroPhoto } from '../fx/HeroPhoto'
import { PlanBuilder } from '../components/ShelfAI'
import { IntroScrub } from '../components/IntroScrub'
import { StoreMap } from '../components/StoreMap'
import { BEATS, frameAt, lastFrame, sameFrame, soldThrough, trialStory, type Frame, type TrialStory } from './trialStory'
import './landing.css'

// figures that change as a visitor picks a pack (or scrolls the trial) roll through NumberFlow, loaded when first shown
const NumberFlow = lazy(() => import('@number-flow/react'))
function Flow({ value, paise = false }: { value: number; paise?: boolean }) {
  const cents = paise && value % 100 !== 0 ? 2 : 0
  return (
    <Suspense fallback={paise ? rupees(value) : String(value)}>
      <NumberFlow value={paise ? value / 100 : value} locales="en-IN" format={paise ? { style: 'currency', currency: 'INR', minimumFractionDigits: cents, maximumFractionDigits: cents } : undefined} />
    </Suspense>
  )
}

const HERO_PHOTO: PhotoKey = 'biscuit-aisle'
const STORES_PHOTO: PhotoKey = 'sweet-shop'
// a shopfront whose own name is readable on its sign: never under another store's name
const NOT_IN_CARDS: PhotoKey[] = ['provisions-front']
const EASE = [0.22, 1, 0.36, 1] as const

export default function Landing() {
  const { db } = useStore()

  const open = useMemo(() => db.shelves.filter((s) => s.status === 'open'), [db])
  const fitShelf = open.find((s) => s.widthCm === 60 && /cookie|biscuit/i.test(s.category)) ?? [...open].sort((a, b) => b.widthCm - a.widthCm)[0]
  const cards = useMemo(() => pickCards(open, fitShelf), [open, fitShelf])
  const days = open.map((s) => s.durationDays)

  return (
    <>
      <IntroScrub />
      <Hero db={db} open={open} minDays={Math.min(...days)} maxDays={Math.max(...days)} />
      <Shelves db={db} shelves={cards} total={open.length} />
      {fitShelf && <Fit db={db} shelf={fitShelf} />}
      <Trial db={db} />
      <MapSection db={db} open={open} />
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

/* ---------- hero: the shelf photograph develops, drifts in depth, and live listings float over it ---------- */
// how far each floating card sits in front of the photo: nearer cards move more with the pointer and on scroll
const CARD_DEPTH = [1, 0.62, 0.38]

/** Up to three open shelves from different stores for the hero's floating cards, cheapest first, never the hero's own photo. */
function heroCards(db: DB, open: Shelf[]) {
  const stores = new Set<string>()
  const out: { shelf: Shelf; store: Store }[] = []
  for (const shelf of [...open].sort((a, b) => a.feePaise - b.feePaise)) {
    const store = byId(db.stores, shelf.storeId)
    if (!store || stores.has(store.id) || shelfPhoto(shelf.id, shelf.storeId) === HERO_PHOTO) continue
    stores.add(store.id)
    out.push({ shelf, store })
    if (out.length === 3) break
  }
  return out
}

function Hero({ db, open, minDays, maxDays }: { db: DB; open: Shelf[]; minDays: number; maxDays: number }) {
  const { user } = useStore()
  const reduce = useReducedMotion()
  const root = useRef<HTMLElement>(null)
  const [start, setStart] = useState<number | null>(null)
  const go = useCallback(() => setStart((t) => t ?? performance.now()), [])
  // the words wait for the first developed frame, 300 ms at most
  useEffect(() => {
    const id = window.setTimeout(go, reduce ? 0 : 300)
    return () => window.clearTimeout(id)
  }, [go, reduce])
  const on = start !== null
  const up = (i: number) => ({
    initial: reduce ? (false as const) : { opacity: 0, y: 14 },
    animate: on ? { opacity: 1, y: 0 } : undefined,
    transition: { duration: 0.6, ease: EASE, delay: 0.42 + i * 0.07 },
  })
  const range = minDays === maxDays ? `${minDays}` : `${minDays} to ${maxDays}`
  const cards = useMemo(() => heroCards(db, open), [db, open])
  const areas = new Set(open.map((s) => byId(db.stores, s.storeId)?.neighbourhood).filter(Boolean)).size

  // the cards lean with a fine pointer (phones get the slow float only); one CSS variable pair, written once per frame
  useEffect(() => {
    const el = root.current
    if (!el || reduce || !matchMedia('(hover: hover) and (pointer: fine)').matches) return
    let raf = 0
    let x = 0
    let y = 0
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      x = (e.clientX - r.left) / r.width - 0.5
      y = (e.clientY - r.top) / r.height - 0.5
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0
          el.style.setProperty('--px', x.toFixed(3))
          el.style.setProperty('--py', y.toFixed(3))
        })
    }
    const leave = () => {
      el.style.setProperty('--px', '0')
      el.style.setProperty('--py', '0')
    }
    el.addEventListener('pointermove', move, { passive: true })
    el.addEventListener('pointerleave', leave)
    return () => {
      cancelAnimationFrame(raf)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerleave', leave)
    }
  }, [reduce])

  // scrolling away: the photo pushes in, the words lift off, the cards drift up at their own depths
  useEffect(() => {
    const el = root.current
    if (!el || reduce) return
    let ctx: { revert(): void } | null = null
    let dead = false
    Promise.all([import('gsap'), import('gsap/ScrollTrigger')])
      .then(([{ gsap }, { ScrollTrigger }]) => {
        if (dead) return
        gsap.registerPlugin(ScrollTrigger)
        ctx = gsap.context(() => {
          const tl = gsap.timeline({ defaults: { ease: 'none' }, scrollTrigger: { trigger: el, start: 'top top', end: 'bottom top', scrub: 0.6 } })
          tl.to('.lp-hero__media', { scale: 1.16, yPercent: 12 }, 0)
            .to('.lp-hero__shade', { opacity: 1 }, 0)
            .to('.lp-hero__words', { yPercent: -28, opacity: 0 }, 0)
          el.querySelectorAll<HTMLElement>('.lp-hcard__scroll').forEach((c, i) => tl.to(c, { y: -260 * CARD_DEPTH[i], opacity: 0 }, 0))
        }, el)
      })
      .catch(() => {})
    return () => {
      dead = true
      ctx?.revert()
    }
  }, [reduce])

  return (
    <section className="lp-hero" ref={root} data-enter aria-labelledby="hero-h">
      {/* the photograph is the whole first screen; the words sit on its shaded floor */}
      <div className="lp-hero__media">
        <HeroPhoto className="lp-hero__stage" photo={HERO_PHOTO} focus={[0.5, 0.55]} start={start} onReady={go} />
      </div>
      <div className="lp-hero__shade" aria-hidden="true" />

      {cards.length > 0 && (
        <ul className="lp-hcards" aria-label="Shelves taking trials now" role="list">
          {cards.map(({ shelf, store }, i) => {
            const k = shelfPhoto(shelf.id, shelf.storeId)
            return (
              <li key={shelf.id} className={`lp-hcard lp-hcard--${i}`} style={{ '--d': CARD_DEPTH[i] } as CSSProperties}>
                <div className="lp-hcard__scroll">
                  <motion.div
                    className="lp-hcard__enter"
                    initial={reduce ? false : { opacity: 0, y: 28, scale: 0.94 }}
                    animate={on ? { opacity: 1, y: 0, scale: 1 } : undefined}
                    transition={{ duration: 0.8, ease: EASE, delay: 0.85 + i * 0.16 }}
                  >
                    <div className="lp-hcard__lean">
                      <Link className="lp-hcard__in" to={`/shelves/${shelf.id}`} style={{ animationDelay: `${-i * 2.1}s` }}>
                        <img src={photoSrc(k, true)} alt="" width={64} height={64} loading="eager" decoding="async" />
                        <span className="lp-hcard__body">
                          <span className="lp-hcard__live">
                            <i aria-hidden="true" /> Taking trials
                          </span>
                          <b>{store.name}</b>
                          <span className="lp-hcard__meta">
                            {store.neighbourhood} · {shelf.widthCm} cm
                          </span>
                          <span className="lp-hcard__price">
                            <span className="lp-num">{rupees(shelf.feePaise)}</span> · {shelf.durationDays} days
                          </span>
                        </span>
                      </Link>
                    </div>
                  </motion.div>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <div className="wrap lp-hero__words">
        <div className="hero-text">
          <motion.p className="lp-hero__now" {...up(-4)}>
            <i aria-hidden="true" />
            {open.length} shelves open in {areas} Bengaluru neighbourhoods
          </motion.p>
          <div className="lp-hero__head">
            <h1 id="hero-h" className="lp-h1">
              {['Kirana shelf trials', 'for food brands'].map((line, i) => (
                <span key={line} className="lp-mask">
                  <motion.span className="lp-rise" initial={reduce ? false : { y: '110%' }} animate={on ? { y: '0%' } : undefined} transition={{ duration: 0.9, ease: EASE, delay: 0.08 + i * 0.12 }}>
                    {line}
                  </motion.span>
                </span>
              ))}
            </h1>
            <motion.p className="lp-hero__lead" {...up(0)}>
              Book {range} days on a measured shelf in a Bengaluru kirana. The store sends a shelf photo every day, records each sale and returns unsold packs.
            </motion.p>
            <motion.div className="lp-hero__ask" {...up(0.5)}>
              <PlanBuilder />
            </motion.div>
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
              {product && (
                <span className="lp-fit__per">
                  <span className="lp-num"><Flow value={product.proceedsPaise} paise /></span> to you for each pack of {product.name} sold
                </span>
              )}
            </p>
            <Link className="lp-btn lp-btn--quiet lp-btn--sm" to={`/shelves/${shelf.id}`}>Book this shelf</Link>
          </div>
          {product && (
            <div className="lp-fit__plan" style={{ '--ar': shelf.widthCm / 22 } as React.CSSProperties}>
              <Planogram widthCm={shelf.widthCm} product={product} facings={shown} clearanceCm={22} />
            </div>
          )}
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

/* ---------- how a shelf trial works: one running booking, told in five beats ---------- */
// pinned and scrubbed only where the text and the trial page sit side by side on one screen
const PIN = '(min-width: 1024px) and (min-height: 760px) and (prefers-reduced-motion: no-preference)'

function useMedia(q: string) {
  return useSyncExternalStore(
    (cb) => {
      const m = matchMedia(q)
      m.addEventListener('change', cb)
      return () => m.removeEventListener('change', cb)
    },
    () => matchMedia(q).matches,
    () => false,
  )
}

function Trial({ db }: { db: DB }) {
  const b = [...db.bookings].filter((x) => x.status === 'active').sort((x, y) => y.startDate.localeCompare(x.startDate))[0]
  const pinned = useMedia(PIN) && !!b
  return (
    <section className={pinned ? 'lp-s lp-story is-pinned' : 'lp-s lp-story'} id="trial" aria-labelledby="trial-h" style={{ '--beats': BEATS } as React.CSSProperties}>
      {b ? (
        <Story key={pinned ? 'pin' : 'stack'} db={db} b={b} pinned={pinned} />
      ) : (
        <div className="wrap">
          <h2 id="trial-h" className="lp-h2">How a shelf trial works</h2>
        </div>
      )}
    </section>
  )
}

function Story({ db, b, pinned }: { db: DB; b: Booking; pinned: boolean }) {
  const s = useMemo(() => trialStory(db, b), [db, b])
  const store = byId(db.stores, b.storeId)
  const shelf = byId(db.shelves, b.shelfId)
  const product = byId(db.products, b.productId)
  const supplier = byId(db.suppliers, b.supplierId)
  const root = useRef<HTMLDivElement>(null)
  const [frame, setFrame] = useState(() => lastFrame(s.past))

  useEffect(() => {
    const el = root.current
    // phones and short screens render the steps as they are: no scroll reveals (DESIGN.md)
    if (!pinned || !el || !shelf || !product || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let off = false
    let ctx: { revert: () => void } | undefined
    Promise.all([import('gsap'), import('gsap/ScrollTrigger')])
      .then(([{ gsap }, { ScrollTrigger }]) => {
        if (off) return
        gsap.registerPlugin(ScrollTrigger)
        ctx = gsap.context(() => {
          const src = el.querySelector<HTMLElement>('.lp-story__packsrc')!
          const row = () => el.querySelector<HTMLElement>('.pg-row')!
          // where the head's pack lands: the first slot on the shelf, at the pack's true width
          const land = () => {
            const a = src.getBoundingClientRect()
            const r = row().getBoundingClientRect()
            const scale = (r.width * product.packWidthCm) / shelf.widthCm / a.width
            return { x: r.left - a.left, y: r.bottom - a.top - a.height * scale, scale }
          }
          const tl = gsap.timeline({
            defaults: { ease: 'none' },
            scrollTrigger: {
              // the section's top meets the screen's top exactly when the trial screen starts to stick
              trigger: el.closest('section') ?? el,
              start: 'top top',
              end: 'bottom bottom',
              scrub: true,
              invalidateOnRefresh: true,
              onUpdate: (st) =>
                setFrame((f) => {
                  const n = frameAt(st.progress, s.past)
                  return sameFrame(f, n) ? f : n
                }),
            },
          })
          tl.fromTo('.lp-story__rule > i', { scaleX: 0 }, { scaleX: 1, duration: BEATS }, 0)
            .to('.lp-story__travel', { x: () => land().x, y: () => land().y, scale: () => land().scale, ease: 'power2.inOut', duration: 0.55 }, 0.35)
            .set('.lp-story__travel', { autoAlpha: 0 }, 0.98)
          setFrame(frameAt(tl.scrollTrigger?.progress ?? 1, s.past))
        }, el)
      })
      .catch(() => {}) // the story stays on its last frame, everything shown
    return () => {
      off = true
      ctx?.revert()
    }
  }, [pinned, s.past, shelf, product])

  if (!store || !shelf || !product) return null
  const cutoff = store.terms.split('.')[0]
  const m = s.money
  const brand = supplier?.name ?? 'The brand'
  const steps = [
    {
      h: 'Book a measured shelf',
      p: `${shelf.title}, ${shelf.widthCm} cm, at ${store.name} in ${store.neighbourhood}: ${rupees(b.feePaise)} for ${b.durationDays} days, paid once when the store accepts.`,
    },
    {
      h: 'Your packs go on the shelf',
      p: `${brand} delivers ${s.stock.delivered} packs of ${product.name}. ${Math.min(b.facings, MAX_VISIBLE, maxFronts(shelf.widthCm, product.packWidthCm))} stand facing out at true width, and the shelf plan shows the space left.`,
    },
    {
      h: 'A shelf photo every evening',
      p: `${cutoff}. ${s.checked} of ${s.past} photos checked so far${s.missed ? `, and ${s.missed} ${s.missed === 1 ? 'day' : 'days'} without one` : ''}.`,
    },
    {
      h: 'Every sale is recorded',
      p: `The store enters each sale the day it happens: ${s.stock.sold} of ${s.stock.delivered} packs sold so far.`,
    },
    {
      h: 'Both sides are paid',
      p: `As of today, ${rupees(m.retailerEarnings)} to the store, its share of the fee plus margin on each pack sold, and ${rupees(m.proceedsOwed)} to ${brand} for ${m.sold} packs. Unsold packs go back; a day without a photo is credited at ${rupees(s.credit)}.`,
    },
  ]
  const head = (
    <div className="lp-head lp-story__head">
      <h2 id="trial-h" className="lp-h2">How a shelf trial works</h2>
      <p className="lp-intro">
        One trial running now: {product.name} at {store.name}, {store.neighbourhood}.
      </p>
    </div>
  )

  if (pinned)
    return (
      <div className="lp-story__track" ref={root}>
        <div className="lp-story__pin">
          <div className="wrap lp-story__grid">
            <div className="lp-story__text">
              {head}
              <ol className="lp-story__steps">
                {steps.map((t, i) => (
                  <li key={t.h} className="lp-story__step" data-on={i === frame.beat || undefined} aria-current={i === frame.beat ? 'step' : undefined}>
                    <h3>{t.h}</h3>
                    <p>{t.p}</p>
                  </li>
                ))}
              </ol>
              <span className="lp-story__rule" aria-hidden="true">
                <i />
              </span>
            </div>
            <div className="lp-app lp-story__app" data-ui data-beat={frame.beat}>
              <div className="lp-app__bar">
                <span className="lp-app__crumb">
                  {supplier?.name} <i>/</i> Trials <i>/</i> <b>{store.name}</b>
                </span>
                <span className="lp-chip" data-tone="info">{bookingPhase(db, b)}</span>
              </div>
              <div className="lp-story__what">
                <span className="lp-story__packslot">
                  <ProductPack product={product} className="lp-story__packsrc" />
                  <span className="lp-story__travel" aria-hidden="true">
                    <ProductPack product={product} />
                  </span>
                </span>
                <span>
                  <b>
                    {product.name}, {product.packSize}
                  </b>
                  <span>
                    {shelf.title}, {shelf.widthCm} cm · {rupees(b.feePaise)} for {b.durationDays} days
                  </span>
                </span>
              </div>
              <div className="lp-story__shelf" style={{ '--ar': shelf.widthCm / 22 } as React.CSSProperties}>
                <Planogram widthCm={shelf.widthCm} product={product} facings={frame.beat >= 1 ? b.facings : 0} clearanceCm={22} />
              </div>
              <Days s={s} b={b} frame={frame} />
              <Figures s={s} frame={frame} rows={['stock', 'money']} />
            </div>
          </div>
        </div>
      </div>
    )

  // phones, short screens and reduced motion: the same five beats stacked, each with its finished picture
  const end = lastFrame(s.past)
  const pictures = [
    <div className="lp-panel">
      <Planogram widthCm={shelf.widthCm} product={product} facings={0} clearanceCm={22} />
    </div>,
    <div className="lp-panel">
      <Planogram widthCm={shelf.widthCm} product={product} facings={b.facings} clearanceCm={22} />
    </div>,
    <Days s={s} b={b} frame={end} />,
    <Figures s={s} frame={end} rows={['stock']} />,
    <Figures s={s} frame={end} rows={['money']} />,
  ]
  return (
    <div className="wrap" ref={root}>
      {head}
      <ol className="lp-story__list">
        {steps.map((t, i) => (
          <li key={t.h} className="lp-step">
            <div className="lp-step__text">
              <h3>{t.h}</h3>
              <p>{t.p}</p>
            </div>
            <div className="lp-step__pic">{pictures[i]}</div>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** The trial's days: the shelf photo stamps in on each day it was taken, with that day's sales once they are counted. */
function Days({ s, b, frame }: { s: TrialStory; b: Booking; frame: Frame }) {
  return (
    <div className="lp-story__days">
      <ol aria-label={`Days of the trial, ${fmtDate(b.startDate)} to ${fmtDate(b.endDate)}`}>
        {s.days.map((d, i) => {
          const past = i < s.past
          const shown = past && i < frame.photos
          const sold = i < frame.sales ? s.soldOn[i] : 0
          return (
            <li key={d.date} className="lp-tile" data-state={d.state} data-on={shown || undefined} aria-label={`${fmtDay(d.date)}: ${evidenceLabel[d.state]}${sold ? `, ${sold} sold` : ''}`}>
              <span className="lp-tile__pic" aria-hidden="true">
                {d.photo && shown ? <PhotoView photo={d.photo} className="lp-tile__photo" /> : <span className="lp-tile__none">{shown ? evidenceLabel[d.state] : ''}</span>}
              </span>
              <span className="lp-tile__line" aria-hidden="true">
                <span>{fmtDate(d.date)}</span>
                {sold > 0 && <b>{sold} sold</b>}
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** Stock and money for the frame: sales add up day by day; the payout appears on the last beat. */
function Figures({ s, frame, rows }: { s: TrialStory; frame: Frame; rows: ('stock' | 'money')[] }) {
  const { sold, onShelf } = soldThrough(s, frame.sales)
  const m = s.money
  return (
    <dl className="lp-story__figs">
      {rows.includes('stock') && (
        <>
          <div data-on={frame.beat >= 1 || undefined}><dt>Delivered</dt><dd>{s.stock.delivered}</dd></div>
          <div data-on={frame.beat >= 3 || undefined}><dt>Sold</dt><dd><Flow value={sold} /></dd></div>
          <div data-on={frame.beat >= 1 || undefined}><dt>On the shelf</dt><dd><Flow value={onShelf} /></dd></div>
        </>
      )}
      {rows.includes('money') && (
        <>
          <div data-on={frame.beat >= 4 || undefined}><dt>Paid to the store</dt><dd>{rupees(m.retailerEarnings)}</dd></div>
          <div data-on={frame.beat >= 4 || undefined}><dt>Paid to the brand</dt><dd>{rupees(m.proceedsOwed)}</dd></div>
          <div data-on={frame.beat >= 4 || undefined}><dt>Credit for a missed day</dt><dd>{rupees(s.credit)}</dd></div>
        </>
      )}
    </dl>
  )
}

/* ---------- open shelves on the map ---------- */
function MapSection({ db, open }: { db: DB; open: Shelf[] }) {
  // memoized: a new array would rebuild every pin and re-fit the map, undoing the visitor's pan
  const stores = useMemo(() => db.stores.filter((st) => open.some((s) => s.storeId === st.id)), [db.stores, open])
  const areas = new Set(stores.map((st) => st.neighbourhood)).size
  return (
    <section className="lp-s" id="map" aria-labelledby="map-h">
      <div className="wrap">
        <div className="lp-head">
          <h2 id="map-h" className="lp-h2">Open shelves on the map</h2>
          <p className="lp-intro">
            {stores.length} {stores.length === 1 ? 'store' : 'stores'} in {areas} Bengaluru {areas === 1 ? 'neighbourhood' : 'neighbourhoods'} with a shelf open now. Pins mark the neighbourhood, not the street.
          </p>
        </div>
        <div className="lp-map">
          <StoreMap stores={stores} shelves={open} height="100%" />
        </div>
        <p className="lp-more">
          <Link className="lp-btn lp-btn--quiet" to="/shelves">See open shelves</Link>
        </p>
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
