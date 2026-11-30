// The trigger that starts the WhatsApp assistant for a new brand or store: WhatsApp never lets a site send a message
// from someone's phone, but a wa.me link opens their WhatsApp with the message already typed. One tap on Send links the
// number for good (the code is in the text) and opens Meta's 24-hour window, so the bot's welcome arrives at once,
// with no template needed. The banner stays until the number is linked.
import { useEffect, useState } from 'react'
import { CheckCircle2, MessageCircle, X } from 'lucide-react'
import { useStore } from '../lib/store'
import { authHeader, supabaseReady } from '../lib/supabase'
import './whatsappkickoff.css'

type State = { kind: 'hidden' } | { kind: 'ask'; href: string } | { kind: 'waiting'; href: string } | { kind: 'done' }
const LATER = 'shelftheory.wa.later'

export function WhatsAppKickoff() {
  const { user, db, lang } = useStore()
  const [s, setS] = useState<State>({ kind: 'hidden' })
  const who = user && (user.role === 'supplier' || user.role === 'retailer') ? user : null
  const name = who?.supplierId ? db.suppliers.find((x) => x.id === who.supplierId)?.name : who?.storeId ? db.stores.find((x) => x.id === who.storeId)?.name : undefined
  const body = who && JSON.stringify({ role: who.role, supplierId: who.supplierId, storeId: who.storeId, name, lang: lang ?? null })

  useEffect(() => {
    if (!who || who.demo || !supabaseReady) return
    try {
      if (sessionStorage.getItem(LATER) === who.id) return
    } catch {}
    let alive = true
    ;(async () => {
      try {
        const headers = { 'Content-Type': 'application/json', ...(await authHeader()) }
        // ?action=link says "linked" for a connected account, else hands out a code for the pre-typed message
        const r = await fetch('/api/whatsapp?action=link', { method: 'POST', headers, body })
        const b = await r.json().catch(() => ({}))
        if (!alive || !r.ok || b.linked || !b.code || !b.number) return
        const text = `Hi Shelf Theory! Connect my ${who.role === 'retailer' ? 'store' : 'brand'} account: ${b.code}`
        setS({ kind: 'ask', href: `https://wa.me/${String(b.number).replace(/\D/g, '')}?text=${encodeURIComponent(text)}` })
      } catch {}
    })()
    return () => {
      alive = false
    }
    // once per account
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [who?.id])

  // after the tap, watch for the link to land (the person still has to press Send in WhatsApp)
  useEffect(() => {
    if (s.kind !== 'waiting' || !who) return
    let n = 0
    const t = window.setInterval(async () => {
      if (++n > 45) return window.clearInterval(t)
      try {
        const r = await fetch('/api/whatsapp?action=status', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(await authHeader()) }, body })
        const b = await r.json().catch(() => ({}))
        if (b.linked) {
          window.clearInterval(t)
          setS({ kind: 'done' })
          window.setTimeout(() => setS({ kind: 'hidden' }), 6000)
        }
      } catch {}
    }, 4000)
    return () => window.clearInterval(t)
  }, [s.kind, who, body])

  if (s.kind === 'hidden' || !who) return null
  const later = () => {
    try {
      sessionStorage.setItem(LATER, who.id)
    } catch {}
    setS({ kind: 'hidden' })
  }
  return (
    <div className="wa-kick" role="region" aria-label="Connect WhatsApp">
      {s.kind === 'done' ? (
        <p className="wa-kick__done">
          <CheckCircle2 size={18} aria-hidden /> WhatsApp connected. The welcome message is on your phone.
        </p>
      ) : (
        <>
          <MessageCircle size={20} aria-hidden className="wa-kick__icon" />
          <div className="wa-kick__text">
            <b>Last step: say hi to Shelf Theory on WhatsApp</b>
            <span>{s.kind === 'waiting' ? 'Press Send in WhatsApp. This banner closes once your number is connected.' : 'One tap opens WhatsApp with the message ready. Press Send, and your assistant’s welcome arrives right away.'}</span>
          </div>
          <a className="btn accent" href={s.href} target="_blank" rel="noreferrer" onClick={() => setS({ kind: 'waiting', href: s.href })}>
            Open WhatsApp
          </a>
          <button type="button" className="wa-kick__x" onClick={later} aria-label="Later">
            <X size={16} aria-hidden />
          </button>
        </>
      )}
    </div>
  )
}
