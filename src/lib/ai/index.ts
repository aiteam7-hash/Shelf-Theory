// The one place the UI asks for AI. Each call tries Gemini through /api/ai (server/ai.ts holds the key) and falls back
// to a demo result when there is no GEMINI_API_KEY or the call fails. Every result says which it is (`source`), so the
// UI can label demo output honestly. Scores and alerts that need no model live in ./signals.
import { normalizeCommand, type Lang } from './lang'
import { setThinking } from './busy'

export type Source = 'gemini' | 'demo'
export interface Ai<T> {
  data: T
  source: Source
}
export * from './signals'
export * from './plan'
export { setThinking, useThinking } from './busy'
export type { Lang } from './lang'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** Demo answers wait a little, like a real model would, so the live UI behaves the same. */
const think = (min = 450, max = 1100) => sleep(min + Math.random() * (max - min))

// asked once per visit, shared by every caller: is Gemini connected on the server?
let ready: Promise<boolean> | null = null
export const aiReady = () =>
  (ready ??= fetch('/api/ai', { signal: AbortSignal.timeout(8000) })
    .then((r) => (r.ok ? r.json() : { ready: false }))
    .then((j: { ready?: boolean }) => !!j.ready)
    .catch(() => false))

async function call<T>(task: 'detect' | 'understand' | 'write' | 'listing', payload: object): Promise<T | null> {
  if (!(await aiReady())) return null
  try {
    const res = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ task, payload }), signal: AbortSignal.timeout(25_000) })
    return res.ok ? ((await res.json()) as T) : null
  } catch {
    return null
  }
}

/* ---------- shelf photo detection ---------- */
export interface Box {
  label: string
  confidence: number
  /** x, y, w, h as fractions of the photo */
  box: [number, number, number, number]
}
export interface Detection {
  packs: Box[]
  fullPct: number
  note: string
}

const seeded = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32)
const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7)

/** Demo detection: the booked number of packs laid out along the shelf band, labelled with the booked flavours. */
export function demoDetection(ctx: { seed: string; flavours: string[]; expected: number; fullPct: number }): Detection {
  const rnd = seeded(hash(ctx.seed))
  const n = Math.max(1, Math.min(24, ctx.expected))
  const rows = n > 8 ? 2 : 1
  const perRow = Math.ceil(n / rows)
  const packs: Box[] = []
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / perRow)
    const c = i % perRow
    const w = 0.7 / perRow
    packs.push({
      label: ctx.flavours[i % ctx.flavours.length] || 'Pack',
      confidence: 0.84 + rnd() * 0.14,
      box: [0.15 + c * w + w * 0.08, 0.3 + r * 0.26 + rnd() * 0.03, w * 0.84, 0.22],
    })
  }
  return { packs, fullPct: ctx.fullPct, note: 'Demo result: packs placed from the booking, not read from the photo.' }
}

export async function detectPacks(image: string, ctx: { seed: string; productName: string; flavours: string[]; expected: number; fullPct: number }): Promise<Ai<Detection>> {
  const real = await call<Detection>('detect', { image, productName: ctx.productName, flavours: ctx.flavours })
  if (real) return { data: real, source: 'gemini' }
  await think(900, 1600)
  return { data: demoDetection(ctx), source: 'demo' }
}

/* ---------- voice: what the store owner said, as a command the assistant understands ---------- */
export async function understand(text: string, lang: Lang, products: string[]): Promise<Ai<{ command: string; confidence: number }>> {
  const real = await call<{ command: string; confidence: number }>('understand', { text, lang, products })
  if (real?.command) return { data: real, source: 'gemini' }
  await think(250, 600)
  const command = normalizeCommand(text, lang)
  return { data: { command, confidence: lang === 'en-IN' ? 0.9 : 0.7 }, source: 'demo' }
}

/* ---------- text: pitches, reasoning, dispute summaries, insights ---------- */
export type WriteKind = 'pitch' | 'reasoning' | 'dispute' | 'insight' | 'match' | 'description' | 'plan' | 'tagline' | 'chat'
/** Gemini writes from `facts`; without it, `fallback` (a sentence built from the same facts) is used. */
export async function write(kind: WriteKind, facts: string, fallback: string): Promise<Ai<string>> {
  setThinking(true)
  try {
    const real = await call<{ text: string }>('write', { kind, facts })
    if (real?.text) return { data: real.text, source: 'gemini' }
    await think()
    return { data: fallback, source: 'demo' }
  } finally {
    setThinking(false)
  }
}

/* ---------- photo to listing ---------- */
export interface Listing {
  name: string
  category: string
  packSize: string
  mrpRs: number
  packWidthCm: number
  packHeightCm: number
  tags: string[]
  shelfType: string
}
const CATS: [RegExp, string, string][] = [
  [/banana|chips|crisp|wafer/, 'Chips', 'Eye-level snack aisle'],
  [/namkeen|mixture|bhujia|chana/, 'Namkeen', 'Entrance rack'],
  [/cookie|biscuit|choco|oat|ragi|millet/, 'Cookies', 'Counter top beside billing'],
  [/sweet|mithai|ladoo|chikki|jaggery/, 'Sweets', 'Counter top beside billing'],
  [/tea|coffee|masala|spice/, 'Pantry', 'Middle shelf, staples aisle'],
]
/** Demo listing: name and category from the file name, pack size and shape from the image; nothing is read from the pack. */
export function demoListing(fileName: string, aspect: number): Listing {
  const words = fileName.replace(/\.[a-z0-9]+$/i, '').replace(/[_\-]+/g, ' ').replace(/\b(img|dsc|photo|image|final|copy|\d+)\b/gi, ' ').trim().toLowerCase()
  const hit = CATS.find(([re]) => re.test(words))
  const name = words ? words.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\s+/g, ' ') : 'New product'
  const tall = aspect < 0.9
  return {
    name,
    category: hit?.[1] ?? 'Snacks',
    packSize: tall ? '150 g' : '100 g',
    mrpRs: hit?.[1] === 'Sweets' ? 149 : 99,
    packWidthCm: tall ? 12 : 15,
    packHeightCm: tall ? 18 : 11,
    tags: [...new Set([hit?.[1]?.toLowerCase(), tall ? 'pouch' : 'box', ...words.split(' ').filter((w) => w.length > 3)].filter(Boolean) as string[])].slice(0, 5),
    shelfType: hit?.[2] ?? 'Eye-level snack aisle',
  }
}
export async function listingFromPhoto(image: string, fileName: string, aspect: number): Promise<Ai<Listing>> {
  setThinking(true)
  try {
    const real = await call<Listing>('listing', { image })
    if (real?.name) return { data: real, source: 'gemini' }
    await think(1100, 1700)
    return { data: demoListing(fileName, aspect), source: 'demo' }
  } finally {
    setThinking(false)
  }
}
