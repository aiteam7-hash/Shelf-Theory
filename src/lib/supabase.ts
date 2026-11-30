// Supabase connects through VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (.env.local). Without them the site runs in demo mode.
import type { SupabaseClient } from '@supabase/supabase-js'

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
export const supabaseReady = Boolean(URL && KEY)

let client: Promise<SupabaseClient> | null = null
/** Loaded on demand so the public pages do not ship the Supabase client. */
export function supabase(): Promise<SupabaseClient> {
  if (!supabaseReady) return Promise.reject(new Error('Supabase is not configured'))
  client ??= import('@supabase/supabase-js').then(({ createClient }) => createClient(URL!, KEY!, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true } }))
  return client
}

export async function googleSignIn() {
  const sb = await supabase()
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${location.origin}/auth/callback` } })
  if (error) throw error
}

export interface GoogleUser {
  email: string
  name: string
  avatar?: string
}

/** The signed-in Google user after the OAuth redirect, or null. */
export async function currentGoogleUser(): Promise<GoogleUser | null> {
  const sb = await supabase()
  const { data } = await sb.auth.getSession()
  const u = data.session?.user
  if (!u?.email) return null
  const m = u.user_metadata ?? {}
  return { email: u.email.toLowerCase(), name: m.full_name ?? m.name ?? u.email.split('@')[0], avatar: m.avatar_url }
}

/** True when public.profiles marks this user admin (set by hand in the SQL editor; the browser cannot grant it). */
export async function isAdminProfile(): Promise<boolean> {
  try {
    const sb = await supabase()
    const { data: u } = await sb.auth.getUser()
    if (!u.user) return false
    const { data } = await sb.from('profiles').select('role').eq('id', u.user.id).maybeSingle()
    return data?.role === 'admin'
  } catch {
    return false
  }
}

/** Writes the role and business to public.profiles (see supabase/schema.sql). Failures are logged, not fatal: the local workspace still opens. */
export async function saveProfile(p: { role: string; business: string; neighbourhood?: string }) {
  try {
    const sb = await supabase()
    const { data } = await sb.auth.getUser()
    if (!data.user) return
    const { error } = await sb.from('profiles').upsert({ id: data.user.id, role: p.role, business_name: p.business, neighbourhood: p.neighbourhood || null })
    if (error) console.warn('profiles upsert failed', error.message)
  } catch (e) {
    console.warn(e)
  }
}

/** Asks the server to send the WhatsApp welcome (with the one-time link code) to the number given at sign-up. Best effort. */
export async function welcomeWhatsApp(a: { role: string; supplierId?: string; storeId?: string }, p: { business: string; phone: string }) {
  try {
    const r = await fetch('/api/whatsapp?action=welcome', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
      body: JSON.stringify({ role: a.role, supplierId: a.supplierId, storeId: a.storeId, name: p.business, phone: p.phone }),
    })
    if (!r.ok) console.warn('whatsapp welcome failed', r.status)
  } catch (e) {
    console.warn(e)
  }
}

export async function supabaseSignOut() {
  if (!supabaseReady) return
  try {
    await (await supabase()).auth.signOut()
  } catch {}
}

/** The signed-in Google user's token for the server's write endpoints; empty for demo workspaces, which then save in this browser only. */
export async function authHeader(): Promise<Record<string, string>> {
  if (!supabaseReady) return {}
  try {
    const { data } = await (await supabase()).auth.getSession()
    return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {}
  } catch {
    return {}
  }
}
