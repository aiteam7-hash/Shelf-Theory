// Pure math for the hero's depth parallax: where the pointer (or the phone's tilt) points, and how the view eases there.

/** Largest parallax shift of the nearest pixel, as a fraction of the canvas width (each way). */
export const MAX_SHIFT = 0.024
/** Canvas zoom while the depth view is on, so a shifted edge never shows past the photograph. */
export const OVERSCAN = 1.06
/** Tilt, in degrees, that reaches the edge of the parallax range. */
const TILT_RANGE = 25

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Pointer position over a box, as -0.5..0.5 on each axis (0 = centre), clamped at the edges. */
export function pointerTarget(x: number, y: number, r: { left: number; top: number; width: number; height: number }): [number, number] {
  return [clamp((x - r.left) / (r.width || 1), 0, 1) - 0.5, clamp((y - r.top) / (r.height || 1), 0, 1) - 0.5]
}

/** Device tilt relative to how the phone was first held, as -0.5..0.5 on each axis. */
export function tiltTarget(gamma: number, beta: number, beta0: number): [number, number] {
  return [clamp(gamma / TILT_RANGE, -1, 1) * 0.5, clamp((beta - beta0) / TILT_RANGE, -1, 1) * 0.5]
}

/** Smallest tilt change (about 0.3 degrees) worth redrawing for; a hand-held phone jitters below it on every sensor event. */
export const TILT_DEADZONE = 0.3 / TILT_RANGE / 2

/** Whether a new tilt aim differs enough from the current one to wake the render loop. */
export const tiltMoved = (aim: readonly number[], next: readonly number[]) =>
  Math.abs(next[0] - aim[0]) >= TILT_DEADZONE || Math.abs(next[1] - aim[1]) >= TILT_DEADZONE

export interface Spring {
  x: number
  v: number
}

/**
 * One step of a critically damped spring toward `target` (exact for any dt, so a dropped frame never overshoots).
 * Returns true once it has settled, snapping onto the target.
 */
export function springStep(s: Spring, target: number, omega: number, dt: number): boolean {
  const d = s.x - target
  const e = Math.exp(-omega * dt)
  const k = (s.v + omega * d) * dt
  s.x = target + (d + k) * e
  s.v = (s.v - omega * k) * e
  if (Math.abs(s.x - target) < 1e-4 && Math.abs(s.v) < 1e-3) {
    s.x = target
    s.v = 0
    return true
  }
  return false
}

/** No pointer or tilt for this long and the view drifts by itself, so the depth reads on every device. */
export const DRIFT_IDLE_MS = 2500
/** How long the view drifts before it settles and the GPU rests (WCAG 2.2.2: motion that starts by itself stops by itself). */
export const DRIFT_FOR_MS = 20000

/** A slow, never-repeating look-around (two incommensurate sines) at time `t` seconds, inside the -0.5..0.5 aim range. */
export function driftAim(t: number): [number, number] {
  return [0.42 * Math.sin(t * 0.33), 0.26 * Math.sin(t * 0.21 + 1.3)]
}
