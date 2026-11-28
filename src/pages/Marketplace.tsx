import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { List, Map as MapIcon } from 'lucide-react'
import { useStore } from '../lib/store'
import { ShelfCard, locationKind } from '../components/ShelfCard'
import { Empty } from '../components/ui'
import { StoreMap } from '../components/StoreMap'
import { addDays, today } from '../lib/format'
import './market.css'

export default function Marketplace() {
  const { db } = useStore()
  const reduce = useReducedMotion()
  const [sp, setSp] = useSearchParams()
  const q = sp.get('q') ?? ''
  const cat = sp.get('cat') ?? ''
  const loc = sp.get('loc') ?? ''
  const dur = sp.get('dur') ?? ''
  const date = sp.get('date') ?? ''
  const budget = sp.get('budget') ?? ''
  const set = (k: string, v: string) => {
    const n = new URLSearchParams(sp)
    if (v) n.set(k, v)
    else n.delete(k)
    setSp(n, { replace: true })
  }
  const cats = useMemo(() => [...new Set(db.shelves.map((s) => s.category))].sort(), [db.shelves])
  const locs = useMemo(() => [...new Set(db.shelves.map(locationKind))].sort(), [db.shelves])
  const open = db.shelves.filter((s) => s.status === 'open')
  const areas = new Set(open.map((s) => db.stores.find((x) => x.id === s.storeId)?.neighbourhood)).size

  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    return db.shelves.filter((s) => {
      if (s.status !== 'open') return false
      const st = db.stores.find((x) => x.id === s.storeId)!
      if (t && !`${st.name} ${st.neighbourhood} ${s.category} ${s.wanted} ${s.location} ${st.interests.join(' ')}`.toLowerCase().includes(t)) return false
      if (cat && s.category !== cat) return false
      if (loc && locationKind(s) !== loc) return false
      if (dur === 'short' && s.durationDays > 7) return false
      if (dur === 'mid' && (s.durationDays < 8 || s.durationDays > 14)) return false
      if (dur === 'long' && s.durationDays < 15) return false
      if (budget && s.feePaise > Number(budget) * 100) return false
      if (date) {
        if (s.availableFrom > date || addDays(date, s.durationDays - 1) > s.availableUntil) return false
      }
      return true
    })
  }, [db.shelves, db.stores, q, cat, loc, dur, date, budget])
  const [view, setView] = useState<'list' | 'map'>('list')
  const [hover, setHover] = useState<string>()
  const [picked, setPicked] = useState<string>()
  const pickTimer = useRef<number>(undefined)
  useEffect(() => () => clearTimeout(pickTimer.current), [])
  // a pin was clicked: bring that store's first card into view and mark its cards for a moment
  const pick = (storeId: string) => {
    setPicked(storeId)
    clearTimeout(pickTimer.current)
    pickTimer.current = window.setTimeout(() => setPicked(undefined), 2400)
    document.querySelector(`.mk-cell[data-store="${CSS.escape(storeId)}"]`)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' })
  }
  const any = q || cat || loc || dur || date || budget
  const clear = () => setSp({}, { replace: true })

  return (
    <div className="wrap mk">
      <motion.header className="mk-head" initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: 'easeOut' }}>
        <h1>Shelf space in Bengaluru kirana stores</h1>
        <p>
          {open.length} open {open.length === 1 ? 'shelf' : 'shelves'} in {areas} {areas === 1 ? 'neighbourhood' : 'neighbourhoods'}. The store photographs your packs on the shelf every day; unsold packs come back to you.
        </p>
      </motion.header>

      <form className="mk-filters" role="search" aria-label="Filter shelves" onSubmit={(e) => e.preventDefault()}>
        <label className="mk-seg mk-seg-q">
          <span>Search</span>
          <input type="search" value={q} onChange={(e) => set('q', e.target.value)} placeholder="HSR Layout, banana chips, counter" />
        </label>
        <label className="mk-seg">
          <span>Category</span>
          <select value={cat} onChange={(e) => set('cat', e.target.value)}>
            <option value="">Any</option>
            {cats.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="mk-seg">
          <span>Position</span>
          <select value={loc} onChange={(e) => set('loc', e.target.value)}>
            <option value="">Any</option>
            {locs.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="mk-seg">
          <span>Available by</span>
          <input type="date" value={date} min={today()} onChange={(e) => set('date', e.target.value)} />
        </label>
        <label className="mk-seg">
          <span>Duration</span>
          <select value={dur} onChange={(e) => set('dur', e.target.value)}>
            <option value="">Any</option>
            <option value="short">Up to 7 days</option>
            <option value="mid">8–14 days</option>
            <option value="long">15+ days</option>
          </select>
        </label>
        <label className="mk-seg">
          <span>Max fee</span>
          <select value={budget} onChange={(e) => set('budget', e.target.value)}>
            <option value="">Any</option>
            {[3000, 5000, 7500, 10000].map((b) => (
              <option key={b} value={b}>
                Up to ₹{b.toLocaleString('en-IN')}
              </option>
            ))}
          </select>
        </label>
      </form>

      <div className="mk-count">
        <p role="status">
          <b>{list.length}</b> {list.length === 1 ? 'shelf' : 'shelves'}
          {any ? (list.length === 1 ? ' matches' : ' match') : ' open now'}
        </p>
        {any && (
          <button type="button" className="mk-clear" onClick={clear}>
            Clear filters
          </button>
        )}
      </div>

      {list.length === 0 ? (
        <Empty
          title="No shelves match those filters"
          action={
            <button className="btn" onClick={clear}>
              Clear filters
            </button>
          }
        >
          Try a higher fee, a later date or another neighbourhood.
        </Empty>
      ) : (
        <div className="mk-results" data-view={view}>
          <div className="mk-view" role="group" aria-label="Show shelves as">
            <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>
              <List size={16} aria-hidden="true" /> List
            </button>
            <button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')}>
              <MapIcon size={16} aria-hidden="true" /> Map
            </button>
          </div>
          <div className="mk-grid">
            {list.map((s) => (
              <div
                key={s.id}
                className="mk-cell"
                data-store={s.storeId}
                data-picked={picked === s.storeId || undefined}
                onMouseEnter={() => setHover(s.storeId)}
                onMouseLeave={() => setHover(undefined)}
                onFocus={() => setHover(s.storeId)}
                onBlur={() => setHover(undefined)}
              >
                <ShelfCard shelf={s} store={db.stores.find((x) => x.id === s.storeId)!} />
              </div>
            ))}
          </div>
          <div className="mk-mapcol">
            <StoreMap stores={db.stores} shelves={list} height="100%" activeStoreId={hover ?? picked} onSelect={pick} />
          </div>
        </div>
      )}
    </div>
  )
}
