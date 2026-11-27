// When the voice guide runs: once after an account is created, for any brand with no product or store with no
// shelf until it is finished or skipped, and whenever the account menu asks for it.
const KEY = 'shelftheory.onboard'
const DONE = 'shelftheory.onboard.done.'
export const REPLAY = 'shelftheory:onboard'
const safe = <T,>(f: () => T, fallback: T): T => {
  try {
    return f()
  } catch {
    return fallback
  }
}
export const markOnboarding = (accountId: string) => safe(() => localStorage.setItem(KEY, accountId), undefined)
export const onboardingPending = (accountId: string, needsSetup = false) =>
  safe(() => localStorage.getItem(KEY) === accountId || (needsSetup && !localStorage.getItem(DONE + accountId)), false)
export const clearOnboarding = (accountId: string) =>
  safe(() => {
    localStorage.removeItem(KEY)
    localStorage.setItem(DONE + accountId, '1')
  }, undefined)
/** Opens the guide again from anywhere (the account menu). */
export const replayOnboarding = () => window.dispatchEvent(new Event(REPLAY))
