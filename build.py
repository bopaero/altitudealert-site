#!/usr/bin/env python3
"""Build altitudealertapp.com into _site/.

No dependencies. Run:  python3 build.py
Pages live in src/ as HTML fragments whose first line is
  <!-- title: ... | description: ... | path: /about/ -->
Placeholders:
  {{key}}               a value from data/app.json
  {{videos:PAGE}}       the videos in app.json whose "page" is PAGE
  {{versionHistory}}    data/version-history.json
  {{clearedNote}}       rendered only when non-empty
Every placeholder must resolve or the build fails, so a typo never ships.
"""
import html, json, os, re, shutil, sys
from pathlib import Path

ROOT = Path(__file__).parent
OUT = ROOT / "_site"
data = json.loads((ROOT / "data/app.json").read_text())
history = json.loads((ROOT / "data/version-history.json").read_text())

# Old addresses (the app, the App Store listing, search engines) -> new page.
REDIRECTS = {
    "/home/": "/",
    "/support/": "/how-to-and-support/",
}

esc = html.escape
# Counting page visits for the weekly report (worker/weekly). Off while "visitEndpoint" in data/app.json is empty: then the
# pages don't load the script at all. The privacy policy has to describe it before it is switched on.
# VISIT_ENDPOINT is for tests/visits.mjs only.
VISITS = os.environ.get("VISIT_ENDPOINT", data["visitEndpoint"])
VISIT_SCRIPT = f'<script src="/assets/visits.js" data-visits="{esc(VISITS)}" defer></script>\n' if VISITS else ""
# GitHub Pages serves a preview under /<repo>; the Action passes that prefix.
BASE = os.environ.get("BASE_PATH", "").rstrip("/")


def rebase(text):
    return re.sub(r'((?:href|src|content)="|url=)/(?!/)', lambda m: m.group(1) + BASE + "/", text) if BASE else text


def videos(page):
    items = [v for v in data["videos"] if v["page"] == page]
    out = []
    for v in items:
        out.append(
            f'<figure class="video" id="video-{v["id"]}">'
            f'<a class="video-frame" href="https://www.youtube.com/watch?v={v["id"]}" data-yt="{v["id"]}">'
            f'<img src="https://i.ytimg.com/vi/{v["id"]}/hqdefault.jpg" alt="" loading="lazy" width="480" height="360">'
            f'<span class="play">Play video: {esc(v["title"])}</span></a>'
            f'<figcaption><strong>{esc(v["title"])}</strong> {esc(v["text"])}</figcaption></figure>'
        )
    return "\n".join(out)


def version_history():
    out = []
    for i, g in enumerate(history):
        rels = []
        for r in g["releases"]:
            notes = "".join(f"<li>{esc(n)}</li>" for n in r["notes"])
            rels.append(f'<div class="release"><h4>{esc(r["version"])}</h4><ul>{notes}</ul></div>')
        note = f'<p class="group-note">{esc(g["note"])}</p>' if g["note"] else ""
        # Current app's history open by default; retired apps folded away.
        open_attr = " open" if i == 0 else ""
        out.append(f'<details class="history"{open_attr}><summary>{esc(g["name"])}</summary>{note}{"".join(rels)}</details>')
    return "\n".join(out)


def fill(text):
    def rep(m):
        key = m.group(1)
        if key.startswith("videos:"):
            return videos(key.split(":", 1)[1])
        if key == "versionHistory":
            return version_history()
        if key == "clearedNote":
            return f'<p class="cleared-note">{esc(data["clearedNote"])}</p>' if data["clearedNote"] else ""
        if key == "year":
            import datetime
            return str(datetime.date.today().year)
        if key not in data:
            sys.exit(f"build failed: unknown placeholder {{{{{key}}}}}")
        return esc(str(data[key]))
    return re.sub(r"\{\{([\w:]+)\}\}", rep, text)


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir()
    shutil.copytree(ROOT / "assets", OUT / "assets")
    layout = (ROOT / "src/_layout.html").read_text()
    if layout.count("</body>") != 1:
        sys.exit("build failed: src/_layout.html lost its </body>")
    layout = layout.replace("</body>", VISIT_SCRIPT + "</body>")
    for src in sorted((ROOT / "src").glob("*.html")):
        if src.name.startswith("_"):
            continue
        text = src.read_text()
        m = re.match(r"<!--(.*?)-->\n", text)
        if not m:
            sys.exit(f"build failed: {src.name} has no header comment")
        meta = dict(p.split(":", 1) for p in m.group(1).split("|"))
        meta = {k.strip(): v.strip() for k, v in meta.items()}
        path = meta["path"]
        nav = {k: (' aria-current="page"' if path == v else "") for k, v in
               {"nav_home": "/", "nav_support": "/how-to-and-support/", "nav_guide": "/guide/", "nav_about": "/about/", "nav_contact": "/contact/"}.items()}
        page = layout
        page = page.replace("{{content}}", text[m.end():])
        page = page.replace("{{pageTitle}}", esc(meta["title"]))
        page = page.replace("{{pageDescription}}", esc(meta["description"]))
        page = page.replace("{{canonical}}", data["siteUrl"] + path)
        page = page.replace("{{robots}}", '<meta name="robots" content="noindex">' if data["preview"] else "")
        page = page.replace("{{bodyClass}}", meta.get("class", ""))
        for k, v in nav.items():
            page = page.replace("{{" + k + "}}", v)
        dest = OUT / path.strip("/") / "index.html" if path != "/" else OUT / "index.html"
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(rebase(fill(page)))
        print("built", path)
    build_guide(layout)
    for old, new in REDIRECTS.items():
        dest = OUT / (old.strip("/") + ("/index.html" if old.endswith("/") else ""))
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(rebase(
            f'<!DOCTYPE html><meta charset="utf-8"><title>Moved</title>'
            f'<link rel="canonical" href="{new}"><meta http-equiv="refresh" content="0; url={new}">'
            f'<a href="{new}">This page has moved.</a>\n'))
        print("redirect", old, "->", new)
    # GitHub Pages answers /eula and /privacy with eula.html / privacy.html. The app and the
    # App Store link to those forms, so serve the full page there, never a redirect stub.
    for path, name in {"/eula/": "eula.html", "/privacy/": "privacy.html"}.items():
        shutil.copyfile(OUT / path.strip("/") / "index.html", OUT / name)
        print("copy", path, "->", "/" + name)
    if not data["preview"]:
        (OUT / "CNAME").write_text(data["customDomain"] + "\n")
    (OUT / "404.html").write_text((OUT / "index.html").read_text())  # replaced by a real 404 below if present
    nf = OUT / "not-found" / "index.html"
    if nf.exists():
        (OUT / "404.html").write_text(nf.read_text())
        shutil.rmtree(nf.parent)


# The website's menu on the guide pages. They have their own design, so it brings its own few rules, with the same sizes and colors as
# .masthead in assets/site.css. If you change the menu there, change it here too.
GUIDE_MENU_CSS = """<style>
.site-menu{background:#080B0D;color:#E9F2EE;font:16px/1.3 B612,Verdana,sans-serif}
.site-menu>div{max-width:72rem;margin:0 auto;padding:0 1.5rem;min-height:4rem;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.25rem 1rem}
.site-menu a{color:inherit;text-decoration:none}.site-menu .site-brand{display:flex;align-items:center;gap:.6rem;font-weight:700;font-size:1.125rem}
.site-menu img{width:36px;height:36px;border-radius:8px}.site-links{display:flex;flex-wrap:wrap;gap:.25rem 1.5rem}
.site-links a{padding:.4rem 0;border-bottom:2px solid transparent}.site-links a:hover{border-bottom-color:rgba(233,242,238,.5)}.site-links a[aria-current]{border-bottom-color:#F2A51A}
@media(max-width:480px){.site-menu>div{padding-top:.6rem}.site-links{gap:.25rem .8rem}.site-links a{font-size:.8125rem}}
@media(max-width:350px){.site-menu>div{padding:.6rem 1rem 0}.site-links{gap:.25rem .6rem}.site-links a{font-size:.75rem}}
</style>
"""


def guide_menu(layout):
    """The menu from src/_layout.html, for the guide pages. It is made of div instead of header and nav, because the guide has rules for those."""
    links = re.search(r'<nav aria-label="Main">(.*?)</nav>', layout, re.S)
    if not links:
        sys.exit("build failed: src/_layout.html lost its main menu")
    links = re.sub(r"\{\{nav_\w+\}\}", "", links.group(1).replace("{{nav_guide}}", ' aria-current="page"')).strip()
    return ('<div class="site-menu"><div><a class="site-brand" href="/"><img src="/assets/img/icon-512.jpg" alt="">AltitudeAlert</a>'
            f'<div class="site-links" role="navigation" aria-label="Main">{links}</div></div></div>\n')


def build_guide(layout):
    """guide4/ -> /guide/, and guide/guide.html -> /guide/v3/ (site design) + /guide/app.html (verbatim, for 3.4.x)."""
    src = (ROOT / "guide/guide.html").read_text()
    dest = OUT / "guide"
    # Version 4: its own pages and design, copied by scripts/copy-guide-4.sh. The changes: the title links to the site,
    # and the website's menu is above it. The copy inside the app has no menu.
    shutil.copytree(ROOT / "guide4", dest)
    for page in dest.glob("*.html"):
        text = page.read_text(encoding="utf8")
        old, end = '<div class="brand">', "User Guide</span></div>"
        if text.count(old) != 1 or text.count(end) != 1:
            sys.exit(f"build failed: guide4/{page.name} lost its title")
        text = text.replace(old, '<a class="brand" href="/" style="color:inherit;text-decoration:none">').replace(end, "User Guide</span></a>")
        if text.count("<header>") != 1:
            sys.exit(f"build failed: guide4/{page.name} lost its header")
        text = text.replace("<header>", guide_menu(layout) + "<header>").replace("</head>", GUIDE_MENU_CSS + "</head>", 1)
        # The website is dark on every device, so its guide always uses the guide's own Night colors and pictures.
        # In the app, the guide still follows the pilot's Day or Night display.
        if "(prefers-color-scheme:dark)" not in text or 'content="light dark"' not in text:
            sys.exit(f"build failed: guide4/{page.name} lost its Night colors")
        text = text.replace("(prefers-color-scheme:dark)", " all").replace("(prefers-color-scheme: dark)", "all").replace('content="light dark"', 'content="dark"')
        text = text.replace("</head>", '<link rel="icon" href="/assets/img/favicon-192.png" sizes="192x192">\n</head>', 1)
        if text.count("</body>") != 1:
            sys.exit(f"build failed: guide4/{page.name} lost its </body>")
        text = text.replace("</body>", VISIT_SCRIPT + "</body>")
        page.write_text(rebase(text), encoding="utf8")
    (dest / "app.html").write_text(src)  # byte-for-byte: the app saves and shows this file
    m = re.search(r'<div class="wrap">(.*)</div>\s*</body>', src, re.S)
    if not m:
        sys.exit("build failed: guide/guide.html lost its <div class=\"wrap\"> body")
    inner = m.group(1)
    ver = re.search(r'<div class="ver">([^<]*)</div>', inner)
    inner = re.sub(r'<header class="app">.*?</header>', "", inner, count=1, flags=re.S)
    head = (
        '<section class="page-head"><div class="wrap"><h1>Version 3 user guide</h1>'
        f'<p class="page-lede">{ver.group(1).replace("User Guide &middot; ", "") if ver else ""} '
        'for iPhone and iPad. Using version 4? <a href="/guide/" style="color:inherit">Read its guide</a>.</p></div></section>'
    )
    page = layout.replace("{{content}}", head + '<article class="wrap guide">' + inner + "</article>")
    page = page.replace("{{pageTitle}}", "Version 3 user guide")
    page = page.replace("{{pageDescription}}", "The AltitudeAlert 3.4 user guide: setup, SELECTOR, VNAV, ALT HOLD, minimums, GAGL, settings and troubleshooting.")
    page = page.replace("{{canonical}}", data["siteUrl"] + "/guide/v3/")
    page = page.replace("{{robots}}", '<meta name="robots" content="noindex">' if data["preview"] else "")
    page = page.replace("{{bodyClass}}", "guide-page")
    for k in ("nav_home", "nav_support", "nav_about", "nav_contact"):
        page = page.replace("{{" + k + "}}", "")
    page = page.replace("{{nav_guide}}", ' aria-current="page"')
    # Fill layout placeholders only: split so guide text is never treated as a template.
    before, after = page.split(inner, 1)
    (dest / "v3").mkdir()
    (dest / "v3/index.html").write_text(rebase(fill(before) + inner + fill(after)))
    print("built /guide/, /guide/v3/ and /guide/app.html")


if __name__ == "__main__":
    main()
