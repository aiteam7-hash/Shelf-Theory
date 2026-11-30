import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { Camera, ChevronRight, Menu, MoreHorizontal, Search, X, type LucideIcon } from 'lucide-react'
import { AccountMenu } from '../components/AccountMenu'
import { TrialCycle } from '../components/TrialCycle'
import { Planogram } from '../components/Planogram'
import { useStore } from '../lib/store'
import type { Booking, DB, Photo, Query, Role, Shelf } from '../lib/types'
import {
  bookingMoney,
  bookingPhase,
  dayInfos,
  evidenceLabel,
  openReturnFor,
  penaltyDays,
  perDayCredit,
  returnOpensOn,
  photoFor,
  productOf,
  shelfOf,
  stockSummary,
  storeOf,
  supplierOf,
  byId,
  type DayInfo,
} from '../lib/logic'
import { fmtDate, fmtDateTime, fmtDay, hashStr, rupees, today } from '../lib/format'
import { addPhoto, ackReturn, confirmReturn, disputeReturn, openQuery, replyQuery, requestRestock, resolveQuery, reviewPhoto } from '../lib/actions'
import { PHOTOS, photoSet, photoSrc, productPhoto, shelfPhoto, storePhoto, type PhotoKey } from '../lib/photos'
import { cn } from '../lib/utils'
import { Badge, Modal, Stepper, bookingLabel, bookingTone, dayTone, downscale, originLabel, outcomeLabel, outcomeTone } from '../components/ui'
import { PhotoView, ProductPack } from '../art/art'
import { Onboarding } from '../onboard/Onboarding'
import { detectPacks, type Ai, type Detection } from '../lib/ai'
import { AiLine, ConfidenceBar } from '../components/AiUi'
import { AlertBell, HealthRing, PhotoCompare, RenewCard, isEnding } from './Insights'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { CommandPalette } from './CommandPalette'
import { WorkspaceAIBubble } from './WorkspaceAI'
import { WhatsAppKickoff } from '../components/WhatsAppKickoff'
import { Count } from './Figure'
import './workspace.css'

export interface NavItem {
  to: string
  label: string
  count?: number
  icon: LucideIcon
  /** Other paths that belong under this item (detail pages). */
  match?: string
}
export function WorkspaceShell({ who, sub, items }: { who: string; sub: string; items: NavItem[] }) {
  const loc = useLocation()
  const { user, db } = useStore()
  const biz = user?.role === 'supplier' ? user.supplierId : user?.role === 'retailer' ? user.storeId : undefined
  const reduce = useReducedMotion()
  const [open, setOpen] = useState(false)
  const [cmd, setCmd] = useState(false)
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const role = (loc.pathname.split('/')[2] ?? 'supplier') as Role
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCmd((o) => !o)
      }
    }
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [])
  const closeBtn = useRef<HTMLButtonElement>(null)
  const menuBtn = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)
  useEffect(() => {
    if (open) closeBtn.current?.focus()
    else if (wasOpen.current) menuBtn.current?.focus()
    wasOpen.current = open
  }, [open])
  useEffect(() => {
    setOpen(false)
    window.scrollTo(0, 0)
  }, [loc.pathname])
  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [open])
  const inside = items.filter((i) => i.to.startsWith('/app'))
  const outside = items.filter((i) => !i.to.startsWith('/app'))
  const cur = inside.find((i) => loc.pathname.startsWith(i.to) || (i.match && loc.pathname.startsWith(i.match)))
  const deep = cur && loc.pathname !== cur.to
  const link = (i: NavItem) => (
    <NavLink key={i.to} to={i.to} className={() => cn('ws-link', cur === i && 'is-on')} aria-current={cur === i ? 'page' : undefined} data-guide={i.to.split('/').filter(Boolean).at(-1)} data-guide-tip={`${i.label} here`}>
      <i.icon size={18} strokeWidth={1.75} aria-hidden />
      <span>{i.label}</span>
      {!!i.count && <span className="ws-count" aria-label={`${i.count} pending`}>{i.count}</span>}
    </NavLink>
  )
  return (
    <TooltipProvider delayDuration={300}>
    <PortalHost.Provider value={host}>
    <div className="ws">
      <aside className={cn('ws-side', open && 'is-open')} id="ws-nav" aria-label="Workspace">
        <div className="ws-brand">
          <Link to="/" className="ws-logo" aria-label="Shelf Theory home">
            <span className="ws-mark" aria-hidden />
            Shelf Theory
          </Link>
          <button ref={closeBtn} type="button" className="ws-icon-btn ws-close" onClick={() => setOpen(false)} aria-label="Close menu">
            <X size={18} aria-hidden />
          </button>
        </div>
        <div className="ws-org">
          <b>{who}</b>
          <span>{sub}</span>
        </div>
        <nav className="ws-nav" aria-label="Workspace pages">{inside.map(link)}</nav>
        {outside.length > 0 && <nav className="ws-nav ws-nav-foot" aria-label="Marketplace">{outside.map(link)}</nav>}
      </aside>
      {open && <div className="ws-scrim" onClick={() => setOpen(false)} aria-hidden />}
      <div className="ws-body">
        <header className="ws-bar">
          <button ref={menuBtn} type="button" className="ws-icon-btn ws-menu" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open} aria-controls="ws-nav">
            <Menu size={20} aria-hidden />
          </button>
          <nav className="ws-crumbs" aria-label="Breadcrumb">
            <ol>
              {cur && <li>{deep ? <Link to={cur.to}>{cur.label}</Link> : <span aria-current="page">{cur.label}</span>}</li>}
              {deep && <li><ChevronRight size={14} aria-hidden /><span aria-current="page">{loc.pathname.includes('/bookings/') ? 'Booking' : 'Trial'}</span></li>}
            </ol>
          </nav>
          <Tooltip>
            <TooltipTrigger asChild>
              <button type="button" className="ws-search" onClick={() => setCmd(true)} aria-label="Search the workspace" aria-haspopup="dialog" aria-keyshortcuts={mac ? 'Meta+K' : 'Control+K'}>
                <Search size={16} aria-hidden />
                <span className="ws-search-text">Search</span>
                <kbd aria-hidden>{mac ? '⌘ K' : 'Ctrl K'}</kbd>
              </button>
            </TooltipTrigger>
            <TooltipContent sideOffset={6}>Pages, trials, stores, shelves and products</TooltipContent>
          </Tooltip>
          {(role === 'supplier' || role === 'retailer' || role === 'admin') && <AlertBell role={role} />}
          <AccountMenu showName />
        </header>
        <main className="ws-main" id="main">
          <WhatsAppKickoff />
          <motion.div key={loc.pathname} initial={reduce ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18, ease: 'easeOut' }}>
            <Outlet />
          </motion.div>
        </main>
        <div ref={setHost} className="ws-portal" />
      </div>
      <CommandPalette open={cmd} onOpenChange={setCmd} role={role} nav={items} />
      {biz && (role === 'supplier' || role === 'retailer') && <WorkspaceAIBubble key={biz} role={role} id={biz} />}
      {user && biz && (user.role === 'supplier' || user.role === 'retailer') && <Onboarding accountId={user.id} role={user.role} name={user.name} businessId={biz} business={who} needsSetup={user.role === 'supplier' ? !db.products.some((p) => p.supplierId === biz) : !db.shelves.some((x) => x.storeId === biz)} />}
    </div>
    </PortalHost.Provider>
    </TooltipProvider>
  )
}

/** Sheets portal inside the workspace (not body) so the workspace's scoped styles reach their content. */
const PortalHost = createContext<HTMLElement | null>(null)

/** A side panel for details (a query, a dispute). Focus trap, Esc and focus return come from Radix. */
export function WsSheet({ title, sub, onClose, children }: { title: string; sub?: ReactNode; onClose: () => void; children: ReactNode }) {
  const host = useContext(PortalHost)
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent container={host} className="ws-sheet w-full gap-0 overflow-y-auto bg-paper p-0 sm:max-w-[560px]">
        <SheetHeader className="sticky top-0 z-10 border-b border-[var(--rule-s)] bg-paper px-6 py-4 pr-16">
          <SheetTitle className="font-serif text-lg font-medium tracking-[-0.01em]">{title}</SheetTitle>
          <SheetDescription className={sub ? 'text-[13px]' : 'sr-only'}>{sub ?? title}</SheetDescription>
        </SheetHeader>
        <div className="px-6 pt-5 pb-8">{children}</div>
      </SheetContent>
    </Sheet>
  )
}

export function PageHead({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-h">
      <div className="page-h-text">
        <h1>{title}</h1>
        {sub && <div className="page-sub">{sub}</div>}
      </div>
      {actions && <div className="page-act">{actions}</div>}
    </div>
  )
}

export function Kpi({ label, value, note, to, spark }: { label: string; value: ReactNode; note?: ReactNode; to?: string; spark?: ReactNode }) {
  const inner = (
    <>
      <small>{label}</small>
      <strong className="num">{value}</strong>
      {note && <em>{note}</em>}
      {spark && <div className="kpi-spark">{spark}</div>}
    </>
  )
  return to ? <Link to={to} className="kpi">{inner}</Link> : <div className="kpi">{inner}</div>
}

/** The "more" menu at the end of a table row. Falsy items are skipped so callers can list them conditionally. */
export function RowMenu({ label, items }: { label: string; items: (false | { label: string; to: string })[] }) {
  const nav = useNavigate()
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger className="row-menu" aria-label={label}>
        <MoreHorizontal size={18} aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        {items.map((i) => i && (
          <DropdownMenuItem key={i.label} className="min-h-10 cursor-pointer px-3 text-sm" onSelect={() => nav(i.to)}>
            {i.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** A small square photograph for table rows and lists. Decorative: the name beside it says what it is. */
export function Thumb({ k, round = false }: { k: PhotoKey; round?: boolean }) {
  return <img className={cn('thumb', round && 'round')} src={photoSrc(k, true)} alt="" width={40} height={40} loading="lazy" decoding="async" />
}

/** Name + sub line with a thumbnail, the first cell of most rows. */
export function IdCell({ k, title, sub, to }: { k: PhotoKey; title: ReactNode; sub?: ReactNode; to?: string }) {
  return (
    <div className="idcell">
      <Thumb k={k} />
      <div>
        {to ? <Link to={to} onClick={(e) => e.stopPropagation()}><b>{title}</b></Link> : <b>{title}</b>}
        {sub && <span className="hint">{sub}</span>}
      </div>
    </div>
  )
}

/** The shelf's real photograph (the store's own upload when it has one). */
export function ShelfPhoto({ shelf, ratio = '16 / 10', sizes = '(max-width: 960px) 100vw, 560px' }: { shelf: Shelf; ratio?: string; sizes?: string }) {
  const k = shelfPhoto(shelf.id, shelf.storeId)
  return (
    <div className="ph" style={{ aspectRatio: ratio }}>
      {shelf.photo ? <img src={shelf.photo} alt={shelf.location} loading="lazy" decoding="async" /> : <img src={photoSrc(k, true)} srcSet={photoSet(k)} sizes={sizes} alt={PHOTOS[k].alt} loading="lazy" decoding="async" />}
    </div>
  )
}

/** A to-do list: each row names the thing and links to where it gets done. */
export function Tasks({ items }: { items: { title: string; sub: string; to: string }[] }) {
  return (
    <ul className="tasks">
      {items.map((d, i) => (
        <li key={i}>
          <Link to={d.to}>
            <span>
              <b>{d.title}</b>
              <span className="hint">{d.sub}</span>
            </span>
            <ChevronRight size={16} aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  )
}

export function evidenceCell(db: DB, b: Booking) {
  if (!['active', 'completed'].includes(b.status)) return <span className="muted">—</span>
  const days = dayInfos(db, b).filter((d) => d.date <= today())
  const v = days.filter((d) => d.state === 'verified').length
  const miss = days.filter((d) => d.state === 'missing').length
  const rev = days.filter((d) => d.state === 'review').length
  return (
    <span className="ev">
      <span><span className="mono">{v}/{days.length}</span> verified</span>
      {miss > 0 && <span className="ev-bad"><span className="mono">{miss}</span> missing</span>}
      {rev > 0 && <span className="ev-warn"><span className="mono">{rev}</span> to review</span>}
    </span>
  )
}

/* ---------- evidence calendar ---------- */
export function EvidenceStrip({ days, selected, onPick }: { days: DayInfo[]; selected?: string; onPick: (d: DayInfo) => void }) {
  return (
    <div>
      <div className="days" role="list" aria-label="Daily shelf evidence">
        {days.map((d) => (
          <button key={d.date} type="button" role="listitem" className={`day ${d.state}`} aria-pressed={selected === d.date} onClick={() => onPick(d)} aria-label={`${fmtDay(d.date)}: ${evidenceLabel[d.state]}`}>
            <small className="mono">{fmtDay(d.date)}</small>
            <b>{evidenceLabel[d.state]}</b>
            {d.query?.status === 'open' && <small className="day-q">Query open</small>}
          </button>
        ))}
      </div>
      <p className="legend">
        <span><i className="verified" />Verified</span>
        <span><i className="review" />Under review</span>
        <span><i className="missing" />Evidence missing</span>
        <span><i className="credited" />Credited or extended</span>
      </p>
    </div>
  )
}

/* ---------- demo photo: a handheld-style crop of the shelf's photograph, sent through the same pipeline as a real upload ---------- */
async function makeDemoPhoto(db: DB, b: Booking): Promise<File> {
  const shelf = shelfOf(db, b)
  const img = new Image()
  img.src = shelf.photo ?? photoSrc(shelfPhoto(shelf.id, shelf.storeId), true)
  await img.decode()
  const c = document.createElement('canvas')
  c.width = 960
  c.height = 720
  const cw = Math.min(img.naturalWidth, (img.naturalHeight * 4) / 3) / (1.05 + Math.random() * 0.25)
  const ch = (cw * 3) / 4
  const x = c.getContext('2d')!
  x.filter = `brightness(${(0.92 + Math.random() * 0.16).toFixed(2)})`
  x.drawImage(img, Math.random() * (img.naturalWidth - cw), Math.random() * (img.naturalHeight - ch), cw, ch, 0, 0, 960, 720)
  return new Promise((res) => c.toBlob((bl) => res(new File([bl!], `demo-shelf-${Date.now()}.jpg`, { type: 'image/jpeg' })), 'image/jpeg', 0.9))
}

/* ---------- photo upload (retailer) ---------- */
/** The chosen photo with a scanning sweep, then each detected pack boxed one by one with its label and confidence. */
function ScanView({ src, scan }: { src: string; scan: Ai<Detection> | 'scanning' | null }) {
  const reduce = useReducedMotion()
  const [ratio, setRatio] = useState(4 / 3)
  const packs = scan && scan !== 'scanning' ? scan.data.packs : []
  return (
    <span className="scan" style={{ aspectRatio: ratio }}>
      <img className="fade-in" src={src} alt="Selected shelf photo" onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight || 4 / 3)} />
      {scan === 'scanning' && <span className="scan-sweep" aria-hidden="true" />}
      {scan === 'scanning' && <span className="scan-status" role="status">Scanning the shelf…</span>}
      {packs.map((p, i) => (
        <motion.span
          key={i}
          className="scan-box"
          style={{ left: `${p.box[0] * 100}%`, top: `${p.box[1] * 100}%`, width: `${p.box[2] * 100}%`, height: `${p.box[3] * 100}%` }}
          initial={reduce ? false : { opacity: 0, scale: 1.25 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.28, delay: reduce ? 0 : i * 0.09, ease: [0.22, 1, 0.36, 1] }}
        >
          <span className="scan-tag" title={`${p.label}, ${Math.round(p.confidence * 100)}% confident`}>
            <b>{Math.round(p.confidence * 100)}%</b> {p.label}
          </span>
        </motion.span>
      ))}
    </span>
  )
}

export function PhotoDialog({ booking, date, onClose, onSaved }: { booking: Booking; date: string; onClose: () => void; onSaved?: (photoId: string) => void }) {
  const { db, run } = useStore()
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [scan, setScan] = useState<Ai<Detection> | 'scanning' | null>(null)
  const [dragging, setDragging] = useState(false)
  const scanId = useRef(0)
  const input = useRef<HTMLInputElement>(null)
  const product = productOf(db, booking)
  const shelf = shelfOf(db, booking)
  const pick = async (f?: File | null) => {
    if (!f) return
    if (!f.type.startsWith('image/')) return setError('Choose an image file.')
    setError('')
    setFile(f)
    setPreview(URL.createObjectURL(f))
    // scan as soon as a photo is chosen; a newer pick wins over a slower earlier scan
    const id = ++scanId.current
    setScan('scanning')
    try {
      const { url } = await downscale(f)
      const r = await detectPacks(url, { seed: `${booking.id}-${f.size}`, productName: product.name, flavours: [product.name], expected: booking.facings, fullPct: Math.round(((booking.facings * product.packWidthCm) / shelf.widthCm) * 100) })
      if (id === scanId.current) setScan(r)
    } catch {
      if (id === scanId.current) setScan(null)
    }
  }
  const taken = file ? new Date(file.lastModified).toISOString().slice(0, 10) : ''
  const save = async () => {
    if (!file || busy) return
    setBusy(true)
    try {
      const { url, sharp, bright } = await downscale(file)
      const hash = hashStr(url)
      const dup = db.photos.find((p) => p.bookingId === booking.id && p.hash === hash && p.date !== date)
      let assessment: Photo['assessment']
      if (dup) assessment = { outcome: 'needs_review', reason: `This exact file was already submitted for ${fmtDate(dup.date)}.`, origin: 'checks' }
      else if (bright < 40) assessment = { outcome: 'needs_clearer', reason: 'The photo is too dark to assess the shelf.', origin: 'checks' }
      else if (sharp < 25) assessment = { outcome: 'needs_clearer', reason: 'The photo looks blurred. Hold steady and retake it.', origin: 'checks' }
      // only a real vision result decides; demo boxes are placed from the booking, so those still wait for an admin
      else if (scan && scan !== 'scanning' && scan.source === 'gemini')
        assessment = scan.data.packs.length
          ? { outcome: 'visible', reason: `${scan.data.packs.length} packs seen, shelf about ${scan.data.fullPct}% full.${scan.data.note ? ' ' + scan.data.note : ''}`, origin: 'ai' }
          : { outcome: 'needs_review', reason: `No ${product.name} packs found in the photo.`, origin: 'ai' }
      else assessment = { outcome: 'awaiting', reason: 'Saved. Gemini is not connected, so product and section checks wait for an admin review.', origin: 'checks' }
      const r = run((d) => addPhoto(d, { bookingId: booking.id, imageUrl: url, hash, date, assessment }), 'Photo saved to the dated evidence log.')
      if (r.ok) {
        onSaved?.(r.data!)
        onClose()
      } else setError(r.error ?? 'Could not save.')
    } catch (e: any) {
      setError(e?.message ?? 'Could not read that image.')
    }
    setBusy(false)
  }
  const store = storeOf(db, booking)
  return (
    <Modal title="Take shelf photo" onClose={onClose}>
      <p className="muted" style={{ marginBottom: 14 }}>
        {productOf(db, booking).name} at {store.name}, for <b>{fmtDay(date)}</b>. Keep the {booking.facings} packs and the shelf edge in frame.
      </p>
      <input ref={input} type="file" accept="image/*" capture="environment" className="sr" id="photo-file" onChange={(e) => pick(e.target.files?.[0])} />
      <div className="stack">
        <div
          className={cn('drop', dragging && 'is-over')}
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            void pick(e.dataTransfer.files?.[0])
          }}
        >
          {preview ? <ScanView src={preview} scan={scan} /> : <span className="muted">Drop a shelf photo here, or take one</span>}
        </div>
        {scan && scan !== 'scanning' && (
          <ul className="scan-chips" aria-live="polite">
            {[
              `${scan.data.packs.length} packs visible`,
              `Shelf ${scan.data.fullPct}% full`,
              taken === today() ? 'Photo taken today' : `Photo taken ${fmtDate(taken)}`,
              scan.source === 'demo' ? 'Demo detection' : 'Gemini vision',
            ].map((t, i) => (
              <motion.li key={t} className={cn(i === 2 && taken !== today() && 'warn', i === 3 && scan.source === 'demo' && 'demo')} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3, delay: 0.3 + scan.data.packs.length * 0.09 + i * 0.1 }}>
                {t}
              </motion.li>
            ))}
          </ul>
        )}
        <div className="row">
          <label htmlFor="photo-file" className="btn" tabIndex={0} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), input.current?.click())} data-autofocus>
            <Camera size={16} aria-hidden /> Take or choose photo
          </label>
          <button type="button" className="btn quiet" onClick={async () => void pick(await makeDemoPhoto(db, booking))}>
            Use a demo photo
          </button>
        </div>
        {scan && scan !== 'scanning' && scan.data.packs.length > 0 && (
          <ConfidenceBar label="Detection confidence" value={scan.data.packs.reduce((a, p) => a + p.confidence, 0) / scan.data.packs.length} />
        )}
        {error && <p className="err" role="alert">{error}</p>}
        <p className="hint">The photo is stored against this booking, product and date. It shows the shelf at the moment of capture, not how long the packs stayed.</p>
        <button className="btn accent" disabled={!file || busy || scan === 'scanning'} onClick={save}>
          {busy ? 'Checking photo…' : scan === 'scanning' ? 'Scanning…' : 'Save photo'}
        </button>
      </div>
    </Modal>
  )
}

/* ---------- query thread ---------- */
const who: Record<Role, string> = { supplier: 'Brand', retailer: 'Store', admin: 'Shelf Theory' }
export function QueryThread({ q, role }: { q: Query; role: Role }) {
  const { db, run } = useStore()
  const [text, setText] = useState('')
  const [photoOpen, setPhotoOpen] = useState(false)
  const b = byId(db.bookings, q.bookingId)!
  const send = (photoId?: string) => {
    const r = run((d) => replyQuery(d, { queryId: q.id, by: role, text: text || (photoId ? 'Photo attached.' : ''), photoId }), 'Reply sent.')
    if (r.ok) setText('')
  }
  return (
    <div className="stack">
      <div className="row" style={{ gap: 8 }}>
        <Badge tone={q.status === 'open' ? 'bad' : 'ok'}>{q.status === 'open' ? 'Open' : 'Resolved'}</Badge>
        <span className="muted small">
          <span className="mono">{fmtDay(q.date)}</span> · {productOf(db, b).name} · {storeOf(db, b).name}
        </span>
      </div>
      {q.messages.length > 0 && (
        <div className="dispute-sum">
          <span className="dispute-sum-h">Summary</span>
          <AiLine
            kind="dispute"
            facts={`Query about ${productOf(db, b).name} at ${storeOf(db, b).name} for ${fmtDay(q.date)}; status ${q.status}. Messages: ${q.messages.map((m) => `${who[m.by]}: ${m.text}`).join(' | ')}${q.resolution ? `. Resolved: ${q.resolution.action}, ${q.resolution.reason}` : ''}`}
            fallback={`${who[q.messages[0].by]} raised ${fmtDay(q.date)}: "${q.messages[0].text}"${q.messages.length > 1 ? ` Latest from ${who[q.messages.at(-1)!.by]}: "${q.messages.at(-1)!.text}"` : ''}${q.resolution ? ` Resolved with a ${q.resolution.action}.` : ' Still open.'}`}
          />
        </div>
      )}
      <ol className="thread">
        {q.messages.map((m, i) => {
          const ph = m.photoId ? byId(db.photos, m.photoId) : undefined
          return (
            <li key={i} className={cn('msg', m.by === role && 'mine')}>
              <div className="msg-h">
                <b>{who[m.by]}</b>
                <span className="mono hint">{fmtDateTime(m.ts)}</span>
              </div>
              <p>{m.text}</p>
              {ph && <div className="msg-photo"><PhotoView photo={ph} /></div>}
            </li>
          )
        })}
      </ol>
      {q.resolution && (
        <div className="callout ok">
          <b>{q.resolution.action === 'credit' ? <>Credit of <span className="mono">{rupees(q.resolution.amountPaise!)}</span></> : q.resolution.action === 'extend' ? 'Trial extended by one day' : 'Dismissed'}.</b> {q.resolution.reason}
        </div>
      )}
      {q.status === 'open' && role !== 'admin' && (
        <div className="stack">
          <label className="field">
            <span>{role === 'retailer' ? 'Reply with an explanation or a photo' : 'Add a message'}</span>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} />
          </label>
          <div className="row">
            <button className="btn" disabled={!text.trim()} onClick={() => send()}>Send reply</button>
            {role === 'retailer' && <button className="btn quiet" onClick={() => setPhotoOpen(true)}><Camera size={16} aria-hidden /> Attach a photo</button>}
          </div>
        </div>
      )}
      {photoOpen && <PhotoDialog booking={b} date={q.date} onClose={() => setPhotoOpen(false)} onSaved={(id) => send(id)} />}
    </div>
  )
}

export function ResolvePanel({ q }: { q: Query }) {
  const { db, run } = useStore()
  const [reason, setReason] = useState('')
  const b = byId(db.bookings, q.bookingId)!
  const per = perDayCredit(b.feePaise, b.durationDays)
  const m = bookingMoney(db, b)
  const act = (action: 'credit' | 'extend' | 'dismiss') => run((d) => resolveQuery(d, { queryId: q.id, action, reason: reason || (action === 'credit' ? 'Credit one missed day at the daily rate.' : action === 'extend' ? 'Extend by one day to make up the missed placement.' : '') }), action === 'dismiss' ? 'Query dismissed.' : action === 'credit' ? 'Credit applied. Both workspaces now show it.' : 'Trial extended by a day.')
  return (
    <div className="panel stack">
      <h3>Resolve</h3>
      <dl className="summary">
        <div><dt>Shelf fee</dt><dd>{rupees(b.feePaise)}</dd></div>
        <div><dt>Daily credit ({b.durationDays} days)</dt><dd>{rupees(per, true)}</dd></div>
        <div><dt>Already credited</dt><dd>{rupees(m.credits, true)}</dd></div>
        <div><dt>Credit room left</dt><dd>{rupees(b.feePaise - m.credits, true)}</dd></div>
      </dl>
      <label className="field">
        <span>Reason (required to dismiss)</span>
        <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Short note for the record" />
      </label>
      <div className="row">
        <button className="btn accent" onClick={() => act('credit')}>Approve credit</button>
        <button className="btn quiet" onClick={() => act('extend')}>Extend trial</button>
        <button className="btn quiet" onClick={() => act('dismiss')}>Dismiss</button>
      </div>
      <p className="hint">A day can be credited or extended, never both. Total credits never exceed the booking fee.</p>
    </div>
  )
}

/* ---------- stock ledger ---------- */
export function StockLedger({ bookingId, highlight }: { bookingId: string; highlight?: string }) {
  const { db } = useStore()
  const rows = db.stock.filter((s) => s.bookingId === bookingId).sort((a, b) => b.date.localeCompare(a.date) || b.ts.localeCompare(a.ts))
  if (!rows.length) return <p className="muted">No stock movements yet. They start when the store confirms the delivery.</p>
  return (
    <div className="tbl-wrap ledger">
      <table>
        <thead><tr><th>Date</th><th>Movement</th><th className="num">Packs</th><th>Note</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={r.id === highlight ? 'flash' : ''}>
              <td className="mono">{fmtDate(r.date)}</td>
              <td style={{ textTransform: 'capitalize' }}>{r.kind}</td>
              <td className="num">{r.qty}</td>
              <td className="muted">{r.reason ?? r.note ?? (r.by === 'assistant' ? 'Via assistant' : '')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function StockBar({ bookingId }: { bookingId: string }) {
  const { db } = useStore()
  const s = stockSummary(db, bookingId)
  const items: [string, number][] = [['Delivered', s.delivered], ['Sold', s.sold], ['Damaged', s.damaged], ['Returned', s.returned + s.settled], ['Remaining', s.remaining]]
  return (
    <div className="kpis kpis-5">
      {items.map(([l, v]) => (
        <div className="kpi" key={l}>
          <small>{l}</small>
          <strong className="num"><Count n={v} /></strong>
          {l === 'Remaining' && s.held > 0 && <em>{s.held} held for return</em>}
        </div>
      ))}
    </div>
  )
}

/* ---------- penalty days and returns ---------- */
/** Days without a verified photo push the trial (and the earliest return) back by one day each. */
function PenaltyNote({ booking, role }: { booking: Booking; role: Role }) {
  const { db } = useStore()
  const missed = penaltyDays(db, booking)
  if (!missed.length) return null
  const n = missed.length
  const until = fmtDate(returnOpensOn(db, booking))
  return (
    <div className="callout warn" role="note" style={{ marginBottom: 16 }}>
      <b>{n} {n === 1 ? 'day' : 'days'} added to this trial.</b> No verified shelf photo on {missed.map((d) => fmtDate(d.date)).join(', ')}.{' '}
      {role === 'retailer' ? `Keep the packs on the shelf until ${until}; returns open then.` : `The store keeps your packs until ${until}.`}
    </div>
  )
}

const RETURN_STATUS: Record<string, string> = { requested: 'waiting for the brand', acknowledged: 'accepted by the brand', disputed: 'disputed, with the marketplace team', completed: 'completed' }

function ReturnPanel({ booking, days, role }: { booking: Booking; days: DayInfo[]; role: Role }) {
  const { db, run } = useStore()
  const ret = openReturnFor(db, booking.id)!
  const [report, setReport] = useState(false)
  const [disputing, setDisputing] = useState(false)
  const [why, setWhy] = useState('')
  const canConfirm = ret.status === 'acknowledged' || (role === 'admin' && ret.status === 'requested')
  return (
    <div className="callout" style={{ marginTop: 12 }}>
      <p>
        <b>Return in progress:</b> <span className="mono">{ret.qty}</span> packs · {ret.mode === 'settle' ? 'settle at brand price' : 'physical return'} · {RETURN_STATUS[ret.status] ?? ret.status}.
      </p>
      {ret.dispute && <p className="small">Brand’s reason: “{ret.dispute.text}”</p>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
        <button className="btn quiet" onClick={() => setReport(true)}>Photo report</button>
        {role === 'supplier' && ret.status === 'requested' && (
          <>
            <button className="btn accent" onClick={() => run((d) => ackReturn(d, ret.id), 'Return accepted. The store will hand the packs back.')}>Accept return</button>
            <button className="btn" onClick={() => setDisputing(true)}>Dispute</button>
          </>
        )}
        {role === 'admin' && ret.status === 'disputed' && <button className="btn accent" onClick={() => run((d) => ackReturn(d, ret.id), 'Return accepted for the brand.')}>Accept for the brand</button>}
        {(role === 'supplier' || role === 'admin') && canConfirm && (
          <button className="btn" onClick={() => run((d) => confirmReturn(d, ret.id, ret.qty), `${ret.qty} packs closed.`)}>Confirm {ret.qty} received</button>
        )}
      </div>
      {disputing && (
        <Modal title="Dispute this return" onClose={() => setDisputing(false)}>
          <div className="stack" style={{ gap: 12 }}>
            <p className="muted">Say what is wrong. The marketplace team decides with the day-by-day photo report.</p>
            <textarea className="input" rows={3} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="e.g. The photos on 3 Dec and 4 Dec show a different shelf." data-autofocus />
            <div>
              <button
                className="btn accent"
                onClick={() => {
                  const r = run((d) => disputeReturn(d, ret.id, why), 'Dispute sent to the marketplace team.')
                  if (r.ok) setDisputing(false)
                }}
              >
                Send dispute
              </button>
            </div>
          </div>
        </Modal>
      )}
      {report && <PhotoReport booking={booking} days={days} onClose={() => setReport(false)} />}
    </div>
  )
}

/** Every trial day with its photo and verdict: what the brand checks before accepting a return. Prints as a PDF. */
function PhotoReport({ booking, days, onClose }: { booking: Booking; days: DayInfo[]; onClose: () => void }) {
  const { db } = useStore()
  const verified = days.filter((d) => d.state === 'verified').length
  const past = days.filter((d) => d.date <= today()).length
  return (
    <Modal title="Photo report" onClose={onClose}>
      <div className="print-report stack" style={{ gap: 12 }}>
        <p>
          <b>{productOf(db, booking).name}</b> at <b>{storeOf(db, booking).name}</b>, {fmtDate(booking.startDate)} – {fmtDate(booking.endDate)}. {verified} of {past} days have a verified photo.
        </p>
        <ol className="report-days">
          {days.map((d) => (
            <li key={d.date} className="report-day">
              <div className="report-photo">{d.photo ? <PhotoView photo={d.photo} /> : <span className="muted small">No photo</span>}</div>
              <div>
                <b className="mono">{fmtDay(d.date)}</b> <Badge tone={dayTone(d.state)}>{evidenceLabel[d.state]}</Badge>
                {d.photo && <p className="small">{d.photo.assessment.reason}</p>}
                {d.photo && (
                  <p className="hint">
                    Saved <span className="mono">{fmtDateTime(d.photo.ts)}</span>
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
        <div className="no-print">
          <button className="btn" onClick={() => window.print()}>
            Download as PDF
          </button>
        </div>
      </div>
    </Modal>
  )
}

/* ---------- trial detail (shared by supplier, retailer, admin) ---------- */
export function TrialDetail({ booking, role }: { booking: Booking; role: Role }) {
  const { db, run } = useStore()
  const store = storeOf(db, booking)
  const product = productOf(db, booking)
  const shelf = shelfOf(db, booking)
  const sup = supplierOf(db, booking)
  const days = useMemo(() => dayInfos(db, booking), [db, booking])
  const defaultDay = days.find((d) => d.state === 'missing' && !d.query)?.date ?? days.filter((d) => d.date <= today()).at(-1)?.date ?? days[0]?.date
  const [sel, setSel] = useState<string | undefined>(defaultDay)
  const [qOpen, setQOpen] = useState<DayInfo | null>(null)
  const [qText, setQText] = useState('I didn’t receive evidence for today’s placement.')
  const [photoOpen, setPhotoOpen] = useState(false)
  const [restock, setRestock] = useState(30)
  const [restockOpen, setRestockOpen] = useState(false)
  const day = days.find((d) => d.date === sel)
  const money = bookingMoney(db, booking)
  const st = stockSummary(db, booking.id)
  const ret = openReturnFor(db, booking.id)
  const latest = [...db.photos].filter((p) => p.bookingId === booking.id).sort((a, b) => b.ts.localeCompare(a.ts))[0]
  const queries = db.queries.filter((q) => q.bookingId === booking.id)
  const live = booking.status === 'active'

  useEffect(() => setSel(defaultDay), [booking.id])

  return (
    <div>
      <PageHead
        title={<>{product.name} <span className="muted">at</span> {store.name}</>}
        sub={
          <>
            <Badge tone={bookingTone(booking.status)}>{bookingLabel[booking.status]}</Badge>
            <span>{store.neighbourhood}</span>
            <span className="mono">{fmtDate(booking.startDate)} – {fmtDate(booking.endDate)}</span>
            <span>{bookingPhase(db, booking)}</span>
          </>

        }
        actions={
          <>
            {role === 'retailer' && live && <button className="btn accent" onClick={() => setPhotoOpen(true)}><Camera size={16} aria-hidden /> Take shelf photo</button>}
            {role === 'supplier' && live && <button className="btn quiet" onClick={() => setRestockOpen(true)}>Request restock</button>}
            {role === 'supplier' && ['active', 'completed'].includes(booking.status) && (
              <Link className="btn" to={`/shelves/${booking.shelfId}?product=${booking.productId}&qty=${booking.qty}`}>Renew placement</Link>
            )}
          </>
        }
      />

      {live && <PenaltyNote booking={booking} role={role} />}
      {live && (
        <div className="trial-ai">
          <section className="panel trial-health" aria-label="Trial health">
            <HealthRing booking={booking} size={72} withReason />
          </section>
          {isEnding(booking) && <RenewCard booking={booking} />}
        </div>
      )}
      <PhotoCompare booking={booking} />

      <dl className="facts">
        <div><dt>{role === 'supplier' ? 'Store' : 'Brand'}</dt><dd>{role === 'supplier' ? store.name : sup.name}</dd></div>
        <div><dt>Shelf fee</dt><dd className="mono">{rupees(booking.feePaise)}</dd></div>
        <div><dt>Length</dt><dd className="mono">{booking.durationDays} days</dd></div>
        <div><dt>Packs across</dt><dd className="mono">{booking.facings}</dd></div>
        <div><dt>Packs sent</dt><dd className="mono">{booking.qty}</dd></div>
        <div><dt>Shelf width</dt><dd className="mono">{shelf.widthCm} cm</dd></div>
      </dl>

      <div className="panel cycle-panel">
        <TrialCycle db={db} booking={booking} />
      </div>

      <div className="twocol section">
        <section className="panel" aria-labelledby="agreed-h">
          <div className="panel-h"><h2 id="agreed-h">Agreed placement</h2><span className="hint">{shelf.location}</span></div>
          <div className="stack">
            <ShelfPhoto shelf={shelf} />
            <Planogram widthCm={shelf.widthCm} product={product} facings={booking.facings} />
          </div>
        </section>
        <section className="panel" aria-labelledby="latest-h">
          <div className="panel-h">
            <h2 id="latest-h">Latest shelf photo</h2>
            {latest && <Badge tone={outcomeTone(latest.assessment.outcome)}>{outcomeLabel[latest.assessment.outcome]}</Badge>}
          </div>
          {latest ? (
            <div className="stack">
              <PhotoView photo={latest} key={latest.id} className="fade-in" />
              <p className="small"><b className="mono">{fmtDay(latest.date)}</b> <span className="muted">· {latest.imageUrl ? 'Uploaded' : 'Captured'} <span className="mono">{fmtDateTime(latest.ts)}</span></span></p>
              <p className="small">{latest.assessment.reason}</p>
              <p className="hint">{originLabel(latest.assessment.origin)}</p>
            </div>
          ) : (
            <div className="empty">
              <h3>No photo yet</h3>
              <p className="muted">{role === 'retailer' ? 'Take the first shelf photo once the packs are out.' : 'The store’s first daily photo appears here once the packs are on the shelf.'}</p>
            </div>
          )}
        </section>
      </div>

      <section className="section">
        <h2>Daily evidence</h2>
        <div className="panel">
          <EvidenceStrip days={days} selected={sel} onPick={(d) => setSel(d.date)} />
        </div>
        {day && (
          <div className="panel fade-in day-panel" key={day.date}>
            <div className="panel-h">
              <h3 className="mono">{fmtDay(day.date)}</h3>
              <Badge tone={dayTone(day.state)}>{evidenceLabel[day.state]}</Badge>
            </div>
            <div className="twocol">
              <div>
                {day.photo ? (
                  <PhotoView photo={day.photo} />
                ) : (
                  <p className="muted">No photo for this day. Sales and display days are counted separately from photo evidence.</p>
                )}
              </div>
              <div className="stack">
                {day.photo && (
                  <>
                    <div><Badge tone={outcomeTone(day.photo.assessment.outcome)}>{outcomeLabel[day.photo.assessment.outcome]}</Badge></div>
                    <p>{day.photo.assessment.reason}</p>
                    <p className="hint">{originLabel(day.photo.assessment.origin)} · saved <span className="mono">{fmtDateTime(day.photo.ts)}</span></p>
                    {role === 'admin' && day.photo.assessment.outcome !== 'visible' && <AdminPhotoReview photo={day.photo} />}
                  </>
                )}
                {day.state === 'missing' && !day.query && role === 'supplier' && (
                  <div><button className="btn accent" onClick={() => setQOpen(day)}>Raise a query for this day</button></div>
                )}
                {day.state === 'missing' && !day.query && role === 'retailer' && live && (
                  <div><button className="btn" onClick={() => setPhotoOpen(true)}><Camera size={16} aria-hidden /> Add a late photo</button></div>
                )}
                {day.query && (
                  <div className="stack">
                    <h4 className="sub-h">Query</h4>
                    <QueryThread q={day.query} role={role} />
                    {role === 'admin' && day.query.status === 'open' && <ResolvePanel q={day.query} />}
                  </div>
                )}
                {day.state === 'due' && role === 'retailer' && live && <div><button className="btn accent" onClick={() => setPhotoOpen(true)}><Camera size={16} aria-hidden /> Take today’s photo</button></div>}
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="section">
        <h2>Stock and sales</h2>
        <StockBar bookingId={booking.id} />
        {ret && <ReturnPanel booking={booking} days={days} role={role} />}
        <div style={{ marginTop: 12 }}><StockLedger bookingId={booking.id} /></div>
        <p className="hint" style={{ marginTop: 8 }}>Pack stock is tracked separately from shelf space. Packs under a return can no longer be sold.</p>
      </section>

      <div className="section grid2">
        <section>
          <h2>Terms and settlement</h2>
          <div className="panel">
            <div className="line"><span>Shelf fee (brand to store)</span><span>{rupees(money.fee)}</span></div>
            <div className="line"><span>Credits for missed days</span><span>− {rupees(money.credits, true)}</span></div>
            <div className="line"><span>Net shelf fee</span><span>{rupees(money.netFee, true)}</span></div>
            <div className="line"><span>Platform commission ({booking.commissionBps / 100}%)</span><span>{rupees(money.commission, true)}</span></div>
            <div className="line"><span>Proceeds on {money.sold} packs sold at {rupees(product.proceedsPaise)}</span><span>{rupees(money.proceedsOwed)}</span></div>
            <p className="hint" style={{ marginTop: 10 }}>
              {sup.name} owns the packs until they sell. Store terms: {store.terms} Return terms: {shelf.returnTerms}
            </p>
            <p className="hint" style={{ marginTop: 6 }}>Settlement: {booking.status === 'completed' ? (booking.payoutPaid ? 'paid out' : 'ready to pay out') : 'accruing until the trial closes'}.</p>
          </div>
        </section>
        <section>
          <h2>Queries</h2>
          {queries.length ? (
            <ul className="rows">
              {queries.map((q) => (
                <li key={q.id}>
                  <button type="button" className="row-btn" onClick={() => setSel(q.date)}>
                    <span className="row-main"><b className="mono">{fmtDay(q.date)}</b><span className="hint clamp">{q.messages[0]?.text}</span></span>
                    <Badge tone={q.status === 'open' ? 'bad' : 'ok'}>{q.status === 'open' ? 'Open' : 'Resolved'}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          ) : <div className="empty"><h3>No queries</h3><p className="muted">{role === 'supplier' ? 'If a day has no photo, pick it in the calendar above and raise a query.' : 'Queries about missing days appear here.'}</p></div>}
        </section>
      </div>

      {qOpen && (
        <Modal title={`Query for ${fmtDay(qOpen.date)}`} onClose={() => setQOpen(null)}>
          <div className="stack">
            <p className="muted">The store and the Shelf Theory team will see this. An open query stays visible to both sides until it is resolved.</p>
            <label className="field"><span>Your message</span><textarea value={qText} onChange={(e) => setQText(e.target.value)} data-autofocus /></label>
            <button className="btn accent" onClick={() => { const r = run((d) => openQuery(d, { bookingId: booking.id, date: qOpen.date, text: qText, by: 'supplier' }), 'Query raised. The store and admin can see it.'); if (r.ok) setQOpen(null) }}>Send query</button>
          </div>
        </Modal>
      )}
      {photoOpen && <PhotoDialog booking={booking} date={day && (day.state === 'missing') ? day.date : today()} onClose={() => setPhotoOpen(false)} />}
      {restockOpen && (
        <Modal title="Request restock" onClose={() => setRestockOpen(false)}>
          <div className="stack">
            <p className="muted"><span className="mono">{st.remaining}</span> packs remain. Tell the store how many more are coming.</p>
            <Stepper label="restock packs" value={restock} min={5} max={200} step={5} onChange={setRestock} />
            <button className="btn accent" onClick={() => { const r = run((d) => requestRestock(d, booking.id, restock), 'Restock request logged.'); if (r.ok) setRestockOpen(false) }}>Send request</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

export function AdminPhotoReview({ photo }: { photo: Photo }) {
  const { run } = useStore()
  const [reason, setReason] = useState('')
  const set = (o: Photo['assessment']['outcome']) => run((d) => reviewPhoto(d, photo.id, o, reason || (o === 'visible' ? 'Reviewed by admin: product is visible in the agreed section.' : 'Reviewed by admin: placement does not match the agreed section.')), 'Review saved.')
  return (
    <div className="stack">
      <label className="field"><span>Reason (one sentence)</span><input type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why this outcome" /></label>
      <div className="row">
        <button className="btn sm" onClick={() => set('visible')}>Mark visible</button>
        <button className="btn sm quiet" onClick={() => set('needs_clearer')}>Needs clearer photo</button>
        <button className="btn sm quiet" onClick={() => set('needs_review')}>Placement needs review</button>
      </div>
    </div>
  )
}

/** Photo keys for thumbnails. */
export const storeThumb = (id: string) => storePhoto(id)
export const productThumb = (p: { id: string; art: { kind: 'cookie' | 'chips' } }) => productPhoto(p.id, p.art.kind)
export { ProductPack, photoFor }
