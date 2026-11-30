import { useEffect, useLayoutEffect, useState } from 'react'
import { motion } from 'motion/react'
import { ArrowLeft, ArrowRight, X } from 'lucide-react'
import { speak, stopSpeaking } from './voice'
import { useStore } from '../lib/store'
import { isEnglish, translateOne } from '../lib/i18n'

type Step = { at?: string; title: string; body: string }

const link = (to: string) => `.ws-link[href="${to}"]`

export const STEPS: Record<'supplier' | 'retailer', Step[]> = {
  supplier: [
    { title: 'Your brand dashboard', body: 'This is where you run every shelf trial. A quick look at each part, then it is yours.' },
    { at: link('/app/supplier/overview'), title: 'Overview', body: 'Active trials, packs sold and anything that needs you today, like a shelf photo to review.' },
    { at: link('/app/supplier/trials'), title: 'Trials', body: 'Every booking from request to finish: dates, stock on the shelf, the daily photos and sales.' },
    { at: link('/app/supplier/products'), title: 'Products', body: 'Your catalogue. The product you just told me about is here. Pack width decides how many fit on a shelf.' },
    { at: link('/app/supplier/performance'), title: 'Performance', body: 'Sell-through by store and neighbourhood, so you know where to renew and where to stop.' },
    { at: link('/app/supplier/payments'), title: 'Payments', body: 'Fees paid, receipts and credits for any day a store missed its photo.' },
    { at: link('/app/supplier/queries'), title: 'Queries', body: 'Raise a question about a day or a photo; the store and our team answer here.' },
    { at: link('/shelves'), title: 'Find shelves', body: 'Browse open shelves in Bengaluru kiranas and book your first trial. Start here.' },
  ],
  retailer: [
    { title: 'Your store dashboard', body: 'This is where you look after the shelves you list. A quick look at each part, then it is yours.' },
    { at: link('/app/retailer/today'), title: 'Today', body: "Today's photos to upload, trials ending and questions from brands. Check it once a day." },
    { at: link('/app/retailer/shelves'), title: 'My shelves', body: 'The shelf you just described is listed here. Edit its fee, dates or photo any time.' },
    { at: link('/app/retailer/requests'), title: 'Requests', body: 'Brands asking to book your shelf. Accept the ones that suit your customers.' },
    { at: link('/app/retailer/stock'), title: 'Stock and sales', body: 'Record packs received and sold. A sentence like “sold 5 today” is enough.' },
    { at: link('/app/retailer/photos'), title: 'Photo log', body: 'One photo of the shelf each evening by 8 pm. A missed day is credited back to the brand.' },
    { at: link('/app/retailer/returns'), title: 'Returns', body: 'At the end of a trial, hand back or settle unsold packs here.' },
    { at: link('/app/retailer/earnings'), title: 'Earnings', body: 'Your share of every fee plus the margin on packs sold, and when it is paid out.' },
  ],
}

type Box = { x: number; y: number; w: number; h: number }

export function Tour({ role, voice, onDone }: { role: 'supplier' | 'retailer'; voice: boolean; onDone: () => void }) {
  const steps = STEPS[role]
  const [i, setI] = useState(0)
  const [box, setBox] = useState<Box | null>(null)
  const s = steps[i]
  const lastStep = i === steps.length - 1

  // find the highlighted control; hidden (e.g. the phone menu is closed) means a centred card instead
  useLayoutEffect(() => {
    const measure = () => {
      const el = s.at ? document.querySelector<HTMLElement>(s.at) : null
      const r = el?.getBoundingClientRect()
      setBox(r && r.width > 0 && r.height > 0 ? { x: r.left - 6, y: r.top - 6, w: r.width + 12, h: r.height + 12 } : null)
    }
    measure()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [s.at])

  // the card's text is translated on the page; the spoken line is translated here, in the account's language
  const lang = useStore().lang
  useEffect(() => {
    if (!voice) return
    let off = false
    const line = `${s.title}. ${s.body}`
    void (async () => {
      const said = isEnglish(lang) ? line : await translateOne(line, lang!)
      if (!off) void speak(said, undefined, lang?.code.startsWith('x-') ? 'en-IN' : (lang?.code ?? 'en-IN'))
    })()
    return () => {
      off = true
      stopSpeaking()
    }
  }, [i, voice, s.title, s.body, lang])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDone()
      if (e.key === 'ArrowRight') setI((n) => Math.min(steps.length - 1, n + 1))
      if (e.key === 'ArrowLeft') setI((n) => Math.max(0, n - 1))
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onDone, steps.length])

  // the card sits to the right of the sidebar item, clamped to the window
  const cardW = 340
  const pos = box
    ? { left: Math.min(window.innerWidth - cardW - 16, box.x + box.w + 16), top: Math.max(16, Math.min(window.innerHeight - 240, box.y - 8)) }
    : { left: Math.max(16, (window.innerWidth - cardW) / 2), top: Math.max(16, window.innerHeight / 2 - 120) }

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-h">
      {box ? (
        <motion.div className="tour-hole" initial={false} animate={{ left: box.x, top: box.y, width: box.w, height: box.h }} transition={{ type: 'spring', stiffness: 380, damping: 34 }} />
      ) : (
        <div className="tour-shade" />
      )}
      <motion.div key={i} className="tour-card" style={{ width: cardW }} initial={{ opacity: 0, x: box ? -8 : 0, y: box ? 0 : 8, left: pos.left, top: pos.top }} animate={{ opacity: 1, x: 0, y: 0, left: pos.left, top: pos.top }} transition={{ duration: 0.22, ease: 'easeOut' }}>
        <div className="tour-top">
          <span className="tour-step">
            Step {i + 1} of {steps.length}
          </span>
          <button type="button" className="tour-x" onClick={onDone} aria-label="End tour">
            <X size={16} aria-hidden />
          </button>
        </div>
        <h2 id="tour-h">{s.title}</h2>
        <p>{s.body}</p>
        <div className="tour-dots" aria-hidden="true">
          {steps.map((_, k) => (
            <i key={k} className={k === i ? 'on' : k < i ? 'past' : ''} />
          ))}
        </div>
        <div className="tour-btns">
          {i > 0 ? (
            <button type="button" className="btn quiet" onClick={() => setI(i - 1)}>
              <ArrowLeft size={16} aria-hidden /> Back
            </button>
          ) : (
            <button type="button" className="btn ghost" onClick={onDone}>
              Skip tour
            </button>
          )}
          <button type="button" className="btn accent" onClick={() => (lastStep ? onDone() : setI(i + 1))} autoFocus>
            {lastStep ? 'Start using Shelf Theory' : 'Next'} {!lastStep && <ArrowRight size={16} aria-hidden />}
          </button>
        </div>
      </motion.div>
    </div>
  )
}
