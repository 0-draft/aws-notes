---
layout: default
title: RDS and DynamoDB
permalink: /docs/en/rds-vs-dynamodb.html
lang: en
ja_url: /ja/docs/rds-vs-dynamodb.html
---

# RDS and DynamoDB

Choose a database from the access patterns, consistency needs, and operating model. RDS offers relational tables and SQL. DynamoDB is a managed key-value and document database whose data model is designed around known key-based requests. Neither is a general replacement for the other.

<figure><img src="{{ '/docs/assets/data-choice.svg' | relative_url }}" alt="RDS and DynamoDB access patterns"><figcaption>Service boundaries and request flow.</figcaption></figure>

## 1. Amazon RDS

RDS runs managed relational database engines. Tables, constraints, joins, and transactions support workloads with relationships and query needs that are difficult to enumerate in advance. Scaling commonly involves instance sizing, read replicas, connection management, and engine-specific limits. Multi-AZ deployment provides availability; a traditional single-standby Multi-AZ DB instance uses the standby for failover, not ordinary read traffic. Multi-AZ DB clusters have a different topology and can include readable instances.

RDS fits transactional applications with relational integrity, ad hoc SQL, and existing relational schemas. It requires attention to connection pools, migrations, backups, engine behavior, and capacity.

## 2. DynamoDB

DynamoDB tables are organized around a partition key and optional sort key. A `Query` addresses a partition key and can constrain the sort key. A `Scan` reads across a table or index and is not a substitute for a query plan. Design keys from the requests the application must serve.

Secondary indexes support additional access patterns, with storage and write costs. Strongly consistent reads are available for tables and local secondary indexes in supported regions; global secondary index reads are eventually consistent. Transactions provide coordinated operations within documented limits, while hot partition keys can constrain throughput even when the table has ample aggregate capacity.

On-demand mode removes explicit capacity provisioning but does not remove data-model, latency, quota, or cost considerations. Provisioned mode can be more predictable for stable traffic. TTL expiration is asynchronous: expired items may remain for more than 48 hours. Applications must enforce expiry when correctness or authorization depends on it; TTL deletion is cleanup, not an access-control mechanism.

## 3. Design from requests

Write down the operations before choosing a schema:

| Request | RDS approach | DynamoDB approach |
| --- | --- | --- |
| Read an order and its lines | Join normalized tables or query related tables | Store a retrieval-oriented item collection or use a transaction-aware model |
| List a customer’s recent orders | Indexed SQL query | Customer partition key and time sort key |
| Change related records atomically | SQL transaction | DynamoDB transaction within service limits |
| Run an unplanned analytical query | SQL may support it directly, depending on scale | Often requires a separately designed index or analytics pipeline |

For a session store, DynamoDB can serve predictable key lookups at scale, but the application still needs expiry enforcement and a defined consistency model. For audit events, partition and sort keys should support the required time and tenant queries; long-term analytics may belong in an analytics store rather than repeated scans.

## 4. Cost and operations

RDS cost includes database instance capacity, storage, I/O where applicable, backups, and multi-AZ or replica capacity. DynamoDB cost depends on request capacity or on-demand requests, data storage, indexes, streams, backups, and data transfer. Compare the full workload and resilience target, not only the hourly compute price.

Managed services reduce infrastructure maintenance but do not remove operational work. Monitor latency, throttling, connection saturation, replication or failover, backup recovery, and application retry behavior. Run restore and failover exercises against the service tier actually selected.

## 5. Decision checklist

- Are relationships, joins, and ad hoc queries important?
- Can every high-volume request be expressed using a known partition key and optional sort key?
- What consistency does each read require?
- Can a hot tenant or key dominate traffic?
- What is the recovery objective, and has restore behavior been tested?
- Does the estimate include indexes, replicas, backups, I/O, and data transfer?

## 6. Common misconceptions

- **“DynamoDB has no schema, so it needs no design.”** Key design and access patterns are central to the schema.
- **“DynamoDB can simply be queried like a relational database.”** Query flexibility differs; scans and added indexes have material costs and limits.
- **“RDS cannot scale.”** RDS has several scaling options, each with engine and workload constraints.
- **“DynamoDB cannot run transactions.”** It supports transactions within documented limits.
- **“An RDS Multi-AZ standby is a read replica.”** A single-standby Multi-AZ DB instance uses its standby for failover. Multi-AZ DB clusters have a distinct read-capable topology.
- **“DynamoDB tables live inside a VPC.”** DynamoDB is a regional service. Applications can reach it through a public service endpoint or a VPC endpoint.

## 7. Official references

- [Amazon RDS Multi-AZ deployments](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZ.html)
- [DynamoDB data modeling building blocks](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/data-modeling-blocks.html)
- [DynamoDB read consistency](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.ReadConsistency.html)
- [DynamoDB transactions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transactions.html)
