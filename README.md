# altitudealertapp.com

The AltitudeAlert website. Plain HTML, built by a small Python script, published by GitHub Pages on every push to `main`.

## Changing something

| To change | Edit |
|---|---|
| Version, "cleared to update" status, prices, trial length, App Store link, videos | `data/app.json` |
| Version history | `data/version-history.json` (newest first) |
| Page text | `src/*.html` |
| Header, navigation, footer | `src/_layout.html` |
| Look | `assets/site.css` |

Commit and push. GitHub builds and publishes in about a minute (Actions tab shows progress). You can also edit any of these files directly on github.com.

## Preview locally

```
python3 build.py && python3 check.py
cd _site && python3 -m http.server 8765
```

Then open http://127.0.0.1:8765.

## Notes

- `"preview": true` in `data/app.json` keeps search engines out and leaves out the custom domain. Set it to `false` at cutover.
- Old addresses the app and App Store use (`/eula`, `/eula.html`, `/privacy`, `/home`, `/how-to-and-support/`) must keep working. Redirects are in `REDIRECTS` in `build.py`.
- The build fails on any unknown `{{placeholder}}`, and `check.py` fails on any broken internal link, so a typo can't go live.
