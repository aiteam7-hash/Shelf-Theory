import { describe, expect, it } from 'vitest'
import { LayoutDashboard, Search } from 'lucide-react'
import { buildSeed } from '../lib/seed'
import { paletteEntries } from './CommandPalette'

const db = buildSeed()
const nav = [
  { to: '/app/x/overview', label: 'Overview', icon: LayoutDashboard },
  { to: '/shelves', label: 'Find shelves', icon: Search },
]

describe('paletteEntries', () => {
  it('shows a brand only its own trials and products', () => {
    const sup = db.bookings[0].supplierId
    const e = paletteEntries(db, 'supplier', { supplierId: sup, storeId: '' }, nav)
    const trials = e.filter((x) => x.group === 'Trials')
    expect(trials.length).toBe(db.bookings.filter((b) => b.supplierId === sup).length)
    expect(e.filter((x) => x.group === 'Products').length).toBe(db.products.filter((p) => p.supplierId === sup).length)
    expect(e.filter((x) => x.label === 'Find shelves').length).toBe(1)
    expect(e.find((x) => x.label === 'Overview')?.group).toBe('Pages')
  })
  it('shows a store only its own shelves and trials', () => {
    const st = db.bookings[0].storeId
    const e = paletteEntries(db, 'retailer', { supplierId: '', storeId: st }, nav)
    expect(e.filter((x) => x.group === 'Shelves').every((x) => db.shelves.find((s) => s.id === x.id)?.storeId === st)).toBe(true)
    expect(e.filter((x) => x.group === 'Trials').length).toBe(db.bookings.filter((b) => b.storeId === st).length)
    expect(e.filter((x) => x.group === 'Stores').map((x) => x.id)).toEqual([st])
  })
  it('gives admin every booking, linked to the admin booking page', () => {
    const e = paletteEntries(db, 'admin', { supplierId: '', storeId: '' }, nav).filter((x) => x.group === 'Bookings')
    expect(e.length).toBe(db.bookings.length)
    expect(e.every((x) => x.to === `/app/admin/bookings/${x.id}`)).toBe(true)
  })
})
