import { useId } from 'react'
import type { Photo, Product, Store } from '../lib/types'
import { useStore } from '../lib/store'
import { photoSet, photoSrc, shelfPhoto } from '../lib/photos'

export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const strSeed = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)

/* ---------- product packaging ---------- */
export function PackArt({ product, brand }: { product: Product; brand: string }) {
  const uid = useId().replace(/:/g, '')
  const { art } = product
  const words = product.name.split(' ')
  const lines: string[] = []
  for (const w of words) {
    const last = lines[lines.length - 1]
    if (last && (last + ' ' + w).length <= 11) lines[lines.length - 1] = last + ' ' + w
    else lines.push(w)
  }
  const nameLines = lines.slice(0, 3)
  const fs = nameLines.some((l) => l.length > 9) ? 12.5 : 14.5
  return (
    <svg viewBox="0 0 120 170" width="100%" height="100%" preserveAspectRatio="none" role="img" aria-label={`${product.name}, ${product.packSize}`} style={{ display: 'block' }}>
      <defs>
        <linearGradient id={`g${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={art.bg} />
          <stop offset="1" stopColor={art.bg2} />
        </linearGradient>
        <linearGradient id={`s${uid}`} x1="0" y1="0" x2="1" y2="0.4">
          <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
          <stop offset="0.35" stopColor="#fff" stopOpacity="0.02" />
          <stop offset="0.8" stopColor="#000" stopOpacity="0.0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.28" />
        </linearGradient>
        <pattern id={`c${uid}`} width="3" height="10" patternUnits="userSpaceOnUse">
          <rect width="3" height="10" fill="#000" fillOpacity="0.12" />
          <rect width="1.2" height="10" fill="#fff" fillOpacity="0.28" />
        </pattern>
        <clipPath id={`p${uid}`}>
          <path d="M3 3 H117 L119 12 Q116 85 119 158 L117 167 H3 L1 158 Q4 85 1 12 Z" />
        </clipPath>
      </defs>
      <g clipPath={`url(#p${uid})`}>
        <rect width="120" height="170" fill={`url(#g${uid})`} />
        {product.image ? (
          <>
            <image href={product.image} x="0" y="26" width="120" height="96" preserveAspectRatio="xMidYMid slice" />
            <rect y="120" width="120" height="50" fill={art.bg2} />
          </>
        ) : art.kind === 'cookie' ? (
          <g>
            {[
              [38, 96, 27],
              [76, 88, 29],
              [60, 124, 25],
            ].map(([x, y, r], i) => (
              <g key={i}>
                <circle cx={x + 1.5} cy={y + 2.5} r={r} fill="#000" fillOpacity=".25" />
                <circle cx={x} cy={y} r={r} fill={art.accent} />
                <circle cx={x} cy={y} r={r - 3} fill="none" stroke="#000" strokeOpacity=".14" strokeWidth="1" />
                {[0, 1, 2, 3, 4, 5, 6].map((k) => (
                  <ellipse key={k} cx={x + Math.cos(k * 1.9 + i) * r * 0.55} cy={y + Math.sin(k * 1.9 + i) * r * 0.55} rx="3.6" ry="2.6" fill={art.bg2} transform={`rotate(${k * 40} ${x} ${y})`} />
                ))}
              </g>
            ))}
          </g>
        ) : (
          <g>
            {[
              [36, 100, 18, 0],
              [70, 92, 21, 1],
              [92, 124, 17, 2],
              [52, 130, 19, 3],
            ].map(([x, y, r, i]) => (
              <g key={i}>
                <circle cx={x + 1.5} cy={y + 2.5} r={r} fill="#000" fillOpacity=".22" />
                <circle cx={x} cy={y} r={r} fill="#FBE7A1" />
                <circle cx={x} cy={y} r={r - 3.5} fill="#F6D26A" />
                {[0, 1, 2, 3].map((k) => (
                  <circle key={k} cx={x + Math.cos(k * 1.6 + i) * r * 0.45} cy={y + Math.sin(k * 1.6 + i) * r * 0.45} r="1.2" fill="#6B4A12" />
                ))}
              </g>
            ))}
            <path d="M12 150 C 30 120, 50 140, 66 122 C 54 150 34 160 12 150Z" fill={art.accent} />
          </g>
        )}
        <rect y="0" width="120" height="14" fill={`url(#c${uid})`} />
        <rect y="156" width="120" height="14" fill={`url(#c${uid})`} />
        <text x="60" y="30" textAnchor="middle" fontFamily="Georgia, serif" fontStyle="italic" fontWeight="700" fontSize="13" fill={art.ink} opacity=".95">
          {brand}
        </text>
        {nameLines.map((l, i) => (
          <text key={i} x="60" y={product.image ? 138 + i * 12 : 52 + i * (fs + 1)} textAnchor="middle" fontFamily="'Instrument Sans', Arial, sans-serif" fontWeight="800" fontSize={fs} letterSpacing=".2" fill={product.image ? '#fff' : art.ink}>
            {l.toUpperCase()}
          </text>
        ))}
        <rect x="42" y="150" width="36" height="9" rx="2" fill={art.ink} fillOpacity=".92" />
        <text x="60" y="157" textAnchor="middle" fontFamily="Arial, sans-serif" fontWeight="700" fontSize="7" fill={art.bg2}>
          {product.packSize}
        </text>
        <rect width="120" height="170" fill={`url(#s${uid})`} />
        <path d="M0 0 H5 Q8 85 5 170 H0Z" fill="#000" fillOpacity=".14" />
        <path d="M120 0 H115 Q112 85 115 170 H120Z" fill="#000" fillOpacity=".14" />
      </g>
    </svg>
  )
}

export function ProductPack({ product, className, style }: { product: Product; className?: string; style?: React.CSSProperties }) {
  const { db } = useStore()
  const brand = db.suppliers.find((s) => s.id === product.supplierId)?.name.split(' ')[0].toLowerCase() ?? ''
  return (
    <div className={className} style={{ aspectRatio: `${product.packWidthCm} / ${product.packHeightCm}`, ...style }}>
      <PackArt product={product} brand={brand} />
    </div>
  )
}

/* ---------- illustrated store imagery (original artwork, no remote assets) ---------- */
function neighbours(r: () => number, x0: number, x1: number, baseY: number, palette: string[], h = 46) {
  const out: React.ReactNode[] = []
  let x = x0
  let i = 0
  while (x < x1 - 10) {
    const w = 14 + r() * 16
    const hh = h * (0.6 + r() * 0.5)
    const c = palette[Math.floor(r() * palette.length)]
    const kind = r()
    if (x + w > x1) break
    if (kind < 0.35) out.push(<rect key={i} x={x} y={baseY - hh} width={w} height={hh} rx="2" fill={c} />)
    else if (kind < 0.7) out.push(<path key={i} d={`M${x} ${baseY} v${-hh * 0.8} l${w * 0.15} ${-hh * 0.2} h${w * 0.7} l${w * 0.15} ${hh * 0.2} v${hh * 0.8}Z`} fill={c} />)
    else out.push(<g key={i}><rect x={x} y={baseY - hh} width={w} height={hh} rx={w / 3} fill={c} /><rect x={x + 2} y={baseY - hh * 0.62} width={w - 4} height={hh * 0.28} fill="#fff" fillOpacity=".55" /></g>)
    out.push(<rect key={'o' + i} x={x} y={baseY - hh} width={w} height={hh} fill="#000" fillOpacity=".08" />)
    x += w + 2 + r() * 3
    i++
  }
  return out
}
const PAL = ['#C9B79C', '#A89F8B', '#D8C4A3', '#B58B6B', '#9B8A74', '#CDB38C', '#8E9A86', '#C79A80']

export function StoreImage({ store, className, style, label = true }: { store: Store; className?: string; style?: React.CSSProperties; label?: boolean }) {
  const id = useId().replace(/:/g, '')
  const { theme } = store
  const r = rng(theme.seed)
  return (
    <svg className={className} style={{ display: 'block', width: '100%', height: '100%', ...style }} viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label={`${store.name}, ${store.neighbourhood}`}>
      <defs>
        <linearGradient id={`w${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={theme.wall} />
          <stop offset="1" stopColor={theme.wall} stopOpacity=".75" />
        </linearGradient>
        <radialGradient id={`l${id}`} cx=".3" cy=".1" r=".9">
          <stop offset="0" stopColor="#FFE9B8" stopOpacity=".55" />
          <stop offset="1" stopColor="#FFE9B8" stopOpacity="0" />
        </radialGradient>
        <pattern id={`a${id}`} width="40" height="30" patternUnits="userSpaceOnUse">
          <rect width="20" height="30" fill={theme.awning} />
          <rect x="20" width="20" height="30" fill="#FFFCF6" />
        </pattern>
      </defs>
      <rect width="400" height="300" fill={`url(#w${id})`} />
      {/* back shelving */}
      {[96, 150, 204].map((y, i) => (
        <g key={y}>
          {neighbours(rng(theme.seed + i * 5), 20, 380, y, PAL, 40)}
          <rect x="12" y={y} width="376" height="7" fill={theme.shelf} />
          <rect x="12" y={y + 7} width="376" height="3" fill="#000" fillOpacity=".25" />
        </g>
      ))}
      <rect x="0" y="238" width="400" height="62" fill="#B9A78B" />
      <rect x="0" y="238" width="400" height="4" fill="#000" fillOpacity=".18" />
      {/* counter */}
      <rect x="230" y="206" width="160" height="62" fill={theme.shelf} />
      <rect x="226" y="200" width="168" height="8" fill="#F1E6D2" />
      <rect x="230" y="208" width="160" height="60" fill="#000" fillOpacity=".12" />
      {neighbours(rng(theme.seed + 99), 240, 300, 200, PAL, 22)}
      {/* awning */}
      <rect x="0" y="0" width="400" height="34" fill={`url(#a${id})`} />
      <path d="M0 34 q10 9 20 0 q10 9 20 0 q10 9 20 0 q10 9 20 0 q10 9 20 0 q10 9 20 0 q10 9 20 0 q10 9 20 0 q10 9 20 0 q10 9 20 0 q10 9 20 0 q10 9 20 0 q10 9 20 0 q10 9 20 0 q10 9 20 0 q10 9 20 0 q10 9 20 0 q10 9 20 0 q10 9 20 0 q10 9 20 0" fill={theme.awning} />
      <rect width="400" height="300" fill={`url(#l${id})`} />
      {label && (
        <g>
          <rect x="16" y="262" width="200" height="26" fill="#241F1B" fillOpacity=".82" />
          <text x="26" y="279" fontFamily="'Instrument Sans', Arial, sans-serif" fontSize="12" fontWeight="600" fill="#FFFCF6">
            {store.name}
          </text>
        </g>
      )}
      <rect x={r() * 0} y="0" width="0" height="0" />
    </svg>
  )
}

/** Seeded daily evidence: the shelf's real photograph, cropped and exposed a little differently each day the way a handheld phone shot would be. Real uploads use the uploaded image. */
export function SeedPhoto({ photo, shelfId, storeId }: { photo: Photo; shelfId: string; storeId: string }) {
  const key = shelfPhoto(shelfId, storeId)
  const r = rng(strSeed(photo.id) + (photo.seedArt?.variant ?? 1) * 977)
  const o = photo.assessment.outcome
  const zoom = 1.08 + r() * 0.24
  const x = 25 + r() * 50
  const y = 30 + r() * 40
  const tilt = (r() - 0.5) * 1.6
  const bright = o === 'needs_clearer' ? 0.42 : 0.9 + r() * 0.18
  const warm = 0.92 + r() * 0.16
  const blur = o === 'needs_clearer' ? ' blur(2.5px)' : ''
  return (
    <img
      src={photoSrc(key, true)}
      srcSet={photoSet(key)}
      sizes="(max-width: 760px) 100vw, 560px"
      alt={`Shelf photo for ${photo.date}`}
      loading="lazy"
      decoding="async"
      style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${x}% ${y}%`, display: 'block', transform: `scale(${zoom}) rotate(${tilt}deg)`, transformOrigin: `${x}% ${y}%`, filter: `brightness(${bright.toFixed(2)}) saturate(${warm.toFixed(2)})${blur}` }}
    />
  )
}

export function PhotoView({ photo, className }: { photo: Photo; className?: string }) {
  const { db } = useStore()
  const b = db.bookings.find((x) => x.id === photo.bookingId)
  return (
    <div className={['photo-view', className].filter(Boolean).join(' ')} style={{ aspectRatio: '4 / 3', overflow: 'hidden', background: '#d9d0c0' }}>
      {photo.imageUrl ? <img src={photo.imageUrl} alt={`Shelf photo for ${photo.date}`} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : <SeedPhoto photo={photo} shelfId={b?.shelfId ?? ''} storeId={b?.storeId ?? ''} />}
    </div>
  )
}
export { strSeed }
