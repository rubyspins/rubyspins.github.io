---
title: Eleven apps, two gigabytes
description: We moved our apps to Spin Road and native binaries. Eleven servers now live on two machines with one processor and 1 GB of memory each, and the processors are bored.
author: Hiro
unlisted: true
---

I have two small servers. This is the first one: one processor, 1 GB of memory. The kind you rent to try something and then forget to cancel.

It runs six live apps: a club's site with bookings and card payments, an online mahjong server, a Japanese dictionary, a language school, a shop and a practice diary. All of them are Ruby, on [Spin Road](/spin-road/), compiled to native binaries by [Spinel](https://github.com/matz/spinel).

About 40% of the memory is free. The processor has been busy 2% of the time since the last restart, five months ago.

[The last post](/blog/off-the-rails/) was about why we left the rails, and what porting taught us. This one is about what happened after we moved in.

## What an app weighs

The second one, the same size, runs live shogi and the account service that signs people in everywhere. It also has our test copies: shogi, mahjong, and a go server that isn't open yet. A test copy is a whole server of its own, with its own memory. So that makes eleven, and I measured them all on 26 December:

| App | In memory | In swap | Highest so far |
| --- | ---: | ---: | ---: |
| Mahjong, test copy | 225 MB | 0 MB | 231 MB |
| Mahjong | 163 MB | 29 MB | 204 MB |
| Club site | 71 MB | 43 MB | 130 MB |
| Shogi | 38 MB | 25 MB | 85 MB |
| Shogi, test copy | 27 MB | 22 MB | 63 MB |
| Dictionary | 23 MB | 60 MB | 279 MB |
| Account | 20 MB | 23 MB | 38 MB |
| Go, test only | 18 MB | 9 MB | 43 MB |
| Shop | 17 MB | 30 MB | 60 MB |
| Language school | 10 MB | 3 MB | 28 MB |
| Practice diary | 10 MB | 6 MB | 24 MB |
| **Together** | **622 MB** | **250 MB** | |

"In memory" includes files that Linux keeps cached for the app. Without them it is 348 MB. "Highest" is since each app last started, which was between a few minutes and two days before.

Look at mahjong, because it isn't flattering. Three minutes earlier the live one took 78 MB. Then an hourly job went through everybody's achievements, and it took 163. Averages are nice, but the hourly job is what has to fit.

The rest is small. Five of the eleven take 20 MB or less. The club site used to be Roda, Sequel and Puma. Back then it reached 166 MB, with another 144 MB in swap. That was over nine days and this is over two, so give it time before you quote me.

The container images are between 106 and 155 MB. The club site's old one was 976.

## Moving house without waking anyone

Between Christmas Eve and Boxing Day, four servers moved from Nim to Ruby: shogi, mahjong, go and account. Agents wrote most of the code. The boring parts let me sleep:

1. **The old server is the exam.** Send both the same requests and compare every answer.
2. **Rehearse on real data.** Start the new binary on a copy of the live database, with the network off, and check that nothing changed that shouldn't.
3. **Back up right before the switch,** to another machine too.
4. **Keep the old image.** Both versions read the same database, so going back is one command.
5. **Write down the answers before, and compare after.** For the account service that was the pages, the signing key and the number of rows in every table. Then I signed in with my own account.

The switch itself takes a few seconds. Boring is my favourite kind of release.

## What it costs

Native Ruby is not free, and I'd rather tell you than have you find out.

Our mahjong server in Nim was leaner. We put both on a server with one processor and 1 GB, with 1,000 tables playing at once:

| 1,000 tables | Ruby, native | Nim |
| --- | ---: | ---: |
| Processor | 57% | 20% |
| Highest memory | 278 MB | 243 MB |
| Answer to a move, median | 4 ms | 2 ms |
| Answer to a move, 95th percentile | 68 ms | 10 ms |

At 2,000 tables Ruby's processor is full and Nim's isn't. So if every percent counts, Nim wins this one. We don't have 1,000 tables. We do have code that I want to open and read, and one language for everything on the server.

Native builds are still slow, too. The club site takes six and a half minutes on my Mac, so I develop on normal Ruby and compile at the end.

## Living in a small house

The processor is bored. Memory is what runs out. A few things keep it calm:

- **Every app is one binary in one container.** There is no Ruby to install beside it, and no gems.
- **Compressed swap.** Linux squeezes pages nobody has touched for a while and keeps them in memory (it is called zram). A sleeping app costs very little.
- **Watch the waiting, not the swap.** Used swap is fine. What hurts is programs that *wait* for memory, and Linux counts that in `/proc/pressure/memory`. We get a message when it is above 5% for five minutes. In two normal weeks it never passed 0.5%.
- **Try the alarm.** I had a program fight for memory on purpose for 70 seconds. The message came about four minutes later, and shogi kept answering in under 8 ms.
- **Copy the databases somewhere else.** They are SQLite files, so a backup is a file. Every night a copy leaves the building. If one server holds everything, this is the part you can't skip.

## Next: one server

Two half-empty servers are one too many, so next everything moves in together. On paper that is about 815 MB of 960, system included. That is tight, and the mahjong jump makes it tighter, so the test copies will sleep when nobody needs them. We'll go one app at a time and wait a day after each. If it doesn't fit, I'll tell you that as well.

Nim isn't gone either. It still runs our command-line tool and the game rules in the browser. Those are next year's toys.

## Try it

You don't need eleven apps. Take one small one, the kind that sits on a server far too big for it:

```sh
gem install spin-road
road new bookstore
cd bookstore
road spin-up
```

It runs on the Ruby you have. [The tutorial](/spin-road/start/) shows how to make it a native binary.

We used to pay for the programmer's comfort with bigger servers. I like that I can have the comfort and the small server.

What do you keep on yours? Tell me below.

Hiro
