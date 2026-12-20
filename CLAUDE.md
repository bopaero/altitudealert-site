# altitudealertapp.com: notes for Claude

Raymond and Claude both maintain this site. **When an AltitudeAlert app change ships (new version, iOS clearance, feature, video), update this site in the same session:**

1. `data/app.json`: `currentVersion`, `currentVersionDate`, `minimumOS`, `clearedToUpdate`/`clearedNote`, prices.
2. `data/version-history.json`: add the release at the top of the V3 group. Source the notes from the app's What's New screen (`Shared/WhatsNewView.swift` in the app repo) or the App Store release notes. Don't invent claims.
3. New feature: add it to `src/index.html` (What it does), and to the requirements if it needs hardware.
4. User guide changes: edit `guide/guide.html` (keep it ONE self-contained file; read `guide/README.md`), then run `scripts/sync-legacy-guide.sh` so 3.4.x users get it too.
5. `./worker/test.sh` (build + link check + Worker tests), look at it locally, then commit and push (auto-deploys).

Rules:
- Never change EULA or privacy wording without Raymond's explicit OK (legal text, kept verbatim).
- Prices and iOS clearance status are Raymond's call. Ask, don't infer.
- altitudealertguide.bopaero.com must ALWAYS serve the full guide, never a redirect: AltitudeAlert 3.4.x downloads and caches whatever it serves for offline use.
- Contact form → Worker `altitudealert-support` (see `worker/README.md`). Worker code changes are deployed through the Cloudflare API, not by pushing.
- App repo (local only): `~/Library/Mobile Documents/com~apple~CloudDocs/AltitudeAlert for_v3`.
- Design: daylight cockpit panel (panel grey #4E5B61, amber #F2A51A for alerts and main actions only, Barlow / Barlow Condensed). The hero selector demo (`assets/site.js`) is the one bold element; keep everything else quiet.
