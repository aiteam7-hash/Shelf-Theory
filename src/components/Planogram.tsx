import { motion, useReducedMotion } from 'motion/react'
import type { Product } from '../lib/types'
import { MAX_VISIBLE, maxFronts } from '../lib/logic'
import { ProductPack } from '../art/art'
import { cn } from '../lib/utils'
import './planogram.css'

/**
 * A planogram strip: the measured shelf a merchandiser works from. The board is drawn to scale in centimetres,
 * the brand's packs stand at their true width, and the space left over is hatched and labelled.
 */
/** Small, fixed tilts per slot so the fall looks hand-placed; every pack settles flat. */
const TILT = [-5, 3.5, -2.5, 4.5, -3.5]

/**
 * `drop`: bump it to replay the preview: each pack falls from above into its own slot, lands with one soft bounce
 * and settles flat while the view pushes in slightly toward the shelf. Without it, packs ease in as before.
 */
export function Planogram({ widthCm, product, facings, className, dark = false, clearanceCm = 26, drop }: { widthCm: number; product?: Product | null; facings: number; className?: string; dark?: boolean; clearanceCm?: number; drop?: number }) {
  const reduce = useReducedMotion()
  const fit = product ? Math.min(MAX_VISIBLE, maxFronts(widthCm, product.packWidthCm)) : 0
  const n = product ? Math.max(0, Math.min(facings, fit)) : 0
  const usedCm = product ? +(n * product.packWidthCm).toFixed(1) : 0
  const freeCm = +(widthCm - usedCm).toFixed(1)
  const pct = (cm: number) => `${(cm / widthCm) * 100}%`
  const ticks = Array.from({ length: Math.floor(widthCm / 10) + 1 }, (_, i) => i * 10)
  return (
    <figure className={cn('planogram', dark && 'is-dark', className)} aria-label={product ? `${n} packs of ${product.name} take ${usedCm} cm of a ${widthCm} cm shelf; ${freeCm} cm free` : `${widthCm} cm shelf, all free`}>
      <motion.div
        key={drop ? `cam-${drop}` : 'cam'}
        className="pg-stage"
        style={{ aspectRatio: `${widthCm} / ${clearanceCm}`, transformOrigin: '50% 100%' }}
        // camera push: in toward the shelf while the packs fall, then back to rest once they have settled
        initial={drop && !reduce ? { scale: 1 } : false}
        animate={drop && !reduce ? { scale: [1, 1.07, 1.07, 1] } : undefined}
        transition={drop ? { duration: 0.9 + n * 0.14 + 0.9, times: [0, 0.32, 0.72, 1], ease: [0.22, 1, 0.36, 1] } : undefined}
      >
        <div className="pg-row">
          {product &&
            Array.from({ length: n }).map((_, i) => {
              const falling = !!drop && !reduce
              const delay = falling ? 0.18 + i * 0.14 : reduce ? 0 : i * 0.06
              return (
                <motion.div
                  key={`${product.id}-${i}-${drop ?? 0}`}
                  className="pg-pack"
                  style={{ width: pct(product.packWidthCm) }}
                  initial={reduce ? false : falling ? { y: '-170%', opacity: 0, rotate: TILT[i % TILT.length] } : { y: -24, opacity: 0 }}
                  animate={{ y: 0, opacity: 1, rotate: 0 }}
                  transition={
                    falling
                      ? { y: { type: 'spring', stiffness: 260, damping: 13, mass: 0.9, delay }, rotate: { type: 'spring', stiffness: 200, damping: 16, delay }, opacity: { duration: 0.18, delay } }
                      : { type: 'spring', stiffness: 380, damping: 26, delay }
                  }
                >
                  {falling && (
                    // contact shadow: grows and darkens as the pack nears the board
                    <motion.span className="pg-contact" aria-hidden="true" initial={{ opacity: 0, scaleX: 0.3 }} animate={{ opacity: 1, scaleX: 1 }} transition={{ duration: 0.42, delay: delay + 0.08, ease: 'easeIn' }} />
                  )}
                  <ProductPack product={product} style={{ width: '100%' }} />
                </motion.div>
              )
            })}
          {freeCm > 0.05 && (
            <div className="pg-free" style={{ width: pct(freeCm) }}>
              <span>{freeCm} cm free</span>
            </div>
          )}
        </div>
        <div className="pg-board" />
      </motion.div>
      <div className="pg-ruler" aria-hidden>
        {ticks.map((t) => (
          <span key={t} style={{ left: pct(t) }}>
            {t % 20 === 0 || t === widthCm ? t : ''}
          </span>
        ))}
      </div>
      <figcaption className="pg-key">
        <span>
          <i className="used" /> {usedCm} cm used{product ? ` · ${n} of ${fit} that fit` : ''}
        </span>
        <span>
          <i className="free" /> {freeCm} cm free
        </span>
        <span className="pg-w">{widthCm} cm shelf</span>
      </figcaption>
    </figure>
  )
}
