# Development

[日本語](development.ja.md)

## Layout

```text
src/
  domain/          pure TypeScript, knows nothing about Astro or locales
    meter.ts       MeterSet value object
    service-slug.ts  ServiceSlug value object
    service.ts     Service entity; the constructor enforces editorial rules
    catalogue.ts   Catalogue aggregate. Every cross-service query lives here
  infrastructure/
    service-repository.ts   anti-corruption layer over the researched JSON
  lib/
    diagram-layout.ts   SVG geometry, extracted so it can be unit-tested
  data/services/   one JSON file per category, the researched dataset
  content/topics/  long-form deep dives, <lang>/<slug>.mdx
  components/      presentation, including the SVG diagram components
  pages/           routes; English unprefixed, other locales under /<lang>/
scripts/
  check-build.mjs     post-build guards for what a type checker cannot see
  check-sources.mjs   verifies every cited AWS URL still resolves
  check-freshness.mjs  reports records checked too long ago
  merge-services.mjs  folds a research batch into the per-category dataset
```

Service pages are generated from the catalogue, so adding a service only changes data.

`ServiceSlug` exists because research passes disagree about names (`amazon-s3` and `s3`). The repository drops unknown meters instead of throwing, so a new AWS billing shape does not break the build. The editorial rules (sources, checked date, length, no dollar amounts) are enforced in the `Service` constructor. Questions across services, such as what is free, belong in `Catalogue` and not in page templates.

`scripts/check-build.mjs` runs after `npm run build`. It scans the HTML for negative SVG dimensions and `NaN` coordinates, checks that both languages have the same keys, and requires a checked date and a source on every topic. `npm run test:e2e` serves `dist/` under the same `/aws-notes/bill/` path as GitHub Pages.

In diagrams, colour means billed and grey means free. Never rely on colour alone, because the diagrams must also work in greyscale and with a screen reader.

## Keeping records current

- `scripts/check-sources.mjs` checks that every cited AWS page still exists. A page that redirects to its guide index counts as gone.
- `scripts/check-freshness.mjs` reads the `checked` date on each service and article. It warns past 90 days and, with `--strict`, fails past 180. `npm run check` runs it without `--strict`.

[`claims.yml`](../../../.github/workflows/claims.yml) runs both every week and files an issue under the `claims` label, or comments on the open one.

When a record is stale, read the AWS source again before changing the date. When the catalogue changes, read the articles in both languages too: the checks do not read prose.

## Adding a service

Add an object to the matching file in `src/data/services/`:

```json
{
  "slug": "example",
  "name": "AWS Example",
  "category": "compute",
  "meters": ["time", "bytes"],
  "oneLiner": "One sentence a reader can carry away.",
  "trap": "The specific thing people get wrong about this service.",
  "billOn": ["ExampleUsage-Hours"],
  "confidence": "high",
  "sources": ["https://aws.amazon.com/example/pricing/"],
  "checked": "2026-08-04"
}
```

`meters` accepts the old spellings `egress` and `calls` as aliases for `bytes` and `units`; the repository translates them, so research written against the earlier names still lands correctly. Everything else is enforced: the build fails if the slug collides or is not URL-safe, the source is not an AWS-controlled domain, the prose quotes a dollar amount or runs long, or the checked date is missing.

Use `node scripts/merge-services.mjs batch.json` to fold a research batch into the right per-category files without duplicating a slug across two of them.

## Adding a locale

Add it to `LANGS` in `src/i18n/strings.ts`, fill in the string bundle, and create `src/pages/<lang>/`. Three other places also hold the locale list and need updating: the sitemap config in `astro.config.mjs`, `LANGS` in `scripts/check-build.mjs`, and the `og:locale` mapping in `src/layouts/Base.astro`. A test asserts every locale carries the same key set. Pages that exist in only one language grey out in the language switcher rather than linking to a 404.
