import { Component, Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Product, Shelf, Store } from '../lib/types'
import { PackArt, rng } from '../art/art'
import { useStore } from '../lib/store'
import { maxFronts } from '../lib/logic'
import './shelf.css'

export const SCENE_W = 760
export const SCENE_H = 500
const UW = 620 // unit width
const UH = 444
const UD = 64 // shelf depth in px
const GAP = 134
const BOARD = 12
const ROW_TOP = (i: number) => 6 + i * (GAP + BOARD)
const BOARD_Y = (i: number) => ROW_TOP(i) + GAP
const BOOK_ROW = 1
const UNIT_L = 70
const UNIT_T = 28

export type Entrance = 'full' | 'quick' | 'none'

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}
export function cssDepthSupported() {
  try {
    return typeof CSS !== 'undefined' && CSS.supports('transform-style', 'preserve-3d') && CSS.supports('perspective', '100px')
  } catch {
    return true
  }
}

const NEIGHBOUR = ['#C8B596', '#A99F8A', '#D3BD98', '#B38B6C', '#98876F', '#C9AE86', '#8F9A85', '#C5977C', '#B7AFA0']

interface PackProps {
  product: Product
  brand: string
  w: number
  h: number
  d: number
  left: number
  top: number
  index: number
  entrance: Entrance
}
function Pack({ product, brand, w, h, d, left, top, index, entrance }: PackProps) {
  const body = useRef<HTMLDivElement>(null)
  const shadow = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = body.current
    const sh = shadow.current
    if (!el || !sh) return
    const r = rng(index * 131 + Math.round(w) * 7)
    if (entrance === 'none') return
    if (prefersReducedMotion() || typeof el.animate !== 'function') {
      el.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 220, fill: 'backwards' })
      return
    }
    const full = entrance === 'full'
    const startH = full ? 150 + r() * 120 : 28
    const rot0 = (r() - 0.5) * (full ? 26 : 8)
    const tilt = (r() > 0.5 ? 1 : -1) * (2 + r() * 3)
    const dur = full ? 560 : 300
    const delay = full ? index * 90 : 0
    el.animate(
      [
        { transform: `translateY(${-startH}px) rotateZ(${rot0}deg) rotateX(-10deg)`, opacity: 0, offset: 0 },
        { opacity: 1, offset: 0.2 },
        { transform: `translateY(0px) rotateZ(${tilt}deg) rotateX(-3deg)`, opacity: 1, offset: 0.74 },
        { transform: 'translateY(0px) rotateZ(0deg) rotateX(0deg)', opacity: 1, offset: 1 },
      ],
      { duration: dur, delay, easing: 'cubic-bezier(.2,.75,.35,1)', fill: 'backwards' },
    )
    sh.animate(
      [
        { transform: 'scale(1.7, 1.4)', opacity: 0, offset: 0 },
        { transform: 'scale(1.35, 1.2)', opacity: 0.12, offset: 0.55 },
        { transform: 'scale(1,1)', opacity: 0.6, offset: 0.78 },
        { transform: 'scale(1,1)', opacity: 0.55, offset: 1 },
      ],
      { duration: dur, delay, easing: 'cubic-bezier(.2,.75,.35,1)', fill: 'backwards' },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div className="pk" style={{ left, top, width: w, height: h, ['--pd' as any]: `${d}px` }}>
      <div className="pk-shadow" ref={shadow} />
      <div className="pk-body" ref={body}>
        <div className="pk-side" style={{ width: d }} />
        <div className="pk-top" style={{ height: d }} />
        <div className="pk-front" key={product.id}>
          <PackArt product={product} brand={brand} />
        </div>
      </div>
    </div>
  )
}

export interface SceneProps {
  store: Store
  shelf: Shelf
  product?: Product | null
  facings: number
  placed: boolean
  zoomed: boolean
  entrance: Entrance
  entranceKey?: number
  onSection?: () => void
  label?: string
  className?: string
  hero?: boolean
  /** Ruler under the bookable board: shelf width taken by the packs vs width left free. */
  meter?: boolean
}

function Neighbours({ seed, row, skip, wood }: { seed: number; row: number; skip?: [number, number]; wood: string }) {
  const items = useMemo(() => {
    const r = rng(seed + row * 17)
    const out: { x: number; w: number; h: number; c: string; kind: number }[] = []
    let x = 16
    while (x < UW - 40) {
      const w = 20 + r() * 22
      const h = 46 + r() * 70
      const c = NEIGHBOUR[Math.floor(r() * NEIGHBOUR.length)]
      if (skip && x + w > skip[0] - 6 && x < skip[1] + 6) {
        x = skip[1] + 8
        continue
      }
      out.push({ x, w, h, c, kind: Math.floor(r() * 3) })
      x += w + 3 + r() * 5
    }
    return out
  }, [seed, row, skip?.[0], skip?.[1]])
  void wood
  return (
    <>
      {items.map((it, i) => (
        <div key={i} className={`nb nb-${it.kind}`} style={{ left: it.x, top: BOARD_Y(row) - it.h, width: it.w, height: it.h, background: it.c }}>
          <i />
        </div>
      ))}
    </>
  )
}

export function ShelfScene(p: SceneProps) {
  const { db } = useStore()
  const wrap = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.8)
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => setScale(el.clientWidth / SCENE_W))
    ro.observe(el)
    setScale(el.clientWidth / SCENE_W)
    return () => ro.disconnect()
  }, [])
  const secRef = useRef<HTMLDivElement>(null)
  const [ov, setOv] = useState<{ l: number; t: number; w: number; h: number } | null>(null)
  useEffect(() => {
    // The click target is a flat overlay positioned over the projected section, so hit-testing never depends on 3D layers.
    let raf = 0
    const t0 = performance.now()
    const measure = () => {
      const a = secRef.current?.getBoundingClientRect()
      const b = wrap.current?.getBoundingClientRect()
      if (a && b) setOv({ l: a.left - b.left, t: a.top - b.top, w: a.width, h: a.height })
      if (performance.now() - t0 < 1000) raf = requestAnimationFrame(measure)
    }
    measure()
    return () => cancelAnimationFrame(raf)
  }, [scale, p.zoomed, p.shelf.id])
  const { store, shelf, product } = p
  const k =Math.min(6.2, 400 / shelf.widthCm)
  const secW = shelf.widthCm * k
  const secX = (UW - secW) / 2
  const max = product ? maxFronts(shelf.widthCm, product.packWidthCm) : 0
  const n = product ? Math.max(1, Math.min(p.facings, max, 5)) : 0
  const pw = product ? product.packWidthCm * k * 0.965 : 0
  const ph = product ? Math.min(GAP - 12, product.packHeightCm * k) : 0
  const pd = Math.max(12, pw * 0.3)
  const gap = n > 1 ? Math.min(9, (secW - n * pw) / (n + 1)) : 0
  const groupW = n * pw + (n - 1) * gap
  const start = secX + (secW - groupW) / 2
  const brand = product ? (db.suppliers.find((s) => s.id === product.supplierId)?.name.split(' ')[0].toLowerCase() ?? '') : ''

  const z = p.zoomed ? 1.55 : 1
  const cx = UNIT_L + secX + secW / 2
  const cy = UNIT_T + (ROW_TOP(BOOK_ROW) + GAP / 2) + 22
  const tx = p.zoomed ? SCENE_W / 2 - cx * z : 0
  const ty = p.zoomed ? SCENE_H / 2 - cy * z : 0
  const wood = store.theme.shelf
  const style = { ['--wood' as any]: wood, ['--wall' as any]: store.theme.wall, ['--awning' as any]: store.theme.awning } as CSSProperties

  return (
    <div ref={wrap} className={`ss ${p.className ?? ''}`} style={{ ...style, height: SCENE_H * scale }} data-zoomed={p.zoomed}>
      <div className="ss-stage" style={{ width: SCENE_W, height: SCENE_H, transform: `scale(${scale})` }}>
        <div className="ss-cam" style={{ transform: `translate(${tx}px, ${ty}px) scale(${z})` }}>
          <div className="ss-room" />
          <div className="ss-unit" style={{ left: UNIT_L, top: UNIT_T, width: UW, height: UH }}>
            <div className="ss-back" style={{ width: UW, height: UH, transform: `translateZ(${-UD}px)` }} />
            <div className="ss-upright left" style={{ width: UD, height: UH }} />
            <div className="ss-upright right" style={{ width: UD, height: UH, left: UW }} />
            {[0, 1, 2].map((i) => (
              <Fragment key={i}>
                <div className="ss-board-top" style={{ top: BOARD_Y(i), width: UW, height: UD }}>
                  {i === BOOK_ROW && (
                    <div className={`ss-glow ${p.placed ? 'placed' : ''}`} style={{ left: secX, width: secW }} />
                  )}
                </div>
                <div className="ss-lip" style={{ top: BOARD_Y(i), width: UW, height: BOARD }} />
              </Fragment>
            ))}
            <div className="ss-plane" style={{ transform: `translateZ(${-UD * 0.5}px)` }}>
              {[0, 1, 2].map((i) => (
                <Neighbours key={i} seed={store.theme.seed} row={i} skip={i === BOOK_ROW ? [secX, secX + secW] : undefined} wood={wood} />
              ))}
              {/* the bookable section */}
              <div ref={secRef} className="ss-section-bg" style={{ left: secX, top: ROW_TOP(BOOK_ROW), width: secW, height: GAP }} />
              {p.placed && product && (
                <div key={p.entranceKey ?? 0} className="ss-packs">
                  {Array.from({ length: n }).map((_, i) => (
                    <Pack key={i} product={product} brand={brand} w={pw} h={ph} d={pd} left={start + i * (pw + gap)} top={BOARD_Y(BOOK_ROW) - ph + 1} index={i} entrance={p.entrance} />
                  ))}
                </div>
              )}
              {!p.placed && (
                <div className="ss-tag" style={{ left: secX + secW / 2, top: BOARD_Y(BOOK_ROW) - 50 }}>
                  Available · {shelf.widthCm} cm
                </div>
              )}
              {p.meter && (
                <div className="ss-meter" style={{ left: secX, top: BOARD_Y(BOOK_ROW) + BOARD + 8, width: secW }} aria-hidden>
                  <div className="ss-meter-bar">
                    {p.placed && product && <i style={{ left: start - secX, width: groupW }} />}
                  </div>
                  <span>
                    {p.placed && product
                      ? `${+(n * product.packWidthCm).toFixed(1)} cm used · ${+(shelf.widthCm - n * product.packWidthCm).toFixed(1)} cm free of ${shelf.widthCm} cm`
                      : `${shelf.widthCm} cm free`}
                  </span>
                </div>
              )}
            </div>
          </div>
          <div className="ss-floor" />
        </div>
        <div className="ss-light" />
      </div>
      {p.onSection && !p.zoomed && ov && (
        <button type="button" className="ss-hit" aria-label={`Select the bookable ${shelf.widthCm} cm section`} onClick={p.onSection} style={{ left: ov.l, top: ov.t, width: ov.w, height: ov.h }} />
      )}
      <span className="ss-label">{p.label ?? 'Placement preview'}</span>
    </div>
  )
}

/* Plain two-dimensional fallback if CSS 3D is unavailable or the scene errors. Never blocks booking. */
export function ShelfFallback({ product, facings, shelf }: { product?: Product | null; facings: number; shelf: Shelf }) {
  const { db } = useStore()
  const max = product ? Math.min(5, maxFronts(shelf.widthCm, product.packWidthCm)) : 0
  const n = Math.min(facings, max)
  const brand = product ? (db.suppliers.find((s) => s.id === product.supplierId)?.name.split(' ')[0].toLowerCase() ?? '') : ''
  return (
    <div className="ss-fallback" role="img" aria-label={product ? `${n} packs of ${product.name} on a ${shelf.widthCm} cm shelf` : 'Empty shelf section'}>
      <div className="ss-fb-row">
        {product && Array.from({ length: n }).map((_, i) => (
          <div key={i} style={{ width: `${(product.packWidthCm / shelf.widthCm) * 100}%`, aspectRatio: `${product.packWidthCm}/${product.packHeightCm}` }}>
            <PackArt product={product} brand={brand} />
          </div>
        ))}
      </div>
      <div className="ss-fb-board" />
      <span className="ss-label">Placement preview</span>
    </div>
  )
}

export class SceneBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { err: boolean }> {
  state = { err: false }
  static getDerivedStateFromError() {
    return { err: true }
  }
  render() {
    return this.state.err ? this.props.fallback : this.props.children
  }
}

export function SafeShelfScene(p: SceneProps) {
  const fb = <ShelfFallback product={p.product} facings={p.facings} shelf={p.shelf} />
  if (!cssDepthSupported()) return fb
  return (
    <SceneBoundary fallback={fb}>
      <ShelfScene {...p} />
    </SceneBoundary>
  )
}
