import { Check } from 'lucide-react'
import type { Booking, DB } from '../lib/types'
import { openReturnFor } from '../lib/logic'
import { today } from '../lib/format'
import { cn } from '../lib/utils'

const STEPS = ['Requested', 'Approved', 'Paid', 'On the shelf', 'Closing', 'Settled'] as const

/** Where a booking is in the trial cycle: 0..5, or -1 when it was declined or cancelled. */
export function cycleStage(db: DB, b: Booking): number {
  switch (b.status) {
    case 'requested': return 0
    case 'approved': return 1
    case 'confirmed': return 2
    case 'active': return openReturnFor(db, b.id) || b.endDate < today() ? 4 : 3
    case 'completed': return 5
    default: return -1
  }
}

export function TrialCycle({ db, booking, compact = false }: { db: DB; booking: Booking; compact?: boolean }) {
  const stage = cycleStage(db, booking)
  if (stage < 0) return <p className="hint">This booking was {booking.status}; it did not start a trial.</p>
  const list = (
    <ol className={cn('cycle', compact && 'compact')} aria-label={`Trial stage: ${STEPS[stage]}`}>
      <span className="cycle-track" aria-hidden>
        <span className="cycle-fill" style={{ transform: `scaleX(${stage / (STEPS.length - 1)})` }} />
      </span>
      {STEPS.map((s, i) => (
        <li key={s} className={cn(i < stage && 'done', i === stage && 'now')} aria-current={i === stage ? 'step' : undefined}>
          <span className="cycle-dot">{i < stage && !compact ? <Check size={11} strokeWidth={3} aria-hidden /> : null}</span>
          {!compact && <span className="cycle-label">{s}</span>}
        </li>
      ))}
    </ol>
  )
  if (!compact) return list
  return (
    <div className="cycle-wrap">
      <p className="cycle-cap">
        <b>{STEPS[stage]}</b> <span className="mono">{stage + 1}/{STEPS.length}</span>
      </p>
      {list}
    </div>
  )
}
