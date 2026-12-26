---
title: ORM のコストを払わずに、美しい SQL を書く
description: DHH は基調講演で ActiveRecord の美しいクエリを生 SQLite や Rust と比べ、速さのために抽象を手放す未来を語りました。同じクエリを Spinoff で書けるようにして、ActiveRecord 8 と Rust と計測してみました。
author: ヒロ
unlisted: true
---

Kaigi on Rails の基調講演[「Where the tracks go next」](https://www.youtube.com/watch?v=ayVzHr75gls)で、DHH は次の ActiveRecord クエリを映し、人間にとって最も気持ちのいい SQL の書き方だと紹介しました。

```ruby
Order
  .joins(:customer, line_items: :product)
  .where(status: "paid", placed_at: 90.days.ago..)
  .where(customers: { country: "DK" })
  .where(products: { category: "Books" })
  .distinct
  .order(placed_at: :desc)
  .limit(10)
```

まったく同感です。半年後にファイルを開いても思わず笑顔になるような、まさに Ruby らしいコードです。

ところが続く 2 枚のスライドで現実が示されます。同じクエリを SQLite に対して 5,000 回実行すると、ActiveRecord は約 **1.60 秒**、生の Ruby `sqlite3` は **0.35 秒**、Rust の `rusqlite` は **0.33 秒**。DHH の結論は明快でした。Ruby と Rust の差の多くは Rails を使う代償であり、AI エージェントは 15 行の生 SQL を何度でも平気で書けるのだから、これからは抽象を減らし生 SQL が増えるかもしれない、と。

それが頭から離れませんでした。読みやすい Ruby と、SQL 組み立てに CPU の 8 割を溶かさない速さ——本当にどちらか一方しか選べないのでしょうか？

## Spinoff で同じクエリを書けるようにする

[Spinoff](/ja/spinoff/) は、CRuby でも動き、[Spinel](https://github.com/matz/spinel) でネイティブバイナリにもコンパイルできる小さな Sequel 風データベース gem です。`Arel` も `method_missing` も文字列 `eval` も使いません。

昨日まで、DHH のクエリを Spinoff で書くにはモデルを離れてデータセットに降り、外部キーを明示した 3 つの `join` とテーブル修飾を手で書き、`Order.load` を自分で呼ぶ必要がありました。正直、美しくありませんでした。

そこで ActiveRecord 8 のクエリ API から、小さく素直で Spinel でもコンパイルできる部分だけを取り入れました。

- `Spinoff::Model` の関連ベース `joins` / `left_joins`（`line_items: :product` のようなネストした Hash に対応）。自動で `"orders".*` を選択し、モデルのカラム名をテーブル修飾するため結合しても曖昧になりません。
- `order(placed_at: :desc)` の方向 Hash と、モデル上の `distinct`。
- `belongs_to` / `has_many` / `has_one`、`where.not` / `where.associated` / `where.missing`、`find` / `find_by` / `sole` / `pluck` / `pick` / `ids` / `excluding` / `includes` / `find_each`。
- `Spinoff::ARG..` レンジプレースホルダに対応した `Model.from...query`（`Spinoff::ModelQuery`）。同じ記述のまま SQL を一度だけ組み立て、どの接続でも再利用できます。

今の Spinoff に [`spin-span`](https://github.com/rubyspins/spin-span)（`include SpinSpan`）を組み合わせて書くとこうなります。

```ruby
Order
  .joins(:customer, line_items: :product)
  .where(status: "paid", placed_at: about(90).days.ago..)
  .where(customers: { country: "DK" })
  .where(products: { category: "Books" })
  .distinct
  .order(placed_at: :desc)
  .limit(10)
  .all
```

`about(90).days.ago` は依存ゼロの小さな gem [`spin-span`](https://github.com/rubyspins/spin-span) の API です（`include SpinSpan` するか、`include` なしで `SpinSpan[90].days.ago` と書きます）。普通の `Time` を返すだけなので Spinoff から依存する必要もなく、`Integer` にモンキーパッチも当てません。それ以外は行ごとそのまま同じクエリです。

毎秒何千回も走るホットパスでは、先頭に `.from`、末尾に `.query` を付けるだけです。

```ruby
RECENT_DANISH_BOOK_ORDERS = Order.from
  .joins(:customer, line_items: :product)
  .where(status: "paid", placed_at: Spinoff::ARG..)
  .where(customers: { country: "DK" })
  .where(products: { category: "Books" })
  .distinct
  .order(placed_at: :desc)
  .limit(10)
  .query

RECENT_DANISH_BOOK_ORDERS.all(db, SpinSpan[90].days.ago)
```

## どこに時間がかかっていたか

最適化する前に計測してみると、Spinoff 自身にもホットパス上の無駄がありました。

- `Model.load(row)` が毎回 `new` を呼び、空の `@stored`・`@changed`・`@related`・`Errors` を確保してデフォルト値のループを回した直後に `adopt(row)` で全部捨てていました。これらを遅延確保にし、読み込んだレコードをフラットな値の `Array` と共有の凍結 `{カラム名 => インデックス}` マップで持つようにしたことで、1 行ごとの `Hash` 確保を完全になくしました（5,000 回あたり 50,000 個の Hash 削減）。
- クエリごとに SQLite から `column_name(i)` を取り直し、プリペアドステートメントを acquire と release で 2 回 `reset` していました。カラム名をステートメント単位でキャッシュし、リセットを release 時の 1 回に絞ることで FFI 呼び出しを半減させました。
- 動的な `Model.joins(...)` が毎回関連クラスを探索し JOIN 句を組み立て直し、`Dataset#copy` がステップごとに 16 個のキーワード引数を組み直していました。モデルごとに JOIN 句と修飾済みカラムをキャッシュし、頻出の `Dataset` 呼び出しを直接生成に変えることで、動的チェーンのオーバーヘッドを 4 分の 1 以下に削れました。
- `fetch_all_values_into` により、行 Hash の配列を一度作ってから `map` する代わりに、`step` ループ内で直接モデルを組み立てます。

## 計測結果

SQLite データベース（`shop.sqlite3`：顧客 500 件、商品 200 件、注文 2,500 件、明細約 6,250 件、標準インデックス、WAL モード）を用意し、ウォームアップ後に 5,000 回実行したプロセス CPU 時間（`CLOCK_PROCESS_CPUTIME_ID`、3 ラウンド中央値）を測りました。全実装が完全に同じ 10 件の注文 ID を返すことを検証しています。

Apple Silicon（Ruby 4.0.10、`sqlite3` gem 同梱 SQLite 3.55.0、Rust `rusqlite` 同梱 SQLite 3.46.0）：

| 実装 | SQLite | 5,000 回 | 1 クエリあたり |
| --- | --- | ---: | ---: |
| ActiveRecord 8.1.4 (CRuby) | 3.55.0 | 2.49 秒 | 0.498 ms |
| ActiveRecord 8.1.4 (YJIT) | 3.55.0 | 1.14 秒 | 0.228 ms |
| Spinoff 動的 `Model` (CRuby、YJIT なし) | 3.55.0 | 0.57 秒 | 0.114 ms |
| 生 Ruby `sqlite3` `db.execute` (YJIT) | 3.55.0 | 0.48 秒 | 0.096 ms |
| Spinoff `ModelQuery` (CRuby、YJIT なし) | 3.55.0 | 0.43 秒 | 0.087 ms |
| **Spinoff 動的 `Model` (YJIT)** | **3.55.0** | **0.42 秒** | **0.085 ms** |
| Rust `rusqlite` `prepare`（基調講演コード） | 3.46.0 | 0.37 秒 | 0.074 ms |
| **Spinoff `ModelQuery` (YJIT)** | **3.55.0** | **0.33 秒** | **0.066 ms** |
| Rust `rusqlite` `prepare_cached` | 3.46.0 | 0.32 秒 | 0.064 ms |
| 生 Ruby `sqlite3` prepared (YJIT) | 3.55.0 | 0.31 秒 | 0.063 ms |

注目したいのは次の 2 点です。

1. **YJIT 有効時の Spinoff 動的 `Model`（`0.42 秒`）は、YJIT 有効の ActiveRecord（`1.14 秒`）の 2.7 倍速く、DHH の生 `sqlite3 db.execute`（`0.48 秒`）すら上回りました。** DSL の裏側でプリペアドステートメントを自動キャッシュしているためです。
2. **YJIT 有効時の Spinoff `ModelQuery`（`0.33 秒`、`0.066 ms/query`）は、チューニング済みの `prepare_cached` Rust（`0.32 秒`、`0.064 ms/query`）と 3% 以内（1 クエリあたり 2.1 µs 差）**——しかもちゃんとした Ruby の `Order` モデルオブジェクトを返します。

### 同一システム `libsqlite3` 上での Spinel ネイティブ vs Rust

SQLite のバージョン差をなくすため、macOS の **同一システム `libsqlite3.dylib`（3.43.2）** にリンクした Rust `rusqlite` と Spinel ネイティブバイナリ（`--rbs`）も直接比較しました。

| 同一システム `libsqlite3` (3.43.2) | 5,000 回 | 1 クエリあたり |
| --- | ---: | ---: |
| Spinoff 動的 `Model`（Spinel ネイティブ `--rbs`） | 0.59 秒 | 0.119 ms |
| Rust `rusqlite` `prepare`（基調講演コード） | 0.55 秒 | 0.109 ms |
| **Spinoff `ModelQuery`（Spinel ネイティブ `--rbs`）** | **0.48 秒** | **0.096 ms** |
| **Spinoff `Dataset#query`（Spinel ネイティブ `--rbs`）** | **0.48 秒** | **0.095 ms** |
| Rust `rusqlite` `prepare_cached` | 0.45 秒 | 0.089 ms |

フラットな値配列モデルにより、Spinel ネイティブの `ModelQuery`（`0.480 秒`）は DHH の Rust `rusqlite` 基調講演コード（`0.547 秒`）を 12% 上回り、生 Hash を返す `Dataset#query`（`0.477 秒`）との差は **1 クエリあたりわずか 0.4 マイクロ秒**、キャッシュ付きの `prepare_cached` Rust（`0.446 秒`）の **7% 以内（6.7 µs 差）** まで迫りました。

## 小さなサーバーに、アプリはいくつ入るのか

クエリ一つが速いのはうれしいことです。では、実際のアプリ全体ではどうなるのでしょうか。私たちのアプリは今、どれも Spin Road と Spinoff で動いています。Spinel でコンパイルし、SQLite のファイルもそれぞれ自分のものを持っています。速さは楽しいですが、お金を払っているのはメモリです。サーバーは、どれも CPU 一つ、メモリ 1 GB です。

10 月には、これが問題でした。クラブのサイトと語学学校は、普通の Ruby で動く二つの Roda アプリで、それぞれに Puma がいました。Roda は Ruby のフレームワークの中でもかなり軽いほうです。それでも、37 MB と 104 MB を使っていました。そこで、片方をもう片方に居候させました。gem を共有し、一つの Ruby プロセスに二つのアプリを入れて、約 67 MB です。うまくいきました。その代わり、Gemfile は全員で一つ、設定は混ざらないように名前に接頭辞を付け、再起動は全員一緒です。

今は、アプリ一つがファイル一つです。サーバーに Ruby も gem も要りません。同居人もいません。Rails から来ると、ファイルを一つコピーして起動するだけなんて、ずるをしている気分になります。104 MB だった語学学校は、12 MB になりました。

2026 年 12 月 26 日の静かな時間に、動かしているものを全部測りました。

| アプリ | Ruby の行数 | メモリ | スワップ |
| --- | ---: | ---: | ---: |
| リーチ麻雀 | 48,700 | 67 MB | 80 MB |
| クラブのサイト | 11,600 | 57 MB | 54 MB |
| 将棋 | 10,600 | 33 MB | 25 MB |
| アカウント | 3,000 | 27 MB | 17 MB |
| 辞書 | 4,900 | 26 MB | 57 MB |
| 囲碁（公開前） | 3,800 | 18 MB | 7 MB |
| お店 | 2,300 | 17 MB | 36 MB |
| 語学学校 | 3,300 | 12 MB | 3 MB |
| 練習日記 | 1,900 | 10 MB | 6 MB |
| **合計** | **約 87,000** | **267 MB** | **285 MB** |

行数に、テスト、コメント、空行は含みません。二つのアプリが共有するコードは両方に数え、合計では一度だけ数えています。メモリには Linux がキャッシュしているファイルも含まれます。スワップの大半は圧縮されて、やはりメモリの中にあります。

ほかに、将棋とリーチ麻雀のテスト用サーバーが動いています。合わせて十一のプロセスで 424 MB、マシンは二台です。次は、全部を一台に集めます。

静かな時間の数字は、よく見えるものです。騒がしいときの数字も二つ載せておきます。リーチ麻雀のサーバーは、一時間ごとに全員の実績を調べます。その直後は、67 MB ではなく 163 MB でした。そして、同じ大きさのサーバーで 1,000 卓が同時に打つと、こうなります。置き換える前の Nim 版と並べます。

| 1,000 卓 | Ruby（ネイティブ） | Nim |
| --- | ---: | ---: |
| CPU | 57% | 20% |
| 最大メモリ | 278 MB | 243 MB |
| 一手への応答（中央値） | 4 ms | 2 ms |
| 一手への応答（95 パーセンタイル） | 68 ms | 10 ms |

これは Nim の勝ちです。でも、うちに 1,000 卓はありませんし、私は Ruby のほうを読みたいのです。

## 美しい Ruby を手放さなくていい

DHH の指摘は核心を突いていました。あのスライドの 5 倍の差は Ruby のせいではなく、別の時代に作られた巨大な ORM の重さです。

その 5 倍を取り戻すために、生 SQL の文字列に戻ったり Rust へ乗り換えたりする必要はありません。読みやすいクエリはそのまま残し、メタプログラミングと `Arel` を外し、プリペアドステートメントを既定でキャッシュし、1 行ごとの Hash 確保をやめ、ホットパスは `.query` で SQL を事前構築すればいいのです。

今回の改善は、公開済みの `spin-off` 0.14.0 に入っています。Rails 8 から [Spin Road](/ja/spin-road/) へモデルを移す作業も、ずっとコピー＆ペーストに近づきました。

## Matz は「両方欲しい」

同じ Kaigi on Rails で、Matz は[「I Want Both」](https://www.youtube.com/watch?v=7SwNQw-rWZE)という基調講演をしました。書く人に優しい言語が欲しい。そして、速くてメモリをあまり使わないプログラムも欲しい。そのための道筋は、開発中はこれまで通りインタプリタで動かし、出荷するときに Spinel でコンパイルする、というものです。

Ruby Spins がやりたいことは、まさにこれです。そして今、もうすぐ手が届きそうだと感じています。

Spinel の開発は、見たことのない速さで進んでいます。数えてみました。クリスマスまでの 30 日間にマージされたプルリクエストは 4,714 件。最後の一週間は一日およそ 290 件で、クリスマスイブだけで 527 件です。私たちの分はずっと小さいですが、続けています。12 月 10 日から今日までに、89 件がマージされました。

私たちの gem も増えています。最初の公開は 12 月 15 日でした。今日の時点で、18 個の [spin gem](/ja/gems/) が RubyGems にあります。バックグラウンドジョブ、キャッシュ、ファイルの保存、Web プッシュ、React のページ。もう、なかなか楽しいものが作れます。

Matz さん、私たちも両方欲しいです。道の上で会いましょう。

ヒロ
