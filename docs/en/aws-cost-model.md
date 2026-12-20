---
layout: default
title: AWS Cost Model
permalink: /docs/en/aws-cost-model.html
lang: en
ja_url: /ja/docs/aws-cost-model.html
---

# AWS Cost Model

Estimate the workload that must run, the availability target it must meet, the data it moves, and the operational work it creates. A service price by itself is not a system estimate. Prices and discounts vary by Region and change over time; validate every estimate against the current AWS pricing pages and the workload’s actual dimensions.

## 1. Capacity, utilization, and availability

Reserved capacity is paid for while it is available, including idle periods. Estimate from measured or forecast peak and average load, then state utilization assumptions. Availability also changes capacity: multi-AZ deployments, failover headroom, replicas, and duplicated network paths add resources. A resilient design should be costed with its failure behavior, not as a single healthy node.

## 2. Data movement

Traffic can incur charges at several boundaries: internet egress, inter-AZ transfer, inter-Region transfer, NAT Gateway processing, load balancers, and interface endpoints. Draw the actual path and count bytes at each billed boundary. A central egress path may simplify controls but add processing and transfer cost; compare it with distributed endpoints or service-specific paths.

## 3. Managed services and operating cost

Managed services shift work from infrastructure operations to service configuration, application integration, and monitoring. Include both service charges and the operational capacity needed to build, secure, and support the system. “Managed” does not mean zero administration or zero recovery work.

## 4. Commitments and variable capacity

On-Demand pricing provides flexibility and is a useful baseline. Savings Plans can reduce eligible compute rates in exchange for a committed hourly spend over a term. Model utilization and commitment coverage before applying savings; an unused commitment still costs money. Spot capacity can lower compute cost for interruptible work, but interruption handling and fallback capacity are part of the design.

## 5. EC2, ECS, and EKS

Compare equivalent workloads and resilience boundaries. An EC2 estimate includes instances, storage, load balancing, networking, and operational ownership. ECS on Fargate includes task vCPU and memory duration, along with networking and related services. EKS includes worker capacity and the EKS cluster fee, plus networking and operational components. A three-node resilient Kubernetes cluster is not directly comparable to one small VM without stating the different capacity and availability assumptions.

## 6. Network and compute estimate structure

| Component | Estimate dimensions |
| --- | --- |
| NAT Gateway | Hours per gateway, processed bytes, AZ placement, and data transfer |
| Interface endpoint | Endpoint hours per AZ and processed data |
| Load balancer | Hours, capacity units or processed bytes, and cross-zone traffic |
| Data transfer | Source, destination, direction, volume, and Region |
| Compute | Instance or task size, count, runtime, scaling range, and purchase model |
| Database | Instance or request capacity, storage, I/O, replicas, backups, and retention |

Use the AWS Pricing Calculator or the service pricing page for current regional values. For EKS, include the cluster fee and note the Kubernetes version support tier; the standard and extended support rates differ. See [Amazon EKS pricing](https://aws.amazon.com/eks/pricing/).

## 7. Produce a reviewable estimate

1. Present a range when traffic, utilization, or architecture is uncertain.
2. Put each assumption beside the number it affects: Region, hours, AZ count, traffic, and retention.
3. Separate baseline resources from explicit contingency capacity.
4. Show a minimum viable configuration and a recommended resilient configuration.
5. Do not include unconfirmed discounts as guaranteed savings.
6. List the drivers that would raise the estimate, such as growth, cross-AZ traffic, or longer retention.
7. Record the date and pricing source so the estimate can be refreshed.

An estimate is useful when another engineer can change one assumption and see which line items move. Keep rates, quantities, and formulas visible rather than presenting only a final total.

## 8. Official references

- [AWS Pricing Calculator](https://calculator.aws/)
- [Amazon EKS pricing](https://aws.amazon.com/eks/pricing/)
- [AWS data transfer pricing](https://aws.amazon.com/ec2/pricing/on-demand/#Data_Transfer)
- [AWS Savings Plans](https://aws.amazon.com/savingsplans/)
