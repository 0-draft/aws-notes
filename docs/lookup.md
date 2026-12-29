# Find a note

[日本語](ja/lookup.md)

## By requirement or symptom

| Need or symptom | Start with | Check first |
| --- | --- | --- |
| Reach several services in another VPC | [Peering and Transit Gateway](aws-vpc-networking.md) | CIDR overlap, forward and return routes, existing hub |
| Expose one service without routing the whole VPC | [PrivateLink](aws-vpc-networking.md) | NLB, allowed principals, acceptance, consumer endpoint |
| Reach a private AWS address from on premises | [Direct Connect / VPN](aws-vpc-networking.md) | BGP prefixes, redundancy, DNS, return path |
| Access S3 privately from on premises | [S3 endpoint paths](aws-vpc-networking.md) | Endpoint DNS, endpoint policy, IAM and bucket policy |
| DNS works but TCP times out | [Network troubleshooting](aws-vpc-networking.md) | Routes, SG/NACL, listeners, target health, return path |
| A running Fargate task cannot call an AWS API | [Fargate reachability](ecs-and-app-runner.md) | NAT or endpoint, DNS, task SG, IAM role |
| Choose a database for known requests | [RDS / DynamoDB checklist](rds-vs-dynamodb.md) | Access patterns, consistency, transactions, ownership |
| Deliver one event to several consumers | [SNS / EventBridge](sts-sqs-sns-eventbridge.md) | Fan-out or routing, retries, dead-letter handling |
| Determine who can assume a role and what it can do | [IAM role model](iam-role-and-policy.md) | Trust, PassRole, permission and resource policies |
| Explain a higher-than-expected bill | [AWS cost model](aws-cost-model.md) | Runtime, AZ count, NAT/endpoints, transfer, retention |

## By chapter

| Note | Start here | Make a decision | Troubleshoot or review |
| --- | --- | --- | --- |
| [VPC networking](aws-vpc-networking.md) | VPC fundamentals and Direct Connect | Compare connection patterns and representative architectures | Symptom-led checks and common misconceptions |
| [ECS / App Runner](ecs-and-app-runner.md) | Overview and ECS control model | Compare App Runner, Express Mode, and Fargate | Task reachability and role boundaries |
| [RDS / DynamoDB](rds-vs-dynamodb.md) | Data model and query order | Workload examples and decision checklist | Cost, operations, misconceptions |
| [STS / SQS / SNS / EventBridge](sts-sqs-sns-eventbridge.md) | Service roles and identity direction | SNS versus EventBridge and selection guide | Delivery combinations and operational notes |
| [IAM](iam-role-and-policy.md) | Overview, role, and policy fundamentals | Task role, `PassRole`, and trust conditions | Review checklist and misconceptions |
| [Cost](aws-cost-model.md) | Cost drivers | Compute and network cost components | Assumptions, ranges, and buffer |

## Checks for each connection pattern

| Pattern | Create or configure | Verify before traffic | Keep operating |
| --- | --- | --- | --- |
| Peering | Accept connection; add routes and SG/NACL rules on both sides | Non-overlapping CIDRs, both route directions, DNS requirements | Route ownership and migration trigger as connection count grows |
| Transit Gateway | Attachments, TGW route-table association/propagation, VPC routes | Attachment state, both TGW routes, subnet routes | Central route-change process, segmentation, incident ownership |
| PrivateLink | Provider NLB and endpoint service; principals; consumer interface endpoint | Acceptance, endpoint DNS, security groups on both sides, target health | Consumer lifecycle, approval, capacity, and charges |
| Direct Connect | Connection/VIF, BGP, VGW or DXGW/TGW routing | Prefixes in both directions, DNS, actual redundant-path failover | Circuit/BGP monitoring and recurring failover exercises |

This is a review checklist. CIDRs, ports, AZ counts and approvals depend on your environment. The [VPC networking note](aws-vpc-networking.md) has the detailed steps.
