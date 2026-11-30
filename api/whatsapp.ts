// Vercel function: the WhatsApp Cloud API webhook (GET verify, POST messages), plus POST ?action=link for the
// workspace's "Connect WhatsApp" code. Message handling lives in server/whatsapp.ts.
import { createHash, randomInt } from 'node:crypto'
import { loadDb, saveDb, sb, serviceReady, userFromToken } from '../server/db.js'
import { cleanPhone, HELP_BRAND, HELP_STORE, reply, signatureOk, type Incoming, type Link } from '../server/whatsapp.js'

const GRAPH = 'https://graph.facebook.com/v21.0'
const env = (k: string) => process.env[k] ?? ''

// Meta calls this once when the webhook is saved in the app dashboard
export async function GET(req: Request) {
  const u = new URL(req.url)
  if (u.searchParams.get('hub.mode') === 'subscribe' && env('WHATSAPP_VERIFY_TOKEN') && u.searchParams.get('hub.verify_token') === env('WHATSAPP_VERIFY_TOKEN'))
    return new Response(u.searchParams.get('hub.challenge') ?? '', { status: 200 })
  return new Response('forbidden', { status: 403 })
}

export async function POST(req: Request) {
  if (new URL(req.url).searchParams.get('action') === 'link') return linkCode(req)
  const raw = await req.text()
  // one line per call: Vercel's log view only shows what a function prints
  if (!signatureOk(raw, req.headers.get('x-hub-signature-256'), env('WHATSAPP_APP_SECRET'))) {
    console.warn('whatsapp webhook: bad signature', { signed: req.headers.has('x-hub-signature-256'), secretSet: Boolean(env('WHATSAPP_APP_SECRET')) })
    return new Response('bad signature', { status: 401 })
  }
  if (!serviceReady() || !env('WHATSAPP_TOKEN') || !env('WHATSAPP_PHONE_NUMBER_ID')) {
    console.error('whatsapp webhook: not configured', { service: serviceReady(), token: Boolean(env('WHATSAPP_TOKEN')), phoneId: Boolean(env('WHATSAPP_PHONE_NUMBER_ID')) })
    return new Response('not configured', { status: 503 })
  }
  let body: any
  try {
    body = JSON.parse(raw)
  } catch {
    return new Response('bad json', { status: 400 })
  }
  const messages = (body?.entry ?? []).flatMap((e: any) => (e?.changes ?? []).flatMap((c: any) => c?.value?.messages ?? []))
  console.log('whatsapp webhook:', messages.length, 'message(s) for phone id', body?.entry?.[0]?.changes?.[0]?.value?.metadata?.phone_number_id)
  for (const m of messages) {
    try {
      await handle(m)
    } catch (e) {
      console.error('whatsapp message failed', m?.id, e)
    }
  }
  // always 200 once the signature checks out, or Meta retries the same message for hours
  return new Response('ok', { status: 200 })
}

async function handle(m: any) {
  const phone = cleanPhone(String(m.from ?? ''))
  if (!phone) return
  const text: string = m.type === 'text' ? String(m.text?.body ?? '') : m.type === 'button' ? String(m.button?.text ?? '') : ''
  const { data: link } = await sb().from('wa_links').select('*').eq('phone', phone).maybeSingle()

  if (!link) {
    const code = text.match(/\b(\d{6})\b/)?.[1]
    if (!code) return send(phone, 'Welcome to Shelf Theory. To connect this number, open your workspace on shelftheory, choose Connect WhatsApp, and send the 6-digit code shown there.')
    const { data: row } = await sb().from('wa_codes').select('*').eq('code', code).gt('expires_at', new Date().toISOString()).maybeSingle()
    if (!row) return send(phone, 'That code is not valid or has expired. Make a new one from Connect WhatsApp in your workspace.')
    await sb().from('wa_codes').delete().eq('code', code)
    await sb().from('wa_links').upsert({ phone, role: row.role, supplier_id: row.supplier_id, store_id: row.store_id, pending: null, linked_at: new Date().toISOString() })
    return send(phone, `Connected. ${row.role === 'retailer' ? HELP_STORE : HELP_BRAND}`)
  }

  let incoming: Incoming | null = text ? { text } : null
  if (m.type === 'image' && m.image?.id) incoming = { photo: await savePhotoFile(m.image.id, phone) }
  if (!incoming) return send(phone, link.role === 'retailer' ? HELP_STORE : HELP_BRAND)

  const db = await loadDb()
  const out = reply(db, link as Link, incoming)
  if (out.changed) await saveDb(db)
  await sb().from('wa_links').update({ pending: out.pending }).eq('phone', phone)
  await send(phone, out.text)
}

/** Downloads a WhatsApp image from Meta and keeps it in the public shelf-photos bucket. */
async function savePhotoFile(mediaId: string, phone: string): Promise<{ url: string; hash: string }> {
  const auth = { Authorization: `Bearer ${env('WHATSAPP_TOKEN')}` }
  const meta = await (await fetch(`${GRAPH}/${mediaId}`, { headers: auth })).json()
  const bytes = Buffer.from(await (await fetch(meta.url, { headers: auth })).arrayBuffer())
  const path = `whatsapp/${phone}/${Date.now()}.jpg`
  const { error } = await sb().storage.from('shelf-photos').upload(path, bytes, { contentType: meta.mime_type || 'image/jpeg' })
  if (error) throw error
  return { url: sb().storage.from('shelf-photos').getPublicUrl(path).data.publicUrl, hash: createHash('sha256').update(bytes).digest('hex') }
}

async function send(to: string, body: string) {
  const r = await fetch(`${GRAPH}/${env('WHATSAPP_PHONE_NUMBER_ID')}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('WHATSAPP_TOKEN')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: body.slice(0, 4000) } }),
  })
  if (!r.ok) console.error('whatsapp send failed', r.status, await r.text())
}

// shortcut: the server trusts the signed-in user's word for which store or brand is theirs (accounts still live in the browser); check it against public.profiles once the marketplace moves to row-per-record tables
async function linkCode(req: Request) {
  if (!serviceReady()) return Response.json({ error: 'not-configured' }, { status: 503 })
  if (!(await userFromToken(req.headers.get('authorization')))) return Response.json({ error: 'sign-in-required' }, { status: 401 })
  const b = await req.json().catch(() => null)
  if (!b || (b.role !== 'supplier' && b.role !== 'retailer') || (b.role === 'supplier' ? !b.supplierId : !b.storeId)) return Response.json({ error: 'bad-request' }, { status: 400 })
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
  const { error } = await sb()
    .from('wa_codes')
    .insert({ code, role: b.role, supplier_id: b.role === 'supplier' ? b.supplierId : null, store_id: b.role === 'retailer' ? b.storeId : null, expires_at: new Date(Date.now() + 15 * 60_000).toISOString() })
  if (error) return Response.json({ error: 'try-again' }, { status: 500 })
  return Response.json({ code, number: env('WHATSAPP_DISPLAY_NUMBER') })
}
