// Recharts lives only in this module; pages load it through LazyCharts so it stays out of every other bundle.
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, LabelList, Line, XAxis, YAxis } from 'recharts'
import { useReducedMotion } from 'motion/react'
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { fmtDate, fmtDay, rupees } from '../lib/format'
import type { DayRow } from './series'

const PALETTE = ['var(--color-chart-1)', 'var(--color-chart-2)', 'var(--color-chart-3)', 'var(--color-chart-4)', 'var(--color-chart-5)']
const compactInr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 })
const axisRupees = (paise: number) => compactInr.format(paise / 100)
const money = (paise: number) => rupees(Math.round(paise))
const tick = { fontSize: 11, fontFamily: 'var(--mono)' }

function Frame({ label, height, children }: { label: string; height: number; children: React.ReactNode }) {
  return (
    <div role="img" aria-label={label} style={{ height }} className="w-full min-w-0">
      {children}
    </div>
  )
}

/** A 14-day line under a KPI figure. */
export function Sparkline({ rows, label }: { rows: { date: string; total: number }[]; label: string }) {
  const anim = !useReducedMotion()
  return (
    <Frame label={label} height={36}>
      <ChartContainer config={{ total: { label: 'Packs sold', color: 'var(--color-chart-1)' } }} className="aspect-auto h-full w-full">
        <AreaChart data={rows} margin={{ top: 4, right: 0, bottom: 0, left: 0 }} accessibilityLayer={false}>
          <defs>
            <linearGradient id="spark-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-total)" stopOpacity={0.18} />
              <stop offset="100%" stopColor="var(--color-total)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area dataKey="total" type="monotone" stroke="var(--color-total)" strokeWidth={1.5} fill="url(#spark-fill)" isAnimationActive={anim} dot={false} />
        </AreaChart>
      </ChartContainer>
    </Frame>
  )
}

/** Packs sold per day, stacked by trial. */
export function SoldPerDay({ rows, series, label }: { rows: DayRow[]; series: { key: string; label: string }[]; label: string }) {
  const anim = !useReducedMotion()
  const config: ChartConfig = Object.fromEntries(series.map((s, i) => [s.key, { label: s.label, color: PALETTE[i % PALETTE.length] }]))
  return (
    <Frame label={label} height={260}>
      <ChartContainer config={config} className="aspect-auto h-full w-full">
        <BarChart data={rows} margin={{ top: 8, right: 4, bottom: 0, left: -18 }} accessibilityLayer={false}>
          <CartesianGrid vertical={false} stroke="var(--rule-s)" />
          <XAxis dataKey="date" tickLine={false} axisLine={false} tick={tick} tickFormatter={(d: string) => fmtDate(d)} minTickGap={24} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={tick} width={44} />
          <ChartTooltip cursor={{ fill: 'var(--rule-s)' }} content={<ChartTooltipContent labelFormatter={(_, p) => fmtDay(String(p?.[0]?.payload?.date ?? ''))} valueFormatter={(v) => `${v} packs`} />} />
          {series.length > 1 && <ChartLegend content={<ChartLegendContent />} />}
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} stackId="sold" fill={`var(--color-${s.key})`} radius={i === series.length - 1 ? [3, 3, 0, 0] : 0} isAnimationActive={anim} maxBarSize={28} />
          ))}
        </BarChart>
      </ChartContainer>
    </Frame>
  )
}

export interface StoreBar {
  id: string
  label: string
  value: number
  display: string
  live: boolean
}
/** One horizontal bar per store; running trials in brass, finished ones in the accent. */
export function ByStore({ rows, label, highlight = [] }: { rows: StoreBar[]; label: string; highlight?: string[] }) {
  const anim = !useReducedMotion()
  return (
    <Frame label={label} height={Math.max(120, rows.length * 46 + 16)}>
      <ChartContainer config={{ value: { label } }} className="aspect-auto h-full w-full">
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 88, bottom: 4, left: 0 }} accessibilityLayer={false}>
          <XAxis type="number" hide domain={[0, 'dataMax']} />
          <YAxis type="category" dataKey="label" tickLine={false} axisLine={false} width={112} tick={{ fontSize: 12.5, fill: 'var(--ink)' }} />
          <Bar dataKey="value" radius={4} barSize={18} isAnimationActive={anim} background={{ fill: '#F0EBE2', radius: 4 }}>
            {rows.map((r) => (
              <Cell key={r.id} fill={r.live ? 'var(--brass)' : 'var(--oxblood)'} stroke={highlight.includes(r.id) ? 'var(--ink)' : 'none'} strokeWidth={2} />
            ))}
            <LabelList dataKey="display" position="right" offset={10} style={{ fontSize: 12.5, fontFamily: 'var(--mono)', fill: 'var(--ink)' }} />
          </Bar>
        </BarChart>
      </ChartContainer>
    </Frame>
  )
}

/** Fee share and sales margin per trial, stacked. */
export function EarningsByTrial({ rows, label }: { rows: { id: string; label: string; fee: number; margin: number }[]; label: string }) {
  const anim = !useReducedMotion()
  const config: ChartConfig = { fee: { label: 'Shelf fee share', color: 'var(--color-chart-1)' }, margin: { label: 'Sales margin', color: 'var(--color-chart-2)' } }
  return (
    <Frame label={label} height={Math.max(150, rows.length * 44 + 60)}>
      <ChartContainer config={config} className="aspect-auto h-full w-full">
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 12, bottom: 0, left: 0 }} accessibilityLayer={false}>
          <CartesianGrid horizontal={false} stroke="var(--rule-s)" />
          <XAxis type="number" tickLine={false} axisLine={false} tick={tick} tickFormatter={axisRupees} />
          <YAxis type="category" dataKey="label" tickLine={false} axisLine={false} width={120} tick={{ fontSize: 12.5, fill: 'var(--ink)' }} />
          <ChartTooltip cursor={{ fill: 'var(--rule-s)' }} content={<ChartTooltipContent valueFormatter={money} />} />
          <ChartLegend content={<ChartLegendContent />} />
          <Bar dataKey="fee" stackId="e" fill="var(--color-fee)" barSize={18} isAnimationActive={anim} />
          <Bar dataKey="margin" stackId="e" fill="var(--color-margin)" radius={[0, 4, 4, 0]} barSize={18} isAnimationActive={anim} />
        </BarChart>
      </ChartContainer>
    </Frame>
  )
}

/** Running total of what the store has earned. */
export function EarningsOverTime({ rows, label }: { rows: { date: string; earned: number }[]; label: string }) {
  const anim = !useReducedMotion()
  return (
    <Frame label={label} height={240}>
      <ChartContainer config={{ earned: { label: 'Earned to date', color: 'var(--color-chart-1)' } }} className="aspect-auto h-full w-full">
        <AreaChart data={rows} margin={{ top: 8, right: 4, bottom: 0, left: 4 }} accessibilityLayer={false}>
          <defs>
            <linearGradient id="earned-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-earned)" stopOpacity={0.16} />
              <stop offset="100%" stopColor="var(--color-earned)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--rule-s)" />
          <XAxis dataKey="date" tickLine={false} axisLine={false} tick={tick} tickFormatter={(d: string) => fmtDate(d)} minTickGap={28} />
          <YAxis tickLine={false} axisLine={false} tick={tick} tickFormatter={axisRupees} width={56} />
          <ChartTooltip content={<ChartTooltipContent indicator="line" labelFormatter={(_, p) => fmtDay(String(p?.[0]?.payload?.date ?? ''))} valueFormatter={money} />} />
          <Area dataKey="earned" type="stepAfter" stroke="var(--color-earned)" strokeWidth={1.75} fill="url(#earned-fill)" isAnimationActive={anim} />
        </AreaChart>
      </ChartContainer>
    </Frame>
  )
}

/** Bookings requested (bars) and shelf fees paid (line) per week. */
export function AdminTrend({ rows, label }: { rows: { week: string; bookings: number; fees: number }[]; label: string }) {
  const anim = !useReducedMotion()
  const config: ChartConfig = { bookings: { label: 'Bookings requested', color: 'var(--color-chart-5)' }, fees: { label: 'Shelf fees paid', color: 'var(--color-chart-1)' } }
  return (
    <Frame label={label} height={260}>
      <ChartContainer config={config} className="aspect-auto h-full w-full">
        <ComposedChart data={rows} margin={{ top: 8, right: 0, bottom: 0, left: -12 }} accessibilityLayer={false}>
          <CartesianGrid vertical={false} stroke="var(--rule-s)" />
          <XAxis dataKey="week" tickLine={false} axisLine={false} tick={tick} tickFormatter={(d: string) => fmtDate(d)} minTickGap={16} />
          <YAxis yAxisId="n" allowDecimals={false} tickLine={false} axisLine={false} tick={tick} width={40} />
          <YAxis yAxisId="r" orientation="right" tickLine={false} axisLine={false} tick={tick} tickFormatter={axisRupees} width={56} />
          <ChartTooltip
            cursor={{ fill: 'var(--rule-s)' }}
            content={<ChartTooltipContent labelFormatter={(_, p) => `Week from ${fmtDate(String(p?.[0]?.payload?.week ?? ''))}`} valueFormatter={(v, k) => (k === 'fees' ? money(v) : String(v))} />}
          />
          <ChartLegend content={<ChartLegendContent />} />
          <Bar yAxisId="n" dataKey="bookings" fill="var(--color-bookings)" radius={[3, 3, 0, 0]} maxBarSize={28} isAnimationActive={anim} />
          <Line yAxisId="r" dataKey="fees" type="monotone" stroke="var(--color-fees)" strokeWidth={2} dot={{ r: 2.5 }} isAnimationActive={anim} />
        </ComposedChart>
      </ChartContainer>
    </Frame>
  )
}
