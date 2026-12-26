# AWS Notes

AWS networking, compute, data, messaging, identity, and cost notes organized around decisions and operational boundaries. The GitHub Pages guide starts at [0-draft.github.io/aws-notes](https://0-draft.github.io/aws-notes/); switch to [Japanese](https://0-draft.github.io/aws-notes/ja/). The Japanese repository overview is [README.ja.md](README.ja.md).

The repository and Pages site are public. Do not add credentials, customer data, internal addresses, or material that should not be public.

The Japanese notes are currently more detailed; the English notes are a condensed version with the same numbered structure. Keep numbered headings aligned when editing either language.

## One-minute model

> **Transit Gateway is a road; PrivateLink is a service entrance. An interface endpoint is on the consumer side; an NLB fronts the provider service. Direct Connect is the physical path between routers.**

## Interactive guides

Four topics have their own site, built from `guides/` and served under the same address.

| Guide | What it answers |
| --- | --- |
| [Credentials](https://0-draft.github.io/aws-notes/credentials/) ([source](guides/credentials/README.md)) | How AWS credentials are issued and how a request is allowed |
| [Connectivity](https://0-draft.github.io/aws-notes/connectivity/) ([source](guides/connectivity/README.md)) | Every way from a corporate network into AWS, and [Direct Connect](https://0-draft.github.io/aws-notes/connectivity/direct-connect/) in detail |
| [S3](https://0-draft.github.io/aws-notes/s3/) ([source](guides/s3/README.md)) | What S3 does, what it costs, and the commands for it |
| [Bill](https://0-draft.github.io/aws-notes/bill/) ([source](guides/bill/README.md)) | Which meter each AWS service charges by, and the trap that goes with it |

They were separate repositories until December 2026: `aws-credentials`, `aws-connectivity`, `aws-s3` and `aws-bill-explained`. Their history stays there.

## Architecture overview

This overview groups AWS components by responsibility. Individual notes show detailed constraints, paths, and operational checks.

![AWS architecture responsibilities overview](docs/assets/architecture-overview.svg)

Read the system in this order:

```text
Ingress and paths   Who can reach which address, from where?
Runtime             What runs, how many copies, and where?
State               How does the application query and update data?
Async work          Is work queued, fanned out, or routed by event content?
Identity            Which principal can call which API?
Cost                Who owns idle capacity, redundancy, data movement, and operations?
```

## Reading order

1. [AWS VPC networking](docs/aws-vpc-networking.md)
   - VPC, subnets, CIDRs, route tables, security groups, and network ACLs
   - ALB and NLB; peering, Transit Gateway, and PrivateLink
   - Interface and gateway endpoints, VPC Lattice, and shared VPC
   - Direct Connect, VIF, BGP, packet layers, and private on-premises S3 access
   - Build sequences, packet paths, and symptom-led troubleshooting
2. [ECS and App Runner](docs/ecs-and-app-runner.md)
   - Task definitions, tasks, services, and clusters
   - Fargate, task roles, and execution roles
   - App Runner and ECS Express Mode
   - NAT and VPC endpoint paths for Fargate tasks
3. [RDS and DynamoDB](docs/rds-vs-dynamodb.md)
   - SQL queries versus key-designed access patterns
   - Redis comparison, partition keys, Query, Scan, and indexes
   - Read replicas and Multi-AZ standby behavior
   - Cost, operations, and a decision checklist
4. [STS, SQS, SNS, and EventBridge](docs/sts-sqs-sns-eventbridge.md)
   - Temporary credentials, queues, fan-out, and event routing
   - Publish/subscribe and the overlap between SNS and EventBridge
   - Retry, ordering, duplicate delivery, and common combinations
5. [IAM roles and policies](docs/iam-role-and-policy.md)
   - Trust, identity permissions, resource policies, and `iam:PassRole`
   - ECS task roles, `ecs-tasks.amazonaws.com`, and confused deputy protections
   - The difference between an AWS role and workload identity
6. [AWS cost model](docs/aws-cost-model.md)
   - Capacity, availability multipliers, data movement, and managed operations
   - NAT, Transit Gateway, endpoint, and Direct Connect pricing models
   - EC2, ECS, and EKS cost components
   - Regional price references and reviewable estimates

## Chapter map

| Note | Start here | Make a decision | Troubleshoot or review |
| --- | --- | --- | --- |
| [VPC networking](docs/aws-vpc-networking.md) | VPC fundamentals and Direct Connect | Compare connection patterns and representative architectures | Symptom-led checks and common misconceptions |
| [ECS / App Runner](docs/ecs-and-app-runner.md) | Overview and ECS control model | Compare App Runner, Express Mode, and Fargate | Task reachability and role boundaries |
| [RDS / DynamoDB](docs/rds-vs-dynamodb.md) | Data model and query order | Workload examples and decision checklist | Cost, operations, misconceptions |
| [STS / SQS / SNS / EventBridge](docs/sts-sqs-sns-eventbridge.md) | Service roles and identity direction | SNS versus EventBridge and selection guide | Delivery combinations and operational notes |
| [IAM](docs/iam-role-and-policy.md) | Overview, role, and policy fundamentals | Task role, `PassRole`, and trust conditions | Review checklist and misconceptions |
| [Cost](docs/aws-cost-model.md) | Cost drivers | Compute and network cost components | Assumptions, ranges, and buffer |

Each detailed note starts with its purpose and diagram, then moves through fundamentals, choices, examples, common misconceptions, and official references.

## Find a note from a requirement

| Need or symptom | Start with | Check first |
| --- | --- | --- |
| Reach several services in another VPC | [Peering and Transit Gateway](docs/aws-vpc-networking.md) | CIDR overlap, forward and return routes, existing hub |
| Expose one service without routing the whole VPC | [PrivateLink](docs/aws-vpc-networking.md) | NLB, allowed principals, acceptance, consumer endpoint |
| Reach a private AWS address from on premises | [Direct Connect / VPN](docs/aws-vpc-networking.md) | BGP prefixes, redundancy, DNS, return path |
| Access S3 privately from on premises | [S3 endpoint paths](docs/aws-vpc-networking.md) | Endpoint DNS, endpoint policy, IAM and bucket policy |
| DNS works but TCP times out | [Network troubleshooting](docs/aws-vpc-networking.md) | Routes, SG/NACL, listeners, target health, return path |
| A running Fargate task cannot call an AWS API | [Fargate reachability](docs/ecs-and-app-runner.md) | NAT or endpoint, DNS, task SG, IAM role |
| Choose a database for known requests | [RDS / DynamoDB checklist](docs/rds-vs-dynamodb.md) | Access patterns, consistency, transactions, ownership |
| Deliver one event to several consumers | [SNS / EventBridge](docs/sts-sqs-sns-eventbridge.md) | Fan-out or routing, retries, dead-letter handling |
| Determine who can assume a role and what it can do | [IAM role model](docs/iam-role-and-policy.md) | Trust, PassRole, permission and resource policies |
| Explain a higher-than-expected bill | [AWS cost model](docs/aws-cost-model.md) | Runtime, AZ count, NAT/endpoints, transfer, retention |

## Architecture patterns at a glance

| Pattern | Create or configure | Verify before traffic | Keep operating |
| --- | --- | --- | --- |
| Peering | Accept connection; add routes and SG/NACL rules on both sides | Non-overlapping CIDRs, both route directions, DNS requirements | Route ownership and migration trigger as connection count grows |
| Transit Gateway | Attachments, TGW route-table association/propagation, VPC routes | Attachment state, both TGW routes, subnet routes | Central route-change process, segmentation, incident ownership |
| PrivateLink | Provider NLB and endpoint service; principals; consumer interface endpoint | Acceptance, endpoint DNS, security groups on both sides, target health | Consumer lifecycle, approval, capacity, and charges |
| Direct Connect | Connection/VIF, BGP, VGW or DXGW/TGW routing | Prefixes in both directions, DNS, actual redundant-path failover | Circuit/BGP monitoring and recurring failover exercises |

This is a review checklist, not a substitute for environment-specific CIDRs, ports, AZ counts, approvals, or runbooks. See the [VPC networking note](docs/aws-vpc-networking.md) for detailed sequences.

## Diagram standards

The diagrams use current [AWS Architecture Icons](https://aws.amazon.com/architecture/icons/) for actual AWS services, without recoloring the official service artwork. Each diagram limits itself to a small number of related flows, labels the VPC or service boundary, and uses solid arrows for traffic and dashed lines for control relationships. Alt text summarizes the diagram for readers who cannot see it. SVG files are the editable vector sources; AWS icons are embedded so a diagram also works when opened directly. See the [diagram catalog and conventions](docs/assets/README.md) and the [icon package record](docs/assets/aws-icons/README.md).

## Repository structure

```text
.
├── .github/workflows/            Checks, Pages deploy, weekly freshness reports
├── guides/                       Interactive guides, one npm package each
├── scripts/                      Site checks and the freshness report
├── _layouts/default.html         Shared page shell and language switch
├── assets/                       Site CSS, JavaScript, favicon, and touch icon
├── docs/                         English Markdown source pages
│   ├── ja/                       Japanese Markdown versions
│   └── assets/                   AWS icons and architecture SVGs
│       ├── ja/                   Japanese architecture SVGs
│       └── aws-icons/            Official AWS icon files and source record
├── index.html                    English default landing page
├── ja/index.html                 Japanese landing page
├── _config.yml                   Jekyll and Pages configuration
├── README.md                     English repository overview
└── README.ja.md                  Japanese repository overview
```

The Pages source is published through GitHub Actions. Changes to Markdown or assets on `main` are built and deployed by `ci.yml` once the notes and all four guides pass their checks. To work on a guide, run `npm ci`, `npm run dev` and `npm run check` in its directory. Action versions are pinned to reviewed commits; Dependabot checks for updates weekly. Everything in this repository is public.

## Pricing note

Rates in the cost guide are dated reference points for Tokyo, not a quote. AWS prices vary by Region and date. Recheck the linked official pricing source before using a number for a decision.

## Public information

This repository is public to support GitHub Pages. Review every change for secrets, customer information, internal hostnames, private addresses, and operational details before pushing.

## License

Notes and diagrams: [CC BY 4.0](LICENSE-docs.md). Code: [MIT](LICENSE). Each guide keeps the license files in its own directory. AWS service icons belong to AWS and keep [their own terms](docs/assets/aws-icons/README.md).
