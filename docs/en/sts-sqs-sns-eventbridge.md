---
layout: default
title: STS, SQS, SNS, and EventBridge
permalink: /docs/en/sts-sqs-sns-eventbridge.html
lang: en
ja_url: /ja/docs/sts-sqs-sns-eventbridge.html
---

# STS, SQS, SNS, and EventBridge

These services solve different problems. STS issues temporary credentials or tokens. SQS stores messages for consumers to retrieve. SNS distributes published messages to subscribers. EventBridge routes events using rules and event patterns.

<figure><img src="{{ '/docs/assets/event-delivery.svg' | relative_url }}" alt="Event delivery and identity services"><figcaption>Service boundaries and request flow.</figcaption></figure>

## 1. STS and identity direction

STS is commonly used to obtain temporary AWS credentials by assuming a role. In role assumption, a caller requests credentials for an AWS role and the role trust policy decides whether that caller is trusted. Web identity federation maps an external identity token to an AWS role according to the configured issuer, audience, and subject conditions. Keep the identity provider, token issuer, audience, and direction of trust clear when drawing the flow.

AWS also documents `sts:GetWebIdentityToken` for issuing a JWT-SVID in a preview capability. This is distinct from the familiar flow in which AWS STS consumes an external web identity token. Check the current feature status and supported conditions before using it.

## 2. SQS: a durable work queue

Producers send messages to a queue; consumers poll and receive them. A received message remains in the queue but is temporarily hidden for its visibility timeout. The consumer deletes it after successful processing. If processing fails or the visibility timeout expires, the message can become visible again.

Standard queues provide at-least-once delivery and best-effort ordering. Consumers should be idempotent and handle duplicates. A dead-letter queue can isolate repeatedly failing messages, but its redrive policy and retention need operational review. FIFO queues preserve ordering within message groups and provide deduplication within a five-minute deduplication interval. This does not make arbitrary downstream side effects exactly once: design consumers to safely handle retries.

## 3. SNS: fan-out to subscribers

SNS pushes a published message to subscribed endpoints. A topic can fan out to multiple destinations, including SQS queues. With SNS-to-SQS fan-out, each queue keeps an independent copy for its consumer group, which separates processing pace and retry behavior. Configure topic and queue resource policies so the intended publisher and topic are authorized.

Subscription filter policies can route only messages whose attributes or body match the configured filter. They do not replace authorization or validation inside the receiving application.

## 4. EventBridge: event matching and routing

EventBridge evaluates events against rules and routes matches to targets. It is suited to event-driven integration across AWS services, applications, and supported partner sources. Rules can filter and transform events before delivery. Delivery retry and dead-letter behavior depend on the target and rule configuration; inspect those settings for each integration.

## 5. Choosing a service

| Requirement | Candidate | Reason |
| --- | --- | --- |
| Buffer work until a worker is ready | SQS | The consumer controls polling and processing pace |
| Deliver one publication to several independent consumers | SNS with SQS subscriptions | Each queue has its own backlog and retry path |
| Match events by structured fields and route to targets | EventBridge | Rules provide event filtering and integration routing |
| Obtain short-lived AWS credentials for a workload | STS role assumption | Role trust and permissions define the session |

## 6. Common patterns and checks

- **SQS worker:** set visibility timeout to cover normal processing, extend it for long work where supported, make processing idempotent, and alarm on age of oldest message and DLQ depth.
- **SNS fan-out:** use one queue per independently scaled consumer and verify both topic and queue policies.
- **EventBridge routing:** test event patterns with representative events and configure target retries and dead-letter handling.
- **Role assumption:** scope trust conditions and session permissions, and inspect CloudTrail for the resulting session.

Do not treat delivery as proof that business processing succeeded. Acknowledgment, deletion, retries, side effects, and replay behavior must be part of the application design.

## 7. Official references

- [STS AssumeRole](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html)
- [SQS FIFO exactly-once processing](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/FIFO-queues-exactly-once-processing.html)
- [Amazon SQS visibility timeout](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html)
- [Amazon SNS message filtering](https://docs.aws.amazon.com/sns/latest/dg/sns-message-filtering.html)
- [Amazon EventBridge rules](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rules.html)
