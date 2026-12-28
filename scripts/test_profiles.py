"""Fictional profile tests; never contact production membership data."""
import json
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
