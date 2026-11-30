import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import type Lenis from 'lenis'
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { useStore } from './lib/store'
import type { Role } from './lib/types'
import { Toasts } from './components/ui'
import { AccountMenu } from './components/AccountMenu'
import { AiOrb, AskPalette, AssistantBubble, openAsk } from './components/ShelfAI'
import Landing from './pages/Landing'
import { AuthCallback, Login, Signup } from './pages/Auth'
import Marketplace from './pages/Marketplace'
import ShelfDetail from './pages/ShelfDetail'
import { StoreProfile, SupplierProfile, ForRetailers } from './pages/Profiles'
import Checkout from './pages/Checkout'
import Credits from './pages/Credits'
import { Privacy, Terms } from './pages/Legal'
// workspaces load on first visit, so the public site ships less JavaScript
const SupplierApp = lazy(() => import('./workspace/supplier'))
const RetailerApp = lazy(() => import('./workspace/retailer'))
const AdminApp = lazy(() => import('./workspace/admin'))
import { cn } from './lib/utils'
import { HOME } from './lib/auth'
import { rupees } from './lib/format'
import { LanguageDialog, LanguageRoot } from './components/Language'
import { Languages } from 'lucide-react'

const NAV = [
  { to: '/shelves', label: 'Open shelves', guide: 'shelves' },
  { to: '/#trial', label: 'For brands', guide: 'brands' },
  { to: '/#stores', label: 'For stores', guide: 'stores' },
  { to: '/#pricing', label: 'Prices', guide: 'prices' },
]
const MAIN_ACTION = { to: '/signup?role=supplier', label: 'Start a shelf trial' }

// the public pages' smooth scroller while one runs (never on /app, /login, /signup or under reduced motion)
let lenis: Lenis | null = null

/** Lenis on the public pages, driven by GSAP's ticker so ScrollTrigger reads the same scroll; loaded after first paint. */
function useSmoothScroll() {
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let off = false
    let stop = () => {}
    Promise.all([import('lenis'), import('gsap'), import('gsap/ScrollTrigger'), import('lenis/dist/lenis.css')])
      .then(([{ default: Lenis }, { gsap }, { ScrollTrigger }]) => {
        if (off) return
        gsap.registerPlugin(ScrollTrigger)
        // nested scrollers keep their own wheel; the store map takes the wheel itself once it is clicked
        const l = new Lenis({ allowNestedScroll: true, prevent: (n) => n.classList.contains('sm-map') })
        const tick = (t: number) => l.raf(t * 1000)
        l.on('scroll', ScrollTrigger.update)
        gsap.ticker.add(tick)
        gsap.ticker.lagSmoothing(0)
        lenis = l
        stop = () => {
          gsap.ticker.remove(tick)
          gsap.ticker.lagSmoothing(500, 33)
          l.destroy()
          if (lenis === l) lenis = null
        }
      })
      .catch(() => {}) // native scrolling stays
    return () => {
      off = true
      stop()
    }
  }, [])
}

/* One opaque bar on every public page; fixed over the landing page's screens, sticky elsewhere. */
function SiteHeader() {
  const { user, lang } = useStore()
  const loc = useLocation()
  const [open, setOpen] = useState(false)
  const [langOpen, setLangOpen] = useState(false)
  useEffect(() => setOpen(false), [loc.pathname, loc.hash])
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : ''
    if (open) lenis?.stop()
    return () => {
      document.body.style.overflow = ''
      lenis?.start()
    }
  }, [open])
  return (
    <header className={cn('site-h', loc.pathname === '/' && 'site-h--over', open && 'is-open')}>
      <div className="nav__bar">
        <Link to="/" className="nav__logo">
          <span className="mark" aria-hidden="true" />
          Shelf Theory
        </Link>
        <nav className="nav__links" id="site-menu" aria-label="Main">
          {NAV.map((n) =>
            n.to.includes('#') ? (
              <Link key={n.to} to={n.to} className="nav__link" data-guide={n.guide} data-guide-tip={`${n.label} here`}>{n.label}</Link>
            ) : (
              <NavLink key={n.to} to={n.to} className="nav__link" data-guide={n.guide} data-guide-tip={`${n.label} here`}>{n.label}</NavLink>
            ),
          )}
        </nav>
        <div className="nav__actions">
          <span className="sai-navask">
            <AiOrb onClick={() => openAsk()} label="Ask Shelf AI (Ctrl+K)" />
            <kbd aria-hidden="true">{typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd>
          </span>
          <button type="button" className="nav__lang" onClick={() => setLangOpen(true)} aria-label={`Language: ${lang?.name ?? 'English'}`} data-guide="language" data-guide-tip="Language here" translate="no">
            <Languages size={17} aria-hidden />
            <span>{lang?.native ?? lang?.name ?? 'English'}</span>
          </button>
          {user ? (
            <>
              <Link to={HOME[user.role]} className="btn btn--primary">Open workspace</Link>
              <AccountMenu />
            </>
          ) : (
            <>
              <Link to="/login" className="nav__link" data-guide="login" data-guide-tip="Log in here">Log in</Link>
              <Link to={MAIN_ACTION.to} className="btn btn--primary" data-guide="signup" data-guide-tip="Sign up here">{MAIN_ACTION.label}</Link>
            </>
          )}
        </div>
        <button type="button" className="nav__toggle" aria-expanded={open} aria-controls="site-menu" aria-label="Menu" onClick={() => setOpen((o) => !o)}>
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path d={open ? 'M3 3l12 12M15 3L3 15' : 'M2 5h14M2 13h14'} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      {langOpen && <LanguageDialog onClose={() => setLangOpen(false)} />}
    </header>
  )
}

function FooterLinks() {
  return (
    <>
      <div className="site-f__grid">
        <div className="site-f__brand">
          <Link className="nav__logo" to="/">
            <span className="mark" aria-hidden="true" />
            Shelf Theory
          </Link>
          <p>Shelf trials for food brands in Bengaluru kirana stores</p>
        </div>
        <nav className="site-f__col" aria-label="For brands">
          <h3>Brands</h3>
          <ul>
            <li><Link to="/shelves">Open shelves</Link></li>
            <li><Link to="/#plan">Get a trial plan</Link></li>
            <li><Link to="/#trial">How a trial works</Link></li>
          </ul>
        </nav>
        <nav className="site-f__col" aria-label="For stores">
          <h3>Stores</h3>
          <ul>
            <li><Link to="/#stores">Earning from a shelf</Link></li>
            <li><Link to="/for-retailers">For store owners</Link></li>
            <li><Link to="/signup?role=retailer">List your shelf</Link></li>
          </ul>
        </nav>
        <nav className="site-f__col" aria-label="Prices">
          <h3>Prices</h3>
          <ul>
            <li><Link to="/#pricing">Fees and payouts</Link></li>
          </ul>
        </nav>
        <nav className="site-f__col" aria-label="Account">
          <h3>Account</h3>
          <ul>
            <li><Link to="/login">Log in</Link></li>
            <li><Link to="/signup">Sign up</Link></li>
          </ul>
        </nav>
      </div>
      <div className="site-f__legal">
        <span>© {new Date().getFullYear()} Shelf Theory</span>
        {/* CC BY and CC BY-SA: the photographs' authors and licences are listed on /credits */}
        <Link to="/privacy">Privacy</Link>
        <Link to="/terms">Terms</Link>
        <Link to="/credits">Photographs via Wikimedia Commons</Link>
      </div>
    </>
  )
}

/* The landing page closes with one screen: the last call to book, the name set wide, then the links.
   Every other public page takes the links alone. */
function SiteFooter() {
  const { db, user } = useStore()
  const loc = useLocation()
  if (loc.pathname !== '/')
    return (
      <footer className="site-f">
        <div className="site-f-in">
          <FooterLinks />
        </div>
      </footer>
    )
  const openShelves = db.shelves.filter((s) => s.status === 'open')
  const open = [...openShelves].sort((a, b) => a.feePaise - b.feePaise)[0]
  // the neighbourhoods with a shelf open right now, from the stores' own listings
  const hoods = [...new Set(openShelves.map((s) => db.stores.find((st) => st.id === s.storeId)?.neighbourhood).filter(Boolean))] as string[]
  return (
    <footer className="closing site-f site-f--close" id="contact" aria-labelledby="close-h">
      <div className="wrap">
        <div className="closing__cta">
          <div className="closing__head">
            <div>
              <h2 id="close-h">Put your pack on a Bengaluru shelf</h2>
              {open && (
                <p>
                  {openShelves.length} shelves open now, from {rupees(open.feePaise)} for {open.durationDays} days.
                </p>
              )}
            </div>
            <div className="closing__actions">
              {user ? (
                <Link className="btn btn--primary btn--lg" to={HOME[user.role]}>Open workspace</Link>
              ) : (
                <>
                  <Link className="btn btn--primary btn--lg" to={MAIN_ACTION.to}>{MAIN_ACTION.label}</Link>
                  <Link className="btn btn--line btn--lg" to="/signup?role=retailer">List your shelf</Link>
                </>
              )}
            </div>
          </div>
          {hoods.length > 0 && (
            <ul className="closing__hoods" aria-label="Neighbourhoods with open shelves">
              {hoods.map((h) => (
                <li key={h}>
                  <Link to={`/shelves?q=${encodeURIComponent(h)}`}>{h}</Link>
                </li>
              ))}
            </ul>
          )}
          <p className="closing__word" aria-hidden="true">Shelf Theory</p>
        </div>
        <div className="closing__links">
          <FooterLinks />
        </div>
      </div>
    </footer>
  )
}

function PublicLayout() {
  const loc = useLocation()
  const kit = loc.pathname === '/' ? 'kit' : 'site'
  const lastPath = useRef(loc.pathname)
  useSmoothScroll()
  useEffect(() => {
    if (loc.hash) return // scrolled to its anchor below
    if (!document.startViewTransition) window.scrollTo(0, 0)
  }, [loc.pathname, loc.hash])
  // header links to /#id arrive through the router, which does not scroll; this runs after the page has rendered
  useEffect(() => {
    const jump = lastPath.current !== loc.pathname
    lastPath.current = loc.pathname
    if (!loc.hash) return
    const el = document.getElementById(decodeURIComponent(loc.hash.slice(1)))
    if (!el) return
    // the fixed header covers the target's top unless the target's own top padding already clears it
    const header = document.querySelector('.site-h')?.getBoundingClientRect().height ?? 0
    const offset = -Math.max(0, header - parseFloat(getComputedStyle(el).paddingTop))
    if (lenis) {
      lenis.resize() // the new page's height: Lenis's own observer catches up a frame later and would clamp the scroll
      lenis.scrollTo(el, { offset, immediate: jump, force: true })
    }
    else window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY + offset })
  }, [loc.pathname, loc.hash, loc.key])
  return (
    <>
      <SiteHeader key={`h-${kit}`} />
      <main id="main">
        <Outlet />
      </main>
      <SiteFooter key={`f-${kit}`} />
    </>
  )
}

/** Signed-out visitors go to log in and come back; signed-in users of another role go to their own workspace. */
function RequireRole({ role, children }: { role?: Role; children: React.ReactNode }) {
  const { user } = useStore()
  const loc = useLocation()
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />
  if (role && user.role !== role) return <Navigate to={HOME[user.role]} replace />
  return <>{children}</>
}

const Loading = () => (
  <div className="loading" role="status">
    Opening your workspace…
  </div>
)

function RoleRedirect() {
  const { user } = useStore()
  return <Navigate to={user ? HOME[user.role] : '/login'} replace />
}

export default function App() {
  const { ready } = useStore()
  if (!ready)
    return (
      <div className="loading" role="status">
        Opening Shelf Theory…
      </div>
    )
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route path="/" element={<Landing />} />
          <Route path="/shelves" element={<Marketplace />} />
          <Route path="/shelves/:id" element={<ShelfDetail />} />
          <Route path="/stores/:id" element={<StoreProfile />} />
          <Route path="/suppliers/:id" element={<SupplierProfile />} />
          <Route path="/for-retailers" element={<ForRetailers />} />
          <Route path="/credits" element={<Credits />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/checkout/:id" element={<RequireRole role="supplier"><Checkout /></RequireRole>} />
        </Route>
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route path="/app" element={<RoleRedirect />} />
        <Route path="/app/supplier/*" element={<RequireRole role="supplier"><Suspense fallback={<Loading />}><SupplierApp /></Suspense></RequireRole>} />
        <Route path="/app/retailer/*" element={<RequireRole role="retailer"><Suspense fallback={<Loading />}><RetailerApp /></Suspense></RequireRole>} />
        <Route path="/app/admin/*" element={<RequireRole role="admin"><Suspense fallback={<Loading />}><AdminApp /></Suspense></RequireRole>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toasts />
      <AskPalette />
      <AssistantBubble />
      <LanguageRoot />
    </>
  )
}
