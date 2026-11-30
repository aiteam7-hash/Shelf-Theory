# WhatsApp bot (Meta WhatsApp Cloud API)

Shelf Theory's WhatsApp number lets store owners send the daily shelf photo and record sales by message, and lets brands check their trials.
Code: `api/whatsapp.ts` (webhook and link codes), `server/whatsapp.ts` (what the bot answers, tested in `server/whatsapp.test.ts`), `server/db.ts` (the shared marketplace in Supabase).

## What it does
| Who | Sends | Bot |
|---|---|---|
| Anyone not linked | the 6-digit code from **Account menu → Connect WhatsApp** | links the number to that store or brand |
| Store owner | a photo | saves it as today's shelf evidence for the store's active trial (asks which trial if there are several) |
| Store owner | "sold 5 banana chips today", "2 packets damaged", "sold 32 in total, 18 left, start a return" | checks it against stock with the same assistant as the website and asks for **YES** before saving |
| Store owner | STOCK | sold / left / photos verified for each active trial |
| Brand | TRIALS | the same summary for each of its shelves |

## Environment variables (Vercel → Project → Settings → Environment Variables, and `.env.local`)
| Name | Where it comes from |
|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project settings → API → service_role (server only, never in the browser) |
| `WHATSAPP_TOKEN` | Business settings → System users → ShelfTheoryAgent → Generate token (app **Shelf Theory**, `whatsapp_business_messaging` + `whatsapp_business_management`, never expires) |
| `WHATSAPP_PHONE_NUMBER_ID` | Developer app **Shelf Theory** → WhatsApp → API Setup, under the number |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | the same page |
| `WHATSAPP_APP_SECRET` | App settings → Basic → App secret |
| `WHATSAPP_VERIFY_TOKEN` | any random string you choose; type the same one into the webhook form |
| `WHATSAPP_DISPLAY_NUMBER` | the bot's number with country code, e.g. `919876543210` (used for the "Open WhatsApp" link) |

Redeploy after adding them.

## Connect the webhook
1. Developer app **Shelf Theory** → WhatsApp → Configuration → Webhook → Edit.
2. Callback URL `https://<your-vercel-domain>/api/whatsapp`, verify token = `WHATSAPP_VERIFY_TOKEN` → Verify and save.
3. Webhook fields → subscribe to **messages**.
4. App mode → **Live** (privacy policy URL: `https://<your-vercel-domain>/privacy`).

## Message templates to submit (WhatsApp Manager → Message templates → Create, category Utility, language English)
Needed only for messages the bot sends first; replies within 24 hours of a user's message need none. Sending them is the next build step once approved.
- `photo_due` — "Your shelf photo for {{1}} at {{2}} is due by 8 pm today. Reply with the photo here."
- `request_approved` — "{{1}} approved your request for {{2}}. Pay the shelf fee to confirm: {{3}}"
- `photo_review` — "A shelf photo for {{1}} on {{2}} needs your review: {{3}}"
- `trial_ending` — "Your trial of {{1}} at {{2}} ends on {{3}}. {{4}} sold, {{5}} left."

## Test it
1. Sign in with Google on the live site, open your store workspace → Account menu → Connect WhatsApp, and send the code to the bot.
2. Send STOCK, then "sold 1 banana chips today", then YES. The sale appears in the workspace on reload.
