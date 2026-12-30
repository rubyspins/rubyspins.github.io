#!/usr/bin/env node
// Extracts the actual rendered app.rb and db.rb snippets + displayed gem versions from
// dist/index.html (EN) and dist/ja/index.html (JA), verifies they are byte-for-byte identical,
// and serves them together from a fresh SQLite fixture on CRuby and pinned Spinel, with the same
// HTTP checks for both.
import { execFileSync, spawn } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import net from "node:net"
import { homedir, tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const DIST = resolve(ROOT, process.argv[2] ?? "dist")

function assert(cond, msg) {
  if (!cond) throw new Error(`Snippet verification failed: ${msg}`)
}

function decodeHtmlEntities(str) {
  return str
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&#x27;", "'")
    .replaceAll("&amp;", "&")
}

// Removes the highlighter's tags. Repeats until nothing changes, so no tag can be left
// over once an inner one is removed.
function stripTags(str) {
  let prev
  do {
    prev = str
    str = str.replace(/<[^>]*>/g, "")
  } while (str !== prev)
  return str
}

function extractSnippet(html, snippetId) {
  const re = new RegExp(
    `<figure[^>]*data-snippet="${snippetId}"[^>]*>([\\s\\S]*?)</figure>`,
    "i",
  )
  const figMatch = re.exec(html)
  assert(figMatch, `Missing figure[data-snippet="${snippetId}"] in rendered HTML`)
  const body = figMatch[1]
  const codeMatch = /<pre[^>]*>\s*<code[^>]*>([\s\S]*?)<\/code>\s*<\/pre>/i.exec(body)
  assert(codeMatch, `Missing <code> inside snippet "${snippetId}"`)
  const code = decodeHtmlEntities(stripTags(codeMatch[1])).trim()
  const badgeMatch = /<span[^>]*badge[^>]*>([^<]+)<\/span>/i.exec(body)
  const badge = badgeMatch ? decodeHtmlEntities(badgeMatch[1]).trim() : null
  return { code, badge }
}

function findFreePort() {
  return new Promise((resolvePort, reject) => {
    const srv = net.createServer()
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address()
      const port = typeof addr === "object" && addr ? addr.port : 0
      srv.close(() => resolvePort(port))
    })
    srv.on("error", reject)
  })
}

async function waitForHttp(url, timeoutMs = 10000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url)
      if (res.status > 0) return
    } catch {}
    await new Promise((r) => setTimeout(r, 120))
  }
  throw new Error(`Timed out waiting for server at ${url}`)
}

const enHtml = readFileSync(join(DIST, "index.html"), "utf8")
const jaHtml = readFileSync(join(DIST, "ja/index.html"), "utf8")

const enApp = extractSnippet(enHtml, "hero-app")
const jaApp = extractSnippet(jaHtml, "hero-app")
const enDb = extractSnippet(enHtml, "hero-db")
const jaDb = extractSnippet(jaHtml, "hero-db")

assert(enApp.code === jaApp.code, "Rendered hero app.rb differs between EN and JA")
assert(enDb.code === jaDb.code, "Rendered hero db.rb differs between EN and JA")
assert(enApp.badge && enApp.badge === jaApp.badge, `Road badge mismatch: EN=${enApp.badge} JA=${jaApp.badge}`)
assert(enDb.badge && enDb.badge === jaDb.badge, `Spinoff badge mismatch: EN=${enDb.badge} JA=${jaDb.badge}`)

const roadTagMatch = /^Spin Road\s+(v\d+\.\d+\.\d+(?:\.pre\d+)?)$/.exec(enApp.badge)
const spinoffTagMatch = /^Spinoff\s+(v\d+\.\d+\.\d+(?:\.pre\d+)?)$/.exec(enDb.badge)
assert(roadTagMatch, `Could not parse Road tag from badge "${enApp.badge}"`)
assert(spinoffTagMatch, `Could not parse Spinoff tag from badge "${enDb.badge}"`)
const roadTag = roadTagMatch[1]
const spinoffTag = spinoffTagMatch[1]

console.log(`Extracted identical EN/JA hero snippets (Spin Road ${roadTag}, Spinoff ${spinoffTag}).`)

const projectSnippets = {}
const projectRubySnippets = [
  { enFile: "spin-road/index.html", jaFile: "ja/spin-road/index.html", id: "road-quickstart" },
  { enFile: "spin-road/index.html", jaFile: "ja/spin-road/index.html", id: "road-example" },
  { enFile: "spin-road/start/index.html", jaFile: "ja/spin-road/start/index.html", id: "road-routes" },
  { enFile: "spinoff/index.html", jaFile: "ja/spinoff/index.html", id: "spinoff-quickstart" },
  { enFile: "spinoff/index.html", jaFile: "ja/spinoff/index.html", id: "spinoff-example" },
  { enFile: "spinoff/start/index.html", jaFile: "ja/spinoff/start/index.html", id: "spinoff-migrations" },
  { enFile: "spinoff/start/index.html", jaFile: "ja/spinoff/start/index.html", id: "spinoff-datasets" },
  { enFile: "spinoff/start/index.html", jaFile: "ja/spinoff/start/index.html", id: "spinoff-transactions" },
  { enFile: "spinoff/start/index.html", jaFile: "ja/spinoff/start/index.html", id: "spinoff-models" },
]

for (const item of projectRubySnippets) {
  const enPage = readFileSync(join(DIST, item.enFile), "utf8")
  const jaPage = readFileSync(join(DIST, item.jaFile), "utf8")
  const enSnip = extractSnippet(enPage, item.id)
  const jaSnip = extractSnippet(jaPage, item.id)
  assert(enSnip.code === jaSnip.code, `Rendered Ruby snippet "${item.id}" differs between EN and JA`)
  execFileSync("ruby", ["-c", "-"], {
    input: `${enSnip.code}\n`,
    stdio: ["pipe", "ignore", "pipe"],
  })
  projectSnippets[item.id] = enSnip.code
}
console.log(`Verified EN/JA parity and Ruby syntax (ruby -c) for ${projectRubySnippets.length} project page snippets.`)

const roadGitUrl = process.env.ROAD_GIT_URL || "https://github.com/rubyspins/spin-road.git"
const spinoffGitUrl = process.env.SPINOFF_GIT_URL || "https://github.com/rubyspins/spinoff.git"

function isRepoReachable(url) {
  try {
    execFileSync("git", ["ls-remote", "--exit-code", url, "HEAD"], {
      stdio: "ignore",
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    })
    return true
  } catch {
    return false
  }
}

if (!isRepoReachable(roadGitUrl) || !isRepoReachable(spinoffGitUrl)) {
  if (process.env.REQUIRE_GEM_REPOS === "1") {
    throw new Error(`Gem repositories unreachable: ${roadGitUrl}, ${spinoffGitUrl}`)
  }
  console.log(`SKIP runtime snippet execution until ${roadGitUrl} and ${spinoffGitUrl} are live (EN/JA extraction + parity passed).`)
  process.exit(0)
}

const spinSpan = JSON.parse(readFileSync(join(ROOT, "src/data/releases.json"), "utf8"))["spin-span"]

// The site leaves this file out: both db.rb files load it with require_relative "models".
const MODELS_RB = `require "spinoff/model"

DB = Spinoff.sqlite("app.sqlite3")

class Record < Spinoff::Model
  def self.db = DB
end

class Customer < Record
  table :customers
  column :id, :integer
  column :country, :string, null: false
end

class Product < Record
  table :products
  column :id, :integer
  column :category, :string, null: false
end

class Order < Record
  table :orders
  column :id, :integer
  column :customer_id, :integer, null: false
  column :status, :string, null: false
  column :total, :integer, null: false
  column :placed_at, :datetime, null: false
  belongs_to :customer
  has_many :line_items
end

class LineItem < Record
  table :line_items
  column :id, :integer
  column :order_id, :integer, null: false
  column :product_id, :integer, null: false
  belongs_to :order
  belongs_to :product
end
`

// Order 1 is a recent paid Danish book order. Order 2 becomes one when it is paid. The others each
// miss one condition: country, age, category.
const PREPARE_DB_RB = `require "fileutils"
FileUtils.rm_f(Dir["app.sqlite3*"])
require_relative "models"

DB.create_table(:customers) { |t| t.primary_key :id; t.string :country }
DB.create_table(:products) { |t| t.primary_key :id; t.string :category }
DB.create_table(:orders) do |t|
  t.primary_key :id
  t.integer :customer_id
  t.string :status
  t.integer :total
  t.datetime :placed_at
end
DB.create_table(:line_items) { |t| t.primary_key :id; t.integer :order_id; t.integer :product_id }

dk = Customer.create(country: "DK")
jp = Customer.create(country: "JP")
book = Product.create(category: "Books")
pen = Product.create(category: "Pens")
[
  [dk, "paid", 120, 10, book],
  [dk, "pending", 80, 5, book],
  [jp, "paid", 300, 5, book],
  [dk, "paid", 50, 200, book],
  [dk, "paid", 40, 5, pen]
].each do |customer, status, total, days, product|
  order = Order.create(customer_id: customer.id, status: status, total: total, placed_at: Time.now - days * 86_400)
  LineItem.create(order_id: order.id, product_id: product.id)
end
`

const serverRb = (db, app) => `require_relative "${db}"
require_relative "${app}"
require "road/server"

Road::Server.from_env(App.handler).run
`

const CHAT_SERVER_RB = `require_relative "road_quickstart"
require "road/server"

Road::Server.from_env(Chat.handler).run
`

// Both queries of the Quick Start must find the book it creates, and its rule must refuse a free one.
const CHECK_SPINOFF_QUICKSTART_RB = `rows = eval(File.read("spinoff_quickstart.rb"), TOPLEVEL_BINDING, "spinoff_quickstart.rb")
expected = [{"id" => 1, "title" => "Botchan", "price" => 120}]
raise "Dataset query answered #{rows.inspect}" unless rows == expected
models = Book.where(price: 100..).order(price: :desc).limit(10).all.map { |book| book.to_h.transform_keys(&:to_s) }
raise "Model query answered #{models.inspect}" unless models == expected
begin
  Book.create(title: "Free", price: 0)
  raise "A price of 0 was accepted"
rescue Spinoff::ValidationFailed
  puts "Spinoff Quick Start OK: model query, dataset query, validation"
end
`

// Reads the event stream until it holds the text, or fails after 5 seconds.
async function readUntil(reader, text) {
  const decoder = new TextDecoder()
  const deadline = new Promise((_, reject) => {
    setTimeout(() => reject(new Error(`No "${text}" on the event stream within 5 s`)), 5000).unref()
  })
  let seen = ""
  while (!seen.includes(text)) {
    const { done, value } = await Promise.race([reader.read(), deadline])
    assert(!done, `Event stream ended before "${text}": ${seen}`)
    seen += decoder.decode(value, { stream: true })
  }
  return seen
}

// Runs each half of the homepage's db.rb and compares the ids it finds.
const CHECK_HERO_DB_RB = `setup, active_record, sequel = File.read("db.rb").split(/^# Like .*$/)
eval(setup, TOPLEVEL_BINDING, File.expand_path("db.rb"))
ids = eval(active_record, TOPLEVEL_BINDING).map(&:id)
raise "ActiveRecord style found #{ids.inspect}" unless ids.sort == [1, 2, 4, 5] && ids.last == 4
ids = eval(sequel, TOPLEVEL_BINDING).map { |row| row["id"] }
raise "Sequel style found #{ids.inspect}" unless ids == [3, 1]
puts "CRuby homepage db.rb OK: both queries"
`

async function call(base, method, path) {
  const res = await fetch(`${base}${path}`, { method })
  const body = await res.text()
  return { status: res.status, body, json: body ? JSON.parse(body) : null }
}

// Pays for order 2 while listening to /orders/live, as both app.rb files allow.
async function checkLivePayment(name, base) {
  const abort = new AbortController()
  const live = await fetch(`${base}/orders/live`, { signal: abort.signal })
  assert(live.headers.get("content-type")?.startsWith("text/event-stream"), `${name} /orders/live is not an event stream`)
  const paid = await call(base, "POST", "/orders/2/pay")
  assert(paid.status === 200 && paid.body === '{"id":2,"status":"paid"}', `${name} pay: ${paid.status} ${paid.body}`)
  const events = await readUntil(live.body.getReader(), "data: 2")
  assert(events.includes("event: paid"), `${name} live event: ${events}`)
  abort.abort()
}

async function checkHero(name, base) {
  await checkLivePayment(name, base)
  const missing = await fetch(`${base}/orders/999/pay`, { method: "POST" })
  assert(missing.status === 404, `${name} missing order: ${missing.status}`)
  console.log(`${name} homepage app.rb + db.rb OK: payment, live event, 404`)
}

async function checkShop(name, base) {
  const orderIds = async () => {
    const res = await call(base, "GET", "/orders")
    assert(res.status === 200, `${name} GET /orders: ${res.status} ${res.body}`)
    return res.json.map((order) => order.id).join()
  }

  assert((await orderIds()) === "1", `${name} GET /orders should list only order 1`)

  const top = await call(base, "GET", "/top-countries")
  const expectedTop = '[{"country":"JP","revenue":300},{"country":"DK","revenue":120}]'
  assert(top.status === 200 && top.body === expectedTop, `${name} GET /top-countries: ${top.status} ${top.body}`)

  await checkLivePayment(name, base)
  assert((await orderIds()) === "2,1", `${name} GET /orders should list the newly paid order first`)

  const missing = await call(base, "POST", "/orders/999/pay")
  assert(missing.status === 404 && missing.json.error === "not_found", `${name} missing order: ${missing.status} ${missing.body}`)
  for (let i = 0; i < 8; i++) assert((await call(base, "POST", "/orders/2/pay")).status === 200, `${name} pay ${i + 3} of 10 was refused`)
  const limited = await fetch(`${base}/orders/2/pay`, { method: "POST" })
  assert(limited.status === 429 && limited.headers.has("retry-after"), `${name} 11th pay: ${limited.status}`)

  console.log(`${name} bookshop example OK: queries, payment, live event, 404, rate limit`)
}

async function checkChat(name, base) {
  const say = (message) =>
    fetch(`${base}/rooms/7/messages`, { method: "POST", body: new URLSearchParams({ message }) })

  const abort = new AbortController()
  const live = await fetch(`${base}/rooms/7/live`, { signal: abort.signal })
  const sent = await say("Hi")
  const body = await sent.text()
  assert(sent.status === 201 && body === '{"room":7,"message":"Hi"}', `${name} message: ${sent.status} ${body}`)
  const events = await readUntil(live.body.getReader(), "data: Hi")
  assert(events.includes("event: chat"), `${name} live message: ${events}`)
  abort.abort()
  const empty = await say(" ")
  assert(empty.status === 422, `${name} empty message: ${empty.status}`)

  console.log(`${name} Road Quick Start OK: message, live event, empty message refused`)
}

const workDir = mkdtempSync(join(tmpdir(), "rubyspins-snippets-"))
let server = null

function runRuby(file) {
  execFileSync("bundle", ["exec", "ruby", file], { cwd: workDir, stdio: "inherit" })
}

// Starts a server, waits until it answers, checks it and stops it.
async function serveAndCheck(name, command, args, check) {
  const port = await findFreePort()
  const base = `http://127.0.0.1:${port}`
  server = spawn(command, args, {
    cwd: workDir,
    env: { ...process.env, BIND: "127.0.0.1", PORT: String(port), WORKERS: "1" },
    stdio: ["ignore", "ignore", "pipe"],
  })
  let stderr = ""
  server.stderr.on("data", (chunk) => {
    stderr += chunk.toString()
  })
  try {
    await waitForHttp(`${base}/`)
    await check(name, base)
  } catch (error) {
    throw new Error(`${error.message}\n${stderr}`, { cause: error })
  } finally {
    server.kill("SIGTERM")
    server = null
  }
}

try {
  const gemfile = [
    'source "https://rubygems.org"',
    // ROAD_REF / SPINOFF_REF test the same snippets against a candidate commit instead of the displayed tag.
    process.env.ROAD_REF
      ? `gem "spin-road", git: "${roadGitUrl}", ref: "${process.env.ROAD_REF}"`
      : `gem "spin-road", git: "${roadGitUrl}", tag: "${roadTag}"`,
    process.env.SPINOFF_REF
      ? `gem "spin-off", git: "${spinoffGitUrl}", ref: "${process.env.SPINOFF_REF}", require: "spinoff"`
      : `gem "spin-off", git: "${spinoffGitUrl}", tag: "${spinoffTag}", require: "spinoff"`,
    `gem "spin-span", "${spinSpan.version}", require: "spin_span"`,
  ].join("\n")
  writeFileSync(join(workDir, "Gemfile"), `${gemfile}\n`)
  writeFileSync(join(workDir, "db.rb"), `${enDb.code}\n`)
  writeFileSync(join(workDir, "app.rb"), `${enApp.code}\n`)

  console.log(`Installing displayed gem tags in temporary fixture ${workDir}...`)
  execFileSync("bundle", ["install", "--quiet"], { cwd: workDir, stdio: "inherit" })

  writeFileSync(join(workDir, "models.rb"), MODELS_RB)
  writeFileSync(join(workDir, "prepare_db.rb"), PREPARE_DB_RB)
  writeFileSync(join(workDir, "check_hero_db.rb"), CHECK_HERO_DB_RB)
  writeFileSync(join(workDir, "shop_db.rb"), `${projectSnippets["spinoff-example"]}\n`)
  writeFileSync(join(workDir, "shop_app.rb"), `${projectSnippets["road-example"]}\n`)
  writeFileSync(join(workDir, "server.rb"), serverRb("db", "app"))
  writeFileSync(join(workDir, "shop_server.rb"), serverRb("shop_db", "shop_app"))

  runRuby("prepare_db.rb")
  runRuby("check_hero_db.rb")
  await serveAndCheck("CRuby", "bundle", ["exec", "ruby", "server.rb"], checkHero)
  runRuby("prepare_db.rb")
  await serveAndCheck("CRuby", "bundle", ["exec", "ruby", "shop_server.rb"], checkShop)

  writeFileSync(join(workDir, "road_quickstart.rb"), `${projectSnippets["road-quickstart"]}\n`)
  writeFileSync(join(workDir, "chat_server.rb"), CHAT_SERVER_RB)
  await serveAndCheck("CRuby", "bundle", ["exec", "ruby", "chat_server.rb"], checkChat)

  rmSync(join(workDir, "app.sqlite3"))
  writeFileSync(join(workDir, "spinoff_quickstart.rb"), `${projectSnippets["spinoff-quickstart"]}\n`)
  writeFileSync(join(workDir, "check_spinoff_quickstart.rb"), CHECK_SPINOFF_QUICKSTART_RB)
  runRuby("check_spinoff_quickstart.rb")

  // The same two servers, compiled with the Spinel that Road pins
  let spinelRoot = process.env.SPINEL_ROOT || ""
  if (!spinelRoot) {
    const roadSpinel = execFileSync("bundle", ["exec", "ruby", "-rroad", "-e", "print Road::SPINEL"], {
      cwd: workDir,
      encoding: "utf8",
    }).trim()
    const shortPin = roadSpinel.slice(0, 12)
    const candidate = join(homedir(), "projects", "spinel-pins", shortPin)
    if (existsSync(candidate)) spinelRoot = candidate
  }

  if (spinelRoot && existsSync(spinelRoot)) {
    for (const [entry, check] of [["server", checkHero], ["shop_server", checkShop]]) {
      console.log(`Building ${entry}.rb natively using SPINEL_ROOT=${spinelRoot}...`)
      execFileSync("bundle", ["exec", "road-build", `${entry}.rb`, "--gem", "spin-span", "-o", `build/${entry}`], {
        cwd: workDir,
        env: { ...process.env, SPINEL_ROOT: spinelRoot },
        stdio: "inherit",
      })
      runRuby("prepare_db.rb")
      await serveAndCheck("Spinel native", join(workDir, `build/${entry}`), [], check)
    }
  } else {
    if (process.env.REQUIRE_SPINEL === "1") {
      throw new Error("REQUIRE_SPINEL=1 was set, but SPINEL_ROOT was not found.")
    }
    console.log("SKIP Spinel native check (set SPINEL_ROOT to a built Road::SPINEL checkout to enable).")
  }

  console.log("ALL SNIPPET VERIFICATION CHECKS PASSED.")
} finally {
  server?.kill("SIGTERM")
  rmSync(workDir, { recursive: true, force: true })
}
