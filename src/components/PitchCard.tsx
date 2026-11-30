import { useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Copy, Pencil, Sparkles } from 'lucide-react'
import { write, type Source } from '../lib/ai'
import { rupees } from '../lib/format'
import type { Product, Shelf, Store, Supplier } from '../lib/types'
import { AiTag, TypeText } from './AiUi'
import './aiui.css'

/** A brand's pitch to this store, written live (Gemini when connected, a template from the same facts otherwise), editable. */
export function PitchCard({ shelf, store, brand, product }: { shelf: Shelf; store: Store; brand: Supplier; product: Product | null }) {
  const reduce = useReducedMotion()
  const [state, setState] = useState<'idle' | 'writing' | 'done' | 'editing'>('idle')
  const [text, setText] = useState('')
  const [source, setSource] = useState<Source>('demo')
  const [copied, setCopied] = useState(false)
  const facts = [
    `Brand: ${brand.name}. ${brand.tagline}`,
    product ? `Product: ${product.name}, ${product.packSize}, MRP ${rupees(product.mrpPaise)}, ${product.packWidthCm} cm wide.` : '',
    `Store: ${store.name} in ${store.neighbourhood}, owner ${store.owner}. ${store.about} Footfall: ${store.footfall}.`,
    `Shelf: ${shelf.title || shelf.location}, ${shelf.widthCm} cm, ${rupees(shelf.feePaise)} for ${shelf.durationDays} days. Wants: ${shelf.wanted || shelf.category}.`,
  ].join('\n')
  const fallback = `Namaste ${store.owner.split(' ')[0]}, I'm writing from ${brand.name.replace(/\.$/, '')}. ${product ? `Our ${product.name} (${product.packSize}, ${rupees(product.mrpPaise)}) is ${product.packWidthCm} cm wide, so it sits neatly on your ${shelf.widthCm} cm ${(shelf.title || shelf.location).toLowerCase()}.` : `We'd love a spot on your ${shelf.widthCm} cm ${(shelf.title || shelf.location).toLowerCase()}.`} ${store.neighbourhood} shoppers are exactly who we make it for. We'd like to book the ${shelf.durationDays}-day trial at ${rupees(shelf.feePaise)}: we deliver the stock, you send a photo each evening, and anything unsold comes back to us. Could we start this week?`
  const generate = async () => {
    setState('writing')
    const r = await write('pitch', facts, fallback)
    setText(r.data)
    setSource(r.source)
    setState('done')
  }
  return (
    <section className="pitch" aria-labelledby={`pitch-${shelf.id}`}>
      <div className="pitch-h">
        <h3 id={`pitch-${shelf.id}`}>Pitch to {store.owner.split(' ')[0]}</h3>
        {state !== 'idle' && state !== 'writing' && <AiTag source={source} />}
      </div>
      {state === 'idle' && (
        <button type="button" className="btn quiet" onClick={generate}>
          <Sparkles size={16} aria-hidden /> Generate pitch
        </button>
      )}
      {state === 'writing' && (
        <p className="ai-line is-thinking" role="status">
          <span className="ai-dots" aria-hidden="true"><i /><i /><i /></span> Writing to {store.owner.split(' ')[0]}…
        </p>
      )}
      {state === 'done' && (
        <motion.div initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }}>
          <TypeText className="pitch-text" text={text} speed={80} />
        </motion.div>
      )}
      {state === 'editing' && (
        <textarea className="pitch-edit" value={text} onChange={(e) => setText(e.target.value)} rows={7} aria-label="Edit the pitch" autoFocus />
      )}
      {(state === 'done' || state === 'editing') && (
        <div className="pitch-actions">
          <button type="button" className="btn sm quiet" onClick={() => setState(state === 'editing' ? 'done' : 'editing')}>
            <Pencil size={14} aria-hidden /> {state === 'editing' ? 'Done editing' : 'Edit'}
          </button>
          <button
            type="button"
            className="btn sm quiet"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text)
                setCopied(true)
                window.setTimeout(() => setCopied(false), 1600)
              } catch {}
            }}
          >
            <Copy size={14} aria-hidden /> {copied ? 'Copied' : 'Copy'}
          </button>
          <button type="button" className="btn sm ghost" onClick={generate}>
            Write again
          </button>
        </div>
      )}
    </section>
  )
}
