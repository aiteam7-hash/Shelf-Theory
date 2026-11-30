// The message box every Shelf AI chat shares (landing bubble, hero prompt, ⌘K, workspace): a growing text box like
// ChatGPT/Claude, Enter to send (Shift+Enter for a new line), and a mic that turns speech into text in the account's
// language. Spoken words appear in the box as they are heard and are sent when the speaker stops.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ArrowUp, Mic, Square } from 'lucide-react'
import { useStore } from '../lib/store'
import { canListen, listen } from '../onboard/voice'
import { cn } from '../lib/utils'
import './shelfcomposer.css'

/** The speech-recognition language for the chosen UI language: a BCP-47 code, else Indian English. */
export const speechLang = (code?: string | null) => (code && !code.startsWith('x-') ? code : 'en-IN')

type Props = {
  value: string
  onChange: (v: string) => void
  onSend: (text: string) => void
  placeholder?: string
  busy?: boolean
  autoFocus?: boolean
  /** 'dark' for the ⌘K box and the hero, 'light' for the chat panels */
  tone?: 'light' | 'dark'
  label?: string
  lead?: ReactNode
  className?: string
}

export function ShelfComposer({ value, onChange, onSend, placeholder = 'Message Shelf AI', busy = false, autoFocus = false, tone = 'light', label = 'Message Shelf AI', lead, className }: Props) {
  const { lang } = useStore()
  const box = useRef<HTMLTextAreaElement>(null)
  const rec = useRef<{ stop: () => void } | null>(null)
  const [listening, setListening] = useState(false)
  const [micError, setMicError] = useState('')
  const mic = canListen()

  // grow with the text, up to about six lines
  useEffect(() => {
    const t = box.current
    if (!t) return
    t.style.height = 'auto'
    t.style.height = `${Math.min(t.scrollHeight, 160)}px`
  }, [value])
  useEffect(() => {
    if (autoFocus) box.current?.focus()
  }, [autoFocus])
  useEffect(() => () => rec.current?.stop(), [])

  const send = (t = value) => {
    if (!t.trim() || busy) return
    onSend(t.trim())
  }
  const key = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send()
    }
  }
  const talk = async () => {
    if (listening) return rec.current?.stop()
    setMicError('')
    setListening(true)
    const before = value.trim()
    const r = listen((t) => onChange(before ? `${before} ${t}` : t), speechLang(lang?.code))
    rec.current = r
    try {
      const heard = (await r.done).trim()
      if (heard) send(before ? `${before} ${heard}` : heard)
      else setMicError('Didn’t catch that. Tap the mic and speak again.')
    } catch (e) {
      setMicError((e as Error).message)
    } finally {
      rec.current = null
      setListening(false)
    }
  }

  return (
    <div className={cn('scomp', `is-${tone}`, listening && 'is-listening', className)}>
      <form
        className="scomp-box"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        {lead}
        <textarea ref={box} rows={1} value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={key} placeholder={listening ? 'Listening… speak now' : placeholder} aria-label={label} enterKeyHint="send" />
        {mic && (
          <button type="button" className="scomp-mic" onClick={() => void talk()} aria-label={listening ? 'Stop listening' : 'Speak instead of typing'} aria-pressed={listening} title={listening ? 'Stop' : 'Speak'}>
            {listening ? <Square size={14} aria-hidden /> : <Mic size={18} aria-hidden />}
            {listening && <span className="scomp-wave" aria-hidden="true"><i /><i /><i /></span>}
          </button>
        )}
        <button type="submit" className="scomp-send" aria-label="Send" disabled={!value.trim() || busy || listening}>
          <ArrowUp size={18} aria-hidden />
        </button>
      </form>
      <p className="scomp-note" role="status">
        {listening ? `Listening in ${lang?.name ?? 'English'}…` : micError}
      </p>
    </div>
  )
}
