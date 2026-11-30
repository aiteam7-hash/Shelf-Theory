import type { Assessment, Booking, DB, Photo, Product, Query, ReturnReq, Shelf, StockEntry, Store, Supplier } from './types.js'
import { addDays, parse, today } from './format.js'

export const SCHEMA = 3
const ts = (date: string, h = 10, m = 30) => {
  const d = parse(date)
  d.setHours(h, m, 0, 0)
  return d.toISOString()
}

export function buildSeed(): DB {
  const T = today()
  const d = (n: number) => addDays(T, n)

  const suppliers: Supplier[] = [
    { id: 'sup-crumbly', name: 'Crumbly', tagline: 'Coin cookies baked in small batches, Bengaluru.', about: 'Three 80 g coin cookie pouches made for neighbourhood counters. Crumbly runs short shelf trials to learn which stores reorder.' },
    { id: 'sup-malabar', name: 'Malabar Crisp Co.', tagline: 'Nendran banana chips fried in coconut oil.', about: 'Family-run banana chips from Thrissur, packed in 150 g pouches. Looking for eye-level snack shelves across Bengaluru.' },
  ]

  const stores: Store[] = [
    { id: 'st1', name: 'Nandini Corner Mart', owner: 'Meenakshi Rao', neighbourhood: 'Indiranagar', address: '12th Main, near the 100 Feet Road junction', about: 'Busy corner store with office-lunch and evening footfall. Strong biscuit and tea-time snack sales.', theme: { wall: '#E9D8BE', shelf: '#8A5A33', awning: '#792E38', accent: '#B89A68', seed: 11 }, interests: ['Cookies & biscuits', 'Tea-time snacks'], terms: 'Daily photo by 8 pm. Unsold packs collected within 3 days of trial end.', footfall: 'About 420 bills a day' },
    { id: 'st2', name: 'Sri Lakshmi Provisions', owner: 'Ramesh Gowda', neighbourhood: 'HSR Layout', address: 'Sector 2, opposite the BDA complex', about: 'Family kirana with a loyal apartment-complex base and a long snack wall by the entrance.', theme: { wall: '#DDE3D0', shelf: '#7A5638', awning: '#2F5D50', accent: '#B89A68', seed: 23 }, interests: ['Banana chips', 'Namkeen', 'Chips'], terms: 'Photos by 7 pm. Fee credited for any day without a photo, subject to review.', footfall: 'About 300 bills a day' },
    { id: 'st3', name: 'Koramangala Daily Needs', owner: 'Farhan Sheikh', neighbourhood: 'Koramangala', address: '5th Block, behind Forum side road', about: 'Young-professional customers who buy small packs. Good for premium biscuits and healthy snacks.', theme: { wall: '#E8DCCF', shelf: '#6E4B33', awning: '#B5651D', accent: '#B89A68', seed: 37 }, interests: ['Cookies & biscuits', 'Healthy snacks'], terms: 'Photo any time before closing. Returns collected from the store.', footfall: 'About 360 bills a day' },
    { id: 'st4', name: 'Jayanagar Kirana & Co', owner: 'Suresh Iyengar', neighbourhood: 'Jayanagar', address: '4th Block, near the shopping complex', about: 'Three-generation store known for fresh chips and namkeen. Window display faces a busy pavement.', theme: { wall: '#D9E0E6', shelf: '#7B5B3E', awning: '#3D4F6B', accent: '#B89A68', seed: 41 }, interests: ['Chips & namkeen', 'Banana chips'], terms: 'Photo by 6 pm. Trial extended for missed days by agreement.', footfall: 'About 280 bills a day' },
    { id: 'st5', name: 'Annapurna Stores', owner: 'Kavitha Murthy', neighbourhood: 'Basavanagudi', address: 'Bull Temple Road, next to the flower market', about: 'Traditional store with weekend rush and festival-season spikes.', theme: { wall: '#EBDDE0', shelf: '#856044', awning: '#9B6B2F', accent: '#B89A68', seed: 53 }, interests: ['Banana chips', 'Healthy snacks'], terms: 'Photo by 7 pm. Unsold packs returned or settled at supplier price.', footfall: 'About 250 bills a day' },
    { id: 'st6', name: 'Gowri Super Store', owner: 'Gowri Nair', neighbourhood: 'JP Nagar', address: '2nd Phase, 15th Cross', about: 'Neighbourhood supermarket with a long checkout queue and an impulse-buy counter.', theme: { wall: '#E3E4CF', shelf: '#70502F', awning: '#4F6B3A', accent: '#B89A68', seed: 67 }, interests: ['Cookies & biscuits', 'Impulse snacks'], terms: 'Photo by 8 pm. Returns confirmed within 7 days.', footfall: 'About 340 bills a day' },
  ]

  const shelf = (id: string, storeId: string, title: string, location: string, w: number, cat: string, wanted: string, feeRs: number, days: number, from: number, until: number, status: Shelf['status'] = 'open', h = 38): Shelf => ({
    id, storeId, title, location, widthCm: w, heightCm: h, depthCm: 28, category: cat, wanted, feePaise: feeRs * 100, durationDays: days,
    availableFrom: d(from), availableUntil: d(until), returnTerms: 'Unsold packs returned or settled at supplier price within 7 days.', status,
  })
  const shelves: Shelf[] = [
    shelf('sh1', 'st1', 'Snack aisle, eye level', 'Eye level snack aisle, 60 cm wide', 60, 'Cookies & biscuits', 'Premium cookies or biscuits in small packs. Packs under ₹250.', 6500, 14, -6, 45, 'booked'),
    shelf('sh2', 'st1', 'Counter shelf', 'Counter shelf beside billing, 45 cm wide', 45, 'Impulse snacks', 'Small impulse snacks priced under ₹100 that sell while customers wait.', 3800, 7, 1, 40, 'open', 30),
    shelf('sh3', 'st2', 'Snack aisle, eye level', 'Eye level snack aisle, 60 cm wide', 60, 'Banana chips', 'Banana chips for a 14-day trial. Kerala-style, fried in coconut oil preferred.', 10000, 14, -13, 45, 'booked'),
    shelf('sh4', 'st2', 'Entrance rack', 'Bottom rack near the entrance, 80 cm wide', 80, 'Chips & namkeen', 'Family-size namkeen and chips. Bulk packs welcome.', 2200, 7, 2, 40, 'open', 34),
    shelf('sh5', 'st3', 'Biscuit gondola', 'Cookie and biscuit gondola, 60 cm wide', 60, 'Cookies & biscuits', 'Premium cookies for young professionals. Interested in repeat suppliers.', 7500, 14, 3, 50),
    shelf('sh6', 'st3', 'Counter shelf', 'Counter shelf beside billing, 40 cm wide', 40, 'Impulse snacks', 'Single-serve snacks. Pack width up to 13 cm.', 3200, 7, 1, 35, 'open', 30),
    shelf('sh7', 'st4', 'Window display', 'Window-side display shelf, 72 cm wide', 72, 'Chips & namkeen', 'Banana chips and namkeen. Pavement footfall sees this shelf first.', 5400, 10, 2, 40, 'open', 42),
    shelf('sh8', 'st5', 'Snack aisle, eye level', 'Eye level snack aisle, 60 cm wide', 60, 'Banana chips', 'Banana chips or chip varieties. Festival-season demand.', 4500, 14, 1, 40, 'booked'),
    shelf('sh9', 'st5', 'Healthy snack shelf', 'Dry-fruit and healthy snack shelf, 60 cm wide', 60, 'Healthy snacks', 'Millet, nut and baked snacks. Clear ingredient labels.', 5200, 14, 2, 45),
    shelf('sh10', 'st6', 'Snack aisle, eye level', 'Eye level snack aisle, 60 cm wide', 60, 'Cookies & biscuits', 'Cookies or biscuits. Open to two suppliers on rotation.', 5900, 14, -30, 40, 'booked'),
    shelf('sh11', 'st6', 'Checkout counter', 'Checkout counter shelf, 36 cm wide', 36, 'Impulse snacks', 'Small packs under ₹150 for the checkout queue.', 2400, 7, 1, 30, 'open', 28),
  ]

  const prod = (id: string, supplierId: string, name: string, variant: string, cat: string, mrp: number, proceeds: number, cost: number, size: string, w: number, h: number, qty: number, art: Product['art']): Product => ({
    id, supplierId, name, variant, category: cat, mrpPaise: mrp * 100, proceedsPaise: proceeds * 100, costPaise: cost * 100, packSize: size, packWidthCm: w, packHeightCm: h, qtyAvailable: qty, art,
  })
  const products: Product[] = [
    prod('p1', 'sup-crumbly', 'Choco Chips', 'Crumbly coin cookies', 'Cookies', 229, 168, 96, '80 g', 12, 17, 180, { bg: '#7A4A2A', bg2: '#432514', ink: '#FFF4E2', accent: '#E3A857', kind: 'cookie' }),
    prod('p2', 'sup-crumbly', 'Double Chocolate', 'Crumbly coin cookies', 'Cookies', 229, 168, 99, '80 g', 12, 17, 150, { bg: '#2B1B15', bg2: '#120B08', ink: '#F7E8D6', accent: '#C98A5B', kind: 'cookie' }),
    prod('p3', 'sup-crumbly', 'Red Velvet Choco Chips', 'Crumbly coin cookies', 'Cookies', 229, 168, 101, '80 g', 12, 17, 120, { bg: '#A82233', bg2: '#5D0F1B', ink: '#FFF1E6', accent: '#F3D2BE', kind: 'cookie' }),
    prod('p4', 'sup-malabar', 'Salted Banana Chips', 'Nendran, coconut oil', 'Banana chips', 120, 78, 46, '150 g', 14, 20, 120, { bg: '#F2C230', bg2: '#D99A10', ink: '#3A2A00', accent: '#2F7D3A', kind: 'chips' }),
    prod('p5', 'sup-malabar', 'Pepper Banana Chips', 'Nendran, coconut oil', 'Banana chips', 120, 78, 48, '150 g', 14, 20, 90, { bg: '#E7A21A', bg2: '#A9561C', ink: '#2A1600', accent: '#1F1F1F', kind: 'chips' }),
    prod('p6', 'sup-malabar', 'Sweet Jaggery Banana Chips', 'Nendran, coconut oil', 'Banana chips', 130, 86, 55, '150 g', 14, 20, 60, { bg: '#F7D154', bg2: '#E39B2B', ink: '#4A1F0D', accent: '#A63D2F', kind: 'chips' }),
  ]

  const bk = (id: string, sh: string, sup: string, p: string, facings: number, qty: number, start: number, status: Booking['status'], extra: Partial<Booking> = {}): Booking => {
    const s = shelves.find((x) => x.id === sh)!
    return {
      id, shelfId: sh, storeId: s.storeId, supplierId: sup, productId: p, facings, qty, startDate: d(start), endDate: d(start + s.durationDays - 1), durationDays: s.durationDays,
      status, feePaise: s.feePaise, commissionBps: 1000, createdAt: ts(d(start - 3), 11), ...extra,
    }
  }
  const bookings: Booking[] = [
    bk('b1', 'sh1', 'sup-crumbly', 'p1', 5, 48, -6, 'active', { paymentId: 'pay-b1' }),
    bk('b2', 'sh3', 'sup-malabar', 'p4', 4, 50, -13, 'active', { paymentId: 'pay-b2' }),
    bk('b3', 'sh5', 'sup-crumbly', 'p1', 5, 40, -38, 'completed', { paymentId: 'pay-b3', payoutPaid: true }),
    bk('b4', 'sh7', 'sup-malabar', 'p5', 4, 40, 2, 'requested', { note: 'Happy to restock mid-trial if the window shelf sells well.' }),
    bk('b5', 'sh8', 'sup-malabar', 'p4', 5, 30, 1, 'confirmed', { paymentId: 'pay-b5', createdAt: new Date(Date.now() - 2 * 60000).toISOString() }),
    bk('b6', 'sh10', 'sup-crumbly', 'p1', 5, 40, -30, 'active', { paymentId: 'pay-b6' }),
  ]

  const payments = bookings
    .filter((b) => b.paymentId)
    .map((b) => ({ id: b.paymentId!, bookingId: b.id, amountPaise: b.feePaise, method: 'simulated' as const, status: 'succeeded' as const, receiptNo: 'SL-' + b.id.toUpperCase() + '01', ts: b.createdAt }))

  const stock: StockEntry[] = []
  let n = 0
  const add = (bookingId: string, date: string, kind: StockEntry['kind'], qty: number, extra: Partial<StockEntry> = {}) =>
    stock.push({ id: 'se' + ++n, bookingId, date, kind, qty, by: 'seed', ts: ts(date, 19), ...extra })
  const sales = (bookingId: string, start: number, list: number[]) => list.forEach((q, i) => q > 0 && add(bookingId, d(start + i), 'sold', q))

  add('b1', d(-6), 'delivered', 48)
  sales('b1', -6, [4, 6, 3, 5, 2, 3])
  add('b2', d(-13), 'delivered', 50)
  sales('b2', -12, [2, 3, 2, 3, 2, 3, 2, 3, 3, 2, 3, 2])
  add('b3', d(-38), 'delivered', 40)
  add('b3', d(-30), 'damaged', 1, { reason: 'Pouch split while restocking' })
  sales('b3', -38, [3, 2, 3, 3, 2, 3, 3, 2, 3, 3, 2, 3, 2, 2])
  add('b3', d(-24), 'returned', 3)
  add('b6', d(-30), 'delivered', 40)
  sales('b6', -30, [1, 2, 2, 1, 2, 2, 1, 2, 2, 1, 2, 2, 1, 1])

  const photos: Photo[] = []
  const photo = (bookingId: string, productId: string, date: string, variant: number, a: Assessment): Photo => ({
    id: `ph-${bookingId}-${date}`, bookingId, productId, date, ts: ts(date, 17, 40 + (variant % 15)), seedArt: { variant }, hash: `seed-${bookingId}-${date}`, assessment: a,
  })
  const vis = (reason = 'Sample assessment: the pouches are visible in the agreed section.'): Assessment => ({ outcome: 'visible', reason, origin: 'sample' })
  const fill = (b: Booking, from: number, to: number, skip: Record<number, Assessment | null> = {}) => {
    for (let i = from; i <= to; i++) {
      const date = d(i)
      if (date < b.startDate || date > b.endDate) continue
      const s = skip[i]
      if (s === null) continue
      photos.push(photo(b.id, b.productId, date, i + 40, s ?? vis()))
    }
  }
  const [b1, b2, b3, , , b6] = bookings
  fill(b1, -6, -1, {
    [-3]: null,
    [-2]: { outcome: 'needs_clearer', reason: 'Sample assessment: the photo is too dark to confirm the product.', origin: 'sample' },
    [-1]: { outcome: 'needs_review', reason: 'Sample assessment: packs appear to sit left of the agreed section.', origin: 'sample' },
  })
  fill(b2, -13, -1, {
    [-9]: null,
    [-4]: { outcome: 'needs_clearer', reason: 'Sample assessment: the photo is blurred.', origin: 'sample' },
  })
  fill(b3, -38, -25)
  fill(b6, -30, -17, { [-26]: null, [-22]: null })

  const queries: Query[] = [
    {
      id: 'q1', bookingId: 'b2', date: d(-9), status: 'open', createdAt: ts(d(-8), 9),
      messages: [{ by: 'supplier', text: 'I didn’t receive evidence for today’s placement.', ts: ts(d(-8), 9) }],
    },
    {
      id: 'q2', bookingId: 'b6', date: d(-26), status: 'resolved', createdAt: ts(d(-25), 9),
      messages: [
        { by: 'supplier', text: 'I didn’t receive evidence for today’s placement.', ts: ts(d(-25), 9) },
        { by: 'retailer', text: 'Phone was out of battery that evening. Sorry.', ts: ts(d(-25), 12) },
        { by: 'admin', text: 'Admin credited ₹421.43: One missed day credited at the daily rate.', ts: ts(d(-24), 10) },
      ],
      resolution: { action: 'credit', reason: 'One missed day credited at the daily rate.', amountPaise: Math.round((5900 * 100) / 14), ts: ts(d(-24), 10) },
    },
  ]

  const returns: ReturnReq[] = [
    { id: 'rt1', bookingId: 'b3', qty: 3, mode: 'return', status: 'completed', requestedBy: 'retailer', createdAt: ts(d(-26), 9), confirmedQty: 3, completedAt: ts(d(-24), 12) },
    { id: 'rt2', bookingId: 'b6', qty: 18, mode: 'return', status: 'acknowledged', requestedBy: 'retailer', createdAt: ts(d(-16), 9) },
  ]

  const activity = [
    { id: 'a1', ts: ts(d(-1), 18), text: 'Shelf photo for yesterday added at Nandini Corner Mart', bookingId: 'b1' },
    { id: 'a2', ts: ts(d(-2), 17), text: '3 × Salted Banana Chips sold at Sri Lakshmi Provisions', bookingId: 'b2' },
  ]

  return { schema: SCHEMA, anchor: T, suppliers, stores, shelves, products, bookings, stock, photos, queries, returns, payments, invites: [], activity }
}
