// Sending WhatsApp messages through Meta's Cloud API, shared by the webhook (api/whatsapp.ts) and the website's saves
// (api/state.ts). Replies inside Meta's 24-hour window can be free text; anything the business starts needs an approved
// template, so `notify` tries the template first and falls back to text (which Meta only delivers inside the window).
import { sb } from './db.js'

const GRAPH = 'https://graph.facebook.com/v21.0'
const env = (k: string) => process.env[k] ?? ''

async function post(body: unknown): Promise<{ ok: boolean; error?: string }> {
  const r = await fetch(`${GRAPH}/${env('WHATSAPP_PHONE_NUMBER_ID')}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('WHATSAPP_TOKEN')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (r.ok) return { ok: true }
  return { ok: false, error: `${r.status} ${await r.text()}` }
}

export async function sendText(to: string, body: string) {
  const r = await post({ messaging_product: 'whatsapp', to, type: 'text', text: { body: body.slice(0, 4000) } })
  if (!r.ok) console.error('whatsapp send failed', r.error)
  return r.ok
}

/** Templates Shelf Theory uses (create and approve them in WhatsApp Manager, language English). */
export const TEMPLATES = {
  // Welcome to Shelf Theory, {{1}}! You joined as a {{2}}. To connect this WhatsApp to your account for good, reply with this code: {{3}}
  welcome: 'shelf_welcome',
  // Hello from Shelf Theory. {{1}} Reply HELP to see what you can do here.
  update: 'shelf_update',
  // Shelf Theory reminder: send today's shelf photo for {{1}}. {{2}}
  photo: 'photo_reminder',
} as const

/** A business-initiated message: the approved template when there is one, else the same words as free text. */
export async function notify(to: string, template: string, params: string[], text: string) {
  const t = await post({
    messaging_product: 'whatsapp',
    to,
    type: 'template',
    template: { name: template, language: { code: 'en' }, components: [{ type: 'body', parameters: params.map((p) => ({ type: 'text', text: p.slice(0, 1000) })) }] },
  })
  if (t.ok) return true
  console.warn('whatsapp template not sent, trying text', template, t.error)
  return sendText(to, text)
}

/** Linked WhatsApp numbers for a brand or a store. */
export async function phonesFor(who: { supplierId?: string; storeId?: string }): Promise<string[]> {
  const col = who.supplierId ? 'supplier_id' : 'store_id'
  const id = who.supplierId ?? who.storeId
  if (!id) return []
  const { data } = await sb().from('wa_links').select('phone').eq(col, id)
  return (data ?? []).map((r: { phone: string }) => r.phone)
}

export const waReady = () => Boolean(env('WHATSAPP_TOKEN') && env('WHATSAPP_PHONE_NUMBER_ID'))
