// Translates interface text into any language with Gemini, once: every result is kept in public.ui_translations (shared
// by all accounts), so a page in Kannada costs one Gemini call the first time and none after. Used by api/ai.ts
// (task 'translate', the website) and the WhatsApp bot.
import { createHash } from 'node:crypto'
import { sb, serviceReady } from './db.js'

const MODEL = () => process.env.GEMINI_MODEL || 'gemini-2.5-flash'
const key = (s: string) => createHash('sha1').update(s).digest('hex')
const BATCH = 60
const memo = new Map<string, string>() // warm-instance cache: `${lang}\u0000${src}` -> translation

export interface Lang {
  /** BCP-47 when known (kn-IN); for a language typed by hand, x-<name> */
  code: string
  /** the language's English name, as Gemini is told it: "Kannada", "Marathi", "French" */
  name: string
}
// only the code decides: "to-en" (Arjun turning a spoken answer back into English) must still be translated
export const isEnglish = (l: Lang | null | undefined) => !l || /^en\b/i.test(l.code)

async function gemini(apiKey: string, lang: Lang, src: string[]): Promise<string[]> {
  const prompt = `Translate each string in "in" into ${lang.name} for the interface of Shelf Theory, a marketplace where food brands book trial shelves in Bengaluru kirana stores. Rules: keep placeholders like {0} {1} exactly; keep brand, store, product and person names, ₹ amounts, units, codes and IDs (like SL-4F2A) as they are; translate month and weekday names ("Nov", "Mon") into the language's own short forms; short, natural, everyday words a shop owner uses; keep the meaning and the length close; keep leading/trailing spaces. Return JSON {"out": [...]} with exactly ${src.length} strings in the same order.\n\n${JSON.stringify({ in: src })}`
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL()}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, responseMimeType: 'application/json' } }),
    signal: AbortSignal.timeout(25_000),
  })
  if (!res.ok) throw new Error(`gemini ${res.status}`)
  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
  const out = (JSON.parse(data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '{}') as { out?: unknown }).out
  if (!Array.isArray(out) || out.length !== src.length) throw new Error('gemini: wrong count')
  return out.map((s, i) => (typeof s === 'string' && s.trim() ? s : src[i]))
}

/** The strings in `lang`, in order; anything that cannot be translated comes back unchanged. */
export async function translateStrings(strings: string[], lang: Lang): Promise<string[]> {
  const apiKey = process.env.GEMINI_API_KEY
  if (isEnglish(lang) || !strings.length) return strings
  const out = strings.map((s) => memo.get(`${lang.code}\u0000${s}`) ?? null)
  let todo = [...new Set(strings.filter((_, i) => out[i] === null))]
  if (todo.length && serviceReady()) {
    const { data } = await sb().from('ui_translations').select('key, out').eq('lang', lang.code).in('key', todo.map(key))
    const hit = new Map((data ?? []).map((r: { key: string; out: string }) => [r.key, r.out]))
    for (const s of todo) if (hit.has(key(s))) memo.set(`${lang.code}\u0000${s}`, hit.get(key(s))!)
    todo = todo.filter((s) => !hit.has(key(s)))
  }
  if (todo.length && apiKey) {
    for (let i = 0; i < todo.length; i += BATCH) {
      const part = todo.slice(i, i + BATCH)
      try {
        const got = await gemini(apiKey, lang, part)
        part.forEach((s, j) => memo.set(`${lang.code}\u0000${s}`, got[j]))
        if (serviceReady()) await sb().from('ui_translations').upsert(part.map((s, j) => ({ lang: lang.code, key: key(s), src: s.slice(0, 2000), out: got[j] })))
      } catch (e) {
        console.error('translate failed', lang.code, e)
      }
    }
  }
  return strings.map((s) => memo.get(`${lang.code}\u0000${s}`) ?? s)
}

/** One message (the WhatsApp bot's replies and alerts) in the person's language. */
export async function translateText(text: string, lang: Lang | null | undefined): Promise<string> {
  if (isEnglish(lang)) return text
  return (await translateStrings([text], lang!))[0]
}
