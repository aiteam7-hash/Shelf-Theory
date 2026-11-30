import { useEffect, useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { Modal } from './ui'
import { authHeader } from '../lib/supabase'
import { useStore } from '../lib/store'
import type { Account } from '../lib/auth'

type State =
  | { kind: 'loading' }
  | { kind: 'linked'; phone: string; number: string }
  | { kind: 'code'; code: string; number: string }
  | { kind: 'error'; text: string }

const pretty = (d: string) => (d.startsWith('91') && d.length === 12 ? `+91 ${d.slice(2, 7)} ${d.slice(7)}` : `+${d}`)

/** Links this brand or store to a WhatsApp number once. Once linked it stays linked, so the code is only asked the first time. */
export function ConnectWhatsApp({ user, onClose }: { user: Account; onClose: () => void }) {
  const [s, setS] = useState<State>({ kind: 'loading' })
  const { db } = useStore()
  const name = user.supplierId ? db.suppliers.find((x) => x.id === user.supplierId)?.name : db.stores.find((x) => x.id === user.storeId)?.name
  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        // ?action=link answers "already linked" instead of making a new code when this account has a number
        const r = await fetch('/api/whatsapp?action=link', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
          body: JSON.stringify({ role: user.role, supplierId: user.supplierId, storeId: user.storeId, name, lang: user.lang ?? null }),
        })
        const b = await r.json().catch(() => ({}))
        if (!alive) return
        if (r.ok && b.linked) setS({ kind: 'linked', phone: b.phone ?? '', number: b.number ?? '' })
        else if (r.ok) setS({ kind: 'code', code: b.code, number: b.number ?? '' })
        else setS({ kind: 'error', text: r.status === 401 ? 'Sign in with Google to connect WhatsApp. Demo workspaces cannot link a phone.' : 'WhatsApp is not connected on this site yet. Try again once it is set up.' })
      } catch {
        if (alive) setS({ kind: 'error', text: 'Could not reach the server. Check your connection and try again.' })
      }
    })()
    return () => {
      alive = false
    }
  }, [user])
  const wa = (s.kind === 'code' || s.kind === 'linked') && s.number ? `https://wa.me/${s.number.replace(/\D/g, '')}${s.kind === 'code' ? `?text=${encodeURIComponent(`Hi Shelf Theory! Connect my ${user.role === 'retailer' ? 'store' : 'brand'} account: ${s.code}`)}` : ''}` : ''
  return (
    <Modal title="Connect WhatsApp" onClose={onClose}>
      {s.kind === 'loading' && <p className="muted">Checking your WhatsApp…</p>}
      {s.kind === 'error' && <p role="alert">{s.text}</p>}
      {s.kind === 'linked' && (
        <div className="stack" style={{ gap: 14 }}>
          <p style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 600 }}>
            <CheckCircle2 size={20} aria-hidden style={{ color: 'var(--good, #2F7D3A)' }} /> Connected permanently{s.phone ? ` to ${pretty(s.phone)}` : ''}
          </p>
          <p className="hint">{user.role === 'retailer' ? 'Send shelf photos and sales there; requests, reminders and returns arrive there too.' : 'Requests, trial updates and return requests arrive there.'} No code is needed again.</p>
          {wa && (
            <a className="btn quiet" href={wa} target="_blank" rel="noreferrer">
              Open the Shelf Theory chat
            </a>
          )}
        </div>
      )}
      {s.kind === 'code' && (
        <div className="stack" style={{ gap: 14 }}>
          <p>
            Send this code to the Shelf Theory number on WhatsApp{s.number ? ` (${pretty(s.number.replace(/\D/g, ''))})` : ''}. You only do this once; after that the number stays connected. The code works for 24 hours.
          </p>
          <p style={{ font: '500 36px/1 var(--mono)', letterSpacing: '0.12em' }} aria-label={`Code ${s.code.split('').join(' ')}`}>
            {s.code}
          </p>
          {wa && (
            <a className="btn accent" href={wa} target="_blank" rel="noreferrer">
              Open WhatsApp with the code
            </a>
          )}
          <p className="hint">{user.role === 'retailer' ? 'After that, send shelf photos and sales by WhatsApp.' : 'After that, alerts about your trials arrive on WhatsApp.'}</p>
        </div>
      )}
    </Modal>
  )
}
