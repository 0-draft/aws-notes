---
layout: default
title: AWSコストの考え方
permalink: /ja/docs/aws-cost-model.html
lang: ja
en_url: /docs/aws-cost-model.html
---

# AWSコストの考え方

最終確認: 2026-12-19

この文書では、AWSコストを容量・可用性・データ移動・運用・契約の構造に分け、前提を明示した見積もりを組み立てる。

料金はリージョン、時期、契約、割引で変わる。この文書の金額は、東京リージョンのlist priceを前提にした目安である。見積もりに使う前に公式料金ページで再確認する。

## 0. 結論

AWSコストは、単価表より次の5つで決まる。

1. **使っていない容量をどれだけ持つか**
2. **可用性を何倍にするか**
3. **データをどこへ、どれだけ動かすか**
4. **運用作業を自社で担うか、managed serviceを利用するか**
5. **将来の利用量をどれだけ約束するか**

EC2、ECS、EKSの単価が近く見えるのは、実質的に同じ計算容量を買っているからである。差が出るのは、空き容量を誰が持ち、運用部品をどれだけ抱えるかである。

### 図で見る全体像

<figure tabindex="0"><img src="{{ '/docs/assets/ja/cost-structure.svg' | relative_url }}" alt="AWSのコスト構造"><figcaption>コストを決める5つの構造要因。</figcaption></figure>

見積もりで先に見るのは、単価の細部よりこの5つの掛け算である。特に、使っていない容量と冗長化の倍率は、単価10%の差より大きく効く。

### 章立て

- [0. 結論](#0-結論)
- [1. 容量予約と稼働率](#1-容量予約と稼働率)
- [2. 可用性は倍率](#2-可用性は倍率)
- [3. データ移動は高い](#3-データ移動は高い)
- [4. Managed serviceは運用費の変換](#4-managed-serviceは運用費の変換)
- [5. 割引は柔軟性を売る](#5-割引は柔軟性を売る)
- [6. EC2 / ECS / EKS](#6-ec2--ecs--eks)
- [7. ネットワーク単価の目安](#7-ネットワーク単価の目安)
- [8. コンピュート単価の目安](#8-コンピュート単価の目安)
- [9. 見積もりの出し方](#9-見積もりの出し方)
- [10. 公式料金資料](#10-公式料金資料)

---

## 1. 容量予約と稼働率

EC2、EKS Node、RDS、NAT Gatewayなどは、使っていなくても存在する間は課金される。

```text
月額 ≒ 単価 × 台数 × 稼働時間
```

CPU使用率が10%でも、EC2を24時間置けば24時間分払う。単価が10%安いinstanceより、台数を半分にできる設計の方が効く。

LambdaやFargateは容量を細かく切り売りする代わりに、単位容量あたりの単価は高めになる。

```text
EC2
  容量をまとめて借りる
  詰め込めば安い
  空き容量は自分の損

Fargate
  Task単位で借りる
  Node管理と空き容量を持たない
  単位容量は高め

Lambda
  実行時間だけ借りる
  短時間・間欠処理では安い
  常時実行では高くなりやすい
```

AWSは計算能力そのものより、**柔軟性**を売っている。

---

## 2. 可用性は倍率

可用性要件はコストへ倍率で効く。

```text
1 AZ
  → 3 AZで約3倍の固定部品

本番だけ
  → dev / staging / prodで環境数倍

ログ保持7日
  → 1年保持で保存量と検索コスト増
```

特に固定費が増えるもの:

- NAT GatewayをAZごとに置く
- Interface EndpointをAZごとに置く
- EKS NodeをAZごとに置く
- 環境ごとにcluster、ALB、DBを持つ
- backupとsnapshotを長く残す

単価10%の差より、構成倍率の方が大きい。

---

## 3. データ移動は高い

保存そのものより、データを動かす方が高くなりやすい。

課金が積み上がる例:

```text
Private Subnetからinternetへ1GB送る
  NAT Gateway処理料
  + internet data transfer out
  + 条件によりcross-AZ
```

ネットワーク設計はコスト設計でもある。

- 同じAZ内のPrivate IP通信は安い、または無料の範囲が多い
- AZをまたぐと課金される場合がある
- リージョンをまたぐと高くなる
- internetへ出すとさらに高くなる
- NAT、TGW、PrivateLink、Latticeなどを通るたびに処理料が積む場合がある
- Direct Connectは接続容量と接続種別に応じたport-hour課金に加え、pay-as-you-goではAWSからの送信量に応じたDTO課金がある。回線事業者の費用も別途確認する。

S3やDynamoDBへGateway Endpointを使うと、NATを通さずに済み、Endpoint料金もかからない。Interface Endpointは時間課金と通信量課金があるが、NATより安くなる場合がある。

---

## 4. Managed serviceは運用費の変換

RDS、Fargate、EKS、ElastiCacheなどは、自前EC2より単位価格が高く見えることがある。

代わりにAWSへ移るもの:

- patch
- backup
- failover
- upgradeの一部
- 障害時の復旧作業
- 夜間対応の一部

つまり、managed serviceは「AWS料金が増える代わりに、人件費と運用リスクを減らす」選択である。

安いかどうかは、社内エンジニアの時間単価と、障害時に誰が起きるかまで含めて判断する。

---

## 5. 割引は柔軟性を売る

### 5.1 On-Demand

通常料金。いつでも止められる。検証環境や変動が大きい用途向き。

### 5.2 Savings Plans

1年または3年、一定の利用額を約束する代わりに割引を受ける。使わなくても約束分は払う。

本番の安定した土台部分へ当てるのが基本である。

### 5.3 Spot

AWSの空き容量を安く借りる。AWSが容量を必要としたら、短い通知で回収される。

再実行できるbatch、CI、検証、冗長化されたworker向き。止まると困る単一の本番サービスへそのまま使うものではない。

```text
On-Demand      自由を買う
Savings Plans  約束して割引を受ける
Spot           中断リスクを引き受けて割引を受ける
```

---

## 6. EC2 / ECS / EKS

### 6.1 必要な部品

EC2最小構成:

```text
EC2
EBS
Security Group
IAM Role
```

ただし本番では、障害復旧、deploy、backup、patchを自分で設計する。

ECS Fargate:

```text
ECS Cluster
Task Definition
ECS Service
ECR image
IAM Role
Security Group
ALB（外部公開する場合）
```

部品はEC2より多いが、多くはAWSの設定objectである。Node管理はなく、ECS control planeのcluster料金はない。

EKS:

```text
EKS Cluster
Node Group または Fargate
Deployment / Service / Ingress
ECR image
IAM Role / Pod Identity
AWS Load Balancer Controller
EBS CSI Driver
CoreDNS / VPC CNIなどのaddon
logs / metrics
```

部品数だけでなく、自分たちで管理する層が厚い。

### 6.2 なぜEKSが高いと言われるのか

EKSの単位計算価格が極端に高いわけではない。高いのは、本番らしく組んだときの最小構成と周辺部品である。

例として、2 vCPU / 8 GiB級を東京リージョンで常時動かす目安は次の通り。2026-12-19時点の概算である。

| 方式 | 月額目安 |
|---|---:|
| EC2 `m7i.large` 1台 | 約$95 |
| ECS Fargate x86 1 Task + ALB | 約$124 |
| EKS 3 AZにNode各1台 + cluster + ALB | 約$376 |

EKSの例には、NAT、EBS、logs、monitoring、addonなどを含めていない。

EKSが高くなる要因:

- cluster料金
- AZごとのNode
- Nodeの空き容量
- system PodとDaemonSet
- resource requestの過大見積もり
- ALB / NLB、NAT、EBS、logs、observability
- dev / staging / prodでclusterを分ける
- Kubernetes upgradeを遅らせた場合のextended support料金
- upgrade、addon、ingress、storage、node管理の運用工数

逆に、大きな共有clusterに多数サービスを詰め込み、Node稼働率が高いなら、cluster料金は誤差になる。既存clusterに空きがあるなら、Podを1つ足す限界費用はほぼ0の場合もある。

正確な言い方は次である。

> EKSの単価が高いのではなく、小さいworkloadに対して最小構成と運用部品が重い。

### 6.3 Kubernetes用語の対応

```text
Kubernetes Service
  Pod群への固定の入口
  代表電話番号

Ingress
  外部HTTPの受付rule
  host / pathでServiceへ振り分ける宣言

Ingress Controller
  Ingress宣言を見てALBなどを実際に作る部品

NetworkPolicy
  Pod単位の通信filter
  SGに近いが、labelとnamespaceで指定する
```

ECSとの対応:

| Kubernetes | ECS / AWS |
|---|---|
| Pod | Task |
| Deployment | ECS Service |
| Service | Target Group + 内部DNSに近い |
| Ingress | ALB Listener Rule |
| NetworkPolicy | 直接対応なし。SGで制御 |
| ServiceAccount / Pod Identity | Task IAM Role |

注意: Kubernetes ServiceとECS Serviceは名前が同じでも役割が違う。

```text
Kubernetes Service = Pod群への固定入口
ECS Service        = Task群の維持・deploy管理単位
```

---

## 7. ネットワーク単価の目安

東京リージョン、2026-12-19時点の概算。730時間を1か月とする。

### 7.1 固定費

| 部品 | 単価目安 | 月額目安 |
|---|---:|---:|
| Transit Gateway VPC attachment | $0.07/時間・attachment | $51.10 |
| NAT Gateway | $0.062/時間・AZ | $45.26 |
| Site-to-Site VPN | 約$0.048/時間・connection | 約$35.04 |
| VPC Lattice service | $0.0325/時間・service | $23.73 |
| ALB / NLB | $0.0243/時間・台 | $17.74 |
| Interface Endpoint | $0.014/時間・AZ | $10.22 |
| Public IPv4 | $0.005/時間・個 | $3.65 |
| VPC Peering | 接続自体は無料 | $0 |
| Gateway Endpoint | 無料 | $0 |
| Internet Gateway / Route Table / SG | 時間課金なし | $0 |

ALB/NLBには容量unit課金が別にある。

### 7.2 通信量

| 経路 | 単価目安 |
|---|---:|
| Internet data transfer out | $0.114/GB |
| Inter-region transfer | 宛先により約$0.09/GB |
| NAT Gateway処理 | $0.062/GB |
| VPC Lattice処理 | $0.0325/GB |
| Transit Gateway処理 | $0.02/GB |
| PrivateLink処理 | $0.01/GBから |
| Cross-AZ | $0.01/GB・方向 |
| 同一AZ Private IP | 原則無料の範囲が多い |
| Gateway Endpoint | Endpoint料金なし |

課金は積み上がる。NAT経由でinternetへ出す場合は、NAT処理料とinternet転送料の両方がかかる。

### 7.3 Direct Connect

Pay-as-you-goではport-hourとData Transfer Out（DTO）が課金される。port-hour単価は接続容量と専用接続 / hosted connectionの区分で異なる。DTOは送信元AWS RegionとDirect Connect locationに依存し、AWSへの転送は$0/GBである。回線事業者やcross-connectの費用は別途発生する。対象の専用接続ではflat-rate pricingも選択でき、指定されたRegionとlocation間のDTOをtier料金に含める。port-hour課金は残る。見積もり時にlocation、capacity、対象経路、課金方式を確認する。

---

## 8. コンピュート単価の目安

2 vCPU / 8 GiBを常時動かす場合の東京リージョン概算。2026-12-19時点。

| 方式 | 時間単価 | 月額目安 |
|---|---:|---:|
| ECS Fargate x86 | 約$0.145 | 約$106 |
| EC2 `m7i.large` | $0.1302 | 約$95 |
| ECS Fargate ARM | 約$0.127 | 約$93 |
| EC2 `m8g.large` Graviton | $0.1159 | 約$85 |

EKS standard supportはclusterあたり約$0.10/時間、月約$73で、Node料金が別にかかる。Extended supportは約$0.60/時間、月約$438になるため、upgrade遅延はコスト面でも重い。

LambdaはGB-second課金である。短時間処理では安いが、常時実行するとEC2やFargateより高くなりやすい。

---

## 9. 見積もりの出し方

見積もりでは、利用量や料金の不確実性を考慮し、前提条件と調整可能な項目を明記する。

### 9.1 点ではなく範囲で出す

```text
月額 80万円
```

ではなく、

```text
通常時 65〜80万円/月
trafficが2倍なら 85〜105万円/月
```

のように出す。

### 9.2 前提を数字の横に書く

- 24時間稼働か
- 何AZか
- 検証環境を含むか
- 月間trafficはどれくらいか
- log保持期間は何日か
- Savings Plansを適用しているか
- 為替はいくらで計算したか
- 税込か税抜か

前提がない数字は、後で全員が違う意味で読む。

### 9.3 Bufferは明示する

各項目へこっそり倍率を掛けるのではなく、

```text
積み上げ小計 70万円
不確実性buffer 15%
合計 80.5万円
```

と分ける。削るかどうかを判断できる。

### 9.4 最小構成と推奨構成を並べる

```text
最小構成
  1 AZ、検証環境なし、log 7日
  安いが、AZ障害と運用に弱い

推奨構成
  3 AZ、検証環境あり、log 30日
  高いが、可用性と運用が成立する
```

「高い」と言われたら、金額交渉ではなく、どの可用性・運用範囲を削るかの議論へ変換する。

### 9.5 未確定の割引を先に入れない

Savings Plans、社内割引、Spot削減は、条件が確定する前に見積もりへ入れない。入れるなら前提として明示する。

### 9.6 増える理由を先に書く

- 利用チームが増える
- trafficが増える
- log量が増える
- 環境が増える
- データ保持期間が伸びる

後から増えたときに、見積もりミスなのか、利用増なのかを分けられる。

### 9.7 見積もりに記載する項目

```text
前提
範囲
明示したbuffer
削れる場所
増える条件
```

承認を得るために費用を過小評価すると、実績との差異の説明が難しくなる。費用範囲と前提条件を明記する。

## 10. 公式料金資料

- [AWS Pricing Calculator](https://calculator.aws/)
- [Amazon EKSの料金](https://aws.amazon.com/eks/pricing/)
- [AWS data transfer pricing](https://aws.amazon.com/ec2/pricing/on-demand/#Data_Transfer)
- [AWS Savings Plans](https://aws.amazon.com/savingsplans/)
- [AWS Direct Connectの従量制料金](https://aws.amazon.com/jp/directconnect/pricing/pay-as-you-go/)
- [AWS Direct Connectの定額料金](https://aws.amazon.com/jp/directconnect/pricing/flat-rate/)
