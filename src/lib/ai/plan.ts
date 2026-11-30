// "banana chips, 10k budget, Koramangala" -> a trial plan built from the real listings and past trials.
// Used by the hero prompt, the Shelf AI bubble and the Ask palette. shortcut: the brief is read with keyword rules;
// with Gemini connected the plan's written summary is rewritten, but extraction stays local (fast, no key needed).
import type { DB, Shelf, Store } from '../types'
import { NEIGHBOURHOODS } from '../auth'
import { byId, stockSummary } from '../logic'
import { rupees } from '../format'
import { matchScore } from './signals'

export interface Brief {
  product: string
  budgetRs?: number
  area?: string
  days?: number
  words: string[]
}

const STOP = new Set(['budget', 'under', 'within', 'near', 'around', 'for', 'and', 'with', 'the', 'shelf', 'shelves', 'trial', 'days', 'day', 'in', 'at', 'rs', 'inr', 'my', 'a', 'an', 'of', 'find', 'me', 'brand', 'kirana', 'store', 'stores', 'bengaluru', 'bangalore', 'city'])
// shoppers say "chips", listings say "Banana chips" or "Chips & namkeen"
const ALIAS: Record<string, string[]> = { chips: ['chips', 'namkeen', 'banana'], banana: ['banana', 'chips'], cookie: ['cookie', 'cookies', 'biscuit', 'biscuits'], cookies: ['cookie', 'biscuit'], biscuit: ['biscuit', 'cookie'], biscuits: ['biscuit', 'cookie'], namkeen: ['namkeen', 'chips'], sweets: ['sweet', 'sweets', 'mithai'], healthy: ['healthy', 'millet', 'ragi'], tea: ['tea', 'snacks'] }

export function parseBrief(db: DB, text: string): Brief {
  // "6,500" is one number; other commas separate parts of the brief
  const t = text.toLowerCase().replace(/(\d),(?=\d{2,3}\b)/g, '$1').replace(/,/g, ' , ')
  let budgetRs: number | undefined
  const money = t.match(/(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*(k|thousand|l|lakh)?\b(?=[^\d]*?(?:budget|max|under|within|$|,|\s))/g) ?? []
  for (const m of money) {
    const mm = /(\d+(?:\.\d+)?)\s*(k|thousand|l|lakh)?/.exec(m)!
    const n = Number(mm[1]) * (mm[2] === 'k' || mm[2] === 'thousand' ? 1000 : mm[2] === 'l' || mm[2] === 'lakh' ? 100000 : 1)
    // "14 days" is a length, not money; anything under ₹500 is not a shelf budget
    if (new RegExp(`${mm[1]}\\s*days?`).test(t)) continue
    if (n >= 500) budgetRs = n
  }
  const days = Number(t.match(/(\d+)\s*-?\s*days?/)?.[1]) || undefined
  const areas = [...new Set([...NEIGHBOURHOODS, ...db.stores.map((s) => s.neighbourhood)])]
  const area = areas.find((a) => t.includes(a.toLowerCase())) ?? areas.find((a) => a.toLowerCase().split(' ').some((w) => w.length > 4 && t.includes(w.slice(0, 5))))
  const head = text.split(/[,.]|\bfor\b|\bunder\b|\bnear\b|\bin\b/i)[0].trim()
  const words = [...new Set(t.split(/[^a-z]+/).filter((w) => w.length > 2 && !STOP.has(w) && !(area ?? '').toLowerCase().includes(w)).flatMap((w) => ALIAS[w] ?? [w]))]
  return { product: head && !/^\d/.test(head) ? head : words.slice(0, 2).join(' '), budgetRs, area, days, words }
}

export interface Pick {
  shelf: Shelf
  store: Store
  score: number
  reasons: string[]
}
export interface TrialPlan {
  brief: Brief
  picks: Pick[]
  days: number
  feeRs: number
  expected: { low: number; high: number; perDay: number; from: number }
  steps: string[]
  searchParams: string
  facts: string
  summary: string
}

/** Packs sold per day across past trials whose product matches the brief (all trials when none match). */
function salesRate(db: DB, words: string[]) {
  const done = db.bookings.filter((b) => ['active', 'completed'].includes(b.status))
  const like = done.filter((b) => {
    const p = byId(db.products, b.productId)
    return p && words.some((w) => `${p.name} ${p.category} ${p.variant}`.toLowerCase().includes(w))
  })
  const set = like.length ? like : done
  let sold = 0
  let days = 0
  for (const b of set) {
    const s = stockSummary(db, b.id)
    const ran = db.stock.filter((x) => x.bookingId === b.id && x.kind === 'sold').map((x) => x.date)
    sold += s.sold
    days += Math.max(1, new Set(ran).size || b.durationDays)
  }
  return { perDay: days ? sold / days : 0, from: set.length, matched: like.length > 0 }
}

export function planTrial(db: DB, text: string): TrialPlan {
  const brief = parseBrief(db, text)
  const open = db.shelves.filter((s) => s.status === 'open')
  const stores = new Set(open.map((s) => s.storeId)).size
  const affordable = brief.budgetRs ? open.filter((s) => s.feePaise <= brief.budgetRs! * 100) : open
  const ranked: Pick[] = affordable
    .map((shelf) => {
      const store = byId(db.stores, shelf.storeId)!
      const m = matchScore(db, shelf)
      let score = m.score
      const reasons = [...m.reasons]
      const hay = `${shelf.category} ${shelf.wanted} ${store.interests.join(' ')}`.toLowerCase()
      if (brief.words.some((w) => hay.includes(w))) (score += 12), reasons.unshift(`Asks for ${shelf.category.toLowerCase()}`)
      if (brief.area && store.neighbourhood === brief.area) (score += 15), reasons.unshift(`In ${brief.area}`)
      if (brief.days && Math.abs(shelf.durationDays - brief.days) <= 2) (score += 4), reasons.push(`${shelf.durationDays}-day trial`)
      return { shelf, store, score: Math.min(99, score), reasons: [...new Set(reasons)].slice(0, 4) }
    })
    // a named area is a requirement, not a preference: its shelves come first, then the rest by fit
    .sort((a, b) => Number(b.store.neighbourhood === brief.area) - Number(a.store.neighbourhood === brief.area) || b.score - a.score || a.shelf.feePaise - b.shelf.feePaise)
  const picks = ranked.slice(0, 3)
  const days = brief.days ?? picks[0]?.shelf.durationDays ?? 14
  const r = salesRate(db, brief.words)
  const mid = r.perDay * days
  const expected = { low: Math.max(0, Math.round(mid * 0.75)), high: Math.round(mid * 1.25), perDay: r.perDay, from: r.from }
  const feeRs = picks[0] ? picks[0].shelf.feePaise / 100 : 0
  const steps = [
    `Reading your brief${brief.product ? `: ${brief.product}` : ''}${brief.budgetRs ? `, up to ${rupees(brief.budgetRs * 100)}` : ''}${brief.area ? `, ${brief.area}` : ''}`,
    `Scanning ${open.length} open shelves in ${stores} kirana stores`,
    brief.budgetRs ? `${affordable.length} fit the ${rupees(brief.budgetRs * 100)} budget` : `No budget given, keeping all ${open.length}`,
    brief.area ? `Matching footfall in and around ${brief.area}` : 'Matching footfall across Bengaluru',
    `Ranking ${ranked.length} by fit`,
    `Estimating sales from ${r.from} ${r.matched ? 'similar' : 'past'} ${r.from === 1 ? 'trial' : 'trials'}`,
  ]
  const sp = new URLSearchParams()
  if (brief.area) sp.set('q', brief.area)
  if (brief.budgetRs) sp.set('budget', String(brief.budgetRs))
  const top = picks[0]
  const facts = top
    ? `Brief: ${text}. Best shelf: ${top.shelf.title || top.shelf.location} at ${top.store.name}, ${top.store.neighbourhood}, ${rupees(top.shelf.feePaise)} for ${top.shelf.durationDays} days (${top.reasons.join('; ')}). Expected ${expected.low}-${expected.high} packs over ${days} days at ${expected.perDay.toFixed(1)} a day from ${r.from} past trials.`
    : `Brief: ${text}. No open shelf fits${brief.budgetRs ? ` under ${rupees(brief.budgetRs * 100)}` : ''}.`
  const summary = top
    ? `Start at ${top.store.name} in ${top.store.neighbourhood}: ${rupees(top.shelf.feePaise)} for ${top.shelf.durationDays} days. Expect ${expected.low}–${expected.high} packs over ${days} days, based on ${r.from} ${r.matched ? 'similar' : 'past'} ${r.from === 1 ? 'trial' : 'trials'}.`
    : `No open shelf fits${brief.budgetRs ? ` under ${rupees(brief.budgetRs * 100)}` : ''} right now. Try a higher budget or another area.`
  return { brief, picks, days, feeRs, expected, steps, searchParams: sp.toString(), facts, summary }
}
