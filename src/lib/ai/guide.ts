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
const visible = (el: HTMLElement) => el.getClientRects().length > 0
const find = (kinds: readonly string[]) => kinds.flatMap((k) => [...document.querySelectorAll<HTMLElement>(`[data-guide="${k}"]`)])

/** Opens whatever hides a target: a menu button that holds it (data-guide-holds), or the button that controls a closed panel. */
function reveal(kinds: readonly string[], els: HTMLElement[]) {
  let clicked = false
  const missing = kinds.filter((k) => !els.some((el) => el.dataset.guide === k))
  for (const k of missing) {
    const holder = document.querySelector<HTMLElement>(`[data-guide-holds~="${k}"]:not([aria-expanded="true"])`)
    if (holder && !clicked) (holder.click(), (clicked = true))
  }
  for (const el of els.filter((e) => !visible(e))) {
    const panel = el.closest<HTMLElement>('[id]')
    const opener = panel && document.querySelector<HTMLElement>(`[aria-controls="${panel.id}"][aria-expanded="false"]`)
    if (opener) (opener.click(), (clicked = true))
    else if (!clicked) {
      // public header on phones: the actions sit in the closed menu
      const t = document.querySelector<HTMLButtonElement>('.nav__toggle[aria-expanded="false"]')
      if (t) (t.click(), (clicked = true))
    }
    if (clicked) break
  }
  return clicked
}

/**
 * Circles the matching elements (data-guide="<kind>") until one is clicked, first opening the menu or panel that hides
 * them. Returns the kinds it could find or reveal, so the caller can say "I have circled it".
 */
export function spotlight(kinds: readonly string[]): string[] {
  const els = find(kinds)
  const holders = kinds.filter((k) => document.querySelector(`[data-guide-holds~="${k}"]`))
  const found = kinds.filter((k) => els.some((el) => el.dataset.guide === k) || holders.includes(k))
  if (!found.length) return []
  const clear = () => document.querySelectorAll(`.${CLS}`).forEach((el) => el.classList.remove(CLS))
  clear()
  const ring = () => {
    const now = find(kinds).filter(visible)
    for (const el of now) {
      el.classList.add(CLS)
      el.addEventListener('click', clear, { once: true })
    }
    now[0]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }
  // a menu opened by reveal() renders on the next React commit; ring after it
  if (reveal(kinds, els)) setTimeout(ring, 120)
  else requestAnimationFrame(ring)
  return found
}

/* ---------- inside the workspace ---------- */
type WsRole = 'supplier' | 'retailer'
interface Topic {
  re: RegExp
  roles: WsRole[]
  target: string
  say: string
}
// target = a data-guide value: account-menu items, or the last part of a sidebar link's path
const TOPICS_WS: Topic[] = [
  { re: /whats\s*app|wa\b|connect.*(phone|number)|link.*(phone|number)/i, roles: ['supplier', 'retailer'], target: 'whatsapp', say: 'Connect WhatsApp is in your account menu, top right. I have opened it and circled it. You send the code once and the number stays connected.' },
  { re: /arjun|voice set\s*up|set\s*up (guide|again)|onboard/i, roles: ['supplier', 'retailer'], target: 'arjun', say: '"Set up with Arjun" is in your account menu. I have circled it; Arjun walks you through setup by voice.' },
  { re: /language|bhasha|bhaasha|hindi|kannada|telugu|tamil|marathi|bengali|translate/i, roles: ['supplier', 'retailer'], target: 'language', say: 'Language is in your account menu. I have circled it; pick any language and the whole workspace changes.' },
  { re: /product|catalog|pack|sku/i, roles: ['supplier'], target: 'products', say: 'Products is in the left menu, circled. Add a product there, with a photo of the pack.' },
  { re: /find.*shel|book|new trial|start a trial|open shel|shelf/i, roles: ['supplier'], target: 'shelves', say: '"Find shelves" at the bottom of the left menu lists every open shelf. I have circled it.' },
  { re: /pay|invoice|fee|receipt/i, roles: ['supplier'], target: 'payments', say: 'Payments is in the left menu, circled: fees paid, credits and receipts.' },
  { re: /perform|report|analytic|sell.?through|best store/i, roles: ['supplier'], target: 'performance', say: 'Performance is in the left menu, circled: sales and sell-through for every trial.' },
  { re: /query|dispute|missing photo|complain/i, roles: ['supplier'], target: 'queries', say: 'Queries is in the left menu, circled: questions about days without a photo, and disputes.' },
  { re: /trial|request|return|status|approve/i, roles: ['supplier'], target: 'trials', say: 'Trials is in the left menu, circled: every request, live trial and return. Open a trial for its photo report.' },
  { re: /photo|picture|pic|upload|camera/i, roles: ['retailer'], target: 'photos', say: 'Photo log is in the left menu, circled. For today’s photo, open Today and tap "Take shelf photo", or just send it on WhatsApp.' },
  { re: /list|add.*shel|new shel|my shel|shelf/i, roles: ['retailer'], target: 'shelves', say: 'My shelves is in the left menu, circled. List a new shelf there with its size, fee and a photo.' },
  { re: /request|approve|accept|decline|brand.*(want|ask)/i, roles: ['retailer'], target: 'requests', say: 'Requests is in the left menu, circled: brands asking for your shelves. Approve or decline there.' },
  { re: /return|give back|unsold/i, roles: ['retailer'], target: 'returns', say: 'Returns is in the left menu, circled. Returns open after the trial, plus one day for each day without a verified photo.' },
  { re: /sale|sold|stock|left|record/i, roles: ['retailer'], target: 'stock', say: 'Stock and sales is in the left menu, circled. Record what sold there, or tell me "sold 5 today".' },
  { re: /earn|payout|money|income|paid/i, roles: ['retailer'], target: 'earnings', say: 'Earnings is in the left menu, circled: shelf fees and your margin on packs sold.' },
  { re: /today|what.*do now|task/i, roles: ['retailer'], target: 'today', say: 'Today is in the left menu, circled: today’s photo, sales and anything waiting for you.' },
]
const HOWTO = /\b(how|where|which page|show me|take me|go to|open|find|can i|do i|kaise|kahan|ellide|hege)\b/i

/** A "how do I / where is" question inside a workspace: what to circle and what to say. Null for data questions. */
export function workspaceGuide(text: string, role: WsRole): { target: string; say: string } | null {
  const t = text.trim()
  // WhatsApp, Arjun and language are always about the menu, even without "how"
  const direct = TOPICS_WS.slice(0, 3).find((x) => x.re.test(t))
  if (direct) return { target: direct.target, say: direct.say }
  if (!HOWTO.test(t)) return null
  const hit = TOPICS_WS.slice(3).find((x) => x.roles.includes(role) && x.re.test(t))
  return hit ? { target: hit.target, say: hit.say } : null
}
