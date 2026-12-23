---
layout: default
title: RDS vs DynamoDB
permalink: /ja/docs/rds-vs-dynamodb.html
lang: ja
en_url: /docs/rds-vs-dynamodb.html
---

# RDS vs DynamoDB

最終確認: 2026-12-19

この文書では、データモデル、問い合わせ方、整合性、運用負荷を要件に照らし、RDSとDynamoDBのどちらを選ぶか判断する。

## 0. 概要

> **RDSは関係モデルをSQLで検索する。DynamoDBは事前に設計したkeyでitemを検索する。**

両者の違いはSQLとNoSQLの分類だけでは説明できない。

```text
RDS
  DB側にSQLを処理するquery engineがある
  join、集計、条件検索、制約をDB側で処理する
  その代わり、処理は基本的にDB instanceのCPUと接続数に集まる

DynamoDB
  keyでitemを引くのが中心
  複雑な処理はアプリケーション側で実行するか、書き込み時にデータを複製する
  その代わり、keyごとにpartitionへ分散して大量trafficを捌ける
```

両方ともindexやkeyを使ってデータを検索する。設計上の違いは、**検索方法をDB optimizerが選ぶか、key設計で先に定義するか**である。

- RDSでは、欲しい結果をSQLで宣言し、どのindexを使うか、joinをどう実行するかはDBのoptimizerが決める。
- DynamoDBでは、探し方までアプリ側が指定する。keyの並び自体が、探し方を埋め込んだ物理配置になる。

「問い合わせ要件を先に定める」とは、画面やAPIが必要とする検索条件を列挙し、それらに対応するkeyを設計することである。

注文データを例にすると違いが分かる。RDSは注文を1つのテーブルに保存し、`status` などの索引を追加して検索方法を増やせる。DynamoDBでuserごとにデータを並べると、userの注文一覧は取得しやすい一方、未発送の注文を全userから検索する要件には対応しない。Scanを実行するか、`status` 用のGSIを設計する必要がある。

| 観点 | RDS | DynamoDB |
|---|---|---|
| 実体 | PostgreSQL、MySQLなどをAWSが運用する | AWS独自の分散key-value / document DB |
| データモデル | table、row、column、外部キー | table、item、attribute |
| access pattern | SQLでjoin、集計、条件検索 | partition keyを中心にQuery |
| 設計順序 | entityと関係を正規化する | access patternからkeyを設計する |
| scale | instanceを大きくする、read replicaを足す | partitionへ分散して水平scale |
| transaction | SQL transaction、制約、joinと一体 | item間transactionはあるが制約付き |
| 運用単位 | DB instance、storage、connection | table、capacity、index |
| 課金感 | instance時間 + storage | request / capacity + storage + index |
| 適する検索要件 | 後から増える、複雑、関係をたどる | 事前に決まっている、key検索、大量処理 |

### 図で見る全体像

<figure tabindex="0"><img src="{{ '/docs/assets/ja/data-choice.svg' | relative_url }}" alt="RDSとDynamoDBのデータ検索方法"><figcaption>RDSはSQLで検索し、DynamoDBは検索要件に合わせてキーを設計する。</figcaption></figure>

RDSでは関係モデルを設計し、SQLとindexで問い合わせへ対応する。DynamoDBではアクセスパターンを先に定義し、keyとindexで検索方法を設計する。

### 0.1 Redisとの違い

DynamoDBはkeyでデータを取得する点でRedisと共通するが、用途とデータモデルは異なる。

```text
Redis
  他ホストと共有したい高速なメモリ
  cache、session、counter、lock、queue、ranking
  再生成可能なデータ、または短期間だけ保持するデータに適する
  Sorted SetやListなどのdata structure操作が強い

DynamoDB
  他ホストと共有したい永続的なkey-value
  永続的に保持するデータの正本として利用できる
  TTL、backup、replication、水平scaleがある
  Redisほど低latencyではなく、data structure操作も弱い

RDS
  他ホストと共有したい永続的な関係データ
  永続性が必要
  SQL queryやindexを後から追加できる
```

token revocationでは、`token ID -> revoked / expires_at`を保存する。失効記録が期限前に消えるとtokenを有効と誤認するため、TTLの設定と保持期間を適切に設計する。検索条件がtoken IDに固定されるため、DynamoDBのkey検索に適合する。

sessionも、Redisなら高速だが消えたら再ログインで済む場合に向く。DynamoDBなら正本として残しつつ、ECS Taskが何台増えても同じsessionを引ける。

逆に、ただcacheしたいだけならDynamoDBは少し重い。latencyもRedisより大きく、読み書き課金もかかる。

---

### 章立て

- [0. 概要](#0-概要)
- [1. RDSとは何か](#1-rdsとは何か)
- [2. DynamoDBとは何か](#2-dynamodbとは何か)
- [3. 設計の順序が逆](#3-設計の順序が逆)
- [4. アクセスパターン別の比較](#4-アクセスパターン別の比較)
- [5. コストの出方](#5-コストの出方)
- [6. 運用で見るもの](#6-運用で見るもの)
- [7. 判断チェックリスト](#7-判断チェックリスト)
- [8. よくある誤解](#8-よくある誤解)
- [9. 公式ドキュメント](#9-公式ドキュメント)

## 1. RDSとは何か

RDSはRelational Database Serviceの略で、既存のRDBMS engineをAWSがmanagedに運用するサービスである。

代表的なengine:

- PostgreSQL
- MySQL
- MariaDB
- Oracle
- SQL Server
- Db2

AuroraはRDS系の画面や運用に近いが、storageとreplicationの仕組みが通常RDSとは異なる別系統として扱う方がよい。

RDSでAWSが肩代わりする主なもの:

- DB instanceのprovisioning
- OSとDB engineのpatch
- automated backup
- snapshot
- Multi-AZ failover
- monitoringの土台
- storage拡張の一部

自分たちに残るもの:

- schema設計
- index設計
- SQLの性能
- transaction境界
- connection数
- parameter tuning
- queryが遅い理由の調査
- データそのものの正しさ

RDSはdatabase運用全体を不要にするものではない。server管理を減らす一方で、DB設計、SQL、capacity、performanceの管理は残る。

### 1.1 RDSのデータモデル

```text
users
  id | name | email
  1  | ted  | ted@example.com

orders
  id | user_id | total | created_at
  10 | 1       | 3000  | 2026-12-19
  11 | 1       | 5000  | 2026-12-20

order_items
  order_id | product_id | quantity
  10       | 100        | 2
```

関係は外部キーやjoinで後からたどれる。

```sql
SELECT u.name, SUM(o.total)
FROM users u
JOIN orders o ON o.user_id = u.id
WHERE o.created_at >= '2026-12-01'
GROUP BY u.name
ORDER BY SUM(o.total) DESC;
```

新しい検索条件に対してSQLやindexを追加できることがRDSの特長である。

### 1.2 RDSのscale

基本はvertical scaleである。

```text
小さいinstance
  → CPU、memory、IOPSが足りない
  → 大きいinstanceへ変更
```

読み取りが多い場合はread replicaを足す。

```text
書き込み → Primary
読み取り → Read Replica A
読み取り → Read Replica B
```

Read Replicaは非同期replicationなので、書いた直後のデータがまだ見えない場合がある。

Multi-AZ standbyは可用性のための同期replicaで、通常は読み取りtrafficを受けない。

```text
Primary       書き込み・読み取りを受ける
Standby       failover用。通常は読めない
Read Replica  読み取りを受ける。非同期で遅れる場合がある
```

この3つを混ぜると設計を間違える。

### 1.3 RDSの接続

RDSはVPC内のresourceとして置き、Private IPとportで接続する。

```text
アプリ
  → RDS endpoint DNS
  → Private IP:5432 / 3306
  → Security Group
  → DB instance
```

別VPCから接続するなら、Peering、TGW、PrivateLinkなどのネットワーク設計が関係する。ただし通常のRDS instanceをPrivateLinkのEndpoint Serviceとして直接公開する形ではない。NLBなしでPrivateLinkを使う方法はある。DB側がresource gatewayとresource configurationを用意して共有し、接続元がresource endpointを作る。この経路はTCP専用で、接続を開始できるのは接続元だけである。

connectionは有限資源である。アプリinstanceやPodが増えるとconnectionも増えるため、poolingやRDS Proxyを検討する場合がある。

### 1.4 RDSが向いている場面

- entity同士の関係が多い
- join、集計、条件検索が後から増える
- 外部キーやunique制約で整合性を守りたい
- 複数tableをまたぐtransactionが中心
- 管理画面、業務システム、課金、予約、在庫など
- SQLで調査や集計をしたい
- 既存のPostgreSQL / MySQL資産を移行したい

### 1.5 RDSの弱点

- 書き込みは基本的にPrimary 1台へ集まる
- instance上限を超えるとshardingなどアプリ側の工夫が要る
- connection数が増えると詰まりやすい
- 暇でもinstance料金がかかる
- schema変更やindex追加が大きいtableでは重い
- 地理分散したmulti-active書き込みは苦手

---

## 2. DynamoDBとは何か

DynamoDBはAWS独自のmanaged NoSQL databaseである。key-valueとしてもdocumentとしても使える。

サーバ、instance、storage容量を自分で選ぶのではなく、tableを作ってitemを入れる。

```text
Table: AppData

Item
  PK = USER#1
  SK = PROFILE
  name = ted
  email = ted@example.com

Item
  PK = USER#1
  SK = ORDER#2026-12-19#10
  total = 3000

Item
  PK = USER#1
  SK = ORDER#2026-12-20#11
  total = 5000
```

同じtableへ異なる種類のitemを入れるsingle-table designもよく使われる。RDSのtable分割とは発想が逆に近い。

### 2.1 Partition KeyとSort Key

DynamoDBのprimary keyは次でできている。

```text
Partition Key（必須）
  itemをどのpartitionへ置くか決める

Sort Key（任意）
  同じPartition Keyの中でitemを並べ、範囲検索する
```

Queryは原則としてPartition Keyを指定する。

```text
PK = USER#1
SK begins_with ORDER#
```

このkey設計では、user 1の注文一覧を効率よく取得できる。

一方、key設計に含まれない検索条件を効率よく処理するには、追加のindex設計が必要になる。

```text
全userの中で、totalが5000以上の注文を新しい順に100件
```

効率よく取得するには、access patternに合わせてindexを事前に設計する。後からSQLのjoinで補うデータモデルではない。

### 2.2 QueryとScan

Query:

```text
Partition Keyを指定して、該当partition内を読む
速い。設計通りの読み方
```

Scan:

```text
table全体を読む
遅い。容量も食う
filterは読んだ後に適用される
```

Scanは小さいtable、管理作業、移行、分析用exportなどでは使えるが、通常のAPI処理で多用するものではない。

### 2.3 Secondary Index

別のkeyで引きたい場合はSecondary Indexを作る。

Global Secondary Index（GSI）:

- base tableとは違うPartition Key / Sort Keyを持てる
- 後から追加・削除できる
- 読み取りはeventually consistent
- index分のstorageと書き込み容量がかかる

Local Secondary Index（LSI）:

- Partition Keyはbase tableと同じ
- Sort Keyだけ変える
- table作成時にしか作れない
- strongly consistent readも可能

indexは無料の検索機能ではない。書き込みのたびにindexも更新されるため、indexを増やすほど書き込みコストと遅延の管理が増える。

### 2.4 Consistency

DynamoDBの読み取りには2種類ある。

Eventually Consistent Read:

- 書いた直後の値がまだ見えない場合がある
- 容量消費が少ない
- 通常の読み取りでよく使う

Strongly Consistent Read:

- 最新の確定済み値を読む
- 容量消費が多い
- GSIでは使えない

RDSのPrimaryへ読む感覚とは違う。DynamoDBでは「どの一貫性で読むか」をAPIごとに選ぶ。

### 2.5 Transaction

DynamoDBにもACID transactionはある。

```text
TransactWriteItems
  複数itemのPut / Update / Deleteを原子的に行う

TransactGetItems
  複数itemを一貫して読む
```

ただしRDSのtransactionとは範囲と感覚が違う。

- 対象item数や容量に制約がある
- joinはない
- 外部キー制約はない
- 長時間transactionを保持するものではない
- 条件式で競合を防ぐ設計が中心になる

「DynamoDBはtransactionできない」は古い理解である。ただし「RDSと同じtransactionができる」も違う。

### 2.6 Scaleとhot partition

DynamoDBはPartition Keyの値でデータを分散する。keyが十分にばらけていれば、大量trafficでも水平scaleしやすい。

逆に、特定keyへアクセスが集中するとhot partitionになる。

```text
PK = STATUS#ACTIVE
  全itemが同じpartitionへ寄る
  悪い

PK = USER#12345
  userごとに分散する
  よい
```

DynamoDBの性能問題は、SQLの実行計画よりkey分布で起きることが多い。

読み取りが集中するkeyなら、cacheで吸収できる。ElastiCache Serverless for ValkeyによるDynamoDB cachingは、結果整合性の読み取りをcacheから返し、強い整合性の読み取りはDynamoDBへ送る。cacheの作成時に有効にする必要がある。書き込みが集中するkeyの解決にはならない。

### 2.7 Capacity mode

On-Demand:

- throughputを指定しない
- request量に応じて課金
- trafficが読めない、変動が大きい場合向き
- 単位requestあたりは割高になりやすい

Provisioned:

- read/write capacityを予約する
- Auto Scalingと組み合わせる
- trafficが安定していて予測できる場合向き
- 予約しすぎると無駄、少なすぎるとthrottling

RDSがinstance時間を買うのに対し、DynamoDBはrequestまたはcapacityを買う。

### 2.8 接続方法

DynamoDBはVPC内instanceへTCP接続する形ではなく、AWS APIへHTTPSで接続する。

```text
アプリ
  → AWS SDK
  → DynamoDB API endpoint
  → IAM認証・認可
```

VPC内からinternetを通さず使いたい場合は、Gateway EndpointまたはInterface Endpointを使う。

認証はDB user/passwordではなくIAMが中心になる。tableやitem条件までIAM policyで絞る設計も可能である。

### 2.9 DynamoDBが向いている場面

- keyで引くaccess patternが事前に決まっている
- 大量の読み書きを水平scaleしたい
- item単位の単純な取得・更新が多い
- session、cart、game state、device state、event履歴
- TTLで自動削除したい
- Streamsで変更をLambdaなどへ流したい
- Global Tablesで複数リージョンへ複製したい
- サーバやconnection管理をしたくない

### 2.10 DynamoDBの弱点

- 後から複雑な検索条件を増やしにくい
- joinと集計が苦手
- access patternを先に洗い出す必要がある
- key設計を間違えると後から直しにくい
- item size上限は400 KB
- Scanや大きな集計は高くつく
- 分析用途にはexportして別基盤で見る方がよい場合が多い

---

## 3. 設計の順序が逆

RDS:

```text
1. entityを洗い出す
2. tableへ正規化する
3. 関係と制約を決める
4. SQLで問い合わせる
5. 遅いqueryへindexを足す
```

DynamoDB:

```text
1. access patternを洗い出す
2. どのkeyで引くか決める
3. itemの形を決める
4. 必要ならGSIを設計する
5. データの重複を許容して読み取りを速くする
```

RDSではrelational schemaを設計し、SQLとindexを通じてquery要件へ対応する。
DynamoDBではaccess patternを先に定義し、keyとindexを通じてqueryを実装する。

DynamoDBで予測されていないqueryを多用するとScanが増え、性能と費用に影響する。

---

## 4. アクセスパターン別の比較

### 4.1 注文管理

要件:

- user、注文、商品、在庫、支払いが関係する
- 管理画面で条件検索する
- 月次集計する
- 在庫と注文をtransactionで守る

判断: RDSが素直。

理由は、関係、集計、制約、後から増える検索が多いからである。

### 4.2 Session store

要件:

- session IDで引く
- 有効期限で消す
- 大量アクセス
- joinしない

判断: DynamoDBが素直。

Partition Keyをsession IDにし、TTLで削除する。

### 4.3 監査ログ

要件:

- workload IDごとの履歴を新しい順に見る
- 大量に書く
- 古いものを消す
- たまに横断検索する

判断: 書き込みと通常参照はDynamoDB、横断分析はS3や分析基盤へexportする形が候補になる。

```text
PK = WORKLOAD#abc
SK = 2026-12-19T16:00:00Z#event-id
TTL = 90日後
```

横断検索にDynamoDBのScanを使うと、性能と費用の制御が難しくなる。

### 4.4 認証・認可の状態管理

認可policy、role、bindingのように関係と管理画面検索が多いものはRDSが合いやすい。

tokenの失効状態、rate limit counter、session、device stateのようにkeyで引いてTTLで消すものはDynamoDBが合いやすい。

同じ認証基盤でも、データの性質で分ける。

---

## 5. コストの出方

RDS:

```text
DB instance時間
+ storage
+ IOPS
+ backup
+ Read Replica / Multi-AZ standby
+ data transfer
```

暇でもinstance料金がかかる。小さい検証環境でも最低費用が出る。

DynamoDB:

```text
read request / capacity
+ write request / capacity
+ storage
+ GSI
+ Streams / backup / Global Tables
+ data transfer
```

アクセスが少なければ安く済む場合がある。逆に、大きなitemを頻繁に読み書きしたり、GSIを増やしたり、Scanしたりすると高くなる。

比較するときは「どっちが安いか」ではなく、次を見る。

- 常時instanceを持つ費用が支配的か
- request数が支配的か
- item sizeはどれくらいか
- indexはいくつ要るか
- 読み取りと書き込みの比率はどうか
- 可用性とリージョン複製はどこまで要るか

---

## 6. 運用で見るもの

RDSで見るもの:

- CPU、memory、storage容量、IOPS
- connection数
- slow query
- replication lag
- lock待ち
- backupとrestore試験
- engine version upgrade

DynamoDBで見るもの:

- consumed read/write capacity
- throttling
- hot partition
- item size
- GSIの容量と遅延
- Scanの有無
- TTL削除の遅れ
- Streamsの処理遅延

RDSはinstanceの健康を見る。DynamoDBはkey分布とcapacityを見る。

### 6.1 DynamoDBが不要にするDBサーバ管理

「運用ゼロ」ではない。**DBサーバのOSやDB engineを利用者が管理しない**という意味である。

AWS側には最初から巨大な分散DBのfleetがある。DynamoDBでtableを作ると、AWSが裏側でデータをpartitionへ分け、複数AZへ複製し、requestを適切なpartitionへ振り分ける。

```text
app
  -> DynamoDB API
       -> keyを見てpartitionを特定
       -> 複製されたstorageから読む／書く
```

利用者から見えるのはAPIだけで、特定のDBサーバへ接続しているわけではない。trafficが増えたらAWSがpartitionを増やしたり分けたりする。だからinstance classも接続数も出てこない。

RDSは、PostgreSQLやMySQLという既存DB engineを、利用者ごとのinstance/clusterとして動かす形に近い。

```text
app
  -> 接続
  -> RDS instance上のPostgreSQL
       -> SQL処理
       -> storage
```

AWSがOSやbackupを管理しても、PostgreSQLのCPU、memory、storageなどの容量設計は利用者側に残る。

```text
RDS
  DBサーバを借りる
  AWSが管理を手伝う

DynamoDB
  DBというAPIを借りる
  サーバ群はAWSの内部実装
```

key中心で単純だからこそ、AWS側でpartition分散しやすく、サーバを見せない形にできた。運用が消えるのではなく、**箱の管理から、データの置き方とtrafficの管理へ移る**。

これはECS FargateでNode運用が消えるのと似ている。containerの設計やcost管理は残るが、Nodeのpatchやcapacityは持たなくていい。

---

## 7. 判断チェックリスト

次に多く当てはまるならRDS:

- [ ] joinが多い
- [ ] 集計や条件検索が後から増える
- [ ] 外部キーやunique制約が重要
- [ ] 複数table transactionが中心
- [ ] 管理画面で自由に検索したい
- [ ] SQLで調査したい
- [ ] 既存RDBMSから移行する

次に多く当てはまるならDynamoDB:

- [ ] access patternが事前に列挙できる
- [ ] keyで引く読み取りが中心
- [ ] 大量trafficを水平scaleしたい
- [ ] item単位の更新が多い
- [ ] TTL、Streams、Global Tablesが欲しい
- [ ] connection管理をしたくない
- [ ] 使った分だけ払いたい

access patternが定まっていない場合は、RDSを候補に含める。新しい検索条件へ対応する方法を追加しやすいためである。

DynamoDBを選ぶ理由は「NoSQLだから速い」ではなく、「access patternが固定されていて、keyで引く形に落とせるから」である。

チームで判断する場合は、個別の製品で毎回説得するより、デフォルトと例外条件を先に決める方が進めやすい。

```text
デフォルト
  DB: RDS
  理由: チームのSQL知識、新しい検索条件へ対応する拡張性

例外
  access patternが固定され、高trafficやTTLが効くならDynamoDB
  session、token revocation、rate limit counterなど
```

チームの知見は、障害時に誰が直せるか、レビューできるか、運用できるかまで含めた立派な設計条件である。DynamoDBが本当に効く場所だけ一点突破する方が、AWS推進としても強い。

---

## 8. よくある誤解

### 8.1 DynamoDBはschemaがないから設計不要

違う。attributeは柔軟だが、key設計は厳密に必要である。設計をサボるとScanしかできなくなる。

### 8.2 DynamoDBをRDSと同様に使えるか

できる。user table、order tableのように分けて置くこともできるし、GSIを増やせばいろんな引き方も作れる。

ただし、RDSに近い機能をDynamoDB上で実装するほど、**RDSが提供する整合性制約やquery処理をアプリケーション側で実装する**ことになる。

たとえば注文とuser名を一緒に出す場合、RDSならjoinで済む。DynamoDBなら、status用GSIで注文を取り、user_idを集め、userを別途まとめて取り、アプリ側でくっつける。

集計も同じで、「今月の売上合計」はRDSなら `SUM(amount)`。DynamoDBなら対象itemを読んでアプリで足すか、書き込み時に集計itemを更新しておく。

制約も違う。RDSは「存在しないuser_idの注文は入らない」をforeign keyで守れる。DynamoDBはアプリ側で確認するしかない。

RDSでもDynamoDBと同様にkeyを使った検索はできる。ただし接続数、instance scale、TTL、運用方法はRDSのままである。

選定では実現可否だけでなく、**どちらのデータモデルとアクセス方法がアプリケーション要件に適合するか**を評価する。

### 8.3 RDSはscaleしない

異なる。instanceの拡張、read replica、cacheにより一定のscaleが可能である。一方、書き込みを無制限に水平分散することには制約がある。

### 8.4 DynamoDBはtransactionできない

違う。ACID transactionはある。ただしRDSのSQL transactionとは制約と使い方が違う。

### 8.5 Multi-AZ standbyは読み取りに使える

通常RDSのstandbyはfailover用で、読み取りtrafficは受けない。読み取り分散はRead Replicaである。

### 8.6 DynamoDBはVPCの中に置く

違う。DynamoDBはAWS APIとして使う。VPCからprivateに接続したい場合はVPC Endpointを使う。

### 8.7 RDSは古くてDynamoDBが新しい

違う。問い合わせの柔軟さと水平scaleのどちらを買うかという選択である。

---

## 9. 公式ドキュメント

- [Amazon RDS read replicas](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_ReadRepl.html)
- [Resilience in Amazon RDS](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/disaster-recovery-resiliency.html)
- [Access VPC resources through AWS PrivateLink](https://docs.aws.amazon.com/vpc/latest/privatelink/privatelink-access-resources.html)
- [Caching DynamoDB with ElastiCache](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/ddb-caching.html)
- [DynamoDB overview](https://docs.aws.amazon.com/prescriptive-guidance/latest/modernization-rdbms-dynamodb/overview.html)
- [DynamoDB constraints](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Constraints.html)
- [DynamoDB cheat sheet](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/CheatSheet.html)
