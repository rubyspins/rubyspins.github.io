#!/usr/bin/env node
// Extracts the actual rendered app.rb and db.rb snippets + displayed gem versions from
// dist/index.html (EN) and dist/ja/index.html (JA), verifies they are byte-for-byte identical,
// and executes them together against a fresh SQLite fixture on CRuby and pinned Spinel.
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

const projectRubySnippets = [
  { enFile: "spin-road/index.html", jaFile: "ja/spin-road/index.html", id: "road-quickstart" },
  { enFile: "spin-road/start/index.html", jaFile: "ja/spin-road/start/index.html", id: "road-routes" },
  { enFile: "spinoff/index.html", jaFile: "ja/spinoff/index.html", id: "spinoff-quickstart" },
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

const workDir = mkdtempSync(join(tmpdir(), "rubyspins-snippets-"))
let nativeProc = null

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
    'gem "rack", "~> 3.2"',
  ].join("\n")
  writeFileSync(join(workDir, "Gemfile"), `${gemfile}\n`)
  writeFileSync(join(workDir, "db.rb"), `${enDb.code}\n`)
  writeFileSync(join(workDir, "app.rb"), `${enApp.code}\n`)

  console.log(`Installing displayed gem tags in temporary fixture ${workDir}...`)
  execFileSync("bundle", ["install", "--quiet"], { cwd: workDir, stdio: "inherit" })

  // Helper script to create a fresh SQLite database with the expected items schema
  writeFileSync(
    join(workDir, "prepare_db.rb"),
    [
      'require "spinoff"',
      'File.delete("app.sqlite3") if File.exist?("app.sqlite3")',
      'db = Spinoff.sqlite("app.sqlite3")',
      'db.run("CREATE TABLE items (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, price INTEGER NOT NULL)")',
      "db.close if db.respond_to?(:close)",
    ].join("\n") + "\n",
  )

  // 1. CRuby verification: fresh schema -> run extracted db.rb & app.rb via literal requires
  writeFileSync(
    join(workDir, "cruby_query_check.rb"),
    [
      'require "json"',
      'rows = eval(File.read("db.rb"), TOPLEVEL_BINDING, "db.rb")',
      'expected = [{"id" => 1, "name" => "Ruby", "price" => 120}]',
      'raise "Expected db.rb query result #{expected.inspect}, got #{rows.inspect}" unless rows == expected',
      'puts "CRuby db.rb query result OK: #{JSON.generate(rows)}"',
    ].join("\n") + "\n",
  )

  execFileSync("bundle", ["exec", "ruby", "prepare_db.rb"], { cwd: workDir, stdio: "inherit" })
  execFileSync("bundle", ["exec", "ruby", "cruby_query_check.rb"], { cwd: workDir, stdio: "inherit" })

  // Now fresh schema again -> literal require_relative "db" then literal require_relative "app"
  writeFileSync(
    join(workDir, "cruby_app_check.rb"),
    [
      'require "json"',
      'require "rack/mock"',
      'require_relative "db"',
      'require_relative "app"',
      "",
      "req = Rack::MockRequest.new(App)",
      'hello = req.get("/hello/Ruby")',
      'raise "hello failed: #{hello.status} #{hello.body}" unless hello.status == 200 && hello.body == "Hello, Ruby!"',
      "",
      'found = req.get("/items/1")',
      'found_json = JSON.parse(found.body)',
      'raise "items/1 failed: #{found.status} #{found.body}" unless found.status == 200 && found_json == {"id" => 1, "name" => "Ruby"}',
      "",
      'missing = req.get("/items/999")',
      'missing_json = JSON.parse(missing.body)',
      'raise "items/999 failed: #{missing.status} #{missing.body}" unless missing.status == 404 && missing_json == {"error" => "not_found"}',
      "",
      'puts "CRuby literal-require app.rb + db.rb OK: /hello/Ruby 200, /items/1 200, /items/999 404"',
    ].join("\n") + "\n",
  )

  execFileSync("bundle", ["exec", "ruby", "prepare_db.rb"], { cwd: workDir, stdio: "inherit" })
  execFileSync("bundle", ["exec", "ruby", "cruby_app_check.rb"], { cwd: workDir, stdio: "inherit" })

  // 2. Pinned Spinel verification: literal require_relative "db" + "app" compiled via road-build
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
    writeFileSync(
      join(workDir, "native_harness.rb"),
      [
        'require_relative "db"',
        'require_relative "app"',
        'require "road/server"',
        "",
        'rows = DB[:items].where("price > ?", 100).order(Spinoff.desc(:price)).all',
        'raise "Unexpected native rows: #{rows.inspect}" unless rows.length == 1 && rows[0]["id"] == 1 && rows[0]["name"] == "Ruby" && rows[0]["price"] == 120',
        "",
        "Road::Server.from_env(App.handler).run",
      ].join("\n") + "\n",
    )

    console.log(`Building native Spinel binary using SPINEL_ROOT=${spinelRoot}...`)
    execFileSync("bundle", ["exec", "road-build", "native_harness.rb", "-o", "build/snippet_app"], {
      cwd: workDir,
      env: { ...process.env, SPINEL_ROOT: spinelRoot },
      stdio: "inherit",
    })

    // Fresh SQLite file with schema before launching the compiled native binary
    execFileSync("bundle", ["exec", "ruby", "prepare_db.rb"], { cwd: workDir, stdio: "inherit" })

    const port = await findFreePort()
    const base = `http://127.0.0.1:${port}`
    nativeProc = spawn(join(workDir, "build/snippet_app"), [], {
      cwd: workDir,
      env: { ...process.env, BIND: "127.0.0.1", PORT: String(port), WORKERS: "1" },
      stdio: ["ignore", "pipe", "pipe"],
    })
    let stderr = ""
    nativeProc.stderr.on("data", (chunk) => {
      stderr += chunk.toString()
    })

    await waitForHttp(`${base}/hello/Ruby`)

    const helloRes = await fetch(`${base}/hello/Ruby`)
    const helloBody = await helloRes.text()
    assert(helloRes.status === 200 && helloBody === "Hello, Ruby!", `Native /hello/Ruby failed: ${helloRes.status} ${helloBody} (${stderr})`)

    const foundRes = await fetch(`${base}/items/1`)
    const foundJson = await foundRes.json()
    assert(
      foundRes.status === 200 && foundJson.id === 1 && foundJson.name === "Ruby" && Object.keys(foundJson).length === 2,
      `Native /items/1 failed: ${foundRes.status} ${JSON.stringify(foundJson)}`,
    )

    const missingRes = await fetch(`${base}/items/999`)
    const missingJson = await missingRes.json()
    assert(
      missingRes.status === 404 && missingJson.error === "not_found",
      `Native /items/999 failed: ${missingRes.status} ${JSON.stringify(missingJson)}`,
    )

    console.log("Spinel native literal-require app.rb + db.rb OK: query 1 row, /hello/Ruby 200, /items/1 200, /items/999 404")
  } else {
    if (process.env.REQUIRE_SPINEL === "1") {
      throw new Error("REQUIRE_SPINEL=1 was set, but SPINEL_ROOT was not found.")
    }
    console.log("SKIP Spinel native check (set SPINEL_ROOT to a built Road::SPINEL checkout to enable).")
  }

  console.log("ALL SNIPPET VERIFICATION CHECKS PASSED.")
} finally {
  if (nativeProc) nativeProc.kill("SIGTERM")
  rmSync(workDir, { recursive: true, force: true })
}
