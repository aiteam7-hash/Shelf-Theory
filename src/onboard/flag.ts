// Set when an account is created; the workspace runs the voice guide and tour once for that account.
const KEY = 'shelftheory.onboard'
const safe = <T,>(f: () => T, fallback: T): T => {
  try {
    return f()
  } catch {
    return fallback
  }
}
export const markOnboarding = (accountId: string) => safe(() => localStorage.setItem(KEY, accountId), undefined)
export const onboardingPending = (accountId: string) => safe(() => localStorage.getItem(KEY) === accountId, false)
export const clearOnboarding = () => safe(() => localStorage.removeItem(KEY), undefined)
