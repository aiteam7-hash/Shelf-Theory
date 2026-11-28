import { Suspense, lazy, type ComponentProps, type ComponentType } from 'react'
import { Skeleton } from '@/components/ui/skeleton'

type Charts = typeof import('./charts')
const load = () => import('./charts')

/** Recharts loads on the first chart a page renders; a skeleton of the same height holds the space until then. */
function lazyChart<K extends Exclude<keyof Charts, 'StoreBar'>>(name: K, height: number) {
  const L = lazy(() => load().then((m) => ({ default: m[name] as ComponentType<any> })))
  return function LazyChart(p: ComponentProps<Charts[K]>) {
    return (
      <Suspense fallback={<Skeleton className="w-full rounded-md bg-[#F0EBE2]" style={{ height }} aria-hidden />}>
        <L {...p} />
      </Suspense>
    )
  }
}

export const Sparkline = lazyChart('Sparkline', 36)
export const SoldPerDay = lazyChart('SoldPerDay', 260)
export const ByStore = lazyChart('ByStore', 160)
export const EarningsByTrial = lazyChart('EarningsByTrial', 160)
export const EarningsOverTime = lazyChart('EarningsOverTime', 240)
export const AdminTrend = lazyChart('AdminTrend', 260)
export type { StoreBar } from './charts'
