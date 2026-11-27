import { Link } from 'react-router-dom'
import type { Shelf, Store } from '../lib/types'
import { fmtDate, rupees, today } from '../lib/format'
import { PHOTOS, photoSet, photoSrc, shelfPhoto, type PhotoKey } from '../lib/photos'
import '../pages/market.css'

export function locationKind(s: Shelf): string {
  const l = s.location.toLowerCase()
  if (/counter|checkout|billing/.test(l)) return 'Counter'
  if (/eye level/.test(l)) return 'Eye level'
  if (/window/.test(l)) return 'Window'
  if (/bottom|rack|entrance/.test(l)) return 'Low rack'
  if (/gondola/.test(l)) return 'Gondola'
  return 'Shelf'
}

/** A real photograph in a fixed-ratio frame (the ratio and radius come from the frame's CSS). */
export function Photo({ k, sizes, eager = false, className = 'mk-photo' }: { k: PhotoKey; sizes: string; eager?: boolean; className?: string }) {
  return (
    <div className={className}>
      <img
        src={photoSrc(k, !eager)}
        srcSet={photoSet(k)}
        sizes={sizes}
        alt={PHOTOS[k].alt}
        loading={eager ? 'eager' : 'lazy'}
        fetchPriority={eager ? 'high' : 'auto'}
        decoding="async"
      />
    </div>
  )
}

/** "Available now" or the first day a new trial can start. */
export function nextFree(s: Shelf) {
  return s.availableFrom > today() ? `Available from ${fmtDate(s.availableFrom)}` : 'Available now'
}

export function ShelfCard({ shelf, store }: { shelf: Shelf; store: Store }) {
  return (
    <Link to={`/shelves/${shelf.id}`} className="mk-card">
      <Photo k={shelfPhoto(shelf.id, shelf.storeId)} sizes="(max-width: 600px) 100vw, (max-width: 1000px) 50vw, 320px" />
      <div className="mk-card-body">
        <h3>{store.name}</h3>
        <p>
          {store.neighbourhood} · {shelf.category}
        </p>
        <p>
          {shelf.title || locationKind(shelf)}, {shelf.widthCm}&nbsp;cm
        </p>
        <p>{nextFree(shelf)}</p>
        <p className="mk-card-price">
          <b>{rupees(shelf.feePaise)}</b> for {shelf.durationDays} days
        </p>
      </div>
    </Link>
  )
}
