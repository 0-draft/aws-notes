---
layout: default
title: AWS VPCネットワーク詳細
permalink: /ja/docs/aws-vpc-networking.html
lang: ja
en_url: /docs/aws-vpc-networking.html
---

# AWS VPCネットワーク詳細

最終確認: 2026-12-20

本書では、接続要件に基づく方式選定、構成、疎通失敗時の確認手順を説明する。方式選定は[判断順序](#12-移行ケースでの判断順序)、構築時は[代表構成](#13-代表構成)、障害発生時は[障害切り分け](#14-障害切り分け)を参照する。

## 0. 概要

> **Transit GatewayはVPC間の経路を集約し、PrivateLinkはサービス単位の接続を提供する。Interface Endpointはconsumer側VPCに配置し、provider側サービスはNLBまたはGWLBを通じて公開する。**

次の構成要素は異なる機能を持つ。

| 部品 | 役割 | 似たものではない |
|---|---|---|
| Route Table | 宛先IPに対する次ホップを決める | 許可・拒否を判定するものではない |
| Security Group | ENI単位で通信を許可する | 経路を設定するものではない |
| ALB / NLB | 変わるtarget群へ固定の入口を作る | VPC同士をつなぐものではない |
| PrivateLink | 特定サービスへの専用接続を作る | VPC全体へのルーティングではない |

通信の成立には、次の条件がすべて必要である。

```text
名前解決できる
  AND 往路のrouteがある
  AND 復路のrouteがある
  AND Security Group / NACLが許可する
  AND listener / target / アプリが応答する
  AND TLS・認証・認可が通る
```

どれか1つ欠けても通信できない。「SGを開けたのに届かない」は、たいていrouteかDNSかtarget healthの問題である。

### 図で見る全体像

<figure tabindex="0"><img src="{{ '/docs/assets/ja/vpc-networking.svg' | relative_url }}" alt="AWSネットワークの接続方式"><figcaption>ルーティング接続とサービス単位の接続。</figcaption></figure>

この図で分けるべきなのは、接続方式と入口と許可である。

```text
Peering / TGW / PrivateLink  接続方式
Direct Connect               オンプレミスとAWSのルータ間を物理回線でつなぐ
ALB / NLB                    固定の入口をどこに置くか
Route Table                  次ホップの選択
Security Group               誰を通すか
IAM / mTLS / アプリ認証      呼び出し元が誰か
```

### 章立て

- [0. 概要](#0-概要)
- [1. VPCの基本部品](#1-vpcの基本部品)
- [2. ALBとNLB](#2-albとnlb)
- [3. ネットワーク接続で実現できること](#3-ネットワーク接続で実現できること)
- [4. VPC Peering](#4-vpc-peering)
- [5. Transit Gateway](#5-transit-gateway)
- [6. PrivateLink](#6-privatelink)
- [7. Interface EndpointとGateway Endpoint](#7-interface-endpointとgateway-endpoint)
- [8. VPC Lattice](#8-vpc-lattice)
- [9. Shared VPC](#9-shared-vpc)
- [10. Direct Connectとオンプレミス接続](#10-direct-connectとオンプレミス接続)
- [11. 方式比較](#11-方式比較)
- [12. 移行ケースでの判断順序](#12-移行ケースでの判断順序)
- [13. 代表構成](#13-代表構成)
- [14. 障害切り分け](#14-障害切り分け)
- [15. よくある誤解](#15-よくある誤解)
- [16. 用語集](#16-用語集)
- [17. 公式ドキュメント](#17-公式ドキュメント)

<a id="このページ内の目次"></a>

---

## 1. VPCの基本部品

### 1.1 VPC

VPCは、AWSアカウント内に作る論理的に分離された仮想ネットワークである。

```text
AWSアカウント
└── VPC: 10.20.0.0/16
    ├── Subnet A: 10.20.1.0/24  (AZ-a)
    ├── Subnet B: 10.20.2.0/24  (AZ-c)
    └── Subnet C: 10.20.3.0/24  (AZ-d)
```

VPCを作るときにCIDRを決める。`10.0.0.0/16`はよくある例にすぎず、全VPCがその値になるわけではない。

よく使うprivate IPv4範囲は次の3つである。

```text
10.0.0.0/8
172.16.0.0/12
192.168.0.0/16
```

AWSのDefault VPCは通常`172.31.0.0/16`を使う。Default VPCにはInternet Gateway、public subnet、routeなどが最初から用意されているため、自分で作るVPCとは初期状態が違う。

### 1.2 CIDRの重複

孤立したVPC同士なら、同じCIDRでも動く。

```text
VPC A: 10.0.0.0/16
VPC B: 10.0.0.0/16
```

それぞれのVPC内では、`10.0.1.10`が自分のVPC内の宛先として解釈されるからである。

しかし、PeeringやTransit Gatewayでネットワーク同士をつなぐと、同じIPがどちら側を指すのか決められない。

```text
10.0.1.10へ送る
  → VPC Aの10.0.1.10なのか
  → VPC Bの10.0.1.10なのか
  → routeでは区別できない
```

そのため、PeeringとTransit Gatewayでは、原則として重複CIDR同士を通常のIP routingでつなげない。

PrivateLinkは例外になる。接続元は相手VPCのIPへ直接routeせず、自VPC内のInterface Endpointへ送るため、相手VPCのCIDRが重複していても成立しうる。

Transit Gatewayには、attachment単位の1:1 NATもある。CIDRを同じ長さの別CIDRへ対応付けるので、重複したネットワーク同士でも変換後のアドレスで通信できる。statelessでIPv4専用である。両側が同じCIDRなら、両側とも変換する。appliance modeを有効にしたVPC attachmentでは使えない。

将来の接続を考慮し、組織のネットワーク担当がCIDRを割り当てる場合が多い。既存のCIDR台帳を確認せず`10.0.0.0/16`を選ぶと、既存TGWへの接続時に重複する可能性がある。

### 1.3 Subnet

SubnetはVPCのCIDRを切り分けた範囲で、1つのAvailability Zoneに属する。

```text
VPC: 10.20.0.0/16

Subnet public-a:   10.20.1.0/24  AZ-a
Subnet private-a:  10.20.11.0/24 AZ-a
Subnet public-c:   10.20.2.0/24  AZ-c
Subnet private-c:  10.20.12.0/24 AZ-c
```

EC2、ECS Task、EKS Node、Interface Endpointなどを置くときはSubnetを指定する。Subnetを選ぶことで、次が決まる。

- 所属するAZ
- 割り当てられるPrivate IPの範囲
- 適用されるRoute Table
- そのSubnetから到達できる宛先

Subnetを分ける主な理由は次の2つである。

1. AZ障害に備えて複数AZへ分散する
2. internetへ出る区画と出ない区画など、routeを分ける

Subnet名に`public`や`private`と書いても、それだけで性質は決まらない。Route Tableで決まる。

### 1.4 Route Table

Route Tableは「宛先CIDRへ送るとき、次にどこへ渡すか」を決める。

新規VPCの基本形は、VPC内部向けのlocal routeだけである。

```text
Destination       Target
10.20.0.0/16      local
```

この状態では同じVPC内では通信できるが、internet、別VPC、オンプレミスへは行けない。必要なrouteを足す。

```text
Destination       Target
10.20.0.0/16      local
10.30.0.0/16      Transit Gateway
0.0.0.0/0         NAT Gateway
```

route選択では、原則として宛先に最も長く一致するprefix、つまりlongest prefix matchが優先される。

重要なのは往復両方である。

```text
接続元SubnetのRoute Table
  移行先CIDR → TGW / Peering

移行先SubnetのRoute Table
  接続元CIDR → TGW / Peering
```

往路だけあって復路がないと、TCP接続は成立しない。

### 1.5 Public SubnetとPrivate Subnet

Public Subnetとは、Route TableにInternet GatewayへのrouteがあるSubnetである。

```text
Destination       Target
10.20.0.0/16      local
0.0.0.0/0         Internet Gateway
```

Private Subnetは、Internet Gatewayへの直接routeがないSubnetである。NAT Gatewayへのrouteがある場合もPrivate Subnetと呼ぶ。

```text
Destination       Target
10.20.0.0/16      local
0.0.0.0/0         NAT Gateway
```

Public Subnetに置いただけでEC2がinternet公開されるわけではない。少なくとも次が必要になる。

- Public IPまたはElastic IP
- Internet Gatewayへのroute
- Security Groupの許可
- アプリが待ち受けていること

別VPCや別アカウントからの社内アクセスだけなら、移行先サーバをPublic Subnetへ置く必要は通常ない。Public Subnetが要る代表例は次である。

- internet-facing ALB / NLB
- NAT Gateway
- 意図的にinternetへ公開する入口

### 1.6 Internet GatewayとNAT Gateway

Internet Gatewayは、VPCとinternetの境界である。Public IPを持つresourceがinternetと双方向通信するために使う。

NAT Gatewayは、Private Subnetのresourceがinternetへ接続を開始し、その応答を受け取るための出口である。

```text
Private Subnetのサーバ
  → NAT Gateway（Public Subnet内）
  → Internet Gateway
  → internet
```

NAT Gatewayは、internet側からPrivate Subnetのサーバへ新規接続を開始させる入口ではない。

NAT GatewayはAZ単位で置くのが基本である。1台だけだと、そのAZ障害時に他AZからも出口を失う構成になりやすい。固定費と通信量課金がかかるため、コストでも目立つ。

Regional NAT Gatewayを選ぶと、1つのNAT GatewayがworkloadのあるAZへ自動で広がり、Public Subnetも要らない。課金はAZごとにかかる。新しいAZへの拡張には最大60分かかることがあり、private NATには対応しない。

### 1.7 Security Group

Security GroupはENI、つまりネットワークインターフェース単位のstateful firewallである。

```text
Route Table: 必要な経路があるか
Security Group: 通ってよいか
```

SGだけ開けてもrouteがなければ届かない。routeがあってもSGが許可しなければ届かない。

SGはallow ruleだけを持ち、明示的なdeny ruleは書けない。許可に一致しない通信は落ちる。

statefulなので、許可された接続の戻り通信は、反対方向のruleを別に書かなくても通るのが基本である。ただし、新規接続を開始する方向のegress/ingressは必要である。

SGのsourceにはCIDRだけでなく、条件を満たせば別SGを指定できる。SG参照は「そのSGが付いたENIから来た通信」を許可する形になる。

ただしSGはworkload identityではない。

```text
SGで分かること
  許可されたIP範囲、またはSGを持つENIから来た

SGで分からないこと
  どのサービスアカウントか
  どのユーザーに委譲されたか
  その操作をしてよいか
```

呼び出し元認証・認可が必要なら、mTLS、IAM、OAuth、アプリ層の認可などを別に設計する。

### 1.8 Network ACL

Network ACLはSubnet単位のstateless firewallである。allowとdenyの両方を書ける。

SGと違いstatefulではないため、戻り通信用のephemeral portも考慮する必要がある。通常はSGが主で、NACLはSubnet境界の粗い制御や明示denyに使う。

### 1.9 DNS

接続方式とは別に、名前解決が必要である。

```text
api.internal.example.com
  → DNS
  → 10.30.1.25 またはInterface EndpointのPrivate IP
  → route / PrivateLink
```

PeeringやTGWで接続しても、相手VPCのPrivate Hosted Zoneが自動的に参照可能になるわけではない。Route 53 Private Hosted ZoneのVPC associationまたは社内DNSの設定が別途必要である。

問い合わせた名前がPrivate Hosted Zoneのドメインに一致し、recordがない場合、既定ではNXDOMAINが返る。同名のPublic Hosted Zoneは参照されない。Advanced tierのpublic DNS fallback（既定は無効）を有効にすると、publicの答えが返る。

PrivateLinkではInterface Endpoint用のDNS名が発行される。条件を満たせばPrivate DNS名を使って、通常のサービス名をInterface Endpointへ解決させることもできる。

VPC間通信では、役割を次の順で分けると混ざりにくい。

```text
接続元VPC
  Route 53
    api.internal.example.com → 10.1.2.3
        ↓
  Route Table
    10.1.0.0/16 → TGW / Peering
        ↓
移行先VPCへ到着
        ↓
  宛先IP 10.1.2.3 のENI
        ↓
  Security Group
    接続元CIDRから443を許可しているか
        ↓
  ALB / ECS Task / EC2
```

Route 53は宛先名をIP addressへ解決し、Route Tableは次ホップを選択する。移行先VPC内の通信可否は、宛先IP、port、適用されるSGなどで決まる。

ALB宛てなら、その先はさらに分かれる。

```text
ALBのSG
  443を許可
    ↓
ALB Listener Rule
  host / pathで振り分け
    ↓
Target Group
    ↓
ECS Task
  Task側SGでもALBからの通信を許可
```

要点は次のとおり。

```text
Route 53    住所
Route Table 経路選択
SG          宛先のドア
ALB         その先の振り分け
```

---

## 2. ALBとNLB

### 2.1 なぜLoad Balancerが要るのか

サーバ1台へ直接接続するだけならLBは必須ではない。

LBが要るのは、変わり続けるtarget群に対して固定の入口を作りたいときである。

```text
呼び出し側
  → ALB / NLB（固定の入口）
  → Target Group
  → サーバA / サーバB / ECS Task / Pod
```

LBがあると次ができる。

- targetが増減・入れ替わっても入口を変えない
- health checkで異常targetへ送らない
- 複数AZへ分散する
- listener portとtarget portを分ける
- TLS終端やroutingを行う

LBは次の部品でできている。

```text
Listener
  何番port、どのprotocolで受けるか

Rule（主にALB）
  host、path、headerなどで振り分け先を決める

Target Group
  振り分け先targetの集合とhealth check

Target
  EC2、IP、ECS Task、Pod、Lambda、ALBなど
```

### 2.2 ALB

ALBはLayer 7、つまりHTTP/HTTPSを見るLoad Balancerである。

できることの代表例:

- host-based routing
- path-based routing
- header、query stringなどによるrule
- TLS終端
- HTTP redirect、fixed response
- WAF連携
- 認証連携

```text
api.example.com/v1/*  → api Target Group
api.example.com/admin/* → admin Target Group
```

HTTP APIの入口としては通常ALBが素直である。

### 2.3 NLB

NLBはLayer 4、つまりTCP/UDP/TLSなどの接続を流すLoad Balancerである。HTTPのhostやpathでは振り分けない。

向いている場面:

- TCP、UDP、TLS passthrough
- HTTP以外のprotocol
- 固定IPが欲しい場面
- PrivateLinkのEndpoint Serviceの受け口
- client source IPを保持したい場面

NLBにもhealth checkはある。TCP health checkなら接続できるか、HTTP/HTTPS health checkなら指定pathへの応答を見る。

### 2.4 internalとinternet-facing

ALB/NLBには、internet-facingとinternalがある。

```text
internet-facing
  Public Subnetに置く
  DNS名はPublic IPへ解決される
  internetから到達しうる

internal
  Private Subnetに置く
  DNS名はPrivate IPへ解決される
  VPC内、またはrouteが通ったネットワークから到達する
```

別VPCからの社内アクセスなら、通常はinternal ALBでよい。internetへ公開する必要はない。

### 2.5 PrivateLinkでNLBが必須な理由

自前サービスをPrivateLinkで公開する場合、Endpoint Serviceの受け口にはNLBまたはGateway Load Balancerが必要である。普通のAPIサービスならNLBを使う。

ALBを直接Endpoint Serviceにはできない。HTTP routingが必要なら、NLBの後ろにALBを置く。

```text
Interface Endpoint
  → PrivateLink
  → NLB
  → ALB
  → Target Group
  → サービス
```

NLBのTarget GroupでALBをtargetにする構成である。ただし、部品と課金と障害点が増えるため、path routingなどが本当に必要か確認する。

AWSマネージドサービスへPrivateLink接続する場合は、自分でNLBを作らない。AWS側がEndpoint Serviceを用意している。

---

## 3. ネットワーク接続で実現できること

ネットワーク接続は、相手VPC内のPrivate IPへ到達する経路を設定する方式である。

利点:

- 任意のPrivate IPへ到達できる
- 任意のport、protocolを使いやすい
- 双方向に新規接続を開始できる
- サービスごとにInterface Endpointを作らなくてよい
- 既存の社内ネットワークに近い感覚で移行できる
- DB、cache、管理portなど、HTTP以外の通信も扱いやすい

代償:

- 到達範囲が広い
- CIDR重複を避ける必要がある
- routeとSGの設計ミスが横展開しやすい
- 相手ネットワークのIP体系を知る必要がある
- 信頼境界が「特定サービス」ではなく「ネットワーク」へ広がる

```text
ネットワーク接続
  VPC間に経路を設定し、routeとSGで通信先を制御する

PrivateLink
  VPC全体の経路を共有せず、特定サービスへの接続を提供する
```

PeeringやTGWを使っても、通信は通常internetを通らない。Private IPでAWS内部を通る。PrivateLinkとの違いは「internetを通るかどうか」ではなく、信頼境界の広さである。

---

## 4. VPC Peering

### 4.1 何か

VPC Peeringは、2つのVPCを1対1でつなぐネットワーク接続である。

```text
VPC A ⇄ VPC B
```

同じアカウントでも、別アカウントでも、別リージョンでも使える。ただし、制約はある。

### 4.2 構築シーケンス

```text
1. Requester VPCからPeering接続を申請する
2. Accepter VPC側が承認する
3. VPC AのRoute Tableへ、VPC B CIDR → Peeringを追加する
4. VPC BのRoute Tableへ、VPC A CIDR → Peeringを追加する
5. 必要なSG ruleを追加する
6. DNSが必要ならPrivate Hosted Zone associationなどを設定する
```

Peering接続を作っただけでは通信できない。両側のrouteが必要である。

### 4.3 通信シーケンス

```text
VPC Aのアプリ
  → DNSでVPC Bのinternal ALB Private IPを引く
  → VPC A Route Table: VPC B CIDR → Peering
  → Peeringを通る
  → VPC BのALB ENIへ届く
  → ALB SGが許可するか確認する
  → Target Groupからhealthy targetを選ぶ
  → アプリが応答する
  → VPC B Route Table: VPC A CIDR → Peering
  → 応答が戻る
```

### 4.4 制約

- CIDRが重複するVPC同士はPeeringできない
- transitive routingはできない

```text
A ⇄ B
A ⇄ C

この状態でも、BからCへA経由では行けない
B ⇄ Cが要るなら別にPeeringを作る
```

- 相手VPCのInternet Gateway、NAT Gateway、VPN、Direct Connectなどを乗り継ぎ先として使うedge-to-edge routingはできない
- VPC数が増えると接続とrouteが網目状になる

### 4.5 向いている場面

- 接続先が1〜数VPC
- 構成があまり増えない
- 固定費を抑えたい
- 中央ネットワーク基盤がない

Peering接続自体に時間課金はないが、通信量課金やcross-AZなどの条件は別に確認する。

---

## 5. Transit Gateway

### 5.1 何か

Transit Gatewayは、複数VPC、VPN、Direct Connectなどを集約する中央routerである。

```text
VPC A ─┐
VPC B ─┤
VPC C ─┼─ Transit Gateway
VPN   ─┤
DX    ─┘
```

PeeringはVPC間の個別接続、TGWは複数のattachmentを接続するhubである。

### 5.2 「既存TGWに乗る」とは何か

会社にネットワーク専用アカウントがあり、すでにTGWを運用している場合、自分たちで新しいTGWを作らず、そのTGWへ移行先VPCをattachmentすることである。

```text
ネットワークアカウント
  Transit Gateway
    ├─ チームA VPC attachment
    ├─ チームB VPC attachment
    ├─ オンプレミス接続
    ├─ internet出口
    └─ 移行先VPC attachment  ← ここへ参加する
```

別アカウントのTGWはAWS RAMで共有されることが多い。共有されたTGWへ、自分のVPCをattachmentする。

既存TGWに乗ると、次を中央基盤へ寄せられる。

- VPC間routing
- オンプレミス接続
- internet出口
- firewall / inspection
- route segmentation
- 監視と運用

代わりに、次は中央基盤のルールに従う。

- CIDR割り当て
- attachment承認
- どのVPC同士を通すか
- route変更手順
- 料金負担

### 5.3 Attachment

VPC attachmentを作るときは、TGWが使うSubnetをAZごとに指定する。指定したAZにTGW用のENIが置かれる。

```text
移行先VPC
  AZ-a: TGW attachment subnet
  AZ-c: TGW attachment subnet
  AZ-d: TGW attachment subnet
```

使いたいAZにattachment subnetがないと、そのAZのresourceからTGWへ到達できない構成になりうる。

### 5.4 Route Tableが2種類ある

TGWでは、VPC側Route TableとTGW側Route Tableの両方を見る。

```text
VPC A Route Table
  VPC B CIDR → Transit Gateway

TGW Route Table
  VPC B CIDR → VPC B attachment

VPC B Route Table
  VPC A CIDR → Transit Gateway
```

TGW attachmentは、TGW Route Tableのうち1つへassociationされる。そのRoute Tableが、attachmentから入ってきたpacketの次の行き先を決める。

propagationを有効にすると、VPC CIDRがTGW Route Tableへ自動で入る。環境ごとにRoute Tableを分ければ、devとprodを分離するようなsegmentationができる。

既存TGWでは、attachmentしただけで全VPCへ通るとは限らない。中央側が意図的にrouteを絞っている場合がある。

### 5.5 構築シーケンス

```text
1. CIDRが既存ネットワークと重複しないか確認する
2. TGWがRAMで共有されているか確認する
3. 移行先VPCからTGW attachmentを作る
4. 必要ならTGW所有アカウントがattachmentを承認する
5. TGW Route Tableへassociation / propagationを設定する
6. 移行先VPCのRoute Tableへ、接続元CIDR → TGWを追加する
7. 接続元VPCのRoute Tableへ、移行先CIDR → TGWを追加する
8. SGとDNSを設定する
```

### 5.6 通信シーケンス

```text
接続元アプリ
  → DNSで移行先internal ALBのPrivate IPを引く
  → 接続元Route Table: 移行先CIDR → TGW
  → TGW Route Table: 移行先CIDR → 移行先attachment
  → 移行先VPCのALBへ届く
  → ALBがtargetへ振り分ける
  → 応答は移行先Route TableからTGWへ戻る
  → TGW Route Tableが接続元attachmentへ送る
```

### 5.7 制約とコスト

- 重複CIDR同士は通常のTGW routingではつなげない（1:1 NATでの変換が要る）
- attachmentごとに時間課金がある
- 処理した通信量にも課金がある
- 中央基盤の運用ルールに従う必要がある
- route設計を間違えると広い範囲へ影響する

接続VPCが少なく将来も増えないならPeeringの方が単純で安いことがある。既存TGWがあるなら、新しくPeeringを張るより既存基盤へ乗る方が会社の標準に合うことが多い。

---

## 6. PrivateLink

### 6.1 何か

PrivateLinkは、接続元VPC内にInterface Endpointを作り、特定のEndpoint Serviceへ専用接続する仕組みである。

```text
接続元VPC                              移行先VPC
┌──────────────────────┐              ┌──────────────────────┐
│ アプリ                │              │ NLB                  │
│   ↓                  │              │   ↓                  │
│ Interface Endpoint   │─ PrivateLink ─▶ Target Group        │
│ ENI / Private IP     │              │   ↓                  │
│                      │              │ サービス              │
└──────────────────────┘              └──────────────────────┘
```

接続元は移行先VPC全体へのrouteを持たない。知っているのは、自分のVPC内にあるInterface EndpointのDNS名またはPrivate IPである。

接続元が知らないもの:

- 移行先VPCのCIDR
- 移行先NLBのPrivate IP
- 移行先サーバのPrivate IP
- 移行先Subnet構成

### 6.2 部品の対応

| 部品 | 置く場所 | 役割 |
|---|---|---|
| Endpoint Service | 移行先アカウント | 公開するサービスの登録 |
| NLB | 移行先VPC | Endpoint Serviceの受け口 |
| Target Group | 移行先VPC | NLBの振り分け先 |
| Interface Endpoint | 接続元VPC | 自VPC内の入口ENI |
| Endpoint SG | 接続元VPC | Interface Endpointへ入れる通信の制御 |
| Allowed principal | 移行先側設定 | Endpointを作ってよいアカウント等の許可 |

### 6.3 あらかじめ紐付ける

Interface Endpointは、作成時にEndpoint Service名を指定して紐付ける。

移行先がEndpoint Serviceを作ると、次のようなservice nameが発行される。

```text
com.amazonaws.vpce.ap-northeast-1.vpce-svc-xxxxxxxxxxxxxxxxx
```

接続元はこのservice nameを指定してInterface Endpointを作る。

```text
移行先
  NLBを作る
  Endpoint Serviceとして公開する
  service nameを接続元へ渡す
  接続してよいprincipalを許可する

接続元
  service nameを指定してInterface Endpointを作る
  置くSubnetを選ぶ
  SGを付ける
  必要なら移行先が接続を承認する
```

アプリがリクエストのたびに行き先NLBを選ぶわけではない。Interface Endpointを作った時点で、行き先Endpoint Serviceが固定されている。

### 6.4 Interface EndpointのIPとDNS

Interface Endpointを作ると、指定したSubnetごとにENIが作られ、Private IPが割り当てられる。

```text
接続元VPC
  AZ-a Subnet: Interface Endpoint ENI 10.10.1.50
  AZ-c Subnet: Interface Endpoint ENI 10.10.2.50
```

アプリは通常IPを直接書かず、DNS名を使う。

```text
vpce-xxxx.vpce-svc-yyyy.ap-northeast-1.vpce.amazonaws.com
```

Private DNSを設定できる場合は、通常のサービス名をInterface Endpointへ解決させる。

```text
api.internal.example.com
  → Interface EndpointのPrivate IP
```

TLSを使う場合は、DNS名と証明書のSAN、SNIが合うように設計する。IP直書きは証明書検証やAZ分散の面で避ける。

### 6.5 構築シーケンス

移行先側:

```text
1. サービスを複数AZへ配置する
2. Target Groupを作り、targetを登録する
3. internal NLBを作り、listenerをTarget Groupへ向ける
4. NLBをEndpoint Serviceとして公開する
5. 接続を許可するAWSアカウント等のprincipalを設定する
6. 承認が必要な設定なら、接続申請を承認する運用を決める
7. service nameと利用port、DNS名、TLS条件を接続元へ渡す
```

接続元側:

```text
1. service nameを指定してInterface Endpointを作る
2. 使うAZのSubnetを選ぶ
3. Interface Endpoint用SGを作る
4. アプリからEndpoint DNS名へ接続できるようにする
5. 必要ならPrivate DNSを設定する
```

### 6.6 通信シーケンス

```text
接続元アプリ
  → DNSでInterface EndpointのPrivate IPを引く
  → 自VPC内のInterface Endpoint ENIへTCP接続する
  → Endpoint SGが許可するか確認する
  → PrivateLinkを通って移行先NLBへ届く
  → NLB listenerがTarget Groupへ振り分ける
  → healthy targetのサービスが応答する
  → 応答がPrivateLinkを通って戻る
```

接続元Route Tableに移行先CIDRへのrouteは要らない。Interface EndpointのIPは自VPC内にあるため、local routeで届く。

### 6.7 方向性

PrivateLinkの新規接続は、原則として接続元からEndpoint Serviceへの方向である。応答は戻るが、移行先が同じEndpointを使って接続元へ新規接続を開始するわけではない。

双方向に新規接続が必要なら、次を検討する。

- Peering / TGWでネットワークをつなぐ
- 反対方向にもEndpoint ServiceとInterface Endpointを作る
- queueやeventなど、接続方向を一方向へ寄せる設計にする

### 6.8 Source IPの見え方

PrivateLink経由で移行先アプリが見るsource IPは、通常、接続元アプリのIPではなくNLB nodeのPrivate IPになる。

接続元IPやInterface Endpoint IDが必要なら、NLBのProxy Protocolを有効にしてheaderから取得する設計がある。ただし、target側アプリやproxyがProxy Protocolを正しく処理できる必要がある。

IP allowlistだけで呼び出し元を識別する設計は、PrivateLinkでは崩れやすい。認証・認可はアプリ層でも行う。

### 6.9 向いている場面

- 特定サービスだけ公開したい
- 相手へVPC全体のrouteを渡したくない
- CIDRが重複している
- 接続元アカウントが増える
- サービス提供者と利用者の責任境界を明確にしたい
- 移行先のIP体系を隠したい

### 6.10 代償

- サービスごとにEndpoint ServiceとInterface Endpointが要る
- 接続元VPCごとにInterface Endpointが要る
- AZごとにInterface Endpoint ENIの時間課金がかかる
- 通信量課金がある
- NLBの固定費と容量課金がある
- HTTP path routingが欲しいとNLBの後ろにALBが要る場合がある
- 任意の宛先へ自由に接続する用途には向かない

---

## 7. Interface EndpointとGateway Endpoint

VPC Endpointには主に2種類ある。

### 7.1 Interface Endpoint

```text
アプリ
  → Interface Endpoint ENI（Private IP）
  → PrivateLink
  → AWSサービス、またはEndpoint Service
```

特徴:

- Subnet内にENIとPrivate IPを持つ
- SGを付けられる
- PrivateLinkを使う
- 多くのAWSサービスと自前Endpoint Serviceに使える
- AZごとの時間課金と通信量課金がある

### 7.2 Gateway Endpoint

Gateway EndpointはAmazon S3とAmazon DynamoDB専用である。

```text
アプリ
  → Route Tableのprefix list route
  → Gateway Endpoint
  → S3 / DynamoDB
```

特徴:

- ENIもPrivate IPも持たない
- SGを付けられない
- PrivateLinkではない
- Route Tableへprefix list宛てのrouteが入る
- 追加料金はない
- 自前サービスを公開する用途には使えない

S3とDynamoDBはGateway EndpointとInterface Endpointの両方をサポートする。同一VPC内から使うだけなら、通常は無料のGateway Endpointが素直である。オンプレミスや別VPC、別リージョンからPrivate IPで到達したい場合はInterface Endpointを検討する。

要点:

```text
Interface Endpoint = IPを持つ入口
Gateway Endpoint   = Route Tableの行き先
```

---

## 8. VPC Lattice

VPC Latticeは、VPCやアカウントをまたぐサービス同士の接続を、サービス単位で管理する基盤である。

```text
接続元VPC ─┐
           ├─ Service Network ─ サービスA
接続元VPC ─┘                  └ サービスB
```

特徴:

- サービス単位で公開する
- HTTP/HTTPS/gRPCなどのapplication routingを扱える
- IAM auth policyで呼び出し元principalを認可できる
- RAMでserviceやservice networkを共有できる
- TCP resource向けのresource configurationもある

PrivateLinkとの違いは、Latticeがサービス接続と認可の管理基盤まで含む点である。ただし、会社の標準基盤、対応protocol、料金、運用習熟度を確認する必要がある。

IAM認可を使えることは強いが、アプリ固有のユーザー委譲や操作単位の認可まで自動で解決するわけではない。

---

## 9. Shared VPC

Shared VPCは、中央アカウントが所有するVPCのSubnetを、複数アカウントへ共有する方式である。

```text
ネットワークアカウント
  VPC
    ├─ Subnet A → チームAアカウントへ共有
    ├─ Subnet B → チームBアカウントへ共有
    └─ Subnet C → チームCアカウントへ共有
```

各チームは共有Subnet内に自分のresourceを作る。VPC、Subnet、Route Table、NAT、TGW attachmentなどは中央側が管理する。

利点:

- CIDRとrouteを中央で統一できる
- VPC数を増やしすぎない
- ネットワーク運用を集約できる

代償:

- 同じVPCを共有するため、信頼境界はPrivateLinkより広い
- route変更を中央へ依頼する必要がある
- Subnet容量やIP枯渇を全体で管理する必要がある

---

## 10. Direct Connectとオンプレミス接続

### 10.1 Direct Connectは物理回線

Direct Connectは、オンプレミスやデータセンターとAWSのDirect Connect拠点を、インターネットを通らない専用回線でつなぐ仕組みである。

```text
オンプレミス
  ルータ
    │ 光ファイバーなどの専用回線
    ▼
回線事業者のネットワーク
    │
    ▼
AWS Direct Connect拠点
    │
    ▼
Transit GatewayまたはVirtual Private Gateway
    │
    ▼
VPC
```

物理回線は回線事業者のnetworkを利用する構成が多い。VPNのようにインターネット上へ暗号化tunnelを作る論理接続とは異なり、物理回線とnetwork機器の設定が必要である。

Direct Connectの導入には、アプリケーション設定に加えて回線契約、拠点までの配線、router設定、冗長化、障害時の切替が関係する。既存回線を利用できる場合は、VIFとRoute Tableの設定が主な作業となる。

### 10.2 オンプレミスからS3へ上げる例

オンプレミスのサーバから、Privateな経路でS3へファイルを上げる構成は次の形になる。

```text
オンプレミス
  サーバ: 192.168.10.20
  ルータ: 192.168.10.1
      │
      │ Direct Connect専用回線
      ▼
AWS
  Transit Gateway
      │
      ▼
  VPC: 10.0.0.0/16
    S3 Interface Endpoint: 10.0.1.50
      │ PrivateLink
      ▼
    S3
```

Direct ConnectとVPC routingは、オンプレミスからVPC内のPrivate IPへ到達する経路を提供する。S3への接続は、VPC内に作成したInterface Endpointを経由する。

S3側はAWSがPrivateLinkの受け口を用意しているため、自分でNLBを作る必要はない。Interface Endpointは送信元側、つまり接続する側のVPCに置く入口である。

Gateway Endpointはオンプレミスからは使えない。Gateway EndpointはVPC内のRoute Tableに効く仕組みで、オンプレミス側から到達できるPrivate IPの入口を持たない。オンプレミスからPrivate IPでS3へ到達したい場合は、Interface Endpointを使う。

### 10.3 Direct Connectへ送信する際の物理経路

アプリが「Direct Connectを使え」と指定するわけではない。宛先IPを見て、オンプレミス側ルータが出口を選ぶ。

<figure tabindex="0"><img src="{{ '/docs/assets/ja/dx-packet-journey.svg' | relative_url }}" alt="Direct Connectを通るパケットの経路"><figcaption>Direct Connectで運ばれるパケットの流れ。</figcaption></figure>

論理的には、次の順で宛先と出口が決まる。

```text
DNS
  s3.ap-northeast-1.amazonaws.com
    → 10.0.1.50

オンプレミス側ルータの経路表
  10.0.0.0/16     → Direct Connect用ポート
  192.168.10.0/24 → 社内LAN
  0.0.0.0/0       → インターネット
```

アプリが`10.0.1.50`へパケットを送ると、ルータは宛先が`10.0.0.0/16`に一致すると判断し、Direct Connect用ポートへ送る。

物理的には、ルータがそのポートからフレームを出すことである。

```text
サーバ
  │ LANケーブル
  ▼
社内スイッチ
  │ LANケーブル
  ▼
ルータのLANポート
  │ ルータ内部で振り分け
  ▼
ルータのDirect Connect用ポート
  │ 光ファイバーなど
  ▼
回線事業者のネットワーク
  │
  ▼
AWS Direct Connect拠点
```

VLAN IDは、そのフレームに付ける番号である。同じ物理回線の中で、どの論理接続の通信かを区別するために使う。

要点は次のとおり。

```text
DNSは住所を教える。
ルータは出口ポートを選ぶ。
Direct Connectは、そのポートの先の物理回線。
```

DNSとDirect Connectの役割は別である。

```text
DNS
  名前をPrivate IPへ解決する

Direct Connect
  そのPrivate IPへ到達する経路を設定する
```

DNS設定がない場合、S3の名前がpublic addressへ解決され、想定したDirect Connect経路を利用しない可能性がある。DNSがPrivate IPを返しても、Direct ConnectまたはVPNの経路がなければ接続できない。

### 10.4 レイヤーごとの処理

大ざっぱには、次の形である。

```text
送信元IP
  → オンプレミス側ルータ
  → Direct Connect回線
  → AWS側ルータ
  → 宛先IP
```

ただし、回線を流れるのはIPパケットそのものではなく、IPパケットを包んだフレームを信号にしたものである。

レイヤーで分けると、次の通りである。

| レイヤー | 単位 | 役割 |
|---|---|---|
| L4 | TCPセグメント | ポート番号、再送、順序 |
| L3 | IPパケット | 送信元IPから宛先IPへ届ける。ルータはここを見て出口を決める |
| L2 | Ethernetフレーム | 次のルータへ渡す包み。VLAN IDもここ |
| L1 | 物理信号 | 電気信号、光信号、ケーブル、ポート |

ルータ間が回線である。回線を流れるのは、L3のIPパケットを包んだL2フレームを、L1信号にしたものである。

<figure tabindex="0"><img src="{{ '/docs/assets/ja/dx-layers.svg' | relative_url }}" alt="Direct Connectでのレイヤーごとのカプセル化"><figcaption>レイヤーごとのカプセル化と転送。</figcaption></figure>

```text
アプリのデータ
  ↓ 包む
TCPセグメント
  ↓ 包む
IPパケット
  送信元: 192.168.10.20
  宛先:   10.0.1.50
  ↓ 包む
Ethernetフレーム
  次に渡す相手: オンプレミス側ルータ
  ↓ 信号にする
LANケーブル上の電気信号、または光信号
```

オンプレミス側ルータは、受け取ったフレームの包みを外してIPパケットの宛先を見る。

```text
Ethernetフレームを受け取る
  ↓ 包みを外す
IPパケットを見る
  宛先 10.0.1.50
  ↓ 経路表を見る
10.0.0.0/16はDirect Connect用ポート
  ↓ 新しく包む
VLAN ID付きEthernetフレーム
  ↓ 信号にする
Direct Connect回線へ出す
```

AWS側でも同じことをする。

```text
Direct Connect回線から信号を受け取る
  ↓
Ethernetフレームとして読む
  ↓ 包みを外す
IPパケットを見る
  宛先 10.0.1.50
  ↓
Transit GatewayやVPC内部の経路でInterface Endpointへ運ぶ
```

ここで変わらないものと、区間ごとに変わるものがある。

```text
変わらないもの
  IPパケットの送信元IPと宛先IP
  原則として 192.168.10.20 → 10.0.1.50 のまま

区間ごとに変わるもの
  Ethernetフレームの宛先
  VLAN ID
  電気信号か光信号かという物理表現
```

つまり、IPは「最終的にどこへ届けるか」、Ethernetフレームは「次に誰へ渡すか」、回線は「そのフレームを信号として運ぶもの」である。

```text
IP       最終宛先
フレーム 次の相手
回線     信号の運搬
ルータ   IPを見て、次の出口を決める
```

低レイヤーがイメージしづらいのは、普段アプリから見えるIPやHTTPの下で、包み直しと信号化が何度も起きているからである。

### 10.5 パケットを追う: 3つの宛先

この経路では、「宛先」が3つの意味で使われる。宛先IPは最終的な相手、宛先MACアドレスは今の区間で次に渡すルータ、回線やVLANはどの論理接続かを表す。以下のアドレスはすべて例である。

```text
VM                          192.168.10.20/24
デフォルトゲートウェイ      192.168.10.1
Interface Endpoint          10.0.1.50:443
オンプレミス側のDX peer     169.254.10.1/30
AWS側のDX peer              169.254.10.2/30
```

<figure tabindex="0"><img src="{{ '/docs/assets/ja/dx-three-destinations.svg' | relative_url }}" alt="VM、オンプレミス側ルータ、回線事業者、AWS側ルータがそれぞれ見る宛先と、区間ごとに変わるもの"><figcaption>宛先IPとTCPポートは変わらず、フレームの宛先と出口のポートは区間ごとに変わる。</figcaption></figure>

| 機器 | 見るもの | 渡す先 |
|---|---|---|
| VM | 宛先IP `10.0.1.50`。自分のsubnetの外 | デフォルトゲートウェイのMACアドレス |
| オンプレミス側ルータ | 宛先IP。経路表と照合する | AWS側ルータのMACアドレス。VLAN IDを付け、Direct Connect用ポートから出す |
| 回線事業者 | 受信ポートと、回線またはVLANの識別子 | Direct Connect拠点側の契約済みポート |
| AWS側ルータ | フレームを外した後の宛先IP | VGWまたはTGWを経てVPCへ |

**VM。** VMは`10.0.1.50`を自分のsubnet `192.168.10.0/24`と比べる。範囲の外なので、デフォルトゲートウェイのMACアドレスを宛先にしたフレームへパケットを入れて送る。パケットの宛先IPは`10.0.1.50`のままである。

デフォルトゲートウェイは役割の名前で、ルータとは別の機器でも、別の種類の宛先でもない。より具体的な経路がないときに、hostが次に渡す相手を指す。この役割は通常ルータが担う。同じ拠点のVMは、DHCPなどで同じゲートウェイとDNSサーバの設定を受け取るのが普通で、VMごとにDirect Connect用の経路を設定する必要はない。経路はルータが持つ。DNSも同様で、拠点のresolverからRoute 53 Resolverのinbound endpointへ該当する問い合わせを転送するか、endpoint固有のDNS名を使う。

**オンプレミス側ルータ。** ルータはLANのフレームを外して宛先IPを見る。`10.0.1.50`は`10.0.0.0/16`に一致する。これはBGPで学んだ経路で、next hopはAWS側peerの`169.254.10.2`である。ルータはARPでnext hopのMACアドレスを調べ、同じIPパケットを、VIFのVLAN IDを付けた新しいフレームに入れて送る。経路はIPで選ぶが、Ethernetの区間で届けられるのはフレームなので、ルータを越えるたびに包み直しが要る。

経路表に出てくるDirect Connect用ポートは、ルータにある物理的な差し込み口である。`443`はTCPヘッダに入る番号で、Endpoint側のサービスを示す。ルータが物理ポートを選ぶのに`443`は要らない。

**回線事業者。** L2の回線では、事業者は`10.0.1.50`を見て経路を選ばない。フレームが入ってきたポートと、回線またはVLANの識別子に従い、Direct Connect拠点側の契約済みポートまで運ぶ。内部の実装は事業者によって異なり、外側にVLANタグを足す場合もある。MPLS VPNのように事業者がL3で運用するサービスでは、事業者のルータがnext hopになり、宛先IPも見る。その場合も、顧客ごとに分かれた経路表を使う。

**AWS側ルータ。** フレームの宛先は、Direct Connect拠点にあるAWS側ルータである。AWS側ルータはフレームを外し、`10.0.1.50`を見る。Private VIFは、直接またはDirect Connect gatewayを介して接続したVGWからVPCへつながる。Transit VIFは、Direct Connect gatewayに関連付けたTGWへつながる。Direct Connect gatewayは経路を配る役で、データの通り道にあるhopではない。

#### Private IPのままDirect Connectを通れる理由

RFC 1918の`10.0.0.0/8`、`172.16.0.0/12`、`192.168.0.0/16`は、ルータが転送できないアドレスではない。インターネットで使えないのは、多くのネットワークが同じ範囲を使い回しており、その経路がインターネットでは交換されないからである。Direct Connectでは、両端が専用のBGPセッションでこれらのCIDRの経路を交換し、回線はインターネットのルーティングを通らない。そのためPrivate IPのまま届く。

`10.0.0.0/16`の経路が消えると、この例のルータは`0.0.0.0/0`に従ってインターネット側へ送り、パケットはVPCに届かない。変わったのは宛先IPではなく経路である。

#### 169.254のアドレスは何か

`169.254.0.0/16`は、RFC 3927で定められたIPv4のリンクローカルアドレスである。RFC 1918のPrivate IPとは別の範囲で、1つのリンクの中だけで有効であり、ルータはこの範囲を送信元や宛先に持つパケットを転送してはならない。この例の`169.254.10.1`と`169.254.10.2`は、BGPのためにVIFの両端を示すだけである。VMやVPCのアドレスではなく、VMが送るパケットにも現れない。

Private VIFとTransit VIFのIPv4 peerアドレスは、この範囲からAWSに割り当てさせることも、RFC 1918などから自分で指定することもできる。ルータのpeerアドレスを通信の送信元や宛先にも使うなら、自分で指定する。

### 10.6 送信元が知っておくもの

ネットワーク的には、送信元アプリが知るのは宛先の名前かPrivate IPだけである。

```text
s3.ap-northeast-1.amazonaws.com
  → 10.0.1.50
```

アプリケーションはDirect Connect、Transit Gateway、PrivateLinkなど各network hopを個別に指定しない。route selectionはrouterとAWS側networkが行う。

ただし、S3へ上げるにはネットワーク以外も必要である。

```text
アプリが知るもの
  宛先、バケット名、AWSの認証情報

ネットワークが知るもの
  Direct Connect、Route Table、PrivateLink

認可が決めるもの
  その認証情報でPutObjectしてよいか
```

到達できることと、S3へ書いてよいことは別問題である。

### 10.7 使えるようになるまでの設定

大きく3段階ある。

```text
1. 物理回線を用意する
2. AWS側の接続口を作る
3. 経路を交換する
```

具体的には次の流れになる。

```text
1. Direct Connect拠点と帯域を選んで、回線を申し込む
2. 回線事業者がオンプレミスから拠点まで配線する
3. AWS側でVIFを作る
4. オンプレミス側ルータとAWSでBGPを設定する
5. VPCやTransit GatewayのRoute Tableへ、オンプレミス向け経路を入れる
6. DNS、Security Group、Endpoint Policyなどを設定する
```

BGPは、オンプレミスとAWSが「このCIDRはこっち」と経路を教え合う仕組みである。

```text
オンプレミス側ルータ
  10.0.0.0/16へ行きたい通信はDirect Connectへ送る

AWS側
  192.168.10.0/24へ返したい通信はDirect Connectへ送る
```

設定では、主に次を合わせる。

- VLAN ID
- BGPのAS番号
- 接続用IPアドレス
- 交換するCIDR
- 冗長回線がある場合の優先順位

### 10.8 VIFの種類

VIFはVirtual Interfaceの略で、専用線の中に作る論理的な接続口である。

| VIF | つなぐ先 | 用途 |
|---|---|---|
| Private VIF | 特定VPC | Virtual Private Gateway経由でVPCへつなぐ |
| Transit VIF | Transit Gateway | 複数VPCや拠点をTGWへ集約する |
| Public VIF | AWSの公開サービス | S3などの公開endpointへ専用線経由でつなぐ |

VPC内のInterface EndpointへPrivate IPで接続するには、Private VIFまたはTransit VIFからVPCまでの経路を設定する。

### 10.9 VPNとの違い

```text
VPN
  インターネット上に暗号化トンネルを作る
  比較的早く始めやすい
  帯域や遅延はインターネット経路に影響される

Direct Connect
  インターネットを通らない専用回線を使う
  開通や冗長化に物理作業と契約が要る
  帯域と遅延を安定させやすい
```

Direct Connect自体は暗号化を保証しない。回線上で暗号化が必要なら、TLSやMACsec、VPNの併用などを別に検討する。

### 10.10 判断で先に確認すること

Direct Connectを使うかどうかは、アプリ単体より会社のネットワーク基盤で決まることが多い。

- 既存のDirect Connect回線があるか
- 既存Transit Gatewayへ相乗りできるか
- オンプレミスとVPCのCIDRが重複していないか
- 冗長回線やVPNバックアップが要るか
- DNSでPrivate IPを返せるか
- Interface EndpointのSecurity GroupとEndpoint Policyを誰が管理するか

移行案件では、新しくDirect Connectを引く前に、既存のDirect ConnectやTransit Gatewayへ乗れるかを確認するのが先である。

---

## 11. 方式比較

| 方式 | 何をつなぐか | 相手IPを知るか | CIDR重複 | 双方向新規接続 | 主な制御 |
|---|---|---|---|---|---|
| VPC Peering | VPC同士 | 知る | 不可 | 可 | Route Table、SG |
| Transit Gateway | 多数VPC・拠点 | 知る | 通常のroutingでは不可、1:1 NATで可 | 可 | TGW Route Table、SG |
| PrivateLink | 特定サービス | 知らない | 可 | 原則一方向 | Allowed principal、Endpoint SG |
| VPC Lattice | サービス同士 | 原則隠れる | 扱いやすい | 設計次第 | IAM auth policy、SG |
| Shared VPC | 同じSubnet | 知る | 同一VPC内 | 可 | SG、中央route |

料金の形:

| 方式 | 固定費の出方 | 通信量課金 |
|---|---|---|
| VPC Peering | 接続自体は無料 | 条件により発生 |
| Transit Gateway | attachmentごと | 発生 |
| PrivateLink | Interface EndpointのAZごと + NLB | 発生 |
| VPC Lattice | serviceごと | 発生 |
| Gateway Endpoint | 無料 | Endpoint料金なし |

正確な金額はリージョンと時期で変わるため、見積もり時に公式料金を確認する。

---

## 12. 移行ケースでの判断順序

社内サーバ群をAWSへ移し、別VPC、場合によっては同じAWS Organizations内の別アカウントから呼ばれるケースでは、次の順で確認する。

### 12.1 既存基盤があるか

最初に確認すること:

- 既存Transit Gatewayがあるか
- Shared VPCが標準か
- CIDR割り当てルールがあるか
- internet出口やfirewall inspectionが中央集約されているか
- PrivateLinkやVPC Latticeの社内標準があるか

既存基盤があるなら、それへ乗ることが前提になる場合が多い。技術的に可能でも、独自Peeringが標準違反になることがある。

### 12.2 接続元はどれくらい増えるか

```text
1〜数VPCで固定
  Peeringも候補

多数VPC、アカウント、拠点へ増える
  TGWが候補

利用者アカウントが不特定に増える
  PrivateLinkが候補
```

### 12.3 公開範囲を絞れるか

```text
特定APIの443だけ
  PrivateLinkが強い

複数サービス、複数port、DB、管理系通信
  Peering / TGWが素直
```

### 12.4 CIDRは重複していないか

```text
重複している
  Peering / TGWは難しい
  特定サービスだけならPrivateLinkを検討する
  広いIP到達性が要るならTGWの1:1 NATか再採番を検討する

重複していない
  ネットワーク接続も候補になる
```

### 12.5 双方向接続が要るか

```text
接続元から移行先へ呼ぶだけ
  PrivateLinkで足りる

移行先から接続元へ新規接続も要る
  Peering / TGW、または逆向きPrivateLinkを検討する
```

### 12.6 認証・認可の適用箇所

ネットワーク方式を決めても、次は別に決める。

- 呼び出し元workloadをどう認証するか
- mTLSを使うか
- IAM署名を使うか
- OAuth access tokenを使うか
- ユーザー委譲をどう伝えるか
- 監査ログに誰を残すか

SG、PrivateLink、TGWは到達性を制御する。workload identityや委譲の証明にはならない。

---

## 13. 代表構成

### 13.1 既存TGW + internal ALB

```text
接続元アカウント / VPC
  アプリ
    ↓ DNS: api.internal.example.com
    ↓ Route: 移行先CIDR → TGW
  Transit Gateway
    ↓
移行先アカウント / VPC
  internal ALB
    ↓ Target Group
  サービス
```

向いている条件:

- 会社に既存TGWがある
- CIDRが管理されている
- 複数サービスや複数portが必要
- 双方向通信が必要

### 13.2 PrivateLink + NLB

```text
接続元アカウント / VPC
  アプリ
    ↓ DNS: api.internal.example.com
  Interface Endpoint
    ↓ PrivateLink
移行先アカウント / VPC
  NLB
    ↓ Target Group
  サービス
```

向いている条件:

- 特定サービスだけ公開したい
- CIDR重複がある
- 相手へrouteを渡したくない
- 利用者が増える

### 13.3 PrivateLink + NLB + ALB

```text
Interface Endpoint
  → PrivateLink
  → NLB
  → ALB
  → サービス
```

HTTP host/path routing、WAF、ALB認証連携などが必要な場合の構成である。部品が増えるため、NLBだけで足りない理由を明確にする。

### 13.4 構成例: PrivateLinkで社内APIを公開する

接続元VPCと提供側VPCのCIDRが重複し、提供側がAPIだけを公開する場合を考える。VPC全体のrouteを共有せず、提供側NLBをEndpoint Serviceとして登録し、接続元にInterface Endpointを作る。

```text
consumer VPC                         provider VPC
App -> Interface Endpoint -> AWS PrivateLink -> NLB -> API targets
```

作業の順序は、先にprovider側の受付を作り、その後consumerを接続する。

1. provider側でNLBとTarget Groupを作り、API targetがhealthyになることを確認する。
2. NLBからEndpoint Serviceを作る。必要なAZを有効にし、利用を許すAWS principalを設定する。
3. consumer側でInterface Endpointを作り、Endpoint Service名とSubnetを指定する。
4. 手動acceptanceを使う場合は、provider側で接続要求を確認して承認する。
5. consumer側DNSからEndpoint DNS名を引き、TCP/TLSとアプリ応答を確認する。

確認時は、PrivateLinkの接続状態、Endpoint ENIのSG、NLB listener、target health、TLS名の順で見る。PrivateLinkを作っただけではAPI認証は済まない。API tokenやmTLSなどは別に必要である。

### 13.5 構成例: オンプレミスからS3へPrivate接続する

オンプレミスのupload workerから東京リージョンのS3へ接続する。internetを経由させず、Direct ConnectとTGWを通して接続用VPCのS3 Interface Endpointへ到達させる。

```text
upload worker -> on-prem router -> DX -> TGW -> endpoint VPC
  -> S3 Interface Endpoint -> S3
```

この構成では、少なくとも次の3つを別々に通す。

- **経路**: BGPでオンプレミスとAWSのprefixを交換し、TGWとVPCの両方に往復routeを用意する。
- **名前**: オンプレミスのDNS問い合わせがAWS側Resolverへ届き、S3名がInterface EndpointのIPへ解決されるようにする。
- **権限**: Endpoint policy、IAM、S3 bucket policyで、対象bucketと操作を許可する。

DNSだけPrivateにしても経路がなければ届かず、経路だけあってもS3への認可がなければ書き込めない。Gateway EndpointはVPC内のroute table用なので、このオンプレミスからの入口にはならない。

### 13.6 構成例: 新しいVPCを既存TGWへ接続する

複数の社内サービスへ接続する新VPCを、中央TGWへ接続する。attachment作成だけでは通信できない。

```text
新VPC route -> TGW attachment -> TGW route table -> service VPC
service VPC route -> TGW attachment -> TGW route table -> 新VPC
```

VPC側subnet route、TGW attachment subnet、TGW route table association、propagationまたはstatic route、戻りrouteを一組として確認する。中央側の分離ルールやCIDR割当を先に確認し、疎通後はReachability Analyzerで想定pathを確認する。

---

## 14. 障害切り分け

症状から失敗した段階を絞り、該当する設定を確認する。

### 14.1 症状から始める

| 症状 | 初回確認 | 追加確認 |
|---|---|---|
| 名前が引けない、またはPublic IPになる | どのDNS resolverへ問い合わせているか、返ったA/AAAA | Private Hosted Zone association、Private Hosted Zoneのrecord漏れ、public DNS fallback、Resolver rule、Private DNS設定 |
| TCPがtimeoutする | 宛先IP/port、接続元と宛先のroute | SG/NACL、TGW/Peering経路、Endpointの状態 |
| すぐconnection refusedになる | 宛先へ到達しているか、portでlistenしているか | LB listener、target port、アプリbind address |
| LBから5xxが返る | LB access logとtarget health reason | target SG、health check path/port、アプリ応答 |
| TCP/TLSは通るが401/403 | アプリやAWS APIの認証主体 | IAM/S3 policy/Endpoint policy、token、WAF |
| 片方向だけ通る | 戻りrouteとstateful/stateless filter | TGW route table、NACLのephemeral port、firewall経路 |
| AZによって失敗する | 失敗AZのEndpoint/LB target有無 | subnet route、AZ有効化、cross-zone設定とtarget配置 |

`dig`や`nslookup`で名前の答えを記録し、`nc -vz host port`や`curl -v`でDNS、TCP、TLS、HTTPを分けて見る。AWS APIの認可失敗は、VPC Flow Logsだけでは許可理由まで分からないため、サービス側のログやCloudTrailも確認する。

### 14.2 共通の順番

```text
1. DNS名が期待したPrivate IPへ解決されるか
2. 接続元Route Tableに往路があるか
3. 移行先Route Tableに復路があるか
4. SGとNACLが許可しているか
5. LB listenerが正しいportで待ち受けているか
6. Target Groupのhealthがhealthyか
7. アプリが正しいportで待ち受けているか
8. TLS証明書、SNI、Host headerが合っているか
9. 認証・認可が通っているか
```

症状の切り分け:

| 症状 | 疑う場所 |
|---|---|
| DNS解決できない | Private Hosted Zone、Private DNS、Resolver |
| timeout | route、SG、NACL、到達性 |
| connection refused | listener、target port、アプリ停止 |
| ALB 502 | target応答不正、TLS、target health |
| ALB 503 | healthy targetなし、rule不一致 |
| TLS error | 証明書SAN、SNI、信頼チェーン |
| 401 / 403 | 認証・認可、WAF、auth policy |

### 14.3 Peeringで届かない

確認すること:

- Peeringがactiveか
- 両側Route Tableに相手CIDRへのrouteがあるか
- route先が正しいPeering IDか
- SGが接続元CIDRまたはSGを許可しているか
- DNSがPublic IPではなくPrivate IPを返しているか
- transitive routingを前提にしていないか

### 14.4 TGWで届かない

確認すること:

- attachmentがavailableか
- 使うAZにattachment subnetがあるか
- VPC側Route TableにTGWへのrouteがあるか
- TGW Route Table associationが正しいか
- propagationまたはstatic routeで相手CIDRが入っているか
- 復路のTGW Route Tableが正しいか
- CIDR重複でpropagationされていない可能性はないか
- 中央基盤のsegmentationで意図的に止められていないか

### 14.5 PrivateLinkで届かない

確認すること:

- Interface Endpointがavailableか
- 接続申請が承認されているか
- Allowed principalに接続元アカウントが入っているか
- Interface EndpointのSubnet AZとNLBのAZが合っているか
- Endpoint SGがアプリからのportを許可しているか
- DNSがInterface Endpoint IPを返しているか
- NLB listenerとTarget Group healthが正常か
- NLB SGやtarget SGがPrivateLink trafficを許可しているか
- TLS証明書の名前が接続DNS名と合っているか

Interface Endpointはpingに応答しないことがある。疎通確認にはTCP接続確認を使う。

VPC内のAWSリソース間で、routeやSGなど設定上の経路を調べるときはReachability Analyzerが使える。これは設定をモデル化する静的解析で、実パケットを送ってDNS、アプリ、TLS、IAMの動作まで試験するものではない。解析結果がreachableでも、アプリ側の確認は別に行う。

---

## 15. よくある誤解

### 15.1 PrivateLinkがないとinternetを通る

違う。PeeringやTGWでもPrivate IPでAWS内部を通る。PrivateLinkとの違いは信頼境界の広さである。

### 15.2 SGを開ければ届く

違う。routeがなければ届かない。

```text
Route Table = 経路選択
Security Group = 許可
```

### 15.3 Public Subnetに置かないと別VPCから届かない

違う。routeが通っていればPrivate Subnetのinternal ALBへ届く。

### 15.4 Interface Endpointは相手VPCの入口

違う。Interface Endpointは接続元VPCの中にある入口である。相手側の受け口はEndpoint ServiceとNLBである。

### 15.5 接続元はNLBのIPを指定する

違う。接続元は自VPC内のInterface Endpoint DNS名を指定する。NLBのIPは移行先VPC内部のもので、接続元からは見えない。

### 15.6 Gateway Endpointで自前サービスを公開できる

できない。Gateway EndpointはS3とDynamoDB専用で、自前サービス公開には使えない。

### 15.7 TGWへattachmentすれば全VPCへ通る

限らない。TGW Route Tableのassociation、propagation、segmentationで到達範囲が決まる。

### 15.8 SGやPrivateLinkを通れば認証済み

違う。到達性とidentityは別である。呼び出し元認証・認可は別に設計する。

### 15.9 Direct Connectを通ればPrivate IPが解決できる

違う。Direct ConnectはPrivate IPへのnetwork connectivityを提供する。名前をPrivate IPへ解決するのはDNSである。

### 15.10 アプリがDirect Connectを指定する

違う。アプリは宛先IPへ送るだけである。宛先CIDRを見て、オンプレミス側ルータがDirect Connect用ポートを選ぶ。

---

## 16. 用語集

| 用語 | 一言 |
|---|---|
| VPC | AWS内の仮想ネットワーク |
| Subnet | VPCをAZごとに切り分けた範囲 |
| CIDR | IP範囲の表記 |
| Route Table | 宛先ごとの次の行き先 |
| Security Group | ENI単位のstateful firewall |
| NACL | Subnet単位のstateless firewall |
| IGW | VPCとinternetの境界 |
| NAT Gateway | Private Subnetからのinternet出口 |
| ALB | HTTP/HTTPSを見るLayer 7 LB |
| NLB | TCP/UDP/TLSを流すLayer 4 LB |
| Target Group | LBの振り分け先集合 |
| Peering | VPC同士の1対1接続 |
| Transit Gateway | 多数ネットワークを集約する中央router |
| Attachment | VPCなどをTGWへ接続する単位 |
| PrivateLink | 特定サービスへの専用接続の仕組み |
| Endpoint Service | PrivateLinkで公開されるサービス登録 |
| Interface Endpoint | 接続元VPC内の入口ENI |
| Gateway Endpoint | S3/DynamoDB向けroute table方式endpoint |
| VPC Lattice | サービス単位の接続・認可基盤 |
| Shared VPC | 中央VPCのSubnetを複数アカウントで共有する方式 |
| L1 | 物理信号、ケーブル、ポートのレイヤー |
| L2 | EthernetフレームとVLANのレイヤー |
| L3 | IPパケットとルーティングのレイヤー |
| L4 | TCP/UDPとポート番号のレイヤー |
| Direct Connect | オンプレミスとAWSをつなぐ専用回線接続 |
| VIF | Direct Connect専用線の中の論理的な接続口 |
| BGP | ルータ同士がCIDRへの経路を教え合う仕組み |
| VLAN ID | 同じ物理回線の中で論理接続を区別する番号 |
| デフォルトゲートウェイ | より具体的な経路がないときにhostが次に渡す相手 |
| リンクローカルアドレス | 1つのリンク内だけで有効なアドレス。IPv4では`169.254.0.0/16` |
| RAM | AWSリソースを別アカウントへ共有する仕組み |
| ENI | Elastic Network Interface。仮想NIC |
| AZ | Availability Zone。リージョン内の分離された設備群 |

---

## 17. 公式ドキュメント

- [How Amazon VPC works](https://docs.aws.amazon.com/vpc/latest/userguide/how-it-works.html)
- [How VPC peering connections work](https://docs.aws.amazon.com/vpc/latest/peering/vpc-peering-basics.html)
- [Transit gateways](https://docs.aws.amazon.com/vpc/latest/tgw/tgw-transit-gateways.html)
- [Amazon VPC attachments in AWS Transit Gateway](https://docs.aws.amazon.com/vpc/latest/tgw/tgw-vpc-attachments.html)
- [How AWS Transit Gateway works](https://docs.aws.amazon.com/vpc/latest/tgw/how-transit-gateways-work.html#TGW_Scenarios)
- [Transit Gateway NAT](https://docs.aws.amazon.com/vpc/latest/tgw/tgw-nat.html)
- [Regional NAT gateways](https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateways-regional.html)
- [Private hosted zone public DNS fallback](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/hosted-zone-private-public-dns-fallback.html)
- [Troubleshoot reachability issues using Reachability Analyzer](https://docs.aws.amazon.com/vpc/latest/userguide/reachability-analyzer.html)
- [Create a service powered by AWS PrivateLink](https://docs.aws.amazon.com/vpc/latest/privatelink/create-endpoint-service.html)
- [Access an AWS service using an interface VPC endpoint](https://docs.aws.amazon.com/vpc/latest/privatelink/create-interface-endpoint.html)
- [Gateway endpoints](https://docs.aws.amazon.com/vpc/latest/privatelink/gateway-endpoints.html)
- [AWS PrivateLink connectivity options](https://docs.aws.amazon.com/whitepapers/latest/aws-vpc-connectivity-options/aws-privatelink.html)
- [VPC Lattice service network access settings](https://docs.aws.amazon.com/vpc-lattice/latest/ug/service-network-access.html)
- [AWS Direct Connect user guide](https://docs.aws.amazon.com/directconnect/latest/UserGuide/Welcome.html)
- [AWS Direct Connect virtual interfaces](https://docs.aws.amazon.com/directconnect/latest/UserGuide/WorkingWithVirtualInterfaces.html)
- [AWS Direct Connect Resiliency Toolkit](https://docs.aws.amazon.com/directconnect/latest/UserGuide/resiliency_toolkit.html)
- [Direct Connect failover test](https://docs.aws.amazon.com/directconnect/latest/UserGuide/resiliency_failover.html)
- [Access Amazon S3 from on-premises networks using AWS PrivateLink](https://docs.aws.amazon.com/AmazonS3/latest/userguide/privatelink-interface-endpoints.html)
- [Add a BGP peer to a Direct Connect virtual interface](https://docs.aws.amazon.com/directconnect/latest/UserGuide/add-peer-to-vif.html)
- [Direct Connect gateways](https://docs.aws.amazon.com/directconnect/latest/UserGuide/direct-connect-gateways-intro.html)
- [Troubleshoot Direct Connect layer 2 (data link) issues](https://docs.aws.amazon.com/directconnect/latest/UserGuide/ts-layer-2.html)
- [AWS Direct Connect Layer 1 Explained](https://aws.amazon.com/blogs/networking-and-content-delivery/aws-direct-connect-layer-1-explained-from-data-centers-to-cloud-connectivity/)
- [RFC 1122: Requirements for Internet Hosts](https://www.rfc-editor.org/rfc/rfc1122)
- [RFC 1812: Requirements for IP Version 4 Routers](https://www.rfc-editor.org/rfc/rfc1812)
- [RFC 1918: Address Allocation for Private Internets](https://www.rfc-editor.org/rfc/rfc1918)
- [RFC 3927: Dynamic Configuration of IPv4 Link-Local Addresses](https://www.rfc-editor.org/rfc/rfc3927)
