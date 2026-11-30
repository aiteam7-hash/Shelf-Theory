// Shared pieces for AI output: text that types itself out, a confidence bar that fills on appear, and the tag that
// says whether a result came from Gemini or the demo fallback.
import { useEffect, useRef, useState } from 'react'
import { motion, useInView, useReducedMotion } from 'motion/react'
import { write, type Source, type WriteKind } from '../lib/ai'
import { useStore } from '../lib/store'
import { isEnglish, translateOne } from '../lib/i18n'
import { cn } from '../lib/utils'
import './aiui.css'

/** `text` in the signed-in account's language (translated whole, before it types out); English as it is. */
export function useInLang(text: string) {
  const lang = useStore().user?.lang
  const [out, setOut] = useState(isEnglish(lang) ? text : '')
  useEffect(() => {
    if (isEnglish(lang)) return setOut(text)
    let alive = true
    setOut('')
    void translateOne(text, lang!).then((t) => alive && setOut(t))
    return () => {
      alive = false
    }
  }, [text, lang])
  return out
}

/** Streams `text` letter by letter with a blinking cursor once it scrolls into view. Screen readers get the whole text. */
export function TypeText({ text: source, speed = 55, className, as: Tag = 'p' }: { text: string; speed?: number; className?: string; as?: 'p' | 'span' | 'div' }) {
  // translated as a whole sentence first: the page translator must not see the half-typed text (data-i18n-skip)
  const text = useInLang(source)
  const reduce = useReducedMotion()
  const ref = useRef<HTMLElement>(null)
  const seen = useInView(ref, { once: true, margin: '-10% 0px' })
  const [n, setN] = useState(reduce ? text.length : 0)
  useEffect(() => {
    if (reduce) return setN(text.length)
    setN(0)
  }, [text, reduce])
  useEffect(() => {
    if (reduce || !seen) return
    // characters shown follow the clock (speed per second), so a slow or throttled frame never leaves it behind
    const t0 = performance.now()
    let raf = 0
    const step = () => {
      const k = Math.min(text.length, Math.floor(((performance.now() - t0) / 1000) * speed))
      setN(k)
      if (k < text.length) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [seen, text, speed, reduce])
  const typing = n < text.length
  return (
    <Tag ref={ref as never} className={cn('ai-type', className)} data-i18n-skip="">
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {text.slice(0, n)}
        {(typing || !seen) && !reduce && <span className="ai-caret" />}
      </span>
    </Tag>
  )
}

/** A bar that fills to `value` (0 to 1) when it appears, with the percentage beside it. */
export function ConfidenceBar({ value, label = 'Confidence', className }: { value: number; label?: string; className?: string }) {
  const reduce = useReducedMotion()
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100)
  const tone = pct >= 75 ? 'ok' : pct >= 50 ? 'warn' : 'bad'
  return (
    <span className={cn('ai-conf', className)} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={label}>
      <span className="ai-conf-label">{label}</span>
      <span className="ai-conf-track">
        <motion.span
          className={cn('ai-conf-fill', tone)}
          initial={reduce ? false : { scaleX: 0 }}
          whileInView={{ scaleX: pct / 100 }}
          viewport={{ once: true }}
          style={reduce ? { transform: `scaleX(${pct / 100})` } : undefined}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        />
      </span>
      <span className="ai-conf-pct">{pct}%</span>
    </span>
  )
}

/** Where a result came from. Demo results are always labelled as such. */
export function AiTag({ source, className }: { source: Source; className?: string }) {
  return <span className={cn('ai-tag', source, className)}>{source === 'gemini' ? 'Gemini' : 'Demo'}</span>
}

/** Asks for a piece of AI text once per `facts`: Gemini rewrites it when connected, otherwise `fallback` (built from the same facts). */
export function useWrite(kind: WriteKind, facts: string, fallback: string) {
  const [out, setOut] = useState<{ text: string; source: Source } | null>(null)
  useEffect(() => {
    let live = true
    setOut(null)
    write(kind, facts, fallback).then((r) => live && setOut({ text: r.data, source: r.source }))
    return () => {
      live = false
    }
  }, [kind, facts, fallback])
  return out
}

/** One line of AI text: a short "thinking" state, then it types itself out, tagged Gemini or Demo. */
export function AiLine({ kind, facts, fallback, className }: { kind: WriteKind; facts: string; fallback: string; className?: string }) {
  const out = useWrite(kind, facts, fallback)
  if (!out)
    return (
      <span className={cn('ai-line is-thinking', className)} role="status">
        <span className="ai-dots" aria-hidden="true"><i /><i /><i /></span>
        <span className="sr-only">Writing…</span>
      </span>
    )
  return (
    // spans only, so it can sit inside any text element
    <span className={cn('ai-line', className)}>
      <TypeText as="span" text={out.text} />
      <AiTag source={out.source} />
    </span>
  )
}
