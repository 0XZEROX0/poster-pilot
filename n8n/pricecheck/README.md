# Price list competitor check

n8n `TOrBycKyy6pcuPtW` "Static OS - Price list competitor check". Every day at 12:00 Cairo time, and when someone
presses Check again on a product in the Prices app (app engine job `pricecheck`), it looks price list products up at
the 8 competitor shops and saves what it found on the product: `prices/{cat}.items.<id>.mkt`
`{ at, v, name, ours, hits, shops, err }` (updateMask, nothing else is written).

- Plan (plan.js): the daily run takes every shown product with a website price not checked in the last 6 hours;
  an app run takes only products whose `mktAsk` is newer than `mkt.at`. Settings.limit > 0 = test with a few.
- A few at a time (6 per batch) -> Check products (check-head.js + match.js + check-tail.js, 2 products at once,
  each asks all 8 shops together) -> Save to the price list (batchWrite) -> next batch. ~226 products take ~16 min.
- match.js is a copy of the offers check's readers and rules (cBTEsBYTVhNS8p7q, MATCH_VERSION 15). Keep them in step.
- The app (src/data/priceMarket.ts) decides from the hits which in-stock shops are below the website price, so a
  changed price shows at once. `mktAsk` and `mktIgnore` are written by the app with no history line.

`node build.cjs` prints the SDK code (Code nodes were filled with setNodeParameter); `node engine-ops.cjs` prints the
App engine change (What to run + Run which output 12 -> Start price list check).

Firestore reads: ~16 per run (one list of the prices collection). No polling.
