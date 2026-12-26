---
title: Off the Rails, onto the Road
description: What a year with AI agents did to me, why I still want to read my code, and a box of new Ruby toys that compile to native binaries.
image: /assets/blog/off-the-rails/og.jpg
cover: /assets/blog/off-the-rails/crossing.webp
coverAlt: Ruby walks towards an old railway crossing at sunset
unlisted: true
author: Hiro
video: https://youtu.be/dU9HqV19LUY
---

Hello [MINASWAN](https://en.wiktionary.org/wiki/MINASWAN)!

This was a fascinating year. Things one person could never finish, for lack of time or energy, are now a prompt away. You talk to a computer, as in the science fiction films, and it understands you. That is exciting, and a little terrifying.

If somebody had told me that a computer would write, debug and fix programs, and tune the system it runs on, for the price of a monthly subscription, I'd have said: stop dreaming. And here we are.

I consciously sold my programmer's soul to the machine, and now I can't stop building. Every day a new project, every day a big feature. Servers, design, mobile, networks, open source: everything I was afraid to touch is suddenly possible. My own skills are getting rusty, and I'm not sure what to call this job any more. I started as a computer scientist and I'm ending up a computer magician. I like it.

All of that in one year. So what does it have to do with Ruby?

## Ruby was my first prompt

Before AI, Ruby was the easiest way to explain an idea to a computer. It is natural, flexible and forgiving, with the best parts of Lisp, Smalltalk and Perl, and majestic on its own.

It had a price: we saved the programmer's time and spent the computer's. That was a good trade. With Rails it was programming heaven. A few magic commands and you had a working product. We were vibe coding with Rails before vibe coding had a name.

I wouldn't be here without Rails. DHH's keynotes always inspired me, and without his work Ruby might have stayed a nice language that nobody uses. So [this year's keynote](https://www.youtube.com/watch?v=vDjW_dRyKXY) hurt a little. HEY's new backend is being written in Rust, by agents, as a black box he doesn't need to read.

I understand the logic. Rails was designed for the programmer's convenience, and agents don't need convenience. They write Ruby, Python, Java, C or Rust with the same calm. And once they do the heavy lifting, we have no excuse left for slow and wasteful software.

But I don't want a black box. I want code that is like a good book: I may not read it every day, but when I open it, I enjoy it. And sorry, I don't want to be a Rust or C++ programmer. They are powerful languages. I just don't like semicolons ^^

Why can't we have both: efficient software, in an elegant language?

## A detour through Nim

So I went looking, and found [Nim](https://nim-lang.org). It feels like Python on steroids and it's fast, because it compiles to C. It has its own character, and hardly anybody talks about it. Take some time to explore it, you won't regret it. Without Nim there would be no Spin Road.

I had reached my goal. I felt related to Nim, but not at home. And one question stayed with me: if you can compile a high-level language to C, why not Ruby?

It turns out you can. Matz was already working on it. [Spinel](https://github.com/matz/spinel) compiles Ruby to C, and then to one small native binary. You give up some of Ruby's most dynamic parts and get speed in return. I can live with that, because the same code still runs on normal Ruby.

I started with small command-line tools for myself. Spinel is young, but it can already do **a lot**. Then I got brave and tried to port a small web app.

## Off the rails

Spinel can't compile Rails. Rails is a living organism: you can't divide it, and it absorbs everything it touches. So the first thing we did, me and my agents, was to go off the rails.

And when you go off the rails, you end up on the road 🏎️

![A red toy car unfolds into Spin Road, a giant robot](/assets/blog/off-the-rails/spin-road.webp)

[**Spin Road**](/spin-road/) is a small web framework. It learned from Rails, Roda and Sinatra, and tries to keep its own identity:

```ruby
require "road"

class App < Road
  get "/hello/:name" do |name|
    text "Hello, #{name}!"
  end
end
```

I used Sequel for databases, so there had to be something similar but different: a [**Spinoff**](/spinoff/). Around them grew [a collection of **spins**](/gems/): small gems for jobs, files, caching and more. Each does one thing, runs on normal Ruby and compiles with Spinel. Not an organism. Lego bricks. Take the ones you need and leave the rest.

On 30 November, Road was a prototype of 424 lines. Twenty-four days later it was a working framework, with the magical version number 0.12.3.

I like toys. Some people say Ruby is a toy language. Good.

## What porting real apps taught us

Toys are only fun if they survive being played with. So we ported [Campfire](https://github.com/rubyspins/spin-campfire), the chat app by 37signals, and five small production apps. The largest had bookings, card payments, a Telegram bot and 41 models, on Roda, Sequel and Puma. Agents did most of that port, in about a day.

**The Ruby was the easy part.** Prices, ratings and calendars moved almost without edits. Routes became flatter:

```ruby
# Roda
r.on "shop" do
  r.get("items") { Shop.items }
  r.on "orders" do
    r.get(String) { |token| Shop.order(token) }
  end
end

# Road
get("/shop/items") { Shop.items }
get("/shop/orders/:token") { |token| Shop.order(token) }
```

I expected to miss the tree. I didn't: now I can search for a URL and land on its code.

**Then the quiet surprises.** Three that may save you an evening:

- **Zero is true.** Sequel turns a boolean column into `true` or `false`. Spinoff gives you SQLite's `1` or `0`, and in Ruby `0` is truthy. Nothing raises. Your `if` is just wrong.
- **Integers have 64 bits** in a binary. We made short links from a SHA-256 read as one huge number. Ruby doesn't mind, the binary raises `RangeError`.
- **Every spec passed. Then we switched the network off.** A retry loop used `Kernel.method(:sleep)`. The compiled app accepted it, and the first dropped connection raised `NoMethodError` instead of trying again. The specs had replaced `sleep` with a fake, so they never saw it. If you copy one idea from this post: run your binary on a copy of real data, with the network off.

**The compiler is young, and a 16,000-line app finds its edges.** We had a method called `allocate`, which shares out minutes. The compiler took it for Ruby's own `Class#allocate`, and the error pointed at the JSON library. We made about ten fixes along the way, and at least five are already merged into Spinel.

Two things kept it sane. Spinel usually refuses what it can't do instead of guessing. And there is always a reference answer: run the same file with `ruby` and compare. We compared 1,037 responses that way before switching.

The container image of that app went from 976 MB to 156 MB.

What still hurts: a native build of that app takes six and a half minutes on my Mac, which feels long after Ruby's instant feedback. So develop on normal Ruby and compile at the end. And if you depend on gems with C extensions, it's too early for you.

## Back from Nim

Remember the detour? My shogi server was written in Nim. On Christmas Eve, its Ruby port took over in production.

**The old server was the judge.** We sent both servers the same requests and compared 4,153 answers. The only difference was one mistyped address.

**The judge was wrong too.** Our Nim code cut long names by bytes, so a Cyrillic name could end in half a letter. When two programs disagree, sometimes it's the old one that has the bug.

**Is it slower than Nim?** Not here. With 400 players, half of the moves were answered within 1.7 ms, against 2.4 ms in Nim. Don't read that as "Ruby beats Nim": we wrote the program again, and it takes twice the memory, 77 MB against 36. A fairer test is a round of mahjong between four computer players: 39.6 ms in Nim, 40.0 ms in compiled Ruby, 917 ms in normal Ruby. These servers are private, so for once you have to take my word for it.

The rules of shogi are now a gem of their own, [spin-shogi](https://github.com/rubyspins/spin-shogi). I feel at home again.

## So, is Ruby fast now?

We ran our Campfire beside nine other versions, with Basecamp's own test harness. These are room pages per second that nobody had asked for before, so no app could hand out a finished copy:

| App | Pages per second |
| --- | ---: |
| Spin Road, native | 9,954 |
| Spin Road, normal Ruby | 9,412 |
| Rust | 9,243 |
| Sinatra | 4,871 |
| Rails | 108 |

It was one run, so call the first three a tie. But read that again: Ruby, in a tie with Rust.

Not everywhere. The native version posts messages faster than the Rust one, but Rust delivers live messages to a room about twice as fast and needs a little less memory (113 MB against our 133). We also tuned our port, while the others are as their authors wrote them. [All the numbers and the code](https://github.com/rubyspins/benchmarks) are public, so please check us.

The number I like most is another one. The Rust version is about 31,000 lines. Ours is 4,800, and I can read them.

## How many apps fit on a small server?

*Added on 26 December 2026.*

Speed is fun, but memory is what I pay for. Our servers have one processor and 1 GB each.

In October that was a problem. The club's site and the language school were two Roda apps on normal Ruby, each with its own Puma. Roda is about as light as Ruby frameworks get, and still they took 37 and 104 MB. So we made one app a guest of the other: shared gems, one Ruby process, two apps inside, about 67 MB. It worked. It also meant one Gemfile for everybody, a prefix on every setting so they wouldn't mix, and one restart for all.

Now each app is one file. No Ruby on the server, no gems, no roommates. If you come from Rails, copying a single file to a server and starting it feels like cheating. The language school that took 104 MB takes 12.

Here is everything we run, at a quiet moment:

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

Quiet moments flatter, so here are two loud ones. Every hour the riichi mahjong server goes through everybody's achievements, and right after that it took 163 MB instead of 67. And this is what 1,000 riichi mahjong tables at once do to a server of that size:

| 1,000 tables | Ruby, native | Nim |
| --- | ---: | ---: |
| Processor | 57% | 20% |
| Highest memory | 278 MB | 243 MB |
| Answer to a move, median | 4 ms | 2 ms |
| Answer to a move, 95th percentile | 68 ms | 10 ms |

Nim wins that one. We don't have 1,000 tables, though, and I'd rather read the Ruby.

## A present

By good tradition, Matz gives us a new Ruby every Christmas, for the good kids who waited all year.

I want to give you something too: a box of new and shiny toys.

![Spin Road kneels before Ruby in the forest](/assets/blog/off-the-rails/present.webp)

```sh
gem install spin-road
road new bookstore
cd bookstore
road spin-up
```

That runs on the Ruby you already have. When you want the native binary, [the tutorial](/spin-road/start/) shows the rest.

They are young, things will change, and you'll find edges we didn't. But they already run Campfire and the other projects I work on. Give them a try, break them, and tell me what you think below or [on GitHub](https://github.com/rubyspins).

And if the tool you need doesn't exist, make it. It has never been this much fun.

I can't wait to see what 2027 brings.

Merry Christmas! 🎄

Hiro
