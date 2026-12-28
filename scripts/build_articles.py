#!/usr/bin/env python3
"""Build crawlable pages from the same public Published CSV the site uses."""
import argparse
import csv
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo
import html
import io
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import quote
from site_navigation import refresh_navigation
from build_profiles import build_profiles, load_profiles, matched_authors, byline_html, profile_path

ORIGIN = "https://beyondwestminster.uk"
FEED = "https://docs.google.com/spreadsheets/d/e/2PACX-1vROi4nS8ZTfWyfSAFdyLl3tEDXTuuuJ3gOpSUtfQ3f1VBoJW2tVMVdkiRrBEodab32ijj6ArPav-T23/pub?gid=1740518763&single=true&output=csv"
ID = re.compile(r"\d{1,10}(?:\.\d{1,20})?\Z")
SLUG = re.compile(r"(?=.{1,100}\Z)(?=.*[a-z])[a-z0-9]+(?:-[a-z0-9]+)*\Z")
REQUIRED = {"ID", "Headline", "Byline", "Section", "Summary", "Body"}
NS = "http://www.sitemaps.org/schemas/sitemap/0.9"

def esc(value):
    return html.escape(str(value or ""), quote=True)

def replace_once(text, old, new):
    if text.count(old) != 1:
        raise ValueError(f"Template marker missing or duplicated: {old!r}")
    return text.replace(old, new, 1)

def read_articles(content):
    reader = csv.DictReader(io.StringIO(content.lstrip("\ufeff"), newline=""))
    reader.fieldnames = [name.strip() for name in (reader.fieldnames or [])]
    if not REQUIRED.issubset(reader.fieldnames) or len(set(reader.fieldnames)) != len(reader.fieldnames):
        raise ValueError("Published CSV headings did not match expected schema")
    rows, seen = [], set()
    for row in reader:
        if None in row:
            raise ValueError("Unexpected extra CSV fields")
        if not any(value for value in row.values()):
            continue
        article_id = (row.get("ID") or "").strip()
        headline = (row.get("Headline") or "").strip()
        if not article_id or not headline:
            # The existing live site ignores incomplete rows too.
            continue
        if not ID.fullmatch(article_id) or article_id in seen:
            raise ValueError(f"Invalid or duplicate published ID: {article_id!r}")
        seen.add(article_id)
        row = {key: value or "" for key, value in row.items()}
        row["ID"], row["Headline"] = article_id, headline
        rows.append(row)
    paths = set()
    for row in rows:
        slug = row.get("Slug", "").strip()
        if slug and not SLUG.fullmatch(slug):
            raise ValueError(f"Invalid article slug: {slug!r}")
        row["Slug"] = slug
        path = article_path(row)
        if path in paths:
            raise ValueError(f"Duplicate article path: {path}")
        paths.add(path)
    return sorted(rows, key=lambda r: float(r["ID"]), reverse=True)

def article_path(article):
    return f'/articles/{article.get("Slug") or article["ID"]}.html'

def image_url(site, article):
    filename = article.get("Image", "").strip()
    if not filename or filename in {".", ".."} or "/" in filename or "\\" in filename:
        return ""
    if not (site / "images" / filename).is_file():
        return ""
    return "/images/" + quote(filename, safe="")

def photo(site, article, classname, eager=False):
    src = image_url(site, article)
    if not src:
        return ""
    loading = "eager" if eager else "lazy"
    return f'<img class="{classname}" alt="{esc(article.get("ImageAlt"))}" src="{esc(src)}" decoding="async" loading="{loading}">'

def card(site, article, feature=False, eager=False):
    href = article_path(article)
    img = photo(site, article, "story-image", eager)
    photo_link = f'<a href="{href}" aria-label="Read {esc(article["Headline"])}">{img}</a>' if img else ""
    credit = " · ".join(v for v in [article["Section"], article["Byline"]] if v)
    cls = ' class="feature"' if feature else ""
    return f'<article{cls}>{photo_link}<h2><a href="{href}">{esc(article["Headline"])}</a></h2><p>{esc(credit)}</p><p>{esc(article["Summary"])}</p></article>'

def clean_metadata(value, limit):
    value = " ".join(value.split())
    if len(value) <= limit:
        return value
    return value[:limit-1].rsplit(" ", 1)[0] + "…"

def verified_date(value):
    # Preserve known dates; require an explicit timezone for timestamps.
    try:
        value = value.strip()
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
            return date.fromisoformat(value).isoformat()
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})", value):
            return ""
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed.astimezone(timezone.utc).isoformat()
    except (ValueError, AttributeError, OverflowError):
        return ""

def local_date(value):
    if "T" in value:
        return datetime.fromisoformat(value).astimezone(ZoneInfo("Europe/London")).date()
    return date.fromisoformat(value)

def publication_dates(article):
    published = verified_date(article.get("Published Date", ""))
    modified = verified_date(article.get("Modified Date", ""))
    if not published or (modified and (
        (datetime.fromisoformat(modified) < datetime.fromisoformat(published))
        if "T" in published and "T" in modified
        else local_date(modified) < local_date(published)
    )):
        modified = ""
    return published, modified

def render_detail(site, template, article, profiles=None):
    profiles = profiles or {}
    url = ORIGIN + article_path(article)
    seo_title = (article.get("SEO Title") or article["Headline"]).strip()
    title = seo_title + " | Beyond Westminster"
    description = clean_metadata(article.get("SEO Description") or article["Summary"] or article["Body"], 160)
    published, modified = publication_dates(article)
    metadata = (
        f'<title>{esc(title)}</title>\n'
        f'  <meta name="description" content="{esc(description)}">\n'
        f'  <link rel="canonical" href="{url}">\n'
        f'  <meta property="og:type" content="article">\n'
        f'  <meta property="og:site_name" content="Beyond Westminster">\n'
        f'  <meta property="og:title" content="{esc(article["Headline"])}">\n'
        f'  <meta property="og:description" content="{esc(description)}">\n'
        f'  <meta property="og:url" content="{url}">\n'
        f'  <meta name="twitter:title" content="{esc(article["Headline"])}">\n'
        f'  <meta name="twitter:description" content="{esc(description)}">'
    )
    image = image_url(site, article)
    if image:
        metadata += f'\n  <meta property="og:image" content="{ORIGIN + esc(image)}">\n  <meta name="twitter:image" content="{ORIGIN + esc(image)}">'
    metadata += '\n  <meta name="twitter:card" content="' + ("summary_large_image" if image else "summary") + '">'
    structured = {
        "@context": "https://schema.org", "@type": "NewsArticle",
        "headline": article["Headline"], "description": description,
        "mainEntityOfPage": {"@type": "WebPage", "@id": url},
        "url": url, "inLanguage": "en-GB", "articleSection": article["Section"],
        "publisher": {"@type": "Organization", "name": "Beyond Westminster", "url": ORIGIN + "/"}
    }
    if article["Byline"]:
        authors = [name.strip() for name in article["Byline"].split(",") if name.strip()]
        structured["author"] = [
            {"@type": "Person", "name": name, "url": ORIGIN + profile_path(p)}
            if p else {"@type": "Organization" if re.search(r"\bteam\b|Beyond Westminster", name, re.I) else "Person", "name": name}
            for name, p in matched_authors(article, profiles)
        ]
    for key, prop, value in [("datePublished", "article:published_time", published), ("dateModified", "article:modified_time", modified)]:
        if "T" in value:
            structured[key] = value
            metadata += f'\n  <meta property="{prop}" content="{value}">'
    if image:
        structured["image"] = [ORIGIN + image]
    breadcrumbs = {"@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Home", "item": ORIGIN + "/"},
        {"@type": "ListItem", "position": 2, "name": "Articles", "item": ORIGIN + "/articles.html"},
        {"@type": "ListItem", "position": 3, "name": article["Headline"], "item": url}
    ]}
    structured = {"@context": "https://schema.org", "@graph": [structured, breadcrumbs]}
    structured["@graph"][0].pop("@context", None)
    # Escape script delimiters even when the published prose contains markup.
    data = json.dumps(structured, ensure_ascii=False).replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
    metadata += f'\n  <script type="application/ld+json">{data}</script>'
    old_metadata = ('<title>Article | Beyond Westminster</title>\n'
                    '  <meta name="description" content="Read political journalism and youth perspectives from Beyond Westminster.">\n'
                    '  <meta property="og:type" content="article">\n'
                    '  <meta property="og:site_name" content="Beyond Westminster">\n'
                    '  <meta name="twitter:card" content="summary">')
    text = replace_once(template, old_metadata, metadata)
    text = replace_once(text, '  <script defer src="./articles.js"></script>\n', "")
    text = replace_once(text, '<p id="status" role="status">Loading article…</p>', "")
    text = replace_once(text, '<article id="article-detail" hidden>', '<article id="article-detail">')
    for tag, field in [("p", "section"), ("h1", "headline"), ("p", "summary"), ("p", "byline"), ("div", "body")]:
        value = article[field.capitalize()]
        markup = byline_html(article, profiles) if field == "byline" else esc(value)
        marker = f'<{tag} id="{field}"></{tag}>'
        text = replace_once(text, marker, f'<{tag} id="{field}">{markup}</{tag}>')
    if published:
        date_markup = f'<p class="bw-reading-time">Published <time datetime="{published}">{local_date(published).strftime("%d %B %Y")}</time>'
        if modified and modified != published:
            date_markup += f' · Updated <time datetime="{modified}">{local_date(modified).strftime("%d %B %Y")}</time>'
        text = text.replace('<div id="body">', date_markup + '</p><div id="body">', 1)
    image_markup = photo(site, article, "lead-image", True)
    if image_markup:
        image_markup = image_markup.replace("<img ", '<img id="lead-image" ', 1)
        if article.get("ImageCredit", "").strip():
            image_markup += f'<small>Image: {esc(article["ImageCredit"])}</small>'
    text = replace_once(text, '<img id="lead-image" class="lead-image" alt="" hidden>', image_markup)
    # The same HTML template is now one directory deeper; preserve all root links.
    text = replace_once(text, '<a href="./articles.html">← All articles</a>', '<nav aria-label="Breadcrumb" style="grid-column:1/-1"><a href="/">Home</a> / <a href="/articles.html">Articles</a></nav>')
    return text.replace('href="./', 'href="/').replace('src="./', 'src="/')

def write_sitemap(site, articles):
    path = site / "sitemap.xml"
    root = ET.parse(path).getroot()
    for node in list(root):
        loc = node.find(f"{{{NS}}}loc")
        if loc is not None and (loc.text or "").startswith((ORIGIN + "/article.html?", ORIGIN + "/articles/")):
            root.remove(node)
    for article in articles:
        url = ET.SubElement(root, f"{{{NS}}}url")
        ET.SubElement(url, f"{{{NS}}}loc").text = ORIGIN + article_path(article)
        published, modified = publication_dates(article)
        if published:
            ET.SubElement(url, f"{{{NS}}}lastmod").text = modified or published
    ET.register_namespace("", NS)
    ET.indent(root, space="  ")
    ET.ElementTree(root).write(path, encoding="utf-8", xml_declaration=True)

def build(site, articles, profiles=None):
    profiles = profiles or {}
    detail = (site / "article.html").read_text(encoding="utf-8")
    target = site / "articles"
    target.mkdir(exist_ok=True)
    for article in articles:
        dest = article_path(article)
        (target / Path(dest).name).write_text(render_detail(site, detail, article, profiles), encoding="utf-8")
        if article.get("Slug"):
            canonical = ORIGIN + dest
            redirect = (
                '<!doctype html><html lang="en-GB"><head><meta charset="utf-8">'
                f'<title>Article moved | Beyond Westminster</title><link rel="canonical" href="{canonical}">'
                f'<meta http-equiv="refresh" content="0;url={dest}"></head>'
                f'<body><p>This article has moved. <a href="{dest}">Read the article.</a></p></body></html>'
            )
            (target / (article["ID"] + ".html")).write_text(redirect, encoding="utf-8")
    ids = ",".join(a["ID"] for a in articles)
    paths = esc(json.dumps({a["ID"]: article_path(a) for a in articles}, separators=(",", ":")))
    marker = f'<meta name="bw-static-article-ids" content="{ids}">\n  <meta name="bw-static-article-paths" content="{paths}">'
    # A legacy URL remains readable and gets the corresponding static canonical.
    for filename in ("article.html", "articles.html", "index.html"):
        path = site / filename
        text = path.read_text(encoding="utf-8")
        text = replace_once(text, "</head>", "  " + marker + "\n</head>")
        if filename != "article.html":
            home = filename == "index.html"
            feature = next((a for a in articles if a.get("Status") == "Featured"), articles[0] if articles else None) if home else None
            stories = ([feature] + [a for a in articles if a is not feature][:9]) if feature else articles
            cards = "\n".join(card(site, a, a is feature, i == 0) for i, a in enumerate(stories))
            empty = '<div id="article-list" data-home></div>' if home else '<div id="article-list"></div>'
            text = replace_once(text, empty, empty.replace("></div>", ">" + cards + "</div>"))
            text = replace_once(text, '<p id="status" role="status">Loading articles…</p>', '<p id="status" role="status"></p>' if articles else '<p id="status" role="status">No articles published yet.</p>')
        path.write_text(text, encoding="utf-8")
    write_sitemap(site, articles)
    build_profiles(site, articles, profiles, article_path)
    # Invalidate cached scripts on pages that now have prerendered content.
    for path in site.rglob("*.html"):
        text = path.read_text(encoding="utf-8")
        updated = text.replace("analytics.js?v=20261225-2", "analytics.js?v=20261227-newsletter").replace("style.css?v=20261226-1", "style.css?v=20261227-newsletter").replace('src="./articles.js"', 'src="./articles.js?v=20261227-slugs"')
        if updated != text:
            path.write_text(updated, encoding="utf-8")

    refresh_navigation(site)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--site", type=Path, required=True)
    parser.add_argument("--csv", type=Path, help="Use a local Published CSV for testing.")
    parser.add_argument('--profiles-json', type=Path, help='Use local fictional profile fixture.')
    args = parser.parse_args()
    if args.csv:
        content = args.csv.read_text(encoding="utf-8-sig")
    else:
        req = urllib.request.Request(FEED, headers={"User-Agent": "BeyondWestminsterArticleBuilder/1.0"})
        with urllib.request.urlopen(req, timeout=45) as response:
            content = response.read(15_000_001)
        if len(content) > 15_000_000:
            raise ValueError("Published feed exceeds build size limit")
        content = content.decode("utf-8-sig")
    articles = read_articles(content)
    profiles = load_profiles(args.profiles_json) if args.profiles_json or not args.csv else {}
    build(args.site, articles, profiles)
    print(f"Generated {len(articles)} crawlable article pages.")

if __name__ == "__main__":
    main()
