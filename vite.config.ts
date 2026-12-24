import { readdirSync, readFileSync } from "node:fs"
import { defineConfig } from "vitest/config"
import solid from "@solidjs/vite-plugin"
import civet from "@danielx/civet/vite"
import civetConfig from "./civetconfig.json" with { type: "json" }
import { cssModules } from "./src/styles/cssModules.ts"

// The Blog link appears in the menu once a post is listed.
const blogListed = readdirSync("content/blog").some(
  (dir) => !/^unlisted: true$/m.test(readFileSync(`content/blog/${dir}/en.md`, "utf8").split("\n---")[0]!),
)

export default defineConfig({
  define: { __BLOG_LISTED__: JSON.stringify(blogListed) },
  server: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
  },
  css: {
    modules: cssModules,
  },
  plugins: [
    civet({ ts: "preserve", parseOptions: civetConfig.parseOptions }),
    solid(),
  ],
  build: {
    target: ["es2020", "safari15"],
    cssCodeSplit: false,
  },
  test: {
    environment: "happy-dom",
    include: ["tests/**/*.test.civet"],
    setupFiles: ["tests/setup.civet"],
  },
})
