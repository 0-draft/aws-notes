<img src="assets/favicon.png" alt="親指を立てて笑う雲のキャラクター" width="150" align="right">

# AWS Notes

[English](README.md)

AWSのネットワーク、コンピュート、データベース、メッセージング、IAM、コストのノートと、4つの動かして読むガイド。サイトは <https://0-draft.github.io/aws-notes/ja/>。

日本語版の方が詳しい。英語版は同じ章番号を持つ要約版である。

## ガイド

| ガイド | わかること |
|---|---|
| [認証情報](https://0-draft.github.io/aws-notes/credentials/?lang=ja)（[ソース](guides/credentials/README.ja.md)） | AWSの認証情報が発行される経路と、リクエストが許可されるまで |
| [社内からの接続](https://0-draft.github.io/aws-notes/connectivity/?lang=ja)（[ソース](guides/connectivity/README.ja.md)） | 社内ネットワークからAWSへ入る全経路と、[Direct Connect](https://0-draft.github.io/aws-notes/connectivity/direct-connect/?lang=ja)の詳細 |
| [S3](https://0-draft.github.io/aws-notes/s3/?lang=ja)（[ソース](guides/s3/README.ja.md)） | S3の機能、料金、コマンド |
| [請求](https://0-draft.github.io/aws-notes/bill/ja/)（[ソース](guides/bill/README.ja.md)） | 各サービスが何の量で課金するかと、その落とし穴 |

2026年12月までは `aws-credentials`、`aws-connectivity`、`aws-s3`、`aws-bill-explained` という別々のリポジトリだった。履歴はそちらに残してある。

## ノート

1. [AWS VPCネットワーク詳細](docs/ja/aws-vpc-networking.md): VPCの基本、ロードバランサー、Peering、Transit Gateway、PrivateLink、Endpoint、Direct Connect、障害切り分け
2. [ECSとApp Runner](docs/ja/ecs-and-app-runner.md): Task、Service、Fargate、Role、通信経路
3. [RDS vs DynamoDB](docs/ja/rds-vs-dynamodb.md): 選び方、キー設計、レプリカ、コスト
4. [STS / SQS / SNS / EventBridge](docs/ja/sts-sqs-sns-eventbridge.md): 一時credential、Queue、配信、event routing
5. [IAM RoleとPolicy](docs/ja/iam-role-and-policy.md): Trust Policy、`iam:PassRole`、ECS Task Role、Confused deputy
6. [AWSコストの考え方](docs/ja/aws-cost-model.md): 料金の構造と見積もりの出し方

要件や症状からノートを探す表と、接続方式ごとの確認項目は [docs/ja/lookup.md](docs/ja/lookup.md) にある。

![AWS構成の全体図](docs/assets/ja/architecture-overview.svg)

コストのノートの単価は、日付付きの東京リージョンの目安で、見積もりではない。金額を使う前にAWSの公式料金ページで確認する。

## 編集

リポジトリとサイトは公開されている。push する前に、認証情報、顧客情報、非公開のホスト名やIPアドレスが入っていないか確認する。

- 番号付き見出しは英日で揃える。`python3 scripts/check_site.py` が見出し、内部リンク、図の対応を検査する。
- ガイドを編集するときは、`guides/` の下の各ディレクトリで `npm ci`、`npm run dev`、`npm run check` を使う。
- 図のルールは [docs/assets/README.md](docs/assets/README.md) にある。

`main` の更新は、ノートと4つのガイドのチェックが全部通ると `ci.yml` がPagesへ公開する。

誤りは、根拠になるAWSのページを添えて [issue](https://github.com/0-draft/aws-notes/issues) で知らせてほしい。

## ライセンス

ノートと構成図は[CC BY 4.0](LICENSE-docs.md)、コードは[MIT](LICENSE)。ガイドは各ディレクトリのライセンスに従う。AWSのサービスアイコンはAWSのもので、[AWSの条件](docs/assets/aws-icons/README.md)に従う。
