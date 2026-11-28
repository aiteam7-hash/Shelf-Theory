import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useReducedMotion } from 'motion/react'
import type * as ML from 'maplibre-gl'
import type { Shelf, Store } from '../lib/types'
import { mapPins, overflow, type MapPin } from '../lib/geo'
import { rupees } from '../lib/format'
import { PHOTOS, photoSrc, storePhoto } from '../lib/photos'
import './storemap.css'

// OpenFreeMap: free OSM vector tiles, no key. Positron is the calm light basemap.
const STYLE = 'https://tiles.openfreemap.org/styles/positron'
// pins sit centred on their point and are ~120px wide, so the sides need over half a pin of room
const PADDING = { top: 56, bottom: 36, left: 72, right: 72 }
/** Gap kept between an open card and the map's edge. */
const EDGE = 12
const OFFSET: ML.PopupOptions['offset'] = {
  top: [0, 8], 'top-left': [0, 8], 'top-right': [0, 8],
  bottom: [0, -44], 'bottom-left': [0, -44], 'bottom-right': [0, -44],
  left: [20, -22], right: [-20, -22], center: [0, 0],
}

type Phase = 'idle' | 'loading' | 'ready' | 'failed'

let loading: Promise<typeof ML> | undefined
/** maplibre (JS, worker and CSS) is fetched only once a map nears the viewport. */
function loadMaplibre(): Promise<typeof ML> {
  loading ??= Promise.all([
    import('maplibre-gl'),
    import('maplibre-gl/dist/maplibre-gl.css?inline'),
    import('maplibre-gl/dist/maplibre-gl-worker.mjs?url'),
  ]).then(([ml, css, worker]) => {
    const style = document.createElement('style')
    style.dataset.maplibre = ''
    // a sub-layer of legacy, so storemap.css (plain legacy) overrides it
    style.textContent = `@layer legacy.maplibre{${css.default}}`
    document.head.appendChild(style)
    // the bundled worker lives next to maplibre's own file, which Vite moves; point it at the emitted copy
    ml.setWorkerUrl(worker.default)
    return ml
  })
  loading.catch(() => (loading = undefined))
  return loading
}

const shelvesLabel = (n: number) => `${n} open ${n === 1 ? 'shelf' : 'shelves'}`
const pinLabel = (p: MapPin) => `${p.store.name}, ${p.store.neighbourhood}: ${shelvesLabel(p.open)} from ${rupees(p.minFeePaise)}. Approximate location.`

function PinCard({ pin }: { pin: MapPin }) {
  const k = storePhoto(pin.store.id)
  return (
    <Link to={`/stores/${pin.store.id}`} className="sm-card">
      <div className="sm-card-photo">
        <img src={photoSrc(k, true)} alt={PHOTOS[k].alt} width={1024} height={683} loading="lazy" decoding="async" />
      </div>
      <div className="sm-card-body">
        <h3>{pin.store.name}</h3>
        <p>{pin.store.neighbourhood} · Approximate location</p>
        <p>
          {shelvesLabel(pin.open)} · from <b>{rupees(pin.minFeePaise)}</b>
        </p>
        <span className="sm-card-go">See the store</span>
      </div>
    </Link>
  )
}

export function StoreMap({
  stores,
  shelves,
  height = 420,
  activeStoreId,
  onSelect,
  interactive = true,
}: {
  stores: Store[]
  shelves: Shelf[]
  height?: number | string
  activeStoreId?: string
  onSelect?: (storeId: string) => void
  interactive?: boolean
}) {
  const reduce = useReducedMotion() ?? false
  const pins = useMemo(() => mapPins(stores, shelves), [stores, shelves])
  const wrapRef = useRef<HTMLDivElement>(null)
  const mapEl = useRef<HTMLDivElement>(null)
  const mlRef = useRef<typeof ML | null>(null)
  const mapRef = useRef<ML.Map | null>(null)
  const popupRef = useRef<ML.Popup | null>(null)
  const markers = useRef(new Map<string, HTMLButtonElement>())
  const fitRef = useRef<() => void>(() => {})
  const needFit = useRef(false)
  const fitted = useRef(false)
  const viaKeyboard = useRef(false)
  const shownId = useRef<string>(undefined) // the store whose card was last opened (panned into view, focused)
  const onSelectRef = useRef(onSelect)
  const [popupNode] = useState(() => document.createElement('div'))
  const [near, setNear] = useState(false)
  const [phase, setPhase] = useState<Phase>('idle')
  const [openId, setOpenId] = useState<string>()
  const [hoverId, setHoverId] = useState<string>()

  useEffect(() => {
    onSelectRef.current = onSelect
  })

  // Load nothing until the map is within 300 px of the viewport (and visible: display:none never intersects).
  useEffect(() => {
    const el = wrapRef.current
    if (!el || near) return
    if (typeof IntersectionObserver === 'undefined') return setNear(true)
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setNear(true), { rootMargin: '300px' })
    io.observe(el)
    return () => io.disconnect()
  }, [near])

  // Create the map once; idempotent under StrictMode (the cancelled flag drops a stale load, cleanup removes the map).
  useEffect(() => {
    if (!near) return
    let cancelled = false
    let map: ML.Map | undefined
    const el = mapEl.current
    const relock = () => map?.cooperativeGestures.enable()
    setPhase('loading')
    loadMaplibre()
      .then((ml) => {
        if (cancelled || !el) return
        mlRef.current = ml
        // throws when WebGL is unavailable; the catch below shows the list instead
        map = new ml.Map({
          container: el,
          style: STYLE,
          center: [77.61, 12.95],
          zoom: 11,
          interactive,
          cooperativeGestures: interactive, // ctrl+scroll / two fingers until the map is clicked, so page scroll is never hijacked
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          attributionControl: { compact: false },
        })
        mapRef.current = map
        if (interactive) {
          map.touchZoomRotate.disableRotation()
          map.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right')
          // a mouse click "takes" the map: free scroll-zoom until the pointer leaves. Touch keeps two-finger gestures.
          if (matchMedia('(hover: hover)').matches) {
            map.on('click', () => map?.cooperativeGestures.disable())
            el.addEventListener('mouseleave', relock)
          }
        }
        const popup = new ml.Popup({ className: 'sm-popup', maxWidth: 'none', offset: OFFSET, focusAfterOpen: false })
        popup.on('close', () => {
          shownId.current = undefined
          popup.options.anchor = undefined
          setOpenId(undefined)
        })
        popupRef.current = popup
        map.on('load', () => !cancelled && setPhase('ready'))
        map.on('error', () => !cancelled && !map?.loaded() && !map?.isStyleLoaded() && setPhase('failed'))
        map.on('resize', () => needFit.current && fitRef.current())
      })
      .catch(() => !cancelled && setPhase('failed'))
    return () => {
      cancelled = true
      el?.removeEventListener('mouseleave', relock)
      popupRef.current?.remove()
      popupRef.current = null
      map?.remove()
      mapRef.current = null
      markers.current.clear()
      fitted.current = false
    }
  }, [near, interactive])

  // Pins: one HTML button per store, then fit the view to them.
  useEffect(() => {
    const map = mapRef.current
    const ml = mlRef.current
    if (phase !== 'ready' || !map || !ml) return
    const made: ML.Marker[] = []
    const els = new Map<string, HTMLButtonElement>()
    for (const p of pins) {
      const id = p.store.id
      const el = document.createElement('button')
      el.type = 'button'
      el.className = 'sm-pin'
      el.setAttribute('aria-label', pinLabel(p))
      el.setAttribute('aria-expanded', 'false')
      const body = el.appendChild(document.createElement('span'))
      body.className = 'sm-pin-body'
      body.setAttribute('aria-hidden', 'true')
      body.append('from ')
      body.appendChild(document.createElement('b')).textContent = rupees(p.minFeePaise)
      const n = body.appendChild(document.createElement('span'))
      n.className = 'sm-pin-n'
      n.textContent = String(p.open)
      el.addEventListener('click', (e) => {
        e.stopPropagation() // keep the map's click (which closes popups) from firing
        viaKeyboard.current = e.detail === 0
        setOpenId(id)
        onSelectRef.current?.(id)
      })
      const on = () => setHoverId(id)
      const off = () => setHoverId((h) => (h === id ? undefined : h))
      el.addEventListener('mouseenter', on)
      el.addEventListener('mouseleave', off)
      el.addEventListener('focus', on)
      el.addEventListener('blur', off)
      made.push(new ml.Marker({ element: el, anchor: 'bottom' }).setLngLat([p.lng, p.lat]).addTo(map))
      els.set(id, el)
    }
    markers.current = els

    fitRef.current = () => {
      const c = map.getContainer()
      // hidden (phone list view): fit when it is shown again
      if (!pins.length || c.clientWidth < 120 || c.clientHeight < 120) return void (needFit.current = pins.length > 0)
      needFit.current = false
      const b = new ml.LngLatBounds()
      for (const p of pins) b.extend([p.lng, p.lat])
      // the first fit jumps (no fly-in on load); later ones (filters changed) ease unless reduced motion
      map.fitBounds(b, { padding: PADDING, maxZoom: 14, animate: fitted.current && !reduce, duration: 500 })
      fitted.current = true
    }
    fitRef.current()

    return () => {
      for (const m of made) m.remove()
      markers.current = new Map()
    }
  }, [phase, pins, reduce])

  // Highlight: the parent's active store, the open popup's store, or the pin under the pointer.
  useEffect(() => {
    markers.current.forEach((el, id) => {
      el.classList.toggle('is-active', id === activeStoreId || id === openId || id === hoverId)
      el.setAttribute('aria-expanded', String(id === openId))
    })
  }, [activeStoreId, openId, hoverId, phase, pins])

  const openPin = pins.find((p) => p.store.id === openId)

  // Popup: maplibre owns the box, React renders the card into it through a portal.
  useEffect(() => {
    const map = mapRef.current
    const popup = popupRef.current
    if (phase !== 'ready' || !map || !popup) return
    if (!openPin) {
      if (popup.isOpen()) popup.remove()
      if (openId) setOpenId(undefined) // its store was filtered away
      return
    }
    const fresh = shownId.current !== openPin.store.id
    if (fresh) popup.options.anchor = undefined // let maplibre pick the side for the new store
    popup.setLngLat([openPin.lng, openPin.lat]).setDOMContent(popupNode)
    if (!popup.isOpen()) popup.addTo(map)
    // pins are rebuilt on every filter change: pan and move focus only when a card first opens, never again after
    if (!fresh) return
    shownId.current = openPin.store.id
    const card = popup.getElement()
    const side = [...card.classList].find((c) => c.startsWith('maplibregl-popup-anchor-'))
    // hold the chosen side while panning, or maplibre flips the card mid-pan and it overflows again
    popup.options.anchor = side?.slice('maplibregl-popup-anchor-'.length) as ML.PositionAnchor | undefined
    const [dx, dy] = overflow(card.getBoundingClientRect(), map.getContainer().getBoundingClientRect(), EDGE)
    if (dx || dy) map.panBy([dx, dy], { animate: !reduce, duration: 300 })
    if (viaKeyboard.current) {
      viaKeyboard.current = false
      popupNode.querySelector<HTMLElement>('a')?.focus({ preventScroll: true })
    }
  }, [openPin, openId, phase, popupNode, reduce])

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !openId) return
    const pin = markers.current.get(openId)
    setOpenId(undefined)
    pin?.focus()
  }

  const fallback = phase === 'failed'
  return (
    <div ref={wrapRef} className={`sm ${phase}`} style={{ height }} role="region" aria-label="Map of stores with open shelves" onKeyDown={onKeyDown}>
      <div ref={mapEl} className="sm-map" aria-hidden={phase !== 'ready' || undefined} />
      {/* the first tiles can take seconds on a slow connection: never show an empty box */}
      {(phase === 'idle' || phase === 'loading') && (
        <div className="sm-loading" role="status">
          <span>Loading the map…</span>
        </div>
      )}
      {pins.length > 0 && <p className="sm-note" aria-hidden="true">Approximate locations</p>}
      <div className={fallback ? 'sm-fallback' : 'sm-vh'}>
        {fallback && <p>The map could not load on this device. These stores have open shelves; pins on the map are approximate.</p>}
        <ul aria-label="Stores with open shelves">
          {pins.map((p) => (
            <li key={p.store.id}>
              <Link to={`/stores/${p.store.id}`}>{p.store.name}</Link>
              <span>
                {p.store.neighbourhood} · {shelvesLabel(p.open)} · from <b>{rupees(p.minFeePaise)}</b>
              </span>
            </li>
          ))}
        </ul>
      </div>
      {openPin && createPortal(<PinCard pin={openPin} />, popupNode)}
    </div>
  )
}
