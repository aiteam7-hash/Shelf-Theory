// The intro film as a scroll timeline: the section pins for about two screens and the scroll position is the
// playhead (down plays, up rewinds, no autoplay). Desktop draws preloaded WebP frames to a canvas; phones scrub the
// 1080p video; reduced motion gets the poster and static text. Frames and video come from video/render.mjs (vgpu).
import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import { Link } from 'react-router-dom'
import './introscrub.css'

const FRAMES = 360
const FPS = 30
const frameUrl = (i: number) => `/intro/1600/${String(i).padStart(3, '0')}.webp`
// story beats as [fade in start, fully in, fully out start, gone], in timeline fractions
const BEATS: { id: string; text: string; at: [number, number, number, number]; big?: boolean }[] = [
  { id: 'h', text: 'Find a shelf for your next bestseller', at: [-1, 0, 0.16, 0.24], big: true },
  { id: 'c1', text: 'Your pack, on a measured shelf', at: [0.28, 0.34, 0.5, 0.56] },
  { id: 'c2', text: 'Photographed in the store every evening', at: [0.6, 0.66, 0.78, 0.84] },
  { id: 'c3', text: 'Shelf trials in Bengaluru kirana stores', at: [0.86, 0.92, 2, 2] },
]
const beatAlpha = (p: number, [a, b, c, d]: [number, number, number, number]) => (p <= a || p >= d ? 0 : p < b ? (p - a) / (b - a) : p <= c ? 1 : 1 - (p - c) / (d - c))

export function IntroScrub() {
  const reduce = useReducedMotion()
  const [mobile] = useState(() => typeof window !== 'undefined' && (window.matchMedia('(max-width: 767px)').matches || window.matchMedia('(pointer: coarse)').matches))
  const section = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const beats = useRef<(HTMLParagraphElement | null)[]>([])
  const bar = useRef<HTMLSpanElement>(null)
  const cta = useRef<HTMLDivElement>(null)
  const [loaded, setLoaded] = useState(0)

  useEffect(() => {
    if (reduce) return
    const el = section.current!
    const imgs: (HTMLImageElement | null)[] = new Array(FRAMES).fill(null)
    let dead = false

    // desktop: preload every frame; the first and every 30th load first so scrubbing has something to show at once
    if (!mobile) {
      const order = [...Array(FRAMES).keys()].sort((a, b) => (a % 30 === 0 ? -1 : 0) - (b % 30 === 0 ? -1 : 0) || a - b)
      let n = 0
      let next = 0
      const pump = () => {
        if (dead || next >= order.length) return
        const i = order[next++]
        const img = new Image()
        img.decoding = 'async'
        img.src = frameUrl(i)
        img
          .decode()
          .then(() => {
            if (dead) return
            imgs[i] = img
            setLoaded(++n)
          })
          .catch(() => {})
          .finally(pump)
      }
      for (let k = 0; k < 6; k++) pump()
    }

    // the nearest frame that has loaded, so an early fast scroll never shows a blank canvas
    const nearest = (i: number) => {
      for (let d = 0; d < FRAMES; d++) {
        if (imgs[i - d]) return imgs[i - d]
        if (imgs[i + d]) return imgs[i + d]
      }
      return null
    }
    let size = [0, 0]
    const fit = () => {
      const c = canvas.current
      if (!c) return
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      c.width = Math.round(c.clientWidth * dpr)
      c.height = Math.round(c.clientHeight * dpr)
      size = [c.width, c.height]
      drawn = -1
    }
    let drawn = -1
    const draw = (i: number) => {
      const c = canvas.current
      const img = nearest(i)
      if (!c || !img || i === drawn) return
      const ctx = c.getContext('2d')!
      // cover: fill the screen, crop the overflow, keep the centre
      const s = Math.max(size[0] / img.naturalWidth, size[1] / img.naturalHeight)
      const w = img.naturalWidth * s
      const h = img.naturalHeight * s
      ctx.drawImage(img, (size[0] - w) / 2, (size[1] - h) / 2, w, h)
      if (imgs[i]) drawn = i
      c.dataset.frame = String(i)
    }
    fit()
    window.addEventListener('resize', fit)

    let cur = 0
    let raf = 0
    let last = performance.now()
    const tick = (now = performance.now()) => {
      const r = el.getBoundingClientRect()
      const span = el.offsetHeight - window.innerHeight
      const p = Math.min(1, Math.max(0, -r.top / Math.max(1, span)))
      // ease the playhead toward the scroll position by elapsed time, not per frame: buttery at 60-120 Hz and
      // still caught up within ~0.2 s on a slow or throttled device
      const dt = Math.min(0.25, (now - last) / 1000)
      last = now
      cur += (p - cur) * (1 - Math.exp(-dt * 14))
      if (Math.abs(p - cur) < 0.0005) cur = p
      if (mobile) {
        const v = video.current
        if (v && v.readyState >= 2 && v.duration) {
          const t = cur * (v.duration - 1 / FPS)
          if (Math.abs(v.currentTime - t) > 0.5 / FPS) v.currentTime = t
        }
      } else draw(Math.round(cur * (FRAMES - 1)))
      beats.current.forEach((b, k) => {
        if (!b) return
        const a = beatAlpha(cur, BEATS[k].at)
        b.style.opacity = a.toFixed(3)
        b.style.transform = `translate3d(0, ${((1 - a) * 14).toFixed(1)}px, 0)`
      })
      if (bar.current) bar.current.style.transform = `scaleX(${cur.toFixed(4)})`
      // the calls to action arrive with the last beat and only take clicks once they are visible
      if (cta.current) {
        const a = beatAlpha(cur, BEATS[BEATS.length - 1].at)
        cta.current.style.opacity = a.toFixed(3)
        cta.current.style.transform = `translate3d(0, ${((1 - a) * 14).toFixed(1)}px, 0)`
        cta.current.style.pointerEvents = a > 0.6 ? 'auto' : 'none'
      }
      raf = requestAnimationFrame(tick)
    }
    // only run while the section is near the screen
    const io = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf)
      if (e.isIntersecting) raf = requestAnimationFrame(tick)
    })
    io.observe(el)
    return () => {
      dead = true
      io.disconnect()
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', fit)
    }
  }, [reduce, mobile])

  if (reduce)
    return (
      <section className="intro intro--still" aria-label="Shelf Theory: one shelf, many brands">
        <img className="intro-media" src="/intro/poster.jpg" alt="Five snack packs standing on a wooden table in late sun, leaf shadows on the wall behind" />
        <div className="intro-copy">
          <h2 className="intro-h">Find a shelf for your next bestseller</h2>
          <p className="intro-c">Your pack on a measured shelf, photographed in the store every evening.</p>
          <Link className="intro-cta" to="/shelves">See open shelves</Link>
        </div>
      </section>
    )

  return (
    <section ref={section} className="intro" aria-label="Shelf Theory intro: scroll to play">
      <div className="intro-pin">
        <img className="intro-media intro-poster" src="/intro/poster.jpg" alt="" aria-hidden="true" style={{ opacity: mobile || loaded > 0 ? 0 : 1 }} />
        {mobile ? (
          <video ref={video} className="intro-media" src="/intro/intro-1080p.mp4" muted playsInline preload="auto" poster="/intro/first.jpg" aria-hidden="true" />
        ) : (
          <canvas ref={canvas} className="intro-media" aria-hidden="true" />
        )}
        <div className="intro-copy" aria-live="off">
          {BEATS.map((b, k) => (
            <p key={b.id} ref={(n) => void (beats.current[k] = n)} className={b.big ? 'intro-h' : 'intro-c'} style={{ opacity: k === 0 ? 1 : 0 }}>
              {b.text}
            </p>
          ))}
        </div>
        <div ref={cta} className="intro-ctas" style={{ opacity: 0, pointerEvents: 'none' }}>
          <Link className="intro-cta" to="/signup?role=supplier">Start a shelf trial</Link>
          <Link className="intro-cta intro-cta--quiet" to="/shelves">See open shelves</Link>
        </div>
        <p className="intro-hint" aria-hidden="true">Scroll</p>
        <span className="intro-bar" aria-hidden="true">
          <span ref={bar} />
        </span>
        {!mobile && loaded < FRAMES && (
          <span className="intro-loading" aria-hidden="true">
            {Math.round((loaded / FRAMES) * 100)}%
          </span>
        )}
      </div>
      <h2 className="sr-only">Find a shelf for your next bestseller. Your pack on a measured shelf in a Bengaluru kirana store, photographed every evening.</h2>
    </section>
  )
}
