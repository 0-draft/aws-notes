---
layout: default
title: STS, SQS, SNS, and EventBridge
permalink: /docs/sts-sqs-sns-eventbridge.html
lang: en
ja_url: /ja/docs/sts-sqs-sns-eventbridge.html
---

# STS, SQS, SNS, and EventBridge

This note separates temporary credentials, queued work, notification fan-out, and event routing. The names are easy to mix up because SNS and EventBridge overlap in what they can deliver.

## 0. Quick distinction

> **STS issues credentials; SQS holds a queue; SNS is a loudspeaker; EventBridge routes events.**

SNS is centered on distributing a publication and can filter subscriptions. EventBridge is centered on matching event content to rules and can also fan out. “Distribute” and “route” are different emphases, not mutually exclusive capabilities.

<figure tabindex="0"><img src="{{ '/docs/assets/event-delivery.svg' | relative_url }}" alt="Event delivery and identity services"><figcaption>Delivery and identity belong to separate layers.</figcaption></figure>

## Contents

- [0. Quick distinction](#0-quick-distinction)
- [1. Service roles](#1-service-roles)
- [2. STS](#2-sts)
- [3. SQS](#3-sqs)
- [4. Publish/subscribe](#4-publishsubscribe)
- [5. SNS](#5-sns)
- [6. EventBridge](#6-eventbridge)
- [7. SNS and EventBridge compared](#7-sns-and-eventbridge-compared)
- [8. Selection guide](#8-selection-guide)
- [9. Common combinations](#9-common-combinations)
- [10. Operational notes](#10-operational-notes)
- [11. Official documentation](#11-official-documentation)

## 1. Service roles

```text
STS          Issues temporary credentials.
SQS          Holds work for later processing.
SNS          Delivers one publication to multiple subscribers.
EventBridge  Examines events and routes matches through rules.
```

STS belongs to identity. SQS, SNS, and EventBridge are messaging and event services.

## 2. STS

AWS Security Token Service is commonly used to assume an IAM role and obtain temporary AWS credentials:

```text
ECS task → STS AssumeRole → access key + secret + session token → S3 or DynamoDB
```

STS supports flows that consume an external identity token, such as `AssumeRoleWithWebIdentity`. AWS also documents `GetWebIdentityToken`, which issues a JWT from AWS for an external verifier. It is important to distinguish the direction of the token flow.

### 2.1 Check the direction

```text
Into AWS:
  external identity provider token
    → STS AssumeRoleWithWebIdentity
    → temporary credentials for an IAM role

From AWS:
  AWS role credentials
    → STS GetWebIdentityToken
    → AWS-issued JWT
    → external service
```

Both directions may be described using the words “web identity token.” Check issuer, verifier, subject (`sub`), and audience (`aud`) rather than inferring the flow from the operation’s name. `GetWebIdentityToken` is generally available, but outbound identity federation must first be enabled for the account. Only the JWT-SVIDs it can issue for workload identities belong to a preview.

In authentication and authorization terms, STS is the component for delegation and temporary credential issuance.

## 3. SQS

Amazon SQS is a work queue that decouples the producer from the worker.

```text
API → SQS → worker
       [job A] [job B] [job C]
```

If a worker stops, messages remain in the queue. If processing falls behind, the queue grows and workers can be scaled to catch up.

### 3.1 Receiving messages

SQS is normally pull-based: a worker requests messages from the queue. A received message becomes temporarily invisible to other consumers for its visibility timeout. The worker deletes it after successful processing. If it fails and does not delete the message, it can become visible again after the timeout.

### 3.2 Delivery guarantees and failure handling

- Standard queues provide at-least-once delivery, so the same job can arrive more than once. Make processing idempotent.
- Standard queues do not guarantee ordering. FIFO queues preserve ordering within message groups and support deduplication over a five-minute deduplication interval.
- FIFO deduplication does not make arbitrary application-side effects exactly once if a consumer fails after performing an effect. Make retries safe.
- Messages that repeatedly fail can be sent to a dead-letter queue for investigation and controlled redrive.

SQS is a place to retain and line up work for later processing.

## 4. Publish/subscribe

Publish/subscribe (Pub/Sub) is a messaging pattern, not a product name. A publisher sends to a topic or intermediary; subscribers register interest. The intermediary means the publisher does not need to know every subscriber or how many there are.

With direct API calls, an order service must know every recipient:

```text
Order service → inventory API
Order service → email API
Order service → analytics API
```

With Pub/Sub, the service publishes once and subscribers can be added independently:

```text
Order service → topic → inventory
                      → email
                      → analytics
```

### 4.1 Pull or push?

The defining idea is that publishers do not directly know subscribers. Whether subscribers pull or receive pushed deliveries depends on the implementation.

| System | Delivery behavior |
| --- | --- |
| SNS | Pushes to subscribers |
| Kafka | Subscribers read a topic log |
| Redis Pub/Sub | Sends to current subscribers; messages are not retained for later listeners |

## 5. SNS

Amazon Simple Notification Service (SNS) is an AWS Pub/Sub service. It distributes one publication to multiple subscribers.

```text
Order completed
  → SNS topic
      → SQS: inventory processing
      → Lambda: send email
      → HTTPS endpoint: external notification
```

If SQS is “one worker handles a unit of queued work,” SNS is “notify all subscribed destinations about an event.”

### 5.1 Push delivery

SNS pushes deliveries; subscribers do not poll the topic. A subscriber registers where notifications should be sent, such as Lambda, SQS, or an HTTPS endpoint.

### 5.2 Combining SNS and SQS

SNS distributes; SQS retains work so a worker can process it at its own pace. For important work, placing SQS behind SNS protects against a consumer being unavailable at delivery time and gives each consumer an independent backlog and retry path.

### 5.3 Subscription filtering

SNS filter policies can restrict which messages each subscription receives. Filtering is useful for fan-out, but SNS is not usually a complex routing control plane. Keep authorization and validation in the receiving application as well.

## 6. EventBridge

Amazon EventBridge is an event router. It examines event contents and sends matching events to targets.

```text
Event: order.completed, amount = 10000
  → rule: amount >= 10000
  → Lambda / SQS / Step Functions
```

EventBridge can receive AWS service state changes, SaaS events, and events from applications. It is also used for scheduled work, although EventBridge Scheduler is a distinct service for scheduling.

### 6.1 What sits in the middle

```text
SNS
  topic → publisher sends to the topic → subscribers receive the publication
  primary emphasis: distribute a message to subscribers

EventBridge
  event bus + rules → publisher sends an event to the bus → matching targets receive it
  primary emphasis: match event contents and route to targets
```

In brief: SNS publishes to a topic and distributes; EventBridge publishes to a bus and routes through rules.

## 7. SNS and EventBridge compared

Both can fan out and filter. EventBridge can send one event to several targets or route different event patterns to different targets. SNS subscription filter policies can select messages for each subscriber.

Their surrounding features and primary models differ:

| SNS | EventBridge |
| --- | --- |
| High-volume fan-out | AWS service state changes and application events |
| Mobile push, SMS, and email notifications | Rule matching against event fields |
| Topic-centered distribution | Event bus and rule-centered routing |
| Subscription filtering | Archive and replay, input transformation, SaaS and cross-account event integration |

For an ordinary application event, either service may work. Choose by the event sources, routing rules, replay needs, and delivery behavior rather than by the word “Pub/Sub.”

Example: SNS can send the same order-completed notice to inventory, email, and analytics subscribers. EventBridge can route high-value orders to a review Lambda, non-Japan orders to an international-shipping queue, and EC2 state changes to a monitoring target.

## 8. Selection guide

| Question | Starting point |
| --- | --- |
| Which identity may call an AWS API? | STS and IAM role assumption |
| Must work be retained until a worker processes it? | SQS |
| Must one event be delivered to several subscribers? | SNS |
| Must event content determine the destination? | EventBridge |
| Must AWS service state changes be routed? | EventBridge |
| Is simple high-volume fan-out the main requirement? | SNS |

Separate the questions in order: is this an identity concern, queued work, a notification to several subscribers, or an event whose contents decide its route?

## 9. Common combinations

```text
EventBridge → SQS → worker
  Route by event contents, then retain work for a worker.

SNS → SQS → worker
  Fan out to independent consumers, each with its own queue.

EventBridge → SNS → multiple endpoints
  Match an AWS state change and distribute it as a notification.

Temporary credentials from STS → SQS / SNS / EventBridge API
  Identity and message/event delivery are separate layers.
```

## 10. Operational notes

- Design for duplicates and ordering. Standard SQS queues are at-least-once; make processing idempotent.
- SNS delivery does not prove that a subscriber completed business processing. Use SQS and a dead-letter path when durable downstream processing is required.
- EventBridge rules become difficult to reason about when patterns multiply. Give rules clear names and maintain an explicit event schema.
- STS does not carry messages. It supplies the identity used to call SQS, SNS, or EventBridge APIs.
- Set retries and dead-letter behavior for each target. Delivery settings and limits vary by target service.

## 11. Official documentation

- [STS AssumeRole](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html)
- [Outbound identity federation](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_providers_outbound.html)
- [SQS FIFO exactly-once processing](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/FIFO-queues-exactly-once-processing.html)
- [Amazon SQS visibility timeout](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html)
- [Amazon SNS message filtering](https://docs.aws.amazon.com/sns/latest/dg/sns-message-filtering.html)
- [Amazon EventBridge rules](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rules.html)
