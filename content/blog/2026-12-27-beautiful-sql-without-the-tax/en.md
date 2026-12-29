---
title: Beautiful SQL without the ORM tax
description: DHH showed a beautiful query, and what it costs. We kept the query and dropped the cost.
image: /assets/blog/beautiful-sql/og.jpg
cover: /assets/blog/beautiful-sql/new-year.webp
coverAlt: Ruby warms her hands on a mug, on the hood of Spin Road, by a snowy railway crossing
author: Hiro
contents: true
---

On Christmas Eve, after a tough development week getting [Spin Road](/spin-road/) ready for its [first public announcement](/blog/off-the-rails/), I just wanted to unwind. A YouTube recommendation caught my eye, so I clicked and ended up watching both [DHH's](https://www.youtube.com/watch?v=ayVzHr75gls) and [Matz's](https://www.youtube.com/watch?v=7SwNQw-rWZE) Kaigi on Rails keynotes.

Both talks hit close to home. In his keynote, DHH put this on the screen:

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

I love it. That is the power of Ruby's DSL and syntax flexibility: you open this file a year later, and you still understand it.

Then came the next slide. Rust ran the same query about five times faster. Maybe, he said, agents will write our SQL by hand, and we will need fewer beautiful things like this one.

I didn't want to choose. You can keep that beautiful Ruby surface without dragging in dynamic Ruby internals or a heavy ORM: clean Ruby up front, a fast C backend with [Spinel](https://github.com/matz/spinel) underneath, and as little as possible in between.

## The same query

### In Ruby you would want to keep.

This is [Spinoff](/spinoff/), our small database gem:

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

One word is new. `about(90).days.ago` comes from [spin-span](https://github.com/rubyspins/spin-span), and we didn't have to monkey-patch `Integer` for it. Add `.all` at the end, and it runs.

## Without the tax

### Close to Rust, not five times behind.

```bars
The same query, 5,000 times. Shorter is better.
Rails: 0.59 s
* Spinoff: 0.23 s
* Spinoff, prepared: 0.19 s
Rust: 0.19 s
Rust, prepared: 0.13 s
```

This is normal Ruby 4.1 with ZJIT, nothing compiled, and the same SQLite 3.55.0 for everybody, on an Apple M1 Max. [Run it yourself](https://github.com/rubyspins/benchmarks/tree/main/keynote-query).

The five times is from DHH's slide. On our data, Rails was three to four and a half times behind Rust. Spinoff, written just like on the slide, takes less than 40% of Rails' time. Prepare it once with `.query`, and it keeps up with Rust, until Rust prepares its query too. And you still get real `Order` objects back.

The harder SQLite has to search, the closer they all get.

Ruby 4.1 came out on Christmas Day, so on 29 December I measured everything again. It helps Rails most:

```bars
The same query in Rails, 5,000 times.
Ruby 4.0, YJIT: 0.74 s
Ruby 4.1, YJIT: 0.63 s
* Ruby 4.1, ZJIT: 0.59 s
```

A fifth less time, and nobody had to change a line. Spinoff hardly moved, from 0.25 to 0.23 s: there was less Ruby left to speed up.

There is no trick. Spinoff remembers the SQL it has already built, and doesn't make objects only to throw them away.

> Here, Ruby wasn't the slow part.

## One file

### That is the whole deployment.

A fast query is nice. A whole app is better.

We run a riichi mahjong server, a shogi server, a shop, a dictionary and a few more. They used to be Nim, or Ruby with Roda. Both are light, and still memory was so short that we squeezed two Ruby apps into one process.

Today each app is one file. No Ruby on the server. No gems. You copy it, and it runs.

Porting the last four servers from Nim took us less than three days. Nim still does more with less: with 1,000 mahjong tables open, Ruby used 57% of the processor and Nim 20%, and a typical move was answered in 4 ms and 2 ms. We chose the code we want to read.

```big
104 MB → 12 MB
The memory our language school takes at a quiet moment: before, on normal Ruby with Puma, and now, as a native binary. Another 3 MB is in swap.
```

If you come from Rails, that feels like cheating.

## Matz wants both, and so do we

### Kind to people. Fast on the server.

At the same conference, Matz called his keynote [*"I Want Both"*](https://www.youtube.com/watch?v=7SwNQw-rWZE).

> 両方欲しい — I want both.
>
> Yukihiro "Matz" Matsumoto

A language that is kind to people, and programs that are fast and small. Write Ruby as always, and compile it with [Spinel](https://github.com/matz/spinel) when you ship. That is the whole idea behind Ruby Spins.

We are really close. Spinel now merges almost 300 pull requests a day, and some of them are ours. Our own list of [spin gems](/gems/) keeps growing.

## Long live Ruby

### Matz has his reasons.

Matz ended that keynote with a promise. Ruby has to live on, he said, because his living depends on it. He will do whatever it takes to protect it, and ours too.

We'd like to help. If you want to try the query from this post:

```sh
gem install spin-off spin-span
```

The [Spinoff guide](/spinoff/start/) gets you going, and [Coming from ActiveRecord](https://github.com/rubyspins/spinoff/blob/main/docs/coming-from-activerecord.md) shows what is the same and what isn't.

So keep writing beautiful Ruby. You can have both.

Hiro
