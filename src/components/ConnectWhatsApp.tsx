import { useEffect, useState } from 'react'
import { Modal } from './ui'
import { authHeader } from '../lib/supabase'
import type { Account } from '../lib/auth'

type State = { kind: 'loading' } | { kind: 'code'; code: string; number: string } | { kind: 'error'; text: string }

/** Gets a one-time code from the server; sending it to the Shelf Theory WhatsApp number links that phone to this store or brand. */
export function ConnectWhatsApp({ user, onClose }: { user: Account; onClose: () => void }) {
  const [s, setS] = useState<State>({ kind: 'loading' })
  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const r = await fetch('/api/whatsapp?action=link', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
          body: JSON.stringify({ role: user.role, supplierId: user.supplierId, storeId: user.storeId }),
        })
        const b = await r.json().catch(() => ({}))
        if (!alive) return
        if (r.ok) setS({ kind: 'code', code: b.code, number: b.number ?? '' })
        else setS({ kind: 'error', text: r.status === 401 ? 'Sign in with Google to connect WhatsApp. Demo workspaces cannot link a phone.' : 'WhatsApp is not connected on this site yet. Try again once it is set up.' })
      } catch {
        if (alive) setS({ kind: 'error', text: 'Could not reach the server. Check your connection and try again.' })
      }
    })()
    return () => {
      alive = false
    }
  }, [user])
  const wa = s.kind === 'code' && s.number ? `https://wa.me/${s.number.replace(/\D/g, '')}?text=${encodeURIComponent(s.code)}` : ''
  return (
    <Modal title="Connect WhatsApp" onClose={onClose}>
      {s.kind === 'loading' && <p className="muted">Getting your code…</p>}
      {s.kind === 'error' && <p role="alert">{s.text}</p>}
      {s.kind === 'code' && (
        <div className="stack" style={{ gap: 14 }}>
          <p>
            Send this code to the Shelf Theory number on WhatsApp{s.number ? ` (${s.number})` : ''}. It works once, for 15 minutes.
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
