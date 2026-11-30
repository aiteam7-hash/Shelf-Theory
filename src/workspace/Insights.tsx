// Trial health ring, renew prediction, before/after photo compare and the alert bell. Figures come from
// src/lib/ai/signals (recorded data); the written reasoning goes through Gemini when connected (AiLine).
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion, useInView, useReducedMotion } from 'motion/react'
import { Bell } from 'lucide-react'
import { useStore } from '../lib/store'
import { anomalies, photoDiff, renewForecast, trialHealth, type Alert } from '../lib/ai'
import { productOf, storeOf } from '../lib/logic'
import { diffDays, fmtDate, fmtDay, today } from '../lib/format'
import type { Booking, Role } from '../lib/types'
import { PhotoView } from '../art/art'
import { AiLine, ConfidenceBar } from '../components/AiUi'
import { cn } from '../lib/utils'
import './insights.css'

/* ---------- trial health ring ---------- */
/**
 * A circular score drawn with two rotating half-discs (transform only), animating from 0 to its value on appear.
 * 70+ healthy, 50-69 watch, under 50 at risk.
 */
export function HealthRing({ booking, size = 56, withReason = false }: { booking: Booking; size?: number; withReason?: boolean }) {
  const { db } = useStore()
  const reduce = useReducedMotion()
  const h = useMemo(() => trialHealth(db, booking), [db, booking])
  const ref = useRef<HTMLDivElement>(null)
  const seen = useInView(ref, { once: true })
  const p = h.score / 100
  const on = seen || reduce
  const tone = h.label === 'Healthy' ? 'ok' : h.label === 'Watch' ? 'warn' : 'bad'
  // first half fills the right side (0 to 180 degrees), the second half the left side, after it
  const a = Math.min(p, 0.5) * 360
  const b = Math.max(0, p - 0.5) * 360
  const dur = reduce ? 0 : 0.9
  return (
    <div className={cn('hr', tone, withReason && 'with-reason')} ref={ref}>
      <div className="hr-ring" style={{ width: size, height: size }} role="img" aria-label={`Trial health ${h.score}, ${h.label}. ${h.reason}`}>
        <span className="hr-half hr-right">
          <motion.i initial={false} animate={{ rotate: on ? a - 180 : -180 }} transition={{ duration: dur * (a / 360) * 2 || 0.01, ease: b ? 'easeIn' : [0.22, 1, 0.36, 1] }} />
        </span>
        <span className="hr-half hr-left">
          <motion.i initial={false} animate={{ rotate: on ? b - 180 : -180 }} transition={{ duration: dur * (b / 360) * 2 || 0.01, delay: on ? dur * (a / 360) * 2 : 0, ease: [0.22, 1, 0.36, 1] }} />
        </span>
        <span className="hr-hole">
          <b>{h.score}</b>
        </span>
      </div>
      {withReason ? (
        <div className="hr-text">
          <b>{h.score} {h.label.toLowerCase()}</b>
          <AiLine kind="reasoning" facts={`Trial health ${h.score}/100 (${h.label}). ${h.reason}`} fallback={h.reason} />
        </div>
      ) : (
        <span className="hr-label">{h.label}</span>
      )}
    </div>
  )
}

/* ---------- renew prediction ---------- */
/** Trials in their last stretch (5 days, or the last third of a longer one) get a renew prediction. */
export const isEnding = (b: Booking, now = today()) => b.status === 'active' && diffDays(b.endDate, now) <= Math.max(5, Math.round(b.durationDays / 3))

function Sparkline({ values }: { values: number[] }) {
  const reduce = useReducedMotion()
  const ref = useRef<HTMLDivElement>(null)
  const seen = useInView(ref, { once: true })
  const max = Math.max(1, ...values)
  const w = 160
  const hgt = 40
  const pts = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * w},${hgt - 3 - (v / max) * (hgt - 6)}`)
  return (
    <div className="spark" ref={ref} aria-hidden="true">
      <svg viewBox={`0 0 ${w} ${hgt}`} preserveAspectRatio="none">
        <polyline points={`0,${hgt} ${pts.join(' ')} ${w},${hgt}`} className="spark-area" />
        <polyline points={pts.join(' ')} className="spark-line" />
      </svg>
      {/* the line "draws" as this cover slides off to the right (transform only) */}
      <motion.span className="spark-cover" initial={false} animate={{ x: seen || reduce ? '101%' : '0%' }} transition={{ duration: reduce ? 0 : 1.4, ease: [0.45, 0, 0.2, 1] }} />
    </div>
  )
}

export function RenewCard({ booking }: { booking: Booking }) {
  const { db } = useStore()
  const reduce = useReducedMotion()
  const f = useMemo(() => renewForecast(db, booking), [db, booking])
  if (!f.series.length) return null
  const left = diffDays(booking.endDate, today())
  return (
    <motion.section className={cn('renew panel', f.recommend ? 'is-go' : 'is-wait')} initial={reduce ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }} aria-labelledby={`renew-${booking.id}`}>
      <div className="renew-h">
        <div>
          <p className="renew-kicker">{left <= 0 ? 'Ends today' : `Ends in ${left} ${left === 1 ? 'day' : 'days'}`}</p>
          <h3 id={`renew-${booking.id}`}>{f.recommend ? `Renew: expected ${f.expected} packs next month` : `Hold off renewing as is`}</h3>
        </div>
        <Sparkline values={f.series} />
      </div>
      <AiLine kind="reasoning" facts={f.facts} fallback={f.reason} />
      <ConfidenceBar label="Forecast confidence" value={Math.min(0.95, 0.45 + f.series.length / 28)} />
    </motion.section>
  )
}

/* ---------- before / after photo compare ---------- */
export function PhotoCompare({ booking }: { booking: Booking }) {
  const { db } = useStore()
  const photos = useMemo(() => db.photos.filter((p) => p.bookingId === booking.id).sort((a, b) => a.date.localeCompare(b.date)), [db, booking])
  const dates = [...new Set(photos.map((p) => p.date))]
  const [pair, setPair] = useState<[string, string] | null>(null)
  const [pos, setPos] = useState(50)
  useEffect(() => {
    if (dates.length >= 2) setPair([dates.at(-2)!, dates.at(-1)!])
    // reset when the booking changes or a new photo day arrives
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking.id, dates.length])
  if (dates.length < 2 || !pair) return null
  const before = photos.filter((p) => p.date === pair[0]).at(-1)!
  const after = photos.filter((p) => p.date === pair[1]).at(-1)!
  const diff = photoDiff(db, booking.id, pair[0], pair[1])
  const fewer = diff.includes('fewer')
  return (
    <section className="panel compare" aria-labelledby={`cmp-${booking.id}`}>
      <div className="panel-h">
        <h3 id={`cmp-${booking.id}`}>Before and after</h3>
        <label className="compare-pick">
          <span className="sr">Compare from</span>
          <select value={pair[0]} onChange={(e) => setPair([e.target.value, pair[1]])}>
            {dates.filter((d) => d < pair[1]).map((d) => (
              <option key={d} value={d}>{fmtDay(d)}</option>
            ))}
          </select>
          <span aria-hidden="true">→ {fmtDay(pair[1])}</span>
        </label>
      </div>
      <div className="compare-stage" style={{ ['--pos' as string]: `${pos}%` }}>
        <PhotoView photo={after} className="compare-img" />
        <div className="compare-before" aria-hidden="true">
          <PhotoView photo={before} className="compare-img" />
        </div>
        <span className="compare-handle" aria-hidden="true" />
        <span className="compare-tag l">{fmtDate(pair[0])}</span>
        <span className="compare-tag r">{fmtDate(pair[1])}</span>
        <input className="compare-range" type="range" min={0} max={100} value={pos} onChange={(e) => setPos(Number(e.target.value))} aria-label="Drag to compare the two photos" />
      </div>
      <motion.p key={diff} className={cn('compare-diff', fewer ? 'down' : 'up')} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
        {diff}
      </motion.p>
      <AiLine kind="insight" facts={`${productOf(db, booking).name} at ${storeOf(db, booking).name}: ${diff}, from the stock ledger between the two shelf photos.`} fallback={fewer ? 'Packs left the shelf between these photos, matching the recorded sales.' : 'The shelf holds the same or more packs than before; check whether restock was recorded.'} />
    </section>
  )
}

/* ---------- alert bell ---------- */
const KIND_LABEL: Record<Alert['kind'], string> = { photo: 'Photo', stock: 'Stock', dispute: 'Dispute', ending: 'Ending' }

export function AlertBell({ role }: { role: Role }) {
  const { db, session } = useStore()
  const reduce = useReducedMotion()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const list = useMemo(() => anomalies(db, role === 'supplier' ? { supplierId: session.supplierId } : role === 'retailer' ? { storeId: session.storeId } : {}), [db, role, session.supplierId, session.storeId])
  const base = role === 'supplier' ? '/app/supplier/trials/' : role === 'retailer' ? '/app/retailer/trial/' : '/app/admin/bookings/'
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) && setOpen(false)
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])
  return (
    <div className="bell" ref={box}>
      <button type="button" className="bell-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="true" aria-label={`${list.length} alerts`}>
        <Bell size={18} aria-hidden />
        {list.length > 0 && <span className="bell-n">{list.length}</span>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className="bell-pop" role="region" aria-label="Alerts" initial={reduce ? false : { opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={{ duration: 0.18 }}>
            <p className="bell-h">Alerts</p>
            {list.length === 0 ? (
              <p className="bell-empty">Nothing needs you right now.</p>
            ) : (
              <ul>
                {list.map((a, i) => (
                  <motion.li key={a.id} initial={reduce ? false : { opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3, delay: 0.05 + i * 0.07, ease: [0.22, 1, 0.36, 1] }}>
                    <Link to={base + a.bookingId} onClick={() => setOpen(false)} className={cn('bell-item', a.kind)}>
                      <span className="bell-kind">{KIND_LABEL[a.kind]}</span>
                      <span>{a.text}</span>
                    </Link>
                  </motion.li>
                ))}
              </ul>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
