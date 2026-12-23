---
layout: default
title: RDS and DynamoDB
permalink: /docs/rds-vs-dynamodb.html
lang: en
ja_url: /ja/docs/rds-vs-dynamodb.html
---

# RDS and DynamoDB

Last reviewed: 2026-12-19

## 0. Overview

Choose between RDS and DynamoDB by comparing the data model, query patterns, consistency requirements, and operating responsibility.

> **RDS lets you ask relational questions later with SQL. DynamoDB asks you to design the questions first and retrieve items by key.**

This is more than SQL versus NoSQL. Both systems follow indexes and keys. The difference is who chooses the access path. With RDS, the application declares a result in SQL and the database optimizer selects indexes and joins. With DynamoDB, the application selects keys that encode the access pattern in the physical data layout.

“Design the questions first” means listing what screens and APIs will ask, then choosing keys to serve those requests. Think of keys as the arrangement of shelves. In RDS, orders can be stored relationally and a status index can be added for a new query. In DynamoDB, a shelf organized by user makes that user’s orders easy to retrieve; finding every unshipped order may require a new GSI or an expensive scan.

| Dimension | RDS | DynamoDB |
| --- | --- | --- |
| Underlying service | AWS manages engines such as PostgreSQL and MySQL | AWS-managed distributed key-value and document database |
| Data model | Tables, rows, columns, foreign keys | Tables, items, attributes |
| Queries | SQL joins, aggregation, and conditions | Query centered on a partition key |
| Design order | Normalize entities and relationships | Design keys from access patterns |
| Scaling | Larger instances and read replicas | Horizontal distribution across partitions |
| Transactions | SQL transactions, constraints, and joins | Item transactions with service limits |
| Operating unit | Instance, storage, and connections | Tables, capacity, and indexes |
| Main billing shape | Instance time plus storage | Requests or capacity plus storage and indexes |
| Strong fit | Evolving queries and relationships | Known key-based requests at high scale |

<figure tabindex="0"><img src="{{ '/docs/assets/data-choice.svg' | relative_url }}" alt="RDS and DynamoDB access patterns"><figcaption>RDS lets the database choose a SQL plan; DynamoDB keys encode the planned access pattern.</figcaption></figure>

### 0.1 How Redis differs

DynamoDB resembles Redis in that both can retrieve data by key, but they fill different roles.

| Redis | DynamoDB |
| --- | --- |
| Fast shared memory for cache, session, counter, lock, queue, or ranking | Persistent shared key-value or document data, including authoritative records |
| Useful when data can be regenerated or is short-lived | Useful when data must survive and be shared across hosts |
| Strong operations for data structures such as sorted sets and lists | Managed TTL, backups, replication, and horizontal scaling |
| Very low latency; memory is a primary cost | Higher latency than Redis, with request and storage charges |

RDS stores persistent relational data shared across hosts. It can add query patterns later through SQL and indexes.

Token revocation illustrates the difference. A record such as `token ID → revoked / expires_at` must not disappear before the token expires, because absence might mean “not revoked.” It is a key lookup and can expire after its lifetime, which fits DynamoDB. A session can use Redis if eviction only forces users to sign in again; DynamoDB can serve as a persistent source of truth shared by any number of ECS tasks. For a simple disposable cache, DynamoDB can be heavier than needed.

## Contents

- [0. Overview](#0-overview)
- [1. Amazon RDS](#1-amazon-rds)
- [2. DynamoDB](#2-dynamodb)
- [3. The design order is reversed](#3-the-design-order-is-reversed)
- [4. Examples](#4-examples)
- [5. Cost behavior](#5-cost-behavior)
- [6. Operations](#6-operations)
- [7. Decision checklist](#7-decision-checklist)
- [8. Common misconceptions](#8-common-misconceptions)
- [9. Official documentation](#9-official-documentation)

## 1. Amazon RDS

Amazon Relational Database Service manages established relational engines, including PostgreSQL, MySQL, MariaDB, Oracle, SQL Server, and Db2. Aurora has a similar console and operational experience but different storage and replication internals; treat it as a separate variant when those differences matter.

AWS can handle instance provisioning, operating-system and engine patching, automated backups, snapshots, Multi-AZ failover, monitoring foundations, and some storage expansion. The application team still owns schema and index design, SQL performance, transaction boundaries, connection limits, parameter tuning, slow-query investigation, and data correctness.

RDS reduces server administration; it does not remove database design or SQL operations.

### 1.1 Relational data model

```text
users
  id | name | email
  1  | Ted  | ted@example.com

orders
  id | user_id | total | created_at
  10 | 1       | 3000  | 2026-12-19
  11 | 1       | 5000  | 2026-12-20

order_items
  order_id | product_id | quantity
  10       | 100        | 2
```

Relationships can be followed later with foreign keys and joins. For example:

```sql
SELECT u.name, SUM(o.total)
FROM users u
JOIN orders o ON o.user_id = u.id
WHERE o.created_at >= '2026-12-01'
GROUP BY u.name
ORDER BY SUM(o.total) DESC;
```

The ability to add a new question later is one of RDS’s strengths.

### 1.2 Scaling RDS

RDS commonly scales vertically by moving to a larger instance when CPU, memory, or IOPS become insufficient. Read-heavy systems can add read replicas:

```text
Writes  → primary
Reads   → read replica A
Reads   → read replica B
```

Read replicas replicate asynchronously, so a recent write may not yet be visible. A traditional Multi-AZ DB instance’s standby is a synchronous failover target and does not ordinarily serve read traffic. These are different roles:

```text
Primary       Reads and writes
Standby       Failover; not normally readable
Read replica  Read scaling; may lag behind the primary
```

Multi-AZ DB clusters have a different topology and can include readable instances. Confirm which RDS deployment model is in use before describing its standby/read behavior.

### 1.3 Connecting to RDS

An RDS database is usually placed in a VPC and reached through its endpoint DNS name and private address:

```text
Application → RDS endpoint DNS → private IP:5432 / 3306
            → security group → database instance
```

Access from another VPC requires a network design such as peering, Transit Gateway, or a supported proxy/service pattern. A standard RDS DB instance is not directly published as a PrivateLink endpoint service. PrivateLink can still reach it without an NLB: the database side shares a resource configuration behind a resource gateway, and the consumer creates a resource endpoint. That path is TCP only, and only the consumer side can open connections.

Connections are finite. As application instances and pods increase, connection counts increase. Use pooling or consider RDS Proxy where the workload needs it.

### 1.4 When RDS fits

- Entities have many relationships.
- Joins, aggregation, and conditional queries are likely to evolve.
- Foreign-key and uniqueness constraints protect correctness.
- Transactions across multiple tables are central.
- Administrative tools, billing, reservations, inventory, or business systems need flexible SQL queries.
- Existing PostgreSQL or MySQL assets must be migrated.

### 1.5 RDS trade-offs

- Writes usually converge on one primary instance.
- Workloads beyond instance limits may need sharding or application changes.
- Connection growth can cause saturation.
- Instance charges continue during idle periods.
- Schema changes and index builds can be expensive on large tables.
- Geographically distributed active-active writes are difficult.

## 2. DynamoDB

DynamoDB is AWS’s managed NoSQL database. It supports key-value and document data. Instead of selecting a server and storage capacity, create a table and put items into it.

```text
Table: AppData

PK = USER#1, SK = PROFILE
  name = Ted, email = ted@example.com

PK = USER#1, SK = ORDER#2026-12-19#10
  total = 3000

PK = USER#1, SK = ORDER#2026-12-20#11
  total = 5000
```

Single-table designs can store different item types in one table. This reverses the instinct to create one relational table for each entity.

### 2.1 Partition key and sort key

The partition key is required and determines the partition used for an item. An optional sort key orders items within that partition and supports range conditions.

```text
PK = USER#1
SK begins_with ORDER#
```

This makes “list user 1’s orders” a key-based query. A request such as “find the newest 100 orders with total ≥ 5000 across all users” needs an access pattern and index designed for it. DynamoDB is not a relational engine where arbitrary SQL joins can be added later.

### 2.2 Query and Scan

`Query` specifies a partition key and reads matching items in that key collection. It is the intended access path for a designed request. `Scan` reads across a table or index; filters are applied after items are read, so scans consume capacity and can be slow. Scans can still be useful for small tables, administration, migration, or analytics export, but avoid making them a normal API path.

### 2.3 Secondary indexes

Use a secondary index to support a different key-based lookup.

| GSI | LSI |
| --- | --- |
| Can use a different partition and sort key from the base table | Uses the base table partition key and a different sort key |
| Can be added or deleted after table creation | Must be created with the table |
| Reads are eventually consistent | Strongly consistent reads are available |
| Adds storage and write-capacity cost | Also adds storage and write cost |

An index is not a free search feature. Writes update indexes, so more indexes add cost and latency considerations.

### 2.4 Consistency

DynamoDB reads can be eventually consistent or strongly consistent. Eventually consistent reads may not show a recent write immediately and use less read capacity. Strongly consistent reads return the latest committed value and consume more capacity. Strong reads are unavailable on GSIs.

Do not assume that reading from DynamoDB feels like reading from an RDS primary. Choose the consistency mode for each request.

### 2.5 Transactions

DynamoDB supports ACID transactions. `TransactWriteItems` atomically applies multiple puts, updates, or deletes; `TransactGetItems` reads multiple items consistently. Their scope and feel differ from SQL transactions: item and capacity limits apply, there are no joins or foreign-key constraints, long-running transactions are not held, and conditional expressions are central to conflict handling.

“DynamoDB has no transactions” is outdated. “DynamoDB transactions are the same as RDS transactions” is also inaccurate.

### 2.6 Scaling and hot partitions

DynamoDB distributes data by partition-key values. Well-distributed keys can support high traffic and horizontal scaling. If one key receives most requests, it can become a hot partition even when the table has aggregate capacity available.

```text
PK = STATUS#ACTIVE  → many requests concentrate on one key
PK = USER#12345     → requests can distribute across users
```

Many DynamoDB performance problems come from key distribution rather than a SQL execution plan.

If the hot key is read-heavy, a cache can absorb the reads. DynamoDB caching with ElastiCache Serverless for Valkey serves eventually consistent reads from the cache, while strongly consistent reads still go to DynamoDB. It has to be enabled when the cache is created. It does not fix a key that is hot on writes.

### 2.7 Capacity modes

| On-demand | Provisioned |
| --- | --- |
| No explicit throughput setting | Reserve read and write capacity |
| Charged based on requests | Can use Auto Scaling |
| Useful when traffic is unknown or variable | Useful for steady, predictable traffic |
| Often higher per-request cost | Over-provisioning wastes money; under-provisioning throttles |

RDS primarily buys instance hours. DynamoDB buys requests or reserved capacity.

### 2.8 Connecting to DynamoDB

DynamoDB is accessed through an AWS HTTPS API, not a TCP connection to an instance in the VPC:

```text
Application → AWS SDK → DynamoDB API endpoint → IAM authorization
```

Use a gateway or interface VPC endpoint when traffic from a VPC must avoid the public internet path. Authentication is based primarily on IAM rather than database usernames and passwords. IAM policies can restrict access to tables and, with supported conditions, items.

### 2.9 When DynamoDB fits

- Access patterns are known in advance and can be expressed as key lookups.
- Read and write traffic needs horizontal scaling.
- Item-level reads and updates dominate.
- Sessions, carts, game state, device state, or event histories are key based.
- TTL, Streams, or Global Tables meet a concrete requirement.
- The team wants to avoid server and connection-pool management.

### 2.10 DynamoDB trade-offs

- Adding unplanned search conditions later is difficult.
- Joins and aggregation are not its strength.
- Access patterns and key distribution must be designed early.
- A poor key is difficult to repair after data grows.
- Item size is limited to 400 KB.
- Scans and large aggregations can be expensive.
- Analytics often belongs in an export or analytics system.
- TTL deletion is asynchronous and may take more than 48 hours. Enforce expiration in application logic whenever correctness or authorization depends on it; TTL is cleanup, not an access-control check.

## 3. The design order is reversed

RDS commonly starts with entities and relationships, normalizes tables, defines constraints, adds SQL queries, and then adds indexes for slow queries.

DynamoDB starts by listing access patterns, choosing keys, defining item shapes, designing any required GSIs, and accepting data duplication where it makes reads efficient.

RDS means “store the data correctly and add questions later.” DynamoDB means “define the questions first and store data to fit them.” Treating DynamoDB like RDS often leads to frequent scans.

## 4. Examples

### 4.1 Order management

When users, orders, products, inventory, and payments are related; administrators need conditional searches and monthly reports; and transactions must protect orders and stock, RDS is usually the straightforward fit. Relationships, aggregation, constraints, and new queries are common.

### 4.2 Session store

When requests look up a session ID, sessions expire, traffic is high, and no joins are needed, DynamoDB is a natural fit. Use the session ID as the partition key and TTL for cleanup. Application code must still reject an expired session because TTL deletion is asynchronous.

### 4.3 Audit log

For high write volume and chronological history per workload, DynamoDB can support the normal lookup. Export to S3 or an analytics service for occasional cross-workload searches:

```text
PK  = WORKLOAD#abc
SK  = 2026-12-19T16:00:00Z#event-id
TTL = 90 days after creation
```

Using table scans for cross-cutting searches becomes difficult as volume grows.

### 4.4 Authentication and authorization state

Policies, roles, and bindings often have many relationships and administrative search needs, which can favor RDS. Token-revocation state, rate-limit counters, sessions, and device state are often key lookups with expiration, which can favor DynamoDB. Even within one identity system, choose based on the data’s access pattern.

## 5. Cost behavior

An RDS estimate includes instance hours, storage, IOPS, backups, read replicas or Multi-AZ capacity, and data transfer. An idle instance still costs money, so even a small test database has a baseline charge.

A DynamoDB estimate includes read and write requests or provisioned capacity, storage, GSIs, Streams, backups, Global Tables, and data transfer. Low traffic can be inexpensive. Large items, frequent writes, extra GSIs, and scans can raise the bill.

Compare the workload, not a product label:

- Is always-on instance capacity the main driver, or are requests?
- What is the item size?
- How many indexes are required?
- What is the read/write ratio?
- What availability and multi-Region replication are required?

## 6. Operations

Monitor RDS CPU, memory, storage, IOPS, connection count, slow queries, replica lag, lock waits, backup/restore tests, and engine upgrades. For DynamoDB, monitor consumed read/write capacity, throttling, hot keys, item size, GSI capacity and lag, scans, and delayed TTL deletion.

RDS operations focus on instance health. DynamoDB operations focus on key distribution and capacity behavior.

### 6.1 Why DynamoDB removes database-server operations

“No server operations” means the application team does not manage a database-server box. AWS already operates a large distributed database fleet. When a table is created, AWS partitions and replicates data across Availability Zones and routes requests to the relevant partitions.

```text
Application → DynamoDB API → key selects partition → replicated storage
```

The caller sees an API instead of connecting to a particular DB server. AWS can add or split partitions as traffic grows. There is no instance class or application connection pool to tune.

RDS instead runs an established database engine such as PostgreSQL or MySQL as an instance or cluster:

```text
Application → connection → PostgreSQL on RDS → SQL processing → storage
```

AWS can manage the operating system and backups, but the team still selects instance CPU and memory and owns database behavior.

```text
RDS        Rent a database server; AWS assists with its operation.
DynamoDB   Rent a database API; servers remain an AWS implementation detail.
```

The operational burden moves from server administration to data placement, access patterns, and traffic. Fargate has a similar trade-off: node patching and capacity operations disappear, while container design and cost management remain.

## 7. Decision checklist

RDS is likely to fit when several are true:

- [ ] Joins are common.
- [ ] Aggregation and conditional searches are likely to grow.
- [ ] Foreign-key or uniqueness constraints are important.
- [ ] Transactions across tables are central.
- [ ] Administrators need flexible searches.
- [ ] The team needs SQL for investigations.
- [ ] The workload is migrating from an existing relational database.

DynamoDB is likely to fit when several are true:

- [ ] Access patterns can be listed before implementation.
- [ ] Most reads use known keys.
- [ ] Traffic needs horizontal scaling.
- [ ] Updates are item based.
- [ ] TTL, Streams, or Global Tables meet a real requirement.
- [ ] The team wants to avoid connection management.
- [ ] Request-based billing fits the traffic profile.

When uncertain, RDS is often the safer starting point because it leaves more room to add query patterns. Choose DynamoDB because the access patterns are stable and key based, not simply because “NoSQL is faster.”

Teams can set a default and exceptions rather than re-arguing each product:

```text
Default: RDS, because the team knows SQL and can add questions later.
Exception: DynamoDB when access patterns are fixed and high traffic or TTL matters,
           for example sessions, token revocation, or rate-limit counters.
```

Team experience is a real design constraint: it affects who can review, operate, and repair the system. Using DynamoDB where its strengths matter is more effective than adopting it everywhere.

## 8. Common misconceptions

### 8.1 “DynamoDB has no schema, so no design is needed.”

No. Attributes are flexible, but key design is essential. Skipping it can leave scans as the only available access path.

### 8.2 “DynamoDB can be made to work like RDS.”

It can store separate user and order items and can add GSIs. But the more relational work the application asks DynamoDB to do, the more database work the application must implement. A join becomes multiple reads and application-side merging. An aggregate becomes reading items and summing them, or maintaining aggregate items during writes. Foreign-key checks become application logic.

RDS can also serve simple key lookups, but it retains its instance, connection, TTL, and operations model. The question is which system’s strengths make the application simpler.

### 8.3 “RDS does not scale.”

RDS can use larger instances, read replicas, and caching. Its harder problem is unlimited horizontal distribution of writes.

### 8.4 “DynamoDB cannot do transactions.”

It supports ACID transactions, within limits and with a different model from SQL transactions.

### 8.5 “A Multi-AZ standby serves reads.”

A traditional single-standby Multi-AZ DB instance uses the standby for failover, not normal read traffic. Read replicas serve read scaling. Multi-AZ DB clusters are a separate topology with readable instances.

### 8.6 “DynamoDB is placed inside a VPC.”

DynamoDB is accessed as a regional AWS API. Use a VPC endpoint for a private network path from a VPC.

### 8.7 “RDS is old and DynamoDB is new.”

This is a choice between flexible relational queries and a key model designed for horizontal scale, not a ranking by age.

## 9. Official documentation

- [Amazon RDS Multi-AZ deployments](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZ.html)
- [Amazon RDS read replicas](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_ReadRepl.html)
- [Access VPC resources through AWS PrivateLink](https://docs.aws.amazon.com/vpc/latest/privatelink/privatelink-access-resources.html)
- [Caching DynamoDB with ElastiCache](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/ddb-caching.html)
- [DynamoDB data modeling building blocks](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/data-modeling-blocks.html)
- [DynamoDB read consistency](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.ReadConsistency.html)
- [DynamoDB transactions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transactions.html)
- [DynamoDB constraints](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Constraints.html)
