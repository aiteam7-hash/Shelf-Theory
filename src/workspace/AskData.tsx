// A brand's data questions ("which store should I reorder from?"): the answer is computed from its own bookings and
// shown by Shelf AI (WorkspaceAI.tsx) as a sentence and a small bar chart with the deciding row highlighted.
import { perfRows, storeOf } from '../lib/logic'
import { dailySales, trialHealth } from '../lib/ai'
import { fmtDay, today, addDays } from '../lib/format'
import type { DB } from '../lib/types'

type Intent = 'reorder' | 'most' | 'attention' | 'week'

/** Free text to an intent by keywords; null when the question is not one it can answer. */
export function intentOf(q: string): Intent | null {
  const t = q.toLowerCase()
  if (/reorder|renew|restock|again|repeat/.test(t)) return 'reorder'
  if (/attention|risk|problem|worst|wrong|health/.test(t)) return 'attention'
  if (/week|trend|daily|move|lately|recent/.test(t)) return 'week'
  if (/most|best|top|sell|sold|where/.test(t)) return 'most'
  return null
}

interface Answer {
  bars: { label: string; value: number; display: string }[]
  win: number
  facts: string
  fallback: string
}

/** Computes one answer from the brand's real bookings; null when there is no data yet. */
export function answer(db: DB, supplierId: string, intent: Intent): Answer | null {
  const products = db.products.filter((p) => p.supplierId === supplierId)
  const rows = products.flatMap((p) => perfRows(db, p.id).map((r) => ({ ...r, product: p.name })))
  if (intent === 'week') {
    const days = Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6))
    const mine = db.bookings.filter((b) => b.supplierId === supplierId && ['active', 'completed'].includes(b.status))
    const sold = days.map((d) => mine.reduce((a, b) => a + (dailySales(db, b).find((x) => x.date === d)?.sold ?? 0), 0))
    const total = sold.reduce((a, n) => a + n, 0)
    if (!total) return null
    const win = sold.indexOf(Math.max(...sold))
    const half = sold.slice(4).reduce((a, n) => a + n, 0) - sold.slice(0, 3).reduce((a, n) => a + n, 0)
    const fallback = `${total} packs sold in the last 7 days; ${fmtDay(days[win])} was the best day with ${sold[win]}. ${half > 0 ? 'Sales picked up over the week.' : half < 0 ? 'Sales slowed towards the end of the week.' : 'Sales held steady.'}`
    return { bars: days.map((d, i) => ({ label: fmtDay(d), value: sold[i], display: String(sold[i]) })), win, facts: `Daily packs sold, last 7 days: ${days.map((d, i) => `${d} ${sold[i]}`).join(', ')}.`, fallback }
  }
  if (intent === 'attention') {
    const live = db.bookings.filter((b) => b.supplierId === supplierId && b.status === 'active')
    if (!live.length) return null
    const hs = live.map((b) => ({ b, h: trialHealth(db, b) }))
    const win = hs.reduce((w, x, i) => (x.h.score < hs[w].h.score ? i : w), 0)
    const { b, h } = hs[win]
    return { bars: hs.map((x) => ({ label: storeOf(db, x.b).name, value: x.h.score, display: String(x.h.score) })), win, facts: `Trial health scores: ${hs.map((x) => `${storeOf(db, x.b).name} ${x.h.score} (${x.h.reason})`).join('; ')}.`, fallback: `${storeOf(db, b).name} needs you most: health ${h.score}, ${h.label.toLowerCase()}. ${h.reason}` }
  }
  if (!rows.length) return null
  const key = intent === 'reorder' ? (r: (typeof rows)[number]) => r.sellThrough : (r: (typeof rows)[number]) => r.sold
  const win = rows.reduce((w, r, i) => (key(r) > key(rows[w]) ? i : w), 0)
  const r = rows[win]
  const bars = rows.map((x) => ({ label: `${x.store} · ${x.product}`, value: key(x), display: intent === 'reorder' ? `${Math.round(x.sellThrough * 100)}%` : String(x.sold) }))
  const facts = `Per trial: ${rows.map((x) => `${x.store} (${x.neighbourhood}) ${x.product}: ${x.sold} of ${x.delivered} sold, ${Math.round(x.sellThrough * 100)}% sell-through, ${x.status}`).join('; ')}.`
  const fallback = intent === 'reorder' ? `Reorder from ${r.store} in ${r.neighbourhood}: ${r.sold} of ${r.delivered} ${r.product} packs sold, ${Math.round(r.sellThrough * 100)}% sell-through, the best of your trials.` : `${r.store} in ${r.neighbourhood} sold the most: ${r.sold} packs of ${r.product}.`
  return { bars, win, facts, fallback }
}
