// Product form helpers: fill a listing from a pack photo, write a description, and make a shelf banner.
import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { ScanLine, Sparkles } from 'lucide-react'
import { listingFromPhoto, write, type Listing, type Source } from '../lib/ai'
import { downscale } from '../components/ui'
import { AiTag } from '../components/AiUi'
import { ProductPack } from '../art/art'
import { rupees } from '../lib/format'
import type { Product, Supplier } from '../lib/types'
import { cn } from '../lib/utils'
import './productai.css'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** The photo's average colour, read from a tiny copy: real, and good enough to tint the drawn pack. */
async function averageColour(url: string): Promise<string> {
  const img = new Image()
  img.src = url
  await img.decode()
  const c = document.createElement('canvas')
  c.width = c.height = 12
  const x = c.getContext('2d')!
  x.drawImage(img, 0, 0, 12, 12)
  const d = x.getImageData(0, 0, 12, 12).data
  let r = 0, g = 0, b = 0
  for (let i = 0; i < d.length; i += 4) (r += d[i]), (g += d[i + 1]), (b += d[i + 2])
  const n = d.length / 4
  const hex = (v: number) => Math.round(v / n * 0.8).toString(16).padStart(2, '0')
  return `#${hex(r)}${hex(g)}${hex(b)}`
}

/* ---------- photo to listing ---------- */
export function PhotoToListing({ onFill }: { onFill: (patch: Partial<Product>) => void }) {
  const reduce = useReducedMotion()
  const [src, setSrc] = useState('')
  const [state, setState] = useState<'idle' | 'scanning' | 'filling' | 'done'>('idle')
  const [filled, setFilled] = useState<string[]>([])
  const [res, setRes] = useState<{ data: Listing; source: Source } | null>(null)
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const go = async (f?: File) => {
    if (!f || !f.type.startsWith('image/')) return
    const { url } = await downscale(f, 900)
    const img = new Image()
    img.src = url
    await img.decode()
    setSrc(url)
    setFilled([])
    setState('scanning')
    const r = await listingFromPhoto(url, f.name, img.naturalWidth / img.naturalHeight)
    const bg = await averageColour(url).catch(() => '')
    setRes(r)
    setState('filling')
    // each field lands on its own beat, so it reads as being read off the pack
    const steps: [string, Partial<Product>][] = [
      ['Name', { name: r.data.name }],
      ['Category', { category: r.data.category }],
      ['Pack size', { packSize: r.data.packSize }],
      ['MRP', { mrpPaise: Math.round(r.data.mrpRs * 100), proceedsPaise: Math.round(r.data.mrpRs * 70) }],
      ['Pack size in cm', { packWidthCm: r.data.packWidthCm, packHeightCm: r.data.packHeightCm }],
      ['Photo and colour', { image: url, ...(bg && { art: { bg, bg2: bg, ink: '#FFF4E2', accent: '#E3A857', kind: /chip|namkeen/i.test(r.data.category) ? 'chips' : 'cookie' } }) }],
    ]
    for (const [label, patch] of steps) {
      await sleep(reduce ? 0 : 280)
      onFill(patch)
      setFilled((x) => [...x, label])
    }
    setState('done')
  }
  return (
    <div className="pai-listing">
      <div
        className={cn('pai-drop', over && 'is-over', src && 'has-img')}
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => (e.preventDefault(), setOver(false), void go(e.dataTransfer.files?.[0]))}
      >
        {src ? (
          <span className="pai-img">
            <img src={src} alt="Product photo" />
            {state === 'scanning' && <span className="pai-scanline" aria-hidden="true" />}
          </span>
        ) : (
          <button type="button" className="pai-pick" onClick={() => input.current?.click()}>
            <ScanLine size={20} aria-hidden />
            <span>
              <b>Fill from a pack photo</b>
              <small>Drop or choose a photo; the fields fill themselves</small>
            </span>
          </button>
        )}
        <input ref={input} type="file" accept="image/*" className="sr" onChange={(e) => void go(e.target.files?.[0])} />
      </div>
      {state !== 'idle' && (
        <div className="pai-status" aria-live="polite">
          {state === 'scanning' ? (
            <p className="pai-reading"><span className="ai-dots" aria-hidden="true"><i /><i /><i /></span> Reading the pack…</p>
          ) : (
            <>
              <ul className="pai-filled">
                {filled.map((f) => (
                  <motion.li key={f} initial={reduce ? false : { opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }}>✓ {f}</motion.li>
                ))}
              </ul>
              {state === 'done' && res && (
                <div className="pai-tags">
                  {res.data.tags.map((t) => <span key={t}>{t}</span>)}
                  <span className="pai-shelf">Best on: {res.data.shelfType}</span>
                  <AiTag source={res.source} />
                </div>
              )}
              {state === 'done' && res?.source === 'demo' && <p className="hint">Demo: filled from the file name and the photo's shape and colour. Connect Gemini to read the pack itself. Check every field before saving.</p>}
            </>
          )}
        </div>
      )}
    </div>
  )
}

/* ---------- description, written with AI ---------- */
export function DescriptionField({ product, brand, onChange }: { product: Product; brand: string; onChange: (text: string) => void }) {
  const [busy, setBusy] = useState(false)
  const [source, setSource] = useState<Source | null>(null)
  const reduce = useReducedMotion()
  const gen = async () => {
    setBusy(true)
    const facts = `${brand} ${product.name}${product.variant ? `, ${product.variant}` : ''}. Category ${product.category}. ${product.packSize} pack, MRP ${rupees(product.mrpPaise)}.`
    const fallback = `${product.name} from ${brand}: a ${product.packSize} ${product.category.toLowerCase()} pack made for the kirana counter. ${product.variant ? `${product.variant}. ` : ''}At ${rupees(product.mrpPaise)}, it is an easy add-on at billing and a steady repeat buy.`
    const r = await write('description', facts, fallback)
    setSource(r.source)
    // stream it into the field word by word
    const words = r.data.split(/(\s+)/)
    let out = ''
    for (const w of words) {
      out += w
      onChange(out)
      if (!reduce && w.trim()) await sleep(40)
    }
    setBusy(false)
  }
  return (
    <label className="field pai-desc">
      <span className="pai-desc-h">
        Description
        <button type="button" className="pai-gen" onClick={gen} disabled={busy}>
          <Sparkles size={14} aria-hidden /> {busy ? 'Writing…' : 'Generate with AI'}
        </button>
        {source && !busy && <AiTag source={source} />}
      </span>
      <textarea rows={3} value={product.description ?? ''} onChange={(e) => onChange(e.target.value)} placeholder="What it is, who it is for, why it sells at the counter" />
    </label>
  )
}

/* ---------- shelf banner ---------- */
const LAYOUTS = ['Classic', 'Bold', 'Minimal'] as const
type Layout = (typeof LAYOUTS)[number]

export function BannerStudio({ product, brand }: { product: Product; brand: Supplier }) {
  const reduce = useReducedMotion()
  const [layout, setLayout] = useState<Layout>('Classic')
  const [tag, setTag] = useState<{ text: string; source: Source } | null>(null)
  const [reveal, setReveal] = useState(0)
  useEffect(() => {
    let live = true
    setTag(null)
    write('tagline', `${brand.name} ${product.name}, ${product.category}, ${product.packSize}. ${brand.tagline}`, `${product.name}. Fresh at your kirana.`).then((r) => live && setTag({ text: r.data.replace(/^["']|["']$/g, ''), source: r.source }))
    return () => {
      live = false
    }
  }, [product, brand])
  return (
    <div className="pai-banner">
      <div className="pai-layouts" role="radiogroup" aria-label="Banner layout">
        {LAYOUTS.map((l) => (
          <button key={l} type="button" role="radio" aria-checked={layout === l} className={cn(layout === l && 'on')} onClick={() => (setLayout(l), setReveal((n) => n + 1))}>
            {l}
          </button>
        ))}
        {tag && <AiTag source={tag.source} />}
      </div>
      <div className={cn('pai-poster', `is-${layout.toLowerCase()}`)} style={{ ['--pb' as string]: product.art.bg, ['--pa' as string]: product.art.accent, ['--pi' as string]: product.art.ink }}>
        {!tag ? (
          <span className="pai-shimmer" aria-label="Making the banner" role="status" />
        ) : (
          <motion.div key={`${layout}-${reveal}`} className="pai-poster-in" initial={reduce ? false : { opacity: 0, scale: 1.03 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>
            <span className="pai-p-brand">{brand.name}</span>
            <span className="pai-p-tag">{tag.text}</span>
            <ProductPack product={product} className="pai-p-pack" />
            <span className="pai-p-foot">
              {product.packSize} · {rupees(product.mrpPaise)} · Now on this shelf
            </span>
          </motion.div>
        )}
      </div>
      <p className="hint">Sized for an A5 shelf-talker. Right-click the banner and save it, or print this page.</p>
    </div>
  )
}
