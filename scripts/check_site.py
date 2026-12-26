#!/usr/bin/env python3
"""Check bilingual structure, internal links, diagram pairs, and secret-like text."""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOCS = [
    "aws-vpc-networking.md",
    "ecs-and-app-runner.md",
    "rds-vs-dynamodb.md",
    "sts-sqs-sns-eventbridge.md",
    "iam-role-and-policy.md",
    "aws-cost-model.md",
]
GUIDES = {"credentials", "s3", "connectivity", "bill", "bill/ja"}
SECRET_PATTERNS = {
    "AWS access key": re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b"),
    "GitHub token": re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b|github_pat_[A-Za-z0-9_]{30,}"),
    "private key": re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
    "Slack token": re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{20,}\b"),
    "Google API key": re.compile(r"\bAIza[0-9A-Za-z_-]{30,}\b"),
}

errors: list[str] = []


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def numbered_headings(text: str) -> list[str]:
    headings = []
    for title in re.findall(r"^#{1,6}\s+(.+)$", text, flags=re.MULTILINE):
        match = re.match(r"(\d+(?:\.\d+)?)\.?\s", title)
        if match:
            headings.append(match.group(1))
    return headings


def slug(title: str) -> str:
    title = title.strip().lower().replace("`", "")
    title = re.sub(r"[^\w\- ]", "", title, flags=re.UNICODE)
    # GitHub Pages turns every space into its own hyphen: "EC2 / ECS" -> "ec2--ecs".
    return title.replace(" ", "-")


def anchors(path: Path) -> set[str]:
    if not path.exists() or path.suffix not in {".md", ".html"}:
        return set()
    text = read(path)
    result = {slug(title) for title in re.findall(r"^#{1,6}\s+(.+)$", text, flags=re.MULTILINE)}
    result.update(re.findall(r'id="([^"]+)"', text))
    return result


# English/Japanese notes must keep the same numbered structure.
for name in DOCS:
    en = ROOT / "docs" / name
    ja = ROOT / "docs" / "ja" / name
    for path in (en, ja):
        if not path.exists():
            errors.append(f"missing note: {path.relative_to(ROOT)}")
    if en.exists() and ja.exists():
        en_headings = numbered_headings(read(en))
        ja_headings = numbered_headings(read(ja))
        if en_headings != ja_headings:
            errors.append(
                f"numbered heading mismatch for {name}: "
                f"en-only={sorted(set(en_headings) - set(ja_headings))}, "
                f"ja-only={sorted(set(ja_headings) - set(en_headings))}"
            )

# Every diagram needs both language variants.
for svg in sorted((ROOT / "docs" / "assets").glob("*.svg")):
    if not (ROOT / "docs" / "assets" / "ja" / svg.name).exists():
        errors.append(f"missing Japanese diagram: docs/assets/ja/{svg.name}")
for svg in sorted((ROOT / "docs" / "assets" / "ja").glob("*.svg")):
    if not (ROOT / "docs" / "assets" / svg.name).exists():
        errors.append(f"missing English diagram: docs/assets/{svg.name}")

# Internal Markdown links, HTML links, and Jekyll relative_url assets.
text_files = [
    path
    for path in ROOT.rglob("*")
    if path.is_file()
    and path.suffix in {".md", ".html", ".yml", ".yaml", ".js", ".css"}
    and not {".git", "_site", "dist", "node_modules"} & set(path.parts)
    # The guides are apps with checks of their own; only their overviews are read here.
    and (path.relative_to(ROOT).parts[0] != "guides" or path.name.startswith("README"))
]
for path in text_files:
    text = read(path)
    targets = re.findall(r"\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)", text)
    targets += re.findall(r"(?:href|src)=\"([^\"]+)\"", text)
    targets += re.findall(r"\{\{\s*'(/[^']+)'\s*\|\s*relative_url\s*\}\}", text)
    for target in targets:
        if target.startswith(("http://", "https://", "mailto:", "data:", "{{", "{%")):
            continue
        raw_path, _, fragment = target.partition("#")
        if raw_path:
            if raw_path.strip("/") in GUIDES:
                if not (ROOT / "guides" / raw_path.strip("/")).is_dir():
                    errors.append(f"{path.relative_to(ROOT)}: missing guide {target}")
                continue
            if raw_path.startswith("/"):
                candidate = ROOT / raw_path.lstrip("/")
                # Published Japanese pages live under /ja/docs/, sources under docs/ja/.
                if raw_path.startswith("/ja/docs/") and raw_path.endswith(".html"):
                    candidate = ROOT / "docs" / "ja" / (Path(raw_path).stem + ".md")
                elif raw_path.startswith("/docs/") and raw_path.endswith(".html"):
                    candidate = ROOT / "docs" / (Path(raw_path).stem + ".md")
                elif raw_path in {"/", "/ja/"}:
                    candidate = ROOT / ("ja/index.html" if raw_path == "/ja/" else "index.html")
            else:
                candidate = (path.parent / raw_path).resolve()
                try:
                    candidate.relative_to(ROOT.resolve())
                except ValueError:
                    errors.append(f"{path.relative_to(ROOT)}: link escapes repository: {target}")
                    continue
            if not candidate.exists():
                errors.append(f"{path.relative_to(ROOT)}: missing link target {target}")
                continue
        else:
            candidate = path
        if "{" in fragment:  # filled in by Liquid at build time
            continue
        if fragment and candidate.suffix in {".md", ".html"} and fragment not in anchors(candidate):
            errors.append(f"{path.relative_to(ROOT)}: missing anchor {target}")

# This repository is public; block obvious credential material.
for path in text_files:
    text = read(path)
    for label, pattern in SECRET_PATTERNS.items():
        if pattern.search(text):
            errors.append(f"{path.relative_to(ROOT)}: possible {label}")

if errors:
    print("Site checks failed:")
    for error in errors:
        print(f"- {error}")
    sys.exit(1)

print("Site checks passed.")
