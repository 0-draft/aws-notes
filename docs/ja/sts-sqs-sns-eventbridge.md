---
layout: default
title: STS / SQS / SNS / EventBridge
permalink: /ja/docs/sts-sqs-sns-eventbridge.html
lang: ja
en_url: /docs/sts-sqs-sns-eventbridge.html
---

# STS / SQS / SNS / EventBridge

この文書では、一時credentialの取得、仕事のキューイング、通知の配布、イベントのルーティングを区別する。

各サービスの用途と連携方向を整理する。

## 0. 概要

> **STSは一時credentialを発行する。SQSはQueue、SNSは配信、EventBridgeはevent routingを提供する。**

SNSとEventBridgeには機能の重複がある。

```text
SNS
  配るのが主。条件で絞ることもできる

EventBridge
  振り分けるのが主。複数へ配ることもできる
```

「配る」と「振り分ける」は排他的な違いではなく、重心の違い。

## 1. 全体像

```text
STS          一時的な資格情報を発行する
SQS          仕事を並べて、後で処理する
SNS          1つの通知を複数へ配る
EventBridge  出来事を見て、ルールで振り分ける
```

STSだけidentity側で、残り3つはmessage/event側。

### 図で見る全体像

<figure tabindex="0"><img src="{{ '/docs/assets/ja/event-delivery.svg' | relative_url }}" alt="イベントの配送方式とSTSの役割"><figcaption>イベント配送と認証情報の発行は別の流れ。</figcaption></figure>

SNSとEventBridgeはどちらも複数へ配れて、どちらも条件で絞れる。違いは、SNSがtopic中心の配布、EventBridgeがevent内容とrule中心のroutingという重心にある。

### 章立て

- [0. 概要](#0-概要)
- [1. 全体像](#1-全体像)
- [2. STS](#2-sts)
- [3. SQS](#3-sqs)
- [4. Pub/Sub](#4-pubsub)
- [5. SNS](#5-sns)
- [6. EventBridge](#6-eventbridge)
- [7. SNSとEventBridgeの違い](#7-snsとeventbridgeの違い)
- [8. 選び方](#8-選び方)
- [9. よくある組み合わせ](#9-よくある組み合わせ)
- [10. 注意](#10-注意)
- [11. 公式ドキュメント](#11-公式ドキュメント)

## 2. STS

Security Token Service。IAM Roleを引き受けて、一時的なAWS credentialをもらうための入口。

```text
ECS Task
  -> STS AssumeRole
  -> AccessKeyId / SecretAccessKey / SessionToken
  -> S3やDynamoDBを呼ぶ
```

外部IdPのtokenを持ち込む `AssumeRoleWithWebIdentity` もSTS。逆にAWSから外部へJWTを出す `GetWebIdentityToken` もSTS。

認証・認可の言葉で言えば、STSは**委譲と一時credential発行**の部品。

### 2.1 向きに注意する

```text
AWSへ入る
  外部IdPのID Token
    -> STS AssumeRoleWithWebIdentity
    -> IAM Roleの一時credential

AWSから出る
  IAM Roleの一時credential
    -> STS GetWebIdentityToken
    -> AWS発行のJWT
    -> 外部サービス
```

どちらもWeb Identity Tokenと呼ばれることがあるので、名前だけで判断せず、issuer、verifier、`sub`、`aud`を見る。`GetWebIdentityToken`は一般提供済みだが、先にアカウントでoutbound identity federationを有効にする必要がある。プレビューなのは、workload identity向けに発行するJWT-SVIDだけである。

## 3. SQS

処理待ちメッセージを保持し、送信側と処理側を分離する。

```text
API -> SQS -> worker
       [job A][job B][job C]
```

workerが落ちてもjobはqueueに残る。処理が遅ければqueueが溜まり、workerを増やして捌く。

### 3.1 受け取り方

SQSはpull型。workerがqueueへmessageを取りに行く。

```text
worker -> SQS queueからmessageを取り出す
```

処理中はvisibility timeoutの間、他のworkerから見えにくくなる。処理に成功したらmessageを削除する。失敗して削除されなければ、後で再び見えるようになる。

### 3.2 大事な性質

```text
基本はat-least-once
  同じjobが2回届く可能性がある
  だから処理は冪等にする必要がある

順序は通常queueでは保証されない
  FIFO queueなら順序と重複排除を強くできる
```

何度も失敗するmessageは、dead-letter queueへ逃がして後で調べる。

SQSは、後続処理へ渡すメッセージを保持するQueueである。

## 4. Pub/Sub

Pub/Subは製品名ではなく、送り方のパターン。Publish / Subscribeの略。

```text
Publisher
  特定のtopicへmessageをpublishする

Subscriber
  topicを購読し、配信されたmessageを受け取る
```

topicを介するため、PublisherはSubscriberの個別情報や数を管理する必要がない。

直接呼び出す構成では、注文サービスが各連携先を把握し、個別に呼び出す。

```text
注文サービス -> 在庫API
注文サービス -> メールAPI
注文サービス -> 分析API
```

Pub/Subでは注文サービスがtopicへpublishする。subscriberの追加時に、publisher側の変更は通常不要である。

```text
注文サービス -> topic -> 在庫
                    -> メール
                    -> 分析
```

### 4.1 取り出すのか、配られるのか

Pub/Subでは**PublisherとSubscriberを直接依存させない**。subscriberがmessageをpollするか、brokerがdeliveryするかは実装による。

```text
SNS           topicからSubscriberへ配る
Kafka         Subscriberがtopicのログを読みに行く
Redis Pub/Sub 購読中の相手へその場で流す。聞いてない分は消える
```

## 5. SNS

Simple Notification Service。AWSのPub/Subサービスで、1つのmessageを複数の購読者へ配る。

```text
注文完了
  -> SNS topic
       -> SQS: 在庫処理
       -> Lambda: メール送信
       -> HTTPS endpoint: 外部通知
```

SQSが「1つの仕事を誰か1人が処理する」なら、SNSは「1つの出来事をみんなへ知らせる」。

### 5.1 受け取り方

SNSの場合は、取り出すのではなく配られる。

```text
Publisher -> SNS topic -> Subscriberへpush
```

Subscriberは「このtopicの通知をここへ送って」と登録しておく。messageが来たらSNSがLambda、SQS、HTTPS endpointなどへ送る。

### 5.2 SQSとの組み合わせ

よくある形はSNS -> SQS。

```text
SNS  配る
SQS  溜めて、workerが確実に処理する
```

配るだけでは受け手が落ちている間に困るので、重要な処理ではSQSを挟んでqueueに残す。

### 5.3 条件で絞ることもできる

SNSでもfilter policyを使えば、購読者ごとに受け取るmessageを絞れる。ただし本業はfan-outで、複雑なroutingの制御盤ではない。

## 6. EventBridge

出来事のルーター。eventの中身を見て、条件に合うtargetへ振り分ける。

```text
event: order.completed, amount=10000
  -> rule: amount >= 10000
  -> Lambda / SQS / Step Functions
```

AWSサービスの状態変化を受けたり、SaaSや自前アプリのeventを集めたりできる。定期実行の入口として使われることもあるが、現在はEventBridge Schedulerという別部品もある。

### 6.1 真ん中にあるもの

```text
SNS
  topicがある
  Publisherはtopicへmessageをpublishする
  Subscriberはtopicを購読する
  基本は来たmessageを購読者へ配る

EventBridge
  event busとruleがある
  Publisherはevent busへeventをpublishする
  ruleがeventの中身を見て、合うtargetへ送る
```

要点は、**SNSはtopic単位の配信、EventBridgeはevent bus上のruleによるroutingを中心とする**。

## 7. SNSとEventBridgeの違い

どちらもPub/Sub形式の配信と条件に基づく振り分けに対応する。

EventBridgeでも1つのeventを複数targetへ配れるし、条件ごとに違うtargetへも送れる。SNSでもfilter policyで購読者ごとにmessageを絞れる。

```text
SNS topic: order-completed
  -> 在庫SQS
  -> メールLambda
  -> 分析SQS
  全員へ同じ通知を配る

EventBridge bus
  rule A: amount >= 10000 -> 審査Lambda
  rule B: country != JP   -> 海外配送SQS
  rule C: source = aws.ec2 -> 監視Lambda
  中身で行き先を変える
```

本当に分かれるのは周辺機能。

```text
SNS
  大量fan-out
  モバイルpush、SMS、email通知
  topic中心の単純な配布

EventBridge
  AWSサービスの状態変化
  event内容によるrule matching
  archive / replay
  targetへの入力変換
  SaaSや他アカウントのevent連携
```

普通のアプリeventなら、どちらでも作れる場面が多い。

## 8. 選び方

```text
誰としてAWSを呼べるか決めたい       STS
仕事を失わず後で処理したい          SQS
出来事を複数へ知らせたい            SNS
出来事の内容で行き先を変えたい      EventBridge
AWSの状態変化を拾いたい             EventBridge
大量の単純なfan-outをしたい         SNS
```

要件を次の観点に分けて確認する。

```text
これはidentityの問題か？
  STS

これは「後で処理する仕事」か？
  SQS

これは「みんなへ知らせる出来事」か？
  SNS

これは「内容で振り分ける出来事」か？
  EventBridge
```

## 9. よくある組み合わせ

```text
EventBridge -> SQS -> worker
  条件で振り分けた後、queueに溜めて処理する

SNS -> SQS -> worker
  複数へ配った後、各受け手がqueueで確実に処理する

EventBridge -> SNS -> 複数endpoint
  AWSの状態変化を拾って、通知として配る

STSで得た一時credential -> SQS / SNS / EventBridge API
  identityとmessage/eventは別層
```

## 10. 注意

- SQS、SNS、EventBridgeは、どれも重複や順序の扱いを設計で確認する必要がある。特にSQSの通常queueはat-least-once前提で、処理を冪等にする。
- SNSで配ったからといって、受け手が処理完了したわけではない。確実な処理が必要ならSQSやdead-letter queueを考える。
- EventBridgeのruleは便利だが、条件が増えると「どのeventがどこへ行くか」が見えにくくなる。ruleの命名とevent schemaを雑にしない。
- STSはmessageを運ぶ部品ではない。SQSやSNSを呼ぶ権限を得るためのidentity側の部品。

## 11. 公式ドキュメント

- [STS AssumeRole](https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html)
- [Outbound identity federation](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_providers_outbound.html)
- [SQS FIFOの重複排除とexactly-once処理](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/FIFO-queues-exactly-once-processing.html)
- [Amazon SQS visibility timeout](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html)
- [Amazon SNS message filtering](https://docs.aws.amazon.com/sns/latest/dg/sns-message-filtering.html)
- [Amazon EventBridge rules](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rules.html)
