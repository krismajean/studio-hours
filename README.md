# Studio Hours

Self-hosted time tracking and hourly invoicing for one person, with a Mac menu bar timer. An alternative to Harvest for freelancers and solo consultants who want to own their data and change how it works.

![Time and invoices](docs/img/time.png)

## What it does

- Log time or run a timer, on desktop or phone.
- Turn unbilled hours into an invoice with a PDF, a private client link and a work summary you can edit.
- Email invoices, send reminders (day 7 and 14 by default) until you mark them paid, and send thank-you receipts.
- **Mac menu bar timer:** ⌃⌥T to stop or restart, asks what to do with idle time, works offline.

It does not do: multiple users, expenses, estimates, recurring invoices, card payments or currencies other than US dollars.

## Try it (no accounts needed)

Needs Node 22.18 or newer.

```sh
npm install
npm run setup   # writes .env.local with random secrets and creates a local database
npm run demo    # optional: made-up projects and time
npm run dev     # http://localhost:3000, password is APP_PASSWORD in .env.local
```

## Cost and setup time

$0 a month is possible; about an hour to put online. Details in **[docs/SETUP.md](docs/SETUP.md)**.

## Stack

Next.js, SQLite (a local file, or [Turso](https://turso.tech) online), [Resend](https://resend.com) for email, SwiftUI for the Mac app.

## License

MIT
