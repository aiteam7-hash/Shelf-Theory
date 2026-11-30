// Shelf AI on the public site: the nav orb, the hero prompt that builds a trial plan, the ⌘K Ask box and the
// assistant bubble. All of them read the brief with planTrial() over the real listings (src/lib/ai/plan.ts).
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ArrowRight, Check, MessageCircle, Search, Sparkles, X } from 'lucide-react'
import { useStore } from '../lib/store'
import { isEnglish, translateOne } from '../lib/i18n'
import { aiReady, planTrial, setThinking, useThinking, type TrialPlan } from '../lib/ai'
import { guideIntent, guideReply, spotlight } from '../lib/ai/guide'
import { rupees } from '../lib/format'
import { photoSrc, shelfPhoto } from '../lib/photos'
import { AiLine, ConfidenceBar, TypeText } from './AiUi'
import { cn } from '../lib/utils'
import './shelfai.css'

const EXAMPLES = ['Banana chips, ₹10,000 budget, HSR Layout', 'Millet cookies under ₹7,000 near Indiranagar', 'Namkeen for 7 days in Jayanagar', 'Cheapest shelf for cookies, 14 days']
const EASE = [0.22, 1, 0.36, 1] as const
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/* ---------- orb ---------- */
/** Breathes while idle; ripples while any Shelf AI feature is working. Clicking it opens Ask. */
export function AiOrb({ onClick, label = 'Ask Shelf AI' }: { onClick?: () => void; label?: string }) {
  const thinking = useThinking()
  return (
    <button type="button" className={cn('sai-orb', thinking && 'is-thinking')} onClick={onClick} aria-label={label} title={label}>
      <span className="sai-orb-core" aria-hidden="true" />
      <span className="sai-orb-ring" aria-hidden="true" />
      <span className="sai-orb-ring r2" aria-hidden="true" />
    </button>
  )
}

/* ---------- typing placeholder ---------- */
function useTypingPlaceholder(active: boolean) {
  const reduce = useReducedMotion()
  const [text, setText] = useState(EXAMPLES[0])
  useEffect(() => {
    if (!active || reduce) return setText(EXAMPLES[0])
    let i = 0
    let n = 0
    let back = false
    let id = 0
    const tick = () => {
      const full = EXAMPLES[i]
      n += back ? -2 : 1
      setText(full.slice(0, Math.max(0, n)))
      if (!back && n >= full.length) return void (id = window.setTimeout(() => ((back = true), tick()), 1600))
      if (back && n <= 0) {
        back = false
        i = (i + 1) % EXAMPLES.length
      }
      id = window.setTimeout(tick, back ? 18 : 45)
    }
    id = window.setTimeout(tick, 600)
    return () => window.clearTimeout(id)
  }, [active, reduce])
  return text
}

/* ---------- plan builder: the hero prompt ---------- */
type Stage = 'idle' | 'working' | 'done'

/** Runs a brief: the activity log ticks through real steps, then the plan cards appear one after another. */
function useRunPlan() {
  const { db } = useStore()
  const reduce = useReducedMotion()
  const [stage, setStage] = useState<Stage>('idle')
  const [plan, setPlan] = useState<TrialPlan | null>(null)
  const [ticks, setTicks] = useState(0)
  const run = async (text: string) => {
    const p = planTrial(db, text)
    setPlan(p)
    setTicks(0)
    setStage('working')
    setThinking(true)
    try {
      for (let i = 1; i <= p.steps.length; i++) {
        await sleep(reduce ? 0 : 260 + Math.random() * 220)
        setTicks(i)
      }
      await sleep(reduce ? 0 : 250)
    } finally {
      setThinking(false)
    }
    setStage('done')
  }
  return { stage, plan, ticks, run, reset: () => setStage('idle') }
}

function ActivityLog({ steps, ticks, done }: { steps: string[]; ticks: number; done: boolean }) {
  return (
    <ol className="sai-log" aria-live="polite">
      {steps.slice(0, ticks).map((s, i) => (
        <motion.li key={i} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.22 }}>
          <span className="sai-tick" aria-hidden="true">
            {i < ticks - 1 || done ? <Check size={12} /> : <i className="sai-spin" />}
          </span>
          {s}
        </motion.li>
      ))}
      {done && (
        <motion.li initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} className="is-done">
          <span className="sai-tick" aria-hidden="true">
            <Check size={12} />
          </span>
          Done
        </motion.li>
      )}
    </ol>
  )
}

function PlanCards({ plan, compact = false }: { plan: TrialPlan; compact?: boolean }) {
  const reduce = useReducedMotion()
  const [full, setFull] = useState(false)
  const top = plan.picks[0]
  const card = (i: number) => ({ initial: reduce ? (false as const) : { opacity: 0, y: 16, scale: 0.98 }, animate: { opacity: 1, y: 0, scale: 1 }, transition: { duration: 0.45, ease: EASE, delay: reduce ? 0 : i * 0.28 } })
  if (!top)
    return (
      <motion.div className="sai-card sai-empty" {...card(0)}>
        <TypeText text={plan.summary} />
        <Link className="btn quiet" to="/shelves">See every open shelf</Link>
      </motion.div>
    )
  return (
    <div className={cn('sai-cards', compact && 'is-compact')}>
      <motion.section className="sai-card sai-pick" {...card(0)} aria-label="Best shelf">
        <span className="sai-card-k">Shelf</span>
        <Link to={`/shelves/${top.shelf.id}`} className="sai-pick-row">
          <img src={photoSrc(shelfPhoto(top.shelf.id, top.shelf.storeId), true)} alt="" width={72} height={72} />
          <span>
            <b>{top.store.name}</b>
            <small>
              {top.store.neighbourhood} · {top.shelf.title || top.shelf.location}, {top.shelf.widthCm} cm
            </small>
            <span className="sai-score">
              <b>{top.score}</b> match
            </span>
          </span>
        </Link>
        <ul className="sai-chips">
          {top.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        {!compact && plan.picks.length > 1 && (
          <p className="sai-also">
            Also: {plan.picks.slice(1).map((p, i) => (
              <span key={p.shelf.id}>
                {i > 0 && ', '}
                <Link to={`/shelves/${p.shelf.id}`}>{p.store.name}</Link> ({rupees(p.shelf.feePaise)})
              </span>
            ))}
          </p>
        )}
      </motion.section>
      <motion.section className="sai-card" {...card(1)} aria-label="Price">
        <span className="sai-card-k">Price</span>
        <p className="sai-big">{rupees(top.shelf.feePaise)}</p>
        <p className="sai-fine">
          for {top.shelf.durationDays} days · {rupees(Math.round(top.shelf.feePaise / top.shelf.durationDays))} a day
          {plan.brief.budgetRs ? ` · ${rupees(plan.brief.budgetRs * 100 - top.shelf.feePaise)} under budget` : ''}
        </p>
      </motion.section>
      {!compact && (
        <motion.section className="sai-card" {...card(2)} aria-label={`${plan.days}-day plan`}>
          <span className="sai-card-k">{plan.days}-day plan</span>
          <ol className="sai-steps">
            <li><b>Day 0</b> Book; the store approves, you pay once</li>
            <li><b>Day 1</b> Deliver the packs; they go on the measured shelf</li>
            <li><b>Daily</b> Shelf photo by evening; sales recorded</li>
            <li><b>Day {plan.days}</b> Renew, move or take unsold packs back</li>
          </ol>
        </motion.section>
      )}
      <motion.section className="sai-card" {...card(compact ? 2 : 3)} aria-label="Expected sales">
        <span className="sai-card-k">Expected sales</span>
        <p className="sai-big">
          {plan.expected.low}–{plan.expected.high} <small>packs</small>
        </p>
        <p className="sai-fine">
          {plan.expected.perDay.toFixed(1)} a day from {plan.expected.from} past {plan.expected.from === 1 ? 'trial' : 'trials'}
        </p>
        <ConfidenceBar label="Confidence" value={Math.min(0.9, 0.4 + plan.expected.from * 0.12)} />
      </motion.section>
      <motion.div className="sai-actions" {...card(compact ? 3 : 4)}>
        <Link className="btn accent" to={`/shelves${plan.searchParams ? `?${plan.searchParams}` : ''}`}>
          See matching shelves <ArrowRight size={16} aria-hidden />
        </Link>
        {!compact && !full && (
          <button type="button" className="btn quiet sai-gen" onClick={() => setFull(true)}>
            <Sparkles size={16} aria-hidden /> Write the full plan with AI
          </button>
        )}
      </motion.div>
      {full && (
        <motion.div className="sai-card sai-written" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <AiLine kind="plan" facts={plan.facts} fallback={`1. Book ${top.shelf.title || top.shelf.location} at ${top.store.name} for ${rupees(top.shelf.feePaise)}. 2. Deliver about ${Math.max(plan.expected.high, 20)} packs before day 1. 3. Check each evening's shelf photo and the sales log. 4. On day ${plan.days}, renew if you sold ${plan.expected.low}+ packs; otherwise try another area.`} />
        </motion.div>
      )}
    </div>
  )
}

export function PlanBuilder() {
  const [text, setText] = useState('')
  const [focus, setFocus] = useState(false)
  const placeholder = useTypingPlaceholder(!focus && !text)
  const { stage, plan, ticks, run } = useRunPlan()
  const submit = (e?: FormEvent, t = text) => {
    e?.preventDefault()
    const q = t.trim() || EXAMPLES[0]
    setText(q)
    void run(q)
  }
  return (
    <div className="sai-builder">
      <form className="sai-prompt" onSubmit={submit} role="search">
        <Sparkles size={18} className="sai-prompt-ic" aria-hidden />
        <label className="sr-only" htmlFor="sai-q">Describe your product, budget and area</label>
        <input id="sai-q" value={text} onChange={(e) => setText(e.target.value)} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} placeholder={placeholder} autoComplete="off" />
        <button type="submit" className="sai-go" aria-label="Build my trial plan" disabled={stage === 'working'}>
          <ArrowRight size={18} aria-hidden />
        </button>
      </form>
      {stage === 'idle' && (
        <ul className="sai-suggest" aria-label="Try">
          {EXAMPLES.slice(0, 3).map((x) => (
            <li key={x}>
              <button type="button" onClick={() => submit(undefined, x)}>{x}</button>
            </li>
          ))}
        </ul>
      )}
      <AnimatePresence>
        {stage !== 'idle' && plan && (
          <motion.div className="sai-out" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <ActivityLog steps={plan.steps} ticks={ticks} done={stage === 'done'} />
            {stage === 'done' && <PlanCards plan={plan} />}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/* ---------- ⌘K Ask ---------- */
export const openAsk = (q = '') => window.dispatchEvent(new CustomEvent('shelfai:ask', { detail: q }))

export function AskPalette() {
  const loc = useLocation()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const { stage, plan, ticks, run, reset } = useRunPlan()
  useEffect(() => {
    const onAsk = (e: Event) => {
      const q = (e as CustomEvent<string>).detail ?? ''
      setOpen(true)
      setText(q)
      reset()
      if (q) void run(q)
    }
    // the workspace has its own ⌘K palette (which can hand questions over here); this one serves the public pages
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !loc.pathname.startsWith('/app')) {
        e.preventDefault()
        setOpen((o) => !o)
      }
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('shelfai:ask', onAsk)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('shelfai:ask', onAsk)
      window.removeEventListener('keydown', onKey)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loc.pathname])
  useEffect(() => {
    if (open) window.setTimeout(() => input.current?.focus(), 30)
  }, [open])
  useEffect(() => setOpen(false), [loc.pathname, loc.search])
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="sai-ask-back" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div className="sai-ask" role="dialog" aria-modal="true" aria-label="Ask Shelf AI" initial={{ y: -12, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: -8, opacity: 0 }} transition={{ duration: 0.2, ease: EASE }}>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (text.trim()) void run(text.trim())
              }}
              className="sai-ask-in"
            >
              <Search size={18} aria-hidden />
              <input ref={input} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask anything: find a shelf under 10k near Indiranagar" aria-label="Ask Shelf AI" />
              <kbd>esc</kbd>
            </form>
            {stage === 'idle' && (
              <ul className="sai-ask-sug">
                {EXAMPLES.map((x) => (
                  <li key={x}>
                    <button type="button" onClick={() => (setText(x), void run(x))}>
                      <Sparkles size={14} aria-hidden /> {x}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {stage !== 'idle' && plan && (
              <div className="sai-ask-out">
                <ActivityLog steps={plan.steps} ticks={ticks} done={stage === 'done'} />
                {stage === 'done' && (
                  <>
                    <TypeText className="sai-ask-sum" text={plan.summary} />
                    <PlanCards plan={plan} compact />
                  </>
                )}
              </div>
            )}
            <p className="sai-ask-foot">Powered by Shelf AI · answers from live listings and past trials</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/* ---------- assistant bubble ---------- */
type Msg = { from: 'ai' | 'you'; text: string; link?: { to: string; label: string } }
const CHIPS = ['Banana chips under ₹5,000', 'Cookies in Indiranagar', 'Cheapest 7-day shelf', 'Where do I sign up?']
const SEEN = 'shelftheory.bubble'

export function AssistantBubble() {
  const { db, lang } = useStore()
  const nav = useNavigate()
  const loc = useLocation()
  const reduce = useReducedMotion()
  const [open, setOpen] = useState(false)
  const [msgs, setMsgs] = useState<Msg[]>([{ from: 'ai', text: "Hi, I'm Shelf AI. Tell me your brand and budget, and I'll find your shelf." }])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [gemini, setGemini] = useState(false)
  const log = useRef<HTMLDivElement>(null)
  // pops open by itself once per visit, two seconds after the first page
  useEffect(() => {
    let seen = false
    try {
      seen = sessionStorage.getItem(SEEN) === '1'
    } catch {}
    if (seen) return
    const id = window.setTimeout(() => {
      setOpen(true)
      try {
        sessionStorage.setItem(SEEN, '1')
      } catch {}
    }, 2000)
    void aiReady().then(setGemini)
    return () => window.clearTimeout(id)
  }, [])
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: reduce ? 'auto' : 'smooth' })
  }, [msgs, busy, reduce])
  const ask = async (q: string) => {
    if (!q.trim() || busy) return
    setMsgs((m) => [...m, { from: 'you', text: q }])
    setText('')
    setBusy(true)
    setThinking(true)
    await sleep(reduce ? 0 : 700)
    // a question in any language is read in English first, so the guide and the shelf planner understand it
    if (!isEnglish(lang)) q = await translateOne(q, { code: 'to-en', name: 'English' })
    const asked = guideIntent(q)
    if (asked.length) {
      setThinking(false)
      setBusy(false)
      const shown = spotlight(asked) as typeof asked
      // close the chat when the header folds into a menu (site.css, 860px) so the circled links are not under it
      if (shown.length && window.innerWidth <= 860) setOpen(false)
      setMsgs((m) => [...m, { from: 'ai', text: guideReply(asked, shown) }])
      return
    }
    const p = planTrial(db, /cheapest/i.test(q) ? `${q} 7 days` : q)
    setThinking(false)
    setBusy(false)
    const top = p.picks[0]
    setMsgs((m) => [...m, { from: 'ai', text: p.summary, link: top ? { to: `/shelves/${top.shelf.id}`, label: `Open ${top.store.name}` } : undefined }])
    // act on the page: filter the open shelves to this brief
    if (p.searchParams || loc.pathname === '/shelves') nav(`/shelves${p.searchParams ? `?${p.searchParams}` : ''}`)
  }
  const hidden = loc.pathname.startsWith('/app') || loc.pathname === '/login' || loc.pathname === '/signup' || loc.pathname.startsWith('/auth')
  const greeting = useMemo(() => msgs.length === 1, [msgs.length])
  if (hidden) return null
  return (
    <div className="sai-bubble">
      <AnimatePresence>
        {open && (
          <motion.div className="sai-panel" role="dialog" aria-label="Shelf AI assistant" initial={reduce ? false : { opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: 0.97 }} transition={{ duration: 0.28, ease: EASE }} style={{ transformOrigin: '100% 100%' }}>
            <div className="sai-panel-h">
              <AiOrb label="Shelf AI" />
              <div>
                <b>Shelf AI</b>
                <small>{gemini ? 'Gemini connected' : 'Answers from live listings'}</small>
              </div>
              <button type="button" className="sai-x" onClick={() => setOpen(false)} aria-label="Close Shelf AI">
                <X size={16} aria-hidden />
              </button>
            </div>
            <div className="sai-msgs" ref={log} aria-live="polite">
              {msgs.map((m, i) => (
                <motion.div key={i} className={cn('sai-msg', m.from)} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
                  {m.from === 'ai' ? <TypeText as="span" text={m.text} speed={70} /> : m.text}
                  {m.link && (
                    <Link className="sai-msg-link" to={m.link.to}>
                      {m.link.label} <ArrowRight size={14} aria-hidden />
                    </Link>
                  )}
                </motion.div>
              ))}
              {busy && (
                <div className="sai-msg ai">
                  <span className="ai-dots" aria-hidden="true"><i /><i /><i /></span>
                  <span className="sr-only">Shelf AI is thinking</span>
                </div>
              )}
            </div>
            {greeting && (
              <ul className="sai-quick">
                {CHIPS.map((c) => (
                  <li key={c}>
                    <button type="button" onClick={() => void ask(c)}>{c}</button>
                  </li>
                ))}
              </ul>
            )}
            <form
              className="sai-in"
              onSubmit={(e) => {
                e.preventDefault()
                void ask(text)
              }}
            >
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Brand, product, budget, area…" aria-label="Message Shelf AI" />
              <button type="submit" aria-label="Send" disabled={!text.trim() || busy}>
                <ArrowRight size={16} aria-hidden />
              </button>
            </form>
            <p className="sai-powered">Powered by Shelf AI</p>
          </motion.div>
        )}
      </AnimatePresence>
      <button type="button" className={cn('sai-fab', open && 'is-open')} onClick={() => setOpen((o) => !o)} aria-label={open ? 'Close Shelf AI' : 'Open Shelf AI'} aria-expanded={open}>
        {open ? <X size={22} aria-hidden /> : <MessageCircle size={22} aria-hidden />}
      </button>
    </div>
  )
}
