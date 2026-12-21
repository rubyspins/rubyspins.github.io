#!/usr/bin/env node
// Keeps src/data/releases.json in step with RubyGems, the source of truth for released versions.
//   node scripts/sync_releases.mjs                  rewrite the file, print what changed
//   node scripts/sync_releases.mjs --check          exit 1 if the file is behind RubyGems
//   node scripts/sync_releases.mjs --report FILE    also write a Markdown summary for the sync PR
// A gem counts as ours when its RubyGems source_code_uri is under github.com/rubyspins.
// Set GH_TOKEN to raise the GitHub API rate limit.
import { readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const ORG = "rubyspins"
const FILE = join(dirname(dirname(fileURLToPath(import.meta.url))), "src", "data", "releases.json")

const args = process.argv.slice(2)
const check = args.includes("--check")
const reportAt = args.includes("--report") ? args[args.indexOf("--report") + 1] : null

const getJson = async (url, headers = {}) => {
  const res = await fetch(url, { headers: { "user-agent": "rubyspins-site-release-sync", ...headers } })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`${res.status} ${url}`)
  return res.json()
}
// RubyGems' CDN serves replies up to an hour old, so a gem just released looks missing or behind.
// A query of its own per run gets a fresh one; a no-cache header doesn't.
const rubygems = (path) => getJson(`https://rubygems.org/api/v1/${path}?t=${Date.now()}`)
const github = (path) =>
  getJson(`https://api.github.com/${path}`, {
    accept: "application/vnd.github+json",
    ...(process.env.GH_TOKEN ? { authorization: `Bearer ${process.env.GH_TOKEN}` } : {}),
  })

const repoOf = (info) => {
  const uri = info.source_code_uri || info.homepage_uri || ""
  const match = uri.match(new RegExp(`github\\.com/${ORG}/([^/#?]+)`))
  return match ? match[1].replace(/\.git$/, "") : null
}

const current = JSON.parse(readFileSync(FILE, "utf8"))

// Our gems: the ones already listed, plus any other gem their owners publish from the org.
const owners = (await rubygems(`gems/${Object.keys(current)[0]}/owners.json`)) ?? []
const names = new Set(Object.keys(current))
for (const owner of owners) {
  const gems = (await rubygems(`owners/${owner.handle}/gems.json`)) ?? []
  for (const info of gems) if (repoOf(info)) names.add(info.name)
}

const next = {}
const changes = []
const warnings = []
for (const name of [...names].sort()) {
  const info = await rubygems(`gems/${name}.json`)
  if (!info) {
    warnings.push(`\`${name}\` is listed but not on RubyGems.`)
    next[name] = current[name]
    continue
  }
  const repo = repoOf(info)
  const tag = `v${info.version}`
  next[name] = { repo, version: info.version, tag }
  // Road pins the Spinel commit it compiles with; the snippet check in CI builds that commit.
  if (name === "spin-road") {
    const res = await fetch(`https://raw.githubusercontent.com/${ORG}/${repo}/${tag}/lib/road/version.rb`)
    const spinel = res.ok ? (await res.text()).match(/SPINEL\s*=\s*"([0-9a-f]{40})"/)?.[1] : null
    if (spinel) next[name].spinel = spinel
    else warnings.push(`Could not read the Spinel pin from \`${repo}\` ${tag} lib/road/version.rb.`)
  }
  const was = current[name]
  if (!was) changes.push(`New gem \`${name}\` ${info.version}: add it to \`src/data/gems.civet\` with EN and JA text.`)
  else if (was.version !== info.version) changes.push(`\`${name}\` ${was.version} → ${info.version}`)

  if (!(await github(`repos/${ORG}/${repo}/git/ref/tags/${tag}`)))
    warnings.push(`\`${name}\` ${info.version} is on RubyGems but \`${repo}\` has no tag \`${tag}\`; the API docs build needs it.`)
  const latest = await github(`repos/${ORG}/${repo}/releases/latest`)
  if (latest && latest.tag_name !== tag)
    warnings.push(`\`${repo}\` has GitHub release \`${latest.tag_name}\` but RubyGems serves ${info.version}: was \`gem push\` skipped?`)
}

const text = `${JSON.stringify(next, null, 2)}\n`
const releaseLinks = Object.entries(next)
  .filter(([name, entry]) => current[name]?.version !== entry?.version)
  .map(([name, entry]) => `- [${name} ${entry.version}](https://github.com/${ORG}/${entry.repo}/releases/tag/${entry.tag})`)

const report = [
  changes.length ? "Released since the last sync:\n\n" + changes.map((c) => `- ${c}`).join("\n") : "No new releases.",
  releaseLinks.length ? "Release notes:\n\n" + releaseLinks.join("\n") : "",
  warnings.length ? "Warnings:\n\n" + warnings.map((w) => `- ${w}`).join("\n") : "",
  changes.length
    ? "If a release adds or changes features, update the EN and JA descriptions in `src/data/gems.civet` and `src/i18n/` in this PR before it merges."
    : "",
]
  .filter(Boolean)
  .join("\n\n")

console.log(report)
if (reportAt) writeFileSync(reportAt, report + "\n")

if (check) {
  if (changes.length) {
    console.error("\nsrc/data/releases.json is behind RubyGems. Run `pnpm run sync:releases` and commit the result.")
    process.exit(1)
  }
} else if (text !== readFileSync(FILE, "utf8")) {
  writeFileSync(FILE, text)
}
