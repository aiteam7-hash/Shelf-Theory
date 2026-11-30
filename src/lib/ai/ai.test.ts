import { describe, expect, it } from 'vitest'
import { buildSeed } from '../seed'
import { parseAssistant } from '../logic'
import { anomalies, demoDetection, matchScore, packsOnShelf, photoDiff, renewForecast, trialHealth } from './index'
import { normalizeCommand } from './lang'
import { runAi } from '../../../server/ai'

const db = buildSeed()
const active = db.bookings.find((b) => b.status === 'active')!

describe('signals from recorded data', () => {
  it('match score is bounded and explains itself', () => {
    for (const s of db.shelves) {
      const m = matchScore(db, s)
      expect(m.score).toBeGreaterThanOrEqual(20)
      expect(m.score).toBeLessThanOrEqual(99)
      expect(m.reasons.length).toBeGreaterThan(0)
    }
  })
  it('trial health has a score, label and reason', () => {
    const h = trialHealth(db, active)
    expect(h.score).toBeGreaterThanOrEqual(0)
    expect(h.score).toBeLessThanOrEqual(100)
    expect(['Healthy', 'Watch', 'At risk']).toContain(h.label)
    expect(h.reason.length).toBeGreaterThan(10)
  })
  it('renew forecast carries the recorded daily rate over 30 days', () => {
    const f = renewForecast(db, active)
    const rate = f.series.reduce((a, n) => a + n, 0) / f.series.length
    expect(f.expected).toBe(Math.round(rate * 30))
  })
  it('photo diff matches the stock ledger', () => {
    const days = [...new Set(db.stock.filter((s) => s.bookingId === active.id).map((s) => s.date))].sort()
    const [a, b] = [days[0], days.at(-1)!]
    const d = packsOnShelf(db, active.id, b) - packsOnShelf(db, active.id, a)
    expect(photoDiff(db, active.id, a, b)).toContain(String(Math.abs(d) || packsOnShelf(db, active.id, b)))
  })
  it('alerts only cover running trials of that brand', () => {
    const list = anomalies(db, { supplierId: active.supplierId })
    for (const a of list) expect(db.bookings.find((b) => b.id === a.bookingId)?.supplierId).toBe(active.supplierId)
  })
})

describe('demo detection', () => {
  it('lays out the expected number of labelled boxes inside the photo, deterministically', () => {
    const ctx = { seed: 'p1', flavours: ['Choco', 'Vanilla'], expected: 12, fullPct: 60 }
    const d = demoDetection(ctx)
    expect(d.packs).toHaveLength(12)
    expect(d.packs.every((p) => p.box.every((n) => n >= 0 && n <= 1) && p.box[0] + p.box[2] <= 1 && p.box[1] + p.box[3] <= 1)).toBe(true)
    expect(demoDetection(ctx)).toEqual(d)
  })
})

describe('Hindi and Kannada without Gemini', () => {
  it('reads Hindi numbers and verbs into an assistant command', () => {
    expect(normalizeCommand('आज पांच बनाना चिप्स बेचे', 'hi-IN')).toBe('today sold 5 banana chips')
    expect(normalizeCommand('aaj paanch packet becha', 'hi-IN')).toContain('sold 5')
  })
  it('reads Kannada numbers and verbs', () => {
    expect(normalizeCommand('ಇವತ್ತು ಐದು ಬನಾನಾ ಚಿಪ್ಸ್ ಮಾರಾಟ ಆಯಿತು', 'kn-IN')).toBe('today sold 5 banana chips')
  })
  it('the normalised Hindi sentence becomes the same proposal as English', () => {
    const store = active.storeId
    const en = parseAssistant(db, store, 'today sold 5 banana chips')
    const hi = parseAssistant(db, store, normalizeCommand('आज पांच बनाना चिप्स बेचे', 'hi-IN'))
    expect(hi.kind).toBe(en.kind)
  })
})

describe('server route without a key', () => {
  it('answers 503 so the client falls back', async () => expect((await runAi({ task: 'write', payload: { kind: 'pitch', facts: 'x' } }, '')).status).toBe(503))
  it('rejects a bad task and a bad image with a key set (no network needed)', async () => {
    expect((await runAi({ task: 'nope' }, 'k')).status).toBe(400)
    expect((await runAi({ task: 'detect', payload: { image: 'javascript:alert(1)' } }, 'k')).status).toBe(400)
  })
})

import { demoListing } from './index'
import { answer, intentOf } from '../../workspace/AskData'
describe('demo listing from a file name', () => {
  it('names and categorises from the file name; tall photos read as pouches', () => {
    const l = demoListing('ragi-cookies_IMG_2041.jpg', 0.7)
    expect(l).toMatchObject({ name: 'Ragi Cookies', category: 'Cookies', packWidthCm: 12, packHeightCm: 18 })
    expect(demoListing('masala-chips.png', 1.4)).toMatchObject({ category: 'Chips', packWidthCm: 15 })
  })
})
describe('ask your data', () => {
  it('maps questions to intents', () => {
    expect(intentOf('Which store should I reorder from?')).toBe('reorder')
    expect(intentOf('what is the weather')).toBeNull()
  })
  it('the reorder answer highlights the best sell-through', () => {
    const a = answer(db, 'sup-crumbly', 'reorder')!
    expect(a.bars[a.win].value).toBe(Math.max(...a.bars.map((b) => b.value)))
  })
})
