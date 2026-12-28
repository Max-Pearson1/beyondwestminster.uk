"""Build author pages exclusively from the consent-checked public projection."""
import base64
import hashlib
import io
import html
import json
import re
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from PIL import Image

ORIGIN = "https://beyondwestminster.uk"
FEED = "https://script.google.com/macros/s/AKfycbx9ORr5b539a_8dLtTVyx-Vzg-Hak9q_l3QUvdBlRmrd37n8flwhtdCW5RRsPTvlE57/exec"
ID = re.compile(r"p-[a-f0-9]{24}\Z")
PHOTO = re.compile(r"images/profile-(p-[a-f0-9]{24})-([a-f0-9]{64})\.jpg\Z")
KEYS = {"id", "name", "role", "department", "bio", "photo", "slug"}
NS = "http://www.sitemaps.org/schemas/sitemap/0.9"

def esc(s):
    return html.escape(s, quote=True)

def validate(data):
    if not isinstance(data, dict) or set(data) != {"profiles"} or not isinstance(data["profiles"], list):
        raise ValueError("Invalid public profile schema")
    result = {}
    for p in data["profiles"]:
        if (not isinstance(p, dict) or set(p) not in (KEYS, KEYS | {"photoData"}) or
                any(not isinstance(v, str) for v in p.values()) or
                not ID.fullmatch(p["id"]) or p["id"] != p["slug"] or p["id"] in result
                or not p["name"].strip() or len(p["name"]) > 200
                or any(len(p[k]) > 300 for k in ("role", "department", "photo"))
                or len(p["bio"]) > 5000 or (p["photo"] and not PHOTO.fullmatch(p["photo"]))):
            raise ValueError("Invalid public profile row")
        # Defence in depth. Never allow private contact fields or obvious contact details.
        if any(re.search(r"@|https?://|(?:\+?\d[\s().-]*){7,}", p[k], re.I)
               for k in ("name", "role", "department", "bio")):
            raise ValueError("Private contact information in profile")
        if p["photo"]:
            photo_bytes(p)
        elif p.get("photoData"):
            raise ValueError("Unexpected photo payload")
        result[p["id"]] = p
    return result

def load_profiles(path=None):
    try:
        if path:
            raw = Path(path).read_bytes()
        else:
            req = urllib.request.Request(FEED, headers={"User-Agent": "BeyondWestminsterProfileBuilder/1.0"})
            with urllib.request.urlopen(req, timeout=45) as response:
                raw = response.read(20_000_001)
        if len(raw) > 20_000_000:
            raise ValueError("Profile feed too large")
        return validate(json.loads(raw))
    except Exception:
        if path:
            raise
        # Fail closed: never reuse an old list or emit response body into build logs.
        print("Public profile feed unavailable; publishing no profiles in this build.")
        return {}

def photo_bytes(p):
    match = PHOTO.fullmatch(p["photo"])
    encoded = p.get("photoData", "")
    if not match or match[1] != p["id"] or not encoded or len(encoded) > 1_400_000:
        raise ValueError("Unapproved profile image")
    try:
        raw = base64.b64decode(encoded, validate=True)
        if len(raw) > 1_000_000 or hashlib.sha256(raw).hexdigest() != match[2]:
            raise ValueError("Photograph fingerprint mismatch")
        with Image.open(io.BytesIO(raw), formats=["JPEG", "PNG"]) as image:
            if not (1 <= image.width <= 2048 and 1 <= image.height <= 2048) or getattr(image, "n_frames", 1) != 1:
                raise ValueError("Invalid photograph dimensions")
            image.verify()
        with Image.open(io.BytesIO(raw), formats=["JPEG", "PNG"]) as image:
            image.load()
            image.thumbnail((448, 448), Image.Resampling.LANCZOS)
            rgba = image.convert("RGBA")
            clean = Image.new("RGB", rgba.size, "white")
            clean.paste(rgba, mask=rgba.getchannel("A"))
            out = io.BytesIO()
            clean.save(out, "JPEG", quality=85, optimize=True)
            return out.getvalue()
    except Exception:
        raise ValueError("Invalid profile photograph") from None

def materialize_photos(site, profiles):
    images = site / "images"
    images.mkdir(exist_ok=True)
    # Only generated, content-addressed author photographs are removed.
    for path in images.glob("profile-p-*.jpg"):
        if PHOTO.fullmatch("images/" + path.name):
            path.unlink()
    for p in profiles.values():
        if p["photo"]:
            (site / p["photo"]).write_bytes(photo_bytes(p))

def profile_path(p):
    return "/team/" + p["slug"] + ".html"

def matched_authors(article, profiles):
    ids = {v.strip() for v in article.get("Author Profile IDs", "").split(",") if ID.fullmatch(v.strip())}
    names = [n.strip() for n in article.get("Byline", "").split(",") if n.strip()]
    result = []
    for name in names:
        matches = [p for pid, p in profiles.items() if pid in ids and p["name"].casefold() == name.casefold()]
        # Even if an ID is selected, ambiguous bylines must not silently link.
        result.append((name, matches[0] if len(matches) == 1 and sum(n.casefold() == name.casefold() for n in names) == 1 else None))
    return result

def byline_html(article, profiles):
    pairs = matched_authors(article, profiles)
    if not any(p for _, p in pairs):
        return "By " + esc(article["Byline"]) if article["Byline"] else ""
    return "By " + ", ".join(
        f'<a href="{profile_path(p)}">{esc(name)}</a>' if p else esc(name) for name, p in pairs)

def picture(site, p):
    photo = p["photo"].lstrip("/")
    if photo and PHOTO.fullmatch(photo) and (site / photo).is_file():
        return f'<img class="bw-profile-photo" src="/{esc(photo)}" alt="{esc(p["name"])}" width="112" height="112" loading="lazy">'
    return ""

def page(title, desc, path, body, structured=None):
    data = ""
    if structured:
        encoded = json.dumps(structured, ensure_ascii=False).replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
        data = f'<script type="application/ld+json">{encoded}</script>'
    return f"""<!doctype html>
<html lang="en-GB"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)} | Beyond Westminster</title>
<meta name="description" content="{esc(desc)}">
<link rel="canonical" href="{ORIGIN + path}">
<link rel="stylesheet" href="/style.css?v=20261227-newsletter">
<style>
.bw-profile-page{{padding:2rem 0 5rem}}
.bw-profile-page h1{{font:500 clamp(2.4rem,6vw,4rem)/1.05 var(--serif);letter-spacing:-.045em;margin:.5rem 0 1rem}}
.bw-profile-grid{{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,17rem),1fr));gap:1rem;margin-top:2rem}}
.bw-profile-card{{border:1px solid var(--rule);padding:1.25rem;border-radius:.5rem;overflow-wrap:anywhere}}
.bw-profile-card h2{{font:500 1.5rem/1.2 var(--serif);margin:.5rem 0}}
.bw-profile-card a:hover,.bw-profile-list a:hover{{color:var(--accent)}}
.bw-profile-photo{{width:112px;height:112px;object-fit:cover;border-radius:50%}}
.bw-profile-hero{{display:flex;gap:1.5rem;align-items:center;flex-wrap:wrap;margin:2rem 0}}
.bw-profile-role{{color:var(--muted);margin:.35rem 0}}
.bw-profile-bio{{max-width:65ch;white-space:pre-wrap;overflow-wrap:anywhere;font:1.2rem/1.65 var(--serif)}}
.bw-profile-list{{list-style:none;padding:0;max-width:65ch}}
.bw-profile-list li{{border-top:1px solid var(--rule);padding:1rem 0}}
</style>{data}
</head><body><header class="site-header"></header>
<main class="bw-profile-page">{body}</main>
<footer class="site-footer"></footer></body></html>"""

def build_profiles(site, articles, profiles, article_path):
    materialize_photos(site, profiles)
    directory = site / "team"
    directory.mkdir(exist_ok=True)
    # Remove only generated opaque profile files. Withdrawal must not leave a stale page.
    for file in directory.glob("p-*.html"):
        if ID.fullmatch(file.stem):
            file.unlink()
    cards = []
    for p in sorted(profiles.values(), key=lambda item: item["name"].casefold()):
        path = profile_path(p)
        role = " · ".join(x for x in (p["role"], p["department"]) if x)
        cards.append(f'<article class="bw-profile-card">{picture(site,p)}<h2><a href="{path}">{esc(p["name"])}</a></h2><p class="bw-profile-role">{esc(role)}</p></article>')
        stories = [a for a in articles if any(q and q["id"] == p["id"] for _,q in matched_authors(a,profiles))]
        listings = "".join(f'<li><a href="{article_path(a)}">{esc(a["Headline"])}</a></li>' for a in stories)
        bio = f'<p class="bw-profile-bio">{esc(p["bio"])}</p>' if p["bio"] else ""
        body = (f'<nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/team/">Our team</a></nav>'
                f'<div class="bw-profile-hero">{picture(site,p)}<div><h1>{esc(p["name"])}</h1><p class="bw-profile-role">{esc(role)}</p></div></div>{bio}'
                '<h2>Articles</h2>' + (f'<ul class="bw-profile-list">{listings}</ul>' if listings else '<p>No linked articles yet.</p>'))
        schema = {"@context":"https://schema.org","@type":"Person","name":p["name"],"url":ORIGIN+path}
        if p["role"]: schema["jobTitle"] = p["role"]
        (directory / (p["slug"]+".html")).write_text(page(p["name"], f'{p["name"]} at Beyond Westminster.', path, body, schema), encoding="utf-8")
    listing = '<div class="bw-profile-grid">' + "".join(cards) + '</div>' if cards else '<p>Public team profiles will appear here as they are approved.</p>'
    (directory/"index.html").write_text(page("Our team", "Meet the people behind Beyond Westminster.", "/team/", '<nav aria-label="Breadcrumb"><a href="/">Home</a> / Our team</nav><h1>Our team</h1><p>Meet the people behind Beyond Westminster. Members choose whether to have a public profile.</p>'+listing), encoding="utf-8")
    sm = site/"sitemap.xml"
    root = ET.parse(sm).getroot()
    for node in list(root):
        loc = node.find(f"{{{NS}}}loc")
        if loc is not None and (loc.text or "").startswith(ORIGIN + "/team/"):
            root.remove(node)
    for path in ["/team/"] + [profile_path(p) for p in profiles.values()]:
        url = ET.SubElement(root, f"{{{NS}}}url")
        ET.SubElement(url, f"{{{NS}}}loc").text = ORIGIN + path
    ET.register_namespace("", NS)
    ET.indent(root, space="  ")
    ET.ElementTree(root).write(sm, encoding="utf-8", xml_declaration=True)
