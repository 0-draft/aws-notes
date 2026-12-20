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

> **Roleは一時的に名乗れる身分。Trust Policyは名乗ってよい条件、Permissions Policyは名乗った後にできること。**

```text
Trust Policy        Roleに入れるか
iam:PassRole        誰が、そのRoleをAWSサービスへ渡せるか
Permissions Policy  入った主体が何をできるか
```

### 図で見る全体像

<figure tabindex="0"><img src="{{ '/docs/assets/ja/iam-role-flow.svg' | relative_url }}" alt="IAM Roleの信頼と権限の流れ"><figcaption>Roleを渡す許可と引き受ける許可は、それぞれ別に確認される。</figcaption></figure>

### 章立て

```text
0. 概要と全体図
1. RoleとPolicyの本質
2. Trust PolicyとAssumeRole
3. Identity-based PolicyとResource-based Policy
4. ECS Task Roleとecs-tasks.amazonaws.com
5. iam:PassRole
6. Confused deputyとSourceAccount / SourceArn
7. Workload identityとの差
8. よくある誤解
9. 公式ドキュメント
```

---

## 1. RoleとPolicyの本質

IAM Roleは、長期credentialを持つIAM Userとは違い、ECS Task、EC2、Lambda、GitHub Actions、別アカウントの利用者などが一時的に引き受ける身分である。

Policyは、その身分に関する許可条件を書いたJSONである。ただし、Policyと一口に言っても置き場所と役割が違う。

```text
IAM Role
  ├─ Trust Policy
  │    誰がこのRoleを名乗れるか
  │
  └─ Permissions Policy
       名乗った後に何ができるか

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

実際の評価では、Permissions Boundary、SCP、Session Policy、VPC Endpoint Policyなども重なることがある。まず押さえるべきなのは、Trust PolicyとPermissions Policyが別の入口だということである。

---

## 2. Trust PolicyとAssumeRole

Trust PolicyはAssumeRoleそのものではない。**AssumeRoleしてよいかを決めるルール**である。

```text
主体
  │ sts:AssumeRole
  ▼
IAM Role
  └─ Trust Policy
       この主体は、このRoleを名乗ってよいか
```

Trust Policyの中には、通常こう書かれている。

```json
{
  "Effect": "Allow",
  "Principal": { "Service": "ecs-tasks.amazonaws.com" },
  "Action": "sts:AssumeRole"
}
```

つまり、Trust Policyは「AssumeRoleの許可条件」と覚えればよい。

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

一言で分けると次になる。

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

これは「ECSサービスが、このRoleをAssumeRoleしてよい」という意味である。

```text
Task Definition
  Task Role = api-service-role
        │
        ▼
ECS
  「このTaskのためにapi-service-roleを名乗る」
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

ECSが勝手に何でもAssumeRoleできるわけではない。通るのは次が揃ったときだけである。

```text
1. RoleのTrust Policyがecs-tasks.amazonaws.comを許可している
2. Task DefinitionがそのRoleをTask Roleとして指定している
3. ECSを操作する人が、Task作成権限とiam:PassRoleを持っている
```

つまりECSは、アカウント内の誰かが「このRoleをこのTaskへ渡して」と指示したときに、その代理でAssumeRoleする。

ここで証明されているのは、個々のTaskのidentityではない。Trust Policyが見ているのは「ECSが代理で名乗っているか」までである。

---

## 5. iam:PassRole

`iam:PassRole`は、誰がそのRoleをAWSサービスへ渡してよいかを決める権限である。

同じアカウント内で`iam:PassRole`とECS Task作成権限を持つ人は、Trust Policyに`ecs-tasks.amazonaws.com`と書かれたRoleを自分のTaskへ付けられる。だからPassRoleはかなり強い権限である。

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

一言で言うと、**ECSが万能なのではなく、PassRoleを持つ人がECSを踏み台にしてRoleを使える**。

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

全部締めても証明できるのは次までである。

```text
このアカウントのECS経由で、
PassRoleを許可された人が渡したRoleである
```

「このTaskである」までは行かない。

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

AWSは、JWT-SVIDを発行するプレビュー機能として`sts:GetWebIdentityToken`も案内している。これは、STSが外部のWeb identity tokenを受け取る一般的な連携とは異なる。プレビュー機能を前提に設計する場合は、利用可能なリージョンや制約をAWSの最新資料で確認する。

---

## 8. 確認項目

1. 呼び出し元と、引き受けるRoleを特定する。
2. RoleのTrust Policyと、source、audience、external ID、principalに関する条件を確認する。
3. Identity Policy、Resource Policy、Session Policy、Permissions Boundary、SCP、Endpoint Policyの適用範囲を確認する。
4. `iam:PassRole`の対象Role ARNと、渡し先のAWSサービスを限定する。
5. ECSでは、Execution Roleの操作権限とTask Roleのアプリケーション権限を分ける。
6. 実際のAPIリクエストを検証し、CloudTrailのprincipalとsession contextを確認する。
7. 特定workloadの証明が要件になる場合、AWS権限の範囲とは別にworkload identityを定義する。

## 9. よくある誤解

### 9.1 Trust Policy = AssumeRole

違う。AssumeRoleは操作、Trust Policyはその操作を許可するかどうかの判定条件である。

### 9.2 Resource-based PolicyはPermissions Policyの中にある

違う。Resource-based Policyはresource側に別に置かれ、API呼び出し時にIdentity-based Policyと合わせて評価される。

### 9.3 ECSは何でもAssumeRoleできる

違う。Trust Policy、Task Definition、操作者のPassRoleが揃ったときに、ECSが代理でAssumeRoleする。

### 9.4 Task Roleを分ければworkload identityになる

ならない。Roleをサービス単位で分けることは権限を絞るうえで有効だが、Trust Policyが証明するのはECS経由であることまでで、個々のTaskのidentityではない。

---

## 10. 公式ドキュメント

- [Amazon ECS task IAM role](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-iam-roles.html)
- [The confused deputy problem](https://docs.aws.amazon.com/IAM/latest/UserGuide/confused-deputy.html)
- [IAM JSON policy elements: Principal](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_elements_principal.html)
- [Granting a user permissions to pass a role to an AWS service](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_passrole.html)
