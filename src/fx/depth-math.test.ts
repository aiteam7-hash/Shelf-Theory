import { describe, expect, it } from 'vitest'
import { pointerTarget, springStep, tiltMoved, tiltTarget } from './depth-math'

describe('depth parallax math', () => {
  const box = { left: 100, top: 50, width: 200, height: 100 }

  it('maps the pointer to -0.5..0.5 and clamps outside the box', () => {
    expect(pointerTarget(200, 100, box)).toEqual([0, 0])
    expect(pointerTarget(100, 50, box)).toEqual([-0.5, -0.5])
    expect(pointerTarget(9999, -9999, box)).toEqual([0.5, -0.5])
  })

  it('maps tilt relative to the starting angle and clamps it', () => {
    expect(tiltTarget(0, 40, 40)).toEqual([0, 0])
    expect(tiltTarget(90, -90, 40)).toEqual([0.5, -0.5])
  })

  it('ignores tilt jitter under the deadzone but not a real tilt', () => {
    const aim = tiltTarget(0, 40, 40)
    expect(tiltMoved(aim, tiltTarget(0.1, 40.1, 40))).toBe(false)
    expect(tiltMoved(aim, tiltTarget(0.5, 40, 40))).toBe(true)
    expect(tiltMoved(aim, tiltTarget(0, 39.5, 40))).toBe(true)
  })

  it('settles on the target without overshooting, even with long frames', () => {
    for (const dt of [1 / 120, 1 / 60, 0.25]) {
      const s = { x: 0, v: 0 }
      let done = false
      let max = 0
      for (let i = 0; i < 2000 && !done; i++) {
        done = springStep(s, 0.5, 9, dt)
        max = Math.max(max, s.x)
      }
      expect(done).toBe(true)
      expect(s.x).toBe(0.5)
      expect(max).toBeLessThanOrEqual(0.5)
    }
  })
})

import { driftAim, OVERSCAN as OS, MAX_SHIFT as MS } from './depth-math'
describe('idle drift', () => {
  it('stays inside the aim range and keeps moving', () => {
    const seen = new Set<string>()
    for (let t = 0; t < 120; t += 0.5) {
      const [x, y] = driftAim(t)
      expect(Math.abs(x)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(y)).toBeLessThanOrEqual(0.5)
      seen.add(`${x.toFixed(2)},${y.toFixed(2)}`)
    }
    expect(seen.size).toBeGreaterThan(150)
  })
  it('the overscan always covers the largest shift', () => expect((OS - 1) / 2).toBeGreaterThan(MS))
})
