import { useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { Shelf, Store } from '../lib/types'
import { fmtDate, rupees, today } from '../lib/format'
import { PHOTOS, photoPlaceholder, photoSet, photoSrc, shelfPhoto, type PhotoKey } from '../lib/photos'
import { navigateWithTransition, shelfPhotoName } from '../lib/viewTransition'
import '../pages/market.css'
import './photo.css'
import { MatchBadge } from './MatchBadge'

export function locationKind(s: Shelf): string {
  const l = s.location.toLowerCase()
  if (/counter|checkout|billing/.test(l)) return 'Counter'
  if (/eye level/.test(l)) return 'Eye level'
  if (/window/.test(l)) return 'Window'
  if (/bottom|rack|entrance/.test(l)) return 'Low rack'
  if (/gondola/.test(l)) return 'Gondola'
  return 'Shelf'
}

/**
 * A real photograph in a fixed-ratio frame (the ratio and radius come from the frame's CSS).
 * Its ThumbHash shows until the image has loaded; `vtName` is a view-transition-name shared with another page.
 */
export function Photo({ k, sizes, eager = false, className = 'mk-photo', vtName }: { k: PhotoKey; sizes: string; eager?: boolean; className?: string; vtName?: string }) {
  const img = useRef<HTMLImageElement>(null)
  const [loaded, setLoaded] = useState<string | null>(null)
  const done = loaded === k
  // a cached image is complete before React can attach onLoad: show it before the first paint, without a fade
  useLayoutEffect(() => {
    if (img.current?.complete && img.current.naturalWidth) setLoaded(k)
  }, [k])
  const ph = done ? '' : photoPlaceholder(k)
  return (
    <div
      className={`${className} ph-frame`}
      style={{ backgroundImage: ph ? `url(${ph})` : undefined, viewTransitionName: vtName }}
    >
      <img
        ref={img}
        className={done ? 'ph-img ph-in' : 'ph-img'}
        src={photoSrc(k, !eager)}
        srcSet={photoSet(k)}
        sizes={sizes}
        alt={PHOTOS[k].alt}
        loading={eager ? 'eager' : 'lazy'}
        fetchPriority={eager ? 'high' : 'auto'}
        decoding="async"
        onLoad={() => setLoaded(k)}
      />
    </div>
  )
}

/** "Available now" or the first day a new trial can start. */
export function nextFree(s: Shelf) {
  return s.availableFrom > today() ? `Available from ${fmtDate(s.availableFrom)}` : 'Available now'
}

export function ShelfCard({ shelf, store }: { shelf: Shelf; store: Store }) {
  const navigate = useNavigate()
  const to = `/shelves/${shelf.id}`
  return (
    // the badge is a button, so it sits beside the card link rather than inside it
    <div className="mk-card-wrap">
    <MatchBadge shelf={shelf} store={store} />
    <Link
      to={to}
      className="mk-card"
      onClick={(e) => navigateWithTransition(e, navigate, to, e.currentTarget.querySelector<HTMLElement>('.mk-photo'), shelfPhotoName(shelf.id))}
    >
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
    </div>
  )
}
