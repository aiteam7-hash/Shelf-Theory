// "Shelf AI is thinking": a counter any feature can raise while it works; the nav orb ripples while it is above zero.
import { useSyncExternalStore } from 'react'

let busy = 0
const subs = new Set<() => void>()
export function setThinking(on: boolean) {
  busy = Math.max(0, busy + (on ? 1 : -1))
  subs.forEach((f) => f())
}
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f))
export const useThinking = () => useSyncExternalStore(subscribe, () => busy > 0, () => false)
