# altitudealertapp.com: notes for Claude

Raymond and Claude both maintain this site. **When an AltitudeAlert app change ships (new version, iOS clearance, feature, video), update this site in the same session:**

1. `data/app.json`: `currentVersion`, `currentVersionDate`, `minimumOS`, `clearedToUpdate`/`clearedNote`, prices.
2. `data/version-history.json`: add the release at the top of the V3 group. Source the notes from the app's What's New screen (`Shared/WhatsNewView.swift` in the app repo) or the App Store release notes. Don't invent claims.
3. New feature: add it to `src/index.html` (What it does), and to the requirements if it needs hardware.
4. `python3 build.py && python3 check.py`, look at it locally, then commit and push (auto-deploys).

Rules:
- Never change EULA or privacy wording without Raymond's explicit OK (legal text, kept verbatim).
- Prices and iOS clearance status are Raymond's call. Ask, don't infer.
- App repo (local only): `~/Library/Mobile Documents/com~apple~CloudDocs/AltitudeAlert for_v3`.
- Design: daylight cockpit panel (panel grey #4E5B61, amber #F2A51A for alerts and main actions only, Barlow / Barlow Condensed). The hero selector demo (`assets/site.js`) is the one bold element; keep everything else quiet.
