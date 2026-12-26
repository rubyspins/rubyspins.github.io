---
title: ORM のコストを払わずに、美しい SQL を書く
description: DHH は美しいクエリと、その代償を見せてくれました。私たちはクエリを残し、代償のほうをなくしました。
image: /assets/blog/beautiful-sql/og.jpg
cover: /assets/blog/beautiful-sql/new-year.webp
coverAlt: 雪の踏切のそばで、スピン・ロードのボンネットに座り、マグカップで手を温めるルビー
author: ヒロ
unlisted: true
contents: true
---

DHH は [Kaigi on Rails の基調講演](https://www.youtube.com/watch?v=ayVzHr75gls)で、このコードを映しました。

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

大好きなコードです。一年後にこのファイルを開いても、ちゃんと読めます。

ところが、次のスライドが来ます。同じクエリを、Rust は約五倍の速さで実行しました。これからはエージェントが SQL を直接書いて、こういう美しいものは減っていくのかもしれない。DHH はそう言いました。

私は、どちらかを選びたくありませんでした。

## 同じクエリ

### 手放したくない Ruby のままで。

私たちの小さなデータベース gem、[Spinoff](/ja/spinoff/) ではこう書きます。

```ruby line=3
Order
  .joins(:customer, line_items: :product)
  .where(status: "paid", placed_at: about(90).days.ago..)
  .where(customers: { country: "DK" })
  .where(products: { category: "Books" })
  .distinct
  .order(placed_at: :desc)
  .limit(10)
```

違うのは一か所だけです。`about(90).days.ago` は [spin-span](https://github.com/rubyspins/spin-span) のもので、`Integer` にモンキーパッチを当てる必要はありませんでした。

## 代償はなし

### Rust の五倍遅れではなく、すぐ隣へ。

```bars
同じクエリを 5,000 回。短いほど速い。
Rails: 1.14 秒
* Spinoff: 0.42 秒
* Spinoff（準備済み）: 0.33 秒
Rust: 0.32 秒
```

スライドと同じ書き方のままで、Rails を大きく引き離します。`.query` で一度準備しておけば、Rust と並びます。返ってくるのは、ちゃんとした `Order` オブジェクトです。

種も仕掛けもありません。Spinoff は一度組み立てた SQL を覚えていて、すぐに捨てるだけのオブジェクトを作りません。

> 遅かったのは、Ruby ではありませんでした。

## ファイル一つ

### デプロイは、それだけ。

速いクエリはうれしい。アプリが丸ごと軽ければ、もっとうれしい。

私たちは、リーチ麻雀のサーバー、将棋のサーバー、お店、辞書など、いくつかのアプリを動かしています。以前は Nim か、Ruby と Roda でした。どちらも軽いのに、それでもメモリが足りず、二つの Ruby アプリを一つのプロセスに押し込んでいました。

今は、アプリ一つがファイル一つです。サーバーに Ruby は要りません。gem も要りません。コピーすれば、動きます。

Nim で残っていた四つのサーバーの移植は、三日もかかりませんでした。

```big
104 MB → 12 MB
語学学校のアプリが使うメモリ。Roda の頃と、今。
```

Rails から来ると、ずるをしている気分になります。

## Matz は両方欲しい。私たちも。

### 人に優しく、サーバーでは速く。

同じ会場で、Matz は[「I Want Both」](https://www.youtube.com/watch?v=7SwNQw-rWZE)という基調講演をしました。

> 両方欲しい。
>
> まつもとゆきひろ（Matz）

人に優しい言語と、速くて小さなプログラム。いつも通り Ruby を書いて、出荷するときに [Spinel](https://github.com/matz/spinel) でコンパイルします。Ruby Spins がやりたいことは、まさにこれです。

もう、すぐそこまで来ています。Spinel には今、一日に 300 件近いプルリクエストがマージされていて、その中には私たちのものもあります。[spin gem](/ja/gems/) も増え続けています。

## Ruby よ、永遠に

### Matz には、生活がかかっています。

基調講演の終わりに、Matz は約束をしました。Ruby は生き延びなければならない。自分の生活がかかっているから。その生活と、私たちみんなの生活を守るためなら、何でもする、と。

私たちも力になりたいと思っています。だから、美しい Ruby を書き続けてください。両方、手に入ります。

ヒロ
