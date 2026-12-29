# AWS Bill Explained

Part of [AWS Notes](../../README.md). Site: <https://0-draft.github.io/aws-notes/bill/>

[English](README.md) · [日本語](README.ja.md)

A site that shows what each AWS service charges for. Every charge is one of three meters:

| Meter | What it counts                                                               |
| ----- | ---------------------------------------------------------------------------- |
| Time  | Something exists × how long it existed                                       |
| Bytes | Gigabytes leaving, gigabytes handled in the path, gigabytes scanned in place |
| Units | Requests, tokens, pages, characters, recipients, payload slices              |

"Inbound is free" is a rule about data transfer only. CloudWatch ingestion, Firehose intake and NAT Gateway processing are charged by the gigabyte in any direction. A unit is not always one request: SQS bills a 1 MiB call as sixteen requests, and Bedrock counts tokens.

For each service the site names its meters, a common mistake, and the usage type to search for on your own bill. It quotes no dollar rates, because they change and vary by region. Every record cites an AWS page and the date it was checked.

## Commands

```bash
npm install
npm run dev         # local dev server
npm run test        # unit tests
npm run build       # static build into dist/
npm run test:e2e    # opens the built pages in a browser (needs npm run build first)
npm run check       # lint, types, tests, build and the age of each record
```

[docs/development.md](docs/development.md) covers the code layout, adding a service or a language, and keeping the records current.

## Licence

Code is MIT; see [LICENSE](LICENSE). The dataset (`src/data/**/*.json`) and the articles (`src/content/**/*.mdx`) are CC BY 4.0; see [LICENSE-CONTENT](LICENSE-CONTENT).

Unofficial. Not affiliated with Amazon Web Services.
