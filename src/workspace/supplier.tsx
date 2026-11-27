import { useMemo, useState } from 'react'
import { Link, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, ChartColumn, IndianRupee, LayoutDashboard, MessagesSquare, Package, Plus, Search, Timer } from 'lucide-react'
import { useStore } from '../lib/store'
import {
  PerfRow,
  bookingMoney,
  bookingPhase,
  byId,
  dayInfos,
  daysLeft,
  insightsFor,
  openReturnFor,
  perfRows,
  productOf,
  stockSummary,
  storeOf,
} from '../lib/logic'
import { fmtDate, num, pct, rupees, uid } from '../lib/format'
import { ackReturn, confirmReturn, saveProduct } from '../lib/actions'
import { Badge, Empty, Modal, bookingLabel, bookingTone, downscale } from '../components/ui'
import { ProductPack } from '../art/art'
import { IdCell, Kpi, Thumb, PageHead, QueryThread, Tasks, TrialDetail, WorkspaceShell, evidenceCell, storeThumb } from './shared'
import { PlacementCard, greeting } from './LiveShelves'
import type { Product } from '../lib/types'

export default function SupplierApp() {
  const { db, session } = useStore()
  const sup = byId(db.suppliers, session.supplierId)!
  const myB = db.bookings.filter((b) => b.supplierId === sup.id)
  const openQ = db.queries.filter((q) => q.status === 'open' && myB.some((b) => b.id === q.bookingId)).length
  return (
    <Routes>
      <Route
        element={
          <WorkspaceShell
            who={sup.name}
            sub="Brand"
            items={[
              { to: '/app/supplier/overview', label: 'Overview', icon: LayoutDashboard },
              { to: '/app/supplier/trials', label: 'Trials', icon: Timer, count: myB.filter((b) => b.status === 'requested' || b.status === 'approved').length },
              { to: '/app/supplier/products', label: 'Products', icon: Package },
              { to: '/app/supplier/performance', label: 'Performance', icon: ChartColumn },
              { to: '/app/supplier/payments', label: 'Payments', icon: IndianRupee },
              { to: '/app/supplier/queries', label: 'Queries', icon: MessagesSquare, count: openQ },
              { to: '/shelves', label: 'Find shelves', icon: Search },
            ]}
          />
        }
      >
        <Route path="overview" element={<Overview />} />
        <Route path="products" element={<Products />} />
        <Route path="trials" element={<Trials />} />
        <Route path="trials/:id" element={<TrialPage />} />
        <Route path="performance" element={<Performance />} />
        <Route path="payments" element={<Payments />} />
        <Route path="queries" element={<Queries />} />
        <Route path="*" element={<Navigate to="overview" replace />} />
      </Route>
    </Routes>
  )
}

function useMine() {
  const { db, session } = useStore()
  const sup = byId(db.suppliers, session.supplierId)!
  return { db, sup, bookings: db.bookings.filter((b) => b.supplierId === sup.id) }
}

/* ---------- overview ---------- */
function Overview() {
  const { db, sup, bookings } = useMine()
  const active = bookings.filter((b) => b.status === 'active')
  const decisions: { title: string; sub: string; to: string }[] = []
  const ending = active.filter((b) => daysLeft(b) <= 3 && !openReturnFor(db, b.id))
  if (ending.length)
    decisions.push({ title: `${ending.length === 1 ? 'One trial ends' : ending.length === 2 ? 'Two trials end' : `${ending.length} trials end`} this week`, sub: ending.map((b) => `${storeOf(db, b).neighbourhood} · ${daysLeft(b) <= 0 ? 'ended' : `${daysLeft(b)}d left`}`).join(' · '), to: `/app/supplier/trials/${ending[0].id}` })
  const review = db.photos.filter((p) => active.some((b) => b.id === p.bookingId) && ['needs_review', 'needs_clearer', 'awaiting'].includes(p.assessment.outcome))
  if (review.length) decisions.push({ title: `${review.length === 1 ? 'One shelf photo needs' : `${review.length} shelf photos need`} review`, sub: 'Open the day to see the photo and the reason', to: `/app/supplier/trials/${review[0].bookingId}` })
  const missing = active.flatMap((b) => dayInfos(db, b).filter((d) => d.state === 'missing' && !d.query).map((d) => ({ b, d })))
  if (missing.length) decisions.push({ title: `${missing.length} ${missing.length === 1 ? 'day' : 'days'} without photo evidence`, sub: `${storeOf(db, missing[0].b).neighbourhood}, ${fmtDate(missing[0].d.date)}. Raise a query.`, to: `/app/supplier/trials/${missing[0].b.id}` })
  for (const b of active) {
    const s = stockSummary(db, b.id)
    if (s.sold >= 10 && s.remaining / s.delivered <= 0.4 && daysLeft(b) > 2 && !openReturnFor(db, b.id)) decisions.push({ title: `${storeOf(db, b).neighbourhood} is ready for a restock`, sub: `${s.remaining} of ${s.delivered} packs left`, to: `/app/supplier/trials/${b.id}` })
  }
  for (const b of bookings.filter((x) => x.status === 'approved')) decisions.push({ title: `Pay for ${storeOf(db, b).name}`, sub: 'Approved by the store. Checkout confirms the booking.', to: `/checkout/${b.id}` })
  for (const r of db.returns.filter((r) => r.status !== 'completed' && bookings.some((b) => b.id === r.bookingId))) {
    const b = byId(db.bookings, r.bookingId)!
    decisions.push({ title: `${r.qty} packs coming back from ${storeOf(db, b).neighbourhood}`, sub: r.status === 'requested' ? 'Acknowledge the return' : 'Confirm the quantity received', to: `/app/supplier/trials/${b.id}` })
  }
  for (const i of db.invites.filter((i) => i.supplierId === sup.id && i.status === 'sent')) {
    const sh = byId(db.shelves, i.shelfId)!
    decisions.push({ title: `${byId(db.stores, sh.storeId)!.name} invited you to apply`, sub: sh.location, to: `/shelves/${sh.id}` })
  }
  const openQ = db.queries.filter((q) => q.status === 'open' && bookings.some((b) => b.id === q.bookingId))
  if (openQ.length) decisions.push({ title: `${openQ.length} unresolved ${openQ.length === 1 ? 'query' : 'queries'}`, sub: 'Waiting on the store or Shelf Theory', to: '/app/supplier/queries' })
  const done = bookings.filter((b) => b.status === 'completed')
  const sold = bookings.reduce((a, b) => a + stockSummary(db, b.id).sold, 0)
  const onShelf = bookings.filter((b) => ['active', 'confirmed'].includes(b.status))
  return (
    <>
      <PageHead title={`${greeting()}, ${sup.name}`} sub={`${active.length} active ${active.length === 1 ? 'trial' : 'trials'} · ${decisions.length} ${decisions.length === 1 ? 'thing needs' : 'things need'} you today`} actions={<Link to="/shelves" className="btn accent"><Search size={16} aria-hidden /> Find shelves</Link>} />
      <div className="kpis">
        <Kpi label="Active trials" value={active.length} to="/app/supplier/trials" />
        <Kpi label="Packs sold" value={num(sold)} note="across all trials" to="/app/supplier/performance" />
        <Kpi label="Completed trials" value={done.length} to="/app/supplier/performance" />
        <Kpi label="Shelf fees paid" value={rupees(bookings.filter((b) => b.paymentId).reduce((a, b) => a + bookingMoney(db, b).netFee, 0))} note="net of credits" to="/app/supplier/payments" />
      </div>
      <section className="section" aria-labelledby="todo-h">
        <h2 id="todo-h">Needs your attention</h2>
        {decisions.length ? <Tasks items={decisions} /> : <Empty title="Nothing needs you today" action={<Link className="btn quiet" to="/shelves">Find a shelf</Link>}>Book a shelf to start a new trial.</Empty>}
      </section>
      {onShelf.length > 0 && (
        <section className="section" aria-labelledby="now-h">
          <div className="section-h"><h2 id="now-h">On the shelves now</h2><Link to="/app/supplier/trials" className="link">All trials</Link></div>
          <div className="wgrid">
            {onShelf.map((b) => (
              <PlacementCard key={b.id} booking={b} to={`/app/supplier/trials/${b.id}`} />
            ))}
          </div>
        </section>
      )}
      <section className="section" aria-labelledby="pl-h">
        <h2 id="pl-h">Your placements</h2>
        <TrialsTable bookings={bookings.filter((b) => ['active', 'confirmed', 'approved', 'requested'].includes(b.status))} />
      </section>
    </>
  )
}

/* ---------- trials ---------- */
function TrialsTable({ bookings }: { bookings: ReturnType<typeof useMine>['bookings'] }) {
  const { db } = useStore()
  const nav = useNavigate()
  if (!bookings.length) return <Empty title="No trials yet" action={<Link className="btn quiet" to="/shelves">Find a shelf</Link>}>Request a shelf and the booking shows up here.</Empty>
  return (
    <div className="tbl-wrap">
      <table>
        <thead>
          <tr><th>Store</th><th>Product</th><th>Status</th><th>Dates</th><th className="num">Delivered</th><th className="num">Sold</th><th className="num">Left</th><th className="num">Fee</th><th>Evidence</th><th>Next</th></tr>
        </thead>
        <tbody>
          {bookings.map((b) => {
            const s = stockSummary(db, b.id)
            const st = storeOf(db, b)
            const to = b.status === 'approved' ? `/checkout/${b.id}` : `/app/supplier/trials/${b.id}`
            const nxt = b.status === 'approved' ? 'Pay to confirm' : b.status === 'requested' ? 'Awaiting store' : bookingPhase(db, b)
            return (
              <tr key={b.id} className="clickable" onClick={() => nav(to)}>
                <td><IdCell k={storeThumb(st.id)} title={st.name} sub={st.neighbourhood} to={to} /></td>
                <td>{productOf(db, b).name}</td>
                <td><Badge tone={bookingTone(b.status)}>{bookingLabel[b.status]}</Badge></td>
                <td className="mono nowrap">{fmtDate(b.startDate)} – {fmtDate(b.endDate)}</td>
                <td className="num">{s.delivered || '—'}</td>
                <td className="num">{s.delivered ? s.sold : '—'}</td>
                <td className="num">{s.delivered ? s.remaining : '—'}</td>
                <td className="num">{rupees(b.feePaise)}</td>
                <td>{evidenceCell(db, b)}</td>
                <td className="muted">{nxt}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
function Trials() {
  const { bookings } = useMine()
  const live = bookings.filter((b) => b.status !== 'completed' && b.status !== 'declined' && b.status !== 'cancelled')
  const past = bookings.filter((b) => ['completed', 'declined'].includes(b.status))
  return (
    <>
      <PageHead title="Trials" sub="Every placement with its store, stock, sales and photo evidence." actions={<Link to="/shelves" className="btn quiet"><Search size={16} aria-hidden /> Find shelves</Link>} />
      <TrialsTable bookings={live} />
      {past.length > 0 && (
        <section className="section">
          <h2>Completed and closed</h2>
          <TrialsTable bookings={past} />
        </section>
      )}
    </>
  )
}
function TrialPage() {
  const { id } = useParams()
  const { db } = useStore()
  const b = byId(db.bookings, id)
  if (!b) return <Empty title="Trial not found" action={<Link className="btn" to="/app/supplier/trials">Back to trials</Link>}>It may have been removed when the demo data was reset.</Empty>
  return <TrialDetail booking={b} role="supplier" />
}

/* ---------- products ---------- */
const PRESETS: Product['art'][] = [
  { bg: '#7A4A2A', bg2: '#432514', ink: '#FFF4E2', accent: '#E3A857', kind: 'cookie' },
  { bg: '#A82233', bg2: '#5D0F1B', ink: '#FFF1E6', accent: '#F3D2BE', kind: 'cookie' },
  { bg: '#F2C230', bg2: '#D99A10', ink: '#3A2A00', accent: '#2F7D3A', kind: 'chips' },
  { bg: '#2F6B4F', bg2: '#173B2B', ink: '#F4F0DF', accent: '#E8C468', kind: 'chips' },
]
function Products() {
  const { db, sup } = useMine()
  const [edit, setEdit] = useState<Product | null>(null)
  const list = db.products.filter((p) => p.supplierId === sup.id)
  const blank = (): Product => ({ id: uid('p'), supplierId: sup.id, name: '', variant: '', category: list[0]?.category ?? 'Snacks', mrpPaise: 9900, proceedsPaise: 7000, costPaise: 4000, packSize: '100 g', packWidthCm: 12, packHeightCm: 17, qtyAvailable: 100, art: PRESETS[0] })
  return (
    <>
      <PageHead title="Products" sub="Pack sizes and prices. Shelves use the pack width to show how many fit." actions={<button className="btn accent" onClick={() => setEdit(blank())}><Plus size={16} aria-hidden /> Add product</button>} />
      {!list.length ? (
        <Empty title="Add your first product" action={<button className="btn accent" onClick={() => setEdit(blank())}>Add product</button>}>
          Enter the pack’s width, height and prices. Shelves then show how many of your packs fit across, and you can book a trial.
        </Empty>
      ) : (
        <div className="tbl-wrap">
          <table>
            <thead><tr><th>Product</th><th>Category</th><th className="num">MRP</th><th className="num">Your proceeds</th><th>Size</th><th className="num">Pack width</th><th className="num">Available</th><th /></tr></thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id}>
                  <td>
                    <div className="idcell">
                      <ProductPack product={p} className="pack-thumb" />
                      <div><b>{p.name}</b><span className="hint">{p.variant}</span></div>
                    </div>
                  </td>
                  <td>{p.category}</td>
                  <td className="num">{rupees(p.mrpPaise)}</td>
                  <td className="num">{rupees(p.proceedsPaise)}</td>
                  <td className="mono">{p.packSize}</td>
                  <td className="num">{p.packWidthCm} cm</td>
                  <td className="num">{num(p.qtyAvailable)}</td>
                  <td className="cell-act"><button className="btn sm quiet" onClick={() => setEdit({ ...p })}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="hint" style={{ marginTop: 8 }}>“Your proceeds” is what you receive per pack sold; the store keeps the difference to MRP. Available is stock not yet committed to a trial.</p>
      {edit && <ProductDialog p={edit} isNew={!list.some((x) => x.id === edit.id)} onClose={() => setEdit(null)} />}
    </>
  )
}
function ProductDialog({ p, isNew, onClose }: { p: Product; isNew: boolean; onClose: () => void }) {
  const { run, db } = useStore()
  const [v, setV] = useState(p)
  const [err, setErr] = useState('')
  const set = <K extends keyof Product>(k: K, val: Product[K]) => setV((x) => ({ ...x, [k]: val }))
  const rs = (n: number) => String(Math.round(n) / 100)
  const brand = db.suppliers.find((s) => s.id === v.supplierId)?.name ?? ''
  return (
    <Modal title={isNew ? 'Add product' : `Edit ${p.name}`} onClose={onClose}>
      <div className="stack">
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <ProductPack product={v} style={{ width: 88 }} />
          <div className="stack" style={{ flex: 1, minWidth: 200 }}>
            <label className="field"><span>Product photo (printed on the pack)</span><input type="file" accept="image/*" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { const d = await downscale(f, 500); set('image', d.url) } }} /></label>
            {v.image && <button className="link" onClick={() => set('image', undefined)}>Remove photo</button>}
            <div className="chips" role="group" aria-label="Pack colours">
              {PRESETS.map((a, i) => <button key={i} type="button" className="chip" aria-pressed={v.art.bg === a.bg} onClick={() => set('art', a)}><i className="swatch" style={{ background: a.bg }} /> Colour {i + 1}</button>)}
            </div>
          </div>
        </div>
        <div className="grid2">
          <label className="field"><span>Product name</span><input type="text" value={v.name} onChange={(e) => set('name', e.target.value)} data-autofocus /></label>
          <label className="field"><span>Descriptor</span><input type="text" value={v.variant} onChange={(e) => set('variant', e.target.value)} placeholder={`${brand} …`} /></label>
          <label className="field"><span>Category</span><input type="text" value={v.category} onChange={(e) => set('category', e.target.value)} /></label>
          <label className="field"><span>Pack size</span><input type="text" value={v.packSize} onChange={(e) => set('packSize', e.target.value)} /></label>
          <label className="field"><span>MRP (₹)</span><input type="number" min="1" value={rs(v.mrpPaise)} onChange={(e) => set('mrpPaise', Math.round(Number(e.target.value) * 100))} /></label>
          <label className="field"><span>Your proceeds per pack (₹)</span><input type="number" min="1" value={rs(v.proceedsPaise)} onChange={(e) => set('proceedsPaise', Math.round(Number(e.target.value) * 100))} /></label>
          <label className="field"><span>Your cost per pack (₹, optional)</span><input type="number" min="0" value={v.costPaise != null ? rs(v.costPaise) : ''} onChange={(e) => set('costPaise', e.target.value === '' ? undefined : Math.round(Number(e.target.value) * 100))} /></label>
          <label className="field"><span>Pack width (cm)</span><input type="number" min="4" max="40" step="0.5" value={v.packWidthCm} onChange={(e) => set('packWidthCm', Number(e.target.value))} /></label>
          <label className="field"><span>Pack height (cm)</span><input type="number" min="5" max="45" step="0.5" value={v.packHeightCm} onChange={(e) => set('packHeightCm', Number(e.target.value))} /></label>
          <label className="field"><span>Available quantity</span><input type="number" min="0" value={v.qtyAvailable} onChange={(e) => set('qtyAvailable', Math.max(0, Math.floor(Number(e.target.value))))} /></label>
        </div>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn accent" onClick={() => { const r = run((d) => saveProduct(d, v), 'Product saved.'); if (r.ok) onClose(); else setErr(r.error ?? '') }}>Save product</button>
      </div>
    </Modal>
  )
}

/* ---------- performance ---------- */
type SortKey = keyof Pick<PerfRow, 'store' | 'sold' | 'sellThrough' | 'soldVerified' | 'costPerUnit' | 'contribution'>
function Performance() {
  const { db, sup, bookings } = useMine()
  const prods = db.products.filter((p) => p.supplierId === sup.id && bookings.some((b) => b.productId === p.id && ['active', 'completed'].includes(b.status)))
  const [pid, setPid] = useState(prods.find((p) => p.id === 'p1')?.id ?? prods[0]?.id)
  const [metric, setMetric] = useState<'sold' | 'sellThrough' | 'costPerUnit'>('sold')
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: 'sold', dir: -1 })
  const [hl, setHl] = useState<string[]>([])
  const product = byId(db.products, pid)
  const rows = useMemo(() => (pid ? perfRows(db, pid) : []), [db, pid])
  const insights = useMemo(() => insightsFor(rows, product?.name ?? ''), [rows, product])
  const sorted = [...rows].sort((a, b) => ((a[sort.k] ?? -1) > (b[sort.k] ?? -1) ? 1 : -1) * sort.dir)
  if (!prods.length) return <><PageHead title="Performance" /><Empty title="No trial data yet" action={<Link className="btn quiet" to="/shelves">Find a shelf</Link>}>Performance appears once a trial is on the shelf and recording sales.</Empty></>
  const val = (r: PerfRow) => (metric === 'sold' ? r.sold : metric === 'sellThrough' ? r.sellThrough : r.costPerUnit ?? 0)
  const max = Math.max(1, ...rows.map(val))
  const fmt = (r: PerfRow) => (metric === 'sold' ? `${r.sold} packs` : metric === 'sellThrough' ? pct(r.sellThrough) : r.costPerUnit != null ? rupees(r.costPerUnit) : '—')
  const th = (k: SortKey, label: string, isNum = true) => (
    <th className={isNum ? 'num' : ''} aria-sort={sort.k === k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="sort" onClick={() => setSort((s) => ({ k, dir: s.k === k ? (-s.dir as 1 | -1) : -1 }))}>
        {label}
        {sort.k === k ? sort.dir === 1 ? <ArrowUp size={13} aria-hidden /> : <ArrowDown size={13} aria-hidden /> : <span className="sort-sp" aria-hidden />}
      </button>
    </th>
  )
  return (
    <>
      <PageHead title="Performance" sub="One product, compared across the stores it was tried in." />
      <div className="toolbar">
        <label className="field"><span>Product</span><select value={pid} onChange={(e) => { setPid(e.target.value); setHl([]) }}>{prods.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <div className="seg light" role="group" aria-label="Chart metric">
          {([['sold', 'Units sold'], ['sellThrough', 'Sell-through'], ['costPerUnit', 'Shelf cost per pack']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={metric === k} onClick={() => setMetric(k)}>{l}</button>)}
        </div>
      </div>
      {rows.length === 0 ? <Empty title="No stores yet for this product" action={<Link className="btn quiet" to="/shelves">Find a shelf</Link>}>Book a shelf for it to start comparing stores.</Empty> : (
        <>
          <div className="grid2 perf-top">
            <section className="panel" aria-labelledby="chart-h">
              <div className="panel-h"><h2 id="chart-h">{product?.name} by store</h2></div>
              <div className="bars" role="img" aria-label={`${product?.name} by store`}>
                {rows.map((r) => (
                  <div key={r.bookingId} className={`bar-row ${hl.includes(r.bookingId) ? 'hl' : ''}`}>
                    <span>{r.neighbourhood}{r.early && <span className="hint"> · early</span>}</span>
                    <div className="bar-track"><div className={`bar-fill ${r.status === 'active' ? 'alt' : ''}`} style={{ width: `${(val(r) / max) * 100}%` }} /></div>
                    <b className="mono">{fmt(r)}</b>
                  </div>
                ))}
              </div>
              <p className="legend" style={{ marginTop: 12 }}><span><i className="bar-done" />Completed</span><span><i className="bar-live" />Still running</span></p>
            </section>
            <section className="panel" aria-labelledby="ins-h">
              <div className="panel-h"><h2 id="ins-h">What the figures say</h2></div>
              <ul className="rows flat">
                {insights.map((i) => (
                  <li key={i.id} className="insight">
                    <span>{i.text}</span>
                    <button type="button" className="link" onClick={() => { setHl(i.bookingIds); document.getElementById('perf-table')?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }}>Show rows</button>
                  </li>
                ))}
              </ul>
              <p className="hint" style={{ marginTop: 10 }}>Written by rules from recorded figures, not a live model. Patterns are about stores and neighbourhoods; no shopper data is recorded.</p>
            </section>
          </div>
          <section className="section" id="perf-table">
            <div className="tbl-wrap">
              <table>
                <thead><tr>{th('store', 'Store', false)}{th('sold', 'Sold')}{th('sellThrough', 'Sell-through')}{th('soldVerified', 'Sold on verified days')}{th('costPerUnit', 'Shelf cost per pack')}{th('contribution', 'Contribution after fees')}</tr></thead>
                <tbody>
                  {sorted.map((r) => {
                    const b = byId(db.bookings, r.bookingId)!
                    return (
                      <tr key={r.bookingId} className={hl.includes(r.bookingId) ? 'hl' : ''}>
                        <td><IdCell k={storeThumb(b.storeId)} title={r.store} sub={`${r.neighbourhood} · ${r.status}`} to={`/app/supplier/trials/${r.bookingId}`} /></td>
                        <td className="num">{r.sold} of {r.delivered}</td>
                        <td className="num">{pct(r.sellThrough)}</td>
                        <td className="num">{r.soldVerified}</td>
                        <td className="num">{r.costPerUnit != null ? rupees(r.costPerUnit) : '—'}</td>
                        <td className="num">{r.contribution != null ? rupees(r.contribution) : <span className="muted">No cost data</span>}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <p className="hint" style={{ marginTop: 8 }}>Contribution = packs sold × (your proceeds − your cost) − net shelf fee. Shown only where you entered a cost.</p>
          </section>
        </>
      )}
    </>
  )
}

/* ---------- payments ---------- */
function Payments() {
  const { db, bookings } = useMine()
  const paid = bookings.filter((b) => b.paymentId)
  return (
    <>
      <PageHead title="Payments" sub="Shelf fee, sales proceeds and platform commission, kept apart." />
      {!paid.length ? <Empty title="No payments yet" action={<Link className="btn quiet" to="/app/supplier/trials">See trials</Link>}>A payment appears here after you check out an approved booking.</Empty> : (
        <div className="tbl-wrap">
          <table>
            <thead><tr><th>Booking</th><th>Receipt</th><th className="num">Shelf fee paid</th><th className="num">Credits</th><th className="num">Commission</th><th className="num">Proceeds owed to you</th><th>Stock settlement</th></tr></thead>
            <tbody>
              {paid.map((b) => {
                const m = bookingMoney(db, b)
                const pay = byId(db.payments, b.paymentId)
                const settled = db.returns.filter((r) => r.bookingId === b.id && r.mode === 'settle' && r.status === 'completed').reduce((a, r) => a + (r.settleAmountPaise ?? 0), 0)
                return (
                  <tr key={b.id}>
                    <td><IdCell k={storeThumb(b.storeId)} title={storeOf(db, b).name} sub={productOf(db, b).name} to={`/app/supplier/trials/${b.id}`} /></td>
                    <td><span className="mono">{pay?.receiptNo}</span><span className="hint block">Simulated</span></td>
                    <td className="num">{rupees(m.fee)}</td>
                    <td className="num">{m.credits ? `− ${rupees(m.credits, true)}` : '—'}</td>
                    <td className="num">{rupees(m.commission, true)}</td>
                    <td className="num">{rupees(m.proceedsOwed)}<span className="hint block">{m.sold} packs</span></td>
                    <td>{settled ? <span className="mono">{rupees(settled)} settled</span> : <span className="muted">None</span>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="hint" style={{ marginTop: 8 }}>All checkout payments here are simulated. No real money moved.</p>
    </>
  )
}

/* ---------- queries ---------- */
function Queries() {
  const { db, bookings } = useMine()
  const qs = db.queries.filter((q) => bookings.some((b) => b.id === q.bookingId)).sort((a, b) => (a.status === b.status ? b.createdAt.localeCompare(a.createdAt) : a.status === 'open' ? -1 : 1))
  const [open, setOpen] = useState<string | null>(null)
  const q = qs.find((x) => x.id === open)
  return (
    <>
      <PageHead title="Queries" sub="Open queries stay visible to you, the store and Shelf Theory until resolved." />
      {!qs.length ? <Empty title="No queries" action={<Link className="btn quiet" to="/app/supplier/trials">Open a trial</Link>}>If a day has no shelf photo, open the trial, pick the day and raise a query.</Empty> : (
        <ul className="rows">
          {qs.map((x) => {
            const b = byId(db.bookings, x.bookingId)!
            return (
              <li key={x.id}>
                <button type="button" className="row-btn" onClick={() => setOpen(x.id)}>
                  <span className="idcell">
                    <Thumb k={storeThumb(b.storeId)} />
                    <span className="row-main"><b>{storeOf(db, b).name} <span className="mono muted">· {fmtDate(x.date)}</span></b><span className="hint clamp">{x.messages.at(-1)?.text}</span></span>
                  </span>
                  <Badge tone={x.status === 'open' ? 'bad' : 'ok'}>{x.status === 'open' ? 'Open' : x.resolution?.action === 'credit' ? 'Credited' : x.resolution?.action === 'extend' ? 'Extended' : 'Dismissed'}</Badge>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {q && <Modal title="Query" onClose={() => setOpen(null)} drawer><QueryThread q={q} role="supplier" /><Link className="btn quiet" style={{ marginTop: 16 }} to={`/app/supplier/trials/${q.bookingId}`} onClick={() => setOpen(null)}>Open the trial</Link></Modal>}
    </>
  )
}

export { ackReturn, confirmReturn }
