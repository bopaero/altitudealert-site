#!/usr/bin/env python3
"""After build.py: fail if any internal link or image in _site points nowhere."""
import os, re, sys
from pathlib import Path
from urllib.parse import urlparse, unquote
SITE = Path(__file__).parent / "_site"
# Version 4 waits for the App Store. The real date replaces "[release date]" in data/app.json on that day.
# Until then this check fails, so a push can't put the new site online. STAGED=1 is for looking at it on this Mac.
if "[release date]" in (SITE / "index.html").read_text() and not os.environ.get("STAGED"):
    sys.exit("not ready to publish: set currentVersionDate in data/app.json")
bad = []
for page in SITE.rglob("*.html"):
    # words inside a script are not links yet (the guide's search builds its links while you type)
    text = re.sub(r"<script>.*?</script>", "", page.read_text(), flags=re.S)
    for ref in re.findall(r'(?:href|src)="([^"]+)"', text):
        u = urlparse(ref)
        if u.scheme or ref.startswith(("#", "mailto:", "//")):
            continue
        path = unquote(u.path)
        base = os.environ.get("BASE_PATH", "").rstrip("/")
        if base and path.startswith(base + "/"):
            path = path[len(base):]
        target = (SITE / path.lstrip("/")) if path.startswith("/") else (page.parent / path)
        if target.is_dir():
            target = target / "index.html"
        if not target.exists():
            bad.append(f"{page.relative_to(SITE)} -> {ref}")
        # the part after #: the place on that page has to exist too
        elif u.fragment and target.suffix == ".html" and f'id="{u.fragment}"' not in target.read_text():
            bad.append(f"{page.relative_to(SITE)} -> {ref} (no such place on the page)")
if bad:
    sys.exit("broken links:\n  " + "\n  ".join(bad))
print("links ok")
