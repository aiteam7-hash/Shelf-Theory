// The landing page's "how a shelf trial works" scroll story: which beat shows, and how many days of photos and
// sales have stamped in, for a scroll progress from 0 to 1. Every figure comes from the booking in the db.
import type { Booking, DB } from '../lib/types'
import { bookingMoney, dayInfos, perDayCredit, stockSummary } from '../lib/logic'
import { today } from '../lib/format'

export const BEATS = 5 // shelf · packs on · daily photos · sales · payout

export interface Frame {
  beat: number
  photos: number
  sales: number
}

/** Days stamped in so far within a beat: all of them by 80% of the beat, so each beat ends on a still. */
const fill = (local: number, n: number) => Math.min(n, Math.max(0, Math.round((local / 0.8) * n)))

export function frameAt(progress: number, past: number): Frame {
  const seg = Math.min(BEATS - 1e-6, Math.max(0, progress) * BEATS)
  const beat = Math.floor(seg)
  const local = seg - beat
  return {
    beat,
    photos: beat < 2 ? 0 : beat > 2 ? past : fill(local, past),
    sales: beat < 3 ? 0 : beat > 3 ? past : fill(local, past),
  }
}

export const lastFrame = (past: number): Frame => ({ beat: BEATS - 1, photos: past, sales: past })
export const sameFrame = (a: Frame, b: Frame) => a.beat === b.beat && a.photos === b.photos && a.sales === b.sales

export function trialStory(db: DB, b: Booking, now = today()) {
  const days = dayInfos(db, b, now)
  const past = days.filter((d) => d.date <= now).length
  const soldOn = days.map((d) => db.stock.filter((s) => s.bookingId === b.id && s.kind === 'sold' && s.date === d.date).reduce((a, s) => a + s.qty, 0))
  const stock = stockSummary(db, b.id)
  return {
    days,
    past,
    soldOn,
    stock,
    money: bookingMoney(db, b),
    credit: perDayCredit(b.feePaise, b.durationDays),
    checked: days.filter((d) => d.date <= now && d.state === 'verified').length,
    missed: days.filter((d) => d.state === 'missing').length,
  }
}
export type TrialStory = ReturnType<typeof trialStory>

/** Packs sold through the first `n` days and what is left on the shelf then; from `past` days on, the booking's own totals. */
export function soldThrough(s: TrialStory, n: number) {
  const sold = n >= s.past ? s.stock.sold : s.soldOn.slice(0, n).reduce((a, x) => a + x, 0)
  return { sold, onShelf: s.stock.remaining + s.stock.sold - sold }
}
