# Publishing

rubyspins.org is a static site on [Cloudflare Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/): the files in `dist/`, with no Worker code. The Worker is `rubyspins-org` (`wrangler.jsonc`).

## Drafts

```sh
pnpm exec wrangler login   # once
bin/preview-deploy my-draft
```

This builds the site and prints a link of its own for `my-draft`. Running it again updates that link. Drafts don't replace each other, and production never changes. Anyone with the link can open it; search engines are told not to index it. Cloudflare keeps the 100 most recently updated drafts. To remove one: `pnpm exec wrangler preview delete --name my-draft`.

## Production

Merging to `main` runs `.github/workflows/pages.yml`: `bin/test`, then an upload of the same `dist/`. The hourly gem sync merges its own PR, so it deploys the same way.

The upload needs two repository settings:

- Secret `CLOUDFLARE_API_TOKEN`: an account API token with the `Editor` role on the `rubyspins-org` Worker only. Pull requests from forks can't reach it.
- Variable `CLOUDFLARE_ACCOUNT_ID`.

## Domain

- `rubyspins.org` is a Custom Domain of the Worker, attached in the Cloudflare dashboard.
- `www` is a proxied DNS record. A redirect rule sends `www` and plain http to `https://rubyspins.org`, keeping the path and query.
- `subscribe` and the mail records belong to other services. Leave them alone.

## Going back

- **Bad content:** revert the commit on `main`, or run `pnpm exec wrangler rollback` for an instant fix.
- **Cloudflare itself:** GitHub Pages still gets every deploy. Remove the Custom Domain and the redirect rule, then put back these DNS records, all "DNS only":
  - `rubyspins.org` A: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
  - `rubyspins.org` AAAA: `2606:50c0:8000::153`, `2606:50c0:8001::153`, `2606:50c0:8002::153`, `2606:50c0:8003::153`
  - `www` CNAME: `rubyspins.github.io`
