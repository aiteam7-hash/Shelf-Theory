// What the guide asks each role, and how the answers become a real product (brand) or shelf listing (store).
import type { DB, Product, Shelf } from '../lib/types'
import { NEIGHBOURHOODS } from '../lib/auth'
import { addDays, today, uid } from '../lib/format'

export type Ask =
  | { id: string; kind: 'text'; say: string; placeholder: string }
  | { id: string; kind: 'choice'; say: string; options: string[] }
  | { id: string; kind: 'multi'; say: string; options: string[] }
  | { id: string; kind: 'photo'; say: string }

export type Answers = Record<string, string | string[]>

const CATS = ['Cookies and biscuits', 'Chips and namkeen', 'Sweets and mithai', 'Healthy snacks', 'Beverages']
const SPOTS = ['Eye-level aisle', 'Counter top', 'Near billing', 'Entrance rack']

export const BRAND: Ask[] = [
  { id: 'product', kind: 'text', say: 'Which product do you want on a shelf first?', placeholder: 'e.g. Ragi chocolate cookies' },
  { id: 'category', kind: 'choice', say: 'What category is it?', options: CATS },
  { id: 'packaging', kind: 'choice', say: 'How is it packed?', options: ['Pouch', 'Box', 'Jar', 'Bottle', 'Packet'] },
  { id: 'size', kind: 'choice', say: 'And the pack size?', options: ['50 g', '100 g', '150 g', '200 g', '250 g or more'] },
  { id: 'price', kind: 'choice', say: 'What is the price range, MRP per pack?', options: ['Under ₹50', '₹50 to ₹100', '₹100 to ₹200', 'Over ₹200'] },
  { id: 'spot', kind: 'choice', say: 'Where would you like it on the shelf?', options: SPOTS },
  { id: 'areas', kind: 'multi', say: 'Which neighbourhoods should I look in? Pick as many as you like.', options: NEIGHBOURHOODS },
  { id: 'budget', kind: 'choice', say: 'What can you spend on one trial?', options: ['Under ₹3,000', '₹3,000 to ₹6,000', '₹6,000 to ₹10,000', 'Over ₹10,000'] },
  { id: 'qty', kind: 'choice', say: 'Last one. How many packs can you send to a store?', options: ['50', '100', '200', '500'] },
]

export const STORE: Ask[] = [
  { id: 'spot', kind: 'choice', say: 'Where is the shelf you want to list?', options: SPOTS },
  { id: 'width', kind: 'choice', say: 'How wide is it?', options: ['30 cm', '45 cm', '60 cm', '90 cm'] },
  { id: 'cats', kind: 'multi', say: 'Which categories do you want on it? Pick as many as you like.', options: CATS },
  { id: 'best', kind: 'choice', say: 'What sells best with your customers?', options: ["Kids' snacks", 'Health-focused', 'Premium and gifting', 'Everyday value'] },
  { id: 'footfall', kind: 'choice', say: 'Roughly how many customers come in a day?', options: ['Under 100', '100 to 300', '300 to 600', 'Over 600'] },
  { id: 'fee', kind: 'choice', say: 'What fee do you want per trial?', options: ['₹2,500', '₹4,000', '₹6,500', '₹10,000'] },
  { id: 'days', kind: 'choice', say: 'How long should one trial run?', options: ['7 days', '14 days'] },
  { id: 'photo', kind: 'photo', say: 'Last one. Add a photo of the shelf, so brands can see the space.' },
]

const one = (a: Answers, k: string) => (Array.isArray(a[k]) ? (a[k] as string[])[0] : (a[k] as string)) ?? ''
const many = (a: Answers, k: string) => (Array.isArray(a[k]) ? (a[k] as string[]) : a[k] ? [a[k] as string] : [])
const rupeesToPaise = (s: string) => Number(s.replace(/[^0-9]/g, '')) * 100

/** Matches a spoken or typed answer to one of the options; null if nothing fits. */
export function matchOption(said: string, options: string[]): string | null {
  const t = said.toLowerCase().replace(/[₹,]/g, '').trim()
  if (!t) return null
  const exact = options.find((o) => o.toLowerCase().replace(/[₹,]/g, '') === t)
  if (exact) return exact
  const num = t.match(/\d+/)?.[0]
  if (num) {
    const hit = options.find((o) => o.replace(/[₹,]/g, '').match(/\d+/)?.[0] === num)
    if (hit) return hit
    // "about 150" lands in "₹100 to ₹200"; "under 50" / "over 200" are open ranges
    const n = Number(num)
    const inRange = options.find((o) => {
      const ns = (o.replace(/[₹,]/g, '').match(/\d+/g) ?? []).map(Number)
      if (/^under/i.test(o)) return n < ns[0]
      if (/^over|or more/i.test(o)) return n >= ns[0]
      return ns.length === 2 && n >= ns[0] && n <= ns[1]
    })
    if (inRange) return inRange
  }
  const words = t.split(/\s+/).filter((w) => w.length > 2)
  let best: string | null = null
  let score = 0
  for (const o of options) {
    const ow = o.toLowerCase()
    const s = words.filter((w) => ow.includes(w)).length
    if (s > score) [best, score] = [o, s]
  }
  return best
}

const PACK: Record<string, [number, number]> = { Pouch: [12, 18], Box: [15, 11], Jar: [9, 12], Bottle: [7, 22], Packet: [13, 19] }
const MRP: Record<string, number> = { 'Under ₹50': 4000, '₹50 to ₹100': 8000, '₹100 to ₹200': 15000, 'Over ₹200': 25000 }
const ART: Product['art'][] = [
  { bg: '#7A4A2A', bg2: '#432514', ink: '#FFF4E2', accent: '#E3A857', kind: 'cookie' },
  { bg: '#F2C230', bg2: '#D99A10', ink: '#3A2A00', accent: '#2F7D3A', kind: 'chips' },
]

export function brandProduct(a: Answers, supplierId: string): Product {
  const packaging = one(a, 'packaging') || 'Pouch'
  const [w, h] = PACK[packaging] ?? PACK.Pouch
  const mrp = MRP[one(a, 'price')] ?? 9900
  const category = one(a, 'category') || 'Snacks'
  return {
    id: uid('p'),
    supplierId,
    name: one(a, 'product').trim() || 'My first product',
    variant: packaging,
    category,
    mrpPaise: mrp,
    proceedsPaise: Math.round(mrp * 0.7),
    packSize: one(a, 'size') || '100 g',
    packWidthCm: w,
    packHeightCm: h,
    qtyAvailable: Number(one(a, 'qty')) || 100,
    art: /chips|namkeen/i.test(category) ? ART[1] : ART[0],
  }
}

export function brandAbout(a: Answers, brand: string) {
  const areas = many(a, 'areas')
  return `${brand} makes ${one(a, 'category').toLowerCase() || 'packaged snacks'}. Looking for ${one(a, 'spot').toLowerCase() || 'shelf'} space${areas.length ? ` in ${areas.join(', ')}` : ' in Bengaluru'}, budget ${one(a, 'budget') || 'open'} per trial.`
}

export function storeShelf(a: Answers, storeId: string, photo?: string): Shelf {
  const spot = one(a, 'spot') || 'Counter top'
  const days = Number(one(a, 'days').match(/\d+/)?.[0]) || 14
  const cats = many(a, 'cats')
  return {
    id: uid('sh'),
    storeId,
    title: spot,
    location: spot,
    widthCm: Number(one(a, 'width').match(/\d+/)?.[0]) || 60,
    heightCm: 38,
    depthCm: 28,
    category: cats[0] ?? 'Snacks',
    wanted: [one(a, 'best'), ...cats.slice(1)].filter(Boolean).join(', '),
    feePaise: rupeesToPaise(one(a, 'fee')) || 400000,
    durationDays: days,
    availableFrom: addDays(today(), 1),
    availableUntil: addDays(today(), Math.max(45, days + 14)),
    returnTerms: 'Unsold packs returned or settled at supplier price within 7 days.',
    photo,
    status: 'open',
  }
}

/** Store-level answers (categories, footfall) go on the store itself. */
export function applyStoreAnswers(db: DB, storeId: string, a: Answers) {
  const s = db.stores.find((x) => x.id === storeId)
  if (!s) return
  const cats = many(a, 'cats')
  if (cats.length) s.interests = cats
  if (one(a, 'footfall')) s.footfall = `${one(a, 'footfall')} customers a day`
}

/** Plain-language recap the guide reads back before saving. */
export function summary(role: 'supplier' | 'retailer', a: Answers): string[] {
  if (role === 'supplier')
    return [
      `${one(a, 'product') || 'Your product'}, ${one(a, 'size')} ${one(a, 'packaging').toLowerCase()}, ${one(a, 'price')}`,
      `${one(a, 'category')}, ${one(a, 'qty')} packs ready`,
      `${one(a, 'spot')} in ${many(a, 'areas').join(', ') || 'any neighbourhood'}`,
      `Budget ${one(a, 'budget')} per trial`,
    ]
  return [
    `${one(a, 'spot')}, ${one(a, 'width')} wide`,
    `${many(a, 'cats').join(', ') || 'Any category'}; sells best: ${one(a, 'best')}`,
    `${one(a, 'fee')} for ${one(a, 'days')}`,
    `${one(a, 'footfall')} customers a day${a.photo ? ', photo added' : ''}`,
  ]
}
