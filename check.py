#!/usr/bin/env python3
"""After build.py: fail if any internal link or image in _site points nowhere."""
import os, re, sys
from pathlib import Path
from urllib.parse import urlparse, unquote
SITE = Path(__file__).parent / "_site"
bad = []
for page in SITE.rglob("*.html"):
    for ref in re.findall(r'(?:href|src)="([^"]+)"', page.read_text()):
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
if bad:
    sys.exit("broken links:\n  " + "\n  ".join(bad))
print("links ok")
