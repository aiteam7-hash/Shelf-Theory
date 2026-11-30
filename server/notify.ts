// Sends the WhatsApp messages from server/messages.ts to the linked numbers, in each number's language.
import type { DB } from '../src/lib/types.js'
import { notify, phonesFor, TEMPLATES, waReady } from './wa.js'
import { translateText } from './translate.js'
import { events, reminders, type Event } from './messages.js'

export { events, reminders }
export type { Event }

/** Sends each event to every number linked to that brand or store. Never throws: a failed message must not fail a save. */
export async function deliver(list: Event[]) {
  if (!list.length || !waReady()) return
  await Promise.allSettled(
    list.map(async (e) => {
      for (const { phone, lang } of await phonesFor(e.to)) {
        const text = await translateText(e.text, lang)
        await notify(phone, TEMPLATES.update, [text], text)
      }
    }),
  )
}

/** The daily cron: one message per live trial to the store's linked numbers. Returns how many were sent. */
export async function sendReminders(db: DB, now: string) {
  if (!waReady()) return 0
  let sent = 0
  for (const r of reminders(db, now)) {
    for (const { phone, lang } of await phonesFor({ storeId: r.storeId })) {
      const [text, p0, p1] = await Promise.all([r.text, ...r.params].map((t) => translateText(t, lang)))
      const ok = r.kind === 'due' ? await notify(phone, TEMPLATES.photo, [p0, p1], text) : await notify(phone, TEMPLATES.update, [text], text)
      if (ok) sent++
    }
  }
  return sent
}
