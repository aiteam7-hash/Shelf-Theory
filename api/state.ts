// Vercel function: GET/PUT /api/state, the shared marketplace in Supabase. In `npm run dev` the Vite middleware
// (vite.config.ts) answers the same path from data/db.json instead.
import { SCHEMA } from '../src/lib/seed.js'
import { loadDb, saveDb, serviceReady, userFromToken } from '../server/db.js'
import { deliver, events } from '../server/notify.js'

const MAX_BYTES = 8_000_000

export async function GET() {
  if (!serviceReady()) return Response.json({ error: 'not-configured' }, { status: 503 })
  try {
    return Response.json(await loadDb())
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 500 })
  }
}

export async function PUT(req: Request) {
  if (!serviceReady()) return Response.json({ error: 'not-configured' }, { status: 503 })
  // only a signed-in Google user may change the shared marketplace; demo workspaces keep their changes in the browser
  if (!(await userFromToken(req.headers.get('authorization')))) return Response.json({ error: 'sign-in-required' }, { status: 401 })
  const raw = await req.text()
  if (raw.length > MAX_BYTES) return Response.json({ error: 'too-large' }, { status: 413 })
  let db: any
  try {
    db = JSON.parse(raw)
  } catch {
    return Response.json({ error: 'bad-json' }, { status: 400 })
  }
  if (db?.schema !== SCHEMA || !Array.isArray(db.bookings) || !Array.isArray(db.stores)) return Response.json({ error: 'bad-shape' }, { status: 400 })
  // the brand and store hear about requests, approvals and returns on WhatsApp; the old version is read before it is overwritten
  const before = await loadDb().catch(() => null)
  await saveDb(db)
  await deliver(events(before, db)).catch((e) => console.error('whatsapp notify failed', e))
  return new Response(null, { status: 204 })
}
