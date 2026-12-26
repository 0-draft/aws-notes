#!/usr/bin/env python3
"""Check that every internal link in the assembled site leads to a file in it."""

from __future__ import annotations

import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

BASE = "/aws-notes/"
ORIGIN = "https://0-draft.github.io"
root = Path(sys.argv[1]).resolve()


class Links(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.found: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.found += [v for k, v in attrs if k in {"href", "src"} and v]


def served(path: str) -> bool:
    file = root / unquote(path.removeprefix(BASE))
    # Pages serves /name from name.html and /name/ from name/index.html.
    return file.is_file() or (file / "index.html").is_file() or file.with_name(file.name + ".html").is_file()


errors: set[str] = set()
pages = sorted(root.rglob("*.html"))
for page in pages:
    where = page.relative_to(root).as_posix()
    parser = Links()
    parser.feed(page.read_text(encoding="utf-8"))
    for link in parser.found:
        url = urlsplit(urljoin(f"{ORIGIN}{BASE}{where}", link))
        if f"{url.scheme}://{url.netloc}" != ORIGIN:
            continue
        if not url.path.startswith(BASE):
            errors.add(f"{where}: leaves the site: {link}")
        elif not served(url.path):
            errors.add(f"{where}: missing {link}")

for guide in ("credentials", "s3", "connectivity", "connectivity/direct-connect", "bill", "bill/ja"):
    if not (root / guide / "index.html").is_file():
        errors.add(f"missing guide: {guide}/")

if errors:
    print("\n".join(sorted(errors)[:50]))
    sys.exit(f"{len(errors)} broken internal links.")
print(f"Built site checks passed ({len(pages)} pages).")
