// Meta's webhook signature check (needs node:crypto, so it lives apart from the browser-safe bot in whatsapp.ts).
import { createHmac, timingSafeEqual } from 'node:crypto'

/** Meta signs every webhook body with the app secret (X-Hub-Signature-256: sha256=<hex>). */
export function signatureOk(raw: string, header: string | null, secret: string): boolean {
  if (!header?.startsWith('sha256=') || !secret) return false
  const want = Buffer.from(createHmac('sha256', secret).update(raw, 'utf8').digest('hex'))
  const got = Buffer.from(header.slice(7))
  return want.length === got.length && timingSafeEqual(want, got)
}
