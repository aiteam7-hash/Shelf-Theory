// Vercel function: the WhatsApp Cloud API webhook (GET verify, POST messages), plus the signed-in actions the website
// calls: ?action=welcome (sign-up), ?action=link (a code from Connect WhatsApp), ?action=status (is this account linked).
// Message handling lives in server/whatsapp.ts; sending in server/wa.ts.
import { createHash, randomInt } from 'node:crypto'
import { loadDb, saveDb, sb, serviceReady, userFromToken } from '../server/db.js'
import { cleanPhone, connectedText, HELP_BRAND, HELP_STORE, reply, type Incoming, type Link } from '../server/whatsapp.js'
import { signatureOk } from '../server/signature.js'
import { notify, parseLang, sendText, TEMPLATES, waReady } from '../server/wa.js'
import { isEnglish, translateText, type Lang } from '../server/translate.js'
import { langFromName } from '../src/lib/i18n.js'
import { deliver, events, sendReminders } from '../server/notify.js'
import { today } from '../src/lib/format.js'
import { verifyShelfPhoto } from '../server/ai.js'
import type { DB } from '../src/lib/types.js'
import { waNumber } from '../src/lib/auth.js'

const GRAPH = 'https://graph.facebook.com/v21.0'
const env = (k: string) => process.env[k] ?? ''
const send = sendText

// Meta calls this once when the webhook is saved in the app dashboard
export async function GET(req: Request) {
  const u = new URL(req.url)
  if (u.searchParams.get('action') === 'remind') return remind(req)
  if (u.searchParams.get('hub.mode') === 'subscribe' && env('WHATSAPP_VERIFY_TOKEN') && u.searchParams.get('hub.verify_token') === env('WHATSAPP_VERIFY_TOKEN'))
    return new Response(u.searchParams.get('hub.challenge') ?? '', { status: 200 })
  return new Response('forbidden', { status: 403 })
}

export async function POST(req: Request) {
  const action = new URL(req.url).searchParams.get('action')
  if (action === 'link') return linkCode(req)
  if (action === 'welcome') return welcome(req)
  if (action === 'status') return status(req)
  if (action === 'lang') return setLang(req)
  const raw = await req.text()
  // one line per call: Vercel's log view only shows what a function prints
  if (!signatureOk(raw, req.headers.get('x-hub-signature-256'), env('WHATSAPP_APP_SECRET'))) {
    console.warn('whatsapp webhook: bad signature', { signed: req.headers.has('x-hub-signature-256'), secretSet: Boolean(env('WHATSAPP_APP_SECRET')) })
    return new Response('bad signature', { status: 401 })
  }
  if (!serviceReady() || !waReady()) {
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
    if (!code) {
      // signed up with this number but has not replied with the code yet: remind them of it
      const { data: mine } = await sb().from('wa_codes').select('code').eq('phone', phone).gt('expires_at', new Date().toISOString()).maybeSingle()
      return send(phone, mine ? `Welcome to Shelf Theory. Reply with your code ${mine.code} to connect this WhatsApp to your account. You only do this once.` : 'Welcome to Shelf Theory. To connect this number, open your workspace on Shelf Theory, choose Connect WhatsApp, and send the 6-digit code shown there. You only do this once.')
    }
    const { data: row } = await sb().from('wa_codes').select('*').eq('code', code).gt('expires_at', new Date().toISOString()).maybeSingle()
    if (!row) return send(phone, 'That code is not valid or has expired. Make a new one from Connect WhatsApp in your workspace.')
    await sb().from('wa_codes').delete().eq('code', code)
    await sb().from('wa_links').upsert({ phone, role: row.role, supplier_id: row.supplier_id, store_id: row.store_id, name: row.name ?? null, lang: row.lang ?? null, pending: null, linked_at: new Date().toISOString() })
    return send(phone, await translateText(connectedText(row.role, row.name), parseLang(row.lang)))
  }

  const lang = parseLang(link.lang)
  const say = async (body: string, l: Lang | null = lang) => send(phone, await translateText(body, l))

  // "LANGUAGE Kannada" (or "bhasha hindi") switches the bot's language for this number
  const switchTo = text.match(/^\s*(?:language|lang|bhasha|bhaasha|bhashe)\s*[:-]?\s*(.+)$/i)?.[1]
  if (switchTo) {
    const l = langFromName(switchTo)
    if (!l) return say('Send LANGUAGE and the language, e.g. LANGUAGE Kannada.')
    await sb().from('wa_links').update({ lang: isEnglish(l) ? null : JSON.stringify({ code: l.code, name: l.name }) }).eq('phone', phone)
    return say(`Done. I will write to you in ${l.name} from now on. Send LANGUAGE English to switch back.`, isEnglish(l) ? null : l)
  }

  // the bot understands English commands: other languages are put into English first (numbers kept)
  const plain = /^\s*(\d+|yes|no|y|n|ok|stock|trials?|help|menu)\s*$/i.test(text)
  const english = text && !isEnglish(lang) && !plain ? await translateText(text, { code: 'to-en', name: 'English' }) : text
  let incoming: Incoming | null = english ? { text: english } : null
  const db = await loadDb()
  if (m.type === 'image' && m.image?.id) {
    const f = await savePhotoFile(m.image.id, phone)
    const verdict = link.role === 'retailer' ? await checkPhoto(db, link as Link, f) : null
    incoming = { photo: { url: f.url, hash: f.hash, verdict } }
  }
  if (!incoming) return say(link.role === 'retailer' ? HELP_STORE : HELP_BRAND)

  const before = structuredClone(db)
  const out = reply(db, link as Link, incoming)
  if (out.changed) {
    await saveDb(db)
    await deliver(events(before, db))
  }
  await sb().from('wa_links').update({ pending: out.pending }).eq('phone', phone)
  await say(out.text)
}

/** Shelf AI compares the new photo with the store's last few photos on its live trials (genuine? a repeat?). */
async function checkPhoto(db: DB, link: Link, f: { bytes: Buffer; mime: string }) {
  const live = new Set(db.bookings.filter((b) => b.status === 'active' && b.storeId === link.store_id).map((b) => b.id))
  if (!live.size) return null
  const products = [...new Set(db.bookings.filter((b) => live.has(b.id)).map((b) => db.products.find((p) => p.id === b.productId)?.name ?? ''))].filter(Boolean)
  const recent = db.photos.filter((p) => live.has(p.bookingId) && p.imageUrl?.startsWith('http')).sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 4)
  const earlier = (
    await Promise.all(
      recent.map(async (p) => {
        try {
          const r = await fetch(p.imageUrl!, { signal: AbortSignal.timeout(8000) })
          if (!r.ok) return null
          return { date: p.date, mime: r.headers.get('content-type') || 'image/jpeg', b64: Buffer.from(await r.arrayBuffer()).toString('base64') }
        } catch {
          return null
        }
      }),
    )
  ).filter((x): x is { date: string; mime: string; b64: string } => Boolean(x))
  const v = await verifyShelfPhoto({ mime: f.mime, b64: f.bytes.toString('base64') }, earlier, products)
  console.log('whatsapp photo check:', v ? `${v.genuine ? 'genuine' : 'not genuine'}${v.duplicateOfDate ? `, repeat of ${v.duplicateOfDate}` : ''}, ${v.packsVisible} packs` : 'skipped')
  return v
}

/** Downloads a WhatsApp image from Meta and keeps it in the public shelf-photos bucket. */
async function savePhotoFile(mediaId: string, phone: string): Promise<{ url: string; hash: string; bytes: Buffer; mime: string }> {
  const auth = { Authorization: `Bearer ${env('WHATSAPP_TOKEN')}` }
  const meta = await (await fetch(`${GRAPH}/${mediaId}`, { headers: auth })).json()
  const bytes = Buffer.from(await (await fetch(meta.url, { headers: auth })).arrayBuffer())
  const path = `whatsapp/${phone}/${Date.now()}.jpg`
  const { error } = await sb().storage.from('shelf-photos').upload(path, bytes, { contentType: meta.mime_type || 'image/jpeg' })
  if (error) throw error
  return { url: sb().storage.from('shelf-photos').getPublicUrl(path).data.publicUrl, hash: createHash('sha256').update(bytes).digest('hex'), bytes, mime: meta.mime_type || 'image/jpeg' }
}

type Who = { role: 'supplier' | 'retailer'; supplier_id: string | null; store_id: string | null }
/** The account a signed-in request speaks for. */
// shortcut: the server trusts the signed-in user's word for which store or brand is theirs (accounts still live in the browser); check it against public.profiles once the marketplace moves to row-per-record tables
async function who(req: Request): Promise<{ who: Who; body: any } | Response> {
  if (!serviceReady()) return Response.json({ error: 'not-configured' }, { status: 503 })
  if (!(await userFromToken(req.headers.get('authorization')))) return Response.json({ error: 'sign-in-required' }, { status: 401 })
  const b = await req.json().catch(() => null)
  if (!b || (b.role !== 'supplier' && b.role !== 'retailer') || (b.role === 'supplier' ? !b.supplierId : !b.storeId)) return Response.json({ error: 'bad-request' }, { status: 400 })
  return { who: { role: b.role, supplier_id: b.role === 'supplier' ? b.supplierId : null, store_id: b.role === 'retailer' ? b.storeId : null }, body: b }
}

async function newCode(w: Who, extra: { phone?: string; name?: string; lang?: Lang | null }, minutes: number) {
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
  const lang = extra.lang && !isEnglish(extra.lang) ? JSON.stringify({ code: extra.lang.code, name: extra.lang.name }) : null
  const { error } = await sb().from('wa_codes').insert({ code, ...w, phone: extra.phone ?? null, name: extra.name ?? null, lang, expires_at: new Date(Date.now() + minutes * 60_000).toISOString() })
  return error ? null : code
}

async function linkedTo(w: Who) {
  const col = w.role === 'supplier' ? 'supplier_id' : 'store_id'
  const { data } = await sb().from('wa_links').select('phone, linked_at').eq(col, w.supplier_id ?? w.store_id).limit(1).maybeSingle()
  return data as { phone: string; linked_at: string } | null
}

async function linkCode(req: Request) {
  const r = await who(req)
  if (r instanceof Response) return r
  const linked = await linkedTo(r.who)
  if (linked) return Response.json({ linked: true, phone: linked.phone, number: env('WHATSAPP_DISPLAY_NUMBER') })
  // the code also travels in the "say hi" message the workspace pre-types (wa.me link), so it lasts a day
  const name = String(r.body.name ?? '').trim().slice(0, 80) || null
  const code = await newCode(r.who, { lang: parseLang(r.body.lang), name: name ?? undefined }, 24 * 60)
  if (!code) return Response.json({ error: 'try-again' }, { status: 500 })
  return Response.json({ code, number: env('WHATSAPP_DISPLAY_NUMBER') })
}

async function status(req: Request) {
  const r = await who(req)
  if (r instanceof Response) return r
  const linked = await linkedTo(r.who)
  return Response.json({ linked: Boolean(linked), phone: linked?.phone ?? null, number: env('WHATSAPP_DISPLAY_NUMBER') })
}

/** Sign-up: send the welcome, with a one-time code, to the WhatsApp number the account gave. */
async function welcome(req: Request) {
  const r = await who(req)
  if (r instanceof Response) return r
  const phone = waNumber(String(r.body.phone ?? ''))
  const name = String(r.body.name ?? '').trim().slice(0, 80) || (r.who.role === 'supplier' ? 'your brand' : 'your store')
  if (!phone) return Response.json({ error: 'bad-phone' }, { status: 400 })
  if (!waReady()) return Response.json({ error: 'not-configured' }, { status: 503 })
  const { data: already } = await sb().from('wa_links').select('phone').eq('phone', phone).maybeSingle()
  if (already) return Response.json({ linked: true })
  await sb().from('wa_codes').delete().eq('phone', phone)
  const code = await newCode(r.who, { phone, name }, 7 * 24 * 60)
  if (!code) return Response.json({ error: 'try-again' }, { status: 500 })
  const kind = r.who.role === 'supplier' ? 'brand' : 'store'
  const sent = await notify(
    phone,
    TEMPLATES.welcome,
    [name, kind, code],
    `Welcome to Shelf Theory, ${name}! You joined as a ${kind}. To connect this WhatsApp to your account for good, reply with this code: ${code}`,
  )
  // the workspace also offers a one-tap "say hi" with this code, which opens the chat from the person's side
  return Response.json({ sent, code, number: env('WHATSAPP_DISPLAY_NUMBER') })
}

/** Vercel Cron, once a day in the evening (vercel.json): ask each live trial's store for today's photo. */
async function remind(req: Request) {
  // Vercel sends "Authorization: Bearer <CRON_SECRET>" when CRON_SECRET is set; nobody else may trigger a blast
  if (!env('CRON_SECRET') || req.headers.get('authorization') !== `Bearer ${env('CRON_SECRET')}`) return new Response('forbidden', { status: 403 })
  if (!serviceReady() || !waReady()) return Response.json({ error: 'not-configured' }, { status: 503 })
  const sent = await sendReminders(await loadDb(), today())
  console.log('whatsapp reminders sent:', sent)
  return Response.json({ sent })
}

/** The workspace's language setting: every number linked to this brand or store switches with it. */
async function setLang(req: Request) {
  const r = await who(req)
  if (r instanceof Response) return r
  const l = parseLang(r.body.lang)
  const col = r.who.role === 'supplier' ? 'supplier_id' : 'store_id'
  await sb().from('wa_links').update({ lang: l && !isEnglish(l) ? JSON.stringify(l) : null }).eq(col, r.who.supplier_id ?? r.who.store_id)
  return new Response(null, { status: 204 })
}
