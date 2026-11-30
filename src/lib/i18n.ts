// Any language, per account. English is written in the code; every other language is translated by Gemini once
// (server/translate.ts, cached for everyone) and kept in this browser. `startTranslator` translates the page's text as
// React renders it, so every screen follows the account's language without per-string wiring.

export interface Lang {
  /** BCP-47 (kn-IN) for speech; x-<name> for a language typed by hand */
  code: string
  /** English name, what Gemini is told: "Kannada" */
  name: string
  /** the language's own name, for the picker */
  native?: string
}

export const ENGLISH: Lang = { code: 'en-IN', name: 'English', native: 'English' }
export const LANGS: Lang[] = [
  ENGLISH,
  { code: 'hi-IN', name: 'Hindi', native: 'हिन्दी' },
  { code: 'kn-IN', name: 'Kannada', native: 'ಕನ್ನಡ' },
  { code: 'te-IN', name: 'Telugu', native: 'తెలుగు' },
  { code: 'ta-IN', name: 'Tamil', native: 'தமிழ்' },
  { code: 'ml-IN', name: 'Malayalam', native: 'മലയാളം' },
  { code: 'mr-IN', name: 'Marathi', native: 'मराठी' },
  { code: 'bn-IN', name: 'Bengali', native: 'বাংলা' },
  { code: 'gu-IN', name: 'Gujarati', native: 'ગુજરાતી' },
  { code: 'pa-IN', name: 'Punjabi', native: 'ਪੰਜਾਬੀ' },
  { code: 'or-IN', name: 'Odia', native: 'ଓଡ଼ିଆ' },
  { code: 'ur-IN', name: 'Urdu', native: 'اردو' },
]
// languages people may type by name, with the code browsers use for their voices
const KNOWN: Record<string, string> = {
  english: 'en-IN', hindi: 'hi-IN', kannada: 'kn-IN', telugu: 'te-IN', tamil: 'ta-IN', malayalam: 'ml-IN', marathi: 'mr-IN', bengali: 'bn-IN', bangla: 'bn-IN', gujarati: 'gu-IN', punjabi: 'pa-IN', odia: 'or-IN', oriya: 'or-IN', urdu: 'ur-IN', assamese: 'as-IN', konkani: 'kok-IN', nepali: 'ne-NP', sanskrit: 'sa-IN', tulu: 'tcy-IN',
  french: 'fr-FR', german: 'de-DE', spanish: 'es-ES', portuguese: 'pt-PT', italian: 'it-IT', arabic: 'ar-SA', chinese: 'zh-CN', mandarin: 'zh-CN', japanese: 'ja-JP', korean: 'ko-KR', russian: 'ru-RU', turkish: 'tr-TR', thai: 'th-TH', indonesian: 'id-ID', malay: 'ms-MY', sinhala: 'si-LK', swahili: 'sw-KE', dutch: 'nl-NL',
}

/** A language typed by hand ("kannada", "Marathi", "Tamil please") as a Lang; null when nothing usable was typed. */
export function langFromName(typed: string): Lang | null {
  const t = typed.trim().replace(/\s+/g, ' ')
  if (!t || t.length > 40) return null
  const listed = LANGS.find((l) => l.name.toLowerCase() === t.toLowerCase() || l.native === t)
  if (listed) return listed
  const word = Object.keys(KNOWN).find((k) => t.toLowerCase().includes(k))
  const name = word ? word[0].toUpperCase() + word.slice(1) : t[0].toUpperCase() + t.slice(1)
  return { code: word ? KNOWN[word] : `x-${name.toLowerCase().replace(/[^a-z]+/g, '-')}`, name }
}
export const isEnglish = (l?: Lang | null) => !l || /^en\b/i.test(l.code)
/** Languages written right to left: the screen is mirrored for them. */
export const isRtl = (l?: Lang | null) => !!l && (/^(ur|ar|fa|he|ps|sd|ks|ug|yi|dv)\b/i.test(l.code) || /urdu|arabic|persian|farsi|hebrew|pashto|sindhi|kashmiri/i.test(l.name))

/* ---------- translation cache ---------- */
// v2: version 1 also saved failed answers (English sent back while Gemini was busy) as translations, so they stuck
const CACHE = 'shelftheory.i18n3.'
try {
  for (const k of Object.keys(localStorage)) if (/^shelftheory\.i18n2?\./.test(k)) localStorage.removeItem(k)
} catch {}
const memo = new Map<string, Map<string, string>>()
const store = (l: Lang) => {
  let m = memo.get(l.code)
  if (!m) {
    m = new Map()
    try {
      for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(`${CACHE}${l.code}`) || '{}') as Record<string, string>)) m.set(k, v)
    } catch {}
    memo.set(l.code, m)
  }
  return m
}
let saveTimer = 0
const persist = (l: Lang) => {
  window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => {
    try {
      localStorage.setItem(`${CACHE}${l.code}`, JSON.stringify(Object.fromEntries(store(l))))
    } catch {}
  }, 400)
}

/** Translates strings (cached); anything the server cannot translate comes back unchanged. */
// how many translation requests are in flight, for the "Translating…" note (LanguageRoot)
let inFlight = 0
const listeners = new Set<(n: number) => void>()
const busy = (d: number) => {
  inFlight += d
  listeners.forEach((f) => f(inFlight))
}
export const onTranslating = (f: (n: number) => void) => (listeners.add(f), () => void listeners.delete(f))

/** Translates strings (cached); anything the server cannot translate yet comes back unchanged. */
export async function translate(strings: string[], l: Lang): Promise<string[]> {
  if (isEnglish(l)) return strings
  const m = store(l)
  const todo = [...new Set(strings.filter((s) => !m.has(s)))]
  const parts: string[][] = []
  for (let i = 0; i < todo.length; i += 80) parts.push(todo.slice(i, i + 80))
  // requests run side by side, so a whole page arrives in about the time of one
  await Promise.all(
    parts.map(async (part) => {
      busy(1)
      try {
        const r = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ task: 'translate', payload: { code: l.code, name: l.name, strings: part } }), signal: AbortSignal.timeout(45_000) })
        const b = r.ok ? ((await r.json()) as { strings?: string[] }) : null
        // an answer identical to the English is a failed translation (the server sends the English back): ask again later
        if (b?.strings?.length === part.length) part.forEach((s, j) => b.strings![j] !== s && m.set(s, b.strings![j]))
      } catch {
      } finally {
        busy(-1)
      }
    }),
  )
  if (todo.length) persist(l)
  return strings.map((s) => m.get(s) ?? s)
}
export const translateOne = async (text: string, l: Lang) => (await translate([text], l))[0]

/* ---------- page translator ---------- */
// numbers become {0} {1}… so "31 sold" and "30 sold" share one translation; numbers go back in afterwards
export function template(text: string): { key: string; nums: string[] } {
  const nums: string[] = []
  const key = text.replace(/\d+(?:[.,:]\d+)*/g, (m) => `{${nums.push(m) - 1}}`)
  return { key, nums }
}
export const fill = (t: string, nums: string[]) => t.replace(/\{(\d+)\}/g, (m, i) => nums[Number(i)] ?? m)
const worth = (key: string) => /\p{L}{2,}/u.test(key.replace(/\{\d+\}/g, ''))

// every word is translated: dates ("17 Nov"), dropdown options, chart labels and image descriptions too. Only what
// people type (inputs), code, keyboard keys and anything marked translate="no" / data-i18n-skip stays as it is.
const SKIP = 'script, style, noscript, code, pre, textarea, input, kbd, [translate="no"], [data-i18n-skip], [contenteditable="true"]'
const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'] as const

/**
 * Translates the page into `l` and keeps it translated as React re-renders (a text node React rewrites in English is
 * translated again), along with the browser tab's title. Elements marked translate="no" or data-i18n-skip are left alone.
 * Returns a function that puts the English back.
 */
export function startTranslator(l: Lang, root: HTMLElement = document.body): () => void {
  if (isEnglish(l)) return () => {}
  const m = store(l)
  const original = new Map<Node | Element, string | Map<string, string>>() // text node -> English, element -> attr -> English
  const mine = new WeakMap<Node, string>() // what we last wrote, so our own writes are not taken for React's
  const waiting = new Map<string, Set<() => void>>()
  let timer = 0

  const want = (key: string, apply: () => void) => {
    let s = waiting.get(key)
    if (!s) waiting.set(key, (s = new Set()))
    s.add(apply)
    window.clearTimeout(timer)
    timer = window.setTimeout(flush, 120)
  }
  const tries = new Map<string, number>()
  let stopped = false
  const flush = async () => {
    const keys = [...waiting.keys()]
    if (!keys.length || stopped) return
    const jobs = keys.map((k) => [k, waiting.get(k)!] as const)
    waiting.clear()
    await translate(keys, l)
    for (const [k, fns] of jobs) {
      if (m.has(k)) fns.forEach((f) => f())
      else {
        // not translated yet (Gemini busy): try again a little later, a few times
        const n = (tries.get(k) ?? 0) + 1
        tries.set(k, n)
        if (n <= 4) window.setTimeout(() => fns.forEach((f) => want(k, f)), 4000 * n)
      }
    }
  }

  const doText = (n: Text) => {
    const v = n.nodeValue ?? ''
    if (mine.get(n) === v) return
    const lead = v.match(/^\s*/)![0]
    const trail = v.match(/\s*$/)![0]
    const core = v.trim()
    if (!core) return
    const { key, nums } = template(core)
    if (!worth(key)) return
    original.set(n, v)
    const apply = () => {
      const t = m.get(key)
      if (t === undefined || n.nodeValue !== v) return
      const out = lead + fill(t, nums) + trail
      mine.set(n, out)
      n.nodeValue = out
    }
    if (m.has(key)) apply()
    else want(key, apply)
  }
  const doAttrs = (el: Element) => {
    for (const a of ATTRS) {
      const v = el.getAttribute(a)
      if (!v) continue
      let orig = original.get(el) as Map<string, string> | undefined
      if (orig?.get(`w:${a}`) === v) continue
      const { key, nums } = template(v.trim())
      if (!worth(key)) continue
      if (!orig) original.set(el, (orig = new Map()))
      orig.set(a, v)
      const apply = () => {
        const t = m.get(key)
        if (t === undefined || el.getAttribute(a) !== v) return
        const out = fill(t, nums)
        orig!.set(`w:${a}`, out)
        el.setAttribute(a, out)
      }
      if (m.has(key)) apply()
      else want(key, apply)
    }
  }
  const skip = (n: Node) => {
    const el = n.nodeType === 1 ? (n as Element) : n.parentElement
    return !el || !!el.closest(SKIP)
  }
  const walk = (node: Node) => {
    if (skip(node)) return
    if (node.nodeType === 3) return doText(node as Text)
    if (node.nodeType !== 1) return
    doAttrs(node as Element)
    const tw = document.createTreeWalker(node, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      if (skip(n)) continue
      if (n.nodeType === 3) doText(n as Text)
      else doAttrs(n as Element)
    }
  }

  const obs = new MutationObserver((list) => {
    for (const r of list) {
      if (r.type === 'characterData') walk(r.target)
      else if (r.type === 'attributes') !skip(r.target) && doAttrs(r.target as Element)
      else r.addedNodes.forEach(walk)
    }
  })
  walk(root)
  obs.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] })

  // the tab title lives outside <body>
  const head = document.querySelector('title')
  let titleEn = document.title
  let titleMine = ''
  const doTitle = () => {
    if (document.title === titleMine) return
    titleEn = document.title
    const { key, nums } = template(titleEn)
    const apply = () => {
      const t = m.get(key)
      if (t === undefined || document.title !== titleEn) return
      titleMine = fill(t, nums)
      document.title = titleMine
    }
    if (m.has(key)) apply()
    else if (worth(key)) want(key, apply)
  }
  const titleObs = new MutationObserver(doTitle)
  if (head) titleObs.observe(head, { childList: true, characterData: true, subtree: true })
  doTitle()
  const prevLang = document.documentElement.lang
  document.documentElement.lang = l.code.startsWith('x-') ? 'und' : l.code

  return () => {
    stopped = true
    obs.disconnect()
    titleObs.disconnect()
    if (document.title === titleMine) document.title = titleEn
    window.clearTimeout(timer)
    for (const [n, v] of original) {
      if (typeof v === 'string') {
        if (mine.get(n) === (n as Text).nodeValue) (n as Text).nodeValue = v
      } else for (const [a, val] of v) if (!a.startsWith('w:') && (n as Element).getAttribute(a) === v.get(`w:${a}`)) (n as Element).setAttribute(a, val)
    }
    document.documentElement.lang = prevLang || 'en-IN'
  }
}
