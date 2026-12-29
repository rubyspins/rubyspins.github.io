---
title: ORM のコストを払わずに、美しい SQL を書く
description: DHH は美しいクエリと、その代償を見せてくれました。私たちはクエリを残し、代償のほうをなくしました。
image: /assets/blog/beautiful-sql/og.jpg
cover: /assets/blog/beautiful-sql/new-year.webp
coverAlt: 雪の踏切のそばで、スピン・ロードのボンネットに座り、マグカップで手を温めるルビー
author: ヒロ
contents: true
---

クリスマスイブの夜、[Spin Road](/ja/spin-road/) の[最初の公開アナウンス](/ja/blog/off-the-rails/)に向けた開発詰めの長い一週間を終え、少し一息つきたくなりました。YouTube のおすすめに出てきた動画を何気なく開いて、Kaigi on Rails の [DHH](https://www.youtube.com/watch?v=ayVzHr75gls) と [Matz](https://www.youtube.com/watch?v=7SwNQw-rWZE) の基調講演を立て続けに見ました。

どちらの話も、自分の取り組みと重なるところばかりでした。DHH は講演の中で、このコードを映しました。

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

大好きなコードです。Ruby の DSL と構文の柔軟さが生み出す美しさがあります。一年後にこのファイルを開いても、ちゃんと読めます。

ところが、次のスライドが来ます。同じクエリを、Rust は約五倍の速さで実行しました。これからはエージェントが SQL を直接書いて、こういう美しいものは減っていくのかもしれない。DHH はそう言いました。

私は、どちらかを選びたくありませんでした。Ruby の動的な内部処理や重い ORM を持ち込まなくても、この美しい書き味自体は残せます。表面は美しい Ruby のまま、裏側は [Spinel](https://github.com/matz/spinel) による高速な C のバックエンドにして、その間にあるものをできるだけ削ぎ落とすのです。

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

違うのは一か所だけです。`about(90).days.ago` は [spin-span](https://github.com/rubyspins/spin-span) のもので、`Integer` にモンキーパッチを当てる必要はありませんでした。最後に `.all` を付ければ、実行されます。

## 代償はなし

### Rust の五倍遅れではなく、すぐ近くへ。

```bars
同じクエリを 5,000 回。短いほど速い。
Rails: 0.59 秒
* Spinoff: 0.23 秒
* Spinoff（準備済み）: 0.19 秒
Rust: 0.19 秒
Rust（準備済み）: 0.13 秒
```

どれも Apple M1 Max で、同じ SQLite 3.55.0 を使っています。Ruby は ZJIT を有効にした普通の Ruby 4.1 で、コンパイルはしていません。[ベンチマークはこちら](https://github.com/rubyspins/benchmarks/tree/main/keynote-query)。

五倍というのは、DHH のスライドの数字です。私たちのデータでは、Rails は Rust の三倍から四倍半の時間がかかりました。Spinoff なら、スライドと同じ書き方のままで、Rails の四割以下の時間で済みます。`.query` で一度準備しておけば、Rust と並びます。ただし、Rust もクエリを準備しておくと、まだ Rust のほうが速いです。返ってくるのは、ちゃんとした `Order` オブジェクトです。

SQLite が探す量が増えるほど、差は縮まります。

クリスマスに Ruby 4.1 が出たので、12 月 29 日にすべて計測し直しました。いちばん速くなったのは Rails です。

```bars
Rails で同じクエリを 5,000 回。
Ruby 4.0、YJIT: 0.74 秒
Ruby 4.1、YJIT: 0.63 秒
* Ruby 4.1、ZJIT: 0.59 秒
```

コードを一行も変えずに、時間が二割減りました。Spinoff は 0.25 秒から 0.23 秒で、ほとんど変わりません。速くできる Ruby の処理が、もうあまり残っていなかったからです。

種も仕掛けもありません。Spinoff は一度組み立てた SQL を覚えていて、すぐに捨てるだけのオブジェクトを作りません。

> ここで遅かったのは、Ruby ではありませんでした。

## ファイル一つ

### デプロイは、それだけ。

速いクエリはうれしい。アプリが丸ごと軽ければ、もっとうれしい。

私たちは、リーチ麻雀のサーバー、将棋のサーバー、お店、辞書など、いくつかのアプリを動かしています。以前は Nim か、Ruby と Roda でした。どちらも軽いのに、それでもメモリが足りず、二つの Ruby アプリを一つのプロセスに押し込んでいました。

今は、アプリ一つがファイル一つです。サーバーに Ruby は要りません。gem も要りません。コピーすれば、動きます。

Nim で残っていた四つのサーバーの移植は、三日もかかりませんでした。少ない資源でよく働くのは、今でも Nim のほうです。麻雀卓を 1,000 卓開くと、プロセッサの使用率は Ruby が 57%、Nim が 20%。一手への応答は、中央値で 4 ms と 2 ms でした。それでも私たちは、読みたいと思えるコードを選びました。

```big
104 MB → 12 MB
語学学校のアプリが、静かな時間に使うメモリ。前は普通の Ruby と Puma、今はネイティブバイナリ。ほかに 3 MB がスワップにあります。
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

私たちも力になりたいと思っています。この記事のクエリを試すなら、こちらから。

```sh
gem install spin-off spin-span
```

始め方は [Spinoff のガイド](/ja/spinoff/start/)に、ActiveRecord と同じところ、違うところは [Coming from ActiveRecord](https://github.com/rubyspins/spinoff/blob/main/docs/coming-from-activerecord.md)（英語）にあります。

だから、美しい Ruby を書き続けてください。両方、手に入ります。

ヒロ
