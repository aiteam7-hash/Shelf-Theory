# Shelf Theory

Marketplace where emerging food brands book shelf space in Bengaluru kirana stores, run a consignment trial, verify placement with daily photos and decide where to renew.

## Run

```powershell
npm install
npm run dev        # http://127.0.0.1:5173
```

`npm start` builds and serves a production preview on http://127.0.0.1:4173. `npm test` runs the logic tests (capacity, credits, stock, assistant, money). `npm run build` typechecks and builds.

State is shared by all three workspaces and persists to `data/db.json` (written by a small Vite middleware); `localStorage` is the fallback. Use **Reset demo data** in the account menu to start again. Dates are relative to the day you open the app.

> Rollup is overridden with `@rollup/wasm-node` in `package.json` because some Windows Application Control policies block Rollup's native addon.

## Accounts: Google only, through Supabase

`/login` and `/signup` have no email or password. Sign-up asks whether you are a brand or a store and the business name, then hands over to Google; `/auth/callback` finishes the sign-in and opens the workspace.

Connect Supabase:

1. Create a Supabase project. In **SQL Editor**, run [`supabase/schema.sql`](supabase/schema.sql) (profiles linked to `auth.users`, brands, stores, shelves, products, bookings, stock, photos, queries, returns, payments, row level security, a `shelf-photos` storage bucket).
2. **Authentication → Providers → Google**: switch on, paste the Google OAuth client ID and secret (Google Cloud Console → Credentials → OAuth client, type Web; authorised redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`).
3. **Authentication → URL Configuration**: Site URL = your domain; add `http://127.0.0.1:5173/auth/callback` and `https://<your-domain>/auth/callback` to Redirect URLs.
4. Copy `.env.example` to `.env.local` and fill `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Project Settings → API). On Vercel/Netlify set the same two variables.
5. Make yourself admin after your first sign-in: `update public.profiles set role = 'admin' where email = 'you@example.com';`

Without the two variables the site runs in demo mode: "Sign up with Google" creates a local stand-in account, and the login page offers one-click demo workspaces (Crumbly, Malabar Crisp Co., two stores, admin).

Still local for now: the workspace data (shelves, bookings, stock, photos) lives in `data/db.json` / `localStorage`. The tables for it are already in `schema.sql`; moving `src/lib/store.tsx` onto them is the next step.

## Frontend stack

React 19, Vite, Tailwind v4 (utilities only; the hand-written CSS lives in a `legacy` cascade layer below them), Motion, Lucide icons, shadcn/ui components (`src/components/ui`, Radix). Heavy pieces load only where they are used:

| Where | Library |
| --- | --- |
| Landing intro film, scroll-scrubbed | Rendered headless with [vgpu](https://vgpu.sh) by `video/render.mjs` (12 s, 30 fps, 4K master); the site preloads `public/intro/1600/*.webp` frames on desktop and scrubs `public/intro/intro-1080p.mp4` on phones (`src/components/IntroScrub.tsx`) |
| Booking receipt foil | vgpu, `src/fx/holo.ts`; CSS foil fallback |
| Smooth scrolling on public pages | Lenis (driven by GSAP's ticker) |
| Store map on `/shelves` | MapLibre GL with OpenFreeMap tiles (OpenStreetMap data, no API key); pins are approximate, per neighbourhood (`src/lib/geo.ts`) |
| Workspace charts, command palette (Ctrl+K), toasts, rolling figures | Recharts (shadcn chart), cmdk, Sonner, NumberFlow |
| Photo placeholders, card-to-page photo transition | ThumbHash, the browser's View Transitions API |
| Arjun's face and lip-sync | Hand-drawn SVG (`src/onboard/Avatar.tsx`) driven by speech word events |

Generated assets (commit the output):

```powershell
node video/render.mjs             # the intro film: 4K master in video/out (not in git); add --png 0,180,359 --w 1280 --h 720 for test stills
node scripts/bake-thumbhash.mjs   # src/lib/thumbhashes.ts
```

Run both after adding or replacing a photo in `public/photos`.

## AI (Gemini)

Everything AI goes through one module, `src/lib/ai`. Set `GEMINI_API_KEY` (server-side, no `VITE_` prefix) in `.env.local` for local dev and in Vercel → Project → Settings → Environment Variables, then redeploy. Calls go through `/api/ai` (`api/ai.ts` on Vercel, the same `server/ai.ts` in the dev server), so the key never reaches the browser. Optional `GEMINI_MODEL` (default `gemini-2.5-flash`). Without a key, or if a call fails, the demo results are used and labelled.

## Live vs simulated

| Area | Status |
| --- | --- |
| Checkout and receipts | Simulated. No gateway, no real money. |
| Retailer assistant | Speak (English, Hindi, Kannada) or type. Gemini turns speech into a command when connected; otherwise a keyword table does. Every proposal is checked against recorded stock and needs Approve before anything is written. |
| Match scores, trial health, renew forecasts, alerts, photo differences | Computed from the recorded listings, stock ledger, photos and queries (`src/lib/ai/signals.ts`). The same with or without Gemini. |
| Insights, match explanations, dispute summaries, pitches | Written by Gemini from the recorded facts when connected; otherwise a sentence built from the same facts. Each is tagged **Gemini** or **Demo**. |
| Photo detection on new uploads | Gemini vision boxes each pack and decides the assessment when connected. Without it, demo boxes are placed from the booking (labelled "Demo detection") and the photo waits for admin review. Duplicate, darkness and blur checks always run. |
| Seeded photo assessments | Labelled "Sample assessment". |
| Store and shelf imagery | Real photographs, 2048 px (Wikimedia Commons stand-ins, credited at `/credits`) until stores upload their own. Pack art is drawn in code. |

Money is integer paise throughout; a missed day on a ₹10,000 / 14-day trial credits ₹714.29, capped so total credits never exceed the fee. A day is never both credited and extended.
