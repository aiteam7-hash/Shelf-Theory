import type { DB, Role, Store, StoreTheme } from './types.js'
import { nowIso, uid } from './format.js'

// Accounts are Google identities (Supabase Auth). shortcut: the account list and the workspace data stay in this browser until the tables in supabase/schema.sql are wired.
export interface Account {
  id: string
  email: string
  name: string
  role: Role
  supplierId?: string
  storeId?: string
  avatar?: string
  createdAt: string
  demo?: boolean
  /** the workspace, Shelf AI, Arjun and WhatsApp messages use this language; English when unset */
  lang?: { code: string; name: string; native?: string }
}

export const HOME: Record<Role, string> = { supplier: "/app/supplier/overview", retailer: "/app/retailer/today", admin: "/app/admin/overview" }

const KEY = 'shelftheory.accounts'
const demo = (id: string, email: string, name: string, role: Role, link: Partial<Account> = {}): Account => ({ id, email, name, role, createdAt: '', demo: true, ...link })

export const DEMO_ACCOUNTS: Account[] = [
  demo('u-crumbly', 'crumbly@shelftheory.demo', 'Crumbly', 'supplier', { supplierId: 'sup-crumbly' }),
  demo('u-malabar', 'malabar@shelftheory.demo', 'Malabar Crisp Co.', 'supplier', { supplierId: 'sup-malabar' }),
  demo('u-ramesh', 'ramesh@shelftheory.demo', 'Ramesh Gowda', 'retailer', { storeId: 'st2' }),
  demo('u-meenakshi', 'meenakshi@shelftheory.demo', 'Meenakshi Rao', 'retailer', { storeId: 'st1' }),
  demo('u-admin', 'admin@shelftheory.demo', 'Marketplace team', 'admin'),
]

export function loadAccounts(): Account[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '[]') as Account[]
    return [...DEMO_ACCOUNTS, ...saved.filter((a) => !a.demo)]
  } catch {
    return DEMO_ACCOUNTS
  }
}
export function saveAccounts(list: Account[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.filter((a) => !a.demo)))
  } catch {}
}

/** What the sign-up page asks before Google: the account type and the business it owns. */
export interface SignupInput {
  role: 'supplier' | 'retailer'
  business: string
  neighbourhood: string
  /** WhatsApp number as typed; the welcome message and the one-time link code go here. */
  phone: string
}
export const NEIGHBOURHOODS = ['Indiranagar', 'HSR Layout', 'Koramangala', 'Jayanagar', 'Basavanagudi', 'JP Nagar', 'Whitefield', 'Malleshwaram', 'Rajajinagar', 'Electronic City']

/** The identity Google returns through Supabase (or the demo stand-in when Supabase is not configured). */
export interface GoogleIdentity {
  email: string
  name: string
  avatar?: string
}

export function validateSignup(i: SignupInput): Partial<Record<keyof SignupInput, string>> {
  const e: Partial<Record<keyof SignupInput, string>> = {}
  if (!i.business.trim()) e.business = i.role === 'supplier' ? 'Enter your brand name.' : 'Enter your store name.'
  if (i.role === 'retailer' && !i.neighbourhood) e.neighbourhood = 'Choose your neighbourhood.'
  if (!waNumber(i.phone ?? '')) e.phone = 'Enter the WhatsApp number of this business, e.g. 98450 12345.'
  return e
}

/** A typed phone as WhatsApp wants it (country code first, digits only): a 10-digit Indian mobile gets 91; '' when it can't be a number. */
export function waNumber(s: string): string {
  const d = s.replace(/\D/g, '').replace(/^0+/, '')
  if (/^[6-9]\d{9}$/.test(d)) return '91' + d
  return /^\d{11,15}$/.test(d) ? d : ''
}

// The sign-up answers wait here while the browser is away at Google.
const PENDING = 'shelftheory.pending'
export function savePending(i: SignupInput) {
  try {
    sessionStorage.setItem(PENDING, JSON.stringify(i))
  } catch {}
}
export function takePending(): SignupInput | null {
  try {
    const raw = sessionStorage.getItem(PENDING)
    sessionStorage.removeItem(PENDING)
    const i = raw ? (JSON.parse(raw) as SignupInput) : null
    return i && (i.role === 'supplier' || i.role === 'retailer') && !Object.keys(validateSignup(i)).length ? i : null
  } catch {
    return null
  }
}

export const findAccount = (list: Account[], email: string) => list.find((a) => a.email === email.trim().toLowerCase())

const THEMES: Omit<StoreTheme, 'seed'>[] = [
  { wall: '#E9D8BE', shelf: '#8A5A33', awning: '#792E38', accent: '#B89A68' },
  { wall: '#DDE3D0', shelf: '#7A5638', awning: '#2F5D50', accent: '#B89A68' },
  { wall: '#D9E0E6', shelf: '#7B5B3E', awning: '#3D4F6B', accent: '#B89A68' },
  { wall: '#EBDDE0', shelf: '#856044', awning: '#9B6B2F', accent: '#B89A68' },
]

/** Creates the brand or store the new account owns; returns its id. */
export function createBusiness(db: DB, i: SignupInput, owner: string): string {
  if (i.role === 'supplier') {
    const id = uid('sup')
    db.suppliers.push({ id, name: i.business.trim(), tagline: 'New on Shelf Theory.', about: `${i.business.trim()} is looking for its first neighbourhood shelf trials.` })
    return id
  }
  const id = uid('st')
  const seed = db.stores.length * 13 + 5
  const store: Store = {
    id,
    name: i.business.trim(),
    owner: owner.trim(),
    neighbourhood: i.neighbourhood,
    address: i.neighbourhood + ', Bengaluru',
    about: `${i.business.trim()} is a neighbourhood store in ${i.neighbourhood}.`,
    theme: { ...THEMES[db.stores.length % THEMES.length], seed },
    interests: [],
    terms: 'Daily photo by 8 pm. Unsold packs returned or settled at supplier price within 7 days.',
    footfall: 'Not shared yet',
  }
  db.stores.push(store)
  return id
}

export function newAccount(i: SignupInput, g: GoogleIdentity, linkId: string): Account {
  return {
    id: uid('u'),
    email: g.email.trim().toLowerCase(),
    name: g.name.trim(),
    avatar: g.avatar,
    role: i.role,
    ...(i.role === 'supplier' ? { supplierId: linkId } : { storeId: linkId }),
    createdAt: nowIso(),
  }
}
