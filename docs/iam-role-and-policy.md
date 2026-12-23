---
layout: default
title: IAM Roles and Policies
permalink: /docs/iam-role-and-policy.html
lang: en
ja_url: /ja/docs/iam-role-and-policy.html
---

# IAM Roles and Policies

## 0. Overview

This note separates the conditions for assuming a role, the permissions available after assumption, and permissions attached to the target resource.

> **A role is an identity that can be assumed temporarily. Its trust policy controls who may assume it; its permissions policies define what the resulting session can do.**

```text
Trust policy        May this principal assume the role?
iam:PassRole        May this principal pass the role to an AWS service?
Permissions policy  What may the assumed role do?
```

<figure tabindex="0"><img src="{{ '/docs/assets/iam-role-flow.svg' | relative_url }}" alt="IAM role trust and permission flow"><figcaption>Passing a role and assuming it are separate authorization checks.</figcaption></figure>

## Contents

- [0. Overview](#0-overview)
- [1. Role and policy fundamentals](#1-role-and-policy-fundamentals)
- [2. Trust policies and AssumeRole](#2-trust-policies-and-assumerole)
- [3. Identity-based and resource-based policies](#3-identity-based-and-resource-based-policies)
- [4. ECS task role and `ecs-tasks.amazonaws.com`](#4-ecs-task-role-and-ecs-tasksamazonawscom)
- [5. `iam:PassRole`](#5-iampassrole)
- [6. Confused deputy and source conditions](#6-confused-deputy-and-source-conditions)
- [7. Workload identity is a separate concern](#7-workload-identity-is-a-separate-concern)
- [8. Review checklist](#8-review-checklist)
- [9. Common misconceptions](#9-common-misconceptions)
- [10. Official documentation](#10-official-documentation)

## 1. Role and policy fundamentals

Unlike a long-lived IAM user, an IAM role is a temporary identity assumed by an ECS task, EC2 instance, Lambda function, GitHub Actions workflow, or principal in another account. Policies are JSON documents describing permissions, but their attachment point and purpose differ.

```text
IAM role
  ├─ Trust policy        Who can assume this role?
  └─ Permissions policy  What can an assumed session do?

S3 bucket / SQS queue
  └─ Resource policy     Which principals does this resource accept?
```

At a basic level, an explicit deny rejects a request, and a request with no applicable allow is rejected. An allow can grant access only when no applicable deny blocks it. Real evaluation may also involve a permissions boundary, service control policy (SCP), session policy, VPC endpoint policy, and service-specific rules. First keep the trust decision separate from the post-assumption permission decision.

## 2. Trust policies and AssumeRole

A trust policy is not the `AssumeRole` API. It is the policy that determines whether an assumption request is allowed.

```text
Principal ── sts:AssumeRole ──▶ IAM role
                                  └─ trust policy decides whether to allow
```

A typical ECS trust statement is:

```json
{
  "Effect": "Allow",
  "Principal": { "Service": "ecs-tasks.amazonaws.com" },
  "Action": "sts:AssumeRole"
}
```

The STS operation varies with the authentication method:

| Operation | Use |
| --- | --- |
| `sts:AssumeRole` | An AWS principal or service assumes a role |
| `sts:AssumeRoleWithWebIdentity` | A caller presents an external OIDC identity token |
| `sts:AssumeRoleWithSAML` | A caller presents a SAML assertion |

If the trust policy and any required caller permissions allow the request, STS issues temporary credentials. The trust statement is the entry condition, not the permissions available after entry.

## 3. Identity-based and resource-based policies

An identity-based policy is attached to a role or user and describes what that identity may do. A resource-based policy is attached to a resource such as an S3 bucket or SQS queue and describes which principals the resource accepts. They are separate policies and are evaluated together for a request.

Within one account, an allow from an identity-based or resource-based policy can grant access in many cases, subject to the principal and service-specific evaluation rules and any guardrails. Cross-account requests generally require authorization from both the caller’s side and the resource-owning side. Explicit deny takes precedence. Do not assume that every service applies the same simplified union rule.

The trust policy is technically a resource-based policy attached to an IAM role. Its question is specifically who can call the role assumption operation.

```text
Trust policy              Can this principal enter the role?
Identity-based policy     What may the assumed principal do?
Resource-based policy     Which principals does this resource accept?
```

## 4. ECS task role and `ecs-tasks.amazonaws.com`

`ecs-tasks.amazonaws.com` is an AWS service principal, not a DNS hostname that an application contacts. In a trust policy it means ECS tasks may assume the role under the task-role mechanism.

```text
Task definition selects api-service-role
        ↓
ECS requests the role for the task
        ↓
Trust policy allows ecs-tasks.amazonaws.com
        ↓
STS issues temporary credentials
        ↓
Credentials are made available to the task
```

ECS cannot assume arbitrary roles just because it is ECS. These conditions must align:

1. The role trust policy permits `ecs-tasks.amazonaws.com`.
2. The task definition selects that role as its task role.
3. The person or deployment system creating the task has the required ECS actions and `iam:PassRole` authorization.

ECS assumes the role on behalf of the configured task. The application uses the task role for AWS SDK calls. Keep these permissions separate from the task execution role, which ECS uses for startup actions such as image pulls and log delivery.

The trust policy proves that the ECS task service principal is allowed to assume the role. By itself, it does not identify a particular task as an independently authenticated principal.

## 5. `iam:PassRole`

`iam:PassRole` controls whether a principal may attach or pass a role to an AWS service while creating or updating a resource. It does not itself assume the role or grant the caller the role’s permissions.

A principal with ECS task-creation permissions and broad `iam:PassRole` access may be able to launch a task with a powerful role. Scope the permission to specific role ARNs and, where supported, restrict the destination service:

```json
{
  "Effect": "Allow",
  "Action": "iam:PassRole",
  "Resource": "arn:aws:iam::111122223333:role/api-service-role",
  "Condition": {
    "StringEquals": {
      "iam:PassedToService": "ecs-tasks.amazonaws.com"
    }
  }
}
```

The security concern is not that ECS is all-powerful. A principal allowed to pass a role can use ECS as the mechanism for running a task with that role’s permissions.

## 6. Confused deputy and source conditions

A confused deputy attack occurs when an unprivileged party tricks a more privileged service into acting on its behalf. If an ECS task role trusts only `ecs-tasks.amazonaws.com`, the trust policy recognizes ECS but does not state which account’s resources caused ECS to make the request.

Add request-context conditions such as `aws:SourceAccount` or `aws:SourceArn` where the service supports them. An account-scoped example is:

```json
{
  "Effect": "Allow",
  "Principal": { "Service": "ecs-tasks.amazonaws.com" },
  "Action": "sts:AssumeRole",
  "Condition": {
    "StringEquals": {
      "aws:SourceAccount": "111122223333"
    }
  }
}
```

AWS recommends `aws:SourceAccount` or `aws:SourceArn` protections for ECS task roles. ECS currently does not support restricting this trust condition to a specific cluster ARN; the cluster portion uses a wildcard in the documented pattern. Confirm the current AWS documentation when writing the condition.

Even with these conditions, the statement proves only that the request is from ECS for the specified account context, using a role passed by an authorized principal. It does not independently prove the identity of a specific task.

## 7. Workload identity is a separate concern

An IAM role and workload identity answer different questions:

```text
IAM role          What AWS actions are allowed?
Workload identity Which workload made this request?
```

ECS task credentials carry task context, including the task ARN, which can be used to trace activity in CloudTrail. This provides useful after-the-fact context; it does not mean the role-assumption trust check authenticated an individual task as a distinct external workload identity.

If service-to-service callers must prove a workload identity, a security group or PrivateLink connection is not sufficient. Consider a deliberate identity mechanism such as mTLS or a workload identity system such as SPIFFE, and define issuance, audience, rotation, and authorization rules.

AWS STS provides `sts:GetWebIdentityToken` to issue a short-lived JWT representing an AWS identity. It can issue a JWT-SVID for a role session that carries a workload identity; that JWT-SVID capability is part of IAM workload identity (Preview), rather than the whole API being a preview. The preview covers Amazon EKS and Amazon Bedrock AgentCore, and does not list ECS tasks as supported compute. Review the required account enablement, regional endpoint, and token constraints before relying on it.

## 8. Review checklist

1. Identify the caller and the role it intends to assume.
2. Check the role trust policy and its source, audience, external-ID, or principal conditions.
3. Check identity policies, resource policies, session policies, permissions boundaries, SCPs, and endpoint policies that apply to the request.
4. Scope `iam:PassRole` to intended role ARNs and destination services.
5. In ECS, separate execution-role operations from task-role application permissions.
6. Test the actual API request and inspect CloudTrail principal and session context. If an access-denied error includes an authorization ID, pass it to `GetRequestAuthorizationDetails` to see why the request was denied.
7. If a request needs proof of a specific workload, define workload identity separately from AWS permission scope.

## 9. Common misconceptions

### 9.1 “The trust policy is AssumeRole.”

No. `AssumeRole` is an operation. The trust policy is a condition evaluated to decide whether that operation is allowed.

### 9.2 “A resource policy is inside a permissions policy.”

No. The resource policy is attached separately to the resource and evaluated with the identity-based policy for the API request.

### 9.3 “ECS can assume any attached role.”

No. The trust policy, selected task role, and deployer’s `iam:PassRole` and task-creation permissions must all permit the configuration.

### 9.4 “Separate task roles create workload identity.”

No. Per-service roles reduce permissions. They do not, by themselves, make the trust policy prove which individual task called an external service.

## 10. Official documentation

- [Amazon ECS task IAM role](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-iam-roles.html)
- [The confused deputy problem](https://docs.aws.amazon.com/IAM/latest/UserGuide/confused-deputy.html)
- [IAM JSON policy elements: Principal](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_principal.html)
- [Granting a user permissions to pass a role to an AWS service](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_passrole.html)
- [GetWebIdentityToken API](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetWebIdentityToken.html)
- [Agent and workload identity (Preview)](https://docs.aws.amazon.com/IAM/latest/UserGuide/agent-workload-identity.html)
- [Troubleshoot access denied with an authorization ID](https://docs.aws.amazon.com/IAM/latest/UserGuide/troubleshoot_access-denied-authorization-id.html)
