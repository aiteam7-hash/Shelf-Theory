import type { Shelf, Store } from './types'

export interface LatLng {
  lat: number
  lng: number
}

/** Rough centre of each Bengaluru neighbourhood we serve. Pins are approximate by design: no street address is geocoded. */
export const CENTROIDS: Record<string, LatLng> = {
  Indiranagar: { lat: 12.9719, lng: 77.6412 },
  'HSR Layout': { lat: 12.9116, lng: 77.6474 },
  Koramangala: { lat: 12.9352, lng: 77.6245 },
  Jayanagar: { lat: 12.925, lng: 77.5938 },
  Basavanagudi: { lat: 12.9422, lng: 77.5737 },
  'JP Nagar': { lat: 12.9063, lng: 77.5857 },
  Whitefield: { lat: 12.9698, lng: 77.75 },
  Malleshwaram: { lat: 13.0031, lng: 77.5643 },
  Rajajinagar: { lat: 12.9916, lng: 77.5544 },
  'Electronic City': { lat: 12.8452, lng: 77.6602 },
}

/** MG Road: where a store lands when its neighbourhood is not in the table. */
export const CITY_CENTRE: LatLng = { lat: 12.9756, lng: 77.605 }

/** Bengaluru Urban, generously: every pin must fall inside. [west, south, east, north] */
export const BENGALURU_BOUNDS = [77.35, 12.75, 77.85, 13.2] as const

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')
const BY_NAME = new Map(Object.entries(CENTROIDS).map(([k, v]) => [norm(k), v]))

export const neighbourhoodLatLng = (name: string): LatLng | undefined => BY_NAME.get(norm(name))

/** FNV-1a: a stable 32-bit hash so a store's pin never moves between visits. */
function hash(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return h >>> 0
}

const MAX_OFFSET_M = 350

/** The store's approximate position: its neighbourhood centre nudged up to 350 m in a direction fixed by its id, so pins in one area do not stack. */
export function storeLatLng(store: Pick<Store, 'id' | 'neighbourhood'>): LatLng {
  const c = neighbourhoodLatLng(store.neighbourhood) ?? CITY_CENTRE
  const h = hash(store.id)
  const angle = ((h & 0xffff) / 0x10000) * 2 * Math.PI
  const dist = Math.sqrt((h >>> 16) / 0x10000) * MAX_OFFSET_M // sqrt spreads pins evenly over the disc
  const dLat = (dist * Math.cos(angle)) / 111_320
  const dLng = (dist * Math.sin(angle)) / (111_320 * Math.cos((c.lat * Math.PI) / 180))
  return { lat: c.lat + dLat, lng: c.lng + dLng }
}

export interface MapPin extends LatLng {
  store: Store
  open: number
  minFeePaise: number
}

/** One pin per store that has at least one open shelf in `shelves`, with its open count and cheapest fee. */
export function mapPins(stores: Store[], shelves: Shelf[]): MapPin[] {
  const by = new Map<string, Shelf[]>()
  for (const s of shelves) {
    if (s.status !== 'open') continue
    const list = by.get(s.storeId)
    if (list) list.push(s)
    else by.set(s.storeId, [s])
  }
  return stores.flatMap((store) => {
    const list = by.get(store.id)
    if (!list) return []
    return [{ store, open: list.length, minFeePaise: Math.min(...list.map((s) => s.feePaise)), ...storeLatLng(store) }]
  })
}

type Box = { left: number; top: number; right: number; bottom: number }
/**
 * How far to pan the map ([dx, dy] px, maplibre panBy sense) so `card` sits inside `box` with `edge` px to spare.
 * A card larger than the box keeps its left and top edges in view.
 */
export function overflow(card: Box, box: Box, edge: number): [number, number] {
  const axis = (lo: number, hi: number, min: number, max: number) => (lo < min ? lo - min : hi > max ? hi - max : 0)
  return [axis(card.left, card.right, box.left + edge, box.right - edge), axis(card.top, card.bottom, box.top + edge, box.bottom - edge)]
}
