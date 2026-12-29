# 開発

[English](development.md)

## 構成

```text
src/
  domain/          純粋な TypeScript。Astro とロケールに依存しない
    meter.ts       MeterSet 値オブジェクト
    service-slug.ts  ServiceSlug 値オブジェクト
    service.ts     Service エンティティ。コンストラクタが編集ルールを強制する
    catalogue.ts   Catalogue 集約。サービス横断のクエリは全部ここ
  infrastructure/
    service-repository.ts   調査 JSON に対する腐敗防止層
  lib/
    diagram-layout.ts   SVG の幾何計算。テスト可能にするため切り出した
  data/services/   カテゴリごとの JSON。調査済みデータセット
  content/topics/  長文の深掘り。<lang>/<slug>.mdx
  components/      表示層。SVG の図解コンポーネントを含む
  pages/           ルート。英語は接頭辞なし、他ロケールは /<lang>/ 配下
scripts/
  check-build.mjs     型チェッカーに見えないものへのビルド後ガード
  check-sources.mjs   引用した AWS の URL が生きているか検証
  check-freshness.mjs  確認日が古いレコードを報告
  merge-services.mjs  調査バッチをカテゴリ別データセットに取り込む
```

サービスページはカタログから生成されるので、サービスの追加はデータの変更だけで済む。

`ServiceSlug` は、調査ごとに名前が割れる (`amazon-s3` と `s3`) ためにある。リポジトリは未知のメーターを例外にせず捨てるので、AWS が新しい課金の形を出してもビルドは壊れない。編集のルール (出典、確認日、長さ、金額の禁止) は `Service` のコンストラクタで確かめる。「何が無料か」のようなサービス横断の問いは `Catalogue` に置き、ページテンプレートには置かない。

`npm run build` のあとに `scripts/check-build.mjs` が走る。HTML から負の SVG 寸法と `NaN` 座標を探し、両言語のキーが揃っているか、全記事に確認日と出典があるかを確かめる。`npm run test:e2e` は、GitHub Pages と同じ `/aws-notes/bill/` の下に `dist/` を配信する。

図では、色が付いていれば課金、グレーなら無料を表す。グレースケールやスクリーンリーダーでも伝わるように、色だけに頼らない。

## レコードを新しく保つ

- `scripts/check-sources.mjs` は、引用した AWS のページがまだあるかを確かめる。ガイドの目次にリダイレクトされるページは、消えたものとして扱う。
- `scripts/check-freshness.mjs` は、各サービスと記事の `checked` 日付を見る。90 日で警告し、`--strict` を付けると 180 日で失敗する。`npm run check` は `--strict` なしで走らせる。

[`claims.yml`](../../../.github/workflows/claims.yml) が毎週両方を走らせ、`claims` ラベルで issue を立てる (既に開いていればコメントを足す)。

古くなったレコードは、AWS の出典を読み直してから日付を変える。これらのチェックは本文を読まないので、カタログを変えたら両方の言語の記事も読む。

## サービスの追加

`src/data/services/` の該当ファイルにオブジェクトを足す:

```json
{
  "slug": "example",
  "name": "AWS Example",
  "category": "compute",
  "meters": ["time", "bytes"],
  "oneLiner": "読者が持ち帰れる1文。",
  "trap": "このサービスで一番よく間違えられる点。",
  "billOn": ["ExampleUsage-Hours"],
  "confidence": "high",
  "sources": ["https://aws.amazon.com/example/pricing/"],
  "checked": "2026-08-04"
}
```

`meters` は旧称 `egress` / `calls` を `bytes` / `units` の別名として受け付ける (リポジトリが変換する)。古い名前で書かれた調査結果もそのまま取り込める。slug の衝突と正規化不能はビルドが落ちる。本文が長すぎる、空、金額が入っている、AWS の出典が無い、確認日が不正なレコードは、`Service` のコンストラクタが拒否する。

調査バッチの取り込みには `node scripts/merge-services.mjs batch.json` を使う。slug がカテゴリを跨いで重複しないよう検出しながら、正しいファイルに振り分ける。

## ロケールの追加

`src/i18n/strings.ts` の `LANGS` に足し、文字列バンドルを埋め、`src/pages/<lang>/` を作る。ロケール一覧は他に3箇所ある: `astro.config.mjs` の sitemap 設定、`scripts/check-build.mjs` の `LANGS`、`src/layouts/Base.astro` の `og:locale`。全ロケールが同じキー集合を持つことはテストが保証する。片方の言語にしか存在しないページは、404 へのリンクではなく言語スイッチャー上でグレーアウトする。
