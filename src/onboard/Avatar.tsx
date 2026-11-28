import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { speakingNow, visemes, type Viseme } from './voice'

type Mode = 'idle' | 'speaking' | 'listening'

// mouth half-width and opening for each shape, in viewBox units around the mouth centre
const SHAPE: Record<Viseme, [number, number]> = { closed: [9, 0.7], small: [8, 2.6], open: [9, 5.5], wide: [11.5, 3.6], round: [5.5, 4.6] }
const MX = 80
const MY = 101
const mouth = (v: Viseme) => {
  const [w, h] = SHAPE[v]
  const y = MY - 0.6 // corners sit a touch higher: a resting smile
  return `M${MX - w} ${y}C${MX - w * 0.6} ${MY - h * 0.9} ${MX + w * 0.6} ${MY - h * 0.9} ${MX + w} ${y}C${MX + w * 0.6} ${MY + h * 1.3} ${MX - w * 0.6} ${MY + h * 1.3} ${MX - w} ${y}Z`
}
// a syllable-like loop for voices that send no word boundaries (Google's network voices in Chrome)
const RHYTHM: Viseme[] = ['small', 'open', 'open', 'small', 'closed', 'wide', 'wide', 'small', 'round', 'round', 'small', 'closed']
const STEP = 70 // ms per mouth shape: about 14 a second, the pace of connected speech

/**
 * Arjun, drawn: head and shoulders that breathe, blink, tilt an ear when listening, and move their lips while speaking.
 * `cue` is filled with a function the speaker calls with each word as the voice reaches it.
 */
export function Avatar({ mode, blocked, cue }: { mode: Mode; blocked: boolean; cue: RefObject<((word: string) => void) | null> }) {
  const reduce = useReducedMotion()
  const [shape, setShape] = useState<Viseme>('closed')
  const [blink, setBlink] = useState(false)
  const clip = useId()

  const queue = useRef<Viseme[]>([])
  const lastCue = useRef(0)
  useEffect(() => {
    cue.current = (word) => {
      queue.current = visemes(word)
      lastCue.current = performance.now()
    }
    return () => {
      cue.current = null
    }
  }, [cue])

  useEffect(() => {
    queue.current = []
    setShape('closed')
    if (mode !== 'speaking') return
    const since = performance.now()
    let n = 0
    const t = window.setInterval(() => {
      let v: Viseme = 'closed'
      const next = queue.current.shift()
      if (next) v = next
      // no word for a while but the engine is talking: the voice sends no boundaries, so keep a rhythm
      else if (performance.now() - Math.max(since, lastCue.current) > 600 && speakingNow()) v = RHYTHM[n++ % RHYTHM.length]
      // reduced motion: lips only part a little
      setShape(reduce && v !== 'closed' ? 'small' : v)
    }, reduce ? STEP * 2 : STEP)
    return () => window.clearInterval(t)
  }, [mode, reduce])

  useEffect(() => {
    if (reduce) return
    let t = 0
    const blinkOnce = (then: () => void) => {
      setBlink(true)
      t = window.setTimeout(() => {
        setBlink(false)
        then()
      }, 120)
    }
    const loop = () => {
      t = window.setTimeout(() => blinkOnce(() => {
        if (Math.random() < 0.18) t = window.setTimeout(() => blinkOnce(loop), 160) // now and then a double blink
        else loop()
      }), 2200 + Math.random() * 3400)
    }
    loop()
    return () => {
      window.clearTimeout(t)
      setBlink(false)
    }
  }, [reduce])

  const d = mouth(shape)
  const lip = { duration: reduce ? 0 : 0.07, ease: 'easeOut' } as const
  const lid = { duration: 0.06 } as const
  const state = mode === 'idle' && blocked ? 'blocked' : mode

  return (
    <svg className="av" data-state={state} viewBox="0 0 160 160" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={`${clip}f`}>
          <circle cx="80" cy="80" r="80" />
        </clipPath>
        <clipPath id={`${clip}m`}>
          <motion.path initial={false} animate={{ d }} transition={lip} />
        </clipPath>
        <radialGradient id={`${clip}g`} cx="50%" cy="38%" r="70%">
          <stop offset="0" stopColor="#F4EFE6" />
          <stop offset="1" stopColor="#DDD3C4" />
        </radialGradient>
      </defs>
      <circle cx="80" cy="80" r="80" fill={`url(#${clip}g)`} />
      <g clipPath={`url(#${clip}f)`}>
        {/* drawn on an 80 x 160 grid, then set a little larger and lower in the frame */}
        <g transform="translate(-8 6) scale(1.1)">
        <g className="av-figure">
          {/* shoulders: an overshirt with a small badge */}
          <path d="M8 168C10 138 32 123 60 118L100 118C128 123 150 138 152 168Z" fill="#3B342E" />
          <path d="M66 118L80 137L94 118Z" fill="#9C6A48" />
          <path d="M60 118L80 139L70 147L54 123ZM100 118L80 139L90 147L106 123Z" fill="#2E2823" />
          <rect x="104" y="137" width="14" height="9" rx="1.5" fill="#B8381F" />
          <path d="M106.5 140H112M106.5 143H115" stroke="#F4EFE6" strokeWidth="1.1" strokeLinecap="round" opacity=".75" />
          {/* neck, shaded under the jaw */}
          <path d="M68 100H92V126C88 131 72 131 68 126Z" fill="#A9734F" />
          <path d="M68 108C74 114 86 114 92 108V100H68Z" fill="#8E5E3E" opacity=".55" />

          <g className="av-head">
            <ellipse cx="49" cy="80" rx="6" ry="9" fill="#A9734F" />
            <ellipse cx="111" cy="80" rx="6" ry="9" fill="#A9734F" />
            <path d="M50 77Q48 80 50.5 84M110 77Q112 80 109.5 84" fill="none" stroke="#8E5E3E" strokeWidth="1.4" strokeLinecap="round" />
            <path d="M80 34C102 34 112 50 112 74C112 98 98 114 80 114C62 114 48 98 48 74C48 50 58 34 80 34Z" fill="#B57E58" />
            {/* a soft shadow down the far side of the face */}
            <path d="M104 52C110 60 112 68 112 74C112 98 98 114 80 114C94 108 104 94 105 74C105.5 64 105 58 104 52Z" fill="#8E5E3E" opacity=".22" />
            <path d="M49 72C46 44 62 29 82 29C102 29 115 42 112 72C110 61 106 53 98 49C88 44 72 46 62 50C56 53 51 61 49 72Z" fill="#2A201B" />
            <path d="M62 37Q76 33 94 37" fill="none" stroke="#45362D" strokeWidth="1.6" strokeLinecap="round" opacity=".7" />
            <circle cx="61" cy="90" r="6" fill="#C9745A" opacity=".18" />
            <circle cx="99" cy="90" r="6" fill="#C9745A" opacity=".18" />
            <g className="av-brows" fill="none" stroke="#2A201B" strokeWidth="2.6" strokeLinecap="round">
              <path d="M60 65Q66 61 72 64" />
              <path d="M88 64Q94 61 100 65" />
            </g>
            <g fill="#231A15">
              <motion.ellipse cx="66" cy="74" rx="3.2" initial={false} animate={{ ry: blink ? 0.35 : 3.6 }} transition={lid} />
              <motion.ellipse cx="94" cy="74" rx="3.2" initial={false} animate={{ ry: blink ? 0.35 : 3.6 }} transition={lid} />
            </g>
            {!blink && (
              <g fill="#fff" opacity=".85">
                <circle cx="67.2" cy="72.8" r=".9" />
                <circle cx="95.2" cy="72.8" r=".9" />
              </g>
            )}
            <path d="M80.5 79Q78 86 79.5 89.5M76.5 90.5Q80 92.5 83.5 90.5" fill="none" stroke="#8E5E3E" strokeWidth="1.7" strokeLinecap="round" />
            <g clipPath={`url(#${clip}m)`}>
              <rect x="66" y="88" width="28" height="26" fill="#5B2A20" />
              <rect x="70" y={MY - 14} width="20" height="12.5" rx="2" fill="#F4EEE6" />
            </g>
            <motion.path initial={false} animate={{ d }} transition={lip} fill="none" stroke="#7A3A2C" strokeWidth="1.3" strokeLinejoin="round" />
            {/* sound reaching the ear while listening */}
            <g className="av-waves" fill="none" stroke="#4FA07A" strokeWidth="2.4" strokeLinecap="round">
              <path d="M121 73Q125 80 121 87" />
              <path d="M127 68Q133 80 127 92" />
              <path d="M133 63Q141 80 133 97" />
            </g>
          </g>
        </g>
        </g>
      </g>
    </svg>
  )
}
