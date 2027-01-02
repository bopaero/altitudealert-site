# altitudealert-report Worker

Counting is LIVE since 2026-12-31: https://altitudealert-report.compilotrc.workers.dev (deploy: `wrangler deploy` in this folder).
The daily email is on. Separate from the contact form on purpose, so a fault here can't stop support messages.

1. **Counts clicks** on altitudealertapp.com (`POST /c`, sent by `assets/site.js`) and on the App Store link in Facebook
   posts (`GET /app`, which leads on to the App Store; in posts write https://go.altitudealertapp.com/app). Stores only a daily total per link and place. No address, no
   cookie, nothing about the visitor. Robots and link previews are left out.
2. **Emails the daily report**: downloads, updates, money, subscriptions, clicks, beside the day before.
3. **Emails new App Store reviews** (`reviews.js`), checked every hour with the same Apple key, all countries.
   Star ratings without words are not in Apple's list.
4. **Adds RevenueCat's subscription numbers** (`revenuecat.js`) once its key is in (`set-revenuecat.sh`); without it that part is left out.

The first email goes out at 11:30 AM Eastern (winter). If Apple is late it has everything else, and one more with all numbers follows
when Apple's are in, or at 5:30 PM with what there is.

- `lib.js` reading Apple's reports and writing the email; `job.js` the two jobs; `report.js` the Worker entry
- `report.test.mjs` tests with made-up numbers. `node report.test.mjs <file.html>` also writes the sample email there
- `schema.sql` the database (D1), `wrangler.toml` the settings and the list of secrets

Apple key: App Store Connect API, a TEAM key with only the Finance role (individual keys can't read sales reports).
Money: Apple's proceeds per charge x units, by currency, no conversion. Free trials cost 0 and count as "Started" only.
