---
layout: default
title: ECSとApp Runner
permalink: /ja/docs/ecs-and-app-runner.html
lang: ja
en_url: /docs/en/ecs-and-app-runner.html
---

# ECSとApp Runner

最終確認: 2026-12-20

この文書では、ECSでTaskを維持する仕組みと、App Runner / ECS Express Modeとの運用境界を整理する。

## 0. 一行で思い出す

> **ECSは、containerのdesired stateを維持するcontroller。  
> App Runnerは、入口、TLS、autoscaling、deployまで全部包んだもの。**

ECSはTask DefinitionやServiceでいろいろ定義しないといけない。その代わり、network、IAM、入口の境界が全部見える。

App Runnerはその定義をAWSが裏でやる。楽だが、細かい境界は触れない。

```text
App Runner       家具付き賃貸
ECS Express Mode 最初は自動生成、後から中身を触れる
ECS Fargate      間取りと設備を自分で選ぶ賃貸
EKS              建物の運用基盤ごと借りる
```

### 図で見る全体像

```mermaid
flowchart TB
    Client["client"] --> ALB["ALB<br/>入口"]
    ALB --> TG["Target Group<br/>現在のTask一覧"]
    TG --> TaskA["Task A"]
    TG --> TaskB["Task B"]
    TG --> TaskC["Task C"]

    Service["ECS Service<br/>desired count = 3を維持"] -.-> TaskA
    Service -.-> TaskB
    Service -.-> TaskC

    Definition["Task Definition<br/>image / CPU / memory / port / Role"] -.-> Service
    Fargate["Fargate<br/>Taskを置く場所"] -.-> TaskA
    Fargate -.-> TaskB
    Fargate -.-> TaskC
```

実線はrequestの流れ、点線はECSが管理する関係である。ECS Service自体は入口ではなく、Task群を維持する管理単位。

### 章立て

```text
0 全体像と一行
1 ECSの本質
2 App Runnerとの違い
3 移行案件での見方
4 よくある誤解
5 公式ドキュメント
```

---

## 1. ECSの本質

ECSの本質は、**containerのdesired stateを維持するcontroller**である。

「このcontainerを3個、AZに分散して動かし続けて」と宣言すると、落ちたTaskを入れ替え、deploy時には新旧を入れ替える。

```text
Task Definition
  何を動かすか
  image、CPU、memory、port、env、secret、log、IAM Role

Task
  実際に動いているcontainerの組
  KubernetesのPodに近い

Service
  Taskを何個維持するか
  deploy、health check、ALB連携、autoscaling
  KubernetesのDeploymentに近い

Cluster
  ServiceやTaskを置く論理的な入れ物
```

ここで一番混ざるのがServiceである。ECS Serviceは入口ではなく、**Task群を維持する管理単位**である。入口はALBが持つ。

```text
client
  -> ALB
  -> Target Group
  -> Task A / Task B / Task C

ECS Service
  Taskが3個ある状態を維持する
```

Kubernetesとの対応はだいたい次になる。

```text
ECS Task        ≒ Kubernetes Pod
ECS Service     ≒ Kubernetes Deployment
Task Definition ≒ Pod template + container spec
ALB Target Group ≒ Kubernetes Serviceのbackend集合
ALB Listener Rule ≒ Ingress rule
Security Group  ≒ NetworkPolicyに近いが、ENI単位でIP/portを見る
```

ただし完全な対応ではない。ECSはKubernetesの汎用platformを借りるものではなく、**AWSの中でcontainerを常駐させるための薄いreconciliation loop**である。

### 1.1 Task Definitionで定義するもの

Task Definitionでは、主に次を定義する。

- container image
- CPU / memory
- container port
- environment variable
- secret参照
- log設定
- health check
- sidecar container
- Task Role
- Task Execution Role

つまり「何を、どれくらいのCPU/memoryで、どのportで、どのIAM Roleで動かすか」を定義する。

### 1.2 Serviceで定義するもの

Serviceでは、主に次を定義する。

- desired count
- subnet / Security Group
- ALB Target Groupとの連携
- deployment方式
- autoscaling
- Task配置の考え方

つまり「何個維持するか、どのsubnetとSGに入れるか、ALBへどうつなぐか」を定義する。

面倒ではあるが、その分、境界が全部見える。エンジニアとして設計を説明するには、むしろこの形が合っている。

### 1.3 FargateはECSそのものではない

FargateはECSそのものではなく、Taskの置き場所である。

```text
ECS on Fargate
  NodeをAWSが持つ
  TaskごとにENIとPrivate IPが付く
  SGをTaskへ直接付けられる
  Node patchやcapacity管理を持たない

ECS on EC2
  自分たちのEC2をNodeとして登録する
  Node運用とcapacity管理が残る
  EC2の空きを詰めれば安くできる場合がある
```

FargateではTaskが直接VPC内に入る。Private Subnetに置き、ALBのSGからだけapp portを許可する、といった設計ができる。

ただしPrivate SubnetのTaskがECRからimageを引いたり、CloudWatch LogsやSecrets Managerへ出たりするには、NAT GatewayかVPC Endpointが必要になる場合がある。

### 1.4 IAM Roleが2つある

ECSではIAM Roleが2種類ある。ここを混ぜると、アプリに過剰な権限を渡しやすい。

```text
Task Role
  アプリ自身が使う権限
  S3を読む、DynamoDBへ書く、など

Task Execution Role
  ECSがTaskを起動するための権限
  ECRからimageを引く、CloudWatch Logsへ出す、secretを読む
```

Task Roleはworkload identityに近い。Task Execution Roleは、ECSという基盤がアプリの代わりに起動処理をするための権限である。

### 1.5 EKSとの違い

EKSとの違いは、ECSがAWSの部品へ直接つながることである。

```text
EKS
  Deployment -> Service -> Ingress -> ALB Controller -> ALB
  NetworkPolicy、ServiceAccount、addonなどの抽象化がある

ECS
  Service -> Target Group -> ALB
  SG、IAM Role、CloudWatchへ直接つながる
```

EKSはKubernetesという汎用platformの上にAWSを接続する。ECSはAWSのnetwork、IAM、LBをそのまま使う。

その代わり、ECSの定義はAWS独自になる。ただし背後の概念は、desired state、reconciliation、health check、identity、network boundary、failure domainという普遍的なものである。

製品名を並べるのではなく、次を説明できればよい。

```text
サービスはstatelessなcontainerとして動かす
desired countを維持し、異常Taskを入れ替える
入口はALBで固定し、target healthで振り分ける
TaskごとにIAM Roleを分け、権限を最小化する
Node運用を持ちたくないのでECS Fargateを選んだ
代償としてAWS依存と単位コストを受け入れる
```

### 1.6 Fargateのネットワーク到達性

Fargate TaskをPrivate Subnetへ配置しても、ECR、CloudWatch Logs、Secrets Managerなどへの経路が自動で用意されるわけではない。Taskから必要なサービスへの通信方法を決める。

```text
Private SubnetのTask
  ├─ NAT Gateway経由でAWS APIへ出る
  └─ Interface / Gateway Endpointを経由して必要なAWSサービスへ出る
```

NAT Gatewayは複数の宛先へ出る汎用経路になり、処理量とAZ間通信に応じた費用が発生する。VPC Endpointは対象サービスへの経路を限定できるが、Endpointの時間料金やデータ処理料金、DNS、Endpoint policyを考慮する。どちらを選ぶかは、必要な宛先、AZ構成、通信量、運用方針で決める。

ECRからprivate imageを取得する場合は、ECRのInterface Endpointに加えてimage layerを取得するS3 Gateway Endpointも必要になる。`awslogs`でCloudWatch Logsへ送り、internet gatewayもNATも使わない構成では、Logs Interface Endpointも用意する。利用するplatform versionやdual-stack構成で条件が変わるため、Endpoint一覧は[Amazon ECRとECSの公式要件](#5-公式ドキュメント)で確認する。

Taskが起動しない場合は、ECR認証、image pull、Execution Role、Logs経路を確認する。起動後にアプリからAWS APIへ接続できない場合は、Task Role、route、Endpoint/NAT、DNS、SG、Endpoint policyを順に切り分ける。

---

## 2. App Runnerとの違い

App Runnerは、ECS Fargate的なcontainer実行の上に、入口、TLS、autoscaling、deployまで全部包んだものである。

```text
App Runner
  imageかsource codeを渡す
  HTTPS URLが自動で出る
  LB、TLS、scaling、health checkはAWS任せ
  VPCへはVPC Connector経由
  細かいnetworkやALB設定は触れない

ECS Fargate
  Task Definition、Service、ALB、SG、IAM Roleを自分で組む
  Taskが直接VPC内に入る
  sidecar、複数container、細かいdeploy制御ができる
  部品は増えるが、境界を説明しやすい
```

App Runnerは小さいHTTP APIを速く出すには楽である。ただし、別VPC、別アカウント、PrivateLink、SG、IAM Roleの境界が大事になると、隠れている部分が逆に邪魔になる。

### 2.1 現在の位置づけ

2026-12-19時点で、AWS App Runnerは2026-04-30に新規顧客向けに閉じている。既存顧客は通常通り使い続けられ、新しいresourceやserviceも作れるが、新機能追加は予定されていない。

AWSは移行先としてAmazon ECS Express Modeを推している。

### 2.2 ECS Express Mode

ECS Express Modeは、App Runner的な楽さを持ちながら、裏のECSやALB resourceには後から触れる中間型である。

container imageと2つのIAM Roleを渡すと、ECSが次を自動で用意する。

- Fargate上のECS Service
- Application Load Balancer
- auto scaling
- networking
- HTTPS
- logs / monitoringの土台

Express Mode自体に追加料金はなく、裏で作られたAWS resourceの料金を払う。

整理すると次になる。

```text
App Runner       楽だが閉じていく
ECS Express Mode 楽な入口、裏はECS
ECS Fargate      自分で組む本命
```

---

## 3. 移行案件での見方

社内サーバ群をAWSへ移行し、別VPCや別アカウントからリクエストが来る場合、ECS Fargateでは次を明示できる。

```text
入口
  internal ALB、またはPrivateLink -> NLB -> ALB

実行単位
  ECS TaskをPrivate Subnetに置く

network境界
  ALBのSGからTaskのapp portだけ許可する

identity境界
  Task Roleでアプリ権限を分ける
  Execution Roleは起動用に分ける

運用境界
  Node運用はFargateへ預ける
  desired count、deploy、health checkはECS Serviceが持つ
```

App Runnerではこの境界の一部が隠れる。速く出すにはよいが、移行設計として説明し、チームで合意し、後から障害切り分けするにはECSの方が素直な場合が多い。

判断は次でよい。

```text
小さいHTTP APIを最速で出す
  ECS Express Modeを検討する

VPC、SG、IAM、ALB、PrivateLinkの境界を設計したい
  ECS Fargateを自分で組む

Kubernetesの汎用platformやaddon ecosystemが要る
  EKSを検討する

既存App Runner serviceがある
  すぐ止まるわけではないが、新規設計の前提にはしない
```

---

## 4. よくある誤解

### 4.1 ECS Serviceは入口である

違う。ECS ServiceはTask群を維持する管理単位である。入口はALBやNLBが持つ。

### 4.2 FargateはECSの別名である

違う。ECSはcontroller、FargateはTaskの置き場所である。ECS on EC2もある。

### 4.3 App RunnerはECSより新しいから上位互換である

違う。App Runnerは抽象度が高く楽だが、networkやALBの制御は弱い。しかも新規顧客向けには閉じている。

### 4.4 AWS独自のものを使うと設計を説明できない

違う。説明すべきなのは製品名ではなく、desired state、入口、identity、network boundary、failure domain、costと可用性の代償である。

ECSは定義が多い分、その境界が見える。どこをAWSへ預け、どこを自分たちの設計として残すか決めることが大事である。

---

## 5. 公式ドキュメント

- [AWS App Runner availability change](https://docs.aws.amazon.com/apprunner/latest/dg/apprunner-availability-change.html)
- [Choosing an AWS container service](https://docs.aws.amazon.com/decision-guides/latest/decision-guides/choosing-aws-container-service.html)
- [Amazon ECS task networking options for Fargate](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-task-networking.html)
- [Amazon ECR interface VPC endpoints](https://docs.aws.amazon.com/AmazonECR/latest/userguide/vpc-endpoints.html)
- [Amazon ECS interface VPC endpoints](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/vpc-endpoints.html)
