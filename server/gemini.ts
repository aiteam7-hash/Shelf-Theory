// One Gemini call, shared by server/ai.ts and server/translate.ts. Google retires model names over time (404, often
// naming the replacement) and busy models answer 503/429 at peak times: either way the call moves on to the next model
// the key can use, so a busy or retired model never leaves the site untranslated.
const BASE = 'https://generativelanguage.googleapis.com/v1beta'
// 'gemini-flash-latest' always points at Google's current Flash model, so it is tried first
const PREFERRED = ['gemini-flash-latest', 'gemini-flash-lite-latest']
let working: string | null = null
let listed: string[] | null = null

/** The Flash models this key can call, newest first (asked once per warm instance). */
async function models(key: string): Promise<string[]> {
  if (listed) return listed
  try {
    const r = await fetch(`${BASE}/models?pageSize=200`, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(10_000) })
    if (!r.ok) return []
    const list = ((await r.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] }).models ?? []
    const names = list.filter((m) => m.supportedGenerationMethods?.includes('generateContent')).map((m) => m.name.replace(/^models\//, ''))
    const version = (n: string) => Number(n.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0)
    const flash = names.filter((n) => /flash/.test(n) && !/image|tts|live|audio|embedding|preview|exp/.test(n)).sort((a, b) => version(b) - version(a))
    listed = [...PREFERRED.filter((p) => names.includes(p)), ...flash]
    return listed
  } catch {
    return []
  }
}

const RETRY = new Set([404, 429, 500, 503])

/** The text of one generateContent call. `parts` are Gemini content parts (text and inline images). */
export async function generate(key: string, parts: unknown[], opts: { json?: boolean; temperature?: number; timeoutMs?: number } = {}): Promise<string> {
  const call = async (model: string) =>
    fetch(`${BASE}/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { temperature: opts.temperature ?? 0.4, ...(opts.json && { responseMimeType: 'application/json' }) } }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 25_000),
    })
  const tried = new Set<string>()
  let model = working ?? process.env.GEMINI_MODEL ?? PREFERRED[0]
  let res = await call(model)
  for (let i = 0; i < 5 && RETRY.has(res.status); i++) {
    tried.add(model)
    const body = await res.clone().text()
    // a retired model often names its replacement ("use models/gemini-3.8-flash")
    const said = res.status === 404 ? body.match(/use models\/([\w.-]+)/)?.[1] : undefined
    const next = (said && !tried.has(said) ? said : (await models(key)).find((m) => !tried.has(m))) ?? null
    if (!next) {
      // nothing else to try: give a busy model one more chance after a short pause
      if (res.status === 404 || i > 0) break
      await new Promise((r) => setTimeout(r, 1200))
      tried.delete(model)
      res = await call(model)
      continue
    }
    console.warn(`gemini: ${model} answered ${res.status}, trying ${next}`)
    if (res.status !== 404) await new Promise((r) => setTimeout(r, 300))
    model = next
    res = await call(model)
  }
  if (!res.ok) throw new Error(`gemini ${res.status} (${model}): ${(await res.text()).slice(0, 200)}`)
  working = model
  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
  if (!text) throw new Error('gemini empty')
  return text
}
