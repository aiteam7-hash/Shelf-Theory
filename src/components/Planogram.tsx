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
export function Planogram({ widthCm, product, facings, className, dark = false, clearanceCm = 26 }: { widthCm: number; product?: Product | null; facings: number; className?: string; dark?: boolean; clearanceCm?: number }) {
  const reduce = useReducedMotion()
  const fit = product ? Math.min(MAX_VISIBLE, maxFronts(widthCm, product.packWidthCm)) : 0
  const n = product ? Math.max(0, Math.min(facings, fit)) : 0
  const usedCm = product ? +(n * product.packWidthCm).toFixed(1) : 0
  const freeCm = +(widthCm - usedCm).toFixed(1)
  const pct = (cm: number) => `${(cm / widthCm) * 100}%`
  const ticks = Array.from({ length: Math.floor(widthCm / 10) + 1 }, (_, i) => i * 10)
  return (
    <figure className={cn('planogram', dark && 'is-dark', className)} aria-label={product ? `${n} packs of ${product.name} take ${usedCm} cm of a ${widthCm} cm shelf; ${freeCm} cm free` : `${widthCm} cm shelf, all free`}>
      <div className="pg-stage" style={{ aspectRatio: `${widthCm} / ${clearanceCm}` }}>
        <div className="pg-row">
          {product &&
            Array.from({ length: n }).map((_, i) => (
              <motion.div
                key={`${product.id}-${i}`}
                className="pg-pack"
                style={{ width: pct(product.packWidthCm) }}
                initial={reduce ? false : { y: -24, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 380, damping: 26, delay: reduce ? 0 : i * 0.06 }}
              >
                <ProductPack product={product} style={{ width: '100%' }} />
              </motion.div>
            ))}
          {freeCm > 0.05 && (
            <div className="pg-free" style={{ width: pct(freeCm) }}>
              <span>{freeCm} cm free</span>
            </div>
          )}
        </div>
        <div className="pg-board" />
      </div>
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
