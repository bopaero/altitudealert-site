# User guide

`guide.html` is the single source for the AltitudeAlert user guide. It must stay ONE
self-contained HTML file (inline CSS, no images or scripts from elsewhere): the app
downloads it, saves it on the device and shows it offline.

The build turns it into:
- `/guide/` the guide in the website's design, for browsers
- `/guide/app.html` an exact copy, for the app (3.5 and later)

AltitudeAlert 3.4.x downloads the guide from altitudealertguide.bopaero.com
(repo bopaero/altitudealert-userguide). That address must keep serving the full guide,
never a redirect page: the app would save the redirect in place of the guide.
After editing `guide.html`, run `scripts/sync-legacy-guide.sh` to copy it there.

Also copy it into the app as `Resources-General/AltitudeAlertUserGuide.html` (the
offline fallback for a fresh install) when the app next ships.
