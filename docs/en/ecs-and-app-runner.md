---
layout: default
title: ECS and App Runner
permalink: /docs/en/ecs-and-app-runner.html
lang: en
ja_url: /ja/docs/ecs-and-app-runner.html
---

# ECS and App Runner

ECS is an orchestration service: a task definition describes a workload, and a service keeps the desired number of tasks running. Fargate supplies serverless compute capacity for those tasks; it is not a separate orchestrator.

<figure><img src="{{ '/docs/assets/ecs-service.svg' | relative_url }}" alt="ECS request path and service control"><figcaption>Service boundaries and request flow.</figcaption></figure>

## 1. ECS building blocks

### Task definitions and services

A task definition records the container images, CPU and memory, ports, environment, logging, volumes, and IAM roles. A task is a running instance of that definition. An ECS service maintains a desired task count, replaces unhealthy tasks, and integrates deployment and load-balancing behavior.

The service is not itself a network entry point. In a typical HTTP deployment, an Application Load Balancer owns listeners and routing rules and forwards requests to service tasks. Security groups, target health checks, and application readiness must agree.

### Fargate and EC2 launch types

With Fargate, AWS manages the underlying server capacity. With the EC2 launch type, the operator manages the cluster instances, capacity, patching, and placement constraints. Both run ECS tasks; the operational boundary and cost model differ.

### Execution role and task role

The **task execution role** is used by the ECS agent for actions such as pulling images and sending logs. The **task role** supplies credentials to application code inside the containers. Give each role only the permissions its caller needs. A permission granted to the execution role does not automatically become available to the application.

## 2. Fargate network reachability

Each Fargate task receives an elastic network interface in the selected subnet and uses the task security groups. A route to a destination is not sufficient by itself: DNS, route tables, network ACLs, security groups, endpoint policies, and the destination policy can all block a request.

For tasks in private subnets, choose an explicit egress design:

| Requirement | Typical path | Checks |
| --- | --- | --- |
| Public internet access | NAT Gateway, or public addressing where appropriate | Default route, NAT availability, egress rules, DNS |
| Private ECR image pull | ECR API and Docker interface endpoints plus S3 gateway endpoint | Endpoint SG, endpoint policy, route table association |
| CloudWatch Logs without NAT | CloudWatch Logs interface endpoint | Private DNS, endpoint SG, task execution role |
| AWS API access | Service endpoint or controlled NAT egress | Service support, DNS, IAM and endpoint policy |

Fargate platform version 1.4.0 and later uses the task ENI for image-pull traffic. ECR image layers are delivered through S3, so an ECR interface endpoint alone does not provide the complete private image-pull path. An `awslogs` task without NAT or an internet gateway also needs a route to the CloudWatch Logs endpoint. [ECR endpoint requirements](https://docs.aws.amazon.com/AmazonECR/latest/userguide/vpc-endpoints.html) and [Fargate task networking](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-task-networking.html) describe the details.

## 3. App Runner and current service direction

App Runner provides a managed path from source code or a container image to an HTTPS application. It reduces infrastructure choices, while ECS exposes more control over networking, deployment, task roles, and service integration.

AWS closed App Runner to new customers on April 30, 2026. Existing customers can continue to use the service, and AWS directs new managed-container deployments toward ECS Express Mode. Confirm current account eligibility and regional availability before making a migration plan. See [App Runner availability](https://docs.aws.amazon.com/apprunner/latest/dg/apprunner-availability-change.html) and the [AWS container service decision guide](https://docs.aws.amazon.com/decision-guides/latest/decision-guides/choosing-aws-container-service.html).

ECS Express Mode creates an ECS service and related infrastructure from a smaller set of inputs. It keeps ECS as the underlying service and offers a simpler provisioning path; it does not remove the need to understand task networking, IAM, health checks, or capacity.

## 4. Migration review

Before moving a workload, record its ingress and egress paths, health-check behavior, secret delivery, persistent data, deployment rollback requirements, and identity boundaries. Then map each dependency to the target service. In particular, validate that private tasks can pull images and emit logs before the application deployment is considered complete.

## 5. Common misconceptions

- **“The ECS service is the endpoint.”** The service manages tasks. A load balancer or another supported discovery mechanism usually provides the client-facing path.
- **“Fargate is another name for ECS.”** ECS schedules tasks; Fargate supplies compute capacity.
- **“The execution role is the application role.”** The execution role serves ECS agent operations. Application SDK calls use the task role.
- **“A private subnet can reach AWS APIs automatically.”** Private placement does not create egress. Add endpoints or a routed egress path and check the associated policies.
- **“App Runner is the default choice for new projects.”** New-customer availability changed in 2026. Check the current AWS guidance and consider ECS Express Mode.

## 6. Official references

- [Amazon ECS task networking options for Fargate](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-task-networking.html)
- [Amazon ECR interface VPC endpoints](https://docs.aws.amazon.com/AmazonECR/latest/userguide/vpc-endpoints.html)
- [Amazon ECS task IAM role](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-iam-roles.html)
- [AWS App Runner availability change](https://docs.aws.amazon.com/apprunner/latest/dg/apprunner-availability-change.html)
