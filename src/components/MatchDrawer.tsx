import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from './ui/sheet'
import { rupees } from '../lib/format'
import type { MatchScore } from '../lib/ai'
import type { Product, Shelf, Store } from '../lib/types'
import { AiLine, ConfidenceBar } from './AiUi'

/** The match drawer, loaded on the first tap of a badge (see MatchBadge). */
export default function MatchDrawer({ open, setOpen, shelf, store, m, who, product }: { open: boolean; setOpen: (o: boolean) => void; shelf: Shelf; store: Store; m: MatchScore; who: string; product?: Product }) {
  const reduce = useReducedMotion()
  return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="mb-sheet">
          <SheetHeader>
            <SheetTitle>
              {m.score} match · {store.name}
            </SheetTitle>
            <SheetDescription>
              {shelf.title || shelf.location}, {shelf.widthCm} cm, {rupees(shelf.feePaise)} for {shelf.durationDays} days. Scored for {who}.
            </SheetDescription>
          </SheetHeader>
          <div className="mb-body">
            <ConfidenceBar label="Match" value={m.score / 100} />
            <ul className="mb-chips" aria-label="Why it matches">
              {m.reasons.map((r, i) => (
                <motion.li key={r} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, delay: 0.15 + i * 0.07 }}>
                  {r}
                </motion.li>
              ))}
            </ul>
            {open && (
              <AiLine
                kind="match"
                facts={`Shelf: ${shelf.title || shelf.location} at ${store.name}, ${store.neighbourhood}; ${shelf.widthCm} cm, ${rupees(shelf.feePaise)} for ${shelf.durationDays} days. ${product ? `Best product: ${product.name}.` : ''} Reasons: ${m.reasons.join('; ')}.`}
                fallback={`${m.reasons.slice(0, 3).join(', ')}${m.reasons.length > 3 ? ', and more' : ''}.`}
              />
            )}
            <p className="mb-fine">Scored from the listing, the store's footfall and your catalogue; no shopper data is used.</p>
            <Link className="btn accent" to={`/shelves/${shelf.id}`} onClick={() => setOpen(false)}>
              Open this shelf
            </Link>
          </div>
        </SheetContent>
      </Sheet>
  )
}
