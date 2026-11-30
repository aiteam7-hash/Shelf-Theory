import { useState } from 'react'
import { Link, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeftRight, CalendarRange, IndianRupee, LayoutDashboard, MessageSquareWarning, ScanEye, Undo2 } from 'lucide-react'
import { useStore } from '../lib/store'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { bookingMoney, byId, dayInfos, evidenceLabel, productOf, shelfOf, stockSummary, storeOf, supplierOf } from '../lib/logic'
import { diffDays, fmtDate, fmtDateTime, rupees, today } from '../lib/format'
import { confirmReturn } from '../lib/actions'
import { Badge, Empty, bookingLabel, bookingTone, outcomeLabel } from '../components/ui'
import { PhotoView } from '../art/art'
import { AdminPhotoReview, IdCell, Kpi, PageHead, QueryThread, ResolvePanel, RowMenu, ShelfPhoto, TrialDetail, WorkspaceShell, WsSheet, storeThumb } from './shared'
import { AdminTrend } from './LazyCharts'
import { weeklyTrend } from './series'
import { Count, Rupees } from './Figure'

export default function AdminApp() {
  const { db } = useStore()
  const disputes = db.queries.filter((q) => q.status === 'open').length
  const retsOpen = db.returns.filter((r) => r.status !== 'completed').length
  const photos = db.photos.filter((p) => p.assessment.outcome !== 'visible' && p.assessment.origin !== 'manual').length
  return (
    <Routes>
      <Route
        element={
          <WorkspaceShell
            who="Shelf Theory"
            sub="Marketplace admin"
            items={[
              { to: '/app/admin/overview', label: 'Overview', icon: LayoutDashboard },
              { to: '/app/admin/disputes', label: 'Disputes', icon: MessageSquareWarning, count: disputes },
              { to: '/app/admin/bookings', label: 'Bookings', icon: CalendarRange },
              { to: '/app/admin/payments', label: 'Payments', icon: IndianRupee },
              { to: '/app/admin/returns', label: 'Returns', icon: Undo2, count: retsOpen },
              { to: '/app/admin/payouts', label: 'Payouts', icon: ArrowLeftRight },
              { to: '/app/admin/photos', label: 'Photo review', icon: ScanEye, count: photos },
            ]}
          />
        }
      >
        <Route path="overview" element={<Overview />} />
        <Route path="disputes" element={<Disputes />} />
        <Route path="bookings" element={<Bookings />} />
        <Route path="bookings/:id" element={<ATrial />} />
        <Route path="payments" element={<Payments />} />
        <Route path="returns" element={<Returns />} />
        <Route path="payouts" element={<Payouts />} />
        <Route path="photos" element={<Photos />} />
        <Route path="*" element={<Navigate to="overview" replace />} />
      </Route>
    </Routes>
  )
}

function ATrial() {
  const { id } = useParams()
  const { db } = useStore()
  const b = byId(db.bookings, id)
  if (!b) return <Empty title="Booking not found" action={<Link className="btn" to="/app/admin/bookings">Back to bookings</Link>}>It may have been removed when the demo data was reset.</Empty>
  return <TrialDetail booking={b} role="admin" />
}

function totals(db: ReturnType<typeof useStore>['db']) {
  const paid = db.bookings.filter((b) => b.paymentId)
  const m = paid.map((b) => bookingMoney(db, b))
  return {
    bookings: db.bookings.filter((b) => ['confirmed', 'active', 'completed'].includes(b.status)).length,
    gross: db.payments.reduce((a, p) => a + p.amountPaise, 0),
    credits: m.reduce((a, x) => a + x.credits, 0),
    commission: m.reduce((a, x) => a + x.commission, 0),
    earnings: m.reduce((a, x) => a + x.retailerEarnings, 0),
    proceeds: m.reduce((a, x) => a + x.proceedsOwed, 0),
  }
}

function DisputeDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { db } = useStore()
  const q = byId(db.queries, id)
  if (!q) return null
  const b = byId(db.bookings, q.bookingId)!
  const shelf = shelfOf(db, b)
  const days = dayInfos(db, b)
  const day = days.find((d) => d.date === q.date)
  return (
    <WsSheet title={`Dispute for ${fmtDate(q.date)}`} sub={`${supplierOf(db, b).name} · ${storeOf(db, b).name}`} onClose={onClose}>
      <div className="stack">
        <section className="panel stack">
          <h3>Original agreement</h3>
          <p><b>{supplierOf(db, b).name}</b> · {productOf(db, b).name} at <b>{storeOf(db, b).name}</b></p>
          <dl className="summary">
            <div><dt>Shelf</dt><dd>{shelf.location}</dd></div>
            <div><dt>Dates</dt><dd className="mono">{fmtDate(b.startDate)} – {fmtDate(b.endDate)}</dd></div>
            <div><dt>Fee</dt><dd>{rupees(b.feePaise)}</dd></div>
            <div><dt>Packs across</dt><dd>{b.facings}</dd></div>
          </dl>
          <p className="hint">Daily photo required. {storeOf(db, b).terms}</p>
        </section>
        <section className="panel stack">
          <h3>Evidence for <span className="mono">{fmtDate(q.date)}</span></h3>
          {day?.photo ? (
            <PhotoView photo={day.photo} />
          ) : (
            <>
              <ShelfPhoto shelf={shelf} />
              <p className="muted">No photo was submitted for this day. Neighbouring days: {days.filter((d) => Math.abs(diffDays(d.date, q.date)) === 1).map((d) => `${fmtDate(d.date)} ${evidenceLabel[d.state].toLowerCase()}`).join(', ') || 'none'}.</p>
            </>
          )}
        </section>
        <QueryThread q={q} role="admin" />
        {q.status === 'open' && <ResolvePanel q={q} />}
        <Link className="btn quiet" to={`/app/admin/bookings/${b.id}`} onClick={onClose}>Open the full booking</Link>
      </div>
    </WsSheet>
  )
}

function Overview() {
  const { db } = useStore()
  const [open, setOpen] = useState<string | null>(null)
  const t = totals(db)
  const disputes = db.queries.filter((q) => q.status === 'open')
  const rets = db.returns.filter((r) => r.status !== 'completed').sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const photos = db.photos.filter((p) => p.assessment.outcome !== 'visible' && p.assessment.origin !== 'manual')
  const byStatus = ['requested', 'approved', 'confirmed', 'active', 'completed'].map((s) => ({ s, n: db.bookings.filter((b) => b.status === s).length }))
  const maxN = Math.max(1, ...byStatus.map((x) => x.n))
  const trend = weeklyTrend(db)
  const trendBookings = trend.reduce((a, w) => a + w.bookings, 0)
  const trendFees = trend.reduce((a, w) => a + w.fees, 0)
  return (
    <>
      <PageHead title="Marketplace overview" sub={<span className="mono">{fmtDate(today(), true)}</span>} />
      <div className="kpis">
        <Kpi label="Bookings" value={<Count n={t.bookings} />} note="confirmed or later" to="/app/admin/bookings" />
        <Kpi label="Shelf fees paid" value={<Rupees paise={t.gross} />} note="simulated checkout" to="/app/admin/payments" />
        <Kpi label="Platform commission" value={<Rupees paise={t.commission} exact />} note="after credits" to="/app/admin/payments" />
        <Kpi label="Store earnings" value={<Rupees paise={t.earnings} />} note="fee share + sales margin" to="/app/admin/payouts" />
        <Kpi label="Open returns" value={<Count n={rets.length} />} to="/app/admin/returns" />
        <Kpi label="Open disputes" value={<Count n={disputes.length} />} to="/app/admin/disputes" />
      </div>
      <section className="section panel chart-panel" aria-labelledby="trend-h">
        <div className="panel-h">
          <div>
            <h2 id="trend-h">Bookings and fees, last 8 weeks</h2>
            <p className="hint">Bookings by the day they were requested; fees by the day checkout went through.</p>
          </div>
          <span className="small muted"><span className="mono">{trendBookings}</span> bookings · <span className="mono">{rupees(trendFees)}</span></span>
        </div>
        {trendBookings || trendFees ? (
          <AdminTrend rows={trend} label={`Weekly bookings and shelf fees over the last 8 weeks: ${trendBookings} bookings requested, ${rupees(trendFees)} paid`} />
        ) : (
          <p className="muted">No bookings or payments in the last 8 weeks.</p>
        )}
      </section>
      <section className="section grid2" aria-label="Needs attention">
        <div className="panel flush">
          <div className="panel-h pad"><h2>Open disputes</h2><Badge tone={disputes.length ? 'bad' : 'ok'}>{disputes.length}</Badge></div>
          {disputes.length === 0 ? <p className="muted pad">No open disputes. New ones appear when a brand queries a missed day.</p> : (
            <ul className="rows flat">
              {disputes.map((q) => {
                const b = byId(db.bookings, q.bookingId)!
                return (
                  <li key={q.id} className="row-item">
                    <IdCell k={storeThumb(b.storeId)} title={<>{storeOf(db, b).name} <span className="mono muted">· {fmtDate(q.date)}</span></>} sub={`${supplierOf(db, b).name} · open ${diffDays(today(), q.createdAt.slice(0, 10))} days`} />
                    <button className="btn sm accent" onClick={() => setOpen(q.id)}>Resolve</button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
        <div className="panel flush">
          <div className="panel-h pad"><h2>Returns in progress</h2><Badge tone={rets.length ? 'warn' : 'ok'}>{rets.length}</Badge></div>
          {rets.length === 0 ? <p className="muted pad">No returns in progress.</p> : (
            <ul className="rows flat">
              {rets.map((r) => {
                const b = byId(db.bookings, r.bookingId)!
                const age = diffDays(today(), r.createdAt.slice(0, 10))
                return (
                  <li key={r.id} className="row-item">
                    <IdCell k={storeThumb(b.storeId)} title={<><span className="mono">{r.qty}</span> × {productOf(db, b).name}</>} sub={`${storeOf(db, b).neighbourhood} · ${age} days · ${r.status}`} />
                    <Link className="btn sm quiet" to="/app/admin/returns">View</Link>
                  </li>
                )
              })}
            </ul>
          )}
          <div className="panel-foot"><span>Photos to review</span><Link to="/app/admin/photos" className="link"><span className="mono">{photos.length}</span> waiting</Link></div>
        </div>
      </section>
      <section className="section">
        <div className="section-h"><h2>Bookings by stage</h2><Link className="link" to="/app/admin/bookings">All bookings</Link></div>
        <div className="panel">
          <div className="bars">
            {byStatus.map((x) => <div className="bar-row" key={x.s}><span>{bookingLabel[x.s as keyof typeof bookingLabel]}</span><div className="bar-track"><div className="bar-fill neutral" style={{ width: `${(x.n / maxN) * 100}%` }} /></div><b className="mono">{x.n}</b></div>)}
          </div>
        </div>
      </section>
      {open && <DisputeDrawer id={open} onClose={() => setOpen(null)} />}
    </>
  )
}

function Disputes() {
  const { db } = useStore()
  const [open, setOpen] = useState<string | null>(null)
  const qs = [...db.queries].sort((a, b) => (a.status === b.status ? b.createdAt.localeCompare(a.createdAt) : a.status === 'open' ? -1 : 1))
  return (
    <>
      <PageHead title="Disputes" sub="Open cases first. Both sides see a case until it is resolved." />
      {!qs.length ? <Empty title="No disputes">A dispute opens when a brand queries a day without shelf evidence.</Empty> : (
        <Table>
          <TableHeader><TableRow><TableHead>Booking</TableHead><TableHead>Day</TableHead><TableHead>Status</TableHead><TableHead>Opened</TableHead><TableHead>Outcome</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>{qs.map((q) => { const b = byId(db.bookings, q.bookingId)!; return (
            <TableRow key={q.id} className="clickable" onClick={() => setOpen(q.id)}>
              <TableCell><IdCell k={storeThumb(b.storeId)} title={storeOf(db, b).name} sub={`${supplierOf(db, b).name} · ${productOf(db, b).name}`} /></TableCell>
              <TableCell className="mono nowrap">{fmtDate(q.date)}</TableCell>
              <TableCell><Badge tone={q.status === 'open' ? 'bad' : 'ok'}>{q.status === 'open' ? 'Open' : 'Resolved'}</Badge></TableCell>
              <TableCell className="mono nowrap">{fmtDateTime(q.createdAt)}</TableCell>
              <TableCell className="wrap-cell">{q.resolution ? <>{q.resolution.action === 'credit' ? <>Credit <span className="mono">{rupees(q.resolution.amountPaise!, true)}</span></> : q.resolution.action === 'extend' ? 'Extended 1 day' : 'Dismissed'} <span className="muted">· {q.resolution.reason}</span></> : '—'}</TableCell>
              <TableCell className="cell-act"><button className={`btn sm ${q.status === 'open' ? 'accent' : 'quiet'}`} onClick={(e) => { e.stopPropagation(); setOpen(q.id) }}>{q.status === 'open' ? 'Resolve' : 'View'}</button></TableCell>
            </TableRow>) })}</TableBody>
        </Table>
      )}
      {open && <DisputeDrawer id={open} onClose={() => setOpen(null)} />}
    </>
  )
}

function Bookings() {
  const { db } = useStore()
  const nav = useNavigate()
  return (
    <>
      <PageHead title="Bookings" sub={`${db.bookings.length} placements and their current stage.`} />
      {!db.bookings.length ? <Empty title="No bookings yet">Bookings appear when a brand requests a shelf.</Empty> : (
        <Table>
          <TableHeader><TableRow><TableHead>Store</TableHead><TableHead>Brand · product</TableHead><TableHead>Dates</TableHead><TableHead>Status</TableHead><TableHead className="num">Fee</TableHead><TableHead className="num">Credits</TableHead><TableHead className="num">Sold</TableHead><TableHead><span className="sr">Actions</span></TableHead></TableRow></TableHeader>
          <TableBody>{db.bookings.map((b) => { const m = bookingMoney(db, b); return (
            <TableRow key={b.id} className="clickable" onClick={() => nav(`/app/admin/bookings/${b.id}`)}>
              <TableCell><IdCell k={storeThumb(b.storeId)} title={storeOf(db, b).name} sub={storeOf(db, b).neighbourhood} to={`/app/admin/bookings/${b.id}`} /></TableCell>
              <TableCell>{supplierOf(db, b).name}<span className="hint block">{productOf(db, b).name}</span></TableCell>
              <TableCell className="mono nowrap">{fmtDate(b.startDate)} – {fmtDate(b.endDate)}</TableCell>
              <TableCell><Badge tone={bookingTone(b.status)}>{bookingLabel[b.status]}</Badge></TableCell>
              <TableCell className="num">{rupees(b.feePaise)}</TableCell>
              <TableCell className="num">{m.credits ? rupees(m.credits, true) : '—'}</TableCell>
              <TableCell className="num">{stockSummary(db, b.id).sold}</TableCell>
              <TableCell className="cell-act" onClick={(e) => e.stopPropagation()}>
                <RowMenu label={`Actions for ${productOf(db, b).name} at ${storeOf(db, b).name}`} items={[{ label: 'Open booking', to: `/app/admin/bookings/${b.id}` }, { label: 'Shelf listing', to: `/shelves/${b.shelfId}` }, { label: 'Store page', to: `/stores/${b.storeId}` }, { label: 'Brand storefront', to: `/suppliers/${b.supplierId}` }]} />
              </TableCell>
            </TableRow>) })}</TableBody>
        </Table>
      )}
    </>
  )
}

function Payments() {
  const { db } = useStore()
  const t = totals(db)
  return (
    <>
      <PageHead title="Payments" sub="Simulated checkout payments and the commission under each booking’s terms." />
      <div className="kpis" style={{ marginBottom: 20 }}>
        <Kpi label="Shelf fees paid" value={<Rupees paise={t.gross} />} />
        <Kpi label="Credits issued" value={<Rupees paise={t.credits} exact />} />
        <Kpi label="Platform commission" value={<Rupees paise={t.commission} exact />} />
        <Kpi label="Sales proceeds owed to brands" value={<Rupees paise={t.proceeds} />} />
      </div>
      {!db.payments.length ? <Empty title="No payments yet">Payments appear when a brand checks out an approved booking.</Empty> : (
        <Table>
          <TableHeader><TableRow><TableHead>Receipt</TableHead><TableHead>Booking</TableHead><TableHead>Paid</TableHead><TableHead className="num">Amount</TableHead><TableHead className="num">Credits</TableHead><TableHead className="num">Commission</TableHead><TableHead className="num">To store</TableHead></TableRow></TableHeader>
          <TableBody>{db.payments.map((p) => { const b = byId(db.bookings, p.bookingId)!; const m = bookingMoney(db, b); return (
            <TableRow key={p.id}><TableCell><span className="mono">{p.receiptNo}</span><span className="hint block">Simulated</span></TableCell><TableCell><IdCell k={storeThumb(b.storeId)} title={storeOf(db, b).name} sub={supplierOf(db, b).name} to={`/app/admin/bookings/${b.id}`} /></TableCell><TableCell className="mono nowrap">{fmtDateTime(p.ts)}</TableCell><TableCell className="num">{rupees(p.amountPaise)}</TableCell><TableCell className="num">{m.credits ? rupees(m.credits, true) : '—'}</TableCell><TableCell className="num">{rupees(m.commission, true)}</TableCell><TableCell className="num">{rupees(m.retailerFeeShare, true)}</TableCell></TableRow>) })}</TableBody>
        </Table>
      )}
    </>
  )
}

function Returns() {
  const { db, run } = useStore()
  const rets = [...db.returns].sort((a, b) => (a.status === 'completed' ? 1 : 0) - (b.status === 'completed' ? 1 : 0) || a.createdAt.localeCompare(b.createdAt))
  return (
    <>
      <PageHead title="Returns" sub="Oldest outstanding first." />
      {!rets.length ? <Empty title="No returns">A return starts when a store sends unsold packs back or settles them at the brand’s price.</Empty> : (
        <Table>
          <TableHeader><TableRow><TableHead>Booking</TableHead><TableHead className="num">Packs</TableHead><TableHead>Type</TableHead><TableHead>Status</TableHead><TableHead className="num">Age</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>{rets.map((r) => { const b = byId(db.bookings, r.bookingId)!; const age = diffDays(today(), r.createdAt.slice(0, 10)); return (
            <TableRow key={r.id}>
              <TableCell><IdCell k={storeThumb(b.storeId)} title={storeOf(db, b).name} sub={productOf(db, b).name} to={`/app/admin/bookings/${b.id}`} /></TableCell>
              <TableCell className="num">{r.status === 'completed' ? r.confirmedQty : r.qty}</TableCell>
              <TableCell>{r.mode === 'settle' ? <>Settle <span className="mono">{rupees(r.settleAmountPaise ?? 0)}</span></> : 'Physical return'}</TableCell>
              <TableCell><Badge tone={r.status === 'completed' ? 'ok' : age > 7 ? 'bad' : 'warn'}>{r.status === 'requested' ? 'Requested' : r.status === 'acknowledged' ? 'Accepted' : r.status === 'disputed' ? 'Disputed' : 'Completed'}</Badge></TableCell>
              <TableCell className="num">{r.status === 'completed' ? '—' : `${age} d`}</TableCell>
              <TableCell className="cell-act">{r.status !== 'completed' && <button className="btn sm quiet" onClick={() => run((d) => confirmReturn(d, r.id, r.qty), `${r.qty} packs closed.`)}>Confirm received</button>}</TableCell>
            </TableRow>) })}</TableBody>
        </Table>
      )}
    </>
  )
}

function Payouts() {
  const { db, run } = useStore()
  const rows = db.bookings.filter((b) => b.paymentId)
  return (
    <>
      <PageHead title="Store payouts" sub="Shelf fee share plus sales margin, per booking." />
      {!rows.length ? <Empty title="No payouts yet">Payouts accrue once a brand has paid for a booking.</Empty> : (
        <Table>
          <TableHeader><TableRow><TableHead>Store</TableHead><TableHead>Booking</TableHead><TableHead className="num">Fee share</TableHead><TableHead className="num">Sales margin</TableHead><TableHead className="num">Total</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
          <TableBody>{rows.map((b) => { const m = bookingMoney(db, b); return (
            <TableRow key={b.id}>
              <TableCell><IdCell k={storeThumb(b.storeId)} title={storeOf(db, b).name} sub={storeOf(db, b).owner} /></TableCell>
              <TableCell>{productOf(db, b).name}<span className="hint block">{bookingLabel[b.status]}</span></TableCell>
              <TableCell className="num">{rupees(m.retailerFeeShare, true)}</TableCell>
              <TableCell className="num">{rupees(m.retailerMargin)}</TableCell>
              <TableCell className="num"><b>{rupees(m.retailerEarnings, true)}</b></TableCell>
              <TableCell>{b.payoutPaid ? <Badge tone="ok">Paid (demo)</Badge> : b.status === 'completed' ? <button className="btn sm" onClick={() => run((d) => { byId(d.bookings, b.id)!.payoutPaid = true; return { ok: true } }, 'Marked as paid (demo, no money moved).')}>Mark paid</button> : <Badge tone="neutral">Accruing</Badge>}</TableCell>
            </TableRow>) })}</TableBody>
        </Table>
      )}
    </>
  )
}

function Photos() {
  const { db } = useStore()
  const list = db.photos.filter((p) => p.assessment.outcome !== 'visible').sort((a, b) => (a.assessment.origin === 'manual' ? 1 : 0) - (b.assessment.origin === 'manual' ? 1 : 0) || b.ts.localeCompare(a.ts))
  return (
    <>
      <PageHead title="Photo review" sub="Photos Gemini could not confirm, or every upload while Gemini is not connected, wait here for a manual check." />
      {!list.length ? <Empty title="Nothing to review">New shelf photos that need a check appear here.</Empty> : (
        <div className="stack">{list.map((p) => { const b = byId(db.bookings, p.bookingId)!; return (
          <section className="panel review-item" key={p.id}>
            <PhotoView photo={p} />
            <div className="stack">
              <div className="row between">
                <p><b>{storeOf(db, b).name}</b> · {productOf(db, b).name} · <span className="mono">{fmtDate(p.date)}</span></p>
                <Badge tone={p.assessment.outcome === 'awaiting' ? 'info' : 'warn'}>{p.assessment.origin === 'manual' ? `Reviewed: ${outcomeLabel[p.assessment.outcome].toLowerCase()}` : outcomeLabel[p.assessment.outcome]}</Badge>
              </div>
              <p>{p.assessment.reason}</p>
              <Link className="link small" to={`/app/admin/bookings/${b.id}`}>Open the booking</Link>
              <AdminPhotoReview photo={p} />
            </div>
          </section>) })}</div>
      )}
    </>
  )
}
