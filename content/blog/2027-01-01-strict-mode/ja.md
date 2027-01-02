---
title: コメント一行の約束
description: コンパイルした Ruby は、黙って遅くなることがあります。それを教えてくれるのが strict モードです。必要なのはコメント一行で、ファイルは普通の Ruby のままです。
image: /assets/blog/strict-mode/og.jpg
cover: /assets/blog/strict-mode/parcels.webp
coverAlt: 朝日の差す雪の駅の木製ホームで、茶筒の入った段ボール箱に赤い紐で無地の荷札を結ぶルビー
author: ヒロ
contents: true
unlisted: true
---

[前回の記事](/ja/blog/beautiful-sql-without-the-tax/)で、「両方、手に入ります」と書きました。人に優しい Ruby と、速くて小さなプログラムの両方です。でも、小さな字で書くべき注意書きを省いていました。

[Spinel](https://github.com/matz/spinel) は Ruby を C に変換します。値が `Integer` だとわかっていれば、そのまま C になります。わからなければ、値を箱に入れて、メソッドを実行時に探します。普通の Ruby がしていることと、だいたい同じです。

どちらもコンパイルできます。どちらも正しい答えを返します。そして、どちらになったのかは、誰も教えてくれません。

私が Ruby を好きなのは、おおらかだからです。ただ、大目に見てもらったときは、そうと知りたいのです。そこで strict モードを作りました。コメント一行です。

```ruby
# strict: true
```

## 静かな代償

### 呼び出し元が一つあれば十分です。

とても小さなお茶屋さんです。

```ruby
class TeaShop
  def total(price, count) = price * count
end

shop = TeaShop.new
puts shop.total(120, 3)
puts shop.total(1.5, 2)
```

`360` と `3.0` が表示されます。どこも間違っていません。

でも、最後の行を見てください。片方はセントで、もう片方はユーロで数えています。これで `price` は `Integer` かもしれないし、`Float` かもしれません。コンパイラーは、両方の呼び出しのために値を箱に入れることになります。最初の呼び出し元は何も悪くないのに、一緒に代償を払います。実際のプログラムでは、もう片方は別のファイルにあり、別の人が書いています。最近なら、別のエージェントかもしれません。

クラスを別のファイルに移し、先頭にコメントを付けて、`spin-strict` で調べてみます。出力は少し短くしました。

```text
lib/tea_shop.rb:4: error [strict/widened-parameter]

  def total(price, count) = price * count
            ^^^^^

  parameter `price` of `TeaShop#total` takes any type

  test/shop.rb:5  passed Float , where the slot was Integer
  test/shop.rb:4  and Integer

  Different types meet here. Convert before the call, give each
  type its own method, or declare the type in sig/.
```

「ここが遅い」だけではありません。どの行のせいなのかまで教えてくれます。

直し方に、賢い工夫は要りません。どこでもセントで数えて、メソッドが何を受け取るのかを書いておきます。

```ruby
# sig/tea_shop.rbs
class TeaShop
  def total: (Integer price, Integer count) -> Integer
end
```

```text
spin-strict: 0 errors in 1 strict files
```

誰かがまた `1.5` を渡すと、チェックは失敗し、その行を示します。ちなみに、金額を浮動小数点数で持つのは、コンパイラーがなくても良い考えではありませんでした。

## 新しい言語ではなく、約束です

### Ruby は気づきもしません。

strict なファイルがする約束は、一つだけです。**動的な実行に頼る場所は、意図したものか、避けられないものか、報告されるもののどれかである。**

それだけです。普通の Ruby にとっては、ただのコメントです。型は `sig/` に、Ruby 公式の [RBS](https://github.com/ruby/rbs) 形式で書きます。`lib/` のコードは、きれいなままです。

「動的な場所が一つもない」という約束ではありません。動的なのが正しいこともあります。たとえば `message` は、どのエラークラスでも上書きできます。型を書いても、それは変わりません。だから、理由を添えてそう書きます。

```ruby
# strict: allow an error of any class may override message
def reason(error) = error.message.strip
```

理由がなければ、認められません。これは [spin-mail](https://github.com/rubyspins/spin-mail) のコードで、「どのクラスのエラーでも message を上書きできるから」と書いてあります。私はこういう一行を読むのが好きです。プログラムが、片づいていない外の世界と出会う場所のメモだからです。

> 好きなだけ動的でいい。ただ、そう書いておくこと。

## 私たちの gem で見つかったこと

### 一つのプログラムだけに聞かないこと。

今、23 の [spin gem](/ja/gems/) がこのチェックを使っています。小さな gem は簡単でした。[spin-dle](https://github.com/rubyspins/spin-dle) では、11 ファイルのうち 10 が strict です。テスト用に偽の HTTP 応答を返す [spin-trap](https://github.com/rubyspins/spin-trap) では、「理由付きの許可」が 62 か所必要でした。知らないままでいるより、数字が見えるほうがいいと思っています。

いちばん勉強になったのは、Redis を使うジョブキュー、[spin-kick](https://github.com/rubyspins/spin-kick) です。

```big
0 → 60
同じ gem で strict モードが見つけたエラーの数。ユニットテストだけのときと、ワーカープールを動かすプログラムを加えたとき。
```

その間に、誰かが何かを壊したわけではありません。コンパイラーが追いかけるのは、誰かが呼んでいるコードだけです。残りについては、何も言いません。だから、そのコードを使うプログラムは全部指定してください。沈黙は、合格点ではありません。

## 月曜日までに完璧でなくていい

### 減ることしかできないリストから。

全部に一度に有効にしたら、その日の夜にはもう無効にしているでしょう。そのために、todo ファイルがあります。

```sh
bundle exec spin-strict --suggest test/sample_test.rb  # 今すぐ strict にできるファイル
bundle exec spin-strict --todo test/sample_test.rb     # 残りは、ひとまず受け入れる
```

その後は、このリストに何も足せません。一つずつ、ファイルを strict にしていきます。そして、黙って strict をやめることもできません。それにも理由が要ります。

エージェントと働くときにも役立ちます。エージェントはたくさんの Ruby を書きます。どれも良さそうに見えますが、私は全部の行を読めません。「速いままにしてね」は、ただのお願いです。チェックの失敗なら、エージェントにも伝わります。

私たち自身の宿題も残っています。strict モードを使っているのは、まだ gem だけです。アプリには、strict なファイルが一つもありません。1,000 行ほどの小さなアプリで試したら、246 か所を指摘されました。そのほとんどは、データベースの行か `params` から始まっています。中身が何なのか、まだ誰も書いていない場所です。次の仕事は、ここです。

## もう一つのコメント

### こちらは、なくしました。

わかっています。gem からマジックコメントを一つ消している最中なのに、今度は新しいコメントを勧めているのですから。

消しているのは `# frozen_string_literal: true` です。Spinel は、どのファイルの文字列リテラルも、いつも凍結します。同じことを各ファイルに書いても、意味はありません。どこかで書き忘れるまでは。書き忘れると、同じコードが、バイナリではエラーになり、Ruby ではならないのです。だから、プログラム全体に対して、Ruby に一度だけ伝えます。

```sh
RUBYOPT=--enable-frozen-string-literal ruby app.rb
```

これは gem にも効くので、自分のリテラルを書き換える gem はエラーになります。手元のパソコンで気づけるほうが、ずっといいはずです。

私は、二つをこう区別しています。プログラム全体で成り立つことなら、設定。ファイルごとに一つずつ進めることなら、コメントです。

## どこかで見たような

### はい。そして、どちらも良いものです。

[TypeScript](https://www.typescriptlang.org/tsconfig/strict) には `strict` があります。いくつかのチェックをまとめたもので、バージョン 6 からは最初から有効です。[Sorbet](https://sorbet.org/docs/static) は、私たちと同じようにファイルごとのコメントを使います。`# typed: strict` はすべてのメソッドにシグネチャを求め、[`strong`](https://sorbet.org/docs/strong) では型のない値をまったく使えません。

どちらも「型のつじつまは合っているか」と聞きます。私たちがコンパイラーに聞くのは、別のことです。「このファイルを、実際にはどうコンパイルしたの？」型エラーが一つもないプログラムでも、値が箱に入ることはあります。逆に、理由さえ書いてあれば、strict なファイルに動的なメソッドがあってもかまいません。

## それで、速くなるのか

### それだけでは、なりません。

ここで大きなグラフを見せられたらよかったのですが、いちばん良いものでこれです。

```bars
ほかに何もしないループの中の、一つのメソッド。短いほど速い。
Integer と Float で共用: 1.55 秒
* 型ごとに一つずつ: 0.72 秒
```

良い数字です。でも、皆さんのアプリはこうではありません。麻雀サーバーのいちばん忙しいコードで、動的な場所を直したところ、減った命令数は 0.4〜0.5% でした。本当に重いメソッドには、もう型が付いていたので、最初から問題がなかったのです。

strict モードは、遅いコードを速くはしません。人とエージェントが毎日書き換えても、速いコードを速いまま保ちます。速くしたいときは、プロファイラーを使ってください。

## 試してみる

strict モードは [spin-lint](https://github.com/rubyspins/spin-lint#strict-mode) に入っています。[Spinel](https://github.com/matz/spinel) を `PATH` に入れておいてください。

```ruby
# Gemfile
group :lint do
  gem "spin-lint", "~> 0.3", require: false
end
```

いちばん小さなファイルを選んで、先頭にコメントを付けてみてください。コンパイラーが遠慮して言わなかったことが、わかります。

まだ若い仕組みなので、ルールは変わるかもしれません。問題ないはずのコードが拒否されたら、[教えてください](https://github.com/rubyspins/spin-lint/issues)。日本語でも大丈夫です。私たちの最初の拒否にも、間違いが一つありました。そのとき直したのは、コードではなくチェッカーのほうです。

Ruby は、おおらかなままでいい。これからは、その値段も教えてくれます。

ヒロ
