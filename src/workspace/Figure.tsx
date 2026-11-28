import NumberFlow from '@number-flow/react'

/** A KPI figure that rolls to its new value (Indian grouping, like rupees() and num()). NumberFlow stays still under reduced motion. */
export function Rupees({ paise, exact = false }: { paise: number; exact?: boolean }) {
  const frac = exact || paise % 100 !== 0 ? 2 : 0
  return <NumberFlow value={paise / 100} locales="en-IN" format={{ style: 'currency', currency: 'INR', minimumFractionDigits: frac, maximumFractionDigits: frac }} />
}

export function Count({ n }: { n: number }) {
  return <NumberFlow value={n} locales="en-IN" />
}
