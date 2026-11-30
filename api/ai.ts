// Vercel serverless function: POST /api/ai {task, payload}. All logic lives in server/ai.ts.
import { runAi } from '../server/ai.js'

export default async function handler(req: { method?: string; body?: unknown }, res: { status(n: number): { json(b: unknown): void } }) {
  // GET: is Gemini connected? (the client asks once, so a missing key never shows up as failed requests)
  if (req.method === 'GET') return res.status(200).json({ ready: !!process.env.GEMINI_API_KEY })
  if (req.method !== 'POST') return res.status(405).json({ error: 'post-only' })
  const body = typeof req.body === 'string' ? safeJson(req.body) : req.body
  const r = await runAi(body)
  res.status(r.status).json(r.body)
}

const safeJson = (s: string) => {
  try {
    return JSON.parse(s)
  } catch {
    return null
  }
}
