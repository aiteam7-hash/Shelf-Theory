import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { DB, Result, Role } from './types'
import { SCHEMA, buildSeed } from './seed'
import { addDays, diffDays, today } from './format'
import { type Account, type GoogleIdentity, type SignupInput, createBusiness, findAccount, loadAccounts, newAccount, saveAccounts } from './auth'
import { authHeader, supabaseSignOut } from './supabase'
import { normalise } from './normalise'
import { markOnboarding } from '../onboard/flag'

interface Session {
  role: Role
  supplierId: string
  storeId: string
  userId?: string
}
/** `needsProfile`: Google said who you are, but there is no account yet and no sign-up answers to create one from. */
type GoogleResult = { ok: true; account: Account; created: boolean } | { ok: false; needsProfile: true }
const SESSION_KEY = 'shelftheory.session'
const DB_KEY = 'shelftheory.db'
const DEFAULT_SESSION: Session = { role: 'supplier', supplierId: 'sup-crumbly', storeId: 'st2' }

interface Toast {
  id: number
  text: string
  tone: 'ok' | 'error'
}
interface Ctx {
  db: DB
  ready: boolean
  session: Session
  setSession: (s: Partial<Session>) => void
  run: <T>(fn: (db: DB) => Result<T>, successMsg?: string) => Result<T>
  toasts: Toast[]
  toast: (text: string, tone?: 'ok' | 'error') => void
  resetDemo: () => void
  saving: boolean
  user: Account | null
  accounts: Account[]
  signInAs: (account: Account) => void
  setLang: (lang: NonNullable<Account['lang']>) => void
  /** the language the whole site is shown in: the account's, else the visitor's choice; English when unset */
  lang: Account['lang']
  /** `admin`: Supabase's profiles row says admin, which outranks the brand or store this browser remembers. */
  signInGoogle: (g: GoogleIdentity, profile: SignupInput | null, admin?: boolean) => GoogleResult
  signOut: () => void
}
const StoreCtx = createContext<Ctx>(null as any)
export const useStore = () => useContext(StoreCtx)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<DB>(() => buildSeed())
  const ref = useRef<DB>(db)
  const [ready, setReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [session, setSess] = useState<Session>(() => {
    try {
      return { ...DEFAULT_SESSION, ...JSON.parse(localStorage.getItem(SESSION_KEY) || '{}') }
    } catch {
      return DEFAULT_SESSION
    }
  })
  const dirty = useRef(false)

  useEffect(() => {
    let alive = true
    ;(async () => {
      let loaded: DB | null = null
      try {
        const r = await fetch('/api/state')
        if (r.ok) loaded = normalise(await r.json())
      } catch {}
      if (!loaded) {
        try {
          loaded = normalise(JSON.parse(localStorage.getItem(DB_KEY) || 'null'))
        } catch {}
      }
      if (!alive) return
      const next = loaded ?? buildSeed()
      ref.current = next
      setDb(next)
      dirty.current = true
      setReady(true)
    })()
    return () => {
      alive = false
    }
  }, [])

  // persist (server file first, localStorage as fallback)
  useEffect(() => {
    if (!ready || !dirty.current) return
    const t = setTimeout(async () => {
      setSaving(true)
      const body = JSON.stringify(db)
      try {
        const r = await fetch('/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json', ...(await authHeader()) }, body })
        if (!r.ok) throw new Error('save failed')
      } catch {
        try {
          localStorage.setItem(DB_KEY, body)
        } catch {}
      }
      setSaving(false)
    }, 250)
    return () => clearTimeout(t)
  }, [db, ready])

  const toast = useCallback((text: string, tone: 'ok' | 'error' = 'ok') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, text, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200)
  }, [])

  const run = useCallback(
    <T,>(fn: (db: DB) => Result<T>, successMsg?: string): Result<T> => {
      const draft = structuredClone(ref.current)
      const r = fn(draft)
      if (!r.ok) {
        toast(r.error || 'Something went wrong.', 'error')
        return r
      }
      ref.current = draft
      dirty.current = true
      setDb(draft)
      if (successMsg) toast(successMsg)
      else if (r.error) toast(r.error)
      return r
    },
    [toast],
  )

  const setSession = useCallback((s: Partial<Session>) => {
    setSess((prev) => {
      const next = { ...prev, ...s }
      try {
        localStorage.setItem(SESSION_KEY, JSON.stringify(next))
      } catch {}
      return next
    })
  }, [])

  const resetDemo = useCallback(() => {
    const fresh = buildSeed()
    ref.current = fresh
    dirty.current = true
    setDb(fresh)
    toast('Demo data reset to the starting state.')
  }, [toast])

  const [accounts, setAccounts] = useState<Account[]>(loadAccounts)
  const found = accounts.find((a) => a.id === session.userId)
  // demo accounts are rebuilt from code on every load, so a language chosen on one is read back from its own key
  const account = useMemo(() => {
    if (!found || found.lang) return found
    try {
      const l = JSON.parse(localStorage.getItem(`shelftheory.lang.${found.id}`) || 'null')
      return l ? { ...found, lang: l } : found
    } catch {
      return found
    }
  }, [found])
  // an account whose brand or store disappeared (e.g. after Reset demo) counts as signed out
  const user = account && (account.role === 'admin' || db.suppliers.some((s) => s.id === account.supplierId) || db.stores.some((s) => s.id === account.storeId)) ? account : null

  const signInAs = useCallback(
    (a: Account) => setSession({ userId: a.id, role: a.role, ...(a.supplierId && { supplierId: a.supplierId }), ...(a.storeId && { storeId: a.storeId }) }),
    [setSession],
  )
  const signInGoogle = useCallback(
    (g: GoogleIdentity, profile: SignupInput | null, admin = false): GoogleResult => {
      const known = findAccount(accounts, g.email)
      if (admin && known?.role !== 'admin') {
        const a: Account = { ...(known ?? newAccount({ role: 'supplier', business: '', neighbourhood: '', phone: '' }, g, '')), role: 'admin', supplierId: undefined, storeId: undefined }
        const next = [...accounts.filter((x) => x.id !== a.id), a]
        setAccounts(next)
        saveAccounts(next)
        signInAs(a)
        return { ok: true, account: a, created: !known }
      }
      if (known) {
        signInAs(known)
        return { ok: true, account: known, created: false }
      }
      if (!profile) return { ok: false, needsProfile: true }
      const r = run((d) => ({ ok: true, data: createBusiness(d, profile, g.name) }))
      const a = newAccount(profile, g, r.data!)
      const next = [...accounts, a]
      setAccounts(next)
      saveAccounts(next)
      markOnboarding(a.id)
      signInAs(a)
      return { ok: true, account: a, created: true }
    },
    [accounts, run, signInAs],
  )
  // a visitor who is not signed in can pick a language too; it is kept in this browser
  const [visitorLang, setVisitorLang] = useState<Account['lang']>(() => {
    try {
      return JSON.parse(localStorage.getItem('shelftheory.lang.visitor') || 'null') ?? undefined
    } catch {
      return undefined
    }
  })
  const setLang = useCallback(
    (lang: NonNullable<Account['lang']>) => {
      try {
        localStorage.setItem('shelftheory.lang.visitor', JSON.stringify(lang))
      } catch {}
      setVisitorLang(lang)
      if (!account) return
      const next = accounts.map((a) => (a.id === account.id ? { ...a, lang } : a))
      setAccounts(next)
      // demo accounts are rebuilt from code on load, so their choice is kept separately
      saveAccounts(next)
      try {
        localStorage.setItem(`shelftheory.lang.${account.id}`, JSON.stringify(lang))
      } catch {}
    },
    [account, accounts],
  )
  const signOut = useCallback(() => {
    setSession({ userId: undefined })
    void supabaseSignOut()
  }, [setSession])

  const value = useMemo(
    () => ({ db, ready, session, setSession, run, toasts, toast, resetDemo, saving, user, accounts, signInAs, signInGoogle, signOut, setLang, lang: user?.lang ?? visitorLang }),
    [db, ready, session, setSession, run, toasts, toast, resetDemo, saving, user, accounts, signInAs, signInGoogle, signOut, setLang, visitorLang],
  )
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>
}
