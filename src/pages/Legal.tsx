import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

// shortcut: no public contact address yet; put the one you answer here and both pages show it.
const CONTACT = ''
const Contact = () => (CONTACT ? <a href={`mailto:${CONTACT}`}>{CONTACT}</a> : <>the support email shown on the Google sign-in screen</>)
const UPDATED = '27 November 2026'

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="wrap page legal" style={{ maxWidth: 760 }}>
      <h1 className="h1">{title}</h1>
      <p className="muted" style={{ margin: '8px 0 32px' }}>Last updated {UPDATED}</p>
      <div style={{ display: 'grid', gap: 24, lineHeight: 1.65 }}>{children}</div>
    </div>
  )
}

function Part({ h, children }: { h: string; children: ReactNode }) {
  return (
    <section>
      <h2 style={{ font: '500 20px/1.3 var(--display)', margin: '0 0 8px' }}>{h}</h2>
      {children}
    </section>
  )
}

export function Privacy() {
  return (
    <Page title="Privacy policy">
      <p>Shelf Theory connects food brands with kirana stores in Bengaluru for shelf trials. This page says what we collect, why, and what you can ask us to do with it.</p>
      <Part h="What we collect">
        <ul>
          <li><b>From Google, when you sign in:</b> your name, email address and profile picture. We never see your Google password.</li>
          <li><b>From you:</b> whether you are a brand or a store, your business name and, for stores, your neighbourhood.</li>
          <li><b>While you use the workspace:</b> shelves, products, bookings, stock counts, daily shelf photos, messages about a trial and payment records.</li>
        </ul>
      </Part>
      <Part h="Why we use it">
        <p>To run your account and the trials you book or host: matching brands to shelves, showing each side the photos and sales for their own trials, working out fees, credits and payouts, and contacting you about a booking. We do not sell your data or use it for advertising.</p>
      </Part>
      <Part h="Who sees it">
        <p>A brand and a store see each other's business name and the details of the trials they share. Our team sees everything to resolve disputes. Data is stored with Supabase (our database and sign-in provider) and the site is served by Vercel. Nobody else receives it unless the law requires us to share it.</p>
      </Part>
      <Part h="How long we keep it">
        <p>For as long as your account is open, and trial and payment records for up to 8 years afterwards where tax or accounting law requires it.</p>
      </Part>
      <Part h="Your choices">
        <p>You can ask us for a copy of your data, to correct it, or to delete your account by writing to <Contact />. You can also remove Shelf Theory's access from your Google account settings at any time.</p>
      </Part>
      <p className="small muted">See also the <Link to="/terms">terms of service</Link>.</p>
    </Page>
  )
}

export function Terms() {
  return (
    <Page title="Terms of service">
      <p>By signing in to Shelf Theory you agree to these terms. If you do not agree, do not use the service.</p>
      <Part h="The service">
        <p>Shelf Theory lists trial shelf space in kirana stores. A brand books a shelf for a fixed number of days and pays a fee; the store puts the brand's packs on that shelf, uploads a photo of it every day, records sales and returns or settles unsold packs at the end.</p>
      </Part>
      <Part h="Accounts">
        <p>You sign in with Google. Keep your Google account secure; you are responsible for what happens under your Shelf Theory account. One account per person; the business details you give must be true.</p>
      </Part>
      <Part h="Brands">
        <p>Packs must be legal to sell, correctly labelled and within their shelf life. Stock is on consignment: it stays yours until sold. The shelf fee is set by the store and shown before you book.</p>
      </Part>
      <Part h="Stores">
        <p>Keep the booked shelf for the brand for the full trial, upload a clear photo each day by the time shown on the trial, record sales honestly and hand back or settle unsold packs as agreed. A day without a photo is credited back to the brand at the daily rate, so you are not paid for it.</p>
      </Part>
      <Part h="Fees and payouts">
        <p>Shelf Theory keeps the commission shown on each booking and passes the rest of the fee to the store. Credits for missed days never exceed the fee paid.</p>
      </Part>
      <Part h="Ending use">
        <p>You can stop using Shelf Theory at any time. We may suspend accounts that break these terms or misuse the service. Trials already running are finished or refunded fairly.</p>
      </Part>
      <Part h="Liability">
        <p>We connect brands and stores and keep the record of each trial; we are not a party to the sale of goods to shoppers. To the extent the law allows, our liability for any claim is limited to the fees paid to us for the trial concerned. These terms are governed by the laws of India, with courts in Bengaluru.</p>
      </Part>
      <p className="small muted">
        Questions: write to <Contact />. See also the <Link to="/privacy">privacy policy</Link>.
      </p>
    </Page>
  )
}
