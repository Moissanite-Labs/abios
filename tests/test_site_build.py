#!/usr/bin/env python3
"""The committed site must match its sources and the bench receipt.

Pages: each site/*.html equals a fresh build of its template, so an edit to a
template, a partial, an asset or a rendered document (SPEC-ABIOS-3.md,
paper/abios.md, docs/REPRODUCE.md) cannot ship without a rebuild.
Data: the totals behind the interactive figures equal the receipt.
Standard library only.
"""
import json
import os
import re
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = os.path.join(ROOT, "site")
sys.path.insert(0, SITE)

import inject_version  # noqa: E402


def read(*parts):
    with open(os.path.join(ROOT, *parts), encoding="utf-8") as fh:
        return fh.read()


def site_data():
    text = read("site", "abios-data.js")
    return json.loads(text[text.index("=") + 1:].rstrip().rstrip(";"))


class SiteBuildTests(unittest.TestCase):
    def test_pages_match_a_fresh_build(self):
        for template in inject_version.templates():
            name = inject_version.output_name(template)
            self.assertEqual(read("site", name), inject_version.build_page(template),
                             "%s is out of date: run python3 site/inject_version.py" % name)

    def test_local_links_resolve(self):
        pages = {inject_version.output_name(t): inject_version.build_page(t)
                 for t in inject_version.templates()}
        ids = {name: set(re.findall(r'\bid="([^"]+)"', text)) for name, text in pages.items()}
        for name, text in pages.items():
            for link in re.findall(r'(?:href|src)="([^"]+)"', text):
                if re.match(r"https?:", link):
                    continue
                path, _, anchor = link.replace("/abios/", "").partition("#")
                path = path.split("?")[0] or ("index.html" if link == "/abios/" else name)
                self.assertTrue(os.path.exists(os.path.join(SITE, path)), "%s -> %s" % (name, link))
                if anchor:
                    self.assertIn(anchor, ids[path], "%s -> %s" % (name, link))

    def test_figures_match_receipt(self):
        data = site_data()
        receipt = json.loads(read("bench", "results", "abios-bench.json"))
        self.assertEqual(data["rules"], receipt["meta"]["refs_decode_rules_tokens"])
        for block in receipt["results"]:
            name = block["transcript"]
            want = {r["label"]: r["total_primary"]["o200k_base"] for r in block["rows"]}
            self.assertEqual({r["label"]: r["total"] for r in data["bench"][name]}, want, name)
            if name in data["curves"]:
                curve = data["curves"][name]
                self.assertEqual(
                    [curve["json"][-1], curve["english"][-1], curve["abios"][-1]],
                    [want["compact JSON"], want["English (lossless)"], want["ABIOS refs"]], name)

    def test_quoted_figures_match_data(self):
        """Numbers written into the copy, next to figures that compute them."""
        data = site_data()
        curve = data["curves"]["lifecycle_40"]

        def crossing(extra):
            return next(i + 1 for i, v in enumerate(curve["abios"]) if v + extra < curve["json"][i])

        self.assertIn("The setup adds %d tokens once" % curve["setup"], read("site", "index.html"))
        self.assertIn("ABIOS passes JSON at message %d instead of %d"
                      % (crossing(data["rules"]), crossing(0)), read("site", "abios.html"))

        def saved(name):
            c = data["curves"][name]
            return round((1 - c["abios"][-1] / c["json"][-1]) * 100)

        self.assertIn("uses %d percent fewer tokens on 40 and %d percent fewer on 200"
                      % (saved("lifecycle_40"), saved("lifecycle_200")), read("site", "abios.html"))


if __name__ == "__main__":
    unittest.main()
