---
title: Beautiful SQL without the ORM tax
description: DHH showed ActiveRecord's nicest query next to raw SQLite and Rust, and argued we might have to give up the nice Ruby for speed. We taught Spinoff to write the exact same query — and timed it against ActiveRecord 8 and Rust.
author: Hiro
unlisted: true
---

In his Kaigi on Rails keynote, [*"Where the tracks go next"*](https://www.youtube.com/watch?v=ayVzHr75gls), DHH put this ActiveRecord query on the screen and called it peak human optimization:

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

I agree with him. That is the kind of Ruby that makes you smile when you open a file six months later.

Then came the next two slides. Running that query 5,000 times against SQLite took about **1.60 s** in ActiveRecord, **0.35 s** in raw Ruby `sqlite3`, and **0.33 s** in Rust with `rusqlite`. His conclusion was blunt: a huge part of the gap between Ruby and Rust is the price you pay for Rails — and since AI agents don't mind writing 15 lines of raw SQL over and over, maybe the future has more raw SQL and fewer abstractions.

That stuck in my head. Do we really have to choose between code we want to read and software that doesn't waste 80% of its CPU building SQL?

## Teaching Spinoff the same query

[Spinoff](/spinoff/) started as a small, Sequel-shaped database gem that runs on CRuby and compiles to a native binary with [Spinel](https://github.com/matz/spinel) — no `Arel`, no `method_missing`, no string `eval`.

Until today, writing DHH's query in Spinoff meant dropping down to a raw dataset, writing out three SQL joins with explicit foreign keys, qualifying every column by hand, and mapping `Order.load` yourself. That was not beautiful.

So we borrowed the best parts of ActiveRecord 8's query API — only the parts that stay small, plain, and Spinel-compilable:

- Association-driven `joins` and `left_joins` on `Spinoff::Model` (including nested hashes like `line_items: :product`), automatically selecting `"orders".*` and qualifying bare columns so joins never turn ambiguous.
- Direction-hash `order(placed_at: :desc)` and `distinct` on models.
- `belongs_to`, `has_many`, `has_one`, `where.not`, `where.associated`, `where.missing`, `find`, `find_by`, `sole`, `pluck`, `pick`, `ids`, `excluding`, `includes`, and `find_each`.
- `Model.from...query` (`Spinoff::ModelQuery`) with `Spinoff::ARG..` range placeholders: write the exact same query once, and run it against any connection without rebuilding the SQL.

Here is the same query in Spinoff now, composed with [`spin-span`](https://github.com/rubyspins/spin-span) (`include SpinSpan`):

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

That `about(90).days.ago` comes from [`spin-span`](https://github.com/rubyspins/spin-span) — a tiny, dependency-free gem you compose alongside Spinoff (`include SpinSpan`, or `SpinSpan[90].days.ago` with nothing included). It returns a plain `Time`, so Spinoff doesn't even depend on it, and `Integer` stays untouched. Everything else is line-for-line the same query.

And for a hot path that runs thousands of times a second, put `.from` at the top and `.query` at the bottom:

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

## Where the time was going

Before touching a line of optimization, we timed Spinoff against ActiveRecord 8.1, raw `sqlite3`, and Rust `rusqlite`. Even Spinoff had quiet waste on the hot path:

- Every `Model.load(row)` called `new` — allocating an empty `@stored`, `@changed`, `@related`, an `Errors` object, and looping through column defaults — only to throw all of it away two lines later in `adopt(row)`. Making those lazy and backing loaded models with a flat column-value `Array` paired with one shared frozen `{column => index}` map eliminated per-row `Hash` allocations entirely (50,000 fewer hashes per 5,000 runs).
- Every query re-fetched `column_name(i)` from SQLite and reset the prepared statement twice (on acquire *and* on release). Caching column names per prepared statement and resetting once on release cut the FFI work in half.
- Dynamic `Model.joins(...)` was re-resolving target model classes and re-quoting join clauses on every call, and `Dataset#copy` packed 16 keyword arguments on every chain step. Caching association join plans and qualified columns and constructing hot `Dataset` steps directly cut dynamic chaining overhead by more than 4×.
- `fetch_all_values_into` hydrates models directly inside the `step` loop instead of building an intermediate array of row hashes and mapping it a second time.

## The numbers

We seeded a SQLite database (`shop.sqlite3`: 500 customers, 200 products, 2,500 orders, ~6,250 line items, standard indexes, WAL mode) and timed 5,000 runs with process CPU time (`CLOCK_PROCESS_CPUTIME_ID`, median of three rounds after warmup), checking that every runner returned the exact same 10 order IDs.

On Apple Silicon (Ruby 4.0.10, `sqlite3` gem with SQLite 3.55.0; Rust `rusqlite` with bundled SQLite 3.46.0):

| Implementation | SQLite | 5,000 runs | Per query |
| --- | --- | ---: | ---: |
| ActiveRecord 8.1.4 (CRuby) | 3.55.0 | 2.49 s | 0.498 ms |
| ActiveRecord 8.1.4 (YJIT) | 3.55.0 | 1.14 s | 0.228 ms |
| Spinoff dynamic `Model` (CRuby, no YJIT) | 3.55.0 | 0.57 s | 0.114 ms |
| Raw Ruby `sqlite3` `db.execute` (YJIT) | 3.55.0 | 0.48 s | 0.096 ms |
| Spinoff `ModelQuery` (CRuby, no YJIT) | 3.55.0 | 0.43 s | 0.087 ms |
| **Spinoff dynamic `Model` (YJIT)** | **3.55.0** | **0.42 s** | **0.085 ms** |
| Rust `rusqlite` `prepare` (keynote slide) | 3.46.0 | 0.37 s | 0.074 ms |
| **Spinoff `ModelQuery` (YJIT)** | **3.55.0** | **0.33 s** | **0.066 ms** |
| Rust `rusqlite` `prepare_cached` | 3.46.0 | 0.32 s | 0.064 ms |
| Raw Ruby `sqlite3` prepared (YJIT) | 3.55.0 | 0.31 s | 0.063 ms |

Read two lines of that table again:

1. **Spinoff's dynamic `Model` chain with YJIT (`0.42 s`) is 2.7× faster than ActiveRecord with YJIT (`1.14 s`) — and faster than DHH's raw `sqlite3 db.execute` (`0.48 s`)**, because Spinoff caches prepared statements automatically behind the DSL.
2. **Spinoff's `ModelQuery` with YJIT (`0.33 s`, `0.066 ms/query`) sits within 3% (2.1 µs/query) of tuned `prepare_cached` Rust (`0.32 s`, `0.064 ms/query`)**, while hydrating real Ruby `Order` model objects.

### Same system `libsqlite3`, head-to-head with Spinel native

SQLite versions matter, so we also compared Rust `rusqlite` and Spinoff's Spinel native binary (`--rbs`) linking the **exact same macOS system `libsqlite3.dylib` (3.43.2)**:

| Same system `libsqlite3` (3.43.2) | 5,000 runs | Per query |
| --- | ---: | ---: |
| Spinoff dynamic `Model` (Spinel native `--rbs`) | 0.59 s | 0.119 ms |
| Rust `rusqlite` `prepare` (keynote slide) | 0.55 s | 0.109 ms |
| **Spinoff `ModelQuery` (Spinel native `--rbs`)** | **0.48 s** | **0.096 ms** |
| **Spinoff `Dataset#query` (Spinel native `--rbs`)** | **0.48 s** | **0.095 ms** |
| Rust `rusqlite` `prepare_cached` | 0.45 s | 0.089 ms |

With flat value-array models, Spinel native `ModelQuery` (`0.480 s`) beats DHH's Rust `rusqlite` keynote code (`0.547 s`) by 12%, adds just **0.4 microseconds per query** of model hydration over raw Hash rows (`0.477 s`), and lands within **7% (6.7 µs/query)** of tuned `prepare_cached` Rust (`0.446 s`).

## How many apps fit on a small server?

One fast query is nice, but what does it add up to in real apps? Ours all run on Spin Road and Spinoff now, compiled with Spinel, each with its own SQLite file. Speed is fun, but memory is what I pay for: our servers have one processor and 1 GB each.

In October that was a problem. The club's site and the language school were two Roda apps on normal Ruby, each with its own Puma. Roda is about as light as Ruby frameworks get, and still they took 37 and 104 MB. So we made one app a guest of the other: shared gems, one Ruby process, two apps inside, about 67 MB. It worked. It also meant one Gemfile for everybody, a prefix on every setting so they wouldn't mix, and one restart for all.

Now each app is one file. No Ruby on the server, no gems, no roommates. If you come from Rails, copying a single file to a server and starting it feels like cheating. The language school that took 104 MB takes 12.

Here is everything we run, at a quiet moment on 26 December 2026:

| App | Lines of Ruby | In memory | In swap |
| --- | ---: | ---: | ---: |
| Riichi mahjong | 48,700 | 67 MB | 80 MB |
| Club site | 11,600 | 57 MB | 54 MB |
| Shogi | 10,600 | 33 MB | 25 MB |
| Account | 3,000 | 27 MB | 17 MB |
| Dictionary | 4,900 | 26 MB | 57 MB |
| Go, not open yet | 3,800 | 18 MB | 7 MB |
| Shop | 2,300 | 17 MB | 36 MB |
| Language school | 3,300 | 12 MB | 3 MB |
| Practice diary | 1,900 | 10 MB | 6 MB |
| **Together** | **about 87,000** | **267 MB** | **285 MB** |

Lines are without tests, comments and blank lines. Code that two apps share counts for both, but only once in the total. Memory includes files that Linux keeps cached, and most of the swap is compressed and stays in memory too.

Two more servers are test copies of shogi and riichi mahjong. With them it is eleven processes and 424 MB, on two machines. The next step is to move them all to one.

Quiet moments flatter, so here are two loud ones. Every hour the riichi mahjong server goes through everybody's achievements, and right after that it took 163 MB instead of 67. And this is what 1,000 riichi mahjong tables at once do to a server of that size, next to the Nim version it replaced:

| 1,000 tables | Ruby, native | Nim |
| --- | ---: | ---: |
| Processor | 57% | 20% |
| Highest memory | 278 MB | 243 MB |
| Answer to a move, median | 4 ms | 2 ms |
| Answer to a move, 95th percentile | 68 ms | 10 ms |

Nim wins that one. We don't have 1,000 tables, though, and I'd rather read the Ruby.

## You don't have to give up the nice Ruby

DHH was right about one big thing: the 5× gap on his slide wasn't Ruby. It was the weight of an ORM built for a different era of Ruby.

You don't need to drop into raw SQL strings or move to Rust to get that 5× back. Keep the readable query, drop the metaprogramming and `Arel` machinery, cache prepared statements by default, avoid allocating a Hash per row, and let the hot paths precompile their SQL with `.query`.

All of this is out in `spin-off` 0.14.0 — and it makes moving models from Rails 8 to [Spin Road](/spin-road/) a lot closer to copy-and-paste.

## Matz wants both

At the same Kaigi on Rails, Matz gave a keynote called [*"I Want Both"*](https://www.youtube.com/watch?v=7SwNQw-rWZE). He wants a language that is kind to the person writing it, and a program that runs fast and needs little memory. His plan: develop on the interpreter as always, and compile with Spinel when you ship.

That is the whole idea behind Ruby Spins, and it feels very close now.

Spinel moves at a speed I have never seen. I counted: 4,714 pull requests were merged in the 30 days up to Christmas, about 290 a day in the last week, and 527 on Christmas Eve alone. We do a much smaller part, but a regular one: 89 of our pull requests have been merged there since 10 December.

Our own list grows too. The first gems came out on 15 December, and today there are 18 [spin gems](/gems/) on RubyGems. Background jobs, caching, file storage, web push, React pages: you can already build something nice with them.

So, Matz, we want both too. See you on the road.

Hiro
