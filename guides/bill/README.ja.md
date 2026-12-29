# AWS Bill Explained

[AWS Notes](../../README.ja.md) の一部。サイト: <https://0-draft.github.io/aws-notes/bill/ja/>

[English](README.md) · [日本語](README.ja.md)

AWS の各サービスが何に課金するかを示すサイト。課金はどれも次の 3 つのメーターのどれかになる。

| メーター        | 数えているもの                                                  |
| --------------- | --------------------------------------------------------------- |
| Time (稼働時間) | 量 × 時間                                                       |
| Bytes (バイト)  | 外に出ていく GB、経路上の装置が処理する GB、その場で読まれる GB |
| Units (個数)    | リクエスト、トークン、ページ、文字、宛先、ペイロード片          |

「入ってくる分は無料」はデータ転送だけのルール。CloudWatch の取り込み、Firehose の受け口、NAT Gateway の処理は、方向に関係なく GB で課金される。Units は API を呼んだ回数とは限らない。SQS は 1 MiB の呼び出しを 16 リクエストとして数え、Bedrock はトークンを数える。

サービスごとに、持っているメーター、よくある間違い、自分の請求書で探す usage type を載せている。料金はリージョンや時期で変わるので、金額は書かない。どのレコードにも AWS の出典と確認日がある。

## コマンド

```bash
npm install
npm run dev         # ローカル開発サーバ
npm run test        # ユニットテスト
npm run build       # dist/ への静的ビルド
npm run test:e2e    # ビルド済みページをブラウザで開く (先に npm run build が要る)
npm run check       # lint、型、テスト、ビルド、レコードの確認日
```

コードの構成、サービスや言語の足し方、レコードを新しく保つ方法は [docs/development.ja.md](docs/development.ja.md) にある。

## ライセンス

コードは MIT ([LICENSE](LICENSE))。データセット (`src/data/**/*.json`) と記事 (`src/content/**/*.mdx`) は CC BY 4.0 ([LICENSE-CONTENT](LICENSE-CONTENT))。

非公式。Amazon Web Services とは無関係。
