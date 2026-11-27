// Money is always integer paise. Dates are ISO yyyy-mm-dd in local time.
const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })
const inr2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function rupees(paise: number, exact = false): string {
  const neg = paise < 0
  const v = Math.abs(paise) / 100
  const s = exact || paise % 100 !== 0 ? inr2.format(v) : inr.format(v)
  return `${neg ? '−' : ''}₹${s}`
}
export const num = (n: number) => inr.format(n)
export const pct = (n: number, d = 0) => `${(n * 100).toFixed(d)}%`

export function iso(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
export const today = () => iso(new Date())
export function parse(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d, 12)
}
export function addDays(s: string, n: number): string {
  const d = parse(s)
  d.setDate(d.getDate() + n)
  return iso(d)
}
export function diffDays(a: string, b: string): number {
  return Math.round((parse(a).getTime() - parse(b).getTime()) / 86400000)
}
export function dateRange(from: string, to: string): string[] {
  const out: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d)
  return out
}
export function fmtDate(s: string, withYear = false): string {
  return parse(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) })
}
export function fmtDay(s: string): string {
  return parse(s).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
}
export function fmtDateTime(ts: string): string {
  const d = new Date(ts)
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })
}
export function relDay(s: string, t = today()): string {
  const n = diffDays(s, t)
  if (n === 0) return 'today'
  if (n === 1) return 'tomorrow'
  if (n === -1) return 'yesterday'
  return n > 0 ? `in ${n} days` : `${-n} days ago`
}
export function nowIso(): string {
  return new Date().toISOString()
}
let ctr = 0
export function uid(prefix: string): string {
  ctr += 1
  return `${prefix}_${Date.now().toString(36)}${ctr.toString(36)}${Math.random().toString(36).slice(2, 5)}`
}
export function hashStr(s: string): string {
  let h = 2166136261
  const step = Math.max(1, Math.floor(s.length / 4000))
  for (let i = 0; i < s.length; i += step) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(16) + s.length.toString(16)
}
