import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useReducedMotion } from 'motion/react'
import type { Holo } from './holo'

/** Where the light rests with no pointer on the card, and how much foil shows there. */
const IDLE = { x: 0.78, y: 0.16, h: 0.35 }

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/** Pointer position inside the card, 0 to 1 from the top-left corner. */
export function pointerUv(rect: { left: number; top: number; width: number; height: number }, clientX: number, clientY: number): [number, number] {
  return [clamp01((clientX - rect.left) / Math.max(1, rect.width)), clamp01((clientY - rect.top) / Math.max(1, rect.height))]
}

/** Phone tilt to a light position: 25 degrees either way spans the card; beta is measured from how it was first held. */
export function tiltUv(beta: number, gamma: number, baseBeta: number): [number, number] {
  return [clamp01(0.5 + gamma / 50), clamp01(0.5 + (beta - baseBeta) / 50)]
}

/**
 * A card with a foil laminate under its content. With WebGPU the foil is a vgpu shader that follows the pointer
 * (or the phone's tilt, where that needs no permission prompt); otherwise a CSS foil follows the same position
 * through --hx, --hy and --ho. Under reduced motion the CSS foil stands still and no GPU code loads.
 * Styles: .holo, .holo-foil and .holo-canvas in src/pages/checkout.css.
 */
export function HoloCard({ className = '', children }: { className?: string; children: ReactNode }) {
  const reduce = useReducedMotion()
  const [gpuLive, setGpuLive] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const el = box.current
    if (!el || reduce) return
    let dead = false
    let holo: Holo | null = null
    let visible = true
    let tilted = false
    let baseBeta: number | null = null
    const at = { ...IDLE }
    const apply = () => {
      el.style.setProperty('--hx', `${(at.x * 100).toFixed(1)}%`)
      el.style.setProperty('--hy', `${(at.y * 100).toFixed(1)}%`)
      el.style.setProperty('--ho', at.h.toFixed(2))
      holo?.set(at.x, at.y, at.h)
    }
    const move = (e: PointerEvent) => {
      ;[at.x, at.y] = pointerUv(el.getBoundingClientRect(), e.clientX, e.clientY)
      at.h = 1
      apply()
    }
    const leave = () => {
      if (tilted) return
      Object.assign(at, IDLE)
      apply()
    }
    const tilt = (e: DeviceOrientationEvent) => {
      if (e.beta == null || e.gamma == null) return
      baseBeta ??= e.beta
      tilted = true
      ;[at.x, at.y] = tiltUv(e.beta, e.gamma, baseBeta)
      at.h = 0.85
      apply()
    }
    el.addEventListener('pointermove', move, { passive: true })
    el.addEventListener('pointerdown', move, { passive: true })
    el.addEventListener('pointerleave', leave)
    // iOS asks permission for orientation; there the foil stays on the pointer rather than prompting
    const DOE = typeof DeviceOrientationEvent === 'undefined' ? null : (DeviceOrientationEvent as unknown as { requestPermission?: unknown })
    const useTilt = !!DOE && typeof DOE.requestPermission !== 'function' && matchMedia('(pointer: coarse)').matches
    if (useTilt) window.addEventListener('deviceorientation', tilt)
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      holo?.setActive(visible)
    })
    io.observe(el)
    apply()

    if ('gpu' in navigator && canvas.current) {
      const c = canvas.current
      import('./holo')
        .then(({ startHolo }) => startHolo(c, () => !dead && setGpuLive(true), () => dead))
        .then((h) => {
          if (dead) return h?.dispose()
          if (!h) return
          holo = h
          h.set(at.x, at.y, at.h)
          h.setActive(visible)
        })
        .catch(() => {})
    }
    return () => {
      dead = true
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerdown', move)
      el.removeEventListener('pointerleave', leave)
      if (useTilt) window.removeEventListener('deviceorientation', tilt)
      io.disconnect()
      holo?.dispose()
      holo = null
      setGpuLive(false)
    }
  }, [reduce])

  return (
    <div ref={box} className={`holo ${className}`} data-foil={gpuLive ? 'gpu' : 'css'}>
      <span className="holo-foil" aria-hidden="true" />
      {!reduce && <canvas ref={canvas} className="holo-canvas" aria-hidden="true" />}
      {children}
    </div>
  )
}
