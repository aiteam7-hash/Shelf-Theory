import { describe, expect, it } from 'vitest'
import { buildSeed } from '../seed'
import { parseBrief, planTrial } from './plan'

const db = buildSeed()

describe('reading a brief', () => {
  it('pulls product, budget, area and days', () => {
    const b = parseBrief(db, 'banana chips, 10k budget, Koramangala, 14 days')
    expect(b).toMatchObject({ product: 'banana chips', budgetRs: 10000, area: 'Koramangala', days: 14 })
    expect(b.words).toContain('chips')
  })
  it('reads rupee amounts and does not mistake days for money', () => {
    expect(parseBrief(db, 'cookies under ₹6,500 in Indiranagar').budgetRs).toBe(6500)
    expect(parseBrief(db, 'cookies for 14 days').budgetRs).toBeUndefined()
  })
})

describe('building a plan from real listings', () => {
  it('keeps every pick within budget and ranks the asked-for area first', () => {
    const p = planTrial(db, 'banana chips, 10k budget, HSR Layout')
    expect(p.picks.length).toBeGreaterThan(0)
    expect(p.picks.every((x) => x.shelf.feePaise <= 1_000_000 && x.shelf.status === 'open')).toBe(true)
    expect(p.picks[0].store.neighbourhood).toBe('HSR Layout')
    expect(p.expected.high).toBeGreaterThanOrEqual(p.expected.low)
    expect(p.searchParams).toContain('budget=10000')
  })
  it('a named area always leads, even against a higher-scoring shelf elsewhere', () => {
    for (const area of [...new Set(db.shelves.filter((x) => x.status === 'open').map((x) => db.stores.find((st) => st.id === x.storeId)!.neighbourhood))])
      expect(planTrial(db, `cookies in ${area}`).picks[0].store.neighbourhood).toBe(area)
  })
  it('says so when nothing fits', () => {
    const p = planTrial(db, 'cookies under 600')
    expect(p.picks).toHaveLength(0)
    expect(p.summary).toMatch(/No open shelf fits/)
  })
  it('activity steps use real counts', () => {
    const open = db.shelves.filter((s) => s.status === 'open').length
    expect(planTrial(db, 'cookies').steps[1]).toContain(`${open} open shelves`)
  })
})
