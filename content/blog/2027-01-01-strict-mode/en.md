---
title: One comment, one promise
description: Compiled Ruby can be quietly slow. Strict mode is one comment that makes it say so, and the file is still ordinary Ruby.
image: /assets/blog/strict-mode/og.jpg
cover: /assets/blog/strict-mode/parcels.webp
coverAlt: Ruby kneels on a snowy wooden station platform at sunrise, tying a blank cream tag with red string to an open cardboard parcel of tea tins
author: Hiro
contents: true
unlisted: true
---

In the [last post](/blog/beautiful-sql-without-the-tax/) I said you can have both: Ruby that is kind to people, and programs that are fast and small. I left out some small print.

[Spinel](https://github.com/matz/spinel) compiles Ruby to C. When it knows that a value is an `Integer`, you get C. When it doesn't know, it puts the value in a box and looks up the method while the program runs, much like normal Ruby does.

Both versions compile. Both give the right answer. Nobody tells you which one you got.

I like Ruby because it is forgiving. But I'd like to know when I'm being forgiven. So we made a strict mode, and it is one comment:

```ruby
# strict: true
```

## The quiet price

### One caller is enough.

Here is a very small tea shop:

```ruby
class TeaShop
  def total(price, count) = price * count
end

shop = TeaShop.new
puts shop.total(120, 3)
puts shop.total(1.5, 2)
```

It prints `360` and `3.0`. Nothing is wrong with it.

But look at the last line. One caller counts in cents, the other in euros. Now `price` can be an `Integer` or a `Float`, so the compiler has to box it, for both of them. The first caller did nothing wrong and pays too. In a real program, that other caller is in another file, written by another person. Or, these days, by another agent.

Now I put the class in its own file, with the comment on top, and check it with `spin-strict`. I shortened the answer a little:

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

It doesn't only say that something is slow. It says who did it.

The fix is not clever. Count in cents everywhere, and write down what the method takes:

```ruby
# sig/tea_shop.rbs
class TeaShop
  def total: (Integer price, Integer count) -> Integer
end
```

```text
spin-strict: 0 errors in 1 strict files
```

And if somebody passes `1.5` again, the check fails and names the line. By the way, prices in floats were a bad idea before we had a compiler, too.

## A promise, not a new language

### Ruby doesn't even notice.

A strict file makes one promise: **every fallback to dynamic execution is deliberate, unavoidable or reported.**

That's all. To normal Ruby it is just a comment. The types live next to the code, in `sig/`, in [RBS](https://github.com/ruby/rbs), Ruby's own format. The code in `lib/` stays as clean as it was.

Notice that the promise isn't "nothing is dynamic". Sometimes dynamic is right. An error of any class may bring its own `message`, and no type will change that. So you say it, with a reason:

```ruby
# strict: allow an error of any class may override message
def reason(error) = error.message.strip
```

Without a reason it isn't accepted. This one is from [spin-mail](https://github.com/rubyspins/spin-mail), and I like to read them. They are short notes on where the program meets the untidy world outside.

> Be as dynamic as you like. Just say so.

## What it found in our gems

### Ask more than one program.

Twenty-three of our [spin gems](/gems/) run this check now. Small ones were easy: in [spin-dle](https://github.com/rubyspins/spin-dle), 10 of 11 files are strict. [spin-trap](https://github.com/rubyspins/spin-trap), which fakes HTTP answers for your tests, needed 62 allowances. I'd rather see that number than not know it.

The best lesson came from [spin-kick](https://github.com/rubyspins/spin-kick), our job queue for Redis:

```big
0 → 60
Errors that strict mode found in the same gem: with its unit test, and then with a second program that runs the worker pool.
```

Nobody broke anything in between. The compiler only follows code that somebody calls, and says nothing about the rest. So name every program that uses your code. Silence is not a good grade.

## You don't have to be good by Monday

### Start with a list that can only shrink.

If I switched this on for everything at once, I'd switch it off again the same evening. So there is a todo file:

```sh
bundle exec spin-strict --suggest test/sample_test.rb  # files that are ready
bundle exec spin-strict --todo test/sample_test.rb     # accept the rest for now
```

From then on, nothing may be added to that list. You make one file strict, then another. And a file can't leave strict mode in silence: that needs a reason too.

It helps with agents. They write a lot of Ruby, all of it looks fine, and I can't read every line. "Please keep it fast" is a wish. A failed check is something they understand.

Our own homework isn't done. So far strict mode is for our gems. None of our apps has a strict file yet. We tried it on a small one, about 1,000 lines, and it pointed at 246 places. Most of them start at a database row or at `params`, where nobody has said yet what is inside. That is the next job.

## The other comment

### We took one away.

Yes, I know. We are just removing a magic comment from our gems, and now I'm selling you a new one.

The old one is `# frozen_string_literal: true`. Spinel freezes every string literal, in every file, always. A comment that repeats this in each file says nothing, until you forget it in one. Then the same code raises an error in the binary and not in Ruby. So we tell Ruby once, for the whole program:

```sh
RUBYOPT=--enable-frozen-string-literal ruby app.rb
```

It covers your gems too, so one that changes its own literals will now raise. Better to hear it on your laptop.

That is how I'd tell the two apart. If it is true for the whole program, it's a setting. If files get there one by one, it's a comment.

## Haven't we seen this before?

### Yes, and they are good.

[TypeScript](https://www.typescriptlang.org/tsconfig/strict) has `strict`. It is a family of checks, and since version 6 it is on by default. [Sorbet](https://sorbet.org/docs/static) has a comment for each file, as we do: `# typed: strict` wants a signature on every method, and [`strong`](https://sorbet.org/docs/strong) doesn't let you use untyped values at all.

They ask: do these types fit together? We ask the compiler another question: what did you really do with this file? A program can have no type errors and still end up in boxes. And a method can be dynamic in strict mode, as long as somebody wrote down why.

## Is it faster?

### Not by itself.

I'd love to show you a big graph here. This is the best I have:

```bars
One method in a loop that does nothing else. Shorter is better.
Shared by Integer and Float: 1.55 s
* One for each: 0.72 s
```

Nice, and not your app. In our mahjong server we fixed the dynamic places in the busiest code, and it needed 0.4 to 0.5% fewer instructions. The really hot methods were fine already, because they had types.

So strict mode won't make slow code fast. It keeps fast code fast, while people and agents change it every day. For speed, use a profiler.

## Try it

Strict mode is part of [spin-lint](https://github.com/rubyspins/spin-lint#strict-mode), and it needs [Spinel](https://github.com/matz/spinel) on your `PATH`:

```ruby
# Gemfile
group :lint do
  gem "spin-lint", "~> 0.3", require: false
end
```

Take your smallest file, put the comment on top, and see what the compiler has been too polite to tell you.

It is young, and some of its rules will change. If it refuses something that you think is fine, [tell us](https://github.com/rubyspins/spin-lint/issues). One of our first refusals was wrong too, and we fixed the checker, not the code.

Ruby can stay forgiving. Now it also tells you the price.

Hiro
