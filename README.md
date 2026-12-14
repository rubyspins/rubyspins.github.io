# Ruby Spins Website (`rubyspins.github.io`)

Bilingual (English `/` and Japanese `/ja/`) static website for **Ruby Spins**, the independent maintainers of **Road** (`gem "road"`) and **Spinoff** (`gem "spin-off"`, `require "spinoff"`).

Built with **Civet**, **Solid 2.0**, **Kobalte**, **CSS Modules in indented Sass**, **Three.js**, and a **Blender 5.2** parametric 3D cut-ruby pipeline, statically prerendered so all essential content, navigation, language switching, and the studio ruby still work even with JavaScript disabled.

## Local Commands

```sh
pnpm install        # install dependencies (pnpm 12+)
bin/build           # production Vite build + static EN (/) and JA (/ja/) prerender -> dist/
bin/test            # clint + typecheck + vitest + build + dist anchor/asset/hygiene verification
bin/preview         # serve dist/ locally at http://127.0.0.1:4173 (supports / and /ja/)
pnpm run dev        # live Vite dev server at http://127.0.0.1:4173
```

## Updating Content, Links, and Versions

- **Repository transfer (single-file edit):** Update `REPO_ORG` in `src/data/links.civet` (currently `"shogi-dojo"`) once `road` and `spinoff` transfer to `rubyspins`. Every repo, doc, contract, issue, security, and changelog URL updates automatically.
- **Tested versions & Spinel pin:** Update `src/data/versions.civet`. Code examples and runtime matrix entries read from it.
- **Code snippets & report templates:** Edit `src/data/codeExamples.civet`.
- **English & Japanese copy:** Edit `src/i18n/en.civet` and `src/i18n/ja.civet` together (`SiteCopy` typechecks key parity).

## Regenerating the 3D Cut Ruby & Stills (Blender)

The Three.js model (`public/assets/ruby.glb`), static still fallback (`public/assets/ruby-still.webp` and `.png`), and social card (`public/assets/og-card.png`) are generated from the exact same 57-facet cut-ruby geometry by `scripts/blender/build_ruby.py`.

Generated assets are committed in `public/assets/`, so normal `bin/build` and CI runs do **not** require Blender. To regenerate them locally (Blender 5.2+):

```sh
pnpm run assets:ruby
```

## Publishing & Domain Setup

See [docs/publishing.md](docs/publishing.md) for the GitHub Pages deployment guide, `rubyspins.org` domain verification, HTTPS, rollback steps, and the owner launch checklist. Publishing is intentionally left disabled until owner approval.

## License

MIT — see [LICENSE](LICENSE).
