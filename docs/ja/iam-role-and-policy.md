---
layout: default
title: IAM RoleとPolicy
permalink: /ja/docs/iam-role-and-policy.html
lang: ja
en_url: /docs/iam-role-and-policy.html
---

# IAM RoleとPolicy

この文書では、Roleを引き受ける条件、引き受けた後の権限、resource側の許可を分けて考える。

## 0. 概要

> **IAM Roleは一時的に引き受けるidentityである。Trust Policyは引受主体と条件を定め、Permissions Policyは引受後の許可範囲を定める。**

```text
Trust Policy        どのprincipalがRoleを引き受けられるか
iam:PassRole        誰が、そのRoleをAWSサービスへ渡せるか
Permissions Policy  Role引受後に許可される操作
```

### 図で見る全体像

<figure tabindex="0"><img src="{{ '/docs/assets/ja/iam-role-flow.svg' | relative_url }}" alt="IAM Roleの信頼と権限の流れ"><figcaption>Roleを渡す許可と引き受ける許可は、それぞれ別に確認される。</figcaption></figure>

### 章立て

- [0. 概要](#0-概要)
- [1. RoleとPolicyの基本](#1-roleとpolicyの基本)
- [2. Trust PolicyとAssumeRole](#2-trust-policyとassumerole)
- [3. Identity-based PolicyとResource-based Policy](#3-identity-based-policyとresource-based-policy)
- [4. ECS Task Roleとecs-tasks.amazonaws.com](#4-ecs-task-roleとecs-tasksamazonawscom)
- [5. iam:PassRole](#5-iampassrole)
- [6. Confused deputyとSourceAccount / SourceArn](#6-confused-deputyとsourceaccount--sourcearn)
- [7. Workload identityとの差](#7-workload-identityとの差)
- [8. 確認項目](#8-確認項目)
- [9. よくある誤解](#9-よくある誤解)
- [10. 公式ドキュメント](#10-公式ドキュメント)

---

## 1. RoleとPolicyの基本

IAM Roleは、長期credentialを持つIAM Userとは異なり、ECS Task、EC2、Lambda、GitHub Actions、別アカウントのprincipalなどが一時的に引き受けるidentityである。

Policyは許可条件を記述するJSON documentである。適用先により、評価する内容が異なる。

```text
IAM Role
  ├─ Trust Policy
  │    どのprincipalがこのRoleを引き受けられるか
  │
  └─ Permissions Policy
       Role引受後に許可される操作

S3 Bucket / SQS Queueなど
  └─ Resource-based Policy
       このresourceを誰が触れるか
```

判定の基本は次である。

```text
明示Denyがある      → 拒否
Allowがない         → 拒否
AllowがありDenyなし → 許可
```

実際の評価にはPermissions Boundary、SCP、Session Policy、VPC Endpoint Policyなども関わる。Trust PolicyによるRole引受判定と、引受後のPermissions Policy評価を分けて確認する。

---

## 2. Trust PolicyとAssumeRole

Trust PolicyはAssumeRole APIではない。**AssumeRoleを許可する条件を定義するpolicy**である。

```text
主体
  │ sts:AssumeRole
  ▼
IAM Role
  └─ Trust Policy
       このprincipalは、このRoleを引き受けられるか
```

Trust Policyの中には、通常こう書かれている。

```json
{
  "Effect": "Allow",
  "Principal": { "Service": "ecs-tasks.amazonaws.com" },
  "Action": "sts:AssumeRole"
}
```

Trust Policyは、AssumeRoleを許可する条件を定義する。

入口の証明方法によってAPI名は変わる。

```text
sts:AssumeRole
  AWS内の主体やAWSサービスがRoleを引き受ける

sts:AssumeRoleWithWebIdentity
  外部IdPのOIDC ID Tokenを持ち込んでRoleを引き受ける

sts:AssumeRoleWithSAML
  SAML assertionを持ち込んでRoleを引き受ける
```

どれも、Trust Policyを通ればSTSが一時credentialを発行する。

---

## 3. Identity-based PolicyとResource-based Policy

Resource-based Policyは、Permissions Policyの中に入っているわけではない。別々に置かれ、APIを呼ぶときに両方見られる。

```text
Identity-based Policy
  RoleやUserに付ける
  「この主体は何ができるか」

Resource-based Policy
  S3 bucketやSQS queueなどに付ける
  「このresourceを誰が触れるか」
```

同じアカウント内では、Identity-based PolicyかResource-based PolicyのどちらかでAllowされていれば通ることが多い。別アカウントでは、原則として呼ぶ側と呼ばれる側の両方でAllowが必要になる。

Trust Policyは技術的にはResource-based Policyの一種で、IAM Roleというresourceに対して「誰がAssumeRoleできるか」を書いている。

各Policyが判定する内容は次のとおりである。

```text
Trust Policy
  Roleに入れるか

Identity-based Policy
  入った主体が何をできるか

Resource-based Policy
  resourceが誰を受け入れるか
```

---

## 4. ECS Task Roleとecs-tasks.amazonaws.com

`ecs-tasks.amazonaws.com`は、ECSというAWSサービス自体の名前である。ドメインへアクセスするわけではない。

```json
"Principal": {
  "Service": "ecs-tasks.amazonaws.com"
}
```

これは、`ecs-tasks.amazonaws.com`がこのRoleをAssumeRoleできることを示す。

```text
Task Definition
  Task Role = api-service-role
        │
        ▼
ECS
  このTaskにapi-service-roleを割り当てる
        │
        ▼
Trust Policy
  Principalがecs-tasks.amazonaws.comなら許可
        │
        ▼
STSが一時credentialを発行
        │
        ▼
ECS Taskへcredentialを渡す
```

ECSが任意のRoleをAssumeRoleできるわけではない。次の条件がすべて満たされる必要がある。

```text
1. RoleのTrust Policyがecs-tasks.amazonaws.comを許可している
2. Task DefinitionがそのRoleをTask Roleとして指定している
3. ECSを操作する人が、Task作成権限とiam:PassRoleを持っている
```

つまりECSは、アカウント内の誰かが「このRoleをこのTaskへ渡して」と指示したときに、その代理でAssumeRoleする。

ここで証明されるのは個々のTaskのidentityではない。Trust Policyが評価するのは、ECS task service principalによるRole引受要求である。

---

## 5. iam:PassRole

`iam:PassRole`は、誰がそのRoleをAWSサービスへ渡してよいかを決める権限である。

同一アカウントで`iam:PassRole`とECS Task作成権限を持つ主体は、Trust Policyが`ecs-tasks.amazonaws.com`を許可するRoleをTaskへ割り当てられる。そのため、PassRoleは対象Roleと利用先を限定する必要がある。

絞る場合は、ResourceをRole ARNで限定し、渡す先も固定する。

```json
{
  "Effect": "Allow",
  "Action": "iam:PassRole",
  "Resource": "arn:aws:iam::111122223333:role/api-service-role",
  "Condition": {
    "StringEquals": {
      "iam:PassedToService": "ecs-tasks.amazonaws.com"
    }
  }
}
```

したがって、**`iam:PassRole`を許可された主体は、ECSを介して対象Roleの権限を持つTaskを作成できる**。

---

## 6. Confused deputyとSourceAccount / SourceArn

Confused deputyは、権限のない者が、より強い代理人をだまして動かす問題である。

ECSの場合、Trust Policyが`ecs-tasks.amazonaws.com`だけを見ていると、「ECSであること」は分かっても、「誰のために動いているECSか」が分からない。

```text
被害者アカウント A
  api-service-role
  Trust Policy:
    Principal = ecs-tasks.amazonaws.com
    Action = sts:AssumeRole

攻撃者アカウント B
  ECSに「Aのapi-service-roleを使え」と指示する
        │
        ▼
ECS
  ecs-tasks.amazonaws.comとしてAssumeRoleする
        │
        ▼
Trust Policy
  「ECSだな。許可」
```

対策は、代理人の名前だけでなく、依頼元の文脈も条件に入れることである。

```json
{
  "Effect": "Allow",
  "Principal": { "Service": "ecs-tasks.amazonaws.com" },
  "Action": "sts:AssumeRole",
  "Condition": {
    "StringEquals": {
      "aws:SourceAccount": "111122223333"
    }
  }
}
```

これで「ECSであること」に加えて、「アカウント `111122223333` のために動いていること」まで要求できる。

AWS公式もECS Task Roleでは、`aws:SourceAccount`か`aws:SourceArn`を付けてconfused deputyを防ぐよう推奨している。

ただしECSでは、`aws:SourceArn`で特定clusterだけに絞ることは現状できず、cluster部分はwildcardになる。

これらの条件を設定しても、証明できる範囲は次のとおりである。

```text
このアカウントのECS経由で、
PassRoleを許可された人が渡したRoleである
```

特定のTask自体を認証したことにはならない。

---

## 7. Workload identityとの差

IAM Roleとworkload identityは、担当が違う。

```text
IAM Role
  何ができるか

Workload identity
  どのworkloadが呼んだか
```

ECS Task credentialには`taskArn`の文脈が付くため、CloudTrailではどのTaskへ渡されたcredentialか追える。

つまり、事後にどのTaskだったかは追える。ただしAssumeRoleの入口では、Taskそのもののidentityを証明しているわけではない。

サービス間でも呼び出し元の証明が必要なら、SGやPrivateLinkでは足りず、mTLS、Athenz、SPIFFE、WIMSEなどのworkload identityが別に必要になる。

AWS STSの`sts:GetWebIdentityToken`は、AWS identityを表す短期間有効なJWTを発行するAPIである。workload identityを持つRole sessionではJWT-SVIDも発行できる。このJWT-SVID機能がIAM workload identityのプレビュー対象であり、API全体がプレビューという意味ではない。プレビューの対象はAmazon EKSとAmazon Bedrock AgentCoreで、ECS Taskは対応computeに挙がっていない。利用する場合は、アカウントでの有効化、リージョン別endpoint、tokenの制約を確認する。

---

## 8. 確認項目

1. 呼び出し元と、引き受けるRoleを特定する。
2. RoleのTrust Policyと、source、audience、external ID、principalに関する条件を確認する。
3. Identity Policy、Resource Policy、Session Policy、Permissions Boundary、SCP、Endpoint Policyの適用範囲を確認する。
4. `iam:PassRole`の対象Role ARNと、渡し先のAWSサービスを限定する。
5. ECSでは、Execution Roleの操作権限とTask Roleのアプリケーション権限を分ける。
6. 実際のAPIリクエストを検証し、CloudTrailのprincipalとsession contextを確認する。access deniedのエラーにauthorization IDが含まれていれば、`GetRequestAuthorizationDetails`に渡して拒否の理由を調べる。
7. 特定workloadの証明が要件になる場合、AWS権限の範囲とは別にworkload identityを定義する。

## 9. よくある誤解

### 9.1 Trust Policy = AssumeRole

違う。AssumeRoleは操作、Trust Policyはその操作を許可するかどうかの判定条件である。

### 9.2 Resource-based PolicyはPermissions Policyの中にある

違う。Resource-based Policyはresource側に別に置かれ、API呼び出し時にIdentity-based Policyと合わせて評価される。

### 9.3 ECSは任意のRoleをAssumeRoleできる

違う。Trust Policy、Task Definition、操作者のPassRoleが揃ったときに、ECSが代理でAssumeRoleする。

### 9.4 Task Roleを分ければworkload identityになる

ならない。Roleをサービス単位で分けることは権限を絞るうえで有効だが、Trust Policyが証明するのはECS経由であることまでで、個々のTaskのidentityではない。

---

## 10. 公式ドキュメント

- [Amazon ECS task IAM role](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-iam-roles.html)
- [The confused deputy problem](https://docs.aws.amazon.com/IAM/latest/UserGuide/confused-deputy.html)
- [IAM JSON policy elements: Principal](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_principal.html)
- [Granting a user permissions to pass a role to an AWS service](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_passrole.html)
- [GetWebIdentityToken API](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetWebIdentityToken.html)
- [Agent and workload identity (Preview)](https://docs.aws.amazon.com/IAM/latest/UserGuide/agent-workload-identity.html)
- [Troubleshoot access denied with an authorization ID](https://docs.aws.amazon.com/IAM/latest/UserGuide/troubleshoot_access-denied-authorization-id.html)
