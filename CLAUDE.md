# altitudealertapp.com: notes for Claude

Raymond and Claude both maintain this site. **When an AltitudeAlert app change ships (new version, iOS clearance, feature, video), update this site in the same session:**

1. `data/app.json`: `currentVersion`, `currentVersionDate`, `minimumOS`, `clearedToUpdate`/`clearedNote`, prices.
2. `data/version-history.json`: add the release at the top of the V3 group. Source the notes from the app's What's New screen (`Shared/WhatsNewView.swift` in the app repo) or the App Store release notes. Don't invent claims.
3. New feature: add it to `src/index.html` (What it does), and to the requirements if it needs hardware.
4. User guide changes: edit `guide/guide.html` (keep it ONE self-contained file; read `guide/README.md`), then run `scripts/sync-legacy-guide.sh` so 3.4.x users get it too.
5. `./worker/test.sh` (build + link check + Worker tests), look at it locally, then commit and push (auto-deploys).

Version 4 (branch `v4`, made 2026-12-29, NOT published):
- It goes live only after 4.0 is on the App Store AND Raymond says so. `check.py` fails until the real date replaces "[release date]" in `data/app.json`; look at it here with `STAGED=1 ./worker/test.sh`.
- `/guide/` is the version 4 guide: `guide4/` is a copy made by `scripts/copy-guide-4.sh` from `~/AltitudeAlert4/Guide`. Never edit it by hand.
- `/guide/v3/` and `/guide/app.html` are the 3.4 guide. `guide/guide.html` stays unchanged for 3.4.x users.
- `/eula/` and `/privacy/` are made by `scripts/legal-4.py` from the version 4 app's own texts. The version 3 texts are at `/eula/v3/` and `/privacy/v3/`.
- The flight simulator on the home page follows the app's own rules: `assets/sim-rules.js` (alerts and VNAV), `sim-flight.js` (airplane, autopilot), `sim.js` (what you see). When the app's rules, colors, starting margins or sounds change, change it too, then run `tests/sim/compare.sh` (flies it beside the real app code) and `node tests/sim/page.mjs http://127.0.0.1:8931/` (a real browser at 14 sizes).

Rules:
- Never change EULA or privacy wording without Raymond's explicit OK (legal text, kept verbatim).
- Prices and iOS clearance status are Raymond's call. Ask, don't infer.
- altitudealertguide.bopaero.com must ALWAYS serve the full guide, never a redirect: AltitudeAlert 3.4.x downloads and caches whatever it serves for offline use.
- Contact form → Worker `altitudealert-support` (see `worker/README.md`). Worker code changes are deployed through the Cloudflare API, not by pushing.
- App repos (local only): version 4 `~/AltitudeAlert4`, version 3 `~/Library/Mobile Documents/com~apple~CloudDocs/AltitudeAlert` (renamed 2026-12-25).
- Design: a dark cockpit on every device, no light version (Raymond, 2026-12-30): sections take turns between two darks, the top of each page is panel grey #2F3B41, amber #F2A51A for alerts and main actions only, B612 everywhere, the font of the app, served from assets/fonts. The flight simulator on the home page is the one bold element; keep everything else quiet.
- bop Aero: "brought to you by" and the logo (as on the app's launch screen) are on the home page and at the foot of every page except About, which has its own block with a short description. In that block the logo stands for the name: don't write "bop Aero" there. The logo links to bopaero.com.
