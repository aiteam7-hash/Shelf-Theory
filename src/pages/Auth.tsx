import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import { useStore } from '../lib/store'
import { DEMO_ACCOUNTS, HOME, NEIGHBOURHOODS, savePending, takePending, validateSignup, type GoogleIdentity, type SignupInput } from '../lib/auth'
import { currentGoogleUser, googleSignIn, isAdminProfile, saveProfile, supabaseReady, welcomeWhatsApp } from '../lib/supabase'
import { bookingMoney, byId, matchSuppliers, maxFronts, type BookingMoney } from '../lib/logic'
import { rupees } from '../lib/format'
import { PHOTOS, photoSet, photoSrc, storePhoto } from '../lib/photos'
import type { DB, Product, Shelf, Store } from '../lib/types'
import { Planogram } from '../components/Planogram'
import { Tabs, TabsHighlight, TabsHighlightItem, TabsList, TabsTrigger } from '../components/animate-ui/primitives/animate/tabs'
import { cn } from '../lib/utils'
import './auth.css'

/** Only same-site paths are allowed as a post-login destination. */
function safeNext(raw: string | null) {
  return raw && raw.startsWith('/') && !raw.startsWith('//') ? raw : null
}
const withNext = (path: string, next: string | null) => (next ? `${path}${path.includes('?') ? '&' : '?'}next=${encodeURIComponent(next)}` : path)

/* ---------- showcase: real stores, real shelves, real figures ---------- */

interface SlideBase {
  id: string
  store: Store
  shelf: Shelf
  product: Product
  brand: string
  facings: number
}
type Slide = (SlideBase & { kind: 'open'; shelves: Shelf[] }) | (SlideBase & { kind: 'earned'; money: BookingMoney; done: boolean; days: number; commissionPct: number })

/** One slide per store with an open shelf, drawn with the best-matching product that fits it. */
function openSlides(db: DB): Slide[] {
  return db.stores.flatMap((store) => {
    const shelves = db.shelves.filter((s) => s.storeId === store.id && s.status === 'open')
    const shelf = shelves[0]
    if (!shelf) return []
    const fits = (p?: Product): p is Product => !!p && maxFronts(shelf.widthCm, p.packWidthCm) > 0
    const product = matchSuppliers(db, shelf).map((m) => byId(db.products, m.productId)).find(fits) ?? db.products.find(fits)
    if (!product) return []
    const brand = byId(db.suppliers, product.supplierId)?.name ?? ''
    // up to 4 packs, leaving a readable gap so the free space shows
    let facings = Math.min(4, maxFronts(shelf.widthCm, product.packWidthCm))
    if (facings > 1 && shelf.widthCm - facings * product.packWidthCm < 10) facings--
    return [{ kind: 'open' as const, id: store.id, store, shelf, shelves, product, brand, facings }]
  })
}

/** One slide per paid trial: what the store took home, from bookingMoney. */
function earnedSlides(db: DB): Slide[] {
  return db.bookings
    .filter((b) => b.status === 'active' || b.status === 'completed')
    .flatMap((b) => {
      const store = byId(db.stores, b.storeId)
      const shelf = byId(db.shelves, b.shelfId)
      const product = byId(db.products, b.productId)
      if (!store || !shelf || !product) return []
      const brand = byId(db.suppliers, b.supplierId)?.name ?? ''
      return [{ kind: 'earned' as const, id: b.id, store, shelf, product, brand, facings: b.facings, money: bookingMoney(db, b), done: b.status === 'completed', days: b.durationDays, commissionPct: b.commissionBps / 100 }]
    })
}

const SLIDE_MS = 7000

function SlideText({ s }: { s: Slide }) {
  if (s.kind === 'open')
    return (
      <div className="au-text">
        <h2>{s.store.name}</h2>
        <p className="au-where">
          {s.store.neighbourhood} · {s.shelves.length} open {s.shelves.length === 1 ? 'shelf' : 'shelves'}
        </p>
        <ul className="au-rows">
          {s.shelves.map((sh) => (
            <li key={sh.id}>
              <span>{sh.title}</span>
              <span className="num">
                {sh.widthCm} cm · {rupees(sh.feePaise)} for {sh.durationDays} days
              </span>
            </li>
          ))}
        </ul>
      </div>
    )
  const m = s.money
  return (
    <div className="au-text">
      <h2>{s.store.name}</h2>
      <p className="au-where">
        {s.store.neighbourhood} · {s.shelf.title}
      </p>
      <ul className="au-rows">
        <li>
          <span>Fee share, after {s.commissionPct}% commission</span>
          <span className="num">{rupees(m.retailerFeeShare)}</span>
        </li>
        <li>
          <span>
            Margin on {m.sold} {m.sold === 1 ? 'pack' : 'packs'} sold{s.done ? '' : ' so far'}
          </span>
          <span className="num">{rupees(m.retailerMargin)}</span>
        </li>
        <li className="total">
          <span>{s.done ? 'Earned from this trial' : 'Earned so far'}</span>
          <span className="num">{rupees(m.retailerEarnings)}</span>
        </li>
      </ul>
    </div>
  )
}

/**
 * Store photographs crossfading under live listing data. The progress bar's CSS animation drives auto-advance, so
 * hover/focus pause (animation-play-state), reduced motion (animation: none) and the hidden mobile dots all stop it.
 */
function Showcase({ slides, label }: { slides: Slide[]; label: string }) {
  const [idx, setIdx] = useState(0)
  const [hover, setHover] = useState(false)
  const [focus, setFocus] = useState(false)
  const n = slides.length
  if (!n) return null
  const at = idx % n
  const s = slides[at]
  const paused = hover || focus
  const go = (d: number) => setIdx((i) => (((i % n) + d) % n + n) % n)
  return (
    <section
      className={cn('au-show', paused && 'is-paused')}
      aria-roledescription="carousel"
      aria-label={label}
      style={{ '--au-dur': `${SLIDE_MS}ms` } as CSSProperties}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setFocus(false)}
      onKeyDown={(e) => (e.key === 'ArrowLeft' ? go(-1) : e.key === 'ArrowRight' ? go(1) : undefined)}
    >
      <motion.div className="au-card" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.1, ease: [0.2, 0.7, 0.2, 1] }}>
        <div className="au-photo">
          {slides.map((x, k) => {
            const key = storePhoto(x.store.id)
            const on = k === at
            return (
              <motion.img
                key={x.id}
                src={photoSrc(key)}
                srcSet={photoSet(key)}
                sizes="(min-width: 1000px) 55vw, 100vw"
                alt={on ? PHOTOS[key].alt : ''}
                aria-hidden={on ? undefined : true}
                loading={k === 0 ? 'eager' : 'lazy'}
                fetchPriority={k === 0 ? 'high' : undefined}
                decoding="async"
                initial={{ opacity: 0, scale: 1.06 }}
                animate={on ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 1.06 }}
                transition={{
                  opacity: { duration: 1.2, ease: 'easeInOut' },
                  // the incoming photo settles slowly; the outgoing one resets only once it is invisible
                  scale: on ? { duration: SLIDE_MS / 1000 + 1.2, ease: [0.25, 0.1, 0.25, 1] } : { duration: 0, delay: 1.2 },
                }}
              />
            )
          })}
        </div>
        <p className="au-tag">
          <i aria-hidden="true" />
          {s.kind === 'open' ? `Taking trials · ${s.store.neighbourhood}` : `${s.done ? 'Finished' : 'Running'} trial · ${s.store.neighbourhood}`}
        </p>
        <div className="au-slide" role="group" aria-roledescription="slide" aria-label={`${at + 1} of ${n}`} aria-live={paused ? 'polite' : 'off'}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={s.id} className="au-info" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.2, ease: 'easeOut' }}>
              <SlideText s={s} />
              <div className="au-pg">
                <p className="au-pg-note">
                  {s.shelf.title}: {s.facings} packs of {s.brand} {s.product.name}
                  {s.kind === 'earned' ? `, ${s.days}-day trial` : ''}
                </p>
                <Planogram widthCm={s.shelf.widthCm} product={s.product} facings={s.facings} />
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
        {n > 1 && (
          <div className="au-ctrl">
            <button type="button" onClick={() => go(-1)} aria-label="Previous store">
              <ChevronLeft size={18} />
            </button>
            <button type="button" onClick={() => go(1)} aria-label="Next store">
              <ChevronRight size={18} />
            </button>
            <div className="au-dots">
              {slides.map((x, k) => (
                <button key={x.id} type="button" aria-label={`Show ${x.store.name}`} aria-current={k === at || undefined} onClick={() => setIdx(k)}>
                  <span className="bar">{k === at && <span key={at} className="fill" onAnimationEnd={() => go(1)} />}</span>
                </button>
              ))}
            </div>
            <span className="au-count" aria-hidden>
              {at + 1} / {n}
            </span>
          </div>
        )}
      </motion.div>
    </section>
  )
}

/* ---------- form pieces ---------- */

function AuthShell({ children, side }: { children: ReactNode; side: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <div className="au">
        <main id="main" className="au-main">
          <Link to="/" className="au-logo">
            <span className="mark" aria-hidden="true" />
            Shelf Theory
          </Link>
          <motion.div className="au-body" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, ease: [0.2, 0.7, 0.2, 1] }}>
            {children}
          </motion.div>
          <p className="au-foot">
            <span>{supabaseReady ? 'Sign-in by Google, through Supabase.' : 'Demo mode: Supabase is not connected yet.'}</span>
            <span className="au-legal"><Link to="/privacy">Privacy</Link> · <Link to="/terms">Terms</Link> · <Link to="/credits">Photo credits</Link></span>
          </p>
        </main>
        {side}
      </div>
    </MotionConfig>
  )
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  )
}

function GoogleButton({ busy, onClick }: { busy: boolean; onClick: () => void }) {
  return (
    <button type="button" className="au-google" onClick={onClick} disabled={busy} aria-busy={busy || undefined}>
      {busy ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <GoogleMark />}
      <span>{busy ? 'Opening Google…' : 'Continue with Google'}</span>
    </button>
  )
}

type A11y = { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }

function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: (a: A11y) => ReactNode }) {
  const id = useId()
  const note = error || hint ? `${id}-note` : undefined
  return (
    <div className="au-field">
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': note })}
      {error ? (
        <p id={note} className="au-err">
          {error}
        </p>
      ) : hint ? (
        <p id={note} className="au-hint">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

/** Commits the errors now, then moves focus to the first field that has one. */
const showErrors = (form: HTMLFormElement | null, update: () => void) => {
  flushSync(update)
  form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
}

// shortcut: without Supabase keys, "Google" is a stand-in identity made from the business name so the flow can be clicked through; drop once .env.local is set everywhere.
const demoIdentity = (business: string): GoogleIdentity => ({
  email: `${business.trim().toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '') || 'owner'}@demo.google`,
  name: business.trim(),
})

const firstName = (n: string) => n.split(' ')[0]

/* ---------- pages ---------- */

export function Login() {
  const { user, signInAs, db } = useStore()
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const next = safeNext(sp.get('next'))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(sp.get('error') ?? '')
  const slides = useMemo(() => openSlides(db), [db])
  if (user) return <Navigate to={next ?? HOME[user.role]} replace />

  const google = async () => {
    if (!supabaseReady) return setError('Google sign-in switches on once Supabase is connected. Open a demo workspace below meanwhile.')
    setBusy(true)
    setError('')
    try {
      await googleSignIn()
    } catch (e) {
      setBusy(false)
      setError(e instanceof Error ? e.message : 'Could not reach Google.')
    }
  }
  const biz = (a: (typeof DEMO_ACCOUNTS)[number]) => (a.supplierId ? db.suppliers.find((s) => s.id === a.supplierId)?.name : a.storeId ? db.stores.find((s) => s.id === a.storeId)?.name : 'Shelf Theory')
  return (
    <AuthShell side={<Showcase slides={slides} label="Stores with open shelves" />}>
      <header>
        <h1 className="au-h">Log in to Shelf Theory</h1>
        <p className="au-sub">Your shelves, stock and daily shelf photos, in one workspace.</p>
      </header>
      <GoogleButton busy={busy} onClick={google} />
      {error && (
        <p className="au-alert" role="alert">
          {error}
        </p>
      )}
      <p className="au-switch">
        New to Shelf Theory? <Link to={withNext('/signup', next)}>Create an account</Link>
      </p>
      <section className="au-demo" aria-labelledby="demo-h">
        <div>
          <h2 id="demo-h">Demo workspaces</h2>
          <p className="au-hint">Seeded brands and stores, one click each.</p>
        </div>
        <div className="au-demo-grid">
          {DEMO_ACCOUNTS.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => {
                signInAs(a)
                nav(next ?? HOME[a.role], { replace: true })
              }}
            >
              <b>{biz(a)}</b>
              <small>{a.role === 'supplier' ? 'Brand' : a.role === 'retailer' ? `Store · ${a.name}` : 'Marketplace admin'}</small>
            </button>
          ))}
        </div>
      </section>
    </AuthShell>
  )
}

export function Signup() {
  const { user, signInGoogle, toast, db } = useStore()
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const next = safeNext(sp.get('next'))
  // back from Google with no account yet: the Google session is live, only the business is missing
  const finishing = sp.get('finish') === '1'
  const form = useRef<HTMLFormElement>(null)
  const [v, setV] = useState<SignupInput>({ role: sp.get('role') === 'retailer' ? 'retailer' : 'supplier', business: '', neighbourhood: '', phone: '' })
  const [errors, setErrors] = useState<Partial<Record<keyof SignupInput, string>>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const brand = v.role === 'supplier'
  const slides = useMemo(() => (brand ? openSlides(db) : earnedSlides(db)), [db, brand])
  if (user && !busy) return <Navigate to={next ?? HOME[user.role]} replace />
  const set = <K extends keyof SignupInput>(k: K, x: SignupInput[K]) => {
    setV((s) => ({ ...s, [k]: x }))
    setErrors((e) => ({ ...e, [k]: undefined }))
  }
  const finish = (g: GoogleIdentity) => {
    const r = signInGoogle(g, v)
    if (!r.ok) {
      setBusy(false)
      return setError('Could not create the account.')
    }
    if (supabaseReady && r.created) {
      void saveProfile(v)
      void welcomeWhatsApp(r.account, v)
    }
    toast(r.created ? `Welcome to Shelf Theory, ${firstName(g.name)}.` : `Welcome back, ${firstName(g.name)}.`)
    nav(next ?? HOME[r.account.role], { replace: true })
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    const errs = validateSignup(v)
    if (Object.keys(errs).length) return showErrors(form.current, () => setErrors(errs))
    setError('')
    setBusy(true)
    try {
      if (!supabaseReady) return finish(demoIdentity(v.business))
      if (finishing) {
        const g = await currentGoogleUser()
        if (g) return finish(g)
      }
      savePending(v)
      await googleSignIn()
    } catch (err) {
      setBusy(false)
      setError(err instanceof Error ? err.message : 'Could not reach Google.')
    }
  }
  return (
    <AuthShell side={<Showcase key={v.role} slides={slides} label={brand ? 'Stores with open shelves' : 'What stores earn from a shelf trial'} />}>
      <header>
        <h1 className="au-h">{finishing ? 'One more step' : 'Create your account'}</h1>
        <p className="au-sub">
          {finishing
            ? 'Google signed you in. Tell us what you run and your workspace opens.'
            : brand
              ? 'Book a trial shelf in a Bengaluru kirana and get a photo of it every day.'
              : 'List a shelf, choose the brands you stock and earn a fee for every trial.'}
        </p>
      </header>
      <Tabs value={v.role} onValueChange={(r) => set('role', r as SignupInput['role'])}>
        <TabsHighlight className="absolute inset-0 z-0 au-tab-hl">
          <TabsList className="au-roles" aria-label="Account type">
            <TabsHighlightItem value="supplier" className="flex-1">
              <TabsTrigger value="supplier" className={cn('au-role', brand && 'on')} aria-selected={brand}>
                I’m a brand
              </TabsTrigger>
            </TabsHighlightItem>
            <TabsHighlightItem value="retailer" className="flex-1">
              <TabsTrigger value="retailer" className={cn('au-role', !brand && 'on')} aria-selected={!brand}>
                I run a store
              </TabsTrigger>
            </TabsHighlightItem>
          </TabsList>
        </TabsHighlight>
      </Tabs>
      <form ref={form} className="au-form" onSubmit={submit} noValidate>
        <Field label={brand ? 'Brand name' : 'Store name'} error={errors.business}>
          {(a) => <input {...a} type="text" value={v.business} onChange={(e) => set('business', e.target.value)} autoComplete="organization" placeholder={brand ? 'e.g. Crumbly' : 'e.g. Nandini Corner Mart'} required />}
        </Field>
        <AnimatePresence initial={false}>
          {!brand && (
            <motion.div key="nb" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22, ease: 'easeOut' }} style={{ overflow: 'hidden' }}>
              <Field label="Neighbourhood" error={errors.neighbourhood}>
                {(a) => (
                  <select {...a} value={v.neighbourhood} onChange={(e) => set('neighbourhood', e.target.value)} required>
                    <option value="">Choose your neighbourhood</option>
                    {NEIGHBOURHOODS.map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                )}
              </Field>
            </motion.div>
          )}
        </AnimatePresence>
        <Field label="WhatsApp number" error={errors.phone}>
          {(a) => <input {...a} type="tel" inputMode="tel" value={v.phone} onChange={(e) => set('phone', e.target.value)} autoComplete="tel" placeholder="e.g. 98450 12345" required />}
        </Field>
        <p className="au-hint au-hint--field">Must be a WhatsApp number. Shelf Theory sends your welcome, request updates{brand ? '' : ' and photo reminders'} there.</p>
        {error && (
          <p className="au-alert" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="au-google au-submit" disabled={busy} aria-busy={busy || undefined}>
          {busy ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <GoogleMark />}
          <span>{busy ? 'Opening Google…' : finishing ? 'Open my workspace' : 'Sign up with Google'}</span>
        </button>
        <p className="au-hint">We use your Google name and email only. No password to remember.</p>
      </form>
      <p className="au-switch">
        Already have an account? <Link to={withNext('/login', next)}>Log in</Link>
      </p>
    </AuthShell>
  )
}

/** Supabase sends the browser back here after Google. */
export function AuthCallback() {
  const { signInGoogle, toast } = useStore()
  const nav = useNavigate()
  const done = useRef(false)
  useEffect(() => {
    if (done.current) return
    done.current = true
    const fail = (m: string) => nav('/login?error=' + encodeURIComponent(m), { replace: true })
    ;(async () => {
      try {
        const g = await currentGoogleUser()
        if (!g) return fail('Google sign-in did not complete. Try again.')
        const profile = takePending()
        const r = signInGoogle(g, profile, await isAdminProfile())
        if (!r.ok) return nav('/signup?finish=1', { replace: true })
        if (r.created && profile) {
          void saveProfile(profile)
          void welcomeWhatsApp(r.account, profile)
        }
        toast(r.created ? `Welcome to Shelf Theory, ${firstName(g.name)}.` : `Welcome back, ${firstName(g.name)}.`)
        nav(HOME[r.account.role], { replace: true })
      } catch (e) {
        fail(e instanceof Error ? e.message : 'Sign-in failed.')
      }
    })()
  }, [nav, signInGoogle, toast])
  return (
    <div className="au-cb" role="status">
      <Loader2 size={22} className="animate-spin" aria-hidden />
      <span>Signing you in…</span>
    </div>
  )
}
