import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Camera, Check, Mic, MicOff, Send, Volume2, VolumeX } from 'lucide-react'
import { useStore } from '../lib/store'
import { saveProduct, saveShelf } from '../lib/actions'
import { downscale } from '../components/ui'
import { photoSrc } from '../lib/photos'
import { BRAND, STORE, applyStoreAnswers, brandAbout, brandProduct, matchOption, storeShelf, summary, type Answers, type Ask } from './script'
import { canListen, canSpeak, hasVoiceFor, listen, speak, stopSpeaking } from './voice'
import { ENGLISH, isEnglish, isRtl, translate, type Lang } from '../lib/i18n'
import { LanguagePicker, useSetLang } from '../components/Language'
import { STEPS, Tour } from './Tour'
import { Avatar } from './Avatar'
import { REPLAY, clearOnboarding, onboardingPending } from './flag'
import './onboard.css'

type Role = 'supplier' | 'retailer'
type Msg = { from: 'agent' | 'you'; text: string; list?: string[]; photo?: string }
type Mode = 'idle' | 'speaking' | 'listening'
const AGENT = 'Arjun'

// every word on Arjun's screen, translated in one go when a language is picked, so the whole screen switches at once
const UI = ['Speaking', 'Listening…', 'Tap to hear me', 'Your turn', 'Voice off', 'Voice on', 'Ready', 'Skip setup', 'Shelf Theory guide', 'Tap to hear Arjun', 'Your browser keeps pages silent until you tap once. Or just type your answers.', 'Take or choose a photo', 'Add it later', 'Or type your answer', 'Done', 'Set it up', 'Start over', 'Setting up…', 'Your answer', 'Answer by voice', 'Stop listening', 'Send', 'Shelf photo', 'I’ll add it later', 'Next', 'Back', 'Finish', 'Skip tour']
function arjunStrings(script: Ask[], role: Role) {
  const out = [...UI]
  for (const q of script) {
    out.push(q.say)
    if (q.kind === 'text') out.push(q.placeholder)
    if (q.kind === 'choice' || q.kind === 'multi') out.push(...q.options)
  }
  for (const s of STEPS[role]) out.push(s.title, s.body)
  return out
}

/** Mounted by the workspace shell: the voice guide, then the tour, once per new account. */
export function Onboarding({ accountId, role, name, businessId, business, needsSetup }: { accountId: string; role: Role; name: string; businessId: string; business: string; needsSetup: boolean }) {
  const [stage, setStage] = useState<'chat' | 'tour' | 'done'>(() => (onboardingPending(accountId, needsSetup) ? 'chat' : 'done'))
  const [run, setRun] = useState(0) // a replay remounts the agent from the greeting
  useEffect(() => {
    const again = () => {
      setRun((n) => n + 1)
      setStage('chat')
    }
    window.addEventListener(REPLAY, again)
    return () => window.removeEventListener(REPLAY, again)
  }, [])
  const clear = () => clearOnboarding(accountId)
  const [voiceOn, setVoiceOn] = useState(false)
  if (stage === 'done') return null
  if (stage === 'tour')
    return (
      <Tour
        role={role}
        voice={voiceOn}
        onDone={() => {
          clear()
          setStage('done')
        }}
      />
    )
  return (
    <Agent
      key={run}
      role={role}
      name={name}
      businessId={businessId}
      business={business}
      onDone={(v) => {
        setVoiceOn(v)
        setStage('tour')
      }}
      onSkip={() => {
        stopSpeaking()
        clear()
        setStage('done')
      }}
    />
  )
}

function Agent({ role, name, businessId, business, onDone, onSkip }: { role: Role; name: string; businessId: string; business: string; onDone: (voice: boolean) => void; onSkip: () => void }) {
  const { run, lang } = useStore()
  const setAccountLang = useSetLang()
  const script: Ask[] = role === 'supplier' ? BRAND : STORE
  // the first question is the language; everything after is said, shown and understood in it
  const [chosen, setChosen] = useState(false)
  const langRef = useRef<Lang>(lang ?? ENGLISH)
  const [voiceNote, setVoiceNote] = useState('')
  const first = name.split(' ')[0] || 'there'
  const [started, setStarted] = useState(false)
  const [blocked, setBlocked] = useState(false) // the browser refused speech until the page is tapped
  const [voice, setVoice] = useState(false)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [shown, setShown] = useState(0) // characters of the latest agent message on screen
  const [step, setStep] = useState(-1) // -1 greeting, script.length = recap
  const [answers, setAnswers] = useState<Answers>({})
  const [mode, setMode] = useState<Mode>('idle')
  const [heard, setHeard] = useState('')
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const voiceRef = useRef(voice)
  voiceRef.current = voice
  const stopListen = useRef<() => void>(() => {})
  const lips = useRef<((word: string) => void) | null>(null) // the avatar's mouth follows each spoken word
  const scroller = useRef<HTMLDivElement>(null)
  const alive = useRef(true)
  useEffect(() => {
    // set here, not only at creation: StrictMode unmounts and remounts once in development
    alive.current = true
    return () => {
      alive.current = false
      stopSpeaking()
      stopListen.current()
    }
  }, [])
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' })
  }, [msgs, shown, step])

  const q: Ask | undefined = step >= 0 ? script[step] : undefined
  const recap = step === script.length

  /** Shows the line typing out and, with voice on, says it; the caption keeps up with the spoken word. */
  const say = useCallback(async (source: string, sourceList?: string[]) => {
    const l = langRef.current
    const [line, ...rest] = isEnglish(l) ? [source, ...(sourceList ?? [])] : await translate([source, ...(sourceList ?? [])], l)
    const list = sourceList ? rest : undefined
    if (!alive.current) return
    setMsgs((m) => [...m, { from: 'agent', text: line, list }])
    setShown(0)
    let typed = 0
    const tick = window.setInterval(() => {
      typed = Math.min(line.length, typed + 2)
      setShown((s) => Math.max(s, typed))
      if (typed >= line.length) window.clearInterval(tick)
    }, 28)
    if (voiceRef.current) {
      setMode('speaking')
      const heard = await speak(
        [line, ...(list ?? [])].join('. '),
        (i, w) => {
          setShown((s) => Math.max(s, Math.min(line.length, i + 12)))
          lips.current?.(w)
        },
        langRef.current.code,
      )
      if (alive.current) setMode('idle')
      if (!heard && alive.current && voiceRef.current) {
        // blocked: carry on as a typed chat; the first tap on the page switches the voice on
        voiceRef.current = false
        setVoice(false)
        setBlocked(true)
        await new Promise((r) => window.setTimeout(r, line.length * 10))
      }
    } else await new Promise((r) => window.setTimeout(r, line.length * 14 + 250))
    window.clearInterval(tick)
    if (alive.current) setShown(line.length)
  }, [])

  const hear = useCallback(async (onText: (t: string) => void) => {
    if (!voiceRef.current || !canListen()) return
    setHeard('')
    setMode('listening')
    const l = listen(setHeard, langRef.current.code.startsWith('x-') ? 'en-IN' : langRef.current.code)
    stopListen.current = l.stop
    try {
      const t = await l.done
      if (!alive.current) return
      setMode('idle')
      if (t) onText(t)
    } catch (e) {
      if (!alive.current) return
      setMode('idle')
      setError(e instanceof Error ? e.message : 'Voice input failed.')
    }
  }, [])

  // ask the current question; answers arrive by tap, typing or voice
  const answerRef = useRef<(v: string | string[], shownAs?: string, photo?: string) => void>(() => {})
  const voiceAnswer = useCallback(
    async (ask: Ask, heardText: string) => {
      if (ask.kind === 'text') return answerRef.current(heardText)
      const said = isEnglish(langRef.current) ? heardText : (await translate([heardText], { code: 'to-en', name: 'English' }))[0]
      if (ask.kind === 'choice') {
        const hit = matchOption(said, ask.options)
        if (hit) return answerRef.current(hit)
      }
      if (ask.kind === 'multi') {
        const hits = ask.options.filter((o) => said.toLowerCase().includes(o.toLowerCase().split(' ')[0]))
        if (hits.length) return answerRef.current(hits)
      }
      void say(`Sorry, I heard “${heardText}”. Tap an option, or try again with the mic.`)
    },
    [say],
  )

  useEffect(() => {
    if (!started || recap || step < 0 || !q) return
    let off = false
    ;(async () => {
      await say(q.say)
      if (!off && q.kind !== 'photo') void hear((t) => voiceAnswer(q, t))
    })()
    return () => {
      off = true
    }
    // runs once per question
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, started])

  useEffect(() => {
    if (!recap) return
    let off = false
    ;(async () => {
      await say('Here is what I have. Shall I set it up?', summary(role, answers))
      if (!off)
        void hear(async (heardText) => {
          const t = isEnglish(langRef.current) ? heardText : (await translate([heardText], { code: 'to-en', name: 'English' }))[0]
          return /\b(yes|yeah|yep|ok|okay|sure|correct|right|go|haan|ha|houdu|avunu|aamaam)\b/i.test(t) ? void finish() : void say('No problem. Tap “Start over” to change anything, or “Set it up” when ready.')
        })
    })()
    return () => {
      off = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recap])

  answerRef.current = (v, shownAs, photo) => {
    if (!q) return
    stopListen.current()
    setMode('idle')
    setError('')
    setMsgs((m) => [...m, { from: 'you', text: shownAs ?? (Array.isArray(v) ? v.join(', ') : v), photo }])
    setAnswers((a) => ({ ...a, [q.id]: v }))
    setText('')
    setPicked([])
    setHeard('')
    setStep((s) => s + 1)
  }

  // starts by itself, talking if the browser allows it; otherwise as a typed chat until the first tap
  const began = useRef(false)
  useEffect(() => {
    if (!chosen || began.current) return
    began.current = true
    const withVoice = canSpeak() && !voiceNote
    setVoice(withVoice)
    voiceRef.current = withVoice
    setStarted(true)
    void (async () => {
      await say(`Hey ${first}, welcome to Shelf Theory! I'm ${AGENT}. I'll set up ${business} with you in about a minute. ${canListen() ? 'Just answer out loud, or tap an option.' : 'Tap an option or type your answer.'}`)
      if (alive.current) setStep(0)
    })()
    // once, after the language is picked
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen])

  const [preparing, setPreparing] = useState('')
  const pickLang = async (l: Lang) => {
    langRef.current = l
    if (!isEnglish(l)) {
      // fill the cache first: the page translator then swaps every label, chip and button at once, with no English left
      setPreparing(l.native ?? l.name)
      await translate(arjunStrings(script, role), l)
      setPreparing('')
    }
    setAccountLang(l)
    if (!isEnglish(l) && canSpeak() && !(await hasVoiceFor(l.code))) {
      // no voice for this language in this browser: Arjun writes instead of speaking
      voiceRef.current = false
      setVoice(false)
      setVoiceNote(`This browser has no ${l.name} voice, so Arjun will write in ${l.name}. Edge and Chrome on Android usually have one.`)
    }
    setChosen(true)
  }

  /** First tap or key anywhere: the browser now allows speech, so switch the voice on and repeat the question. */
  const unlock = (target: EventTarget | null) => {
    if (!blocked) return
    setBlocked(false)
    voiceRef.current = true
    setVoice(true)
    // tapping an answer moves on to the next question, which is spoken anyway; the "hear Arjun" button repeats this one
    const el = target as HTMLElement | null
    if (!el?.closest?.('[data-unlock]') && el?.closest?.('button, input, label, select, textarea')) return
    const line = [...msgs].reverse().find((m) => m.from === 'agent')
    if (!line) return
    void (async () => {
      setMode('speaking')
      await speak([line.text, ...(line.list ?? [])].join('. '), (_, w) => lips.current?.(w), langRef.current.code)
      if (!alive.current) return
      setMode('idle')
      if (q && q.kind !== 'photo') void hear((t) => voiceAnswer(q, t))
    })()
  }

  const finish = async () => {
    if (saving) return
    setSaving(true)
    stopListen.current()
    const r =
      role === 'supplier'
        ? run((d) => {
            const s = d.suppliers.find((x) => x.id === businessId)
            if (s) s.about = brandAbout(answers, s.name)
            return saveProduct(d, brandProduct(answers, businessId))
          })
        : run((d) => {
            applyStoreAnswers(d, businessId, answers)
            return saveShelf(d, storeShelf(answers, businessId, typeof answers.photo === 'string' && answers.photo.startsWith('data:') ? answers.photo : undefined))
          })
    if (!r.ok) {
      setSaving(false)
      return void say(`I couldn't save that: ${r.error ?? 'something went wrong'}. Tap “Start over” and we'll try again.`)
    }
    await say(role === 'supplier' ? `Done. ${answers.product || 'Your product'} is in your catalogue and I'll match it to shelves. Let me show you around your dashboard.` : `Done. Your shelf is listed and brands can book it now. Let me show you around your dashboard.`)
    if (alive.current) onDone(voiceRef.current)
  }

  const restart = () => {
    stopSpeaking()
    stopListen.current()
    setMsgs([])
    setAnswers({})
    setSaving(false)
    setStep(-1)
    void (async () => {
      await say(`Okay ${first}, from the top.`)
      if (alive.current) setStep(0)
    })()
  }

  const submitText = (e: FormEvent) => {
    e.preventDefault()
    if (!q || !text.trim()) return
    if (q.kind === 'text') return answerRef.current(text.trim())
    voiceAnswer(q, text.trim())
    setText('')
  }

  const onPhoto = async (f?: File) => {
    if (!f) return
    try {
      const { url } = await downscale(f, 900)
      answerRef.current(url, 'Shelf photo', url)
    } catch {
      setError('That file could not be read as a photo.')
    }
  }

  const toggleVoice = () => {
    const on = !voice
    setVoice(on)
    voiceRef.current = on
    if (!on) {
      stopSpeaking()
      stopListen.current()
      setMode('idle')
    }
  }

  const last = msgs[msgs.length - 1]
  const typing = last?.from === 'agent' && shown < last.text.length
  const status = mode === 'speaking' ? 'Speaking' : mode === 'listening' ? 'Listening…' : blocked ? 'Tap to hear me' : started ? (voice ? 'Your turn' : 'Voice off') : 'Ready'

  return (
    <motion.div className="ob" dir={isRtl(langRef.current) ? 'rtl' : undefined} role="dialog" aria-modal="true" aria-label={`${AGENT}, your Shelf Theory guide`} onPointerDownCapture={(e) => unlock(e.target)} onKeyDownCapture={(e) => unlock(e.target)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
      <aside className="ob-side" style={{ backgroundImage: `url(${photoSrc(role === 'supplier' ? 'biscuit-aisle' : 'grocery-sacks', true)})` }}>
        <div className="ob-side__shade" />
        <div className="ob-agent">
          <div className="ob-orb" data-mode={mode} data-blocked={blocked || undefined} aria-hidden="true">
            <span className="ob-ring" />
            <span className="ob-ring ob-ring--2" />
            <Avatar mode={mode} blocked={blocked} cue={lips} />
          </div>
          <p className="ob-name">{AGENT}</p>
          <p className="ob-role">Shelf Theory guide</p>
          <p className="ob-status" aria-live="polite">
            <span data-mode={mode} />
            {status}
          </p>
          {mode === 'listening' && heard && <p className="ob-heard">“{heard}”</p>}
        </div>
        {(
          <div className="ob-side__ctrl">
            {canSpeak() && (
              <button type="button" onClick={toggleVoice} aria-pressed={voice}>
                {voice ? <Volume2 size={16} aria-hidden /> : <VolumeX size={16} aria-hidden />}
                {voice ? 'Voice on' : 'Voice off'}
              </button>
            )}
            <button type="button" onClick={onSkip}>Skip setup</button>
          </div>
        )}
      </aside>

      <section className="ob-chat">
        {!chosen && (
          <div className="ob-lang">
            <h2 translate="no">Choose your language · अपनी भाषा चुनें · ನಿಮ್ಮ ಭಾಷೆ ಆಯ್ಕೆಮಾಡಿ · మీ భాషను ఎంచుకోండి</h2>
            <p className="muted">Arjun will speak, listen and set up your workspace in it. You can change it later from the account menu.</p>
            {preparing ? (
              <p className="ob-preparing" role="status" translate="no">
                <span className="ai-dots" aria-hidden="true"><i /><i /><i /></span> {preparing}…
              </p>
            ) : (
              <LanguagePicker value={lang} onPick={(l) => void pickLang(l)} />
            )}
          </div>
        )}
        {chosen && (
          <>
            <div className="ob-log" ref={scroller}>
              <AnimatePresence initial={false}>
                {msgs.map((m, i) => {
                  const isLast = i === msgs.length - 1
                  const t = m.from === 'agent' && isLast ? m.text.slice(0, shown) : m.text
                  return (
                    <motion.div key={i} className={`ob-msg ob-msg--${m.from}`} data-i18n-skip={m.from === 'agent' ? '' : undefined} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: 'easeOut' }}>
                      {m.photo && <img src={m.photo} alt="Your shelf" />}
                      <p>
                        {t}
                        {m.from === 'agent' && isLast && typing && <span className="ob-caret" aria-hidden />}
                      </p>
                      {m.list && (!isLast || !typing) && (
                        <ul>
                          {m.list.map((x) => (
                            <li key={x}>
                              <Check size={14} aria-hidden /> {x}
                            </li>
                          ))}
                        </ul>
                      )}
                    </motion.div>
                  )
                })}
              </AnimatePresence>
              {typing && mode !== 'speaking' && <span className="sr-only">Arjun is typing</span>}
            </div>

            <div className="ob-reply">
              {blocked && (
                <button type="button" className="ob-unlock" data-unlock>
                  <Volume2 size={20} aria-hidden />
                  <span>
                    <b>Tap to hear Arjun</b>
                    <small>Your browser keeps pages silent until you tap once. Or just type your answers.</small>
                  </span>
                </button>
              )}
              {error && <p className="ob-err" role="alert">{error}</p>}
              {q && !typing && (
                <motion.div key={q.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
                  {q.kind === 'choice' && (
                    <div className="ob-chips">
                      {q.options.map((o) => (
                        <button key={o} type="button" onClick={() => answerRef.current(o)}>
                          {o}
                        </button>
                      ))}
                    </div>
                  )}
                  {q.kind === 'multi' && (
                    <>
                      <div className="ob-chips">
                        {q.options.map((o) => (
                          <button key={o} type="button" aria-pressed={picked.includes(o)} onClick={() => setPicked((p) => (p.includes(o) ? p.filter((x) => x !== o) : [...p, o]))}>
                            {picked.includes(o) && <Check size={14} aria-hidden />} {o}
                          </button>
                        ))}
                      </div>
                      <button type="button" className="btn accent ob-go" disabled={!picked.length} onClick={() => answerRef.current(picked)}>
                        Done{picked.length ? ` (${picked.length})` : ''}
                      </button>
                    </>
                  )}
                  {q.kind === 'photo' && (
                    <div className="ob-chips">
                      <label className="ob-upload">
                        <Camera size={16} aria-hidden /> Take or choose a photo
                        <input type="file" accept="image/*" capture="environment" onChange={(e) => onPhoto(e.target.files?.[0])} />
                      </label>
                      <button type="button" onClick={() => answerRef.current('', 'I’ll add it later')}>
                        Add it later
                      </button>
                    </div>
                  )}
                  {q.kind !== 'photo' && (
                    <form className="ob-input" onSubmit={submitText}>
                      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={q.kind === 'text' ? q.placeholder : 'Or type your answer'} aria-label="Your answer" autoFocus={!voice} />
                      {voice && canListen() && (
                        <button
                          type="button"
                          className={mode === 'listening' ? 'is-on' : ''}
                          aria-label={mode === 'listening' ? 'Stop listening' : 'Answer by voice'}
                          onClick={() => (mode === 'listening' ? stopListen.current() : void hear((t) => voiceAnswer(q, t)))}
                        >
                          {mode === 'listening' ? <MicOff size={18} aria-hidden /> : <Mic size={18} aria-hidden />}
                        </button>
                      )}
                      <button type="submit" aria-label="Send" disabled={!text.trim()}>
                        <Send size={18} aria-hidden />
                      </button>
                    </form>
                  )}
                </motion.div>
              )}
              {recap && !typing && (
                <div className="ob-chips ob-final">
                  <button type="button" className="btn accent" onClick={finish} disabled={saving}>
                    {saving ? 'Setting up…' : 'Set it up'}
                  </button>
                  <button type="button" className="btn quiet" onClick={restart} disabled={saving}>
                    Start over
                  </button>
                </div>
              )}
              {step >= 0 && !recap && (
                <div className="ob-progress" aria-label={`Question ${step + 1} of ${script.length}`}>
                  <span style={{ width: `${((step + 1) / script.length) * 100}%` }} />
                </div>
              )}
              {voiceNote && <p className="hint">{voiceNote}</p>}
            </div>
          </>
        )}
      </section>
    </motion.div>
  )
}
