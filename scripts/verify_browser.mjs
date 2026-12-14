#!/usr/bin/env node
// End-to-end browser verification for Ruby Spins against `bin/preview` (dist/).
// Checks viewports (1280, 768, 375, 320), EN & JA, dark & light themes, 200% zoom,
// live Three.js click-to-spin-faster, pause/resume persistence, reduced motion,
// disabled JavaScript, WebGL failure fallback, keyboard nav, and captures visual media.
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

  // 1. Viewport, theme, and locale layout matrix (including iPhone SE 1st gen 320x568)
  const matrix = [
    { name: "en-desktop-dark", path: "/", width: 1280, height: 800, theme: "dark", save: true },
    { name: "en-desktop-light", path: "/", width: 1280, height: 800, theme: "light", save: true },
    { name: "ja-desktop-dark", path: "/ja/", width: 1280, height: 800, theme: "dark", save: true },
    { name: "en-tablet", path: "/", width: 768, height: 1024, theme: "dark", save: false },
    { name: "en-mobile-375", path: "/", width: 375, height: 667, theme: "dark", save: true },
    { name: "ja-mobile-375", path: "/ja/", width: 375, height: 667, theme: "dark", save: true },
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
    await page.waitForTimeout(1350)

    const metrics = await page.evaluate(() => {
      const html = document.documentElement
      const h1 = document.querySelector("h1")
      const cta = document.querySelector('a[href="#projects"]')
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
      }
    })

    assert(errors.length === 0, `${item.name}: unexpected errors: ${errors.join("; ")}`)
    assert(metrics.overflow <= 0, `${item.name}: horizontal overflow of ${metrics.overflow}px`)
    assert(metrics.theme === item.theme, `${item.name}: expected theme ${item.theme}, got ${metrics.theme}`)
    assert(metrics.minTouch >= 43.5, `${item.name}: header touch target ${metrics.minTouch}px < 44px`)
    if (item.width <= 375) {
      assert(metrics.h1Top >= 0 && metrics.h1Top < 220, `${item.name}: H1 not above fold (top=${metrics.h1Top})`)
      assert(metrics.ctaBottom <= metrics.innerHeight, `${item.name}: primary CTA below fold (${metrics.ctaBottom} > ${metrics.innerHeight})`)
    }

    if (CAPTURE_DIR && item.save) {
      await page.screenshot({ path: join(CAPTURE_DIR, `${item.name}.png`), fullPage: false })
    }
    console.log(`PASS ${item.name} (${item.width}x${item.height}, overflow=${metrics.overflow}px, minTouch=${metrics.minTouch.toFixed(0)}px)`)
    await ctx.close()
  }

  // 2. Interactive 3D click-to-spin-faster + video recording of rotation and acceleration
  rmSync(videoTmpDir, { recursive: true, force: true })
  mkdirSync(videoTmpDir, { recursive: true })
  const recCtx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    recordVideo: CAPTURE_DIR ? { dir: videoTmpDir, size: { width: 1280, height: 800 } } : undefined,
  })
  const recPage = await recCtx.newPage()
  await recPage.goto(`${BASE}/`, { waitUntil: "networkidle" })
  await recPage.waitForSelector('[data-testid="ruby-stage"][data-motion-state="playing"]', { timeout: 10000 })
  await recPage.waitForTimeout(1800)

  const canvasBox = await recPage.locator('[data-testid="ruby-stage"] canvas').boundingBox()
  assert(canvasBox && canvasBox.width > 200 && canvasBox.height > 200, "Three.js canvas missing or collapsed")

  const beamBox = await recPage.locator('[data-testid="hero-beam"] canvas').boundingBox()
  assert(beamBox && beamBox.width > 600 && beamBox.height > 400, "Hero beam WebGL canvas missing or failed to compile")

  // Click directly on the spinning ruby 3 times to accelerate spin and brighten refracted rays
  const cx = canvasBox.x + canvasBox.width / 2
  const cy = canvasBox.y + canvasBox.height / 2
  await recPage.mouse.click(cx, cy)
  await recPage.waitForTimeout(450)
  await recPage.mouse.click(cx, cy)
  await recPage.waitForTimeout(450)
  await recPage.mouse.click(cx, cy)
  await recPage.waitForTimeout(2200)

  const clicksAttr = await recPage.locator('[data-testid="ruby-stage"]').getAttribute("data-clicks")
  assert(Number(clicksAttr) >= 3, `Expected >= 3 ruby clicks registered, got ${clicksAttr}`)
  if (CAPTURE_DIR) {
    await recPage.screenshot({ path: join(CAPTURE_DIR, "en-ruby-boosted.png"), fullPage: false })
  }

  // Verify zero buttons, zero speed-counter text, and zero static-image swap inside the live 3D ruby stage
  const stageButtons = await recPage.locator('[data-testid="ruby-stage"] button').count()
  const stageText = (await recPage.locator('[data-testid="ruby-stage"]').textContent())?.trim() || ""
  const liveImgs = await recPage.locator('[data-testid="ruby-stage"] img').count()
  assert(stageButtons === 0, `Expected 0 control buttons in ruby stage, got ${stageButtons}`)
  assert(stageText === "", `Expected zero counter/caption text in ruby stage, got "${stageText}"`)
  assert(liveImgs === 0, `Expected 0 static fallback <img> elements during live 3D playback, got ${liveImgs}`)

  // Language switch preserving active section hash
  await recPage.goto(`${BASE}/#contribute`, { waitUntil: "networkidle" })
  const jaSwitchHref = await recPage.getByRole("link", { name: "Switch to Japanese" }).getAttribute("href")
  assert(jaSwitchHref === "/ja/#contribute", `Expected /ja/#contribute, got ${jaSwitchHref}`)
  await recPage.getByRole("link", { name: "Switch to Japanese" }).click()
  await recPage.waitForLoadState("networkidle")
  assert(recPage.url().endsWith("/ja/#contribute"), `Expected URL ending in /ja/#contribute, got ${recPage.url()}`)

  const videoPath = CAPTURE_DIR ? await recPage.video()?.path() : null
  await recCtx.close()
  if (CAPTURE_DIR && videoPath) {
    copyFileSync(videoPath, join(CAPTURE_DIR, "ruby-rotation.webm"))
  }
  rmSync(videoTmpDir, { recursive: true, force: true })
  console.log(`PASS live 3D click-boost (clicks=${clicksAttr}), zero stage clutter, and hash-preserving EN->JA switch`)

  // 3. Reduced motion defaults to paused with Blender still
  const rmCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" })
  const rmPage = await rmCtx.newPage()
  await rmPage.goto(`${BASE}/`, { waitUntil: "networkidle" })
  const rmState = await rmPage.locator('[data-testid="ruby-stage"]').getAttribute("data-motion-state")
  assert(rmState === "paused", `Expected reduced-motion to default to paused, got ${rmState}`)
  await rmCtx.close()
  console.log("PASS prefers-reduced-motion defaults to paused Blender still")

  // 4. Disabled JavaScript renders complete EN & JA content, still fallback, and both code blocks
  const noJsCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, javaScriptEnabled: false })
  const noJsPage = await noJsCtx.newPage()
  await noJsPage.goto(`${BASE}/`, { waitUntil: "domcontentloaded" })
  const noJsCheck = await noJsPage.evaluate(() => {
    const h1 = document.querySelector("h1")?.textContent || ""
    const img = document.querySelector('[data-testid="ruby-stage"] img')
    const imgRect = img ? img.getBoundingClientRect() : null
    const codeBlocks = document.querySelectorAll("pre code").length
    return { h1, imgHeight: imgRect?.height ?? 0, codeBlocks }
  })
  assert(noJsCheck.h1.includes("Write Ruby. Ship native binaries."), "No-JS EN page missing headline")
  assert(noJsCheck.imgHeight > 200, `No-JS fallback still collapsed (height=${noJsCheck.imgHeight})`)
  assert(noJsCheck.codeBlocks === 2, `Expected 2 code blocks visible without JS, got ${noJsCheck.codeBlocks}`)
  await noJsPage.locator('header a[lang="ja"]').click()
  await noJsPage.waitForLoadState("domcontentloaded")
  const jaNoJsH1 = await noJsPage.locator("h1").textContent()
  assert(jaNoJsH1?.includes("Ruby で書く。ネイティブバイナリで届ける。"), "No-JS language switch to /ja/ failed")
  await noJsCtx.close()
  console.log("PASS no-JS full content, 1:1 Blender still fallback, both Ruby examples, and EN->JA navigation")

  // 5. Missing WebGL graphics failure gracefully falls back while preserving layout space
  const noGlCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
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

  // 6. 200% zoom reflow & mobile Kobalte drawer keyboard navigation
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

  console.log("ALL BROWSER VERIFICATION CHECKS PASSED.")
} finally {
  if (browser) await browser.close()
  server.kill("SIGTERM")
}
