// One Gemini call, shared by server/ai.ts and server/translate.ts. Google retires model names over time, and a key may
// not have every model: when the chosen model answers 404, the first available "flash" model is found once (ListModels)
// and used from then on.
const BASE = 'https://generativelanguage.googleapis.com/v1beta'
const PREFERRED = ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-2.5-flash-lite', 'gemini-2.0-flash']
let working: string | null = null

async function pick(key: string): Promise<string | null> {
  try {
    const r = await fetch(`${BASE}/models?pageSize=200`, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(10_000) })
    if (!r.ok) return null
    const list = ((await r.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] }).models ?? []
    const names = list.filter((m) => m.supportedGenerationMethods?.includes('generateContent')).map((m) => m.name.replace(/^models\//, ''))
    return PREFERRED.find((p) => names.includes(p)) ?? names.find((n) => /flash/.test(n) && !/image|tts|live|audio|embedding/.test(n)) ?? names[0] ?? null
  } catch {
    return null
  }
}

/** The text of one generateContent call. `parts` are Gemini content parts (text and inline images). */
export async function generate(key: string, parts: unknown[], opts: { json?: boolean; temperature?: number; timeoutMs?: number } = {}): Promise<string> {
  const call = async (model: string) =>
    fetch(`${BASE}/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { temperature: opts.temperature ?? 0.4, ...(opts.json && { responseMimeType: 'application/json' }) } }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 25_000),
    })
  let model = working ?? process.env.GEMINI_MODEL ?? PREFERRED[0]
  let res = await call(model)
  if (res.status === 404) {
    const other = await pick(key)
    if (other && other !== model) {
      console.warn(`gemini: model ${model} not found, using ${other}`)
      model = other
      res = await call(model)
    }
  }
  if (!res.ok) throw new Error(`gemini ${res.status} (${model}): ${(await res.text()).slice(0, 200)}`)
  working = model
  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
  if (!text) throw new Error('gemini empty')
  return text
}
