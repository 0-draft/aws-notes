# AWS notes

AWSのネットワーク、コンピュート、データ、メッセージ、Identity、コストで忘れやすいことを、判断できる形で残すためのprivate notes。

GitHub Pages用の構成ガイドは `index.html`、共通レイアウトは `_layouts/`、画面のCSSとJavaScriptは `assets/`、公開設定は `_config.yml` と `.github/workflows/pages.yml` に置く。詳細な説明の正本は引き続き `docs/` のMarkdownとする。初回公開時はRepository SettingsのPagesでSourceをGitHub Actionsに設定する。Pagesで公開した内容はインターネットから閲覧できる。

## 0. 最初に思い出す一行

> **TGWは道、PrivateLinkは窓口。  
> Interface Endpointは自VPC内の入口、NLBは相手側の受付。  
> Direct Connectは、ルータ間を物理回線でつなぐ道。**

## 1. 図で見る全体像

このREADMEは入口と全体像を示す。個別サービスの設定・制約・判断材料は各文書にまとめている。

AWSの部品は、製品名ではなく「何を担当するか」で箱へ入れると混ざりにくい。

```mermaid
flowchart TB
    Client["利用者 / 他VPC / 他アカウント / オンプレミス"]

    subgraph Network["ネットワーク: どこから、どこへ届くか"]
        ALB["ALB / NLB<br/>固定の入口"]
        VPC["VPC / Subnet<br/>置き場所とIP範囲"]
        DNS["Route 53<br/>住所"]
        Route["Route Table<br/>道"]
        SG["Security Group<br/>宛先のドア"]
        Link["Peering / TGW / PrivateLink<br/>VPC同士・サービスの接続"]
        DX["Direct Connect<br/>ルータ間の物理回線"]
        Endpoint["Interface Endpoint<br/>AWSサービスへのPrivateな入口"]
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
    Client --> DX --> Link
    Task --> Endpoint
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
   - Direct Connect、VIF、BGP、L1〜L4、オンプレミスからS3へのPrivate接続
   - 構築シーケンス、通信シーケンス、障害切り分け
2. [ECSとApp Runner](docs/ecs-and-app-runner.md)
   - ECSはcontainerのdesired stateを維持するcontroller
   - Task Definition、Task、Service、Cluster
   - Fargate、Task RoleとExecution Role
   - App Runner、ECS Express Modeとの違い
   - Fargate TaskのNAT / VPC Endpointによる通信経路
3. [RDS vs DynamoDB](docs/rds-vs-dynamodb.md)
   - SQLで後から聞くDBと、keyで引くDBの違い
   - Redisとの違い、棚の並び方としてのkey設計
   - Partition Key、Query、Scan、GSI
   - Multi-AZ standbyとRead Replicaの違い
   - なぜDynamoDBはDBサーバ運用が要らなくなるのか
   - 判断チェックリスト
4. [STS / SQS / SNS / EventBridge](docs/sts-sqs-sns-eventbridge.md)
   - STSは鍵、SQSは列、SNSは拡声器、EventBridgeは振り分け係
   - Pub/SubでPublisherとSubscriberが切り離される理由
   - SNSとEventBridgeが重なる範囲と、周辺機能の違い
   - SNS -> SQS、EventBridge -> SQSなどの組み合わせ
5. [IAM RoleとPolicy](docs/iam-role-and-policy.md)
   - Roleは一時的に名乗れる身分、Trust Policyは名乗ってよい条件
   - Identity-based PolicyとResource-based Policyの違い
   - ECS Task Role、`ecs-tasks.amazonaws.com`、`iam:PassRole`
   - Confused deputyと`aws:SourceAccount` / `aws:SourceArn`
   - Workload identityとの差
6. [AWSコストの考え方](docs/aws-cost-model.md)
   - 単価より先に見るべき構造
   - EC2 / ECS / EKSの違い
   - ネットワーク課金
   - 見積もりの出し方

### 文書ごとの章立て

| 文書 | 最初に見る章 | 判断に使う章 | 困ったときに見る章 |
|---|---|---|---|
| VPCネットワーク | 0. 全体像、1. 基本部品、10. Direct Connect | 11. 方式比較、12. 判断順序、13. 代表構成 | 14. 障害切り分け、15. よくある誤解 |
| ECSとApp Runner | 0. 全体像、1. ECSの本質 | 2. App Runnerとの違い、3. 移行案件での見方 | 4. よくある誤解 |
| RDS vs DynamoDB | 0. 全体像、3. 設計の順序 | 4. 例で比べる、7. 判断チェックリスト | 8. よくある誤解 |
| STS / SQS / SNS / EventBridge | 0〜1. 全体像、4. Pub/Sub | 7. SNSとEventBridge、8. 選び方 | 9. 組み合わせ、10. 注意 |
| IAM RoleとPolicy | 0. 全体像、1. RoleとPolicyの本質 | 4. ECS Task Role、5. PassRole、6. Confused deputy | 8. よくある誤解 |
| AWSコスト | 0. 結論、1〜5. コストの構造 | 6. EC2 / ECS / EKS、9. 見積もり | 7〜8. 単価の目安 |

各文書は、だいたい次の順で読めるようにしている。

```text
0章  一行と全体図
前半 部品の本質
中盤 方式比較と判断
後半 例、誤解、障害切り分け、公式ドキュメント
```

### 困ったときの入口

| 知りたいこと | 見る文書 |
|---|---|
| 別VPC・別アカウントからどう届くか | [VPCネットワーク](docs/aws-vpc-networking.md) 4〜9章 |
| オンプレミスからPrivate IPでAWSへ届くか | [VPCネットワーク](docs/aws-vpc-networking.md) 10章 |
| S3へPrivateに接続するか | [VPCネットワーク](docs/aws-vpc-networking.md) 7章、10章 |
| SGを開けたのに届かない | [VPCネットワーク](docs/aws-vpc-networking.md) 1章、14章 |
| ECS Taskを何個、どう維持するか | [ECSとApp Runner](docs/ecs-and-app-runner.md) 1章 |
| RDSとDynamoDBのどちらか | [RDS vs DynamoDB](docs/rds-vs-dynamodb.md) 3〜4章、7章 |
| Queue、Pub/Sub、Event routingのどれか | [STS / SQS / SNS / EventBridge](docs/sts-sqs-sns-eventbridge.md) 4章、7〜8章 |
| 誰がRoleを名乗れて、何ができるか | [IAM RoleとPolicy](docs/iam-role-and-policy.md) 1〜6章 |
| なぜ高いのか、見積もりをどう出すか | [AWSコスト](docs/aws-cost-model.md) 1〜6章、9章 |

### 要件から引く早見表

| やりたいこと / 症状 | まず見る | 先に確認する条件 |
|---|---|---|
| 2つのVPC間で複数サービスへ接続したい | [VPCネットワーク](docs/aws-vpc-networking.md#4-vpc-peering)、[TGW](docs/aws-vpc-networking.md#5-transit-gateway) | CIDR重複、往復route、既存の中央ネットワーク |
| VPC全体を見せず、特定サービスだけ公開したい | [PrivateLink](docs/aws-vpc-networking.md#6-privatelink) | NLB、Endpoint Service許可、接続受け入れ、consumer側Endpoint |
| オンプレミスからAWSのPrivate IPへ接続したい | [Direct Connect / VPN](docs/aws-vpc-networking.md#10-direct-connectとオンプレミス接続) | BGP経路、冗長性、DNS、復路 |
| オンプレミスからS3へPrivate接続したい | [S3 Interface Endpoint](docs/aws-vpc-networking.md#102-オンプレミスからs3へ上げる例) | DNSがEndpoint IPを返すこと、Endpoint policy、IAM/S3 policy |
| 名前解決はできるがTCP接続できない | [症状別切り分け](docs/aws-vpc-networking.md#141-症状から始める) | route、SG/NACL、LB listener、target health、戻り経路 |
| Taskが起動するが外部サービスへ出られない | [ECSとApp Runner](docs/ecs-and-app-runner.md#16-fargateのネットワーク到達性) | NATまたは必要なVPC Endpoint、DNS、Task SG、IAM |
| DBの問い合わせ方が先に決まっている | [RDS vs DynamoDB](docs/rds-vs-dynamodb.md#7-判断チェックリスト) | access pattern、整合性、transaction、運用担当 |
| 1つの出来事を複数consumerへ届けたい | [SNSとEventBridge](docs/sts-sqs-sns-eventbridge.md#7-snsとeventbridgeの違い) | fanout中心か、event routing中心か、retry/DLQ |
| 想定より請求が増えた | [AWSコスト](docs/aws-cost-model.md#9-見積もりの出し方) | 稼働時間、AZ数、NAT/Endpoint、データ転送、保持期間 |

### 代表構成の作業チェック

これは設定値の代わりではなく、レビュー時に抜けを探すチェックリストである。実際のCIDR、ポート、AZ数、承認者は環境ごとに決める。

| 方式 | 作る / 設定する | 疎通前に確かめる | 運用で残すもの |
|---|---|---|---|
| Peering | accepter承認、両側route、SG/NACL | CIDR非重複、両方向route、DNS要件 | route追加の所有者、接続数増加時の移行条件 |
| TGW | attachment、TGW route table association/propagation、VPC route | attachment状態、両側TGW route、VPC subnet route | 中央route変更手順、分離境界、障害責任者 |
| PrivateLink | provider NLB/Endpoint Service、許可principal、consumer Interface Endpoint | acceptance、endpoint DNS、両側SG、target health | consumer追加・削除、承認、容量と料金 |
| Direct Connect | 接続/VIF、BGP、VGWまたはDXGW/TGW経路 | 双方向prefix、DNS、冗長経路の実切替 | 回線/BGP監視、定期failover試験、障害時のVPN等 |

各方式の具体的な順序と切り分けは[VPCネットワーク文書](docs/aws-vpc-networking.md)を参照。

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

オンプレミスとつなぐ
  Direct Connect / VPN
  ルータ間にPrivate IPの道を作る。DXは物理回線、VPNは暗号化トンネル

AWSサービスへPrivateに届く
  Interface Endpoint / Gateway Endpoint
  VPC内、またはDX/VPNの先に、サービスへの入口を作る
```

## 4. 注意

- 料金はリージョン、時期、契約、割引で変わる。金額を使う前にAWS公式料金ページで再確認する。
- 会社に既存のTransit Gateway、Shared VPC、CIDR管理、出口制御がある場合は、それが技術選択より先に効く。
- ネットワーク到達性と、呼び出し元の認証・認可は別問題。SGやPrivateLinkを通ったことは、workload identityを証明しない。
- 新しい話題は、まず壁打ちで本質を整理してから文書へ入れる。文書へ入れる場合は、全体図、章立て、READMEの入口も合わせて更新する。
