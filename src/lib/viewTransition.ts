import type { MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import type { NavigateFunction } from 'react-router-dom'

// BrowserRouter ignores <Link viewTransition>, so shared-element page transitions go through the native API here.

let running = false
/** True while a page view transition is playing, so entrance animations can stand aside. */
export const isViewTransitioning = () => running

/** The view-transition-name a shelf's photo carries on its card and on its detail page. */
export const shelfPhotoName = (shelfId: string) => `shelf-photo-${shelfId.replace(/[^A-Za-z0-9_-]/g, '_')}`

type ClickLike = Pick<MouseEvent, 'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'defaultPrevented'>
/** A plain left click: modified clicks keep their new-tab / new-window meaning. */
export const isPlainClick = (e: ClickLike) => !e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey

const canTransition = () =>
  typeof document !== 'undefined' && typeof document.startViewTransition === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Link onClick: on a plain left click, names `el` and navigates inside a view transition so the element
 * grows into the element with the same name on the next page. Otherwise leaves the Link to navigate normally.
 */
export function navigateWithTransition(e: MouseEvent, navigate: NavigateFunction, to: string, el: HTMLElement | null, name: string) {
  if (!isPlainClick(e) || !canTransition()) return
  e.preventDefault()
  // set on the clicked card only, so the page never holds two elements with this name
  el?.style.setProperty('view-transition-name', name)
  running = true
  const t = document.startViewTransition(() => flushSync(() => navigate(to)))
  t.finished.finally(() => {
    running = false
  })
}
