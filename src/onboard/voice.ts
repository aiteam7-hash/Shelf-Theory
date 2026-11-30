// The guide's voice: the browser's own speech synthesis with a male voice, and speech recognition for answers.
// Both are built into Chrome and Edge; Firefox and Safari have synthesis but not recognition, so typing always works.

// Best first: natural Indian-English male voices (Edge), then Google's male voice (Chrome), then common male system voices.
const MALE = [/Prabhat/i, /Ravi/i, /Hemant/i, /Google UK English Male/i, /Guy|Ryan|Christopher|Eric|Andrew|Brian|Davis|Roger|Steffan/i, /David|Mark|George|James/i, /Daniel|Alex|Fred|Aaron|Arthur|Rishi/i, /\bmale\b/i]
const FEMALE = /female|zira|hazel|susan|heera|swara|neerja|kalpana|samantha|victoria|karen|moira|tessa|fiona|veena|aria|jenny|sonia|libby|natasha|google us english$/i

let picked: SpeechSynthesisVoice | null | undefined
let live: SpeechSynthesisUtterance | null = null
const synth = () => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null)

/** Voices load asynchronously in Chrome; resolves once they are there (or after 1.5 s). */
function voices(): Promise<SpeechSynthesisVoice[]> {
  const s = synth()
  if (!s) return Promise.resolve([])
  const now = s.getVoices()
  if (now.length) return Promise.resolve(now)
  return new Promise((res) => {
    const t = window.setTimeout(() => res(s.getVoices()), 1500)
    s.addEventListener('voiceschanged', () => {
      window.clearTimeout(t)
      res(s.getVoices())
    }, { once: true })
  })
}

export function pickMale(list: Pick<SpeechSynthesisVoice, 'name' | 'lang'>[]) {
  const english = list.filter((v) => /^en/i.test(v.lang))
  for (const re of MALE) {
    const v = english.find((x) => re.test(x.name) && !FEMALE.test(x.name))
    if (v) return { voice: v, male: true }
  }
  // no voice is labelled male: take an English one that is not known to be female, and lower the pitch
  return { voice: english.find((x) => !FEMALE.test(x.name)) ?? english[0] ?? null, male: false }
}

let lowPitch = false
async function voice() {
  if (picked !== undefined) return picked
  const r = pickMale(await voices())
  picked = (r.voice as SpeechSynthesisVoice) ?? null
  lowPitch = !r.male
  return picked
}

/** A voice that speaks `lang` (kn-IN, hi-IN…): a male one when the browser has it; null when it has none for that language. */
export function pickFor(list: Pick<SpeechSynthesisVoice, 'name' | 'lang'>[], lang: string) {
  const base = lang.split('-')[0].toLowerCase()
  const same = list.filter((v) => v.lang.toLowerCase().replace('_', '-').split('-')[0] === base)
  if (!same.length) return null
  const exact = same.filter((v) => v.lang.toLowerCase().replace('_', '-') === lang.toLowerCase())
  const pool = exact.length ? exact : same
  for (const re of MALE) {
    const v = pool.find((x) => re.test(x.name) && !FEMALE.test(x.name))
    if (v) return { voice: v, male: true }
  }
  return { voice: pool.find((x) => !FEMALE.test(x.name)) ?? pool[0], male: false }
}
/** True when this browser has a voice for `lang`; otherwise speech falls back to the English voice. */
export async function hasVoiceFor(lang: string) {
  return /^en/i.test(lang) || !!pickFor(await voices(), lang)
}

export const canSpeak = () => !!synth()
export const voiceName = async () => (await voice())?.name ?? null

/**
 * Speaks and resolves when done: true if it was heard, false if the browser blocked it (no click on the page yet)
 * or has no voice. `onWord` gets the character index and the word as each word starts, for live captions and lip-sync.
 */
export async function speak(text: string, onWord?: (i: number, word: string) => void, lang = 'en-IN'): Promise<boolean> {
  const s = synth()
  if (!s) return false
  const other = /^en/i.test(lang) ? null : pickFor(await voices(), lang)
  const v = other ? (other.voice as SpeechSynthesisVoice) : await voice()
  const low = other ? !other.male : lowPitch
  // Chrome can silently drop an utterance queued in the same tick as cancel(): cancel only when needed, then let it settle
  if (s.speaking || s.pending) {
    s.cancel()
    await new Promise((r) => window.setTimeout(r, 80))
  }
  return new Promise((res) => {
    const u = new SpeechSynthesisUtterance(text)
    // Chrome drops end events for utterances it has garbage-collected: hold on to it until it is done
    live = u
    if (v) u.voice = v
    u.lang = other ? v!.lang : /^en/i.test(lang) ? (v?.lang ?? 'en-IN') : lang
    u.rate = 1
    u.volume = 1
    u.pitch = low ? 0.8 : 1
    let started = false
    let finished = false
    const done = (heard = started) => {
      if (finished) return
      finished = true
      window.clearInterval(watch)
      window.clearTimeout(cap)
      window.clearTimeout(gate)
      if (live === u) live = null
      res(heard)
    }
    u.onstart = () => (started = true)
    u.onboundary = (e) => {
      started = true
      if (e.name === 'word') onWord?.(e.charIndex, wordAt(text, e.charIndex))
    }
    u.onend = () => done(true)
    // 'not-allowed': Chrome and Edge refuse speech until the visitor has clicked or tapped the page
    u.onerror = (e) => done(e.error === 'interrupted' || e.error === 'canceled' ? started : false)
    // backups when no end event comes: the engine has gone quiet, or far longer than the words could take
    const watch = window.setInterval(() => {
      if (s.speaking) started = true
      else if (started && !s.pending) done()
      // Google's network voices stop after ~15 s unless nudged; local voices must not be paused
      if (/Google/.test(v?.name ?? '') && s.speaking) (s.pause(), s.resume())
    }, 400)
    const cap = window.setTimeout(() => done(), 4000 + text.split(/\s+/).length * 600)
    // nothing audible after 2.5 s: treat as blocked rather than make the visitor wait in silence
    const gate = window.setTimeout(() => {
      if (!started && !s.speaking) {
        s.cancel()
        done(false)
      }
    }, 2500)
    s.speak(u)
  })
}

/** The word that starts at (or just after) a boundary's character index. */
export const wordAt = (text: string, i: number) => text.slice(i).match(/[\p{L}\p{N}'’]+(?:[.,]\p{N}+)*/u)?.[0] ?? ''

/** True while the engine is actually making sound (false when the browser blocked it). */
export const speakingNow = () => !!synth()?.speaking

export type Viseme = 'closed' | 'small' | 'open' | 'wide' | 'round'

/** Mouth shapes for a word, from its letters: lips together on m/b/p, open on a, wide on e/i/y, round on o/u/w. */
export function visemes(word: string): Viseme[] {
  const out: Viseme[] = []
  const push = (v: Viseme) => out[out.length - 1] !== v && out.push(v)
  for (const ch of word.toLowerCase()) {
    if (/[mbp]/.test(ch)) push('closed')
    else if (ch === 'a') push('open')
    else if (/[eiy]/.test(ch)) push('wide')
    else if (/[ouw]/.test(ch)) push('round')
    else if (/[a-z]/.test(ch)) push('small')
  }
  if (out.length) return out
  // digits and symbols are read out as whole words ("6,500"): a syllable per digit, up to four
  const digits = Math.min(4, word.replace(/\D/g, '').length || 1)
  return Array.from({ length: digits * 2 }, (_, i): Viseme => (i % 2 ? 'small' : 'open'))
}

export const stopSpeaking = () => {
  live = null
  synth()?.cancel()
}

type Rec = { lang: string; interimResults: boolean; maxAlternatives: number; continuous: boolean; start(): void; stop(): void; abort(): void; onresult: ((e: any) => void) | null; onerror: ((e: any) => void) | null; onend: (() => void) | null }
const RecCtor = () => (typeof window === 'undefined' ? null : ((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition ?? null)) as (new () => Rec) | null
export const canListen = () => !!RecCtor()

/** Listens for one answer. `onPartial` streams words as they are heard; resolves with the final text ('' on silence). */
export function listen(onPartial: (t: string) => void, lang = 'en-IN'): { done: Promise<string>; stop: () => void } {
  const C = RecCtor()
  if (!C) return { done: Promise.resolve(''), stop: () => {} }
  const r = new C()
  r.lang = lang
  r.interimResults = true
  r.maxAlternatives = 1
  r.continuous = false
  let text = ''
  const done = new Promise<string>((res, rej) => {
    r.onresult = (e: any) => {
      text = Array.from(e.results as ArrayLike<any>).map((x: any) => x[0].transcript).join(' ').trim()
      onPartial(text)
    }
    r.onerror = (e: any) => (e.error === 'no-speech' || e.error === 'aborted' ? res(text) : rej(new Error(e.error === 'not-allowed' ? 'Microphone permission was blocked.' : `Voice input failed (${e.error}).`)))
    r.onend = () => res(text)
  })
  r.start()
  return { done, stop: () => r.stop() }
}
