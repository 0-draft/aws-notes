---
layout: default
title: ECS and App Runner
permalink: /docs/ecs-and-app-runner.html
lang: en
ja_url: /ja/docs/ecs-and-app-runner.html
---

# ECS and App Runner

Last reviewed: 2026-12-20

This note explains how ECS maintains tasks and where App Runner and ECS Express Mode place the operations boundary.

## 0. Overview

> **ECS is a controller that maintains a container desired state. App Runner wraps the entry point, TLS, scaling, and deployment.**

ECS requires explicit task definitions and services. In return, the network, IAM, and ingress boundaries remain visible. App Runner manages more of those details for the operator.

```text
App Runner       A furnished rental: the main facilities are provided.
ECS Express Mode Infrastructure is generated first and can be inspected later.
ECS Fargate      Choose the layout and equipment; AWS manages the servers.
EKS              Operate a general-purpose building platform as well.
```

<figure tabindex="0"><img src="{{ '/docs/assets/ecs-service.svg' | relative_url }}" alt="ECS request path and service control"><figcaption>Solid arrows show requests; the ECS service maintains the task group.</figcaption></figure>

The ECS service is not the request entry point. It is the management unit that keeps a set of tasks in the desired state.

## Contents

- [0. Overview](#0-overview)
- [1. What ECS does](#1-what-ecs-does)
- [2. App Runner and ECS Express Mode](#2-app-runner-and-ecs-express-mode)
- [3. Migration decisions](#3-migration-decisions)
- [4. Common misconceptions](#4-common-misconceptions)
- [5. Official documentation](#5-official-documentation)

## 1. What ECS does

ECS is a controller that reconciles the running containers with a declared desired state. If a service should run three tasks distributed across Availability Zones, ECS replaces failed tasks and coordinates deployments between old and new revisions.

```text
Task definition  What to run: image, CPU, memory, ports, environment, secrets, logs, IAM roles
Task             A running set of containers, similar in scope to a Kubernetes pod
Service          How many tasks to maintain, plus deployment, health, ALB, and scaling settings
Cluster          Logical grouping in which tasks and services are registered
```

The word **service** is easy to confuse. An ECS service maintains tasks; an Application Load Balancer owns the client-facing listener. A typical request path is:

```text
client → ALB → target group → Task A / Task B / Task C
ECS Service → maintains the desired count and replaces failed tasks
```

### 1.1 What a task definition contains

A task definition specifies the container image, CPU and memory, container ports, environment variables, secret references, log configuration, health checks, sidecars, task role, and task execution role. It answers: what runs, with what resources, on which ports, and under which identities?

### 1.2 What a service contains

An ECS service defines the desired task count, subnets and security groups, target group integration, deployment behavior, autoscaling, and placement strategy. It answers: how many tasks should remain healthy, where should they run, and how should they join the load balancer?

This explicit configuration takes effort. It also makes the system boundaries available for design review and troubleshooting.

### 1.3 Fargate is not ECS

Fargate is a compute option for tasks, not another name for ECS.

| ECS on Fargate | ECS on EC2 |
| --- | --- |
| AWS manages the underlying hosts | The operator registers and manages EC2 instances |
| Each task has an ENI and private IP | Tasks use capacity on managed cluster instances |
| Security groups can be assigned to tasks | Instance and task networking depend on the selected mode |
| No host patching or node capacity pool | Host patching and capacity planning remain |
| Less control over packing and unit price | High utilization can reduce cost |

ECS Managed Instances sits between the two. AWS provisions, patches, and replaces EC2 instances in your account, and you can still choose instance types, including GPU, and run privileged containers. You pay the EC2 price plus a management fee. By default several tasks share an instance, so it does not give the per-task isolation of Fargate.

Fargate tasks enter the VPC directly. A task in a private subnet can accept traffic from an ALB security group on only the application port. Private placement does not, however, create egress to ECR, CloudWatch Logs, Secrets Manager, or other AWS services.

### 1.4 Two IAM roles

ECS uses two roles with different callers. Mixing them often gives application code unnecessary permissions.

```text
Task role
  Permissions used by application code, such as reading S3 or writing DynamoDB.

Task execution role
  Permissions used by ECS infrastructure to start the task, such as pulling ECR images,
  delivering CloudWatch logs, and retrieving task-definition secrets.
```

The task role is an AWS identity for the workload. The execution role is used by ECS infrastructure on the workload’s behalf during startup and related operations.

### 1.5 ECS and EKS

EKS connects Kubernetes abstractions to AWS components. ECS connects directly to AWS networking, IAM, and load balancing.

```text
EKS:  Deployment → Service → Ingress → ALB Controller → ALB
      NetworkPolicy, ServiceAccount, and add-on abstractions

ECS:  ECS Service → target group → ALB
      AWS security groups, IAM roles, and CloudWatch integration
```

ECS is not a general Kubernetes platform. It is a relatively thin AWS reconciliation loop for keeping containers running. The concepts behind it are portable: desired state, reconciliation, health checks, identity, network boundaries, and failure domains.

Explain the design in those terms:

- The application runs as stateless containers.
- ECS maintains the desired count and replaces unhealthy tasks.
- The ALB provides a stable entry point and routes to healthy targets.
- Each task role has only the permissions its application needs.
- Fargate is used to avoid host operations, accepting AWS dependency and a different unit cost.

### 1.6 Fargate network reachability

A task in a private subnet does not automatically have routes to ECR, CloudWatch Logs, Secrets Manager, or other AWS APIs. Choose an egress path:

```text
Private-subnet task
  ├─ NAT Gateway to a broad set of external destinations
  └─ VPC endpoints for selected AWS services
```

A NAT Gateway is a general egress path, with processing and possibly cross-AZ charges. Endpoints can narrow access to selected services, but require endpoint hours and processing fees where applicable, plus DNS, endpoint-policy, and security-group configuration. Compare the destination set, AZ design, traffic volume, and operational policy.

For private ECR image pulls, ECR interface endpoints are not enough: image layers are retrieved from S3, so add an S3 gateway endpoint. If `awslogs` must deliver logs without NAT or an internet gateway, add the CloudWatch Logs interface endpoint. Requirements can depend on platform version and dual-stack design; check current [ECR endpoint requirements](https://docs.aws.amazon.com/AmazonECR/latest/userguide/vpc-endpoints.html) and [ECS endpoint guidance](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/vpc-endpoints.html).

When a task fails to start, check ECR authentication, image pulls, the execution role, and the log path. When a running application cannot call an AWS API, check the task role, route, endpoint or NAT, DNS, security groups, and endpoint policy in that order.

## 2. App Runner and ECS Express Mode

App Runner wraps container execution with an HTTPS entry point, TLS, scaling, health checks, and deployment. ECS Fargate asks the team to assemble task definitions, services, ALB, security groups, and IAM roles.

| App Runner | ECS Fargate |
| --- | --- |
| Supply source code or an image and receive an HTTPS URL | Configure task definition, service, ALB, security groups, and IAM roles |
| AWS manages the load balancer, TLS, and scaling details | Tasks enter the VPC and can use fine-grained network controls |
| VPC access uses a VPC connector | Sidecars, multiple containers, and deployment controls are explicit |
| Fewer exposed network and load-balancer settings | More components, with boundaries easier to explain |

App Runner is convenient for quickly deploying a small HTTP API. Its higher abstraction can become restrictive when VPC, account, PrivateLink, security-group, or IAM boundaries need to be designed and inspected.

### 2.1 Current App Runner position

As of 2026-12-19, AWS App Runner has been closed to new customers since 2026-04-30. Existing customers can continue using it and can create services; AWS does not plan new features. AWS recommends Amazon ECS Express Mode as a migration direction. Check current eligibility and guidance before planning a migration.

### 2.2 ECS Express Mode

ECS Express Mode offers an App Runner-like entry point while leaving ECS and the generated ALB resources inspectable. Given a container image and two IAM roles, it provisions an ECS service on Fargate, an Application Load Balancer, autoscaling, networking, HTTPS, and a baseline for logs and monitoring.

Express Mode has no separate additional fee; the generated AWS resources are billed normally. The options form a useful continuum:

```text
App Runner       Simple operation; closed to new customers.
ECS Express Mode Simple starting point with ECS underneath.
ECS on Fargate   Assemble and own the ECS configuration.
```

## 3. Migration decisions

For a migration where requests arrive from another VPC or account, make these boundaries explicit:

```text
Ingress        Internal ALB, or PrivateLink → NLB → ALB
Runtime        ECS tasks in private subnets
Network        Permit only the app port from the ALB security group to tasks
Identity       Separate task role from execution role; grant least privilege
Operations     Give node management to Fargate; ECS owns desired count and deployment
```

App Runner hides some of these decisions. That can help a team launch quickly. ECS is often easier to explain, agree on, and troubleshoot when the network and identity boundaries are central to a migration.

Use the following decision order:

| Requirement | Starting point |
| --- | --- |
| Launch a small HTTP API quickly | Consider ECS Express Mode |
| Design VPC, security-group, IAM, ALB, or PrivateLink boundaries | Assemble ECS on Fargate |
| Need a general-purpose Kubernetes platform and add-on ecosystem | Consider EKS |
| Already operate App Runner services | They do not stop immediately, but avoid treating the service as the default for new customers |

## 4. Common misconceptions

### 4.1 “An ECS service is the endpoint.”

No. It maintains a set of tasks. An ALB or NLB owns the ingress listener.

### 4.2 “Fargate is another name for ECS.”

No. ECS is the controller; Fargate is one place to run tasks. ECS can also use ECS Managed Instances or EC2 capacity that you manage.

### 4.3 “App Runner is a newer, superior version of ECS.”

No. App Runner has a higher abstraction and less control over networking and load-balancer configuration. It is also closed to new customers.

### 4.4 “AWS-specific services make a design impossible to explain.”

Explain desired state, ingress, identity, network boundaries, failure domains, and cost/availability trade-offs. The amount of explicit ECS configuration makes those boundaries visible. Decide what AWS operates and what the team retains as a design responsibility.

## 5. Official documentation

- [AWS App Runner availability change](https://docs.aws.amazon.com/apprunner/latest/dg/apprunner-availability-change.html)
- [Choosing an AWS container service](https://docs.aws.amazon.com/decision-guides/latest/decision-guides/choosing-aws-container-service.html)
- [Amazon ECS task networking options for Fargate](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-task-networking.html)
- [Amazon ECS Managed Instances](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ManagedInstances.html)
- [Amazon ECR interface VPC endpoints](https://docs.aws.amazon.com/AmazonECR/latest/userguide/vpc-endpoints.html)
- [Amazon ECS interface VPC endpoints](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/vpc-endpoints.html)
