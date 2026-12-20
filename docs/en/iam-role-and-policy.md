---
layout: default
title: IAM Roles and Policies
permalink: /docs/en/iam-role-and-policy.html
lang: en
ja_url: /ja/docs/iam-role-and-policy.html
---

# IAM Roles and Policies

An IAM role is an identity with permissions that an authorized principal can assume. Policies describe what actions are allowed or denied and under which conditions. A role is useful only when both the trust relationship and the permission boundary are correct.

<figure><img src="{{ '/docs/assets/iam-role-flow.svg' | relative_url }}" alt="IAM role trust and permission flow"><figcaption>Service boundaries and request flow.</figcaption></figure>

## 1. Trust and permissions are separate

A role has a trust policy (also called the assume-role policy) that identifies who may obtain role credentials. It also has permissions policies that govern what those credentials may do. `sts:AssumeRole` is an API operation; the trust policy is the resource policy evaluated to decide whether the caller may use that operation.

For a cross-account role, the target role must trust the caller, and the caller must also be allowed to call `sts:AssumeRole` on that role. The resulting session permissions are limited by applicable identity policies, session policies, permissions boundaries, and organization controls. An explicit deny takes precedence over an allow.

## 2. Identity and resource policies

Identity-based policies attach to users, groups, or roles. Resource-based policies attach to supported resources and name principals or conditions. For same-account access, an allow from either policy type can grant access in many cases, subject to policy-specific rules and guardrails. Cross-account access generally requires authorization on both sides. Do not reduce policy evaluation to a single universal “union” rule; check the evaluation model for the service and principal type.

## 3. ECS task roles

The ECS task execution role is used by ECS infrastructure for operations such as image pulls and log delivery. The task role is the application identity. ECS makes task-role credentials available to containers, and AWS SDKs can retrieve them through the container credential endpoint. Keep application permissions on the task role and agent permissions on the execution role.

When configuring the trust policy, use `ecs-tasks.amazonaws.com` as the service principal and add confused-deputy protections such as `aws:SourceAccount`. AWS documents that a cluster-specific `aws:SourceArn` condition is not currently supported for this trust relationship; use the documented account-scoped pattern rather than assuming a cluster ARN is enforced.

## 4. `iam:PassRole`

`iam:PassRole` permits a principal to pass a role to an AWS service while creating or updating a resource. It does not itself create a session or grant the caller the role’s permissions. Scope it to specific role ARNs and, where supported, constrain the service with `iam:PassedToService`. Broad `iam:PassRole` access can let a deployment principal create resources that run with a more privileged role.

## 5. Workload identity and application identity

An IAM task role provides AWS credentials to code running in a task. It does not automatically establish an end-user identity or a portable identity across cloud providers. If a workload needs federation to an external system, define the token issuer, audience, subject, lifetime, and trust mapping explicitly. AWS `sts:GetWebIdentityToken` is a distinct capability and is documented as a preview feature; verify its availability and constraints before relying on it.

## 6. Review checklist

1. Identify the principal making the request and the role it intends to assume.
2. Check the role trust policy, including external ID or source conditions where applicable.
3. Check identity policies, resource policies, session policies, permissions boundaries, and organization controls.
4. Confirm that `iam:PassRole` is limited to the intended roles and service.
5. For ECS, separate task execution permissions from application task permissions.
6. Test the actual API call and inspect CloudTrail for the principal and session context.

## 7. Common misconceptions

- **“A trust policy grants permissions.”** It controls who may assume the role; permissions policies govern actions after assumption.
- **“A resource policy is attached inside an identity policy.”** These are separate policy types with different attachment points.
- **“ECS can assume any role attached to a task.”** ECS uses the execution role for agent operations and provides the task role to the application under the task-role mechanism.
- **“A task role is a complete workload identity system.”** It is an AWS authorization identity for task code, not a general identity for users or unrelated services.

## 8. Official references

- [IAM policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html)
- [Amazon ECS task IAM role](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-iam-roles.html)
- [The confused deputy problem](https://docs.aws.amazon.com/IAM/latest/UserGuide/confused-deputy.html)
- [Passing a role to an AWS service](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_passrole.html)
