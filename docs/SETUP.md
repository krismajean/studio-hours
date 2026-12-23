# Setup, price and timing

## What it costs

Prices checked December 23, 2026. Check the linked pages before you rely on them.

| Piece | Recommended | Free allowance | If you outgrow it |
|---|---|---|---|
| Hosting | [Netlify Free](https://www.netlify.com/pricing/) | 300 credits a month, commercial use allowed | Paid Netlify plan |
| Database | [Turso Free](https://turso.tech/pricing) | 5 GB, 500M rows read a month | Developer, $4.99/month |
| Email (optional) | [Resend Free](https://resend.com/pricing) | 3,000 a month, 100 a day | Paid Resend plan |
| Domain (needed to email clients) | One you already own | | Usually $10 to $20 a year |

**Total for one person: $0 a month**, plus a domain if you don't have one.

Vercel also works (`vercel.json` is included), but its [free Hobby plan is for non-commercial use only](https://vercel.com/docs/plans/hobby), and invoicing clients is commercial. Vercel Pro is [$20 per member a month](https://vercel.com/pricing).

For comparison, [Harvest](https://www.getharvest.com/pricing) is free for one seat with two projects, then from $9 per seat a month billed yearly ($11 billed monthly). If two projects are enough for you, Harvest's free plan is less work than this.

## How long it takes

Estimates for someone comfortable with a terminal, not measured with a new user.

| Step | Time |
|---|---|
| 1. Run it on your computer | 5 minutes |
| 2. Add your business details | 10 minutes |
| 3. Database (Turso) | 5 minutes |
| 4. Put it online | 15 minutes |
| 5. Email and reminders | 15 minutes, plus waiting for DNS (minutes to a few hours) |
| 6. Mac timer | 5 minutes |
| **Total** | **about 1 hour**, plus the DNS wait |

## 1. Run it on your computer

Follow "Try it" in the [README](../README.md).

## 2. Add your business details

Edit `.env.local`: name, address, how clients pay you, your rate, your first invoice number and time zone. Every setting is explained in [.env.example](../.env.example). Restart `npm run dev` and draft a test invoice to check the PDF.

## 3. Database

1. Sign up at [turso.tech](https://turso.tech) and create a database.
2. Copy its `libsql://` URL into `DATABASE_URL` in `.env.local`, and a read and write token into `DATABASE_AUTH_TOKEN`.
3. Run `npm run setup` to create the tables there. It keeps the secrets you already have.

The demo data stays in your local file, so the online database starts empty.

## 4. Put it online (Netlify)

1. Push your copy to your own GitHub repository.
2. At [app.netlify.com/start](https://app.netlify.com/start), import it. The included `netlify.toml` has the build settings.
3. Under Site configuration → Environment variables, import your `.env.local`.
4. Set `APP_URL` to the address Netlify gave you (or your own domain), then redeploy.

Use a long `APP_PASSWORD`: it is the only thing between the internet and your books.

On Vercel instead: import the repository at [vercel.com/new](https://vercel.com/new), add the same variables, and `vercel.json` schedules the reminders.

## 5. Email and reminders

1. At [resend.com/domains](https://resend.com/domains), add your domain and create the DNS records it shows.
2. Create a key with sending access and set `RESEND_API_KEY`.
3. Set `EMAIL_FROM` to an address on that domain, then redeploy.

Reminders run once a day at 15:00 UTC and go to the client, with a copy to you. Without email, everything else works: copy the client link and send it yourself.

## 6. Mac timer

Needs macOS 14 or newer and the command line tools (`xcode-select --install`).

```sh
sh tools/timer/build.sh install
```

Click the clock in the menu bar, paste `TIMER_KEY`, and set the server to your site's address. It is built and signed on your own Mac, so there is nothing to download from anyone else.

## Updating and backups

Pull new changes and run `npm run setup` again; it only adds what is missing. Note that it does not change existing tables, so read the release notes first. Back up with Turso's export before updating.
