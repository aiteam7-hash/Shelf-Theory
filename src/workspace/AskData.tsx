// "Talk to your data": a brand asks a question about its own trials; the answer is computed from its bookings,
// written up by AiLine (Gemini when connected) and shown as a small bar chart with the deciding row highlighted.
import { useMemo, useState, type FormEvent } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { useStore } from '../lib/store'
import { perfRows, storeOf } from '../lib/logic'
import { dailySales, trialHealth } from '../lib/ai'
import { fmtDay, today, addDays } from '../lib/format'
import type { DB } from '../lib/types'
import { AiLine } from '../components/AiUi'
import { cn } from '../lib/utils'
import './askdata.css'

type Intent = 'reorder' | 'most' | 'attention' | 'week'
const QUESTIONS: [Intent, string][] = [
  ['reorder', 'Which store should I reorder from?'],
  ['most', 'Where did I sell the most?'],
  ['attention', 'Which trial needs attention?'],
  ['week', 'How did sales move this week?'],
]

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

export function AskData() {
  const { db, session } = useStore()
  const reduce = useReducedMotion()
  const [text, setText] = useState('')
  const [asked, setAsked] = useState<{ q: string; intent: Intent | null } | null>(null)
  const ans = useMemo(() => (asked?.intent ? answer(db, session.supplierId, asked.intent) : null), [asked, db, session.supplierId])
  const ask = (q: string, intent = intentOf(q)) => (setAsked({ q, intent }), setText(''))
  const submit = (e: FormEvent) => (e.preventDefault(), text.trim() && ask(text.trim()))
  const max = ans ? Math.max(1e-9, ...ans.bars.map((b) => b.value)) : 1
  return (
    <section className="section ask-data panel" aria-labelledby="askd-h">
      <h2 id="askd-h">Ask your data</h2>
      <form className="askd-in" onSubmit={submit}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Which store should I reorder from?" aria-label="Ask a question about your trials" />
        <button className="btn accent" type="submit" disabled={!text.trim()}>Ask</button>
      </form>
      <div className="askd-chips">
        {QUESTIONS.map(([i, q]) => (
          <button key={i} type="button" className={cn(asked?.intent === i && 'on')} onClick={() => ask(q, i)}>{q}</button>
        ))}
      </div>
      {asked && (
        <div className="askd-out" aria-live="polite">
          <p className="askd-q">{asked.q}</p>
          {!asked.intent ? (
            <p>I can answer: {QUESTIONS.map(([, q]) => q).join(' · ')}</p>
          ) : !ans ? (
            <p>Not enough recorded sales yet to answer that.</p>
          ) : (
            <>
              <AiLine key={asked.q + asked.intent} kind="insight" facts={ans.facts} fallback={ans.fallback} />
              <ul className="askd-bars">
                {ans.bars.map((b, i) => (
                  <li key={b.label + i} className={cn(i === ans.win && 'win')}>
                    <span className="askd-l">{b.label}</span>
                    <span className="askd-t">
                      <motion.i key={asked.q} initial={reduce ? false : { scaleX: 0 }} animate={{ scaleX: b.value / max }} style={reduce ? { transform: `scaleX(${b.value / max})` } : undefined} transition={{ duration: 0.7, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] }} />
                    </span>
                    <span className="askd-v">{b.display}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  )
}
