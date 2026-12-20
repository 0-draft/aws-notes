# AWS notes

AWSのネットワーク、コンピュート、コストで忘れやすいことを、判断できる形で残すためのprivate notes。

## 0. 最初に思い出す一行

> **TGWは道、PrivateLinkは窓口。  
> Interface Endpointは自VPC内の入口、NLBは相手側の受付。**

## 1. 図で見る全体像

AWSの部品は、製品名ではなく「何を担当するか」で箱へ入れると混ざりにくい。

```mermaid
flowchart TB
    Client["利用者 / 他VPC / 他アカウント"]

    subgraph Network["ネットワーク: どこから、どこへ届くか"]
        ALB["ALB / NLB<br/>固定の入口"]
        VPC["VPC / Subnet<br/>置き場所とIP範囲"]
        DNS["Route 53<br/>住所"]
        Route["Route Table<br/>道"]
        SG["Security Group<br/>宛先のドア"]
        Link["Peering / TGW / PrivateLink / Direct Connect<br/>VPC同士・オンプレミスとの接続"]
    end

    subgraph Compute["コンピュート: 何を動かし続けるか"]
        ECS["ECS Service<br/>Task数を維持"]
        Task["ECS Task / EC2 / Pod<br/>実際に動くもの"]
        AppRunner["App Runner / Express Mode<br/>入口まで包む"]
    end

    subgraph Data["データ: 何を、どう聞くか"]
        RDS["RDS<br/>関係をSQLで後から聞く"]
        Dynamo["DynamoDB<br/>聞き方を先に決めてkeyで引く"]
        Redis["Redis<br/>共有する高速メモリ"]
    end

    subgraph Messaging["メッセージ / イベント: いつ、誰へ渡すか"]
        SQS["SQS<br/>仕事を並べる"]
        SNS["SNS<br/>出来事を配る"]
        EventBridge["EventBridge<br/>内容で振り分ける"]
    end

    subgraph Identity["Identity: 誰として呼べるか"]
        IAM["IAM Role / Policy<br/>許可の定義"]
        STS["STS<br/>一時credentialを発行"]
    end

    Cost["コスト<br/>容量 × 時間 × 倍率 + データ移動 + 運用の買い方"]

    Client --> ALB --> Task
    Link --> ALB
    DNS --> Route --> SG
    VPC --- Route
    VPC --- SG
    ECS --> Task
    AppRunner --> Task
    Task --> RDS
    Task --> Dynamo
    Task --> Redis
    Task --> SQS
    Task --> SNS
    Task --> EventBridge
    IAM --> STS --> Task
    Network -.-> Cost
    Compute -.-> Cost
    Data -.-> Cost
    Messaging -.-> Cost
```

見る順番は、だいたい次でよい。

```text
入口と道
  誰が、どこから、どのIPへ届くか

実行
  何が、何個、どこで動き続けるか

状態
  データを後からどう聞くか

非同期
  すぐ処理するか、並べるか、配るか、振り分けるか

Identity
  誰として、どこまで呼べるか

コスト
  空き容量、冗長化、データ移動、運用を誰が持つか
```

## 2. 読む順番

1. [AWS VPCネットワーク詳細](docs/aws-vpc-networking.md)
   - VPC、Subnet、CIDR、Route Table、Security Group
   - ALB / NLB
   - VPC Peering、Transit Gateway、PrivateLink
   - Interface EndpointとGateway Endpoint
   - VPC Lattice、Shared VPC
   - Direct Connect、VIF、BGP、オンプレミスからS3へのPrivate接続
   - 構築シーケンス、通信シーケンス、障害切り分け
2. [ECSとApp Runner](docs/ecs-and-app-runner.md)
   - ECSはcontainerのdesired stateを維持するcontroller
   - Task Definition、Task、Service、Cluster
   - Fargate、Task RoleとExecution Role
   - App Runner、ECS Express Modeとの違い
3. [AWSコストの考え方](docs/aws-cost-model.md)
   - 単価より先に見るべき構造
   - EC2 / ECS / EKSの違い
   - ネットワーク課金
   - 見積もりの出し方
4. [RDS vs DynamoDB](docs/rds-vs-dynamodb.md)
   - SQLで後から聞くDBと、keyで引くDBの違い
   - Redisとの違い、棚の並び方としてのkey設計
   - Partition Key、Query、Scan、GSI
   - Multi-AZ standbyとRead Replicaの違い
   - なぜDynamoDBはDBサーバ運用が要らなくなるのか
   - 判断チェックリスト
5. [STS / SQS / SNS / EventBridge](docs/sts-sqs-sns-eventbridge.md)
   - STSは鍵、SQSは列、SNSは拡声器、EventBridgeは振り分け係
   - Pub/SubでPublisherとSubscriberが切り離される理由
   - SNSとEventBridgeが重なる範囲と、周辺機能の違い
   - SNS -> SQS、EventBridge -> SQSなどの組み合わせ
6. [IAM RoleとPolicy](docs/iam-role-and-policy.md)
   - Roleは一時的に名乗れる身分、Trust Policyは名乗ってよい条件
   - Identity-based PolicyとResource-based Policyの違い
   - ECS Task Role、`ecs-tasks.amazonaws.com`、`iam:PassRole`
   - Confused deputyと`aws:SourceAccount` / `aws:SourceArn`
   - Workload identityとの差

### 文書ごとの章立て

| 文書 | 最初に見る章 | 判断に使う章 | 困ったときに見る章 |
|---|---|---|---|
| VPCネットワーク | 0. 全体像、1. 基本部品、10. Direct Connect | 11. 方式比較、12. 判断順序、13. 代表構成 | 14. 障害切り分け、15. よくある誤解 |
| ECSとApp Runner | 0. 全体像、1. ECSの本質 | 2. App Runnerとの違い、3. 移行案件での見方 | 4. よくある誤解 |
| AWSコスト | 0. 結論、1〜5. コストの構造 | 6. EC2 / ECS / EKS、9. 見積もり | 7〜8. 単価の目安 |
| RDS vs DynamoDB | 0. 全体像、3. 設計の順序 | 4. 例で比べる、7. 判断チェックリスト | 8. よくある誤解 |
| STS / SQS / SNS / EventBridge | 0〜1. 全体像、4. Pub/Sub | 7. SNSとEventBridge、8. 選び方 | 9. 組み合わせ、10. 注意 |
| IAM RoleとPolicy | 0. 全体像、1. RoleとPolicyの本質 | 4. ECS Task Role、5. PassRole、6. Confused deputy | 8. よくある誤解 |

各文書は、だいたい次の順で読めるようにしている。

```text
0章  一行と全体図
前半 部品の本質
中盤 方式比較と判断
後半 例、誤解、障害切り分け、公式ドキュメント
```

## 3. 判断の骨格

```text
ネットワーク同士をつなぐ
  VPC Peering / Transit Gateway
  相手VPCへPrivate IPで到達できる道を通す

サービスだけ公開する
  PrivateLink
  相手VPC全体への道は通さず、特定サービスの入口だけ出す

サービス接続基盤を使う
  VPC Lattice
  サービス同士の接続とIAM認可を基盤側へ寄せる

同じネットワークを共有する
  Shared VPC
  中央アカウントのSubnetを複数アカウントで使う
```

## 4. 注意

- 料金はリージョン、時期、契約、割引で変わる。金額を使う前にAWS公式料金ページで再確認する。
- 会社に既存のTransit Gateway、Shared VPC、CIDR管理、出口制御がある場合は、それが技術選択より先に効く。
- ネットワーク到達性と、呼び出し元の認証・認可は別問題。SGやPrivateLinkを通ったことは、workload identityを証明しない。
