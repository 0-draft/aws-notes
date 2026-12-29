# ノートの探し方

[English](../lookup.md)

## 要件や症状から探す

| 要件 / 症状 | 参照先 | 初めに確認する条件 |
|---|---|---|
| 2つのVPC間で複数サービスへ接続したい | [VPCネットワーク](aws-vpc-networking.md#4-vpc-peering)、[TGW](aws-vpc-networking.md#5-transit-gateway) | CIDR重複、往復route、既存の中央ネットワーク |
| VPC全体を見せず、特定サービスだけ公開したい | [PrivateLink](aws-vpc-networking.md#6-privatelink) | NLB、Endpoint Service許可、接続受け入れ、consumer側Endpoint |
| オンプレミスからAWSのPrivate IPへ接続したい | [Direct Connect / VPN](aws-vpc-networking.md#10-direct-connectとオンプレミス接続) | BGP経路、冗長性、DNS、復路 |
| オンプレミスからS3へPrivate接続したい | [S3 Interface Endpoint](aws-vpc-networking.md#102-オンプレミスからs3へ上げる例) | DNSがEndpoint IPを返すこと、Endpoint policy、IAM/S3 policy |
| 名前解決はできるがTCP接続できない | [症状別切り分け](aws-vpc-networking.md#141-症状から始める) | route、SG/NACL、LB listener、target health、戻り経路 |
| Taskが起動するが外部サービスへ出られない | [ECSとApp Runner](ecs-and-app-runner.md#16-fargateのネットワーク到達性) | NATまたは必要なVPC Endpoint、DNS、Task SG、IAM |
| DBの問い合わせ方が先に決まっている | [RDS vs DynamoDB](rds-vs-dynamodb.md#7-判断チェックリスト) | access pattern、整合性、transaction、運用担当 |
| 1つの出来事を複数consumerへ届けたい | [SNSとEventBridge](sts-sqs-sns-eventbridge.md#7-snsとeventbridgeの違い) | fanout中心か、event routing中心か、retry/DLQ |
| 想定より請求が増えた | [AWSコスト](aws-cost-model.md#9-見積もりの出し方) | 稼働時間、AZ数、NAT/Endpoint、データ転送、保持期間 |

## 知りたいことから探す

| 知りたいこと | 見る文書 |
|---|---|
| 別VPC・別アカウントとの接続方式 | [VPCネットワーク](aws-vpc-networking.md) 3〜9章 |
| オンプレミスからPrivate IPでAWSへ届くか | [VPCネットワーク](aws-vpc-networking.md) 10章 |
| S3へPrivateに接続するか | [VPCネットワーク](aws-vpc-networking.md) 7章、10章 |
| SGを開けたのに届かない | [VPCネットワーク](aws-vpc-networking.md) 1章、14章 |
| ECS Taskの必要数と維持方法 | [ECSとApp Runner](ecs-and-app-runner.md) 1章 |
| RDSとDynamoDBのどちらか | [RDS vs DynamoDB](rds-vs-dynamodb.md) 3〜4章、7章 |
| Queue、Pub/Sub、Event routingのどれか | [STS / SQS / SNS / EventBridge](sts-sqs-sns-eventbridge.md) 4章、7〜8章 |
| Roleの引き受け条件と許可範囲 | [IAM RoleとPolicy](iam-role-and-policy.md) 1〜6章 |
| コスト増加の要因と見積もり方法 | [AWSコスト](aws-cost-model.md) 1〜6章、9章 |

## 章から探す

| 文書 | 概要 | 選定時に参照する章 | 運用時に参照する章 |
|---|---|---|---|
| VPCネットワーク | 0. 概要、1. 基本部品、10. Direct Connect | 11. 方式比較、12. 判断順序、13. 代表構成 | 14. 障害切り分け、15. よくある誤解 |
| ECSとApp Runner | 0. 概要、1. ECSの動作モデル | 2. App Runnerとの違い、3. 移行時の確認事項 | 4. よくある誤解 |
| RDS vs DynamoDB | 0. 概要、3. 設計の順序 | 4. アクセスパターン別の比較、7. 判断チェックリスト | 8. よくある誤解 |
| STS / SQS / SNS / EventBridge | 0〜1. 全体像、4. Pub/Sub | 7. SNSとEventBridge、8. 選び方 | 9. 組み合わせ、10. 注意、11. 公式資料 |
| IAM RoleとPolicy | 0. 概要、1. RoleとPolicyの基本 | 4. ECS Task Role、5. PassRole、6. Confused deputy、8. 確認項目 | 9. よくある誤解 |
| AWSコスト | 0. 結論、1〜5. コストの構造 | 6. EC2 / ECS / EKS、9. 見積もり | 7〜8. 単価の目安、10. 公式料金資料 |

## 接続方式の選び方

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

ネットワーク到達性と、呼び出し元の認証・認可は別問題である。SGやPrivateLinkを通ったことは、workload identityを証明しない。

## 接続方式ごとの確認項目

| 方式 | 作る / 設定する | 疎通前に確かめる | 運用で残すもの |
|---|---|---|---|
| Peering | accepter承認、両側route、SG/NACL | CIDR非重複、両方向route、DNS要件 | route追加の所有者、接続数増加時の移行条件 |
| TGW | attachment、TGW route table association/propagation、VPC route | attachment状態、両側TGW route、VPC subnet route | 中央route変更手順、分離境界、障害責任者 |
| PrivateLink | provider NLB/Endpoint Service、許可principal、consumer Interface Endpoint | acceptance、endpoint DNS、両側SG、target health | consumer追加・削除、承認、容量と料金 |
| Direct Connect | 接続/VIF、BGP、VGWまたはDXGW/TGW経路 | 双方向prefix、DNS、冗長経路の実切替 | 回線/BGP監視、定期failover試験、障害時のVPN等 |

レビュー時に抜けを探すためのチェックリストである。CIDR、ポート、AZ数、承認者は環境ごとに決める。具体的な順序と切り分けは[VPCネットワーク文書](aws-vpc-networking.md)を参照。
