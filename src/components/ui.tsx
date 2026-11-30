import { useCallback, useEffect, useRef, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { CircleAlert, CircleCheck, Minus, Plus, X } from 'lucide-react'
import { Toaster, toast as sonner } from 'sonner'
import { useStore } from '../lib/store'
import type { Booking, PhotoOutcome } from '../lib/types'
import type { DayState } from '../lib/logic'

export function Badge({ tone = 'neutral', children }: { tone?: 'ok' | 'warn' | 'bad' | 'info' | 'neutral'; children: ReactNode }) {
  return <span className={`badge ${tone}`}>{children}</span>
}

export function bookingTone(s: Booking['status']): 'ok' | 'warn' | 'bad' | 'info' | 'neutral' {
  return ({ requested: 'warn', approved: 'info', confirmed: 'info', active: 'ok', completed: 'neutral', declined: 'bad', cancelled: 'bad' } as const)[s]
}
export const bookingLabel: Record<Booking['status'], string> = {
  requested: 'Requested',
  approved: 'Approved',
  confirmed: 'Confirmed',
  active: 'Active',
  completed: 'Completed',
  declined: 'Declined',
  cancelled: 'Cancelled',
}
export function dayTone(s: DayState): 'ok' | 'warn' | 'bad' | 'info' | 'neutral' {
  return ({ verified: 'ok', review: 'warn', missing: 'bad', due: 'info', credited: 'neutral', extended: 'neutral', upcoming: 'neutral' } as const)[s]
}
export const outcomeLabel: Record<PhotoOutcome, string> = {
  visible: 'Visible',
  needs_clearer: 'Needs a clearer photo',
  needs_review: 'Placement needs review',
  awaiting: 'Awaiting review',
}
export const outcomeTone = (o: PhotoOutcome) => (({ visible: 'ok', needs_clearer: 'warn', needs_review: 'warn', awaiting: 'info' }) as const)[o]

export function originLabel(o: 'sample' | 'checks' | 'manual' | 'ai') {
  return o === 'sample' ? 'Sample assessment (seeded demo data)' : o === 'manual' ? 'Reviewed by admin' : o === 'ai' ? 'Checked by Gemini vision' : 'Automatic image checks (brightness, blur, duplicates)'
}

/** Accessible modal with focus trap, Esc to close and focus return. */
export function Modal({ title, onClose, children, drawer = false, labelId = 'dlg-title' }: { title: string; onClose: () => void; children: ReactNode; drawer?: boolean; labelId?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const prev = useRef<Element | null>(null)
  useEffect(() => {
    prev.current = document.activeElement
    const el = ref.current!
    const focusables = () => Array.from(el.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])'))
    ;(focusables().find((f) => f.dataset.autofocus !== undefined) ?? focusables()[1] ?? focusables()[0])?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
      if (e.key === 'Tab') {
        const f = focusables()
        if (!f.length) return
        const first = f[0]
        const last = f[f.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    const o = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = o
      ;(prev.current as HTMLElement | null)?.focus?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div className={`overlay ${drawer ? '' : 'center'}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={drawer ? 'drawer' : 'dialog'} role="dialog" aria-modal="true" aria-labelledby={labelId}>
        <div className="dlg-h">
          <h2 id={labelId}>{title}</h2>
          <button className="x" onClick={onClose} aria-label="Close">
            <X size={18} aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

/** Shows the store's toasts through Sonner. The store keeps its toast(text, tone) API; each toast id is handed to Sonner once, so StrictMode's double effects never duplicate one. */
export function Toasts() {
  const { toasts } = useStore()
  const shown = useRef(new Set<number>())
  useEffect(() => {
    for (const t of toasts) {
      if (shown.current.has(t.id)) continue
      shown.current.add(t.id)
      ;(t.tone === 'error' ? sonner.error : sonner.success)(t.text, { id: t.id, duration: t.tone === 'error' ? 6000 : 4000 })
    }
  }, [toasts])
  return (
    <Toaster
      position="bottom-center"
      gap={8}
      offset={20}
      mobileOffset={12}
      icons={{ success: <CircleCheck size={18} color="#7FC795" aria-hidden />, error: <CircleAlert size={18} color="#F08A7E" aria-hidden /> }}
      toastOptions={{
        style: { background: 'var(--ink)', color: '#fff', border: '1px solid var(--ink)', borderRadius: 'var(--radius-sm)', fontFamily: 'var(--sans)', fontSize: 14, fontWeight: 500, boxShadow: '0 10px 30px rgba(0, 0, 0, .28)' },
      }}
    />
  )
}

export function Stepper({ value, onChange, min = 0, max = 99, label, step = 1 }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string; step?: number }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(Math.max(min, value - step))} disabled={value <= min} aria-label={`Decrease ${label}`}>
        <Minus size={16} aria-hidden />
      </button>
      <output aria-live="polite">{value}</output>
      <button type="button" onClick={() => onChange(Math.min(max, value + step))} disabled={value >= max} aria-label={`Increase ${label}`}>
        <Plus size={16} aria-hidden />
      </button>
    </div>
  )
}

/** Navigate with the View Transitions API where available so a shelf image expands into its detail view. */
export function useShelfNav() {
  const navigate = useNavigate()
  return useCallback(
    (to: string, imgEl?: HTMLElement | null) => {
      const start = (document as any).startViewTransition?.bind(document)
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      if (!start || reduce || !imgEl) return navigate(to)
      imgEl.style.viewTransitionName = 'shelf-hero'
      const t = start(() => {
        flushSync(() => navigate(to))
        window.scrollTo(0, 0)
      })
      t.finished.finally(() => {
        imgEl.style.viewTransitionName = ''
      })
    },
    [navigate],
  )
}

export function useFlash(value: unknown) {
  const ref = useRef<HTMLElement | null>(null)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const el = ref.current
    if (!el) return
    el.classList.remove('bump')
    void el.offsetWidth
    el.classList.add('bump')
  }, [value])
  return ref as React.RefObject<any>
}

export function Flash({ value, children, as: Tag = 'span' }: { value: unknown; children: ReactNode; as?: any }) {
  const ref = useFlash(value)
  return (
    <Tag ref={ref} style={{ padding: '0 2px' }}>
      {children}
    </Tag>
  )
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children && <p className="muted">{children}</p>}
      {action && <div className="empty-act" style={{ marginTop: 16 }}>{action}</div>}
    </div>
  )
}

export async function downscale(file: File, max = 1100): Promise<{ url: string; sharp: number; bright: number }> {
  const bmp = await new Promise<HTMLImageElement>((res, rej) => {
    const img = new Image()
    img.onload = () => res(img)
    img.onerror = () => rej(new Error('Could not read that image.'))
    img.src = URL.createObjectURL(file)
  })
  const sc = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const w = Math.max(1, Math.round(bmp.width * sc))
  const h = Math.max(1, Math.round(bmp.height * sc))
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.drawImage(bmp, 0, 0, w, h)
  const url = c.toDataURL('image/jpeg', 0.78)
  // deterministic clarity checks on a small greyscale copy
  const s = 160
  const g = document.createElement('canvas')
  g.width = s
  g.height = Math.max(8, Math.round((s * h) / w))
  const gx = g.getContext('2d')!
  gx.drawImage(bmp, 0, 0, g.width, g.height)
  const d = gx.getImageData(0, 0, g.width, g.height).data
  const lum: number[] = []
  let sum = 0
  for (let i = 0; i < d.length; i += 4) {
    const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
    lum.push(l)
    sum += l
  }
  let lap = 0
  let cnt = 0
  for (let y = 1; y < g.height - 1; y++)
    for (let x = 1; x < g.width - 1; x++) {
      const i = y * g.width + x
      const v = 4 * lum[i] - lum[i - 1] - lum[i + 1] - lum[i - g.width] - lum[i + g.width]
      lap += v * v
      cnt++
    }
  URL.revokeObjectURL(bmp.src)
  return { url, sharp: lap / Math.max(1, cnt), bright: sum / lum.length }
}
