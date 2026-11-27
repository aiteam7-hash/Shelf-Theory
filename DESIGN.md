# Shelf Theory design brief

Shelf Theory is a marketplace: emerging food brands book trial shelf space in Bengaluru kirana stores, on consignment. The store photographs the shelf daily, sales are recorded, unsold packs come back. Two customers: **brand founders** (risking a small trial budget, want proof their pack is on a real shelf and selling) and **kirana owners** (want easy income from space they already have).

The owner's verdict on the last version: "AI slop, not realistic, looks dummy." This brief exists so every page fixes that the same way.

## The bar
Real marketplaces and operations tools: **Faire** (brands × independent retailers; the closest analogue), Airbnb (photo-led listings), Shopify admin and Stripe dashboard (the signed-in side). Calm, specific, photo-led, data you can trust.

## Never
- Sparkle icons, shiny pills, gradient text, glows, border beams, spotlight beams, aurora/blur blobs, glassmorphism.
- Headlines that blur or type in word by word; fades on every section as you scroll; marquees; count-up stat grids.
- An eyebrow label above every heading; three icon cards in a row; numbered-circle timelines; FAQ accordions as filler.
- Emoji or unicode glyphs as icons. Lucide icons only where they label an action or a nav item, never as decoration.
- Invented testimonials, quotes, customers or numbers. Every figure comes from `useStore().db` via `src/lib/logic.ts`.
- Copy with AI cadence: "seamless", "elevate", "unlock", "effortless", "the fine print, up front", "one X, start to finish", rhetorical triplets.

## Tokens (in `src/styles.css :root`, already set)
- Ground `--ivory #F8F5EF`, cards `--paper #FFFFFF`, quiet fill `--surface #EDE7DC`, text `--ink #1F1B18`, secondary text `--muted #6A615A`, lines `--rule`/`--rule-s`.
- Accent `--oxblood #B8381F` (tomato; the var keeps its old name). Use it for the main action and the brand's own data, sparingly.
- Status: `--ok`, `--warn`, `--bad`, `--info` (+ `-bg`).
- Type: `--display` Funnel Display (headings, weight 500, tracking about -0.02em at large sizes), `--sans` Funnel Sans (text 400, labels/buttons 500), `--mono` DM Mono (prices, cm, counts, dates in tables). `--serif` now points at Funnel Display for old rules.
- Radius `--radius 10px` (cards, panels, photos), `--radius-sm 6px` (buttons, inputs, chips). One shadow for raised things: `0 1px 2px rgba(31,27,24,.06), 0 12px 32px -20px rgba(31,27,24,.35)`.
- Tailwind v4 utilities map to these (`bg-ivory`, `text-ink`, `text-muted`, `bg-oxblood`, `border-rule`, `font-serif`, `font-sans`). Tailwind has no preflight; the hand-written CSS is in `@layer legacy`.

## Photographs (`src/lib/photos.ts`)
- 16 real photographs at 2048 px plus 1024 px copies in `public/photos/` (Wikimedia Commons stand-ins until the stores send their own; credits at `/credits`).
- Use `storePhoto(store.id)`, `shelfPhoto(shelf.id, shelf.storeId)`, `productPhoto(product.id, product.art.kind)`, `photoSrc(key, small)`, `photoSet(key)`, and `PHOTOS[key].alt`.
- Render as `<img src srcSet sizes alt loading="lazy" decoding="async">` with `object-fit: cover`, a fixed aspect ratio (no layout shift) and `--radius`. The hero photo is `loading="eager" fetchPriority="high"`.
- **No caption or label under or over a photo** describing it. Store name and neighbourhood under a listing photo are listing data, which is fine.
- Hover on a linked photo: zoom 1.03 inside its frame, 300 ms. A linked card lifts 2 px.

## The shelf, made real
- `src/components/Planogram.tsx` is the measured shelf: board to scale in cm, the brand's packs at true width, free space hatched with "N cm free", a cm ruler and a key. Use it wherever the old illustrated `SafeShelfScene` showed "what fits". Props: `widthCm`, `product`, `facings`, `dark`, `clearanceCm`.
- Pair it with the shelf's real photograph: the photo shows the place, the planogram shows the space.
- The illustrated 3D `SafeShelfScene` (`src/shelf/ShelfScene.tsx`) is retired from public pages. Don't use it for new work.
- Pack artwork (`ProductPack`) is the brand's own pack design; keep using it for packs.

## Motion
Purposeful and quiet, through Motion (`motion/react`):
- A page's hero enters once on load.
- Hover and press states on every control; layout transitions when a selection changes (packs landing on the planogram).
- 150–300 ms ease-out.
- Respect `prefers-reduced-motion`.

## Words
Plain and specific, sentence case. Name the thing and the number:
- "₹6,500 for 14 days".
- "Eye-level, 60 cm, Indiranagar".
- "Photo due by 8 pm".

Buttons are a verb plus an object ("Book this shelf", "Record sales").

## Files
Every page owns one CSS file of its own, imported from its page component and wrapped in `@layer legacy { … }` (or Tailwind utilities). Don't edit `src/styles.css` or `src/site.css`; override in your own file.
