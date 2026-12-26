# AWS Notes（日本語）

[English README](README.md)

AWSのネットワーク、コンピュート、データ、メッセージ、Identity、コストについて、構成を考えるときに調べたことをまとめたノート。リポジトリとGitHub Pagesは公開されています。

サイトの入口は `index.html`、共通レイアウトは `_layouts/`、CSSとJavaScriptは `assets/` に置く。詳細ノートは `docs/` のMarkdownで管理する。GitHub Pagesの公開先はインターネットから閲覧できる。

現在は日本語版の方が詳しく、英語版は同じ章番号を持つ要約版である。どちらかを編集するときは、番号付き見出しを英日で揃える。

## 0. 概要

> **Transit GatewayはVPC間の経路を集約し、PrivateLinkはサービス単位の接続を提供する。 Interface Endpointは利用側VPCに作成し、NLBは提供側サービスへの接続を受ける。 Direct ConnectはオンプレミスのルータとAWSを物理回線で接続する。**

### 動かして読むガイド

4つのテーマは `guides/` から作る専用のサイトがあり、同じアドレスの下で公開している。

| ガイド | わかること |
|---|---|
| [認証情報](https://0-draft.github.io/aws-notes/credentials/?lang=ja)（[ソース](guides/credentials/README.ja.md)） | AWSの認証情報が発行される経路と、リクエストが許可されるまで |
| [社内からの接続](https://0-draft.github.io/aws-notes/connectivity/?lang=ja)（[ソース](guides/connectivity/README.ja.md)） | 社内ネットワークからAWSへ入る全経路と、[Direct Connect](https://0-draft.github.io/aws-notes/connectivity/direct-connect/?lang=ja)の詳細 |
| [S3](https://0-draft.github.io/aws-notes/s3/?lang=ja)（[ソース](guides/s3/README.ja.md)） | S3の機能、料金、コマンド |
| [請求](https://0-draft.github.io/aws-notes/bill/ja/)（[ソース](guides/bill/README.ja.md)） | 各サービスが何の量で課金するかと、その落とし穴 |

2026年12月までは `aws-credentials`、`aws-connectivity`、`aws-s3`、`aws-bill-explained` という別々のリポジトリだった。履歴はそちらに残してある。

## 1. 図で見る全体像

このREADMEは入口と全体像を示す。個別サービスの設定・制約・判断材料は各文書にまとめている。

AWSのサービスを、主な機能ごとに整理する。

![AWS構成の全体図](docs/assets/ja/architecture-overview.svg)

参照順は次のとおり。

```text
接続と経路
  接続元、接続先、到達範囲

実行
  実行component、必要数、配置先

状態
  データ検索の要件

非同期
  すぐ処理するか、並べるか、配るか、振り分けるか

Identity
  誰として、どこまで呼べるか

コスト
  空き容量、冗長化、データ移動、運用を誰が持つか
```

## 2. 読む順番

1. [AWS VPCネットワーク詳細](docs/ja/aws-vpc-networking.md)
   - VPC、Subnet、CIDR、Route Table、Security Group
   - ALB / NLB
   - VPC Peering、Transit Gateway、PrivateLink
   - Interface EndpointとGateway Endpoint
   - VPC Lattice、Shared VPC
   - Direct Connect、VIF、BGP、L1〜L4、オンプレミスからS3へのPrivate接続
   - 構築シーケンス、通信シーケンス、障害切り分け
2. [ECSとApp Runner](docs/ja/ecs-and-app-runner.md)
   - ECSはcontainerのdesired stateを維持するcontroller
   - Task Definition、Task、Service、Cluster
   - Fargate、Task RoleとExecution Role
   - App Runner、ECS Express Modeとの違い
   - Fargate TaskのNAT / VPC Endpointによる通信経路
3. [RDS vs DynamoDB](docs/ja/rds-vs-dynamodb.md)
   - SQLによるqueryとkey設計に基づくqueryの違い
   - Redisとの違い、アクセスパターンに基づくkey設計
   - Partition Key、Query、Scan、GSI
   - Multi-AZ standbyとRead Replicaの違い
   - DynamoDBがDBサーバ管理を不要にする範囲
   - 判断チェックリスト
4. [STS / SQS / SNS / EventBridge](docs/ja/sts-sqs-sns-eventbridge.md)
   - STSによる一時credential発行、SQSのQueue、SNSの配信、EventBridgeのevent routing
   - Pub/SubでPublisherとSubscriberが切り離される理由
   - SNSとEventBridgeが重なる範囲と、周辺機能の違い
   - SNS -> SQS、EventBridge -> SQSなどの組み合わせ
5. [IAM RoleとPolicy](docs/ja/iam-role-and-policy.md)
   - Roleの引受条件、Trust Policy、引受後の許可範囲
   - Identity-based PolicyとResource-based Policyの違い
   - ECS Task Role、`ecs-tasks.amazonaws.com`、`iam:PassRole`
   - Confused deputyと`aws:SourceAccount` / `aws:SourceArn`
   - Workload identityとの差
6. [AWSコストの考え方](docs/ja/aws-cost-model.md)
   - 単価より先に見るべき構造
   - EC2 / ECS / EKSの違い
   - NAT、TGW、Endpoint、Direct Connectの料金構造
   - 見積もりの出し方

### 文書ごとの章立て

| 文書 | 概要 | 選定時に参照する章 | 運用時に参照する章 |
|---|---|---|---|
| VPCネットワーク | 0. 概要、1. 基本部品、10. Direct Connect | 11. 方式比較、12. 判断順序、13. 代表構成 | 14. 障害切り分け、15. よくある誤解 |
| ECSとApp Runner | 0. 概要、1. ECSの動作モデル | 2. App Runnerとの違い、3. 移行時の確認事項 | 4. よくある誤解 |
| RDS vs DynamoDB | 0. 概要、3. 設計の順序 | 4. アクセスパターン別の比較、7. 判断チェックリスト | 8. よくある誤解 |
| STS / SQS / SNS / EventBridge | 0〜1. 全体像、4. Pub/Sub | 7. SNSとEventBridge、8. 選び方 | 9. 組み合わせ、10. 注意、11. 公式資料 |
| IAM RoleとPolicy | 0. 概要、1. RoleとPolicyの基本 | 4. ECS Task Role、5. PassRole、6. Confused deputy、8. 確認項目 | 9. よくある誤解 |
| AWSコスト | 0. 結論、1〜5. コストの構造 | 6. EC2 / ECS / EKS、9. 見積もり | 7〜8. 単価の目安、10. 公式料金資料 |

各文書は、次の順に構成している。

```text
0章  概要と全体図
前半 部品と機能
中盤 方式比較と判断
後半 例、誤解、障害切り分け、公式ドキュメント
```

### 要件・症状別の参照先

| 知りたいこと | 見る文書 |
|---|---|
| 別VPC・別アカウントとの接続方式 | [VPCネットワーク](docs/ja/aws-vpc-networking.md) 3〜9章 |
| オンプレミスからPrivate IPでAWSへ届くか | [VPCネットワーク](docs/ja/aws-vpc-networking.md) 10章 |
| S3へPrivateに接続するか | [VPCネットワーク](docs/ja/aws-vpc-networking.md) 7章、10章 |
| SGを開けたのに届かない | [VPCネットワーク](docs/ja/aws-vpc-networking.md) 1章、14章 |
| ECS Taskの必要数と維持方法 | [ECSとApp Runner](docs/ja/ecs-and-app-runner.md) 1章 |
| RDSとDynamoDBのどちらか | [RDS vs DynamoDB](docs/ja/rds-vs-dynamodb.md) 3〜4章、7章 |
| Queue、Pub/Sub、Event routingのどれか | [STS / SQS / SNS / EventBridge](docs/ja/sts-sqs-sns-eventbridge.md) 4章、7〜8章 |
| Roleの引き受け条件と許可範囲 | [IAM RoleとPolicy](docs/ja/iam-role-and-policy.md) 1〜6章 |
| コスト増加の要因と見積もり方法 | [AWSコスト](docs/ja/aws-cost-model.md) 1〜6章、9章 |

### 要件から引く早見表

| 要件 / 症状 | 参照先 | 初めに確認する条件 |
|---|---|---|
| 2つのVPC間で複数サービスへ接続したい | [VPCネットワーク](docs/ja/aws-vpc-networking.md#4-vpc-peering)、[TGW](docs/ja/aws-vpc-networking.md#5-transit-gateway) | CIDR重複、往復route、既存の中央ネットワーク |
| VPC全体を見せず、特定サービスだけ公開したい | [PrivateLink](docs/ja/aws-vpc-networking.md#6-privatelink) | NLB、Endpoint Service許可、接続受け入れ、consumer側Endpoint |
| オンプレミスからAWSのPrivate IPへ接続したい | [Direct Connect / VPN](docs/ja/aws-vpc-networking.md#10-direct-connectとオンプレミス接続) | BGP経路、冗長性、DNS、復路 |
| オンプレミスからS3へPrivate接続したい | [S3 Interface Endpoint](docs/ja/aws-vpc-networking.md#102-オンプレミスからs3へ上げる例) | DNSがEndpoint IPを返すこと、Endpoint policy、IAM/S3 policy |
| 名前解決はできるがTCP接続できない | [症状別切り分け](docs/ja/aws-vpc-networking.md#141-症状から始める) | route、SG/NACL、LB listener、target health、戻り経路 |
| Taskが起動するが外部サービスへ出られない | [ECSとApp Runner](docs/ja/ecs-and-app-runner.md#16-fargateのネットワーク到達性) | NATまたは必要なVPC Endpoint、DNS、Task SG、IAM |
| DBの問い合わせ方が先に決まっている | [RDS vs DynamoDB](docs/ja/rds-vs-dynamodb.md#7-判断チェックリスト) | access pattern、整合性、transaction、運用担当 |
| 1つの出来事を複数consumerへ届けたい | [SNSとEventBridge](docs/ja/sts-sqs-sns-eventbridge.md#7-snsとeventbridgeの違い) | fanout中心か、event routing中心か、retry/DLQ |
| 想定より請求が増えた | [AWSコスト](docs/ja/aws-cost-model.md#9-見積もりの出し方) | 稼働時間、AZ数、NAT/Endpoint、データ転送、保持期間 |

### 代表構成の作業チェック

これは設定値の代わりではなく、レビュー時に抜けを探すチェックリストである。実際のCIDR、ポート、AZ数、承認者は環境ごとに決める。

| 方式 | 作る / 設定する | 疎通前に確かめる | 運用で残すもの |
|---|---|---|---|
| Peering | accepter承認、両側route、SG/NACL | CIDR非重複、両方向route、DNS要件 | route追加の所有者、接続数増加時の移行条件 |
| TGW | attachment、TGW route table association/propagation、VPC route | attachment状態、両側TGW route、VPC subnet route | 中央route変更手順、分離境界、障害責任者 |
| PrivateLink | provider NLB/Endpoint Service、許可principal、consumer Interface Endpoint | acceptance、endpoint DNS、両側SG、target health | consumer追加・削除、承認、容量と料金 |
| Direct Connect | 接続/VIF、BGP、VGWまたはDXGW/TGW経路 | 双方向prefix、DNS、冗長経路の実切替 | 回線/BGP監視、定期failover試験、障害時のVPN等 |

各方式の具体的な順序と切り分けは[VPCネットワーク文書](docs/ja/aws-vpc-networking.md)を参照。

## 3. 接続方式の選び方

```text
ネットワーク同士をつなぐ
  VPC Peering / Transit Gateway
  相手VPCのPrivate IPへ到達する経路を設定する

サービスだけ公開する
  PrivateLink
  相手VPC全体への経路を共有せず、特定サービスへの接続を提供する

サービス接続基盤を使う
  VPC Lattice
  サービス同士の接続とIAM認可を基盤側へ寄せる

同じネットワークを共有する
  Shared VPC
  中央アカウントのSubnetを複数アカウントで使う

オンプレミスとつなぐ
  Direct Connect / VPN
  ルータ間にPrivate IPの経路を設定する。DXは物理回線、VPNは暗号化トンネル

AWSサービスへPrivateに届く
  Interface Endpoint / Gateway Endpoint
  VPC内、またはDX/VPNの先に、サービスへの入口を作る
```

## 4. 注意

- 料金はリージョン、時期、契約、割引で変わる。金額を使う前にAWS公式料金ページで再確認する。
- 会社に既存のTransit Gateway、Shared VPC、CIDR管理、出口制御がある場合は、それが技術選択より先に効く。
- ネットワーク到達性と、呼び出し元の認証・認可は別問題。SGやPrivateLinkを通ったことは、workload identityを証明しない。
- 新しい話題を追加する際は、内容を確認し、全体図、章立て、READMEの案内も合わせて更新する。

## 図の作り方

構成図にはAWS公式の[Architecture Icons](https://aws.amazon.com/architecture/icons/)を使い、アイコンの色は変更しない。通信経路は実線、制御や設定の関係は破線で示す。図の範囲を絞り、VPCやサービスの境界を明記する。図だけでは伝わらない説明は本文やキャプションに記載する。SVGを編集元として管理し、公式アイコンはSVG内に埋め込んで単体表示でも読み込めるようにする。図の一覧とルールは[案内](docs/assets/README.md)、アイコンの入手元と版は[記録](docs/assets/aws-icons/README.md)を参照。

## リポジトリ構成

```text
.
├── .github/workflows/  チェック、Pagesへのdeploy、週次の見直しレポート
├── guides/             動かして読むガイド（1つずつnpm package）
├── scripts/            サイトのチェックと見直しレポート
├── _layouts/           共通ヘッダー、言語切り替え、フッター
├── assets/             CSS、JavaScript、favicon
├── docs/               英語版Markdown
│   ├── ja/             日本語版Markdown
│   └── assets/         AWSアイコンと構成図
│       ├── ja/         日本語版構成図
│       └── aws-icons/  AWS公式アイコンと入手記録
├── index.html          英語トップページ
├── ja/index.html       日本語トップページ
├── README.md           英語版リポジトリ案内
└── README.ja.md        日本語版リポジトリ案内
```

`main`の更新は、ノートと4つのガイドのチェックが全部通ると`ci.yml`がPagesへ公開する。ガイドを編集するときは、そのディレクトリで`npm ci`、`npm run dev`、`npm run check`を使う。Actionsは確認済みのcommitへ固定し、Dependabotが週次で更新を確認する。リポジトリと公開サイトはインターネットから閲覧できるため、認証情報、顧客情報、非公開のホスト名やIPアドレスは登録しない。

## ライセンス

ノートと構成図は[CC BY 4.0](LICENSE-docs.md)、コードは[MIT](LICENSE)。ガイドは各ディレクトリのライセンスに従う。AWSのサービスアイコンはAWSのもので、[AWSの条件](docs/assets/aws-icons/README.md)に従う。
