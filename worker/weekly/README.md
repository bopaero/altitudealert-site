# altitudealert-weekly Worker

The weekly website report: every Monday, 7:20 AM Eastern in winter (8:20 in summer), last Monday to Sunday by email.
Modeled on the bop Aero weekly website report (`bopaero-embeds/workers/weekly.js`). Separate from the daily report
(`../report`) so neither can stop the other. They share one database, and this one only reads the daily report's `clicks`.

1. **Counts page visits** (`POST /v`, sent by `assets/visits.js`): page, phone or computer, how far down, the tenth of the
   page where clicks landed, and whether the simulator, a video or the contact form was used. Daily totals only, kept about
   90 days. No cookie, no visitor number, nothing typed, no address stored. Robots that say so are counted apart.
2. **Emails the week** beside the week before and the average of up to 4 weeks. Hourly tries until it is sent once
   (table `weekly_sent`). It sends nothing until a week has at least one counted visit.

**Switch:** `visitEndpoint` in `data/app.json`. Empty = the pages don't load the script at all. Turn it on only together with
a privacy policy that describes it (Raymond's OK; the words come from the app's `Resources/privacy.txt` through
`scripts/legal-4.py`). The address is https://altitudealert-weekly.compilotrc.workers.dev

- `lib.js` checks, sums and the email; `job.js` the two jobs; `weekly.js` the Worker entry; `schema.sql` its tables
- `node worker/weekly/weekly.test.mjs [sample.html]` tests, and a sample email; `node tests/visits.mjs` the real pages in Chrome
- Deploy: `wrangler deploy` in this folder. Secrets: REPORT_TO (a verified Email Routing address), REPORT_FROM
- `/guide/app.html` is never counted: version 3 of the app saves that file, so it stays as it is.
- Burst rule (20+ visits to a page in a day, 5% or fewer scrolled = automated): the same as in the bop Aero report.
