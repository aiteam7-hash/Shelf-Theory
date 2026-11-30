// One Gemini call, shared by server/ai.ts and server/translate.ts. Google retires model names over time, and a key may
// not have every model: when the chosen model answers 404, the first available "flash" model is found once (ListModels)
// and used from then on.
const BASE = 'https://generativelanguage.googleapis.com/v1beta'
// 'gemini-flash-latest' always points at Google's current Flash model, so it is tried first
const PREFERRED = ['gemini-flash-latest', 'gemini-flash-lite-latest']
let working: string | null = null

/** Another model this key can use: the newest Flash model it lists, never one that has just failed. */
async function pick(key: string, failed: Set<string>): Promise<string | null> {
  try {
    const r = await fetch(`${BASE}/models?pageSize=200`, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(10_000) })
    if (!r.ok) return null
    const list = ((await r.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] }).models ?? []
    const names = list.filter((m) => m.supportedGenerationMethods?.includes('generateContent')).map((m) => m.name.replace(/^models\//, '')).filter((n) => !failed.has(n))
    const version = (n: string) => Number(n.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0)
    const flash = names.filter((n) => /flash/.test(n) && !/image|tts|live|audio|embedding|preview|exp/.test(n)).sort((a, b) => version(b) - version(a))
    return PREFERRED.find((p) => names.includes(p)) ?? flash[0] ?? null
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
  const failed = new Set<string>()
  // a retired model answers 404 (often naming its replacement): try the named one, then the newest Flash the key lists
  for (let i = 0; i < 3 && res.status === 404; i++) {
    failed.add(model)
    const said = (await res.clone().text()).match(/use models\/([\w.-]+)/)?.[1]
    const other = said && !failed.has(said) ? said : await pick(key, failed)
    if (!other) break
    console.warn(`gemini: model ${model} not available, using ${other}`)
    model = other
    res = await call(model)
  }
  if (!res.ok) throw new Error(`gemini ${res.status} (${model}): ${(await res.text()).slice(0, 200)}`)
  working = model
  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
  if (!text) throw new Error('gemini empty')
  return text
}
