// Server-side Gemini calls for src/lib/ai. Runs in the Vercel function (api/ai.ts) and the Vite dev server; the key
// (GEMINI_API_KEY) never reaches the browser. Without a key every task answers 503 and the client uses its demo results.

export type AiTask = 'detect' | 'understand' | 'write' | 'listing' | 'translate'
export interface AiResult {
  status: number
  body: unknown
}

const MODEL = () => process.env.GEMINI_MODEL || 'gemini-2.5-flash'
const MAX_IMAGE = 4_500_000 // base64 chars, about 3.3 MB of JPEG
const cap = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '')
const strings = (v: unknown, n = 20) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, n).map((x) => x.slice(0, 80)) : [])

const WRITE_KINDS: Record<string, string> = {
  pitch: 'Write a short, warm pitch (70-110 words) from a food brand to a Bengaluru kirana store owner asking to book their shelf for a trial. Plain English, no hype, no emoji, mention only the facts given.',
  reasoning: 'Explain in one or two plain sentences why this recommendation follows from the figures given. No hedging words, no emoji.',
  dispute: 'Summarise this shelf-photo dispute in two or three neutral sentences: what each side says and what the records show. Do not decide it.',
  insight: 'Rewrite this finding as one clear sentence for a busy founder. Keep every number exactly.',
  match: 'In one sentence, explain why this shelf suits this brand, using only the reasons given.',
  description: 'Write a 2-3 sentence retail product description for a kirana shelf listing. Concrete, appetising, no hype words, no emoji, only the facts given.',
  plan: 'Write a short shelf-trial plan for a food brand in 4 numbered steps (book, deliver, watch daily photos, decide on renewal), using only the figures given. Under 110 words.',
  tagline: 'Write one shelf-banner tagline of at most 7 words for this product. No emoji, no quotation marks.',
  chat: 'You are Shelf AI, the assistant inside a Shelf Theory workspace (a marketplace where food brands book trial shelves in Bengaluru kirana stores, with a verified shelf photo every evening). Answer the question in the facts in 1-3 short, plain sentences, using only the facts given; keep every number exactly. If the facts do not hold the answer, say so and name the workspace page to look at. Answer in the language named in the facts. No emoji, no markdown.',
}

async function gemini(key: string, parts: unknown[], json: boolean): Promise<string> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL()}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { temperature: 0.4, ...(json && { responseMimeType: 'application/json' }) } }),
    signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok) throw new Error(`gemini ${res.status}`)
  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
  if (!text) throw new Error('gemini empty')
  return text
}

export interface PhotoVerdict {
  genuine: boolean
  duplicateOfDate?: string
  packsVisible: number
  reason: string
}
type Img = { mime: string; b64: string }

/**
 * Checks a store's WhatsApp shelf photo against its earlier ones: a real, current photo of the shelf with the product on
 * it, not a repeat (or a lightly edited copy) of an earlier day. Null when Gemini is not set up or fails; the photo then
 * waits for a person to review it.
 */
export async function verifyShelfPhoto(photo: Img, earlier: (Img & { date: string })[], products: string[], key = process.env.GEMINI_API_KEY): Promise<PhotoVerdict | null> {
  if (!key) return null
  const prompt = `You check daily shelf photos from Indian kirana stores for a shelf-trial marketplace. The FIRST image is today's photo. ${
    earlier.length ? `The next ${earlier.length} images are earlier days' photos from the same store, dated in order: ${earlier.map((e) => e.date).join(', ')}.` : 'There are no earlier photos.'
  } The products on trial: ${products.join(', ') || 'packaged snacks'}.
Decide:
- "genuine": true only if today's photo is a real, current camera photo of a store shelf showing the product packs (not a screenshot, a photo of a screen, a stock image, or unrelated).
- "duplicateOfDate": the date of an earlier photo that today's photo is the same picture as (identical, cropped, re-compressed, filtered or slightly edited), else null. A new photo of the same shelf taken on another day is NOT a duplicate: lighting, pack positions and surroundings differ.
- "packsVisible": how many packs of the trial product you can count.
- "reason": one short sentence for the store owner.
Return JSON {"genuine": boolean, "duplicateOfDate": string|null, "packsVisible": number, "reason": string}.`
  try {
    const parts = [{ text: prompt }, { inline_data: { mime_type: photo.mime, data: photo.b64 } }, ...earlier.map((e) => ({ inline_data: { mime_type: e.mime, data: e.b64 } }))]
    const o = JSON.parse(await gemini(key, parts, true)) as Record<string, unknown>
    const dup = typeof o.duplicateOfDate === 'string' && earlier.some((e) => e.date === o.duplicateOfDate) ? o.duplicateOfDate : undefined
    return { genuine: o.genuine === true, duplicateOfDate: dup, packsVisible: Math.max(0, Math.round(Number(o.packsVisible) || 0)), reason: cap(o.reason, 200) || 'Checked by Shelf AI.' }
  } catch (e) {
    console.error('photo check failed', e)
    return null
  }
}

/** One AI request. Validates the payload (it comes from the browser), calls Gemini, and shapes the answer. */
export async function runAi(raw: unknown, key = process.env.GEMINI_API_KEY): Promise<AiResult> {
  if (!key) return { status: 503, body: { error: 'no-key' } }
  const req = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const p = (req.payload && typeof req.payload === 'object' ? req.payload : {}) as Record<string, unknown>
  try {
    if (req.task === 'detect') {
      const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(cap(p.image, MAX_IMAGE + 40))
      if (!m) return { status: 400, body: { error: 'bad-image' } }
      const flavours = strings(p.flavours)
      const prompt = `You check shelf photos from Indian kirana stores. Find every individual retail pack (pouch, box, packet) of ${cap(p.productName, 80) || 'the brand'}${flavours.length ? `, flavours: ${flavours.join(', ')}` : ''}. Return JSON {"packs":[{"label": flavour name or product name, "confidence": 0-1, "box":[x,y,w,h] as fractions of the image, origin top-left]}, "fullPct": 0-100 estimate of how full the shelf section is, "note": one short sentence}. Only packs you can actually see. At most 40 packs.`
      const out = JSON.parse(await gemini(key, [{ text: prompt }, { inline_data: { mime_type: m[1], data: m[2] } }], true)) as { packs?: unknown[]; fullPct?: number; note?: string }
      const packs = (Array.isArray(out.packs) ? out.packs : []).slice(0, 40).flatMap((x) => {
        const o = x as { label?: unknown; confidence?: unknown; box?: unknown }
        const b = Array.isArray(o.box) ? o.box.map(Number) : []
        if (b.length !== 4 || b.some((n) => !Number.isFinite(n))) return []
        const [bx, by, bw, bh] = b.map((n) => Math.min(1, Math.max(0, n)))
        return [{ label: cap(o.label, 60) || 'Pack', confidence: Math.min(1, Math.max(0, Number(o.confidence) || 0)), box: [bx, by, bw, bh] }]
      })
      return { status: 200, body: { packs, fullPct: Math.min(100, Math.max(0, Math.round(Number(out.fullPct) || 0))), note: cap(out.note, 200) } }
    }
    if (req.task === 'listing') {
      const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(cap(p.image, MAX_IMAGE + 40))
      if (!m) return { status: 400, body: { error: 'bad-image' } }
      const prompt = 'This is a photo of an Indian packaged food product. Read the pack and return JSON {"name": product name without the brand, "category": short retail category, "packSize": e.g. "100 g", "mrpRs": MRP in rupees as a number if printed else your best estimate, "packWidthCm": front width estimate, "packHeightCm": height estimate, "tags": up to 5 short tags, "shelfType": best kirana shelf position (e.g. "Eye-level snack aisle", "Counter top beside billing")}.'
      const o = JSON.parse(await gemini(key, [{ text: prompt }, { inline_data: { mime_type: m[1], data: m[2] } }], true)) as Record<string, unknown>
      const n = (v: unknown, lo: number, hi: number, d: number) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : d)
      return { status: 200, body: { name: cap(o.name, 60), category: cap(o.category, 40), packSize: cap(o.packSize, 20), mrpRs: n(o.mrpRs, 1, 5000, 99), packWidthCm: n(o.packWidthCm, 4, 40, 12), packHeightCm: n(o.packHeightCm, 5, 45, 17), tags: strings(o.tags, 5), shelfType: cap(o.shelfType, 60) } }
    }
    if (req.task === 'understand') {
      const lang = cap(p.lang, 8)
      const prompt = `A kirana store owner spoke this${lang ? ` (language code ${lang})` : ''} about a shelf trial: "${cap(p.text, 500)}". Products on their shelves: ${strings(p.products).join(', ') || 'unknown'}. Rewrite it as one short English sentence in this style, keeping every number exactly: "I sold 5 packets of banana chips today", "sold 32 in total and have 16 left", "2 packets are damaged", "start a return". Return JSON {"command": "...", "confidence": 0-1}.`
      const out = JSON.parse(await gemini(key, [{ text: prompt }], true)) as { command?: string; confidence?: number }
      return { status: 200, body: { command: cap(out.command, 300), confidence: Math.min(1, Math.max(0, Number(out.confidence) || 0)) } }
    }
    if (req.task === 'translate') {
      const name = cap(p.name, 40).trim()
      const code = cap(p.code, 24).trim() || `x-${name.toLowerCase()}`
      const list = Array.isArray(p.strings) ? p.strings.filter((x): x is string => typeof x === 'string').slice(0, 300).map((x) => x.slice(0, 1000)) : []
      if (!name || !list.length) return { status: 400, body: { error: 'bad-request' } }
      const { translateStrings } = await import('./translate.js')
      return { status: 200, body: { strings: await translateStrings(list, { code, name }) } }
    }
    if (req.task === 'write') {
      const kind = cap(p.kind, 20)
      if (!WRITE_KINDS[kind]) return { status: 400, body: { error: 'bad-kind' } }
      const text = await gemini(key, [{ text: `${WRITE_KINDS[kind]}\n\nFacts:\n${cap(p.facts, 2000)}` }], false)
      return { status: 200, body: { text: text.trim().slice(0, 1200) } }
    }
    return { status: 400, body: { error: 'bad-task' } }
  } catch (e) {
    // the client falls back to its demo result on any non-200
    return { status: 502, body: { error: e instanceof Error ? e.message : 'failed' } }
  }
}
