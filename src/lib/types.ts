export type Role = 'supplier' | 'retailer' | 'admin'

export interface Supplier {
  id: string
  name: string
  tagline: string
  about: string
}

export interface StoreTheme {
  wall: string
  shelf: string
  awning: string
  accent: string
  seed: number
}

export interface Store {
  id: string
  name: string
  owner: string
  neighbourhood: string
  address: string
  about: string
  theme: StoreTheme
  interests: string[]
  terms: string
  footfall: string
}

export interface Shelf {
  id: string
  storeId: string
  title: string
  location: string
  widthCm: number
  heightCm: number
  depthCm: number
  category: string
  wanted: string
  feePaise: number
  durationDays: number
  availableFrom: string
  availableUntil: string
  returnTerms: string
  photo?: string
  status: 'open' | 'booked' | 'paused'
}

export interface ProductArt {
  bg: string
  bg2: string
  ink: string
  accent: string
  kind: 'cookie' | 'chips'
}

export interface Product {
  id: string
  supplierId: string
  name: string
  variant: string
  category: string
  mrpPaise: number
  proceedsPaise: number
  costPaise?: number
  packSize: string
  packWidthCm: number
  packHeightCm: number
  qtyAvailable: number
  art: ProductArt
  image?: string
  description?: string
}

export type BookingStatus = 'requested' | 'approved' | 'confirmed' | 'active' | 'completed' | 'declined' | 'cancelled'

export interface Booking {
  id: string
  shelfId: string
  storeId: string
  supplierId: string
  productId: string
  facings: number
  qty: number
  startDate: string
  endDate: string
  durationDays: number
  status: BookingStatus
  feePaise: number
  commissionBps: number
  paymentId?: string
  createdAt: string
  note?: string
  payoutPaid?: boolean
}

export type StockKind = 'delivered' | 'sold' | 'damaged' | 'returned' | 'settled'

export interface StockEntry {
  id: string
  bookingId: string
  date: string
  kind: StockKind
  qty: number
  reason?: string
  note?: string
  by: 'retailer' | 'supplier' | 'admin' | 'assistant' | 'seed'
  ts: string
}

export type PhotoOutcome = 'visible' | 'needs_clearer' | 'needs_review' | 'awaiting'

export interface Assessment {
  outcome: PhotoOutcome
  reason: string
  origin: 'sample' | 'checks' | 'manual' | 'ai'
}

export interface Photo {
  id: string
  bookingId: string
  productId: string
  date: string
  ts: string
  imageUrl?: string
  seedArt?: { variant: number }
  hash: string
  assessment: Assessment
}

export interface QueryMessage {
  by: Role
  text: string
  ts: string
  photoId?: string
}

export interface Query {
  id: string
  bookingId: string
  date: string
  status: 'open' | 'resolved'
  messages: QueryMessage[]
  resolution?: { action: 'credit' | 'extend' | 'dismiss'; reason: string; amountPaise?: number; ts: string }
  createdAt: string
}

export interface ReturnReq {
  id: string
  bookingId: string
  qty: number
  mode: 'return' | 'settle'
  /** requested → acknowledged (brand accepted) → completed; or disputed by the brand, for the marketplace team to decide */
  status: 'requested' | 'acknowledged' | 'disputed' | 'completed'
  settleAmountPaise?: number
  dispute?: { text: string; ts: string }
  requestedBy: Role
  createdAt: string
  confirmedQty?: number
  completedAt?: string
}

export interface Payment {
  id: string
  bookingId: string
  amountPaise: number
  method: 'simulated'
  status: 'succeeded'
  receiptNo: string
  ts: string
}

export interface Invite {
  id: string
  shelfId: string
  supplierId: string
  ts: string
  status: 'sent' | 'accepted'
}

export interface Activity {
  id: string
  ts: string
  text: string
  bookingId?: string
}

export interface DB {
  schema: number
  anchor: string
  suppliers: Supplier[]
  stores: Store[]
  shelves: Shelf[]
  products: Product[]
  bookings: Booking[]
  stock: StockEntry[]
  photos: Photo[]
  queries: Query[]
  returns: ReturnReq[]
  payments: Payment[]
  invites: Invite[]
  activity: Activity[]
}

export interface Result<T = undefined> {
  ok: boolean
  error?: string
  data?: T
}
