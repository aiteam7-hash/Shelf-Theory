import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import { PHOTOS, photoSet, photoSrc, type PhotoKey } from '../lib/photos'
import type { Develop } from './develop'

/** How long the photograph takes to develop; the hero's words enter over the same 1.4 s. */
export const DEVELOP_MS = 1400

type Mode = 'pending' | 'live' | 'still'

/**
 * The hero photograph. With WebGPU and motion allowed it develops through a vgpu shader, timed from `start`
 * (the moment the hero's words begin to enter), pausing while the hero is off screen. With the photo's baked depth
 * map (scripts/bake-depth.mjs) the canvas then stays and the photograph leans toward the pointer, or the phone's
 * tilt, in slight 2.5D parallax; without one the canvas goes and the plain photograph stays. Without WebGPU, or under reduced motion, it is the plain photograph from
 * the first paint. `onReady` fires once the first developed frame is up, or at once for the plain photograph.
 */
export function HeroPhoto({ photo, focus, start, onReady, className }: { photo: PhotoKey; focus: [number, number]; start: number | null; onReady: () => void; className?: string }) {
  const reduce = useReducedMotion()
  const [canRun] = useState(() => !reduce && typeof navigator !== 'undefined' && 'gpu' in navigator)
  const [mode, setMode] = useState<Mode>(canRun ? 'pending' : 'still')
  const box = useRef<HTMLDivElement>(null)
  const img = useRef<HTMLImageElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const dev = useRef<Develop | null>(null)
  // the develop clock: it runs from `start` and stands still while the hero is off screen
  const clock = useRef({ start: null as number | null, paused: 0, hiddenAt: null as number | null, visible: true })
  const ready = useRef(onReady)
  ready.current = onReady

  useEffect(() => {
    if (!canRun) {
      ready.current()
      return
    }
    let dead = false
    let drawn = false
    let gone = false
    const still = () => {
      if (dead || gone) return
      gone = true
      dev.current?.dispose()
      dev.current = null
      setMode('still')
      ready.current()
    }
    // a slow GPU start (or no frames yet) gives the plain photograph rather than holding the hero
    const safety = window.setTimeout(() => !drawn && still(), 1200)
    const io = new IntersectionObserver(([e]) => {
      const c = clock.current
      c.visible = e.isIntersecting
      if (!e.isIntersecting && c.hiddenAt === null) c.hiddenAt = performance.now()
      if (e.isIntersecting && c.hiddenAt !== null) {
        c.paused += performance.now() - c.hiddenAt
        c.hiddenAt = null
      }
      dev.current?.setActive(e.isIntersecting)
    })
    if (box.current) io.observe(box.current)
    import('./develop')
      .then(({ startDevelop }) =>
        startDevelop(
          canvas.current!,
          img.current!,
          {
            focus,
            depthSrc: `/photos/${photo}-depth.webp`,
            progress: () => {
              const c = clock.current
              if (c.start === null) return null
              return ((c.hiddenAt ?? performance.now()) - c.start - c.paused) / DEVELOP_MS
            },
            onFirstFrame: () => {
              if (dead || gone) return
              drawn = true
              setMode('live')
              ready.current()
            },
            onDone: still,
          },
          () => dead,
        ),
      )
      .then((d) => {
        if (dead || gone) return d?.dispose()
        if (!d) return still()
        dev.current = d
        d.setActive(clock.current.visible)
      })
      .catch(still)
    return () => {
      dead = true
      window.clearTimeout(safety)
      io.disconnect()
      dev.current?.dispose()
      dev.current = null
    }
    // mounts once: the photograph and its focus do not change while the hero stands
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (start === null || clock.current.start !== null) return
    clock.current.start = start
    // the words entered while the hero was out of view (a page opened at an anchor): no develop to sync with
    if (!clock.current.visible && mode !== 'still') {
      dev.current?.dispose()
      dev.current = null
      setMode('still')
    }
  }, [start, mode])

  return (
    <div ref={box} className={className} data-develop={mode}>
      <img
        ref={img}
        src={photoSrc(photo)}
        srcSet={photoSet(photo)}
        sizes="100vw"
        alt={PHOTOS[photo].alt}
        loading="eager"
        fetchPriority="high"
        decoding="async"
        style={{ objectPosition: `${focus[0] * 100}% ${focus[1] * 100}%` }}
      />
      {mode !== 'still' && <canvas ref={canvas} aria-hidden="true" />}
    </div>
  )
}
