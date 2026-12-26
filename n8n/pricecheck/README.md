# Price list competitor check

n8n `TOrBycKyy6pcuPtW` "Static OS - Price list competitor check". Every day at 12:00 Cairo time, and when someone
presses Check again on a product in the Prices app (app engine job `pricecheck`), it looks price list products up at
the competitor shops kept in the app (see below) and saves what it found on the product: `prices/{cat}.items.<id>.mkt`
`{ at, v, name, ours, hits, shops, err }` (updateMask, nothing else is written).

- Plan (plan.js): the daily run takes every shown product with a website price not checked in the last 6 hours;
  an app run takes only products whose `mktAsk` is newer than `mkt.at`. Settings.limit > 0 = test with a few.
- Settings -> Read shop list (catalog/shops) -> Read price list -> Plan -> A few at a time (6 per batch) -> Check
  products (check-head.js + match.js + shops.js + check-tail.js, 2 products at once, each asks all shops together)
  -> Save to the price list (batchWrite) -> next batch. ~226 products take ~16 min.
- The offers check (cBTEsBYTVhNS8p7q, "Check competitor prices") is built from the same files:
  offers-head.js + match.js + shops.js + offers-tail.js. `node build.cjs --code offers|check|plan` prints a node's code
  (paste it with setNodeParameter; the n8n Code sandbox does not allow loading code any other way).
  When a matching rule changes, raise MATCH_VERSION in both heads.
- The app (src/data/priceMarket.ts) decides from the hits which in-stock shops are below the website price, so a
  changed price shows at once. `mktAsk` and `mktIgnore` are written by the app with no history line.

`node build.cjs` prints the SDK code (Code nodes were filled with setNodeParameter); `node engine-ops.cjs` prints the
App engine change (What to run + Run which output 12 -> Start price list check).

Firestore reads: ~16 per run (one list of the prices collection). No polling.

## Competitor shops (Prices > Competitor shops in the app)

`catalog/shops` = `{ shops: { [id]: { name, url, on, n, builtin?, testAsk?, test? } }, at, byName }`. Only people with
`prices.edit` may change it (firestore.rules). No document = the run stops and saves nothing. The 8 first shops are DEFAULT_SHOPS in shops.js and in
src/data/competitorShops.ts; keep both the same. Both checks read it on every run (one read).

- The 8 first shops keep their own readers (`builtin`). A shop added in the app is read by `auto` (shops.js), which
  finds out once how the website can be read and keeps it in static data `kinds` for 3 days:
  shopify (suggest.json), wooapi (Store API), opencart, woo (search page), html (its own search page, read from
  JSON-LD / Next/Nuxt data / Magento cards / product cards; it must show at least 2 SSDs for "ssd"), sitemap (product
  addresses in its public sitemap, then each product page's JSON-LD or price meta tags, the Sigma way), blocked, none.
  A link with `{q}` typed in the app is used as the search page.
- Bot checks (Cloudflare challenge, captcha, DDoS-Guard...) are never solved or got around. A search page that shows
  one falls back to the sitemap; a shop that shows one everywhere is `blocked`.
- Test: the app sets `testAsk` and starts the jobs. Plan adds one `{ test, shop, samples }` item per shop to test
  (3 of our products, the most-found per category); Check products runs `testShop` and writes
  `shops.<id>.test = { at, ok, kind, found, tried, note, hits }` (one write for all tests).
- Offers: `market.sk` = the shops in use. A shop added, removed or switched off checks the waiting offers again.
- `node test-shops.cjs` tests the readers offline.
