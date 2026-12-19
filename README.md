# AWS notes

AWSのネットワーク、コンピュート、コストで忘れやすいことを、判断できる形で残すためのprivate notes。

## 最初に思い出す一行

> **TGWは道、PrivateLinkは窓口。  
> Interface Endpointは自VPC内の入口、NLBは相手側の受付。**

## 読む順番

1. [AWS VPCネットワーク詳細](docs/aws-vpc-networking.md)
   - VPC、Subnet、CIDR、Route Table、Security Group
   - ALB / NLB
   - VPC Peering、Transit Gateway、PrivateLink
   - Interface EndpointとGateway Endpoint
   - VPC Lattice、Shared VPC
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

## 判断の骨格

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

## 注意

- 料金はリージョン、時期、契約、割引で変わる。金額を使う前にAWS公式料金ページで再確認する。
- 会社に既存のTransit Gateway、Shared VPC、CIDR管理、出口制御がある場合は、それが技術選択より先に効く。
- ネットワーク到達性と、呼び出し元の認証・認可は別問題。SGやPrivateLinkを通ったことは、workload identityを証明しない。
