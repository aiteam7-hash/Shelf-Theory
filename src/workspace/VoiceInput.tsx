import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Mic, Square } from 'lucide-react'
import { canListen, listen } from '../onboard/voice'
import { understand, type Lang, type Source } from '../lib/ai'
import { cn } from '../lib/utils'

const LANGS: { id: Lang; label: string }[] = [
  { id: 'en-IN', label: 'English' },
  { id: 'hi-IN', label: 'हिंदी' },
  { id: 'kn-IN', label: 'ಕನ್ನಡ' },
]
const BARS = 28

export interface Heard {
  said: string
  command: string
  confidence: number
  lang: Lang
  source: Source
}

/**
 * Speak instead of typing: a live waveform from the microphone, the words appearing as they are recognised, then the
 * sentence turned into an assistant command (Gemini when connected, a keyword table otherwise) and handed to `onCommand`.
 */
export function VoiceInput({ products, onCommand }: { products: string[]; onCommand: (h: Heard) => void }) {
  const reduce = useReducedMotion()
  const [lang, setLang] = useState<Lang>('en-IN')
  const [state, setState] = useState<'idle' | 'listening' | 'thinking'>('idle')
  const [words, setWords] = useState<string[]>([])
  const [error, setError] = useState('')
  const bars = useRef<(HTMLSpanElement | null)[]>([])
  const stopAll = useRef<() => void>(() => {})

  useEffect(() => () => stopAll.current(), [])

  const start = async () => {
    setError('')
    setWords([])
    setState('listening')
    // the waveform: the mic level per frequency band, drawn as bar heights (transform only)
    let stream: MediaStream | null = null
    let ctx: AudioContext | null = null
    let raf = 0
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      ctx = new AudioContext()
      const an = ctx.createAnalyser()
      an.fftSize = 128
      an.smoothingTimeConstant = 0.7
      ctx.createMediaStreamSource(stream).connect(an)
      const data = new Uint8Array(an.frequencyBinCount)
      const draw = () => {
        an.getByteFrequencyData(data)
        for (let i = 0; i < BARS; i++) {
          const v = data[2 + i] / 255
          const el = bars.current[i]
          if (el) el.style.transform = `scaleY(${reduce ? 0.3 + v * 0.3 : Math.max(0.08, v)})`
        }
        raf = requestAnimationFrame(draw)
      }
      draw()
    } catch {
      setError('Microphone permission was blocked. Allow it in the browser, or type instead.')
      setState('idle')
      return
    }
    const rec = listen((t) => setWords(t.split(/\s+/).filter(Boolean)), lang)
    const cleanup = () => {
      cancelAnimationFrame(raf)
      stream?.getTracks().forEach((t) => t.stop())
      void ctx?.close()
      rec.stop()
    }
    stopAll.current = cleanup
    let said = ''
    let failed = false
    try {
      said = await rec.done
    } catch (e) {
      failed = true
      setError(e instanceof Error ? e.message : 'Voice input failed.')
    }
    cleanup()
    if (!said.trim()) {
      setState('idle')
      if (!failed) setError('Nothing heard. Tap the mic and speak, or type instead.')
      return
    }
    setState('thinking')
    const r = await understand(said, lang, products)
    setState('idle')
    onCommand({ said, command: r.data.command, confidence: r.data.confidence, lang, source: r.source })
  }

  if (!canListen())
    return <p className="hint">Voice needs Chrome or Edge. You can type below.</p>

  return (
    <div className="voice">
      <div className="voice-row">
        <div className="voice-langs" role="radiogroup" aria-label="Language you will speak">
          {LANGS.map((l) => (
            <button key={l.id} type="button" role="radio" aria-checked={lang === l.id} className={cn(lang === l.id && 'on')} onClick={() => setLang(l.id)} disabled={state !== 'idle'}>
              {l.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={cn('voice-mic', state === 'listening' && 'is-on')}
          onClick={() => (state === 'listening' ? stopAll.current() : state === 'idle' && void start())}
          aria-label={state === 'listening' ? 'Stop listening' : 'Speak your update'}
          disabled={state === 'thinking'}
        >
          {state === 'listening' ? <Square size={16} aria-hidden /> : <Mic size={18} aria-hidden />}
        </button>
      </div>
      <AnimatePresence>
        {state !== 'idle' && (
          <motion.div className="voice-live" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
            <div className={cn('voice-wave', state === 'thinking' && 'is-thinking')} aria-hidden="true">
              {Array.from({ length: BARS }, (_, i) => (
                <span key={i} ref={(el) => void (bars.current[i] = el)} />
              ))}
            </div>
            <p className="voice-words" aria-live="polite">
              {words.length === 0 && state === 'listening' && <span className="muted">Listening…</span>}
              {words.map((w, i) => (
                <motion.span key={`${i}-${w}`} initial={reduce ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
                  {w}{' '}
                </motion.span>
              ))}
              {state === 'thinking' && <span className="muted"> · understanding…</span>}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
      {error && <p className="err">{error}</p>}
    </div>
  )
}
