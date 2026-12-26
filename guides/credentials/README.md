<!-- markdownlint-disable-next-line MD033 -->
<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/0-draft/.github/main/images/marks/aws-credentials-dark.png"><img alt="" src="https://raw.githubusercontent.com/0-draft/.github/main/images/marks/aws-credentials-light.png" width="96"></picture>

# aws-credentials

Part of [AWS Notes](../../README.md).

AWS credentials, drawn. An interactive, bilingual (English / 日本語) explainer of how AWS credentials are issued and how they are used. Issuance: the AWS Security Token Service's global endpoint and every regional, FIPS, dual-stack and PrivateLink hostname, all 15 STS APIs, every path by which a workload or a person ends up holding temporary credentials, and the policies, limits and errors around them. Use: SigV4 and SigV4a signing computed live in the browser, presigned URLs and bearer API keys.

This repository was called `assume-role` until 2026-11-08, when the former `caller-identity` project (request signing) was merged in.

**Site:** <https://0-draft.github.io/aws-notes/credentials/> ([日本語](https://0-draft.github.io/aws-notes/credentials/?lang=ja))

[日本語の README](README.ja.md)

## What is in it

| # | Chapter | Interactive part |
| --- | --- | --- |
| — | Hero | Pick who is asking (developer, CI job, SAML user, EC2, MFA admin, Organizations admin) and STS prints their credential pass, with a live expiry countdown |
| 1 | Why temporary | Long-term vs temporary keys side by side; leak-window slider |
| 2 | Endpoints | Request router: where a call to `sts.amazonaws.com` or a regional hostname is served, logged and throttled, before and after the April 2025 change; hostname builder for every partition and family; SDK default explorer; board of all 35 commercial Regions |
| 3 | Every API | "What are you holding?" picker over all 15 operations, detail passes with CLI examples, duration ruler, comparison matrix, access-key prefix decoder |
| 4 | Credential paths | Step-through sequence diagrams for EC2, Lambda, ECS, IRSA, Pod Identity, Roles Anywhere, GitHub Actions, Identity Center, `aws login`, SAML, Cognito, AssumeRoot, outbound federation; credential provider chain lab |
| 5 | Signing | Live SigV4 signer (long-term key, the AssumeRole call itself, temporary credentials) showing the canonical request, string to sign, key derivation and signature, with a "break it" panel; presigned URL builder; SigV4a keypair derivation and multi-Region signature; Bedrock API key bearer call |
| 6 | Sessions | Effective-permissions gates, role-chaining builder (1 h cap, transitive tags, source identity), session-token size meter, revoke-sessions timeline |
| 7 | Trust policies | Two-gates lab, GitHub OIDC trust policy evaluator, confused-deputy walkthrough, condition-key catalogue |
| 8 | Logs & limits | Annotated CloudTrail records, 600 RPS quota lab, threat cards and hardening checklist |
| 9 | Errors | Paste an error message and get the cause and the fix |
| 10–11 | Timeline, glossary | STS history 2011–2026, 44 terms in EN/JA |

The research behind every number lives in [`docs/`](docs/README.md), with sources. Facts were checked against AWS documentation, What's New posts, the AWS SDK endpoint data and the GitHub changelog on 2026-11-11; APIs, Regions, quotas and launches were re-checked on 2026-12-24. Where AWS sources disagree, the docs say so.

The Signing chapter runs a real SigV4 and SigV4a implementation in the browser (WebCrypto plus `@noble/curves`). Its tests assert it byte for byte against the signature examples AWS publishes; how that was checked, and an error found in the AWS documentation along the way, is in [`docs/signing/`](docs/signing/README.md). That chapter and its notes came from the former `caller-identity` project, merged in on 2026-11-08.

## Development

Requires Node.js 24.

```bash
npm ci
npm run dev        # http://localhost:5173/aws-notes/credentials/
npm run check      # typecheck, lint, format, markdownlint, tests, build
npm run test:e2e   # real-browser checks (needs: npx playwright install chromium)
```

The source is organized by feature: `src/features/<chapter>/` holds a chapter, its labs and the pure logic behind them, with Vitest tests next to it. Shared UI lives in `src/components/`, navigation data in `src/data/`, and the language switch in `src/i18n/`.

```text
src/
  app/          App shell
  components/   layout (header, footer) and ui primitives (Section, Figure, Sequence, ...)
  features/     one folder per chapter: Section component, labs, model.ts + tests
  hooks/        media-query and active-section hooks
  i18n/         EN/JA language context
  lib/          small shared helpers
docs/           research notes with sources
e2e/            Playwright layout and axe accessibility checks
```

## CI

[`ci.yml`](../../.github/workflows/ci.yml) at the repository root runs every check of this guide before it deploys the whole site. [`freshness.yml`](../../.github/workflows/freshness.yml) lists each week what AWS changed since the last review, in one issue; what it watches here is in [`scripts/freshness/credentials.json`](../../scripts/freshness/credentials.json).

## License

Code is under the [MIT License](./LICENSE). Documentation in `docs/` is under [CC BY 4.0](./LICENSE-docs.md).

## Disclaimer

An independent explainer, not affiliated with or endorsed by Amazon Web Services. All account IDs, keys and tokens shown are fake. AWS changes STS behaviour from time to time; check the linked AWS documentation before you rely on a detail.
