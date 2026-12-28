"""Fictional profile tests; never contact production membership data."""
import base64
import hashlib
import io
import json
from PIL import Image, PngImagePlugin
import tempfile
import unittest
from pathlib import Path
from build_profiles import validate, matched_authors, byline_html, build_profiles
from build_articles import article_path, render_detail

A = "p-" + "a"*24
B = "p-" + "b"*24
profile = {"id":A,"slug":A,"name":"Fictional","role":"Writer","department":"Editorial","bio":"<script>alert(1)</script>","photo":""}
article = {"ID":"123","Headline":"Fictional article","Byline":"Fictional, Other","Section":"Analysis","Summary":"Summary","Body":"Body","Author Profile IDs":A}

class Profiles(unittest.TestCase):
    def test_explicit_link(self):
        profiles=validate({"profiles":[profile]})
        self.assertIn(f'/team/{A}.html',byline_html(article,profiles))
        self.assertNotIn('/team/',byline_html(dict(article,**{"Author Profile IDs":""}),profiles))
        self.assertNotIn('/team/',byline_html(dict(article,Byline="Fictional Example"),profiles))
        self.assertNotIn('/team/',byline_html(article,{}))
        self.assertNotIn('/team/',byline_html(dict(article,**{"Author Profile IDs":A+","+B}),validate({"profiles":[profile,dict(profile,id=B,slug=B)]})))
    def test_schema(self):
        for p in (dict(profile,email="private@example.invalid"),dict(profile,bio="Contact me at private@example.invalid"),dict(profile,photo="https://example.invalid/image.jpg"),dict(profile,slug="../private")):
            with self.assertRaises(ValueError):
                validate({"profiles":[p]})
    def test_photo_artifact_and_withdrawal(self):
        buf = io.BytesIO()
        meta = PngImagePlugin.PngInfo()
        meta.add_text("private", "fictional metadata")
        Image.new("RGB", (600, 400), "blue").save(buf, "PNG", pnginfo=meta)
        raw = buf.getvalue()
        photo = "images/profile-" + A + "-" + hashlib.sha256(raw).hexdigest() + ".jpg"
        valid = dict(profile, photo=photo, photoData=base64.b64encode(raw).decode())
        for bad in (dict(valid, photoData="bad"), dict(valid, photo=photo.replace(A, B)), dict(valid, photoData=""), dict(valid, photo=""), dict(valid, photo="images/profile-legacy.jpg")):
            with self.assertRaises(ValueError):
                validate({"profiles":[bad]})
        with tempfile.TemporaryDirectory() as tmp:
            site = Path(tmp)
            (site/"sitemap.xml").write_text('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>')
            build_profiles(site, [article], validate({"profiles":[valid]}), article_path)
            with Image.open(site/photo) as im:
                self.assertEqual(im.format, "JPEG")
                self.assertLessEqual(max(im.size), 448)
                self.assertNotIn("private", im.info)
                self.assertFalse(im.getexif())
            self.assertIn(photo, (site/"team"/(A+".html")).read_text())
            build_profiles(site, [article], validate({"profiles":[profile]}), article_path)
            self.assertFalse((site/photo).exists())
            self.assertNotIn(photo, (site/"team"/(A+".html")).read_text())
    def test_static_and_withdrawal(self):
        with tempfile.TemporaryDirectory() as tmp:
            site=Path(tmp)
            (site/"sitemap.xml").write_text('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>')
            profiles=validate({"profiles":[profile]})
            build_profiles(site,[article],profiles,article_path)
            page=(site/"team"/(A+".html")).read_text()
            self.assertIn("&lt;script&gt;",page)
            self.assertIn("/articles/123.html",page)
            self.assertIn(A,(site/"sitemap.xml").read_text())
            build_profiles(site,[article],{},article_path)
            self.assertFalse((site/"team"/(A+".html")).exists())
            self.assertNotIn(A,(site/"sitemap.xml").read_text())
            self.assertNotIn(A,(site/"team/index.html").read_text())

if __name__ == "__main__":
    unittest.main()
