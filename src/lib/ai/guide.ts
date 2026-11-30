// Shelf AI's "show me where" answers: a question like "where do I log in" or "where are the prices" circles the real
// link in the site header (elements marked data-guide="<kind>") until the visitor clicks it.
export type Guide = 'login' | 'signup' | 'shelves' | 'brands' | 'stores' | 'prices'

const SIGNUP = /\b(sign\s*-?\s*up|signup|register|registration|create\s+(an\s+|my\s+)?account|new\s+account|join)\b/i
const LOGIN = /\b(log\s*-?\s*in|login|sign\s*-?\s*in|signin|password|log\s*on)\b/i
const ACCOUNT = /\baccounts?\b/i
// "where / how do I find / show me / take me": a question about the site, not a shelf brief
const WHERE = /\b(where|how\s+(do|can|to)|show\s+me|take\s+me|go\s+to|open|find\s+the|see\s+the|page|section|tab|menu)\b/i
const TOPICS: [Guide, RegExp][] = [
  ['prices', /\b(price|prices|pricing|fees?|charges?|cost|costs|how\s+much|payouts?|commission)\b/i],
  ['shelves', /\b(shel(f|ves)|listings?|book)\b/i],
  ['brands', /\bbrands?\b/i],
  ['stores', /\b(store\s*owners?|retailers?|shopkeepers?|my\s+(store|shop)|list\s+(my\s+)?(shelf|store|shop))\b/i],
]

/** Which header links a message asks about; empty when it is a shelf brief for the planner. */
export function guideIntent(text: string): Guide[] {
  const out: Guide[] = []
  if (SIGNUP.test(text)) out.push('signup')
  if (LOGIN.test(text)) out.push('login')
  if (!out.length && ACCOUNT.test(text)) out.push('login', 'signup')
  if (out.length || WHERE.test(text) || /^\s*how\s+much\b/i.test(text)) for (const [g, re] of TOPICS) if (re.test(text)) out.push(g)
  // "where do I sign up as a store" is about signing up; "list my shelf" is the stores section, not the shelf listings
  if (out.includes('signup')) return out.filter((g) => g !== 'stores' && g !== 'brands')
  return out.includes('stores') ? out.filter((g) => g !== 'shelves') : out
}

const LINE: Record<Guide, string> = {
  login: '"Log in" if you already have an account. It signs you in with Google.',
  signup: '"Start a shelf trial" to sign up. Brands start a trial; stores choose "List your shelf" on the next screen.',
  shelves: '"Open shelves" lists every shelf you can book, with photos, size and price.',
  brands: '"For brands" shows how a trial works for a food brand.',
  stores: '"For stores" shows how a kirana store lists a shelf and gets paid.',
  prices: '"Prices" shows the fees and what the store is paid on one trial.',
}

/** The chat reply for the links that were circled (and for asked ones that are not on the page). */
export function guideReply(asked: Guide[], shown: Guide[]): string {
  const head = shown.length ? `I have circled ${shown.length > 1 ? 'them' : 'it'} at the top of the page. ` : ''
  const signedIn = asked.some((g) => (g === 'login' || g === 'signup') && !shown.includes(g)) ? ' You are already signed in: use "Open workspace" at the top.' : ''
  return (head + shown.map((g) => LINE[g]).join(' ') + signedIn).trim()
}

const CLS = 'is-guided'

/** Circles the matching header links until one is clicked; returns the kinds it found on the page. */
export function spotlight(kinds: Guide[]): Guide[] {
  const els = kinds.flatMap((k) => [...document.querySelectorAll<HTMLElement>(`[data-guide="${k}"]`)])
  if (!els.length) return []
  // on narrow screens the links sit in the closed menu: open it first
  if (els.some((el) => !el.getClientRects().length)) document.querySelector<HTMLButtonElement>('.nav__toggle[aria-expanded="false"]')?.click()
  const clear = () => document.querySelectorAll(`.${CLS}`).forEach((el) => el.classList.remove(CLS))
  clear()
  requestAnimationFrame(() => {
    for (const el of els) {
      el.classList.add(CLS)
      el.addEventListener('click', clear, { once: true })
    }
    els[0].scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  })
  return kinds.filter((k) => els.some((el) => el.dataset.guide === k))
}
