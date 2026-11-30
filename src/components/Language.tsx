// The account's language: the picker (account menu, and Arjun's first question) and the root that keeps the page in it.
import { useEffect, useState, type FormEvent } from 'react'
import { Check } from 'lucide-react'
import { Modal } from './ui'
import { useStore } from '../lib/store'
import { ENGLISH, LANGS, isEnglish, isRtl, langFromName, onTranslating, startTranslator, type Lang } from '../lib/i18n'
import { authHeader } from '../lib/supabase'
import { cn } from '../lib/utils'

/** Translates the whole page into the signed-in account's language, and keeps doing so as it changes. */
export function LanguageRoot() {
  const { lang } = useStore()
  const code = lang?.code
  useEffect(() => {
    if (!lang || isEnglish(lang)) return
    // right-to-left languages read from the right, as they do everywhere else on the web
    if (isRtl(lang)) document.documentElement.dir = 'rtl'
    const stop = startTranslator(lang)
    return () => {
      stop()
      document.documentElement.dir = 'ltr'
    }
    // restart only when the language itself changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code])
  // a small note while a page is being translated the first time, so nobody thinks the switch failed
  const [working, setWorking] = useState(0)
  useEffect(() => onTranslating(setWorking), [])
  if (!working || !lang || isEnglish(lang)) return null
  return (
    <div className="lang-busy" role="status" translate="no">
      <span className="ai-dots" aria-hidden="true"><i /><i /><i /></span> {lang.native ?? lang.name}…
    </div>
  )
}

/** Saves the language on the account, and tells the WhatsApp bot so its replies switch too. */
export function useSetLang() {
  const { user, setLang, toast } = useStore()
  return (l: Lang) => {
    setLang(l)
    toast(isEnglish(l) ? 'Language: English.' : `Language: ${l.native ?? l.name}.`)
    if (user && (user.role === 'supplier' || user.role === 'retailer'))
      void (async () => {
        try {
          await fetch('/api/whatsapp?action=lang', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
            body: JSON.stringify({ role: user.role, supplierId: user.supplierId, storeId: user.storeId, lang: l }),
          })
        } catch {}
      })()
  }
}

/** Common languages to tap, plus a box to type any other. */
export function LanguagePicker({ value, onPick, autoFocus = false }: { value?: Lang; onPick: (l: Lang) => void; autoFocus?: boolean }) {
  const [typed, setTyped] = useState('')
  const [err, setErr] = useState('')
  const cur = value ?? ENGLISH
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const l = langFromName(typed)
    if (!l) return setErr('Type the name of a language, e.g. Marathi.')
    setErr('')
    onPick(l)
  }
  return (
    <div className="lang-pick" translate="no">
      <ul className="lang-grid" aria-label="Languages">
        {LANGS.map((l) => (
          <li key={l.code}>
            <button type="button" className={cn('lang-opt', cur.code === l.code && 'on')} onClick={() => onPick(l)} aria-pressed={cur.code === l.code} lang={l.code}>
              <b>{l.native}</b>
              <span>{l.name}</span>
              {cur.code === l.code && <Check size={14} aria-hidden />}
            </button>
          </li>
        ))}
      </ul>
      <form className="lang-type" onSubmit={submit}>
        <label htmlFor="lang-any">Any other language</label>
        <div>
          <input id="lang-any" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Type it, e.g. Tulu, Konkani, French" autoFocus={autoFocus} />
          <button type="submit" className="btn" disabled={!typed.trim()}>Use</button>
        </div>
        {err && <p className="hint" role="alert">{err}</p>}
        {!LANGS.some((l) => l.code === cur.code) && (
          <p className="hint">
            Now: <b>{cur.name}</b>
          </p>
        )}
      </form>
    </div>
  )
}

export function LanguageDialog({ onClose }: { onClose: () => void }) {
  const { lang } = useStore()
  const set = useSetLang()
  return (
    <Modal title="Language" onClose={onClose}>
      <p className="muted" style={{ marginBottom: 12 }}>
        The workspace, Shelf AI, Arjun and your WhatsApp messages switch to this language. Change it any time.
      </p>
      <LanguagePicker
        value={lang}
        onPick={(l) => {
          set(l)
          onClose()
        }}
      />
    </Modal>
  )
}
