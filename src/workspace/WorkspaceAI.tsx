// Shelf AI inside a workspace (brand and store): answers from the account's own trials, photos, stock and returns, and
// for "how do I…" questions circles the place to click (src/lib/ai/guide.ts). Shown as a panel on the home page and as
// the chat bubble on every workspace page.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ArrowRight, MessageCircle, X } from 'lucide-react'
import { useStore } from '../lib/store'
import { isEnglish, translateOne } from '../lib/i18n'
import { write } from '../lib/ai'
import { spotlight, workspaceGuide } from '../lib/ai/guide'
import { quickAnswer, SUGGEST, workspaceFacts, type WsRole } from '../lib/ai/workspace'
import { answer, intentOf } from './AskData'
import { AiOrb } from '../components/ShelfAI'
import { TypeText } from '../components/AiUi'
import { cn } from '../lib/utils'
import '../components/shelfai.css'
import './askdata.css'

type Bars = { bars: { label: string; value: number; display: string }[]; win: number }
type Msg = { from: 'ai' | 'you'; text: string; chart?: Bars }

const HELLO: Record<WsRole, string> = {
  supplier: 'Hi, I’m Shelf AI. Ask about your trials, sales, shelf photos and returns, or ask where something is and I’ll circle it.',
  retailer: 'Hi, I’m Shelf AI. Ask about today’s photo, sales, returns and requests, or ask where something is and I’ll circle it.',
}

function useShelfAI(role: WsRole, id: string, onGuide?: () => void) {
  const { db, lang } = useStore()
  const reduce = useReducedMotion()
  const [msgs, setMsgs] = useState<Msg[]>([{ from: 'ai', text: HELLO[role] }])
  const [busy, setBusy] = useState(false)
  const say = (m: Msg) => setMsgs((l) => [...l, m])
  const ask = async (q: string) => {
    q = q.trim()
    if (!q || busy) return
    say({ from: 'you', text: q })
    const asked = q
    // a question in any language is read in English first, so the guides and data answers understand it
    if (!isEnglish(lang)) {
      setBusy(true)
      q = await translateOne(q, { code: 'to-en', name: 'English' }).finally(() => setBusy(false))
    }
    const guide = workspaceGuide(q, role)
    if (guide) {
      onGuide?.()
      // let the chat close first so the circled item is not under it
      setTimeout(() => spotlight([guide.target]), reduce ? 0 : 180)
      return say({ from: 'ai', text: guide.say })
    }
    if (role === 'supplier') {
      const intent = intentOf(q)
      const a = intent && answer(db, id, intent)
      if (a) return say({ from: 'ai', text: a.fallback, chart: { bars: a.bars, win: a.win } })
    }
    const quick = quickAnswer(db, role, id, q)
    if (quick) return say({ from: 'ai', text: quick })
    setBusy(true)
    try {
      const out = await write('chat', `${workspaceFacts(db, role, id)}\nAnswer language: ${lang?.name ?? 'English'}.\nQuestion: ${asked}${asked !== q ? ` (in English: ${q})` : ''}`, `I can answer questions about your trials, shelf photos, penalty days, stock, returns and requests, and show you where things are. Try: ${SUGGEST[role].join(' · ')}`)
      say({ from: 'ai', text: out.data })
    } finally {
      setBusy(false)
    }
  }
  return { msgs, busy, ask }
}

function Chart({ c }: { c: Bars }) {
  const max = Math.max(1e-9, ...c.bars.map((b) => b.value))
  return (
    <ul className="askd-bars">
      {c.bars.map((b, i) => (
        <li key={b.label + i} className={cn(i === c.win && 'win')}>
          <span className="askd-l">{b.label}</span>
          <span className="askd-t">
            <i style={{ transform: `scaleX(${b.value / max})` }} />
          </span>
          <span className="askd-v">{b.display}</span>
        </li>
      ))}
    </ul>
  )
}

function Chat({ role, id, onGuide, compact = false }: { role: WsRole; id: string; onGuide?: () => void; compact?: boolean }) {
  const reduce = useReducedMotion()
  const { msgs, busy, ask } = useShelfAI(role, id, onGuide)
  const [text, setText] = useState('')
  const log = useRef<HTMLDivElement>(null)
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: reduce ? 'auto' : 'smooth' })
  }, [msgs, busy, reduce])
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void ask(text)
    setText('')
  }
  return (
    <>
      <div className={cn('sai-msgs', compact && 'is-compact')} ref={log} aria-live="polite">
        {msgs.map((m, i) => (
          <motion.div key={i} className={cn('sai-msg', m.from)} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
            {m.from === 'ai' && i > 0 ? <TypeText as="span" text={m.text} speed={70} /> : m.text}
            {m.chart && <Chart c={m.chart} />}
          </motion.div>
        ))}
        {busy && (
          <div className="sai-msg ai">
            <span className="ai-dots" aria-hidden="true"><i /><i /><i /></span>
            <span className="sr-only">Shelf AI is thinking</span>
          </div>
        )}
      </div>
      {msgs.length === 1 && (
        <ul className="sai-quick">
          {SUGGEST[role].map((c) => (
            <li key={c}>
              <button type="button" onClick={() => void ask(c)}>{c}</button>
            </li>
          ))}
        </ul>
      )}
      <form className="sai-in" onSubmit={submit}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={role === 'supplier' ? 'Ask about your trials, or where something is…' : 'Ask about today, sales, returns…'} aria-label="Message Shelf AI" />
        <button type="submit" aria-label="Send" disabled={!text.trim() || busy}>
          <ArrowRight size={16} aria-hidden />
        </button>
      </form>
    </>
  )
}

/** The panel on the workspace home page (in place of the old "Ask your data"). */
export function WorkspaceAIPanel({ role, id }: { role: WsRole; id: string }) {
  return (
    <section className="section panel ws-ai" aria-labelledby="wsai-h">
      <div className="ws-ai-h">
        <AiOrb label="Shelf AI" />
        <div>
          <h2 id="wsai-h">Shelf AI</h2>
          <small className="muted">Answers from your own trials, photos and stock</small>
        </div>
      </div>
      <Chat role={role} id={id} compact />
    </section>
  )
}

/** The chat bubble on every workspace page. */
export function WorkspaceAIBubble({ role, id }: { role: WsRole; id: string }) {
  const reduce = useReducedMotion()
  const [open, setOpen] = useState(false)
  return (
    <div className="sai-bubble ws-ai-bubble">
      <AnimatePresence>
        {open && (
          <motion.div className="sai-panel" role="dialog" aria-label="Shelf AI" initial={reduce ? false : { opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: 0.97 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }} style={{ transformOrigin: '100% 100%' }}>
            <div className="sai-panel-h">
              <AiOrb label="Shelf AI" />
              <div>
                <b>Shelf AI</b>
                <small>Your trials, photos and stock</small>
              </div>
              <button type="button" className="sai-x" onClick={() => setOpen(false)} aria-label="Close Shelf AI">
                <X size={16} aria-hidden />
              </button>
            </div>
            <Chat role={role} id={id} onGuide={() => setOpen(false)} />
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
