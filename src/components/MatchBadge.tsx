import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from './ui/sheet'
import { useStore } from '../lib/store'
import { byId } from '../lib/logic'
import { rupees } from '../lib/format'
import { matchScore } from '../lib/ai'
import type { Shelf, Store } from '../lib/types'
import { AiLine, ConfidenceBar } from './AiUi'
import './matchbadge.css'

/**
 * "87 match" on a shelf card: how well the shelf suits the signed-in brand (or, signed out, its best-matching brand).
 * Tapping it opens a drawer with the reasons as chips and a written explanation.
 */
export function MatchBadge({ shelf, store }: { shelf: Shelf; store: Store }) {
  const { db, user } = useStore()
  const reduce = useReducedMotion()
  const [open, setOpen] = useState(false)
  const mine = user?.role === 'supplier' ? user.supplierId : undefined
  const m = useMemo(() => matchScore(db, shelf, mine), [db, shelf, mine])
  const product = byId(db.products, m.productId)
  const who = mine ? 'your brand' : product ? `brands like ${byId(db.suppliers, product.supplierId)?.name ?? 'yours'}` : 'snack brands'
  return (
    <>
      <motion.button
        type="button"
        className="mb-badge"
        onClick={() => setOpen(true)}
        aria-label={`${m.score} match for ${who}. Show why`}
        initial={reduce ? false : { opacity: 0, scale: 0.8 }}
        whileInView={{ opacity: 1, scale: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      >
        <b>{m.score}</b> match
      </motion.button>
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
    </>
  )
}
