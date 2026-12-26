---
title: Beautiful SQL without the ORM tax
description: DHH showed a beautiful query, and what it costs. We kept the query and dropped the cost.
image: /assets/blog/beautiful-sql/og.jpg
cover: /assets/blog/beautiful-sql/new-year.webp
coverAlt: Ruby warms her hands on a mug, on the hood of Spin Road, by a snowy railway crossing
author: Hiro
unlisted: true
contents: true
---

In his [Kaigi on Rails keynote](https://www.youtube.com/watch?v=ayVzHr75gls), DHH put this on the screen:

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

I love it. You open this file a year later, and you still understand it.

Then came the next slide. Rust ran the same query about five times faster. Maybe, he said, agents will write our SQL by hand, and we will need fewer beautiful things like this one.

I didn't want to choose.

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

One word is new. `about(90).days.ago` comes from [spin-span](https://github.com/rubyspins/spin-span), and we didn't have to monkey-patch `Integer` for it.

## Without the tax

### Next to Rust, not five times behind.

```bars
The same query, 5,000 times. Shorter is better.
Rails: 1.14 s
* Spinoff: 0.42 s
* Spinoff, prepared: 0.33 s
Rust: 0.32 s
```

Written just like on the slide, it leaves Rails far behind. Prepare it once with `.query`, and it runs next to Rust. And you still get real `Order` objects back.

There is no trick. Spinoff remembers the SQL it has already built, and doesn't make objects only to throw them away.

> Ruby was never the slow part.

## One file

### That is the whole deployment.

A fast query is nice. A whole app is better.

We run a riichi mahjong server, a shogi server, a shop, a dictionary and a few more. They used to be Nim, or Ruby with Roda. Both are light, and still memory was so short that we squeezed two Ruby apps into one process.

Today each app is one file. No Ruby on the server. No gems. You copy it, and it runs.

Porting the last four servers from Nim took us less than three days.

```big
104 MB → 12 MB
The memory our language school takes, before on Roda and now.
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

We'd like to help. So keep writing beautiful Ruby. You can have both.

Hiro
