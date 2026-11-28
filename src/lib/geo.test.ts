import { describe, expect, it } from 'vitest'
import { buildSeed } from './seed'
import { NEIGHBOURHOODS } from './auth'
import { BENGALURU_BOUNDS, CENTROIDS, mapPins, neighbourhoodLatLng, overflow, storeLatLng } from './geo'

const [W, S, E, N] = BENGALURU_BOUNDS
const inside = (p: { lat: number; lng: number }) => p.lng > W && p.lng < E && p.lat > S && p.lat < N
// equirectangular distance in metres; plenty for a few hundred metres
const metres = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const x = (b.lng - a.lng) * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180))
  return Math.hypot(x, b.lat - a.lat) * 111_320
}

describe('geo', () => {
  const db = buildSeed()

  it('knows every sign-up neighbourhood and every seeded store', () => {
    for (const n of NEIGHBOURHOODS) expect(neighbourhoodLatLng(n), n).toBeDefined()
    for (const s of db.stores) expect(neighbourhoodLatLng(s.neighbourhood), s.neighbourhood).toBeDefined()
  })

  it('places each store deterministically, inside Bengaluru, within 350 m of its neighbourhood', () => {
    for (const s of db.stores) {
      const p = storeLatLng(s)
      expect(storeLatLng({ ...s })).toEqual(p)
      expect(inside(p)).toBe(true)
      expect(metres(p, CENTROIDS[s.neighbourhood])).toBeLessThanOrEqual(351)
    }
  })

  it('spreads two stores in one neighbourhood apart and falls back for unknown areas', () => {
    const a = storeLatLng({ id: 'x1', neighbourhood: 'Koramangala' })
    const b = storeLatLng({ id: 'x2', neighbourhood: 'Koramangala' })
    expect(a).not.toEqual(b)
    expect(inside(storeLatLng({ id: 'x3', neighbourhood: 'Nowhere' }))).toBe(true)
    expect(neighbourhoodLatLng('  hsr   layout ')).toEqual(CENTROIDS['HSR Layout'])
  })

  it('pins only stores with open shelves, with the open count and cheapest fee', () => {
    const pins = mapPins(db.stores, db.shelves)
    for (const p of pins) {
      const open = db.shelves.filter((s) => s.storeId === p.store.id && s.status === 'open')
      expect(p.open).toBe(open.length)
      expect(p.minFeePaise).toBe(Math.min(...open.map((s) => s.feePaise)))
    }
    expect(pins.length).toBe(new Set(db.shelves.filter((s) => s.status === 'open').map((s) => s.storeId)).size)
    expect(mapPins(db.stores, [])).toEqual([])
  })
})

describe('overflow', () => {
  const map = { left: 16, top: 0, right: 359, bottom: 560 }
  it('leaves a card that already fits alone', () => {
    expect(overflow({ left: 60, top: 40, right: 320, bottom: 330 }, map, 12)).toEqual([0, 0])
  })
  it('pans a card cut off on the left and bottom back inside, with the edge gap', () => {
    // measured on a 375px phone: the Koramangala card at [-23, 237] x [312, 601]
    expect(overflow({ left: -23, top: 312, right: 237, bottom: 601 }, map, 12)).toEqual([-51, 53])
  })
  it('pans right and up the other way', () => {
    expect(overflow({ left: 200, top: -30, right: 380, bottom: 200 }, map, 12)).toEqual([33, -42])
  })
  it('keeps the left and top edges of a card bigger than the map', () => {
    expect(overflow({ left: 0, top: -10, right: 400, bottom: 700 }, map, 12)).toEqual([-28, -22])
  })
})
