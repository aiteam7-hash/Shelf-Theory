import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Languages, LayoutDashboard, LogOut, MessageCircle, Mic, RotateCcw } from 'lucide-react'
import { replayOnboarding } from '../onboard/flag'
import { useStore } from '../lib/store'
import { cn } from '../lib/utils'
import { HOME } from '../lib/auth'
import { ConnectWhatsApp } from './ConnectWhatsApp'
import { LanguageDialog } from './Language'

const ROLE: Record<string, string> = { supplier: 'Brand', retailer: 'Store owner', admin: 'Shelf Theory admin' }
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('')

export function AccountMenu({ up = false, className, showName = false }: { up?: boolean; className?: string; showName?: boolean }) {
  const { user, signOut, resetDemo, db } = useStore()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const [wa, setWa] = useState(false)
  const [lang, setLang] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])
  if (!user) return null
  const business = user.supplierId ? db.suppliers.find((s) => s.id === user.supplierId)?.name : user.storeId ? db.stores.find((s) => s.id === user.storeId)?.name : 'Shelf Theory'
  const home = HOME[user.role]
  return (
    <div ref={box} className={cn('acct', className)}>
      <button type="button" className="acct-btn" data-guide-holds="whatsapp arjun language" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} aria-label={`Account: ${user.name}`}>
        <span className="avatar" aria-hidden>
          {initials(business ?? user.name)}
        </span>
        {showName && <span className="acct-name">{user.name}</span>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            className={cn('acct-menu', up && 'up')}
            initial={{ opacity: 0, y: up ? 4 : -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
            <div className="acct-id">
              <b>{business}</b>
              <span>{user.email}</span>
              <span className="acct-role">{ROLE[user.role]}</span>
            </div>
            <Link role="menuitem" to={home} onClick={() => setOpen(false)}>
              <LayoutDashboard size={16} /> Workspace
            </Link>
            {(user.role === 'supplier' || user.role === 'retailer') && (
              <button
                role="menuitem"
                type="button"
                data-guide="arjun"
                data-guide-tip="Set up here"
                onClick={() => {
                  setOpen(false)
                  // the guide lives in the workspace shell: open the workspace first if we are elsewhere
                  if (!location.pathname.startsWith('/app/')) nav(home)
                  setTimeout(replayOnboarding, 0)
                }}
              >
                <Mic size={16} /> Set up with Arjun
              </button>
            )}
            {(user.role === 'supplier' || user.role === 'retailer') && (
              <button
                role="menuitem"
                type="button"
                data-guide="whatsapp"
                data-guide-tip="Connect here"
                onClick={() => {
                  setOpen(false)
                  setWa(true)
                }}
              >
                <MessageCircle size={16} /> Connect WhatsApp
              </button>
            )}
            <button
              role="menuitem"
              type="button"
              data-guide="language"
              data-guide-tip="Change it here"
              onClick={() => {
                setOpen(false)
                setLang(true)
              }}
            >
              <Languages size={16} /> Language{user.lang ? <span className="acct-lang" translate="no">{user.lang.native ?? user.lang.name}</span> : null}
            </button>
            <button
              role="menuitem"
              type="button"
              onClick={() => {
                setOpen(false)
                if (confirm('Reset all marketplace data to the demo starting point? Accounts you created are kept, but their brand or store is removed.')) resetDemo()
              }}
            >
              <RotateCcw size={16} /> Reset demo data
            </button>
            <button
              role="menuitem"
              type="button"
              onClick={() => {
                setOpen(false)
                signOut()
                nav('/')
              }}
            >
              <LogOut size={16} /> Sign out
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      {wa && <ConnectWhatsApp user={user} onClose={() => setWa(false)} />}
      {lang && <LanguageDialog onClose={() => setLang(false)} />}
    </div>
  )
}
