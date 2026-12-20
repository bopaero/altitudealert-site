# altitudealert-support Worker

Receives the contact forms at altitudealertapp.com/contact AND takeoffalertapp.com/contact
(the form sends `app`; subject and From name follow it) and emails them to
ray@altitudealertapp.com via Cloudflare Email Routing. The visitor's address is the
Reply-To, so pressing Reply in Outlook answers them.

- `lib.js` pure logic (validation, MIME), tested by `lib.test.mjs`
- `support.js` the Worker entry (needs the `send_email` binding named `SEND`)
- Sends from `support-form@bopaeroservices.com` (Email Routing must be on for that zone,
  and ray@altitudealertapp.com must be a verified destination address)

Spam protection: hidden honeypot field, Origin allowlist (`ORIGINS` in lib.js), and a
per-IP burst limit. Add Cloudflare Turnstile if spam gets through.

Until `supportEndpoint` is set in `data/app.json`, the form opens the visitor's mail
app with everything filled in, so it always works.

Run tests from the repo root: `./worker/test.sh`

## Deployed

- URL: https://altitudealert-support.compilotrc.workers.dev (set as `supportEndpoint` in data/app.json)
- Deployed 2026-12-20 through the Cloudflare API (no wrangler config). Worker logs are on
  (Cloudflare dashboard → Workers → altitudealert-support → Logs).
- Gotcha: if the destination address is (re)verified after deploy, the send_email binding
  keeps saying "destination address is not a verified address" until the binding is
  re-applied (PATCH the script settings with the same binding, or redeploy).
