import { Suspense, lazy, useMemo, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { useStore } from '../lib/store'
import { byId } from '../lib/logic'
import { matchScore } from '../lib/ai'
import type { Shelf, Store } from '../lib/types'

const MatchDrawer = lazy(() => import('./MatchDrawer'))
import './matchbadge.css'

/**
 * "87 match" on a shelf card: how well the shelf suits the signed-in brand (or, signed out, its best-matching brand).
 * Tapping it opens a drawer with the reasons as chips and a written explanation.
 */
export function MatchBadge({ shelf, store }: { shelf: Shelf; store: Store }) {
  const { db, user } = useStore()
  const reduce = useReducedMotion()
  const [open, setOpen] = useState(false)
  const [opened, setOpened] = useState(false)
  const mine = user?.role === 'supplier' ? user.supplierId : undefined
  const m = useMemo(() => matchScore(db, shelf, mine), [db, shelf, mine])
  const product = byId(db.products, m.productId)
  const who = mine ? 'your brand' : product ? `brands like ${byId(db.suppliers, product.supplierId)?.name ?? 'yours'}` : 'snack brands'
  return (
    <>
      <motion.button
        type="button"
        className="mb-badge"
        onClick={() => {
          setOpened(true)
          setOpen(true)
        }}
        aria-label={`${m.score} match for ${who}. Show why`}
        initial={reduce ? false : { opacity: 0, scale: 0.8 }}
        whileInView={{ opacity: 1, scale: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      >
        <b>{m.score}</b> match
      </motion.button>
      {/* the drawer (and its dialog library) loads on the first tap, keeping it out of the public pages' first download */}
      {opened && (
        <Suspense fallback={null}>
          <MatchDrawer open={open} setOpen={setOpen} shelf={shelf} store={store} m={m} who={who} product={product} />
        </Suspense>
      )}
    </>
  )
}
