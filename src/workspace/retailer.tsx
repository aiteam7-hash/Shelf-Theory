import { useState } from 'react'
import { Link, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { Boxes, Camera, Inbox, IndianRupee, LayoutPanelTop, Plus, ReceiptText, Sun, Undo2 } from 'lucide-react'
import { useStore } from '../lib/store'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  type Plan,
  bookingMoney,
  bookingPhase,
  byId,
  dayInfos,
  daysLeft,
  matchSuppliers,
  openReturnFor,
  parseAssistant,
  photoFor,
  productOf,
  returnBlocked,
  stockSummary,
  supplierOf,
} from '../lib/logic'
import { addDays, fmtDate, fmtDateTime, rupees, today, uid } from '../lib/format'
import { confirmStock, inviteSupplier, recordDamage, recordSale, requestReturn, respondRequest, saveShelf } from '../lib/actions'
import { Badge, Empty, Flash, Modal, Stepper, bookingLabel, bookingTone, downscale, outcomeLabel, outcomeTone } from '../components/ui'
import { PhotoView, ProductPack } from '../art/art'
import { Planogram } from '../components/Planogram'
import { IdCell, Kpi, PageHead, PhotoDialog, QueryThread, ShelfPhoto, StockLedger, StockBar, Thumb, TrialDetail, WorkspaceShell, productThumb } from './shared'
import { EarningsByTrial, EarningsOverTime } from './LazyCharts'
import { earningsByTrial, earningsOverTime } from './series'
import { Count, Rupees } from './Figure'
import { StoreShelfCard, greeting } from './LiveShelves'
import { VoiceInput, type Heard } from './VoiceInput'
import { AiLine, ConfidenceBar, TypeText } from '../components/AiUi'
import type { Booking, Shelf } from '../lib/types'

export default function RetailerApp() {
  const { db, session } = useStore()
  const store = byId(db.stores, session.storeId)!
  const mine = db.bookings.filter((b) => b.storeId === store.id)
  const req = mine.filter((b) => b.status === 'requested').length
  const missing = mine.filter((b) => b.status === 'active' && dayInfos(db, b).some((d) => d.state === 'due' || (d.state === 'missing' && !d.query))).length
  const rets = db.returns.filter((r) => r.status !== 'completed' && mine.some((b) => b.id === r.bookingId)).length
  return (
    <Routes>
      <Route
        element={
          <WorkspaceShell
            who={store.name}
            sub={`Store · ${store.neighbourhood}`}
            items={[
              { to: '/app/retailer/today', label: 'Today', icon: Sun, count: missing, match: '/app/retailer/trial' },
              { to: '/app/retailer/shelves', label: 'My shelves', icon: LayoutPanelTop },
              { to: '/app/retailer/requests', label: 'Requests', icon: Inbox, count: req },
              { to: '/app/retailer/stock', label: 'Stock and sales', icon: Boxes },
              { to: '/app/retailer/photos', label: 'Photo log', icon: Camera },
              { to: '/app/retailer/returns', label: 'Returns', icon: Undo2, count: rets },
              { to: '/app/retailer/earnings', label: 'Earnings', icon: IndianRupee },
            ]}
          />
        }
      >
        <Route path="today" element={<Today />} />
        <Route path="shelves" element={<MyShelves />} />
        <Route path="requests" element={<Requests />} />
        <Route path="stock" element={<Stock />} />
        <Route path="trial/:id" element={<RTrial />} />
        <Route path="photos" element={<PhotoLog />} />
        <Route path="returns" element={<Returns />} />
        <Route path="earnings" element={<Earnings />} />
        <Route path="*" element={<Navigate to="today" replace />} />
      </Route>
    </Routes>
  )
}

function useMine() {
  const { db, session } = useStore()
  const store = byId(db.stores, session.storeId)!
  const bookings = db.bookings.filter((b) => b.storeId === store.id)
  return { db, store, bookings, active: bookings.filter((b) => b.status === 'active') }
}

function RTrial() {
  const { id } = useParams()
  const { db } = useStore()
  const b = byId(db.bookings, id)
  if (!b) return <Empty title="Trial not found" action={<Link className="btn" to="/app/retailer/today">Back to today</Link>}>It may have been removed when the demo data was reset.</Empty>
  return <TrialDetail booking={b} role="retailer" />
}

function BookingSelect({ list, value, onChange, label = 'Trial' }: { list: Booking[]; value: string; onChange: (id: string) => void; label?: string }) {
  const { db } = useStore()
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {list.map((b) => <option key={b.id} value={b.id}>{productOf(db, b).name} · {supplierOf(db, b).name}</option>)}
      </select>
    </label>
  )
}

/* ---------- assistant ---------- */
const EXAMPLES = [
  'My banana chips trial ends today. I sold 32 packets in total and have 18 left. Start a return.',
  'I sold 5 packets of banana chips today',
  '2 banana chips packets got damaged',
]
function Assistant() {
  const { db, session, run } = useStore()
  const [text, setText] = useState('')
  const [plan, setPlan] = useState<Plan | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [heard, setHeard] = useState<Heard | null>(null)
  const ask = (t = text, pick?: string) => {
    setDone(null)
    setPlan(parseAssistant(db, session.storeId, t, pick))
  }
  const confirm = () => {
    if (!plan || plan.kind !== 'proposal' || plan.blocked || !plan.bookingId) return
    const id = plan.bookingId
    const r = run((d) => {
      // re-validate against the current booking and inventory before writing anything
      const fresh = parseAssistant(d, session.storeId, text, id)
      if (fresh.kind !== 'proposal' || fresh.blocked) return { ok: false, error: fresh.blocked ?? 'The numbers changed. Ask again.' }
      for (const s of fresh.steps ?? []) {
        const res = s.type === 'sale' ? recordSale(d, id, s.qty, s.date, 'assistant') : s.type === 'damage' ? recordDamage(d, id, s.qty, s.reason, today(), 'assistant') : requestReturn(d, { bookingId: id, qty: s.qty, by: 'retailer' })
        if (!res.ok) return res
      }
      return { ok: true }
    })
    if (r.ok) {
      setDone(`Done. ${plan.steps!.map((s) => (s.type === 'sale' ? `${s.qty} sales recorded` : s.type === 'damage' ? `${s.qty} damaged recorded` : `return of ${s.qty} packs started`)).join(', ')}.`)
      setPlan(null)
      setText('')
    }
  }
  const b = plan?.bookingId ? byId(db.bookings, plan.bookingId) : undefined
  const sup = b ? supplierOf(db, b) : undefined
  return (
    <section className="assistant" aria-labelledby="assist-h">
      <div className="panel-h">
        <h2 id="assist-h">Tell us what happened</h2>
        <Badge tone="neutral">Speak or type · checked against your records</Badge>
      </div>
      <VoiceInput
        products={db.bookings.filter((x) => x.storeId === session.storeId && x.status === 'active').map((x) => productOf(db, x).name)}
        onCommand={(h) => {
          setHeard(h)
          setText(h.command)
          ask(h.command)
        }}
      />
      {heard && (
        <p className="voice-heard">
          You said <q>{heard.said}</q>
          {heard.command.toLowerCase() !== heard.said.toLowerCase() && (
            <>
              {' '}→ understood as <q>{heard.command}</q>
            </>
          )}{' '}
          <span className={heard.source === 'gemini' ? 'tag-ai' : 'tag-demo'}>{heard.source === 'gemini' ? 'Gemini' : heard.lang === 'en-IN' ? 'Speech to text' : 'Keyword match (demo)'}</span>
          <ConfidenceBar className="voice-conf" label="Understood" value={heard.confidence} />
        </p>
      )}
      <form onSubmit={(e) => { e.preventDefault(); ask() }}>
        <label className="sr" htmlFor="assist">Describe sales, damage or a return</label>
        <input id="assist" type="text" value={text} onChange={(e) => { setText(e.target.value); setPlan(null); setHeard(null) }} placeholder="e.g. I sold 32 packets in total and have 18 left. Start a return." />
        <button className="btn" type="submit" disabled={!text.trim()}>Check</button>
      </form>
      <div className="examples" aria-label="Examples">
        {EXAMPLES.map((e) => <button key={e} type="button" onClick={() => { setText(e); ask(e) }}>{e}</button>)}
      </div>
      <p className="hint" style={{ marginTop: 8 }}>Nothing changes until you approve. Totals are compared with what is already recorded.</p>
      {done && <div className="callout ok" style={{ marginTop: 14 }} role="status"><b>{done}</b> {sup && <>{sup.name} sees it in their workspace now.</>}</div>}
      {plan && (
        <div className="proposal" role="region" aria-label="Proposed changes">
          {plan.kind === 'error' && <TypeText className="err" text={plan.message} />}
          {plan.kind === 'ask' && (
            <div className="stack">
              <TypeText className="strong" text={plan.message} />
              <div className="row">{plan.options!.map((o) => <button key={o.bookingId} className="btn quiet" onClick={() => ask(text, o.bookingId)}>{o.label}</button>)}</div>
            </div>
          )}
          {plan.kind === 'proposal' && b && (
            <div className="stack">
              <p><b>{productOf(db, b).name}</b> · {sup!.name} · ends <span className="mono">{fmtDate(b.endDate)}</span></p>
              <Table>
                <TableHeader><TableRow><TableHead>Check</TableHead><TableHead className="num">Recorded</TableHead><TableHead className="num">You said</TableHead><TableHead /></TableRow></TableHeader>
                <TableBody>{plan.checks!.map((c) => <TableRow key={c.label}><TableCell>{c.label}</TableCell><TableCell className="num">{c.recorded}</TableCell><TableCell className="num">{c.stated}</TableCell><TableCell>{c.stated === '—' ? '' : c.ok ? <Badge tone="ok">Matches</Badge> : <Badge tone="bad">Differs</Badge>}</TableCell></TableRow>)}</TableBody>
              </Table>
              {plan.steps!.length > 0 && (
                <div>
                  <h3 className="sub-h">What will be recorded</h3>
                  <ol className="plain-ol">
                    {plan.steps!.map((s, i) => <li key={i}>{s.type === 'sale' ? `Record ${s.qty} more sales for today` : s.type === 'damage' ? `Record ${s.qty} damaged packs` : `Start a return of ${s.qty} packs to ${sup!.name}`}</li>)}
                  </ol>
                </div>
              )}
              {plan.blocked && <p className="err" role="alert">{plan.blocked}</p>}
              <div className="row">
                <button className="btn accent" disabled={!!plan.blocked || !plan.steps!.length} onClick={confirm}>Approve</button>
                <button className="btn quiet" onClick={() => { setPlan(null); document.getElementById('assist')?.focus() }}>Edit</button>
                <button className="btn ghost" onClick={() => { setPlan(null); setHeard(null) }}>Cancel</button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

/* ---------- today ---------- */
function Today() {
  const { db, store, bookings, active } = useMine()
  const { run } = useStore()
  const nav = useNavigate()
  const [dlg, setDlg] = useState<'photo' | 'sale' | 'return' | null>(null)
  const [pickId, setPickId] = useState('')
  const t = today()
  const needPhoto = active.filter((b) => !photoFor(db, b.id, t) && t >= b.startDate && t <= b.endDate)
  const missedDays = active.flatMap((b) => dayInfos(db, b).filter((d) => d.state === 'missing').map((d) => ({ b, d })))
  const awaiting = bookings.filter((b) => b.status === 'confirmed')
  const ending = active.filter((b) => daysLeft(b) <= 3).sort((a, b) => a.endDate.localeCompare(b.endDate))
  const queries = db.queries.filter((q) => q.status === 'open' && bookings.some((b) => b.id === q.bookingId))
  const reqs = bookings.filter((b) => b.status === 'requested')
  const next = [...active].sort((a, b) => a.endDate.localeCompare(b.endDate))[0]
  const photoBooking = byId(db.bookings, pickId) ?? active[0]
  const shelves = db.shelves.filter((s) => s.storeId === store.id)
  return (
    <>
      <PageHead
        title={`${greeting()}, ${store.owner.split(' ')[0]}`}
        sub={<><span className="mono">{fmtDate(t, true)}</span><span>{active.length} active {active.length === 1 ? 'trial' : 'trials'}</span>{next && <span>{productOf(db, next).name} {daysLeft(next) <= 0 ? 'ends today' : `ends in ${daysLeft(next)} days`}</span>}</>}
        actions={
          <>
            <button type="button" className={needPhoto.length ? 'btn accent' : 'btn quiet'} onClick={() => (needPhoto.length === 1 ? (setPickId(needPhoto[0].id), setDlg('photo')) : active.length ? (setPickId((needPhoto[0] ?? active[0]).id), setDlg('photo')) : run(() => ({ ok: false, error: 'No active trial to photograph.' })))}>
              <Camera size={16} aria-hidden /> Take shelf photo
            </button>
            <button type="button" className="btn quiet" onClick={() => (active.length ? (setPickId(active[0].id), setDlg('sale')) : run(() => ({ ok: false, error: 'No active trial to record sales for.' })))}>
              <ReceiptText size={16} aria-hidden /> Record sales
            </button>
            <button type="button" className="btn quiet" onClick={() => (active.length ? (setPickId(active[0].id), setDlg('return')) : run(() => ({ ok: false, error: 'No active trial to return.' })))}>
              <Undo2 size={16} aria-hidden /> Start a return
            </button>
          </>
        }
      />

      <div className="grid2 today-grid">
        <section className="panel flush" aria-labelledby="ph-h">
          <div className="panel-h pad"><h2 id="ph-h">Today’s shelf photos</h2>{needPhoto.length > 0 ? <Badge tone="info">{needPhoto.length} due by 8 pm</Badge> : <Badge tone="ok">Done</Badge>}</div>
          {needPhoto.length || missedDays.length ? (
            <ul className="rows flat">
              {needPhoto.map((b) => (
                <li className="row-item" key={b.id}>
                  <IdCell k={productThumb(productOf(db, b))} title={productOf(db, b).name} sub={`${supplierOf(db, b).name} · no photo for today yet`} />
                  <button className="btn sm accent" onClick={() => { setPickId(b.id); setDlg('photo') }}>Take photo</button>
                </li>
              ))}
              {missedDays.map(({ b, d }) => (
                <li className="row-item" key={b.id + d.date}>
                  <IdCell k={productThumb(productOf(db, b))} title={<>{productOf(db, b).name} <span className="mono muted">· {fmtDate(d.date)}</span></>} sub="Evidence missing for this day" />
                  <Link className="btn sm quiet" to={`/app/retailer/trial/${b.id}`}>Open</Link>
                </li>
              ))}
            </ul>
          ) : <p className="muted pad">All of today’s photos are in.</p>}
        </section>
        <section className="panel flush" aria-labelledby="end-h">
          <div className="panel-h pad"><h2 id="end-h">Trials about to end</h2></div>
          {ending.length ? (
            <ul className="rows flat">
              {ending.map((b) => {
                const s = stockSummary(db, b.id)
                return (
                  <li className="row-item" key={b.id}>
                    <IdCell k={productThumb(productOf(db, b))} title={<>{productOf(db, b).name} <span className="mono muted">· ends {fmtDate(b.endDate)}</span></>} sub={<span className="mono">{s.sold} sold · {s.remaining} left</span>} />
                    <Link className="btn sm quiet" to={`/app/retailer/trial/${b.id}`}>Open</Link>
                  </li>
                )
              })}
            </ul>
          ) : <p className="muted pad">No trials end in the next three days.</p>}
        </section>
      </div>

      {(queries.length > 0 || awaiting.length > 0 || reqs.length > 0) && (
        <div className="grid2 section">
          {queries.length > 0 && (
            <section className="panel flush" aria-labelledby="q-h">
              <div className="panel-h pad"><h2 id="q-h">Queries waiting for your reply</h2><Badge tone="bad">{queries.length}</Badge></div>
              <ul className="rows flat">
                {queries.map((q) => {
                  const b = byId(db.bookings, q.bookingId)!
                  return (
                    <li className="row-item" key={q.id}>
                      <IdCell k={productThumb(productOf(db, b))} title={<>{productOf(db, b).name} <span className="mono muted">· {fmtDate(q.date)}</span></>} sub={<span className="clamp">{q.messages.at(-1)?.text}</span>} />
                      <Link className="btn sm" to={`/app/retailer/trial/${b.id}`}>Reply</Link>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}
          {awaiting.length > 0 && (
            <section className="panel flush" aria-labelledby="del-h">
              <div className="panel-h pad"><h2 id="del-h">Confirm deliveries</h2></div>
              <ul className="rows flat">{awaiting.map((b) => <ConfirmStockRow key={b.id} b={b} />)}</ul>
            </section>
          )}
          {reqs.length > 0 && (
            <section className="panel flush" aria-labelledby="rq-h">
              <div className="panel-h pad"><h2 id="rq-h">Brand requests</h2><Badge tone="warn">{reqs.length}</Badge></div>
              <p className="pad muted">{reqs.length} {reqs.length === 1 ? 'brand wants' : 'brands want'} a shelf in your store. <Link to="/app/retailer/requests" className="link">Review requests</Link></p>
            </section>
          )}
        </div>
      )}

      <div className="section"><Assistant /></div>

      <section className="section" aria-labelledby="sh-h">
        <div className="section-h"><h2 id="sh-h">Your shelves</h2><Link to="/app/retailer/shelves" className="link">Manage shelves</Link></div>
        {shelves.length ? (
          <div className="wgrid">{shelves.map((s) => <StoreShelfCard key={s.id} shelf={s} />)}</div>
        ) : (
          <Empty title="List your first shelf" action={<Link className="btn accent" to="/app/retailer/shelves">List a shelf</Link>}>Measure a section, set a fee and dates, and brands can start requesting it.</Empty>
        )}
      </section>

      {dlg === 'photo' && photoBooking && <PhotoDialog booking={photoBooking} date={t} onClose={() => setDlg(null)} />}
      {dlg === 'sale' && <SaleDialog list={active} start={pickId} onClose={() => setDlg(null)} />}
      {dlg === 'return' && <ReturnDialog list={active} start={pickId} onClose={() => setDlg(null)} onDone={() => nav('/app/retailer/returns')} />}
    </>
  )
}

function ConfirmStockRow({ b }: { b: Booking }) {
  const { db, run } = useStore()
  const [qty, setQty] = useState(b.qty)
  return (
    <li className="row-item">
      <IdCell k={productThumb(productOf(db, b))} title={productOf(db, b).name} sub={<>{supplierOf(db, b).name} · expected <span className="mono">{b.qty}</span> packs · starts <span className="mono">{fmtDate(b.startDate)}</span></>} />
      <span className="row"><Stepper label="packs received" value={qty} min={1} max={b.qty} onChange={setQty} /><button className="btn sm accent" onClick={() => run((d) => confirmStock(d, b.id, qty), `${qty} packs confirmed. The trial is active.`)}>Confirm received</button></span>
    </li>
  )
}

function SaleDialog({ list, start, onClose }: { list: Booking[]; start: string; onClose: () => void }) {
  const { db, run } = useStore()
  const [id, setId] = useState(start || list[0].id)
  const [qty, setQty] = useState(1)
  const [date, setDate] = useState(today())
  const b = byId(db.bookings, id)!
  const s = stockSummary(db, id)
  return (
    <Modal title="Record sales" onClose={onClose}>
      <div className="stack">
        <BookingSelect list={list} value={id} onChange={setId} />
        <label className="field"><span>Date</span><input type="date" value={date} min={b.startDate} max={today()} onChange={(e) => setDate(e.target.value)} /></label>
        <div className="field"><span>Packs sold</span><Stepper label="packs sold" value={qty} min={1} max={Math.max(1, s.sellable)} onChange={setQty} /></div>
        <p className="hint"><span className="mono">{s.sellable}</span> packs available to sell{s.held ? ` (${s.held} held for a return)` : ''}. Earlier entries are kept; this adds a new dated line.</p>
        <button className="btn accent" disabled={s.sellable < 1} onClick={() => { const r = run((d) => recordSale(d, id, qty, date), `${qty} sales recorded.`); if (r.ok) onClose() }}>Save sales</button>
      </div>
    </Modal>
  )
}

function ReturnDialog({ list, start, onClose, onDone }: { list: Booking[]; start: string; onClose: () => void; onDone?: () => void }) {
  const { db, run } = useStore()
  const [id, setId] = useState(start || list[0].id)
  const s = stockSummary(db, id)
  const [qty, setQty] = useState(s.sellable)
  const [mode, setMode] = useState<'return' | 'settle'>('return')
  const p = productOf(db, byId(db.bookings, id)!)
  const blocked = returnBlocked(db, byId(db.bookings, id)!)
  return (
    <Modal title="Start a return" onClose={onClose}>
      <div className="stack">
        <BookingSelect list={list} value={id} onChange={(v) => { setId(v); setQty(stockSummary(db, v).sellable) }} />
        <div className="field"><span>Packs to return</span><Stepper label="packs to return" value={Math.min(qty, Math.max(1, s.sellable))} min={1} max={Math.max(1, s.sellable)} onChange={setQty} /></div>
        <fieldset className="radios">
          <legend>What happens to the packs</legend>
          <label><input type="radio" name="ret-mode" checked={mode === 'return'} onChange={() => setMode('return')} /> The brand collects them</label>
          <label><input type="radio" name="ret-mode" checked={mode === 'settle'} onChange={() => setMode('settle')} /> I keep them and pay <span className="mono">{rupees(p.proceedsPaise)}</span> a pack (<span className="mono">{rupees(Math.min(qty, s.sellable) * p.proceedsPaise)}</span>)</label>
        </fieldset>
        {blocked ? <p className="callout warn" role="note">{blocked}</p> : <p className="hint">These packs are held and can no longer be sold. The brand checks the day-by-day photo report, then accepts or disputes the return.</p>}
        <button className="btn accent" disabled={s.sellable < 1 || Boolean(blocked)} onClick={() => { const r = run((d) => requestReturn(d, { bookingId: id, qty: Math.min(qty, s.sellable), mode, by: 'retailer' }), 'Return started. The brand can see it.'); if (r.ok) { onClose(); onDone?.() } }}>Start return</button>
      </div>
    </Modal>
  )
}

/* ---------- shelves ---------- */
function MyShelves() {
  const { db, store } = useMine()
  const [edit, setEdit] = useState<Shelf | null>(null)
  const { run } = useStore()
  const shelves = db.shelves.filter((s) => s.storeId === store.id)
  const blank = (): Shelf => ({ id: uid('sh'), storeId: store.id, title: '', location: '', widthCm: 60, heightCm: 38, depthCm: 28, category: store.interests[0] ?? 'Snacks', wanted: '', feePaise: 500000, durationDays: 14, availableFrom: addDays(today(), 1), availableUntil: addDays(today(), 45), returnTerms: 'Unsold packs returned or settled at supplier price within 7 days.', status: 'open' })
  return (
    <>
      <PageHead title="My shelves" sub="Space you list for trials, measured in centimetres." actions={<button className="btn accent" onClick={() => setEdit(blank())}><Plus size={16} aria-hidden /> List a shelf</button>} />
      {!shelves.length ? <Empty title="No shelves listed" action={<button className="btn accent" onClick={() => setEdit(blank())}>List a shelf</button>}>Measure a section, set a fee and dates, and brands can start requesting it.</Empty> : (
        <div className="stack">
          {shelves.map((s) => {
            const matches = s.status === 'open' ? matchSuppliers(db, s) : []
            return (
              <section className="panel shelf-panel" key={s.id}>
                <ShelfPhoto shelf={s} ratio="4 / 3" sizes="(max-width: 960px) 100vw, 280px" />
                <div className="stack">
                  <div className="panel-h">
                    <div>
                      <h2>{s.title || s.location}</h2>
                      <p className="hint">{s.location}</p>
                    </div>
                    <span className="row" style={{ gap: 8 }}>
                      <Badge tone={s.status === 'open' ? 'ok' : s.status === 'booked' ? 'info' : 'neutral'}>{s.status === 'open' ? 'Open for requests' : s.status === 'booked' ? 'Booked' : 'Paused'}</Badge>
                      <button className="btn sm quiet" onClick={() => setEdit({ ...s })}>Edit</button>
                      <Link className="btn sm quiet" to={`/shelves/${s.id}`}>Public page</Link>
                    </span>
                  </div>
                  <dl className="facts compact">
                    <div><dt>Width</dt><dd className="mono">{s.widthCm} cm</dd></div>
                    <div><dt>Fee</dt><dd className="mono">{rupees(s.feePaise)}</dd></div>
                    <div><dt>Length</dt><dd className="mono">{s.durationDays} days</dd></div>
                    <div><dt>Available</dt><dd className="mono">{fmtDate(s.availableFrom)} – {fmtDate(s.availableUntil)}</dd></div>
                    <div><dt>Category</dt><dd>{s.category}</dd></div>
                  </dl>
                  {s.wanted && <p>{s.wanted}</p>}
                  {s.status === 'open' && (
                    <div className="stack">
                      <h3 className="sub-h">Suggested brands <span className="muted">· matched on category, fit, stock, fee and area</span></h3>
                      {matches.length ? (
                        <ul className="rows">
                          {matches.map((m) => {
                            const sup = byId(db.suppliers, m.supplierId)!
                            const p = byId(db.products, m.productId)!
                            const invited = db.invites.some((i) => i.shelfId === s.id && i.supplierId === sup.id)
                            return (
                              <li className="row-item" key={m.supplierId}>
                                <IdCell k={productThumb(p)} title={<>{sup.name} · {p.name} <Badge tone="info">{m.score}% match</Badge></>} sub={<><AiLine kind="match" facts={`Brand ${sup.name}, product ${p.name}, shelf ${s.title || s.location} at ${s.widthCm} cm. Reasons: ${m.reasons.join('; ')}.`} fallback={m.reasons.join(' · ')} /><ConfidenceBar label="Match" value={m.score / 100} /></>} />
                                <span className="row" style={{ gap: 8 }}><Link className="btn sm quiet" to={`/suppliers/${sup.id}`}>Storefront</Link>{invited ? <Badge tone="info">Invited</Badge> : <InviteBtn shelfId={s.id} supplierId={sup.id} />}</span>
                              </li>
                            )
                          })}
                        </ul>
                      ) : <p className="muted">No brand matches this shelf yet. Widen the category or the dates to see more.</p>}
                    </div>
                  )}
                </div>
              </section>
            )
          })}
        </div>
      )}
      {edit && <ShelfDialog shelf={edit} isNew={!shelves.some((s) => s.id === edit.id)} onClose={() => setEdit(null)} run={run} />}
    </>
  )
}
function InviteBtn({ shelfId, supplierId }: { shelfId: string; supplierId: string }) {
  const { run, db } = useStore()
  const sup = byId(db.suppliers, supplierId)!
  return <button className="btn sm" onClick={() => run((d) => inviteSupplier(d, shelfId, supplierId), `${sup.name} invited to apply.`)}>Invite to apply</button>
}
function ShelfDialog({ shelf, isNew, onClose, run }: { shelf: Shelf; isNew: boolean; onClose: () => void; run: ReturnType<typeof useStore>['run'] }) {
  const [v, setV] = useState(shelf)
  const [err, setErr] = useState('')
  const set = <K extends keyof Shelf>(k: K, x: Shelf[K]) => setV((s) => ({ ...s, [k]: x }))
  return (
    <Modal title={isNew ? 'List a shelf' : 'Edit shelf'} onClose={onClose}>
      <div className="stack">
        <div className="grid2">
          <label className="field"><span>Shelf title</span><input type="text" value={v.title} onChange={(e) => set('title', e.target.value)} data-autofocus placeholder="Snack aisle, eye level" /></label>
          <label className="field"><span>Shelf location (shown publicly)</span><input type="text" value={v.location} onChange={(e) => set('location', e.target.value)} placeholder="Counter shelf beside billing, 45 cm wide" /></label>
          <label className="field"><span>Category you want</span><input type="text" value={v.category} onChange={(e) => set('category', e.target.value)} /></label>
          <label className="field"><span>Width (cm)</span><input type="number" min="20" max="200" value={v.widthCm} onChange={(e) => set('widthCm', Number(e.target.value))} /></label>
          <label className="field"><span>Trial fee (₹)</span><input type="number" min="100" value={v.feePaise / 100} onChange={(e) => set('feePaise', Math.round(Number(e.target.value) * 100))} /></label>
          <label className="field"><span>Duration (days)</span><input type="number" min="3" max="60" value={v.durationDays} onChange={(e) => set('durationDays', Number(e.target.value))} /></label>
          <label className="field"><span>Available from</span><input type="date" value={v.availableFrom} onChange={(e) => set('availableFrom', e.target.value)} /></label>
          <label className="field"><span>Available until</span><input type="date" value={v.availableUntil} onChange={(e) => set('availableUntil', e.target.value)} /></label>
        </div>
        <Planogram widthCm={Math.max(20, v.widthCm || 20)} facings={0} />
        <label className="field"><span>What kind of product do you want?</span><textarea value={v.wanted} onChange={(e) => set('wanted', e.target.value)} /></label>
        <label className="field"><span>Return terms</span><input type="text" value={v.returnTerms} onChange={(e) => set('returnTerms', e.target.value)} /></label>
        <label className="field"><span>Shelf photo (optional)</span><input type="file" accept="image/*" onChange={async (e) => { const f = e.target.files?.[0]; if (f) set('photo', (await downscale(f, 900)).url) }} /></label>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn accent" onClick={() => { const r = run((d) => saveShelf(d, v), 'Shelf saved.'); if (r.ok) onClose(); else setErr(r.error ?? '') }}>Save shelf</button>
      </div>
    </Modal>
  )
}

/* ---------- requests ---------- */
function Requests() {
  const { db, store, bookings } = useMine()
  const { run } = useStore()
  const reqs = bookings.filter((b) => b.status === 'requested')
  const approved = bookings.filter((b) => b.status === 'approved')
  const invites = db.invites.filter((i) => db.shelves.find((s) => s.id === i.shelfId)?.storeId === store.id)
  return (
    <>
      <PageHead title="Requests" sub="Brands that want a shelf in your store, and what they sell." />
      {!reqs.length ? <Empty title="No requests waiting" action={<Link className="btn quiet" to="/app/retailer/shelves">Invite brands from My shelves</Link>}>When a brand requests one of your shelves it appears here for you to approve or decline.</Empty> : (
        <div className="stack">
          {reqs.map((b) => {
            const p = productOf(db, b)
            const sup = supplierOf(db, b)
            const shelf = byId(db.shelves, b.shelfId)!
            return (
              <section className="panel request" key={b.id}>
                <ProductPack product={p} className="request-pack" />
                <div className="stack">
                  <div>
                    <h2>{sup.name} · {p.name}</h2>
                    <p className="muted">{p.packSize} · MRP <span className="mono">{rupees(p.mrpPaise)}</span> · you keep <span className="mono">{rupees(p.mrpPaise - p.proceedsPaise)}</span> per pack sold</p>
                  </div>
                  <dl className="facts compact">
                    <div><dt>Shelf</dt><dd>{shelf.title || shelf.location}</dd></div>
                    <div><dt>Dates</dt><dd className="mono">{fmtDate(b.startDate)} – {fmtDate(b.endDate)}</dd></div>
                    <div><dt>Fee</dt><dd className="mono">{rupees(b.feePaise)}</dd></div>
                    <div><dt>Packs across</dt><dd className="mono">{b.facings}</dd></div>
                    <div><dt>Packs delivered</dt><dd className="mono">{b.qty}</dd></div>
                  </dl>
                  <Planogram widthCm={shelf.widthCm} product={p} facings={b.facings} />
                  {b.note && <p className="callout">“{b.note}”</p>}
                  <div className="row">
                    <button className="btn accent" onClick={() => run((d) => respondRequest(d, b.id, true), 'Approved. The brand can now check out.')}>Approve request</button>
                    <button className="btn quiet" onClick={() => run((d) => respondRequest(d, b.id, false), 'Request declined.')}>Decline</button>
                    <Link to={`/suppliers/${sup.id}`} className="link small">Brand storefront</Link>
                  </div>
                </div>
              </section>
            )
          })}
        </div>
      )}
      {approved.length > 0 && (
        <section className="section"><h2>Approved, waiting for payment</h2>
          <ul className="rows">{approved.map((b) => <li className="row-item" key={b.id}><IdCell k={productThumb(productOf(db, b))} title={productOf(db, b).name} sub={supplierOf(db, b).name} /><Badge tone="info">Awaiting brand checkout</Badge></li>)}</ul>
        </section>
      )}
      {invites.length > 0 && (
        <section className="section"><h2>Invitations sent</h2>
          <ul className="rows">{invites.map((i) => <li className="row-item" key={i.id}><span>{byId(db.suppliers, i.supplierId)!.name} · {byId(db.shelves, i.shelfId)!.location}</span><span className="hint mono">{fmtDateTime(i.ts)}</span></li>)}</ul>
        </section>
      )}
    </>
  )
}

/* ---------- stock ---------- */
function Stock() {
  const { db, bookings, active } = useMine()
  const { run } = useStore()
  const [id, setId] = useState(active[0]?.id ?? '')
  const [qty, setQty] = useState(1)
  const [dmg, setDmg] = useState(1)
  const [reason, setReason] = useState('')
  const [last, setLast] = useState<string>('')
  const awaiting = bookings.filter((b) => b.status === 'confirmed')
  const b = byId(db.bookings, id) ?? active[0]
  const s = b ? stockSummary(db, b.id) : null
  return (
    <>
      <PageHead title="Stock and sales" sub="Packs delivered, sold, damaged and left, with a dated history." />
      {awaiting.length > 0 && (
        <section className="panel flush" style={{ marginBottom: 24 }} aria-labelledby="aw-h">
          <div className="panel-h pad"><h2 id="aw-h">Confirm deliveries</h2></div>
          <ul className="rows flat">{awaiting.map((x) => <ConfirmStockRow key={x.id} b={x} />)}</ul>
        </section>
      )}
      {!active.length || !b || !s ? <Empty title="No active trials">Stock appears here once you confirm a brand’s delivery.</Empty> : (
        <>
          <div className="toolbar"><BookingSelect list={active} value={b.id} onChange={setId} /></div>
          <div className="kpis kpis-5">
            {([['Delivered', s.delivered], ['Sold', s.sold], ['Damaged', s.damaged], ['Returned', s.returned + s.settled], ['Remaining', s.remaining]] as [string, number][]).map(([l, v]) => <div className="kpi" key={l}><small>{l}</small><strong className="num"><Flash value={v}><Count n={v} /></Flash></strong></div>)}
          </div>
          {s.held > 0 && <p className="callout" style={{ marginTop: 12 }}><span className="mono">{s.held}</span> packs are held for a return and cannot be sold.</p>}
          <div className="grid2 section">
            <section className="panel stack" aria-labelledby="rs-h">
              <h2 id="rs-h">Record sales</h2>
              <div className="field"><span>Packs sold today</span><Stepper label="packs sold" value={qty} min={1} max={Math.max(1, s.sellable)} onChange={setQty} /></div>
              <div><button className="btn accent" disabled={s.sellable < 1} onClick={() => { const r = run((d) => recordSale(d, b.id, qty), `${qty} sales recorded.`); if (r.ok) setLast('sale') }}>Save sales</button></div>
            </section>
            <section className="panel stack" aria-labelledby="rd-h">
              <h2 id="rd-h">Record damaged stock</h2>
              <div className="field"><span>Damaged packs</span><Stepper label="damaged packs" value={dmg} min={1} max={Math.max(1, s.sellable)} onChange={setDmg} /></div>
              <label className="field"><span>What happened? (required)</span><input type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. pouch split, water damage" /></label>
              <div><button className="btn" disabled={s.sellable < 1} onClick={() => { const r = run((d) => recordDamage(d, b.id, dmg, reason), `${dmg} damaged recorded.`); if (r.ok) setReason('') }}>Save damaged</button></div>
            </section>
          </div>
          <section className="section"><div className="section-h"><h2>History</h2><Link className="link" to={`/app/retailer/trial/${b.id}`}>Open the trial</Link></div><StockLedger bookingId={b.id} highlight={last && db.stock.filter((x) => x.bookingId === b.id).sort((a, c) => c.ts.localeCompare(a.ts))[0]?.id} /></section>
        </>
      )}
    </>
  )
}

/* ---------- photo log ---------- */
function PhotoLog() {
  const { db, bookings, active } = useMine()
  const [dlg, setDlg] = useState<Booking | null>(null)
  const photos = db.photos.filter((p) => bookings.some((b) => b.id === p.bookingId)).sort((a, b) => b.date.localeCompare(a.date) || b.ts.localeCompare(a.ts))
  return (
    <>
      <PageHead title="Photo log" sub="One photo a day per trial, saved against the booking, product and date." actions={active.map((b) => <button key={b.id} className="btn sm accent" onClick={() => setDlg(b)}><Camera size={16} aria-hidden /> Photo · {productOf(db, b).name}</button>)} />
      {!photos.length ? <Empty title="No photos yet">Take today’s shelf photo from Today or from an active trial.</Empty> : (
        <div className="photo-grid">
          {photos.slice(0, 40).map((p) => {
            const b = byId(db.bookings, p.bookingId)!
            return (
              <Link className="photo-card" key={p.id} to={`/app/retailer/trial/${b.id}`}>
                <PhotoView photo={p} />
                <div className="cap">
                  <div className="row between"><b className="mono">{fmtDate(p.date)}</b><Badge tone={outcomeTone(p.assessment.outcome)}>{outcomeLabel[p.assessment.outcome]}</Badge></div>
                  <span className="small">{productOf(db, b).name}</span>
                  <span className="hint clamp">{p.assessment.reason}</span>
                </div>
              </Link>
            )
          })}
        </div>
      )}
      {dlg && <PhotoDialog booking={dlg} date={today()} onClose={() => setDlg(null)} />}
    </>
  )
}

/* ---------- returns ---------- */
function Returns() {
  const { db, bookings, active } = useMine()
  const [dlg, setDlg] = useState(false)
  const rets = db.returns.filter((r) => bookings.some((b) => b.id === r.bookingId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return (
    <>
      <PageHead title="Returns" sub="Unsold packs going back to the brand or settled at the brand’s price." actions={<button className="btn accent" disabled={!active.length} onClick={() => setDlg(true)}><Undo2 size={16} aria-hidden /> Start a return</button>} />
      {!rets.length ? <Empty title="No returns">When a trial ends, start a return for the packs left on the shelf.</Empty> : (
        <Table>
          <TableHeader><TableRow><TableHead>Trial</TableHead><TableHead className="num">Packs</TableHead><TableHead>Type</TableHead><TableHead>Status</TableHead><TableHead>Started</TableHead></TableRow></TableHeader>
          <TableBody>{rets.map((r) => { const b = byId(db.bookings, r.bookingId)!; return (
            <TableRow key={r.id}>
              <TableCell><IdCell k={productThumb(productOf(db, b))} title={productOf(db, b).name} sub={supplierOf(db, b).name} to={`/app/retailer/trial/${b.id}`} /></TableCell>
              <TableCell className="num">{r.status === 'completed' ? r.confirmedQty : r.qty}</TableCell>
              <TableCell>{r.mode === 'settle' ? <>Settled at <span className="mono">{rupees(productOf(db, b).proceedsPaise)}</span></> : 'Physical return'}</TableCell>
              <TableCell><Badge tone={r.status === 'completed' ? 'ok' : r.status === 'acknowledged' ? 'info' : 'warn'}>{r.status === 'requested' ? 'Waiting for brand' : r.status === 'acknowledged' ? 'Accepted' : r.status === 'disputed' ? 'Disputed by brand' : 'Completed'}</Badge></TableCell>
              <TableCell className="mono nowrap">{fmtDate(r.createdAt)}</TableCell>
            </TableRow>) })}</TableBody>
        </Table>
      )}
      {dlg && <ReturnDialog list={active} start="" onClose={() => setDlg(false)} />}
    </>
  )
}

/* ---------- earnings ---------- */
function Earnings() {
  const { db, bookings } = useMine()
  const paid = bookings.filter((b) => b.paymentId)
  const rows = paid.map((b) => ({ b, m: bookingMoney(db, b) }))
  const tot = rows.reduce((a, r) => ({ fee: a.fee + r.m.retailerFeeShare, margin: a.margin + r.m.retailerMargin, all: a.all + r.m.retailerEarnings }), { fee: 0, margin: 0, all: 0 })
  const byTrial = earningsByTrial(db, bookings)
  const overTime = earningsOverTime(db, bookings)
  return (
    <>
      <PageHead title="Earnings" sub="Shelf fees plus your margin on packs sold." />
      <div className="kpis" style={{ marginBottom: 24 }}>
        <Kpi label="Total earned" value={<Rupees paise={tot.all} />} />
        <Kpi label="From shelf fees" value={<Rupees paise={tot.fee} />} note="after platform commission" />
        <Kpi label="From sales margin" value={<Rupees paise={tot.margin} />} note="MRP − brand proceeds" />
      </div>
      {rows.length > 0 && (
        <div className="grid2" style={{ marginBottom: 24 }}>
          <section className="panel chart-panel" aria-labelledby="eot-h">
            <div className="panel-h">
              <div>
                <h2 id="eot-h">Earned over time</h2>
                <p className="hint">Fee share on the day the brand paid, margin on the day each pack sold.</p>
              </div>
            </div>
            <EarningsOverTime rows={overTime} label={`Earnings to date, from ${fmtDate(overTime[0].date)} to ${fmtDate(overTime[overTime.length - 1].date)}: ${rupees(tot.all)}`} />
          </section>
          <section className="panel chart-panel" aria-labelledby="ebt-h">
            <div className="panel-h">
              <div>
                <h2 id="ebt-h">Earnings by trial</h2>
                <p className="hint">Shelf fee share and sales margin for each paid trial.</p>
              </div>
            </div>
            <EarningsByTrial rows={byTrial} label={`Earnings by trial: ${byTrial.map((r) => `${r.label} ${rupees(r.total)}`).join(', ')}`} />
          </section>
        </div>
      )}
      {!rows.length ? <Empty title="No earnings yet" action={<Link className="btn quiet" to="/app/retailer/requests">Review requests</Link>}>Earnings start once a brand pays for a booking you approved.</Empty> : (
        <Table>
          <TableHeader><TableRow><TableHead>Trial</TableHead><TableHead className="num">Fee received</TableHead><TableHead className="num">Commission</TableHead><TableHead className="num">Sales margin</TableHead><TableHead className="num">Total</TableHead><TableHead>Payout</TableHead></TableRow></TableHeader>
          <TableBody>{rows.map(({ b, m }) => (
            <TableRow key={b.id}>
              <TableCell><IdCell k={productThumb(productOf(db, b))} title={productOf(db, b).name} sub={`${supplierOf(db, b).name} · ${bookingLabel[b.status]}`} to={`/app/retailer/trial/${b.id}`} /></TableCell>
              <TableCell className="num">{rupees(m.retailerFeeShare, true)}</TableCell>
              <TableCell className="num">−{rupees(m.commission, true)}</TableCell>
              <TableCell className="num">{rupees(m.retailerMargin)}</TableCell>
              <TableCell className="num"><b>{rupees(m.retailerEarnings, true)}</b></TableCell>
              <TableCell>{b.payoutPaid ? <Badge tone="ok">Paid</Badge> : b.status === 'completed' ? <Badge tone="info">Ready to pay</Badge> : <Badge tone="neutral">Accruing</Badge>}</TableCell>
            </TableRow>))}</TableBody>
        </Table>
      )}
      <p className="hint" style={{ marginTop: 8 }}>Credits for missed photo days reduce the fee. Platform commission is <span className="mono">10%</span> of the net fee.</p>
    </>
  )
}

export { QueryThread, StockBar, Thumb, bookingTone, openReturnFor, bookingPhase }
