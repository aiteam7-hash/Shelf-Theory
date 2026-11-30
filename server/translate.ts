// Translates interface text into any language with Gemini, once: every result is kept in public.ui_translations (shared
// by all accounts), so a page in Kannada costs one Gemini call the first time and none after. Used by api/ai.ts
// (task 'translate', the website) and the WhatsApp bot.
import { createHash } from 'node:crypto'
import { sb, serviceReady } from './db.js'
import { generate } from './gemini.js'

const key = (s: string) => createHash('sha1').update(s).digest('hex')
const BATCH = 40
// the script each language must be written in, so a busy model cannot answer Kannada in Hindi letters
const SCRIPTS: Record<string, string> = { hi: 'Devanagari', mr: 'Devanagari', ne: 'Devanagari', sa: 'Devanagari', kok: 'Devanagari', kn: 'Kannada', tcy: 'Kannada', te: 'Telugu', ta: 'Tamil', ml: 'Malayalam', bn: 'Bengali', as: 'Bengali-Assamese', gu: 'Gujarati', pa: 'Gurmukhi', or: 'Odia', ur: 'Urdu (Perso-Arabic, Nastaliq)', ar: 'Arabic', si: 'Sinhala' }
// Unicode blocks of the Indian scripts (and Arabic, for Urdu): text for one of them may not contain letters of another
const BLOCKS: Record<string, RegExp> = {
  Devanagari: /[ऀ-ॿ]/, Bengali: /[ঀ-৿]/, 'Bengali-Assamese': /[ঀ-৿]/, Gurmukhi: /[਀-੿]/, Gujarati: /[઀-૿]/, Odia: /[଀-୿]/,
  Tamil: /[஀-௿]/, Telugu: /[ఀ-౿]/, Kannada: /[ಀ-೿]/, Malayalam: /[ഀ-ൿ]/, Sinhala: /[඀-෿]/, Arabic: /[؀-ۿ]/, 'Urdu (Perso-Arabic, Nastaliq)': /[؀-ۿ]/,
}
/** False when a translation into, say, Kannada contains Hindi (Devanagari) letters: a mixed-up answer is not kept. */
export function rightScript(text: string, l: Lang): boolean {
  const mine = SCRIPTS[l.code.split('-')[0].toLowerCase()]
  if (!mine) return true
  return Object.values(BLOCKS).every((re) => re.source === BLOCKS[mine].source || !re.test(text))
}
const scriptOf = (l: Lang) => {
  const sc = SCRIPTS[l.code.split('-')[0].toLowerCase()]
  return sc ? ` (${sc} script)` : ''
}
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
  const prompt = `Translate each string in "in" into ${lang.name}${scriptOf(lang)}, written only in its own native script (never in another language's script, never transliterated into Latin letters), for the interface of Shelf Theory, a marketplace where food brands book trial shelves in Bengaluru kirana stores. Rules: keep placeholders like {0} {1} exactly; keep brand, store, product and person names, ₹ amounts, units, codes and IDs (like SL-4F2A) as they are; translate month and weekday names ("Nov", "Mon") into the language's own short forms; short, natural, everyday words a shop owner uses; keep the meaning and the length close; keep leading/trailing spaces. Return JSON {"out": [...]} with exactly ${src.length} strings in the same order.\n\n${JSON.stringify({ in: src })}`
  const text = await generate(apiKey, [{ text: prompt }], { json: true, temperature: 0.2 })
  const out = (JSON.parse(text || '{}') as { out?: unknown }).out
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
    // rows saved before the script check (Kannada in Hindi letters) are skipped and translated again; the new answer replaces them
    const hit = new Map((data ?? []).filter((r: { out: string }) => rightScript(r.out, lang)).map((r: { key: string; out: string }) => [r.key, r.out]))
    for (const s of todo) if (hit.has(key(s))) memo.set(`${lang.code}\u0000${s}`, hit.get(key(s))!)
    todo = todo.filter((s) => !hit.has(key(s)))
  }
  if (todo.length && apiKey) {
    const parts: string[][] = []
    for (let i = 0; i < todo.length; i += BATCH) parts.push(todo.slice(i, i + BATCH))
    // batches run side by side: a whole page comes back in about the time of one batch
    await Promise.all(
      parts.map(async (part) => {
        try {
          const got = await gemini(apiKey, lang, part)
          // keep only real translations; an answer equal to the English is asked again next time
          const done = part.map((s, j) => [s, got[j]] as const).filter(([s, t]) => t !== s && rightScript(t, lang))
          done.forEach(([s, t]) => memo.set(`${lang.code}\u0000${s}`, t))
          if (done.length && serviceReady()) await sb().from('ui_translations').upsert(done.map(([s, t]) => ({ lang: lang.code, key: key(s), src: s.slice(0, 2000), out: t })))
        } catch (e) {
          console.error('translate failed', lang.code, e)
        }
      }),
    )
  }
  return strings.map((s) => memo.get(`${lang.code}\u0000${s}`) ?? s)
}

/** One message (the WhatsApp bot's replies and alerts) in the person's language. */
export async function translateText(text: string, lang: Lang | null | undefined): Promise<string> {
  if (isEnglish(lang)) return text
  return (await translateStrings([text], lang!))[0]
}
