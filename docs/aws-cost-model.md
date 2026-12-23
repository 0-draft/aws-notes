---
layout: default
title: AWS Cost Model
permalink: /docs/aws-cost-model.html
lang: en
ja_url: /ja/docs/aws-cost-model.html
---

# AWS Cost Model

Last reviewed: 2026-12-19

This note breaks AWS cost into capacity, availability, data movement, operations, and commitments, then shows how to build an estimate with visible assumptions.

Prices vary by Region, date, contract, and discount. The figures below are approximate Tokyo Region list prices as of the review date. Recheck the official pricing pages before using them in an estimate.

<figure tabindex="0"><img src="{{ '/docs/assets/cost-structure.svg' | relative_url }}" alt="AWS cost structure"><figcaption>Capacity, availability, data movement, operations, and commitments shape the bill.</figcaption></figure>

## 0. Summary

AWS cost is driven less by a price list than by five structural questions:

1. How much paid capacity sits unused?
2. By what factor does the availability target multiply the design?
3. Where does data move, and how much crosses each boundary?
4. Which operating work is retained in-house and which is purchased as a managed service?
5. How much future usage is committed in exchange for a discount?

EC2, ECS, and EKS can appear to have similar compute rates because they may buy similar processing capacity. Their total cost differs with who owns idle capacity and how many operating components are required.

### Cost structure

```text
Reserved capacity: unit rate × count × hours
Availability:      AZs × environments × replicas and backups
Data movement:     GB × rate at each billed hop
Operations:        self-managed work or managed-service charges
Commitments:       On-Demand / Savings Plans / Spot
```

These multipliers usually matter more than a small difference in a single unit rate. Unused capacity and redundancy can outweigh a 10% price reduction.

### Contents

- [0. Summary](#0-summary)
- [1. Reserved capacity and utilization](#1-reserved-capacity-and-utilization)
- [2. Availability multiplies cost](#2-availability-multiplies-cost)
- [3. Data movement](#3-data-movement)
- [4. Managed services convert operating cost](#4-managed-services-convert-operating-cost)
- [5. Discounts trade flexibility for price](#5-discounts-trade-flexibility-for-price)
- [6. EC2, ECS, and EKS](#6-ec2-ecs-and-eks)
- [7. Network price references](#7-network-price-references)
- [8. Compute price references](#8-compute-price-references)
- [9. Building an estimate](#9-building-an-estimate)
- [10. Official references](#10-official-references)

## 1. Reserved capacity and utilization

EC2, EKS nodes, RDS, and NAT Gateways are billed while they exist, even when idle.

```text
Monthly cost ≈ unit rate × count × running hours
```

An EC2 instance at 10% CPU utilization still costs for all 24 hours it is running. A design that halves the required instance count can save more than a 10% lower instance rate.

Lambda and Fargate sell capacity in smaller units and often have higher rates per unit of capacity:

```text
EC2       Rent a larger block; efficient packing can be cheap; you pay for unused space.
Fargate   Rent per task; no node management or cluster idle capacity; higher unit rate.
Lambda    Rent execution time; good for short, intermittent work; can cost more when always running.
```

AWS sells flexibility as well as compute capacity.

## 2. Availability multiplies cost

Availability requirements multiply the design:

```text
One AZ                  → fixed components in three AZs can approach 3×
Production only         → dev / staging / production multiply environments
Seven-day log retention → one-year retention increases storage and query costs
```

Common fixed-cost multipliers include:

- One NAT Gateway per Availability Zone.
- Interface endpoints deployed in multiple AZs.
- EKS nodes in each AZ.
- Separate clusters, load balancers, and databases per environment.
- Long-lived backups and snapshots.

The availability multiplier can matter more than a small unit-price difference.

## 3. Data movement

Moving data can cost more than storing it. For example, sending 1 GB from a private subnet to the internet may incur NAT Gateway processing, internet data transfer out, and cross-AZ transfer depending on placement.

Network design is also cost design:

- Same-AZ private IP traffic is free or low-cost in many common paths.
- Cross-AZ traffic may be charged.
- Cross-Region traffic is more expensive.
- Internet egress adds transfer charges.
- NAT, Transit Gateway, PrivateLink, and VPC Lattice can each add processing charges.
- Direct Connect charges depend on port capacity and connection type, plus outbound data transfer under pay-as-you-go pricing; provider circuit charges may also apply.

Gateway endpoints for S3 and DynamoDB avoid NAT processing and have no endpoint hourly charge. Interface endpoints have hourly and data-processing charges, but can cost less than NAT for some traffic profiles. Compare the whole path, including endpoint placement and cross-AZ traffic.

## 4. Managed services convert operating cost

RDS, Fargate, EKS, and ElastiCache may have higher unit prices than self-managed EC2. In return, AWS takes on some patching, backup, failover, upgrade, incident recovery, and after-hours work.

A managed service can increase the AWS bill while reducing engineering time and operating risk. Compare it using internal engineering cost and incident responsibilities, not service rates alone.

## 5. Discounts trade flexibility for price

### 5.1 On-Demand

Pay the regular rate and retain the option to stop at any time. This fits development environments and workloads with uncertain usage.

### 5.2 Savings Plans

Commit to a level of eligible usage for one or three years in return for a discount. The committed amount is still payable if it goes unused. Apply commitments to the stable foundation of production usage and model coverage before counting savings.

### 5.3 Spot

Use spare AWS capacity at a lower rate. AWS can reclaim it with short notice. Spot is suited to retryable batch jobs, CI, test environments, and redundant workers. It is not a direct fit for a single production service that cannot tolerate interruption.

```text
On-Demand      Pay for flexibility.
Savings Plans  Commit usage for a discount.
Spot           Accept interruption risk for a discount.
```

## 6. EC2, ECS, and EKS

### 6.1 Required components

An EC2 minimum might include:

```text
EC2, EBS, security group, IAM role
```

In production, the team must also design recovery, deployment, backup, and patching.

An ECS Fargate service commonly includes:

```text
ECS cluster, task definition, ECS service, ECR image,
IAM roles, security groups, and an ALB when public HTTP ingress is needed
```

There are more components than a single EC2 instance, but most are AWS configuration objects. There is no node management and no ECS control-plane cluster charge.

An EKS environment may include:

```text
EKS cluster; node group or Fargate; Deployment / Service / Ingress;
ECR; IAM role or Pod Identity; AWS Load Balancer Controller;
EBS CSI driver; CoreDNS / VPC CNI and other add-ons; logs and metrics
```

The cost depends not only on component count but also on how much of the stack the team operates.

### 6.2 Why EKS is often called expensive

EKS compute rates are not extraordinarily high by themselves. The minimum production-like configuration and surrounding components can be expensive for a small workload.

Approximate Tokyo Region monthly costs for continuously running roughly 2 vCPU and 8 GiB of memory, based on 2026-12-19 rates:

| Configuration | Approximate monthly cost |
| --- | ---: |
| One EC2 `m7i.large` | $95 |
| One x86 ECS Fargate task plus ALB | $124 |
| One node in each of three AZs, EKS cluster, and ALB | $376 |

The EKS example excludes NAT, EBS, logs, monitoring, and add-ons. These are illustrative, not equivalent resilience configurations; align capacity, availability, and included components before comparing.

EKS costs can rise due to:

- The EKS cluster fee.
- A node in each AZ and unused node capacity.
- System pods and DaemonSets.
- Oversized resource requests.
- ALB / NLB, NAT, EBS, logs, and observability.
- Separate clusters for dev, staging, and production.
- Extended Kubernetes version support when upgrades are delayed.
- Engineering time for upgrades, add-ons, ingress, storage, and node operations.

A large shared cluster with many services and high node utilization can make the cluster fee negligible. If existing nodes have spare capacity, the marginal cost of another pod may be close to zero.

A more accurate summary is: **EKS compute is not inherently overpriced; its minimum production footprint and operating components can be heavy for a small workload.**

### 6.3 Kubernetes terminology

```text
Kubernetes Service   Stable entry point for a set of pods.
Ingress              HTTP routing rules by host or path.
Ingress Controller   Component that implements Ingress, for example with an ALB.
NetworkPolicy        Pod-level traffic filtering by labels and namespaces.
```

| Kubernetes | Similar ECS / AWS concept |
| --- | --- |
| Pod | Task |
| Deployment | ECS service |
| Service | Similar to a target group plus internal DNS |
| Ingress | ALB listener rule |
| NetworkPolicy | No direct match; security groups operate at a different boundary |
| ServiceAccount / Pod Identity | Task IAM role |

Kubernetes Service and ECS service have similar names but different roles. A Kubernetes Service is a stable entry point to pods; an ECS service maintains and deploys a set of tasks.

## 7. Network price references

Approximate Tokyo Region rates as of 2026-12-19, assuming 730 hours per month.

### 7.1 Fixed charges

| Component | Approximate rate | Approximate monthly cost |
| --- | ---: | ---: |
| Transit Gateway VPC attachment | $0.07/hour per attachment | $51.10 |
| NAT Gateway | $0.062/hour per AZ | $45.26 |
| Site-to-Site VPN | About $0.048/hour per connection | About $35.04 |
| VPC Lattice service | $0.0325/hour per service | $23.73 |
| ALB / NLB | $0.0243/hour per load balancer | $17.74 |
| Interface endpoint | $0.014/hour per AZ | $10.22 |
| Public IPv4 address | $0.005/hour per address | $3.65 |
| VPC peering | No charge for the connection itself | $0 |
| Gateway endpoint | No endpoint charge | $0 |
| Internet Gateway / route table / security group | No hourly charge | $0 |

ALB and NLB capacity-unit charges are additional.

### 7.2 Data processing and transfer

| Path or service | Approximate rate |
| --- | ---: |
| Internet data transfer out | $0.114/GB |
| Inter-Region transfer | About $0.09/GB depending on destination |
| NAT Gateway processing | $0.062/GB |
| VPC Lattice processing | $0.0325/GB |
| Transit Gateway processing | $0.02/GB |
| PrivateLink processing | From $0.01/GB |
| Cross-AZ traffic | $0.01/GB per direction |
| Same-AZ private IP traffic | Free in many common cases |
| Gateway endpoint | No endpoint processing fee |

Charges can stack. Traffic sent to the internet through NAT can incur both NAT processing and internet transfer charges.

### 7.3 Direct Connect

Pay-as-you-go Direct Connect billing includes port hours and data transfer out (DTO). Port-hour rates depend on capacity and whether the connection is dedicated or hosted. DTO depends on the source AWS Region and Direct Connect location; inbound transfer is $0/GB. Provider circuit and cross-connect charges are separate. AWS also offers flat-rate pricing for eligible dedicated connections: a selected tier covers DTO for specified Region-to-location paths, while port-hour charges still apply. Check the current location, capacity, eligible paths, and billing model before estimating.

## 8. Compute price references

Approximate Tokyo Region costs for continuous use of 2 vCPU and 8 GiB of memory, based on 2026-12-19 rates:

| Option | Approximate hourly rate | Approximate monthly cost |
| --- | ---: | ---: |
| ECS Fargate x86 | $0.145 | $106 |
| EC2 `m7i.large` | $0.1302 | $95 |
| ECS Fargate ARM | $0.127 | $93 |
| EC2 `m8g.large` Graviton | $0.1159 | $85 |

EKS standard support is approximately $0.10/hour per cluster, or $73/month, before node costs. Extended support is approximately $0.60/hour, or $438/month. Delayed upgrades can therefore have a material price impact.

Lambda is billed in GB-seconds. It can be inexpensive for short executions but may cost more than EC2 or Fargate when running continuously.

## 9. Building an estimate

The purpose of an estimate is not to inflate a number; it is to decide who carries uncertainty.

### 9.1 Give a range, not false precision

Instead of `¥800,000 per month`, show a likely range and a traffic scenario, for example:

```text
Typical operation: ¥650,000–¥800,000/month
At twice the traffic: ¥850,000–¥1,050,000/month
```

### 9.2 Put assumptions beside the figures

State whether the system runs 24 hours a day, the AZ count, whether test environments are included, monthly traffic, log retention, Savings Plans coverage, exchange rate, and tax treatment. A number without assumptions will be read differently by different people.

### 9.3 Show the contingency buffer

Do not hide a multiplier in every line item. Show the subtotal and uncertainty separately:

```text
Itemized subtotal:  ¥700,000
Uncertainty buffer: 15%
Total:              ¥805,000
```

This lets reviewers decide whether to retain or reduce the buffer.

### 9.4 Compare minimum and recommended configurations

```text
Minimum:      one AZ, no test environment, seven-day logs
              cheaper, but weaker against AZ failure and operational mistakes

Recommended:  three AZs, test environment, 30-day logs
              more expensive, with a workable availability and operations model
```

When someone says the estimate is too high, turn the conversation into a decision about which availability or operating scope to remove.

### 9.5 Do not count unconfirmed discounts

Do not include Savings Plans, internal discounts, or Spot savings until their conditions are confirmed. If included as a scenario, state the assumptions.

### 9.6 State what makes the bill grow

List likely drivers such as more teams, traffic growth, increased log volume, additional environments, or longer data retention. This separates a faulty estimate from increased usage when the bill rises.

### 9.7 Make the estimate reviewable

```text
Assumptions
Range
Explicit buffer
Items that can be reduced
Conditions that increase cost
```

If an estimate is made artificially low to win approval and is exceeded later, the estimator owns that miss. A range with visible assumptions is more useful from the start.

## 10. Official references

- [AWS Pricing Calculator](https://calculator.aws/)
- [Amazon EKS pricing](https://aws.amazon.com/eks/pricing/)
- [AWS data transfer pricing](https://aws.amazon.com/ec2/pricing/on-demand/#Data_Transfer)
- [AWS Savings Plans](https://aws.amazon.com/savingsplans/)
- [AWS Direct Connect pay-as-you-go pricing](https://aws.amazon.com/directconnect/pricing/pay-as-you-go/)
- [AWS Direct Connect flat-rate pricing](https://aws.amazon.com/directconnect/pricing/flat-rate/)
