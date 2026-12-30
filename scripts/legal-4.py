#!/usr/bin/env python3
"""Make src/eula.html and src/privacy.html from the version 4 app's own texts.

The words come from ~/AltitudeAlert4/Resources, so the website and the app always say the same.
Never edit the two pages by hand. The version 3 texts are kept in src/eula-v3.html and src/privacy-v3.html.
"""
import html, re
from pathlib import Path
APP = Path.home() / "AltitudeAlert4/Resources"
SRC = Path(__file__).parent.parent / "src"

def body(name, heads):
    """Paragraphs, bullets and headings. heads = True: a short line with no full stop is a heading."""
    out, bullets = [], []
    def flush():
        if bullets:
            out.append("<ul>" + "".join(f"<li>{b}</li>" for b in bullets) + "</ul>"); bullets.clear()
    for line in (APP / name).read_text(encoding="utf8").split("\n"):
        t = line.strip()
        if not t: continue
        if t.startswith("•"):
            bullets.append(html.escape(t[1:].strip(), quote=False)); continue
        flush(); e = html.escape(t, quote=False)
        head = heads and len(t) < 70 and t[-1] not in ".:;,"
        out.append(f"<h2>{e}</h2>" if head else f"<p>{e}</p>")
    flush(); return out

p = body("privacy.txt", True)
assert "Privacy Policy" in p[0]
(SRC / "privacy.html").write_text("<!-- title: Privacy policy | description: How AltitudeAlert and this website handle your information. | path: /privacy/ -->\n"
    '<article class="wrap narrow prose legal">\n<h1>Privacy Policy</h1>\n<p class="note">Using version 3? <a href="/privacy/v3/">Read the version 3 privacy policy</a>.</p>\n' + "\n".join(p[1:]) + "\n</article>\n", encoding="utf8")
a = body("agreement.txt", False)
(SRC / "eula.html").write_text("<!-- title: User agreement | description: The license terms for using AltitudeAlert 4. | path: /eula/ -->\n"
    '<article class="wrap narrow prose legal">\n<h1>User Agreement (EULA)</h1>\n<p class="note">Using version 3 or earlier? <a href="/eula/v3/">Read the agreement for those versions</a>.</p>\n' + "\n".join(a) + "\n</article>\n", encoding="utf8")
print("made src/privacy.html and src/eula.html")
