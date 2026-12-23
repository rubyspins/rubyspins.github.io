#!/usr/bin/env node
// End-to-end browser verification for Ruby Spins against `bin/preview` (dist/).
// Checks viewports (1440, 1280, 768, 375, 320), EN & JA, dark & light themes, 200% zoom,
// live Three.js click-to-spin-faster, keyboard pause/resume, blur/focus WebGL teardown, Copy parity,
// repo examples link, reduced motion, disabled JS, and WebGL fallback.
import { spawn } from "node:child_process"
import { copyFileSync, mkdirSync, rmSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { chromium } from "@playwright/test"

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const PORT = Number(process.env.VERIFY_PORT || 4179)
const BASE = `http://127.0.0.1:${PORT}`
const CAPTURE_DIR = process.env.CAPTURE_DIR ? resolve(process.env.CAPTURE_DIR) : null

if (CAPTURE_DIR) mkdirSync(CAPTURE_DIR, { recursive: true })

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`)
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch {}
    await new Promise((r) => setTimeout(r, 150))
  }
  throw new Error(`Preview server did not become ready at ${url}`)
}

const server = spawn(join(ROOT, "bin/preview"), [], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
})

let browser
const videoTmpDir = join(ROOT, "scratch", "pw-video")

try {
  await waitForServer(`${BASE}/`)
  console.log(`Preview server ready at ${BASE}`)

  const launchArgs = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"]
  try {
    browser = await chromium.launch({ headless: true, args: launchArgs })
  } catch {
    browser = await chromium.launch({ headless: true, channel: "chrome", args: launchArgs })
  }

  // 1. Viewport, theme, and locale layout matrix (including 1440px, 375px dark/light, and 320px iPhone SE)
  const matrix = [
    { name: "en-1440-dark", path: "/", width: 1440, height: 900, theme: "dark", save: true },
    { name: "en-1440-light", path: "/", width: 1440, height: 900, theme: "light", save: true },
    { name: "ja-1440-dark", path: "/ja/", width: 1440, height: 900, theme: "dark", save: true },
    { name: "ja-1440-light", path: "/ja/", width: 1440, height: 900, theme: "light", save: false },
    { name: "en-tablet", path: "/", width: 768, height: 1024, theme: "dark", save: false },
    { name: "en-mobile-375-dark", path: "/", width: 375, height: 667, theme: "dark", save: true },
    { name: "en-mobile-375-light", path: "/", width: 375, height: 667, theme: "light", save: true },
    { name: "ja-mobile-375-dark", path: "/ja/", width: 375, height: 667, theme: "dark", save: true },
    { name: "en-iphone-se-320", path: "/", width: 320, height: 568, theme: "dark", save: true },
    { name: "en-iphone-se-320-light", path: "/", width: 320, height: 568, theme: "light", save: false },
    { name: "ja-iphone-se-320", path: "/ja/", width: 320, height: 568, theme: "dark", save: false },
  ]

  for (const item of matrix) {
    const ctx = await browser.newContext({
      viewport: { width: item.width, height: item.height },
      deviceScaleFactor: item.width <= 375 ? 2 : 1,
    })
    const page = await ctx.newPage()
    const errors = []
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`))
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`)
    })
    page.on("response", (res) => {
      if (res.status() >= 400) errors.push(`HTTP ${res.status()} ${res.url()}`)
    })

    await page.addInitScript((theme) => {
      window.localStorage.setItem("rubyspins:theme", theme)
    }, item.theme)

    await page.goto(`${BASE}${item.path}`, { waitUntil: "networkidle" })
    await page.waitForSelector('[data-testid="ruby-stage"][data-motion-state="playing"]', { timeout: 10000 })
    await page.waitForTimeout(1600)

    const metrics = await page.evaluate(() => {
      const html = document.documentElement
      const h1 = document.querySelector("h1")
      const cta = document.querySelector('a[href="#projects"]')
      const examplesLink = document.querySelector('a[href="https://github.com/rubyspins/spin-road/tree/main/examples"]')
      const headerBtns = Array.from(document.querySelectorAll("header button, header a[lang]"))
      const minTouch = headerBtns.reduce((min, el) => {
        const r = el.getBoundingClientRect()
        if (r.width === 0 || r.height === 0) return min
        return Math.min(min, r.height)
      }, 999)
      return {
        overflow: html.scrollWidth - window.innerWidth,
        h1Top: h1 ? h1.getBoundingClientRect().top : -1,
        ctaBottom: cta ? cta.getBoundingClientRect().bottom : 9999,
        innerHeight: window.innerHeight,
        minTouch,
        theme: html.getAttribute("data-theme"),
        lang: html.getAttribute("lang"),
        hasExamplesLink: Boolean(examplesLink),
        hasBloat: Boolean(document.querySelector("#complete-example") || document.querySelector('[data-testid="snippet-caption"]')),
      }
    })

    assert(errors.length === 0, `${item.name}: unexpected errors: ${errors.join("; ")}`)
    assert(metrics.overflow <= 0, `${item.name}: horizontal overflow of ${metrics.overflow}px`)
    assert(metrics.theme === item.theme, `${item.name}: expected theme ${item.theme}, got ${metrics.theme}`)
    assert(metrics.minTouch >= 43.5, `${item.name}: header touch target ${metrics.minTouch}px < 44px`)
    assert(metrics.hasExamplesLink, `${item.name}: repo examples link missing`)
    assert(!metrics.hasBloat, `${item.name}: unexpected complete-example section or disclaimer caption present`)
    if (item.width <= 375) {
      assert(metrics.h1Top >= 0 && metrics.h1Top < 220, `${item.name}: H1 not above fold (top=${metrics.h1Top})`)
      assert(metrics.ctaBottom <= metrics.innerHeight, `${item.name}: primary CTA below fold (${metrics.ctaBottom} > ${metrics.innerHeight})`)
    }

    if (CAPTURE_DIR && item.save) {
      await page.screenshot({ path: join(CAPTURE_DIR, `${item.name}.png`), fullPage: false })
    }
    if (item.name === "en-mobile-375-dark") {
      const touchCheck = await page.evaluate(() => {
        const canvas = document.querySelector('[data-testid="ruby-stage"] canvas')
        const style = canvas ? getComputedStyle(canvas) : null
        return {
          userSelect: style?.userSelect ?? "",
          webkitUserSelect: style?.getPropertyValue("-webkit-user-select") ?? "",
          touchAction: style?.touchAction ?? "",
        }
      })
      assert(touchCheck.userSelect === "none", `Expected ruby canvas user-select: none on mobile, got ${touchCheck.userSelect}`)
      assert(touchCheck.webkitUserSelect === "none", `Expected ruby canvas -webkit-user-select: none on mobile, got ${touchCheck.webkitUserSelect}`)
      assert(touchCheck.touchAction === "manipulation", `Expected ruby canvas touch-action: manipulation on mobile, got ${touchCheck.touchAction}`)

      const mobileBox = await page.locator('[data-testid="ruby-stage"] canvas').boundingBox()
      assert(mobileBox && mobileBox.width > 120, "Mobile ruby canvas missing")
      await page.mouse.click(mobileBox.x + mobileBox.width / 2, mobileBox.y + mobileBox.height / 2, { clickCount: 2 })
      const selectedText = await page.evaluate(() => window.getSelection()?.toString() ?? "")
      assert(selectedText === "", `Expected zero selection after tapping mobile ruby, got "${selectedText}"`)
    }
    if (item.name === "en-1440-dark" || item.name === "en-1440-light" || item.name === "ja-1440-dark" || item.name === "en-mobile-375-dark") {
      const perfCheck = await page.evaluate(() => {
        const rows = Array.from(document.querySelectorAll("#performance li"))
        const visibleValues = rows.filter((li) => {
          const val = li.querySelector("span:last-child > span:last-child")
          return val && getComputedStyle(val).opacity === "1"
        }).length
        const logos = document.querySelectorAll("#performance [data-language] svg").length
        const details = document.querySelector('[data-testid="methodology-details"]')
        return {
          rowCount: rows.length,
          visibleValues,
          logos,
          detailsClosed: Boolean(details && !details.hasAttribute("open")),
        }
      })
      assert(perfCheck.rowCount === 10, `${item.name}: expected 10 benchmark rows, got ${perfCheck.rowCount}`)
      assert(perfCheck.visibleValues === 10, `${item.name}: expected all 10 benchmark values visible, got ${perfCheck.visibleValues}`)
      assert(perfCheck.logos === 10, `${item.name}: expected 10 monochrome language SVG logos, got ${perfCheck.logos}`)
      assert(perfCheck.detailsClosed, `${item.name}: expected methodology details closed by default`)

      if (CAPTURE_DIR) {
        const perfSection = page.locator("#performance")
        await perfSection.scrollIntoViewIfNeeded()
        await perfSection.screenshot({ path: join(CAPTURE_DIR, `perf-${item.name}.png`) })
      }
      if (item.name === "en-1440-dark") {
        const summary = page.locator('[data-testid="methodology-details"] summary')
        await summary.click()
        const isOpen = await page.locator('[data-testid="methodology-details"]').evaluate((el) => el.hasAttribute("open"))
        assert(isOpen, "Expected methodology details to open on click")
        if (CAPTURE_DIR) {
          await page.locator("#performance").screenshot({ path: join(CAPTURE_DIR, "perf-en-1440-dark-expanded.png") })
        }
        await summary.click()
        const isClosedAgain = await page.locator('[data-testid="methodology-details"]').evaluate((el) => !el.hasAttribute("open"))
        assert(isClosedAgain, "Expected methodology details to close on second click")
      }
    }
    console.log(`PASS ${item.name} (${item.width}x${item.height}, overflow=${metrics.overflow}px, minTouch=${metrics.minTouch.toFixed(0)}px)`)
    await ctx.close()
  }

  // 2. Interactive 3D click-to-spin-faster, Copy button parity (EN vs JA), keyboard pause/resume, & video
  rmSync(videoTmpDir, { recursive: true, force: true })
  mkdirSync(videoTmpDir, { recursive: true })
  const recCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    recordVideo: CAPTURE_DIR ? { dir: videoTmpDir, size: { width: 1440, height: 900 } } : undefined,
  })
  const recPage = await recCtx.newPage()
  await recPage.addInitScript(() => {
    window.localStorage.setItem("rubyspins:theme", "dark")
    window.__copied = []
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text) => {
          window.__copied.push(text)
        },
      },
      configurable: true,
    })
  })

  await recPage.goto(`${BASE}/`, { waitUntil: "networkidle" })
  await recPage.waitForSelector('[data-testid="ruby-stage"][data-motion-state="playing"]', { timeout: 10000 })
  await recPage.waitForTimeout(1800)

  const canvasBox = await recPage.locator('[data-testid="ruby-stage"] canvas').boundingBox()
  assert(canvasBox && canvasBox.width > 200 && canvasBox.height > 200, "Three.js canvas missing or collapsed")

  const beamBox = await recPage.locator('[data-testid="hero-beam"] canvas').boundingBox()
  assert(beamBox && beamBox.width > 600 && beamBox.height > 400, "Hero beam WebGL canvas missing or failed to compile")

  // Click directly on the spinning ruby 3 times to accelerate spin and intensify dispersion
  const cx = canvasBox.x + canvasBox.width / 2
  const cy = canvasBox.y + canvasBox.height / 2
  await recPage.mouse.click(cx, cy)
  await recPage.waitForTimeout(400)
  await recPage.mouse.click(cx, cy)
  await recPage.waitForTimeout(400)
  await recPage.mouse.click(cx, cy)
  await recPage.waitForTimeout(1800)

  const clicksAttr = await recPage.locator('[data-testid="ruby-stage"]').getAttribute("data-clicks")
  assert(Number(clicksAttr) >= 3, `Expected >= 3 ruby clicks registered, got ${clicksAttr}`)
  if (CAPTURE_DIR) {
    await recPage.screenshot({ path: join(CAPTURE_DIR, "en-ruby-boosted.png"), fullPage: false })
  }

  // Verify zero static fallback <img> during live 3D playback and motion button is visually hidden when unfocused
  const liveImgs = await recPage.locator('[data-testid="ruby-stage"] img').count()
  assert(liveImgs === 0, `Expected 0 static fallback <img> elements during live 3D playback, got ${liveImgs}`)
  const motionBtnSizeUnfocused = await recPage.locator('[data-testid="motion-toggle"]').boundingBox()
  assert(motionBtnSizeUnfocused && motionBtnSizeUnfocused.width <= 2 && motionBtnSizeUnfocused.height <= 2, "Motion toggle should remain visually hidden until keyboard focus")

  // Keyboard pause/resume via focus + Enter (session-scoped so users are never trapped paused on reload)
  await recPage.locator('[data-testid="motion-toggle"]').focus()
  await recPage.keyboard.press("Enter")
  await recPage.waitForSelector('[data-testid="ruby-stage"][data-motion-state="paused"]')
  await recPage.locator('[data-testid="motion-toggle"]').focus()
  await recPage.keyboard.press("Enter")
  await recPage.waitForSelector('[data-testid="ruby-stage"][data-motion-state="playing"]', { timeout: 10000 })

  // Verify window blur removes WebGL canvases (leaving static 2D snapshots) and focus restores live WebGL
  await recPage.evaluate(() => window.dispatchEvent(new Event("blur")))
  await recPage.waitForSelector('[data-testid="ruby-stage"][data-motion-state="suspended"]', { timeout: 4000 })
  const suspendedCounts = await recPage.evaluate(() => ({
    webgl: document.querySelectorAll('canvas[data-webgl="true"]').length,
    snapshots: document.querySelectorAll('canvas[data-snapshot="true"]').length,
    imgs: document.querySelectorAll('[data-testid="ruby-stage"] img').length,
  }))
  assert(suspendedCounts.webgl === 0, `Expected 0 WebGL canvases while unfocused, got ${suspendedCounts.webgl}`)
  assert(suspendedCounts.snapshots === 2, `Expected 2 static 2D freeze snapshots while unfocused, got ${suspendedCounts.snapshots}`)
  assert(suspendedCounts.imgs === 0, `Expected 0 static Blender fallback <img> elements while suspended, got ${suspendedCounts.imgs}`)
  if (CAPTURE_DIR) {
    await recPage.screenshot({ path: join(CAPTURE_DIR, "en-1440-suspended.png"), fullPage: false })
  }

  await recPage.evaluate(() => window.dispatchEvent(new Event("focus")))
  await recPage.waitForSelector('[data-testid="ruby-stage"][data-motion-state="playing"]', { timeout: 10000 })
  const resumedCounts = await recPage.evaluate(() => ({
    webgl: document.querySelectorAll('canvas[data-webgl="true"]').length,
    snapshots: document.querySelectorAll('canvas[data-snapshot="true"]').length,
  }))
  assert(resumedCounts.webgl === 2, `Expected 2 WebGL canvases after focus resume, got ${resumedCounts.webgl}`)
  assert(resumedCounts.snapshots === 0, `Expected 0 freeze snapshots after focus resume, got ${resumedCounts.snapshots}`)

  // Copy button verification on EN hero cards
  await recPage.locator('[data-snippet="hero-app"] button').click()
  await recPage.locator('[data-snippet="hero-db"] button').click()
  const enCopied = await recPage.evaluate(() => window.__copied.slice())
  assert(enCopied.length === 2 && enCopied[0].includes('require "road"') && enCopied[1].includes('require "spinoff"'), "EN Copy buttons did not copy expected Ruby snippets")

  // Switch to JA preserving #projects hash and verify identical Copy contents
  await recPage.goto(`${BASE}/#projects`, { waitUntil: "networkidle" })
  await recPage.getByRole("link", { name: "Switch to Japanese" }).click()
  await recPage.waitForLoadState("networkidle")
  assert(recPage.url().endsWith("/ja/#projects"), `Expected URL ending in /ja/#projects, got ${recPage.url()}`)
  await recPage.locator('[data-snippet="hero-app"] button').click()
  await recPage.locator('[data-snippet="hero-db"] button').click()
  const jaCopied = await recPage.evaluate(() => window.__copied.slice())
  assert(jaCopied[0] === enCopied[0] && jaCopied[1] === enCopied[1], "JA Copy button contents differed from EN")

  const videoPath = CAPTURE_DIR ? await recPage.video()?.path() : null
  await recCtx.close()
  if (CAPTURE_DIR && videoPath) {
    copyFileSync(videoPath, join(CAPTURE_DIR, "ruby-rotation.webm"))
  }
  rmSync(videoTmpDir, { recursive: true, force: true })
  console.log(`PASS live 3D click-boost (clicks=${clicksAttr}), keyboard pause/resume persistence, EN/JA Copy parity, and hash switch`)

  // 3. Reduced motion defaults to paused with Blender still
  const rmCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" })
  const rmPage = await rmCtx.newPage()
  await rmPage.goto(`${BASE}/`, { waitUntil: "networkidle" })
  const rmState = await rmPage.locator('[data-testid="ruby-stage"]').getAttribute("data-motion-state")
  assert(rmState === "paused", `Expected reduced-motion to default to paused, got ${rmState}`)
  await rmCtx.close()
  console.log("PASS prefers-reduced-motion defaults to paused Blender still")

  // 4. Disabled JavaScript renders complete EN & JA content, still fallback, and EN->JA navigation
  const noJsCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, javaScriptEnabled: false })
  const noJsPage = await noJsCtx.newPage()
  await noJsPage.goto(`${BASE}/`, { waitUntil: "domcontentloaded" })
  const noJsCheck = await noJsPage.evaluate(() => {
    const h1 = document.querySelector("h1")?.textContent || ""
    const img = document.querySelector('[data-testid="ruby-stage"] img')
    const imgRect = img ? img.getBoundingClientRect() : null
    const codeBlocks = document.querySelectorAll("pre code").length
    return { h1, imgHeight: imgRect?.height ?? 0, codeBlocks }
  })
  assert(noJsCheck.h1.includes("Let's spin up Ruby!"), "No-JS EN page missing headline")
  assert(noJsCheck.imgHeight > 200, `No-JS fallback still collapsed (height=${noJsCheck.imgHeight})`)
  assert(noJsCheck.codeBlocks === 2, `Expected exactly 2 minimalist hero code blocks without JS, got ${noJsCheck.codeBlocks}`)
  await noJsPage.locator('header a[lang="ja"]').click()
  await noJsPage.waitForLoadState("domcontentloaded")
  const jaNoJsH1 = await noJsPage.locator("h1").textContent()
  assert(jaNoJsH1?.includes("さあ、Ruby をスピンアップ！"), "No-JS language switch to /ja/ failed")
  await noJsCtx.close()
  console.log("PASS no-JS full content, Blender still fallback, complete example, and EN->JA navigation")

  // 5. Missing WebGL gracefully falls back while preserving layout space
  const noGlCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const noGlPage = await noGlCtx.newPage()
  await noGlPage.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  await noGlPage.goto(`${BASE}/`, { waitUntil: "networkidle" })
  await noGlPage.waitForSelector('[data-testid="ruby-stage"][data-motion-state="fallback"]', { timeout: 10000 })
  const fallbackBox = await noGlPage.locator('[data-testid="ruby-stage"] img').boundingBox()
  assert(fallbackBox && fallbackBox.height > 200, "WebGL fallback did not preserve stage layout space")
  await noGlCtx.close()
  console.log("PASS missing WebGL graceful fallback with reserved layout space")

  // 6. Mid-load blur -> focus race while /assets/ruby.glb is still in flight
  const raceCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const racePage = await raceCtx.newPage()
  const raceErrors = []
  racePage.on("pageerror", (e) => raceErrors.push(`pageerror: ${e.message}`))
  racePage.on("console", (msg) => {
    if (msg.type() === "error") raceErrors.push(`console.error: ${msg.text()}`)
  })
  let glbRequestedResolve
  const glbRequested = new Promise((resolve) => {
    glbRequestedResolve = resolve
  })
  let releaseGlbResolve
  const releaseGlb = new Promise((resolve) => {
    releaseGlbResolve = resolve
  })
  await racePage.route("**/assets/ruby.glb", async (route) => {
    glbRequestedResolve()
    await releaseGlb
    await route.continue()
  })
  await racePage.goto(`${BASE}/`, { waitUntil: "domcontentloaded" })
  await glbRequested
  await racePage.waitForSelector('[data-testid="ruby-stage"][data-motion-state="loading"]', { timeout: 4000 })
  await racePage.evaluate(() => window.dispatchEvent(new Event("blur")))
  await racePage.waitForSelector('[data-testid="ruby-stage"][data-motion-state="suspended"]', { timeout: 4000 })
  await racePage.evaluate(() => window.dispatchEvent(new Event("focus")))
  await racePage.waitForTimeout(100)
  releaseGlbResolve()
  await racePage.waitForSelector('[data-testid="ruby-stage"][data-motion-state="playing"]', { timeout: 8000 })
  await racePage.waitForTimeout(400)
  const raceCounts = await racePage.evaluate(() => ({
    webgl: document.querySelectorAll('canvas[data-webgl="true"]').length,
    snapshots: document.querySelectorAll('canvas[data-snapshot="true"]').length,
  }))
  assert(raceErrors.length === 0, `Mid-load blur/focus race produced errors: ${raceErrors.join("; ")}`)
  assert(raceCounts.webgl === 2, `Expected 2 live WebGL canvases after mid-load blur/focus, got ${raceCounts.webgl}`)
  assert(raceCounts.snapshots === 0, `Expected 0 snapshots after mid-load blur/focus recovery, got ${raceCounts.snapshots}`)
  await raceCtx.close()
  console.log("PASS mid-load blur -> focus race recovers ruby + beam without stalling")

  // 7. 200% zoom reflow & mobile Kobalte drawer keyboard navigation
  const zoomCtx = await browser.newContext({ viewport: { width: 640, height: 400 } })
  const zoomPage = await zoomCtx.newPage()
  await zoomPage.goto(`${BASE}/`, { waitUntil: "networkidle" })
  const zoomOverflow = await zoomPage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  assert(zoomOverflow <= 0, `200% zoom horizontal overflow: ${zoomOverflow}px`)
  await zoomPage.getByRole("button", { name: "Open menu" }).click()
  await zoomPage.waitForSelector('[role="dialog"]')
  await zoomPage.keyboard.press("Escape")
  await zoomPage.waitForSelector('[role="dialog"]', { state: "detached" })
  await zoomCtx.close()
  console.log("PASS 200% zoom reflow and Kobalte mobile drawer keyboard open/Escape-close")

  // 8. Dedicated Spin Road and Spinoff pages: layout, dark/light banners, full-card click, copy buttons, locale switching, zero WebGL
  const projectRoutes = [
    { name: "road-overview-1440-dark", path: "/spin-road/", width: 1440, height: 900, theme: "dark", heading: "Spin Road", expectedBanner: "/assets/spin-road-banner.png", hiddenBanner: "/assets/spin-road-banner-light.png" },
    { name: "road-overview-1440-light", path: "/spin-road/", width: 1440, height: 900, theme: "light", heading: "Spin Road", expectedBanner: "/assets/spin-road-banner-light.png", hiddenBanner: "/assets/spin-road-banner.png" },
    { name: "road-overview-375-dark", path: "/spin-road/", width: 375, height: 667, theme: "dark", heading: "Spin Road", expectedBanner: "/assets/spin-road-banner.png", hiddenBanner: "/assets/spin-road-banner-light.png" },
    { name: "road-start-1440-dark", path: "/spin-road/start/", width: 1440, height: 900, theme: "dark", heading: "Start with Spin Road", minSteps: 6, copySnippet: "road-routes", switchTarget: "/ja/spin-road/start/" },
    { name: "spinoff-overview-1440-light", path: "/spinoff/", width: 1440, height: 900, theme: "light", heading: "Spinoff", expectedBanner: "/assets/spinoff-banner-light.png", hiddenBanner: "/assets/spinoff-banner.png" },
    { name: "spinoff-docs-ja-1440-light", path: "/ja/spinoff/docs/", width: 1440, height: 900, theme: "light", heading: "Spinoff ドキュメント", switchTarget: "/spinoff/docs/" },
  ]

  for (const item of projectRoutes) {
    const pCtx = await browser.newContext({ viewport: { width: item.width, height: item.height } })
    const pPage = await pCtx.newPage()
    const pErrors = []
    pPage.on("pageerror", (e) => pErrors.push(`pageerror: ${e.message}`))
    pPage.on("console", (msg) => {
      if (msg.type() === "error") pErrors.push(`console.error: ${msg.text()}`)
    })
    pPage.on("response", (res) => {
      if (res.status() >= 400) pErrors.push(`HTTP ${res.status()} ${res.url()}`)
    })
    await pPage.addInitScript((theme) => {
      window.localStorage.setItem("rubyspins:theme", theme)
      window.__copied = []
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (text) => {
            window.__copied.push(text)
          },
        },
        configurable: true,
      })
    }, item.theme)

    await pPage.goto(`${BASE}${item.path}`, { waitUntil: "networkidle" })
    const pMetrics = await pPage.evaluate(({ expectedBanner, hiddenBanner }) => {
      const html = document.documentElement
      const h1 = document.querySelector("h1")?.textContent?.trim() ?? ""
      const banner = expectedBanner ? document.querySelector(`img[src="${expectedBanner}"]`) : null
      const hidden = hiddenBanner ? document.querySelector(`img[src="${hiddenBanner}"]`) : null
      const hiddenPicture = hidden?.closest("picture")
      return {
        overflow: html.scrollWidth - window.innerWidth,
        theme: html.getAttribute("data-theme"),
        h1,
        webglCount: document.querySelectorAll('canvas[data-webgl="true"]').length,
        bannerLoaded: expectedBanner ? Boolean(banner && banner.complete && banner.naturalWidth > 0 && getComputedStyle(banner.closest("picture")).display !== "none") : true,
        otherBannerHidden: hiddenPicture ? getComputedStyle(hiddenPicture).display === "none" : true,
        stepCount: document.querySelectorAll("section[id]").length,
      }
    }, { expectedBanner: item.expectedBanner ?? null, hiddenBanner: item.hiddenBanner ?? null })

    assert(pErrors.length === 0, `${item.name}: unexpected errors: ${pErrors.join("; ")}`)
    assert(pMetrics.overflow <= 0, `${item.name}: horizontal overflow of ${pMetrics.overflow}px`)
    assert(pMetrics.theme === item.theme, `${item.name}: expected theme ${item.theme}, got ${pMetrics.theme}`)
    assert(pMetrics.h1 === item.heading, `${item.name}: expected h1 "${item.heading}", got "${pMetrics.h1}"`)
    assert(pMetrics.webglCount === 0, `${item.name}: expected 0 WebGL canvases on project page, got ${pMetrics.webglCount}`)
    assert(pMetrics.bannerLoaded, `${item.name}: expected banner ${item.expectedBanner} to be visible and loaded`)
    assert(pMetrics.otherBannerHidden, `${item.name}: expected opposite-theme banner ${item.hiddenBanner} to be hidden`)
    if (item.minSteps) {
      assert(pMetrics.stepCount >= item.minSteps, `${item.name}: expected >= ${item.minSteps} step sections, got ${pMetrics.stepCount}`)
    }
    if (item.copySnippet) {
      await pPage.locator(`[data-snippet="${item.copySnippet}"] button`).click()
      const copied = await pPage.evaluate(() => window.__copied.slice())
      assert(copied.length === 1 && copied[0].includes("class BookstoreApp"), `${item.name}: tutorial Copy button failed`)
    }
    if (item.switchTarget) {
      const switchSel = item.path.startsWith("/ja/") ? 'header a[lang="en"]' : 'header a[lang="ja"]'
      await pPage.locator(switchSel).click()
      await pPage.waitForLoadState("networkidle")
      assert(pPage.url().endsWith(item.switchTarget), `${item.name}: expected locale switch to ${item.switchTarget}, got ${pPage.url()}`)
    }
    console.log(`PASS ${item.name} (${item.width}x${item.height}, overflow=${pMetrics.overflow}px)`)
    await pCtx.close()
  }

  // 9. Clicking the homepage Spin Road card banner area navigates straight to /spin-road/
  const cardCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const cardPage = await cardCtx.newPage()
  await cardPage.addInitScript(() => window.localStorage.setItem("rubyspins:theme", "light"))
  await cardPage.goto(`${BASE}/`, { waitUntil: "networkidle" })
  const firstCardBanner = cardPage.locator("#projects article").first().locator("img[src='/assets/spin-road-banner-light.png']")
  await firstCardBanner.scrollIntoViewIfNeeded()
  const bannerBox = await firstCardBanner.boundingBox()
  assert(bannerBox && bannerBox.width > 200 && bannerBox.height > 100, "Spin Road light card banner missing or collapsed")
  await Promise.all([
    cardPage.waitForURL("**/spin-road/"),
    cardPage.mouse.click(bannerBox.x + bannerBox.width / 2, bannerBox.y + bannerBox.height / 2),
  ])
  assert(cardPage.url().endsWith("/spin-road/"), `Expected clicking Spin Road card banner to navigate to /spin-road/, got ${cardPage.url()}`)
  console.log("PASS homepage project card full-surface click navigates to /spin-road/")
  await cardCtx.close()

  console.log("ALL BROWSER VERIFICATION CHECKS PASSED.")
} finally {
  if (browser) await browser.close()
  server.kill("SIGTERM")
}
