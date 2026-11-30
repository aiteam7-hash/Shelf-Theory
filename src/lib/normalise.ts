import type { DB } from './types.js'
import { SCHEMA } from './seed.js'
import { addDays, diffDays, today } from './format.js'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}/
// Keep the demo clock meaningful: when the app is reopened on a later day, shift every date so "today" stays "today".
function shiftDates(v: any, delta: number): any {
  if (typeof v === 'string') return ISO_DATE.test(v) && (v.length === 10 || v[10] === 'T') ? addDays(v.slice(0, 10), delta) + v.slice(10) : v
  if (Array.isArray(v)) return v.map((x) => shiftDates(x, delta))
  if (v && typeof v === 'object') {
    const o: any = {}
    for (const k of Object.keys(v)) o[k] = k === 'imageUrl' ? v[k] : shiftDates(v[k], delta)
    return o
  }
  return v
}

/** A stored marketplace document brought up to today, or null when it is from another schema. Shared by the browser and the server. */
export function normalise(raw: any): DB | null {
  if (!raw || raw.schema !== SCHEMA || !raw.anchor) return null
  const delta = diffDays(today(), raw.anchor)
  const db = delta === 0 ? raw : (shiftDates(raw, delta) as DB)
  db.anchor = today()
  return db
}
