"""Reapply the shared static masthead and footer to HTML pages.

Run with --site . to refresh source pages after editing either .inc template.
The article build also invokes refresh_navigation on the deployment directory.
"""
import argparse
import re
from pathlib import Path

TEMPLATES = Path(__file__).resolve().parent
HEADER = (TEMPLATES / "site-header.inc").read_text(encoding="utf-8").strip()
FOOTER = (TEMPLATES / "site-footer.inc").read_text(encoding="utf-8").strip()
ASSETS = '  <link rel="stylesheet" href="/navigation.css?v=2">\n  <script defer src="/navigation.js?v=1"></script>\n'
HEADER_RE = re.compile(r'<header class="site-header(?: [^"]*)?">[\s\S]*?</header>')
FOOTER_RE = re.compile(r'<footer class="site-footer(?: [^"]*)?">[\s\S]*?</footer>')
ASSETS_RE = re.compile(r'  <link rel="stylesheet" href="/navigation\.css\?v=[^"]+">\n  <script defer src="/navigation\.js\?v=[^"]+"></script>\n')

def refresh_navigation(site):
    count = 0
    for path in sorted(site.rglob("*.html")):
        if any(part.startswith(".") for part in path.relative_to(site).parts):
            continue
        text = path.read_text(encoding="utf-8")
        headers, footers = HEADER_RE.findall(text), FOOTER_RE.findall(text)
        if not headers and not footers:
            continue
        if len(headers) != 1 or len(footers) != 1 or text.count("</head>") != 1:
            raise ValueError(f"Unexpected navigation markup: {path}")
        updated = HEADER_RE.sub(lambda _: HEADER, text, count=1)
        updated = FOOTER_RE.sub(lambda _: FOOTER, updated, count=1)
        updated = ASSETS_RE.sub("", updated).replace("</head>", ASSETS + "</head>", 1)
        if updated != text:
            path.write_text(updated, encoding="utf-8")
        count += 1
    print(f"Shared navigation refreshed on {count} pages.")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--site", type=Path, required=True)
    refresh_navigation(parser.parse_args().site)
