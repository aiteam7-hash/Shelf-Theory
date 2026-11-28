import { describe, expect, it } from 'vitest'
import { buildSeed } from '../lib/seed'
import { stockSummary } from '../lib/logic'
import { BEATS, frameAt, lastFrame, soldThrough, trialStory } from './trialStory'

describe('frameAt', () => {
  it('starts on the empty shelf and ends on the last frame', () => {
    expect(frameAt(0, 7)).toEqual({ beat: 0, photos: 0, sales: 0 })
    expect(frameAt(1, 7)).toEqual(lastFrame(7))
    expect(frameAt(1.4, 7)).toEqual(lastFrame(7))
    expect(frameAt(-1, 7)).toEqual({ beat: 0, photos: 0, sales: 0 })
  })
  it('stamps photos during beat 3, then sales during beat 4, never going backwards', () => {
    let prev = frameAt(0, 7)
    for (let p = 0; p <= 1; p += 0.01) {
      const f = frameAt(p, 7)
      expect(f.beat).toBeGreaterThanOrEqual(prev.beat)
      expect(f.photos).toBeGreaterThanOrEqual(prev.photos)
      expect(f.sales).toBeGreaterThanOrEqual(prev.sales)
      if (f.beat < 2) expect(f.photos).toBe(0)
      if (f.beat < 3) expect(f.sales).toBe(0)
      prev = f
    }
    expect(frameAt(2.5 / BEATS, 7).photos).toBeGreaterThan(0)
    expect(frameAt(2.5 / BEATS, 7).photos).toBeLessThan(7)
    expect(frameAt(2.9 / BEATS, 7).photos).toBe(7)
  })
})

describe('trialStory', () => {
  it('ends on the booking’s own stock totals', () => {
    const db = buildSeed()
    const b = db.bookings.find((x) => x.id === 'b1')!
    const s = trialStory(db, b)
    const st = stockSummary(db, b.id)
    expect(soldThrough(s, s.past)).toEqual({ sold: st.sold, onShelf: st.remaining })
    expect(soldThrough(s, 0)).toEqual({ sold: 0, onShelf: st.delivered - st.damaged - st.returned - st.settled })
    expect(s.soldOn.slice(0, s.past).reduce((a, x) => a + x, 0)).toBe(st.sold)
  })
})
