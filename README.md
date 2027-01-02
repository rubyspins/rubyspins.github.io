# Ruby Spins Website (`rubyspins.github.io`)

Bilingual (English `/` and Japanese `/ja/`) static website for **Ruby Spins**, the independent maintainers of **Spin Road** (`gem "spin-road"`, `require "road"`) and **Spinoff** (`gem "spin-off"`, `require "spinoff"`).

Built with **Civet**, **Solid 2.0**, **Kobalte**, **CSS Modules in indented Sass**, **Three.js**, and a **Blender 5.2** parametric 3D cut-ruby pipeline, statically prerendered so all essential content, navigation, language switching, and the studio ruby still work even with JavaScript disabled.

## Local Commands

```sh
pnpm install        # install dependencies (pnpm 12+)
bin/build           # production Vite build + static EN (/) and JA (/ja/) prerender -> dist/
bin/test            # clint + typecheck + vitest + build + dist anchor/asset/hygiene verification
bin/preview         # serve dist/ at http://127.0.0.1:4173 the way Cloudflare does
bin/preview-deploy my-draft  # build and put a draft online at its own link
pnpm run dev        # live Vite dev server at http://127.0.0.1:4173
```

## Updating Content, Links, and Versions

- **External links:** Manage repository, docs, examples, and ecosystem URLs in `src/data/links.civet` (`REPO_ORG = "rubyspins"`).
- **Gem versions:** `src/data/releases.json` is generated from RubyGems: run `pnpm run sync:releases`. The `Sync gem releases` workflow does this every hour, opens a PR and merges it once CI passes, syncing again if a gem is released meanwhile; CI fails while the file is behind. A sync PR stays open when a new gem or changed features need EN/JA copy.
- **Spinel pin & runtime matrix:** Update `src/data/versions.civet`.
- **Code snippets & report templates:** Edit `src/data/codeExamples.civet`.
- **English & Japanese copy:** Edit `src/i18n/en.civet` and `src/i18n/ja.civet` together (`SiteCopy` typechecks key parity).

- **Guides and API reference:** Guides are each gem's own `docs/*.md`, listed in `src/data/guides.civet`. The API reference is RDoc output shown in the site's own layout (needs Ruby and `bundle install`). Both are built from the release tags in `src/data/versions.civet` and `src/data/apiGems.civet`. To preview unreleased docs, point `ROAD_DOCS` or `SPINOFF_DOCS` at a checkout and run `bin/build`.

## Writing a Blog Post

`bin/new-post my-slug` makes `content/blog/DATE-my-slug/` with `en.md` and `ja.md`. Write both; no code changes are needed.

- Front matter: `title`, `description`, and if you like `image` (1200×630 for link previews, in `public/assets/blog/`) and `author`.
- The post opens with `video` (a YouTube link) or, without one, `cover` (a picture, described in `coverAlt`).
- `unlisted: true` in both files builds the post at `/blog/my-slug/` but keeps it out of the menu, list, feed and sitemap, and asks search engines not to index it. The text is still public in this repository. Remove the line to publish.
- `/blog/`, its Atom feed and the menu link appear once a post is listed.
- Likes and comments use [giscus](https://giscus.app), which keeps them in this repository's Discussions (`src/data/blog.civet`).
- A `bars` code block draws a small graph: a caption, then lines like `Rust: 0.32 s`. Start a line with `* ` to make it stand out. A `big` block shows its first line large and explains it with the second. A Ruby block that starts with ` ```ruby line=3 ` marks its third line.
- `contents: true` lists the `##` sections beside the text on wide windows.
- `### ` right under `## ` is a subtitle. `> ` is a pull quote; a second paragraph in it names the speaker.
- Posts are built by `bin/build`; see them with `bin/preview`, not `pnpm run dev`. To share a draft, run `bin/preview-deploy my-slug`.

## Regenerating the 3D Cut Ruby & Stills (Blender)

The Three.js model (`public/assets/ruby.glb`), static still fallback (`public/assets/ruby-still.webp` and `.png`), and social card (`public/assets/og-card.png`) are generated from the exact same 57-facet cut-ruby geometry by `scripts/blender/build_ruby.py`.

Generated assets are committed in `public/assets/`, so normal `bin/build` and CI runs do **not** require Blender. To regenerate them locally (Blender 5.2+):

```sh
pnpm run assets:ruby
```

## Publishing

Merging to `main` deploys the site to Cloudflare. See [docs/publishing.md](docs/publishing.md) for drafts, the domain and going back.

## License

MIT — see [LICENSE](LICENSE).
