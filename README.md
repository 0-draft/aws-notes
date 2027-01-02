<img src="assets/favicon.png" alt="A smiling cloud giving a thumbs up" width="150" align="right">

# AWS Notes

[日本語](README.ja.md)

Notes on AWS networking, compute, databases, messaging, IAM and cost, with four interactive guides. Read them at <https://0-draft.github.io/aws-notes/>.

The Japanese notes are more detailed. The English notes are a condensed version with the same numbered structure.

## Guides

| Guide | What it answers |
| --- | --- |
| [Credentials](https://0-draft.github.io/aws-notes/credentials/) ([source](guides/credentials/README.md)) | How AWS credentials are issued and how a request is allowed |
| [Connectivity](https://0-draft.github.io/aws-notes/connectivity/) ([source](guides/connectivity/README.md)) | Every way from a corporate network into AWS, and [Direct Connect](https://0-draft.github.io/aws-notes/connectivity/direct-connect/) in detail |
| [S3](https://0-draft.github.io/aws-notes/s3/) ([source](guides/s3/README.md)) | What S3 does, what it costs, and the commands for it |
| [Bill](https://0-draft.github.io/aws-notes/bill/) ([source](guides/bill/README.md)) | Which meter each AWS service charges by, and the trap that goes with it |

They were separate repositories until December 2026: `aws-credentials`, `aws-connectivity`, `aws-s3` and `aws-bill-explained`. Their history stays there.

## Notes

1. [AWS VPC networking](docs/aws-vpc-networking.md): VPC basics, load balancers, peering, Transit Gateway, PrivateLink, endpoints, Direct Connect and troubleshooting
2. [ECS and App Runner](docs/ecs-and-app-runner.md): tasks, services, Fargate, roles and network paths
3. [RDS and DynamoDB](docs/rds-vs-dynamodb.md): choosing between them, key design, replicas and cost
4. [STS, SQS, SNS, and EventBridge](docs/sts-sqs-sns-eventbridge.md): temporary credentials, queues, fan-out and event routing
5. [IAM roles and policies](docs/iam-role-and-policy.md): trust, `iam:PassRole`, ECS task roles and confused deputy protections
6. [AWS cost model](docs/aws-cost-model.md): what drives the bill and how to estimate it

[docs/lookup.md](docs/lookup.md) lists which note to open for a requirement or symptom, and what to check for each connection pattern.

![AWS architecture responsibilities overview](docs/assets/architecture-overview.svg)

Rates in the cost note are dated reference points for Tokyo, not a quote. Check the linked official pricing page before using a number.

## Editing

The repository and the site are public. Check every change for credentials, customer data, internal hostnames and private addresses before pushing.

- Keep the numbered headings the same in both languages. `python3 scripts/check_site.py` checks this, the internal links and the diagram pairs.
- To work on a guide, run `npm ci`, `npm run dev` and `npm run check` in its directory under `guides/`.
- Diagram conventions are in [docs/assets/README.md](docs/assets/README.md).

`ci.yml` deploys `main` to GitHub Pages once the notes and all four guides pass their checks.

To report an error, open an [issue](https://github.com/0-draft/aws-notes/issues) with the AWS page that shows it.

## License

Notes and diagrams: [CC BY 4.0](LICENSE-docs.md). Code: [MIT](LICENSE). Each guide keeps the license files in its own directory. AWS service icons belong to AWS and keep [their own terms](docs/assets/aws-icons/README.md).
