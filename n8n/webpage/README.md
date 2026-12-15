# Website pages for new products

- **Static OS - New product pages** (`PCwQXXQJogeYuUTL`, folder Website sync): built by `node n8n/webpage/build.cjs`
  (gate.js + ../website/match.js + plan.js). Every 2 minutes, only when `prices/_meta` version moved (or every 30 min
  while pages are asked / being made / waiting to be published). Handles `items.<pid>.webPage.state == 'asked'`:
  onsite / maybe / working (+ starts the maker), working > 45 min -> failed, done + published -> live.
- **Static OS - Make product pages** (`xaWdLQQXxzGR2ZB1`, folder of Yousef's copies): input cat, pid, name, brand, type,
  specs. Code nodes kept here: products_to_make.js, test_product.js, done_for_app.js, nospecs_for_app.js. Every end
  moves the price list version so the next waiting product starts.
- App side: `webPage` in src/data/prices.ts, Website page box + chips in PricesView, perm `prices.webpage`.
