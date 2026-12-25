#!/usr/bin/env python3
"""Generate sitemap.xml from products.json for Rokia Store on GitHub Pages.

Run from the project root:  python3 tools/generate_sitemap.py
Product URLs use the storefront deep-link format ?p=<id>.
"""
import json
from pathlib import Path
from urllib.parse import quote
from xml.sax.saxutils import escape

BASE = "https://kingmanz2025-byte.github.io/rokia-store/"
ROOT = Path(__file__).resolve().parent.parent


def main() -> None:
    products = json.loads((ROOT / "products.json").read_text(encoding="utf-8"))
    urls = [(BASE, "1.0")]
    seen = set()
    for product in products:
        pid = str(product.get("id") or "").strip()
        if not pid or pid in seen:
            continue
        seen.add(pid)
        urls.append((f"{BASE}?p={quote(pid, safe='')}", "0.8"))

    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ]
    for url, priority in urls:
        lines.extend([
            "  <url>",
            f"    <loc>{escape(url)}</loc>",
            "    <changefreq>weekly</changefreq>",
            f"    <priority>{priority}</priority>",
            "  </url>",
        ])
    lines.append("</urlset>")
    (ROOT / "sitemap.xml").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Wrote sitemap.xml with {len(urls)} URLs ({len(seen)} products)")


if __name__ == "__main__":
    main()
