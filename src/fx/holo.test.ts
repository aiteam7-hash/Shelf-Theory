import { describe, expect, it } from 'vitest'
import { follow } from './holo'
import { pointerUv, tiltUv } from './HoloCard'

describe('holo foil', () => {
  it('eases towards the target and never overshoots, whatever the frame time', () => {
    expect(follow(0, 1, 0)).toBe(0)
    const a = follow(0, 1, 1 / 60)
    expect(a).toBeGreaterThan(0)
    expect(a).toBeLessThan(1)
    // a stalled tab (huge dt) is capped, so the light does not jump
    expect(follow(0, 1, 5)).toBeCloseTo(follow(0, 1, 0.1))
    expect(follow(0, 1, 5)).toBeLessThan(1)
    expect(follow(1, 0, -1)).toBe(1)
  })

  it('maps the pointer into the card, clamped at the edges', () => {
    const r = { left: 100, top: 50, width: 200, height: 100 }
    expect(pointerUv(r, 200, 100)).toEqual([0.5, 0.5])
    expect(pointerUv(r, 0, 500)).toEqual([0, 1])
    expect(pointerUv({ ...r, width: 0, height: 0 }, 100, 50)).toEqual([0, 0])
  })

  it('maps tilt relative to how the phone was first held', () => {
    expect(tiltUv(40, 0, 40)).toEqual([0.5, 0.5])
    expect(tiltUv(65, 25, 40)).toEqual([1, 1])
    expect(tiltUv(0, -90, 40)).toEqual([0, 0])
  })
})
