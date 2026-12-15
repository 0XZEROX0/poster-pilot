# Website (static-eg.com) link and sync

static-eg.com is WordPress + WooCommerce. n8n reads and writes it with the REST API key in the n8n credential
"Static website" (`wooCommerceApi`, Read/Write). The app never talks to the website itself.

## Link (n8n `zZJe1FsfFeVkWQy2` "Static OS - Website link", every hour and by hand)
- Since 2026-12-13 the node is `match.js` (the name rules, `WEBMATCH`) + `link.js`. The WHOLE name is compared: every
  model number / size of the price list name must be on the website product, Box vs Tray (Tray = TREY/OEM/MPK),
  colours, Ti/Super/XT/X3D/II/III, combos (case + PSU) must agree; pages with options get the option the name names.
- Sure matches are linked at once (`web.ok`, `web.auto`, history line by "Website") but only when the price list's
  Price before / Price after / stock equal the website's (empty ones are filled from it), so it never writes to the
  website by itself. Everything else is "Needs review" (`web.ok: false`, `web.check` = why, `web.alts` = up to 3 other
  close products). Confirmed links get `web.check` when the model number, Box/Tray or Ti/II word differs, until a
  person presses Keep this link (`web.keep`). `item.webNo` = a person said it is not on the website (not matched again).
  Builds and bundles are skipped. Only changed links are written. `Settings.autoLink` = false only suggests.
- App: Prices > Website drop-down "Needs review" / "Linked automatically", buttons in the product form; perm
  `prices.weblink` "Review website links" (with Edit prices).
- `photos.js` is the "Add photos" Code node after it: puts each product's main photo (from the same read, field `images`) into `web/products` items.<id>.i for the Builder. Live workflow runs hourly with 1.5 s between pages (set by hand; build.cjs still says 15 min / 0.5 s).
- `link.js` is the "Match website products" Code node; `node n8n/website/build.cjs` prints the workflow.
- Reads every website product (`/wp-json/wc/v3/products`, 100 a page) and the price list, suggests a website product for
  each app product by name (`prices/{cat}.items.<pid>.web`, `ok: false`), and saves the whole website list in
  `web/products` for the app's picker. Empty Online price / Online sale are filled from the website once.
  Confirmed links (`ok: true`) are never touched. `Settings.dryRun` = true only reports.
- Nothing is written to the website by this workflow.
- It also runs every 15 minutes on its own (schedule, light mode): `web/products` is rewritten from the website (new or
  removed pages and options, prices, stock) and confirmed links follow moved pages or removed options. No suggestions
  are made in that mode and `dryRun` does not apply. Manual runs work as before.

## Fields (app)
- `online` = website regular price, `onlineSale` = website sale price (empty = no sale), `out` = stock.
  `soon` (always with `out`) = Coming soon = WooCommerce `stock_status: "coming_soon"`, a custom status static-eg.com
  already uses (red "Coming Soon" instead of the price, not purchasable; works on simple products and on options),
  with backorders 'no' (never pre-order). A product whose stock is counted on the website (manage_stock) cannot take it:
  the sync shows an error. The website setting a product to coming_soon makes it Coming soon in the app; website In
  stock ends it (stamps `newAt`, New arrival); website Out of stock makes it Out of stock. Website pre-order
  (onbackorder) counts as In stock, as before. (A "Coming soon" product tag was tried first on 2026-12-14 and dropped.)
- `onlyBuild` = Only build (perm `prices.onlybuild`, 2026-12-15): the website product's own field `_is_only_build`
  ('yes' / 'no'), which shows the red "Only Build" mark and lets it be bought only inside a PC build. It belongs to the
  whole website product (all options). `web.onlyBuild` = what the website had when last read or sent; while it is not
  known, only turning it on is sent (`onlyBuildPending` in the app, `plan.js`). The sync sends it in `meta_data` (for a
  product with options as a `part: 'meta'` change to the main product, joined with the warranty); "Website to app" brings
  website changes back (`pull-find.js` / `pull-decide.js`, same app-wins-while-unsent rule as the prices).
- `web = { id, name, ok, url, type, score, price, sale, stock, onlyBuild, sentAt, error }`: price/sale/stock are what the
  website had when last read or sent. Only `ok` links are synced (see `webPending` in `src/data/prices.ts`).

## Sync (n8n `GLZ7NazaF82FZm9S` "Static OS - Website sync", every minute)
- `gate.js` "Anything new?": reads `prices/_meta` (1 read a minute) and stops unless the version moved or a retry is due.
- `plan.js` "What to send": confirmed links (`web.ok`) whose online price / sale / stock differ from `web.*`
  (same rule as `webPending`). At most 40 a run. Failed ones retry after 30 minutes.
- `reads.js` "Website reads": one request for all simple products (`products?include=`) and one per product with
  options (`variations`), instead of one per product (2026-11-16).
- "Read website product" → `prepare.js` picks the option
  whose words are all in the app product's name and builds the WooCommerce change (`regular_price`, `sale_price`,
  `stock_status`; a product whose stock the website counts gets `stock_quantity: 0` for out of stock).
- `batch.js` "Group into batches": all changes go in WooCommerce batch requests (POST `products/batch`, and
  `products/{id}/variations/batch` per product with options; up to 100 changes each) instead of one PUT per product.
- "Send it?" → "Send to website" (POST batch) → `results.js` (matches each change to the batch answer by id) writes what the website answered back into `web.*`
  (`sentAt`, or `error`), plus one line per real send in the app's activity log (`activity/{id}`, by `website`).
  `Settings.dryRun` = true works everything out and sends nothing; `testNames` treats
  those suggested links as confirmed in a dry run.
- `node n8n/website/build-sync.cjs` prints the workflow.

## Website to app (n8n `fHuULHd2qUV5IMAn` "Static OS - Website to app", every minute)
- The other direction: changes made on the website come back into the app, for confirmed links only, including the
  chosen option of a product with options (Box/Tray, colours).
- `pull-gate.js` / `pull-links.js`: the confirmed links and the app's values are kept in the workflow's static data and
  refreshed only when `prices/_meta` version moves (or every 30 minutes). Website: one `products?include=` request
  (up to 100 ids) plus one `variations` request per product with options.
- `pull-find.js`: a link goes on only when the website's price / sale / stock / name differs from the app and that
  website state was not already looked at. Then its category is read fresh (`pull-decide.js`):
  website = app → only `web.*` is brought up to date; app has an unsent change (app ≠ `web.*`) → the app wins and the
  sync sends it; otherwise the website changed → `online` / `onlineSale` / `out` and `web.*` take the website value
  (so nothing echoes back), a `priceLog` line by "Website" is written and `_meta.version` goes up. A name change on the
  website only updates `web.name`; the app then asks which name to keep.
- One Firestore commit per category with an `updateTime` precondition; if the app changed it meanwhile it is retried.
- `node n8n/website/build-pull.cjs` prints the workflow. Successful runs are not saved.

## Website changed (n8n `z7dVXPpKQodlrEfj` "Static OS - Website changed", 2026-11-16)
- static-eg.com has a WooCommerce webhook (id 1, topic `product.updated`, also fires for option/variation saves) that
  posts to `/webhook/static-website-changed-<secret>` right after a product is saved on the website.
- The address and the webhook's signing secret live only in n8n (this repository is public). "Sign the call" (Crypto,
  HMAC SHA256 of the raw body, base64) works out the signature; `hook-check.js` "Real product change?" lets a call on
  only when its `x-wc-webhook-signature` is the same and it has a product id (the creation ping is dropped) → "Start website to app" starts `fHuULHd2qUV5IMAn` at once. Its own timer is now a once-an-hour safety run.
- Every hour `hook-keep.js` "Webhook fine?" makes sure the webhook exists and is active (WooCommerce switches it off
  after repeated failed deliveries, for example while the engine computer is off) and fixes it; a webhook to an older address is deleted. New address and secret set 2026-11-18 (security check).
- WooCommerce sends webhooks in the background (Action Scheduler), so a delivery can take from a few seconds up to
  about a minute after the save, depending on site traffic.
- `node n8n/website/build-changed.cjs` prints the workflow.

## Staying under the website's firewall (2026-11-16)

Hostinger's firewall blocked the engine's address for a few minutes after bursts of website requests. Since then:

- Website changed waits 30 s after a call and starts one pull only for the newest call (hook-check.js adds `t`,
  hook-newest.js drops older calls), so a burst of product saves starts one pull, not one each.
- Every website request is at least 1.5 s apart: sync reads and batch sends, the pull's reads, and the link
  workflow's pages and options.
- A sale price at or above the regular price counts as no sale (plan.js, and webPending in the app), because
  WooCommerce ignores it; before, those items were resent on every run.
