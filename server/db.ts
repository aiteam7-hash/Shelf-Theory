// The shared marketplace document in Supabase (public.app_state), read and written only here with the service role key.
// Used by api/state.ts (the website) and api/whatsapp.ts (the bot), so both see the same shelves, trials, photos and sales.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { DB } from '../src/lib/types.js'
import { buildSeed } from '../src/lib/seed.js'
import { normalise } from '../src/lib/normalise.js'

const ROW = 'marketplace'
let client: SupabaseClient | null = null

export function serviceReady() {
  return Boolean((process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL) && process.env.SUPABASE_SERVICE_ROLE_KEY)
}

export function sb(): SupabaseClient {
  if (!serviceReady()) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set')
  client ??= createClient((process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL)!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  return client
}

/** The marketplace as of today; the demo seed the first time. */
export async function loadDb(): Promise<DB> {
  const { data, error } = await sb().from('app_state').select('data').eq('id', ROW).maybeSingle()
  if (error) throw error
  const db = normalise(data?.data)
  if (db) return db
  const seed = buildSeed()
  await saveDb(seed)
  return seed
}

// shortcut: last write wins across the website and the bot; move to the row-per-record tables in supabase/schema.sql before many stores write at once
export async function saveDb(db: DB): Promise<void> {
  const { error } = await sb().from('app_state').upsert({ id: ROW, data: db, updated_at: new Date().toISOString() })
  if (error) throw error
}

/** The Supabase user behind a browser's access token, or null. */
export async function userFromToken(auth: string | null): Promise<string | null> {
  const token = auth?.startsWith('Bearer ') ? auth.slice(7) : ''
  if (!token) return null
  const { data } = await sb().auth.getUser(token)
  return data.user?.id ?? null
}
