# Publishing & Operations Guide

Publishing is intentionally left disabled until owner approval. This document describes how to push the repository, enable GitHub Pages, attach `rubyspins.org`, and roll back safely.

## 1. Repository & Branch Setup

1. Create the repository `rubyspins/rubyspins.github.io` in the `rubyspins` GitHub organization.
2. Push `main` (and merge the reviewed website branch):
   ```sh
   git remote add origin git@github.com:rubyspins/rubyspins.github.io.git
   git push -u origin main
   ```
3. Confirm CI (`.github/workflows/ci.yml`) is green on `main` (`clint`, `typecheck`, `vitest`, `build`, `verify:dist`).

## 2. Enabling GitHub Pages (GitHub Actions Source)

1. In repository **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**.
2. Add a Pages deployment workflow (or enable a dedicated `pages.yml` workflow) that runs `pnpm install --frozen-lockfile && pnpm run check` and uploads `./dist` via `actions/upload-pages-artifact@v3` and `actions/deploy-pages@v4`.
3. Wait for the deployment job to finish and verify `https://rubyspins.github.io/` and `https://rubyspins.github.io/ja/`.

## 3. Custom Domain (`rubyspins.org`) & HTTPS

1. **Verify the domain at the organization level first** (GitHub Organization Settings → Pages → Verified domains) by adding the GitHub TXT verification record at your DNS registrar. **Retain the TXT record** after verification to prevent domain takeover.
2. Configure apex DNS `A` records (and `AAAA` records for IPv6) pointing to GitHub Pages' documented IPs, plus a `CNAME` for `www` pointing to `rubyspins.github.io.`.
3. In repository **Settings → Pages → Custom domain**, enter `rubyspins.org` and save. Wait for DNS check + TLS certificate provisioning.
4. Enable **Enforce HTTPS**.
5. Verify signed out:
   - `https://rubyspins.org/` (200, `<html lang="en">`)
   - `https://rubyspins.org/ja/` (200, `<html lang="ja">`)
   - `http://rubyspins.org/` and `https://www.rubyspins.org/` redirect to `https://rubyspins.org/`.

## 4. Rollback Procedure

- **Content or build regression:** Revert the offending commit on `main` (`git revert <sha>`) and push; the Pages deployment workflow rebuilds and republishes the previous `dist/` cleanly within ~1–2 minutes.
- **Emergency unpublish:** Remove the custom domain in **Settings → Pages** (keeping the org domain verification TXT record intact) or disable Pages deployment until resolved.

## 5. Owner Launch Checklist

- [ ] Confirm `rubyspins` org owners, 2FA, and base permissions (`none`).
- [ ] Review all copy in `src/i18n/en.civet` and `src/i18n/ja.civet` (no unsupported 1.0, benchmark, or production claims).
- [ ] Run `bin/test` cleanly from a fresh checkout.
- [ ] Confirm all external links in `src/data/links.civet` resolve signed out (update `REPO_ORG` from `"shogi-dojo"` to `"rubyspins"` once `road` and `spinoff` have transferred).
- [ ] Confirm `rubyspins.org` registrar ownership, auto-renew, and GitHub org TXT verification record.
- [ ] Enable GitHub Pages deployment, attach `rubyspins.org`, enable Enforce HTTPS, and verify `/` and `/ja/` on desktop and mobile.
